# Igimaga — Frontend Requirements (PoC)

**Phase scope:** Proof of Concept (PoC) frontend over the now-COMPLETE engine
(steps 1–7, 132 tests, `tsc -b` clean — see `MANIFEST.md`).
**Status:** Frontend build: **steps 1–2 complete and tested** (`tsc -b` clean,
14 tests green — store wiring + map-geometry render); steps 3–7 pending. This
revision reconciles steps 3–7's contracts against the finished engine —
several were written against an earlier engine shape and have changed (see
§4.1, §5, §9). Visual identity is a deferred, tracked phase (§11).
**Run model:** single run, no save/resume, target ~30–40 min per game.
**Out of scope this phase:** hero skills, **sound, i18n, settings, save/load**.
Difficulty calculation, spawn scaling, and pathfinding are now IMPLEMENTED
(engine steps 2/6/3) — no longer "next-phase." `SettingsState` remains a stub
(see note below).
**Known pending engine item:** `GameState.score`/`totalEventsWon` are not yet
maintained by the engine (see §4.1 GameOverScreen) — a small addition to land
alongside the GameOverScreen build step.

> **Note on `types-v2.ts` divergence:** `SettingsState`
> (`soundEnabled`/`animationsEnabled`/`language`) is next-phase. For the PoC the
> `settings` slice is a stub kept only for RootState shape stability; those
> fields carry defaults but are not wired. Decide later whether to trim the type
> or populate it.

---

## 1. Architecture stance

The frontend is a **thin presentation layer over a pure engine**. The rule that
drives every decision below: components read engine output through selectors and
emit intents (a thunk for game actions, plain actions for UI); they never
compute game logic and never mutate engine state directly.

The bridge to the engine is a **thunk**, not a slice reducer. A turn is one
atomic, observable transaction:

```
React components
  read : selectors over RootState
  emit : dispatch(applyGameAction(playerAction))   ← game intent
         dispatch(uiSlice action)                  ← selection / hover / modal
                          │
                          ▼
  applyGameAction (thunk)
    1. read getState().game
    2. engine.applyAction(ctx, state, action) → { state, events }   (pure)
    3. dispatch ONE shared action: gameActionApplied({ state, events })
                          │
        ┌─────────────────┼─────────────────────────┐
        ▼                 ▼                          ▼
   gameSlice         logSlice                  listener middleware
   (swap state)      (append events)           (side effects: animation,
                                                modal open, game-over stats)
                          │
                          ▼
   engine/  (pure TS, no React, no RTK)   +   config/   pools/
```

`game` in `RootState` is the engine's `GameState` verbatim. The slices contain
**no game logic** — they react to the one shared action the thunk dispatches,
which is what keeps the engine pure and a turn a single devtools entry. `ui`,
`settings`, and `log` never enter the engine. (Init follows the same path: a
`gameInitialized` action seeds the log with the engine's startup
`DomainEvent`s.)

---

## 2. Tech stack

| Concern | Choice | Rationale |
|---|---|---|
| Language | TypeScript (strict) | `types-v2.ts` is the contract; strict is non-negotiable |
| Framework | React 18+ | Agreed |
| Build/dev | Vite | Fast HMR, first-class TS, trivial for a PoC |
| State | Redux Toolkit + React-Redux | `createSlice`, `createEntityAdapter`, `useSelector` granular re-renders, devtools time-travel, listener middleware |
| Map & radar rendering | Plain SVG (no chart lib) | Variable axis count (3–7 props) needs a generic polygon; full styling control; DOM-swappable-to-canvas boundary |
| Styling | Plain CSS | Settled |
| Testing | Vitest + React Testing Library | Settled; Vite-native |
| Lint/format | ESLint + Prettier | Standard |
| Persistence | localStorage (cross-run stats only) | See §7 — not save/resume |

Not in the PoC stack: any i18n library, any sound library, any save/load
machinery. The engine, config, and pools live in the **same project, separate
folders** — no separate package, but a hard import boundary (§8).

> **Type-check gotcha (Vite react-ts):** the scaffold's root `tsconfig.json` is
> a *solution* file (`files: []` + project references), so plain
> `tsc --noEmit` checks **zero files** and always reads green. The real gate is
> `tsc -b`. Set `"typecheck": "tsc -b"`.

---

## 3. Project structure

Reflects the step-1 implementation.

```
src/
  types.ts           the locked data contract (engine + store types)
  engine/            pure TS — no React, no RTK
    index.ts         initGame, applyAction — THE frontend contract.
                      Also re-exports orchestration internals (resolveEvent,
                      spawnEvent, advanceHeroes, ...) for the engine's own
                      tests; frontend code should treat those as internal —
                      using applyAction is what keeps "one transaction per
                      turn" true. Geometry/derivation helpers (slotTileIds,
                      findPath, getEffectiveProperties, combineProps,
                      averageCoverage, difficultyFromCoverage,
                      isSlotOccupied, baseSlot, ...) ARE intended for
                      selector use (below).
    map.ts           generateMap + slot geometry helpers (slotTileIds, ...)
    rng.ts           seeded deterministic PRNG over rngState
    selectors/       pure (GameConfig, GameState) -> derived view, no RTK:
                      getActiveEvents, getEventOccupancy (wraps
                      isSlotOccupied + autoDismiss/deadline countdowns),
                      getAssignableHeroes, getHeroEffectiveProps (wraps
                      getEffectiveProperties), getEventDifficulty (wraps
                      difficultyFromCoverage). store/ wraps each with a thin
                      (state: RootState) => ... adapter for useSelector.
  config/
    index.ts         single frozen GameConfig instance — tuning values
  pools/
    index.ts         ContentPools — titles, taskTemplates, heroNames
  store/
    index.ts         configureStore, RootState, typed hooks, contract assertion
    bootstrap.ts     engine ctx (config+pools) + one-time BOOT init
    actions.ts       shared cross-slice actions (gameInitialized, gameActionApplied)
    thunks.ts        applyGameAction / endTurn — the ONLY engine bridge
    gameSlice.ts     holds GameState verbatim; reacts to shared actions
    uiSlice.ts       selection, hover
    settingsSlice.ts STUB — placeholder for next phase
    logSlice.ts      DomainEvent feed
    listeners.ts     DomainEvent → animation / stats (scaffolded)
  storage/           (step 7) localStorage helper for cross-run stats
  components/        (steps 2–7)
    map/             MapRenderer (interface), DomMapRenderer, Tile, SlotMarker, HeroToken
    panels/          HeroPanel, HeroCard, EventCard
    shared/          RadarChart, StaminaBar, XpBar, StatusBadge, CountdownPill
    modals/          GameOverScreen — driven directly by game.gameOver,
                      no ui.modal state needed
    hud/             Hud, LogFeed
    GameRoot.tsx
  styles/            plain CSS
```

`config` is a single frozen import, **not** stored in state. The engine receives
it via `GameContext` (`ctx` in `bootstrap.ts`); it never participates in saves
or ticks.

---

## 4. Component inventory

Tree, with the data each node binds to.

```
<GameRoot>
├── <Hud>                 tick, phase, score, missedEventCount/maxMissedEvents
│   └── <LogFeed>         log.entries (DomainEvent stream, newest first)
├── <MapRenderer>         interface; <DomMapRenderer> is this phase's impl
│   ├── <Tile>            one per MapTile; kind → styling; memoized
│   ├── <SlotMarker>      one per MapSlot; full lifecycle incl. inline
│   │                      result display during the autoDismiss window
│   └── <HeroToken>       one per Hero; positioned by tileId; animates along path
├── <EventCard>          selected event detail + assignment controls
├── <HeroPanel>
│   └── <HeroCard>        per hero: status, stamina, xp, small radar, assign,
│                          send-home, spend-level-point
└── <GameOverScreen>     game.gameOver === true; shows run result + high scores
```

`<ResultModal>` is REMOVED from the main flow (see §4.1/§5 — `ACKNOWLEDGE_RESULT`
is inert, so there's no "acknowledged path" for it to represent; chaining means
resolutions are frequent, and a per-resolution blocking modal would mean modal
storms on a busy tick). `<GameOverScreen>` remains the only modal.

### 4.1 Component contracts

Each component is renderable in isolation from props/mock data — only a small
number of container components map selectors to props.

**`RadarChart`** *(keystone — reused 3×)*
- Props: `{ axes: PropDefinition[]; series: { values: HeroProps; styleKey: string }[] }`
- Renders N-gon from `axes.length`; one polygon per series. Axis-count-agnostic
  by construction — this is what makes the variable-props design work.
- Uses: HeroCard (single series = hero props), ResultModal (two series =
  hero effective props vs event requirements; the overlap area is where
  difficulty visualizes for free next phase).

**`MapRenderer`** *(the DOM/canvas boundary)*
- Props: `{ tiles, slots, heroes, selection, onSlotClick(slotId), onHeroClick(heroId), onTileHover(tileId|null) }`
- **Only** component aware of pixels. Receives tile-space data + semantic
  callbacks (not raw DOM events). Owns hit-testing privately.
- `DomMapRenderer` (this phase): CSS grid of `<Tile>`, absolutely-positioned
  `<HeroToken>` and `<SlotMarker>`. A future `CanvasMapRenderer` implements the
  same prop contract and drops in with zero changes above it.
- No game logic, no pixel values leaking out.

**`Tile`** — `{ tile: MapTile; selected; hovered }`. Memoized; pure styling by
`tile.kind` (`road`/`slot`/`base`).

**`SlotMarker`** — `{ slot: MapSlot; event: GameEvent | null; currentTick }`.
Covers the full per-slot lifecycle now that the spawner/resolution/expiry are
real:

- **Empty** (`event === null`): renders the label (E1–E24, Center).
- **`active`** (spawned, unassigned): title + tasks-implied hints; countdown
  = `event.deadlineTick - currentTick` ("expires in N"). No difficulty label —
  see below.
- **`in_progress`** (≥1 hero assigned/working): title, **live difficulty**
  via `getEffectiveProperties`/`combineProps`/`averageCoverage` →
  `difficultyFromCoverage` against the assigned heroes' CURRENT effective
  props (computable now that heroes exist on the event); same deadline
  countdown (in_progress events don't expire, but showing the original
  deadline is harmless/informational — or omit it, your call).
- **`resolved_won` / `resolved_lost`** (inline result display — REPLACES the
  removed `ResultModal`): shows win/loss, xp awarded, any
  `lossStatusApplied`, for `autoDismissTurns` ticks. Countdown =
  `config.events.autoDismissTurns - (currentTick - event.completedTick)`
  ("clearing in N"). At 0 the slot frees (`isSlotOccupied` returns false) and
  may show a NEW spawned event next tick.
- **`expired`**: brief "missed" indicator, then empty (expired events free
  their slot immediately — no countdown).

`getEventOccupancy(config, state, slotId, tick)` (selector) wraps
`isSlotOccupied` plus computes whichever countdown applies — SlotMarker
shouldn't compute these inline.

**`HeroToken`** — `{ hero: Hero; tilePx }`. Computes row/col from `hero.tileId`,
positions via CSS transform. **Animates through the path** (settled): on each
tick the token traverses the consumed `hero.path` tiles in sequence rather than
snapping to the destination, so multi-cell moves (speed > 1) read as motion
along the road network. Status drives appearance
(idle/travelling/working/returning/exhausted/resting). Takes the per-tick path
slice as a prop to drive the in-between frames; the data already supports this
since `hero.path` is stored. Idle heroes may sit on event-slot tiles (chaining)
as well as base — positioning is generic over `tileId`, no special-casing
needed.

**`EventCard`** — `{ event; assignableHeroes: Hero[]; currentTick; onAssign }`.
Shows `tasks` as the player-facing clue lines (never raw `requirements`),
`heroSlotsRequired` vs `assignedHeroIds.length`, status, countdowns (via
`getEventOccupancy`, as in SlotMarker). For a 2-hero event, assignment is
PER-HERO and sequential — `event.status` becomes `in_progress` after the
FIRST assignment, and the engine guard explicitly still allows assigning the
2nd hero (`status ∈ {active, in_progress}` AND
`assignedHeroIds.length < heroSlotsRequired`) — so the UI offers "assign" for
both slots across however many turns it takes. While `assignedHeroIds.length <
heroSlotsRequired`, work hasn't started (`workTicksElapsed` stays 0 —
`advanceEventWork` requires ALL assigned heroes `status==='working'`); show
"waiting for N more" rather than a ticks-remaining countdown until full.
`onUnassign`/`onAcknowledge` REMOVED — `UNASSIGN_HERO`/`ACKNOWLEDGE_RESULT` are
both inert (no abort mechanic; slot lifecycle is auto-dismiss-driven, above).

**`HeroCard`** — `{ hero; axes: PropDefinition[]; onSelect; onAssign;
onSendHome; onSpendLevelPoint }`. Status badge, `StaminaBar`
(stamina/maxStamina), `XpBar` (xp/xpToNextLevel), small radar showing
EFFECTIVE props (`getHeroEffectiveProps` — reflects any active lossStatus
penalty, more informative than raw `hero.props`).
- **Assign**: enabled when `hero.status === 'idle'`. An active `lossStatus`
  (key ≠ 'none') does NOT block assignment at the engine level — `assignHero`
  doesn't check it, the penalty just applies to THIS hero's effective props
  for whatever they're assigned to next. Show a WARNING indicator (not a hard
  disable) so the player can still make the call.
- **Go Base** (`SEND_HOME`): enabled when `hero.status === 'idle'` AND
  `hero.tileId` is not a base tile (idle-at-a-slot from chaining). The engine
  guard no-ops if already at base — UI should reflect that by hiding/disabling
  rather than dispatching a known no-op.
- **Spend level point** (`SPEND_LEVEL_POINT`): when `unspentLevelPoints > 0`,
  small `+` affordance on each radar axis whose `hero.props[key] <
  prop.max` — clicking dispatches `{propKey}`. RadarChart needs an
  `onAxisClick?(propKey)` prop for this (HeroCard interactive, ResultModal's
  old two-series use — now folded into SlotMarker's result display, see
  above — stays non-interactive).

**`GameOverScreen`** — `{ state }` + cross-run stats from localStorage. Shows
final score and wins for the run, flags a new high score, and offers a new run
(fresh `initGame` with a FRESH SEED — see §7). **Depends on the pending
`score`/`totalEventsWon` engine addition** (header) — until that lands, this
component can render `totalEventsResolved` and `missedEventCount` (both real)
as placeholders.

**`Hud` / `LogFeed`** — read-only over `game` scalars and `log.entries`.
`Hud`'s "End Turn" is disabled when `game.gameOver === true` (in addition to
any next-phase blocking-state per §5) — `ADVANCE_TICK` is a no-op once
`gameOver`, so disabling avoids a dead dispatch. LogFeed renders the
`DomainEvent` stream via a formatter keyed on event `type` — now ~15 variants
(the full step-7 set: hero_assigned/arrived/returned/rested/exhausted/
recovered/leveled_up, loss_status_applied/cleared, event_spawned/completed/
resolved/expired, phase_changed, game_over), plain strings in the PoC (i18n
routing is next-phase).

---

## 5. State & data flow

- **One transaction per turn.** "End Turn" dispatches the `applyGameAction`
  thunk with `ADVANCE_TICK`; the engine returns `{ state, events }`; a single
  shared action (`gameActionApplied`) distributes it to game / log / listeners.
  No timer anywhere.
- **Blocking states disable, not pause.** `game.gameOver === true` is a REAL,
  current blocking state (step 7's guard — `ADVANCE_TICK` is a no-op once
  true) — "End Turn" disabled. A "blocking phase" for next-phase skill choices
  would follow the same pattern (dormant — skills deferred).
- **UI state is separate and ephemeral.** `selectedEventId`, `selectedHeroId`,
  `hoveredTileId` live in `uiSlice`; not part of game state. (`modal` is now
  only relevant for `GameOverScreen` — see §4.)
- **Selectors are the only read path.** Everything removed from stored state in
  the type design (active/won/lost event views, slot geometry, eligibility,
  effective props, difficulty, occupancy/countdowns) is a memoized selector.
  Components never filter `entities` inline or call engine derivation
  functions directly.
- **Animation/log cues, not modal triggers.** Listener middleware watches the
  richer `DomainEvent` set (hero_arrived, hero_leveled_up, loss_status_applied,
  event_resolved, ...) to drive HeroToken/SlotMarker animation cues (e.g. a
  brief flash on level-up or a result appearing on a slot) and append to
  `LogFeed` — no modal-opening logic (§4: `ResultModal` removed,
  `GameOverScreen` is the only modal, triggered by `game_over`).

---

## 6. Rendering specifics

- **Map sizing.** `game.map.size` is tiles-per-side; the CSS grid is
  `size × size`. Tile pixel size is one constant; everything else (hero
  position, slot footprint) derives from it. Slot footprints come from the
  geometry helpers (`slotTileIds`) computed from `blockRow`/`blockCol` +
  `eventSize` — not stored.
- **Variable props.** Nothing in the UI hardcodes prop names or count. Radar
  axes, stat readouts, and level-up targets all iterate `config.props`. A
  3-prop or 7-prop config must render correctly with no code change — explicit
  acceptance criterion.
- **Variable lossStatuses / roles / phases / difficulties.** Same rule: labels
  and styling resolve through config definitions, never via hardcoded unions.
  An unknown key must degrade gracefully (fallback label), never throw.

---

## 7. Non-functional requirements

- **Determinism preserved.** The frontend must never introduce randomness into
  game state DURING play; all RNG is `game.rngState` inside the engine.
  Animations may be non-deterministic since they read no engine state back.
  The ONE legitimate non-determinism entry point is choosing a seed for a
  FRESH run (`initGame(ctx, { name, seed })` — `GameOverScreen`'s "new run").
  That's an `initGame` PARAMETER from a non-engine source (e.g. `Date.now()`),
  chosen once outside game state, before any tick — not a violation of the
  no-`Date.now`/`Math.random`-in-engine rule, which is about WITHIN-run ticks.
- **No save/load.** Single-run game (~30–40 min); a run cannot be saved or
  resumed. Reloading the page starts fresh.
- **Cross-run stats in localStorage.** The *only* persisted data is meta-stats
  across runs — e.g. high score, most wins, games played. Written by the
  `game_over` listener, read by `GameOverScreen` (and any future start screen).
  This is not game-state persistence and lives outside `RootState` in the
  `storage/` helper.
- **Accessibility.** DOM renderer gets keyboard navigation and ARIA on
  interactive tiles/slots/cards; a canvas renderer later would need a parallel
  a11y tree. Argues for keeping DOM as the PoC renderer.
- **Performance.** `useSelector` with proper equality + memoized selectors keeps
  per-tick re-renders scoped. `Tile` memoized (256 tiles at 16×16). Target:
  no full-tree re-render on `ADVANCE_TICK`.

---

## 8. Boundaries to enforce

1. **Engine import isolation.** `engine/`, `config/`, `pools/` import nothing
   from `store/`, `components/`, React, or RTK. Enforce with an ESLint
   `no-restricted-imports` / import-boundary rule, not just convention.
2. **Renderer pixel isolation.** Only `components/map/` knows pixels. Semantic
   callbacks cross the boundary; DOM events do not.
3. **No inline logic in components.** Eligibility, derived views, geometry, and
   formatting are selectors/helpers — components compose, they don't compute.

---

## 9. Decisions (all settled)

- **Styling:** plain CSS.
- **Testing:** Vitest + React Testing Library. Engine gets pure unit tests +
  seeded replay tests independent of React; components tested with RTL.
- **Type-check gate:** `tsc -b` (not plain `tsc --noEmit` — see §2 note).
- **Persistence:** localStorage, cross-run stats only (no save/resume).
- **Config:** single frozen import, not in state.
- **Engine bridge:** a thunk (`applyGameAction`) dispatching one shared action;
  slices carry no game logic.
- **HeroToken animation:** animate-through-`path` (not snap-per-tick). Token
  takes the per-tick path slice as a prop.
- **Not in PoC:** sound, i18n, settings (stub only), save/load.
- **No blocking ResultModal** (reconciliation): resolutions are frequent under
  chaining; results display inline on `SlotMarker` during the
  `autoDismissTurns` window instead. `GameOverScreen` is the only modal.
- **`SEND_HOME`/`SPEND_LEVEL_POINT` live on `HeroCard`** (per-hero actions, not
  event-scoped). `lossStatus ≠ none` shown as a WARNING on assign, not a hard
  disable — the engine allows it.
- **Live difficulty shown only for `in_progress` events** (computed against
  assigned heroes' effective props); `active` (unassigned) events show
  tasks/countdown only — coverage-against-nobody isn't a meaningful label.

---

## 10. Build order

1. ~~Store skeleton: slices (settings stubbed), typed hooks, engine bridge
   (thunk + shared action), `DomainEvent` fan-out, `initGame` → initial
   `RootState`.~~ **DONE** — `tsc -b` clean, store wiring tests green.
2. ~~`MapRenderer` (DOM) + `Tile` + static map from `initGame`; `<Provider>`
   entry point; tokens.css debug palette; overlay layer for `SlotMarker` and
   `HeroToken` (static positions).~~ **DONE** — `tsc -b` clean, render tests
   confirm geometry lands at helper-computed positions.
3. `HeroToken` + position binding (animate-through-path) + "End Turn" button
   (disabled when `gameOver`); watch tokens move.
4. `EventCard` + `HeroPanel`/`HeroCard` + assignment/send-home actions; full
   turn loop. `SlotMarker` gains its full lifecycle (active/in_progress/
   resolved-inline-result/expired) here too, since it shares the
   occupancy/countdown selector with `EventCard`.
5. `RadarChart` shared component (incl. `onAxisClick` for spend-level-point);
   wire into HeroCard.
6. `LogFeed` + listener-driven animation cues (no modal logic — see §9).
7. `GameOverScreen` + localStorage stats. **Prerequisite:** the
   `score`/`totalEventsWon` engine addition (header) — small, lands alongside
   this step.

---

## 11. Visual identity (deferred — tracked phase)

A distinct phase, intentionally **not** done during the structural build. Steps
2–6 render with the debug palette (flat grey/white/green, matching the data
sketch). Visual identity is its own pass, run once the structure stands, and is
**driven by Kemal's design direction** — not chosen unilaterally here.

**Why deferred, not skipped.** Folding aesthetics into the structural steps
couples two concerns that change for different reasons and at different rates.
Keeping them apart means the look can be explored and revised without risking
the geometry, state flow, or component contracts.

**What the pass may touch — and what it may not.**
- *May:* `styles/tokens.css` (all colours, sizes, spacing, type), component
  stylesheets (`map.css` and peers), and font loading. The token discipline
  established in step 2 is precisely what scopes this: every visual value is
  already a CSS custom property, so re-skinning is editing tokens, not chasing
  values through components.
- *May not:* component structure, the DOM/canvas renderer boundary, selectors,
  state shape, or any `.tsx` logic. If the identity pass needs a structural
  change, that is a separate, explicit change — not smuggled in under styling.

**Inputs needed when the pass begins.** Reference images or a stated mood from
Kemal are the most useful input; absent that, the pass starts by pinning a
direction explicitly and confirming it before applying. The subject — a
political-fixer game of influence, courage, and backroom manoeuvring — has a
strong implied register (institutional, document-like, surveillance-tinged),
but that is one reading offered as a starting point for discussion, not a
locked choice. Whatever direction is chosen, spend boldness in one signature
element and keep the rest disciplined.

**Quality floor (applies whenever styling lands, regardless of direction).**
Visible keyboard focus on every interactive tile / slot / token / control;
`prefers-reduced-motion` respected (notably the hero-token path animation);
sufficient contrast for slot labels and status cues. The map itself is
fixed-size by decision, so responsive layout concerns the surrounding panels,
not the grid.

**Scope guard.** This section tracks the phase so it is not assumed into the
structural steps by default. It does not authorise styling work now; that work
begins only when explicitly started as its own pass.