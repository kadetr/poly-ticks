# Engine Build — Step 1 Plan: Determinism Backbone

**Goal.** Establish a deterministic, replayable randomness substrate and the
threading convention every later engine step will follow — *before* any game
logic is ported onto it. Same seed + same action sequence ⇒ identical states,
bit for bit.

**Why first.** The old code's randomness is non-replayable three ways:
`generateId` uses `Date.now()` (wall clock), and three call sites seed RNG
differently (`createRng(tick*1000+42)`, `createRng(parseInt(id))`,
`createRng(state.tick)`). Porting logic onto that would bake the
non-determinism in. Fixing the substrate first means every later port inherits
replayability for free.

---

## 1. Scope

**In scope**
- Canonical RNG: mulberry32 pure draw primitive + an ergonomic consumer API.
- The **threading convention**: how `state.rngState` flows through a tick/action.
- Deterministic entity IDs (replace `generateId`/`Date.now()` with state counters).
- Deterministic array helpers (`shuffle`, `pickN`) rebuilt on the RNG.
- Tests that lock determinism and replay equivalence.

**Out of scope (later steps)**
- Porting the spawner, resolution, tick logic, movement, level-up. None of that
  game logic is touched here — only the substrate it will use.
- Config-driving the property axes (step 2).
- Anything spatial (step 3).

The placeholder engine's `applyAction` gets the cursor threaded through
`ADVANCE_TICK` (even though it does nothing random yet) purely to establish and
test the pattern.

---

## 2. The one design decision (needs your nod)

"Thread `rngState`" can be done two ways:

**(A) Pure threading.** Every function that draws randomness takes `rngState` and
returns `{ result, rngState }`. Maximally pure, but a single tick draws RNG many
times (spawn rolls, requirement gen, resolution rolls, lossStatus rolls), so
this means threading the state through dozens of call sites by hand — verbose
and easy to get wrong (forget to pass the new state forward and you silently
repeat draws).

**(B) Cursor with write-back *(recommended)*.** A small RNG cursor wraps the
threaded state behind a `.next()` method. A tick creates the cursor from
`state.rngState` once, uses it freely, and writes the cursor's final state back
into `state.rngState` at the end:

```
const rng = makeRng(state.rngState);
// ... rng.next(), rng.pick(...), etc. used freely through the tick ...
return { ...nextState, rngState: rng.state };
```

This gives the closure-like ergonomics of the old `createRng` **but** keeps the
state explicit and captured back into `GameState`, so it stays fully replayable.
The mulberry32 *pure draw* (`nextRandom(state) → { value, state }`) remains the
foundation; the cursor is just the consumer wrapper on top.

Note: under `erasableSyntaxOnly`, `makeRng` is a **factory function returning an
object** (with a `state` getter), not a class with constructor-parameter
properties — the latter isn't erasable and won't compile.

Recommendation: **B**. It's the standard pattern for deterministic sims and
spares us threading hell. Confirm and I build to it; the rest of the plan assumes
B.

---

## 3. Files

**Changed**
```
src/engine/rng.ts        upgrade: keep nextRandom (primitive); add makeRng
                         cursor + shuffle/pickN built on it
src/engine/index.ts      thread the cursor through applyAction(ADVANCE_TICK);
                         export makeRng / nextRandom; add allocateEventId helper
```

**Created**
```
src/engine/rng.test.ts   determinism + replay tests (§7)
```

No new folders. `map.ts` is untouched (its geometry is already deterministic and
RNG-free). No `utilities.ts` is created — its useful parts (mulberry32, shuffle,
pickN) move into `rng.ts` in the threaded form; its non-deterministic parts
(`generateId`, `locationCoords`) are deliberately not carried over.

---

## 4. Key functions & contracts (signatures only — no impl this plan)

**Primitive (pure, the foundation)**
- `nextRandom(state: number): { value: number; state: number }`
  mulberry32; `value ∈ [0, 1)`; already exists, kept as-is.

**Cursor (the consumer API)**
- `makeRng(seed: number): RngCursor`
- `RngCursor`:
  - `next(): number` — draw in `[0, 1)`, advances internal state
  - `nextInt(maxExclusive: number): number` — `0..max-1`
  - `nextRange(min: number, max: number): number` — inclusive int
  - `pick<T>(arr: readonly T[]): T` — one element
  - `pickN<T>(arr: readonly T[], n: number): T[]` — n unique (Fisher–Yates)
  - `readonly state: number` — current state, for write-back

**Deterministic IDs**
- `allocateEventId(state): { id: EventId; nextEventId: number }`
  pure; reads/advances `state.nextEventId`. Replaces `generateId`. (Hero IDs are
  fixed at init — `hero-1..N` — so they need no allocator.)

**Threading helper (optional convenience)**
- A tiny `withRng(state, fn)` wrapper could encapsulate the create-cursor /
  run / write-back-state dance so call sites can't forget the write-back. Decide
  during build whether it earns its place or is over-abstraction.

---

## 5. Threading convention (the discipline this step establishes)

1. RNG enters the engine **only** through `state.rngState`. The seed is set once
   in `initGame(options.seed)` (already wired).
2. Any function that needs randomness creates a cursor from `state.rngState`,
   uses it, and writes `cursor.state` back into the returned state. With pattern
   B, this happens **once per tick** at the top of `advanceTick`.
3. **No `Math.random`, no `Date.now`, anywhere in `engine/`.** Enforced by a test
   (§7) that scans engine source.
4. Iterate entity collections via their **`ids` arrays**, never
   `Object.values(entities)` — object iteration order is a determinism hazard
   when entities are added/removed across ticks.
5. With **resolve-once** (engine spec §5), event outcomes are decided in the tick
   and stored, so `ACKNOWLEDGE_RESULT` draws **no** RNG. Only `advanceTick` is an
   RNG consumer in the action set (assignment/pathfinding is deterministic;
   skill offers are deferred). This keeps the threading surface tiny.

---

## 6. Links to config

**None.** RNG and IDs are mechanism, not tuning — `GameConfig` has no RNG fields
and gains none. The only related value is the initial **seed**, which is an
`initGame` argument, not config. (Stated explicitly because the question keeps
coming up: this step does not touch `config/index.ts`.)

`types-v2` also needs no change — `rngState` and `nextEventId` already exist on
`GameState`.

---

## 7. Tests (`rng.test.ts`) — what each proves

1. **Primitive determinism** — `nextRandom(S)` is a pure function of `S`; chained
   draws from a fixed seed reproduce a known sequence exactly.
2. **Range** — every draw is in `[0, 1)` over a large sample.
3. **Cursor ≡ primitive** — `makeRng(S).next()` sequence equals manually chaining
   `nextRandom` from `S`.
4. **State round-trip (replay)** — take a cursor's `state` after k draws; a fresh
   `makeRng(thatState)` continues the *identical* sequence the original would
   have produced. This is the replay guarantee in miniature.
5. **Helpers deterministic** — `pickN`/`shuffle` from a fixed seed are
   reproducible; `pickN` returns exactly n unique elements; empty/oversized n
   handled.
6. **ID allocation** — `allocateEventId` is monotonic and pure; same state ⇒ same
   id; advancing threads `nextEventId` correctly.
7. **No wall-clock / global random** — scan `src/engine/**` source for
   `Date.now`, `Math.random`, `new Date(` and assert none. (Cheap guard against
   regressions sneaking non-determinism back in.)
8. **Engine purity at the boundary** — `applyAction(state, { type:'ADVANCE_TICK' })`
   called twice on the *same* starting state returns deep-equal results. This is
   the headline determinism property; it must hold now and keep holding as logic
   lands.
9. **Tick advances RNG** — two *consecutive* ticks (feeding output to input)
   produce *different* draws, proving the write-back actually happens (catches
   the "forgot to write `rngState` back" bug, which would silently repeat the
   seed every tick).

Tests 8–9 are the pair that matter most: 8 proves *same input ⇒ same output*,
9 proves *the state actually moves*. Together they bracket the bug class this
whole step exists to kill.

---

## 8. Acceptance criteria

- `tsc -b` clean; existing 22 tests still green; new `rng.test.ts` green.
- No `Date.now`/`Math.random` in `engine/` (test 7).
- `applyAction` deterministic and replayable (tests 8–9).
- `config/index.ts` and `types-v2.ts` unchanged.
- MANIFEST gets an "Engine step 1" entry (files, no new deps).

---

## 9. What this unblocks

Every later engine step (config-driven props, movement, spawner, resolution)
draws randomness through this one cursor and allocates IDs through the one
counter, so determinism is structural rather than per-feature. The replay
property (test 8) becomes the regression net for all of it: any future change
that breaks determinism fails that test immediately.

No new dependencies. No frontend impact (the store already threads `rngState`
via the engine surface; this only changes what happens *inside* the engine).
