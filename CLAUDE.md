# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Vite dev server
npm run build        # tsc -b && vite build
npm run typecheck    # tsc --noEmit (fast type check without emit)
npm run lint         # eslint
npm run test         # vitest run (all tests)
npx vitest run src/engine/tick.test.ts   # single test file
npx vitest run --reporter=verbose        # verbose output
```

## Architecture

Igimaga is a turn-based tactics game. The codebase enforces a hard boundary between the pure game engine and the Redux store layer.

### Engine (`src/engine/`)

Pure TypeScript — **no Redux imports allowed here**. All engine functions are pure: `(ctx, state[, action]) → { state, events }`. The engine can be run headless for simulation, balancing, replay, and tests.

- `index.ts` — exports `initGame` and `applyAction` (the two engine entry points), re-exports all sub-module functions
- `tick.ts` — per-tick orchestration; composes the sub-steps called by `applyAction('ADVANCE_TICK')`
- `movement.ts` + `pathfinding.ts` — hero movement (BFS over road tiles)
- `assignment.ts` — `ASSIGN_HERO` / `SEND_HOME` player actions
- `spawner.ts` — event generation (tier selection, slot placement, content sampling)
- `resolution.ts` — work completion, win/loss, XP/level-up
- `domain-events.ts` — derives `DomainEvent[]` from tick snapshots (diff-based)
- `selectors/` — pure computed views over GameState (difficulty, occupancy, effective props)
- `props.ts`, `difficulty.ts`, `loss-status.ts`, `progression.ts`, `rng.ts`, `map.ts` — individual mechanics

**ADVANCE_TICK ordering** (must be preserved):
1. `advanceLossStatusCountdown` (5b — pre-resolution, so new statuses aren't decremented same tick)
2. `advanceHeroes` (4a — movement)
3. `redistributeColocatedHeroes`
4. `chargeArrivalStamina`
5. `advanceEventWork` (4b)
6. `resolveCompletedEvents` (5a — shares the RNG cursor with step 7)
7. `advanceExpiry` (runs before spawning so expired slots are spawn-eligible same tick)
8. `advanceSpawning` (step 6)
9. `tick++`, `rngState` updated from cursor

### Store (`src/store/`)

Redux Toolkit adapter — **no game logic here**.

- `bootstrap.ts` — creates the frozen `ctx: GameContext` (config + pools, never in Redux state) and calls `initGame` once at module load
- `thunks.ts` — the only bridge from UI to engine; reads `state.game`, calls `engineApplyAction`, dispatches one `gameActionApplied` action with `{ playerAction, state, events }`
- `gameSlice.ts` — holds `GameState` verbatim; swaps it atomically on `gameActionApplied` and `gameInitialized`; contains **zero game logic**
- `listeners.ts` — consumes the `DomainEvent` stream for side effects (modals, sound, autosave); currently stubbed
- `logSlice.ts` — appends `DomainEvent`s as the turn feed / replay trace
- `uiSlice.ts`, `settingsSlice.ts` — UI-only state; never enter saves or the engine

### Components (`src/components/`)

- `map/` — tile grid renderer, hero tokens, slot markers, layout math
- `hud/` — turn counter, game status bar
- `panels/` — hero cards and event cards (side panels)
- `shared/` — reusable display primitives (XpBar, StaminaBar, RadarChart, StatusBadge, etc.)

### Config & Pools

- `src/config/index.ts` — frozen `GameConfig`: all tuning values; no hardcoded string keys anywhere else
- `src/pools/index.ts` — `ContentPools`: event titles, task templates, hero names
- `src/types.ts` — single source of truth for all types; includes inline architecture notes

## Key Invariants

- **`difficulty` is never stored on a `GameEvent`**. It is computed live from current hero props vs event requirements via `difficultyFromCoverage` — so it can decay as heroes level up.
- **`ctx` (config + pools) is never in Redux state** — passed directly to engine functions.
- **RNG lives in `GameState.rngState`** (seeded PRNG). All engine draws go through the same `RngCursor` within a tick, so any game is replayable from the action log + seed.
- **`EntityCollection<Id, T>`** (with `.ids` / `.entities`) is the normalized shape for heroes and events — shape-compatible with RTK `EntityState` but maintained by hand in the engine.
- **Hero stat penalties** from `lossStatus` are never baked into stored `hero.props` — always applied virtually at resolution time via `getEffectiveProperties`.
- **Skills are stubbed** — `HeroSkill` type exists and `skills: []` is on every hero, but no skill logic is implemented yet.
