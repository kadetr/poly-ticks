# Engine Build — Step 4 Plan: Integration (4a movement/assignment · 4b work progress)

**Goal.** Wire the pure functions from steps 2–3 into `applyAction`: heroes
actually move, get assigned/reassigned/sent home, and in-progress events
accumulate work ticks. This is the first step where `advanceTick` does real
game logic.

**Split rationale.** 4a (hero-side: movement + assignment + chaining +
SEND_HOME, including entry-stamina charge at arrival) and 4b (event-side: work
ticks for in_progress events) are independent concerns triggered differently —
4a by player actions, 4b purely by the tick. Splitting avoids one large
integration pass and keeps each verifiable on its own. Two build/verify passes,
one plan.

**Deliberately NOT this step:** the **completion threshold** (`workTicksElapsed
≥ ticksRequired → 'completed'`), **resolve-once**, and the **chaining
hero-transition** (idle-at-slot vs forced-returning) are **step 5**, as a single
unit — "what happens when work finishes" is one coherent thing (decide the
outcome, store it, release the heroes accordingly), and splitting it across two
steps would create a documented seam (a `'completed'` event whose heroes are
still `'working'`) for no benefit. 4b stops at incrementing the counter.

---

## 4a — Movement & assignment integration

**Scope:**
- `ADVANCE_TICK` maps `tickHero` over all heroes (deterministic order: iterate
  `heroes.ids`).
- `ASSIGN_HERO` — `findPath` from the hero's **current tile** (base or, under
  chaining, a finished event's slot — no special-casing, `idle` is
  position-agnostic) to the target event's slot; hero → `travelling`, always
  (uniform — see edge case below); bookkeep `event.assignedHeroIds` and
  `active → in_progress` on first assignment.
- **No abort mechanic** (decided — not discussed before, out of scope).
  `UNASSIGN_HERO` stays the existing inert no-op/passthrough; once a hero is
  `travelling` or `working`, it stays committed until step 5's resolution
  releases it via chaining.
- `SEND_HOME` — an idle-at-slot hero → `findPath` to the base slot → `returning`.
  Idle-at-base is a no-op.
- **Entry stamina charge** — when `tickHero` flips a hero `travelling→working`
  this tick, subtract `event.staminaCost` from its stamina (clamped at 0). This
  is arrival-handling, hence 4a, even though the multiplier that *reads* it is
  step 5.

**Uniform-assignment edge case.** `findPath` can return `[]` if the hero already
stands on the target slot's tile (e.g. a chaining hero idling on a slot where a
*new* event later appears — not reachable in step 4's own tests, since chaining
and the spawner don't exist yet, but the contract should be right for step 6).
`assignHero` does **not** special-case this: it sets `travelling` with
`path = []` regardless. `tickHero`'s existing empty-path branch flips
`travelling(path=[]) → working` on the very next tick, and
`chargeArrivalStamina` charges entry stamina on that same transition — so
zero-distance assignment resolves one tick later via the existing mechanism,
uniformly, with no extra branch.

**New files**
```
src/engine/assignment.ts    assignHero, sendHome — pure,
                            (state, heroId[, eventId]) => GameState. No config/
                            rng needed: findPath uses state.map; guards use
                            fields already on Hero/GameEvent. (No unassignHero
                            — no abort mechanic.)
src/engine/tick.ts          advanceHeroes(config, state) — maps tickHero;
                            chargeArrivalStamina(state, prevHeroes) — diffs
                            old vs new hero status, charges staminaCost on
                            travelling→working.
src/engine/assignment.test.ts
```

**Changed files**
```
src/engine/index.ts   ADVANCE_TICK composes: rng cursor (existing) →
                      advanceHeroes → chargeArrivalStamina → [4b] → tick++/
                      rngState writeback. ASSIGN_HERO/SEND_HOME call
                      assignment.ts; UNASSIGN_HERO stays an inert passthrough
                      (commented as intentional — no abort mechanic). Re-export
                      new functions.
src/engine/map.ts     + baseSlot(map): MapSlot helper (tiny; used by sendHome
                      and could simplify initGame's existing inline find).
```

**Guards (no-op / state-unchanged if violated — UI is expected to prevent
invalid clicks, but the engine must stay safe):**
- `ASSIGN_HERO`: hero must be `idle`; event status ∈ {`active`,`in_progress`};
  `assignedHeroIds.length < heroSlotsRequired`.
- `SEND_HOME`: hero must be `idle`; no-op if already at base.

---

## 4b — Event work-tick progress

**Scope:** for every `in_progress` event, if **all** `assignedHeroIds` have
status `working` (the §allPresent rule), increment `workTicksElapsed` by 1.
Nothing else — no completion check, no status change. Runs after 4a's hero
advance, in the same tick (so a hero that arrives this tick already counts
toward "all present" this tick — matches your turn-1/2/3 scenario where arrival
and the first work tick land in the same turn).

**New files**
```
src/engine/tick.test.ts   covers advanceHeroes, chargeArrivalStamina,
                          advanceEventWork, and ADVANCE_TICK integration
```

**Changed files**
```
src/engine/tick.ts   + advanceEventWork(state) => GameState
src/engine/index.ts  ADVANCE_TICK calls advanceEventWork after
                      chargeArrivalStamina
```

No `types-v2`/config changes for either half — all fields (`assignedHeroIds`,
`workTicksElapsed`, `heroSlotsRequired`, `staminaCost`, `path`,
`assignedEventId`) already exist.

---

## Decisions to confirm

1. **No abort mechanic** (settled — supersedes the earlier UNASSIGN-related
   items 5.1/5.2). `UNASSIGN_HERO` remains an inert no-op; once `travelling` or
   `working`, a hero stays committed until step 5's chaining releases it.
2. **SEND_HOME on an already-at-base idle hero is a no-op.** *(uncontroversial)*
3. **Invalid actions (guard failures) are silent no-ops** — `state` returned
   unchanged (deep-equal), no domain events. *(confirmed)*
4. **Entry-stamina charge clamps at 0**, never negative, if stamina <
   `staminaCost` at arrival. *(confirmed)*

All settled; nothing blocks the build.

---

## Tests

**`assignment.test.ts`**
- Idle-at-base hero assigned to an event → `travelling`, `path` =
  `findPath(map, baseTile, slot)`, `assignedEventId` set; event →
  `in_progress`, `assignedHeroIds` includes it.
- **Chaining**: an idle hero positioned on a *different* event's slot (set up
  by hand), assigned to a new event → path computed **from that slot**, not
  from base.
- **Zero-distance assignment**: an idle hero already standing on the *target*
  event's slot tile (hand-constructed) → `assignHero` still sets `travelling`
  with `path = []` (no special-case); a follow-up `tickHero` call resolves it
  to `working` with entry stamina charged — proving the uniform contract.
- SEND_HOME from an event slot → `returning` with a path to base; SEND_HOME at
  base → no-op (deep-equal).
- Guard no-ops: ASSIGN on a non-idle hero; ASSIGN when `heroSlotsRequired` is
  already met — each returns unchanged state.
- `UNASSIGN_HERO` remains a no-op (deep-equal) — locks the no-abort decision.

**`tick.test.ts`**
- `advanceHeroes`: a travelling hero's `tileId`/`path`/`stamina` update via
  `tickHero` (integration of step-3 logic into state, not re-testing the unit
  itself).
- `chargeArrivalStamina`: a hero that arrives (`travelling→working`) this tick
  has `stamina -= event.staminaCost`, clamped at 0; a hero that was already
  `working` (no transition) is untouched.
- `advanceEventWork`: 2-hero event, one `working`/one still `travelling` →
  `workTicksElapsed` unchanged; both `working` → +1; single-hero event with its
  one hero `working` → +1.
- **`ADVANCE_TICK` integration**: assign a hero one tile from an event
  (`ticksRequired: 1`), advance one tick → hero `working`, stamina charged,
  `workTicksElapsed === 1` (reaching `ticksRequired`, but **status stays
  `in_progress`** — completion is step 5; this test documents that boundary
  explicitly).

Plus standing guards: `tsc -b` clean; no-`Date.now`/`Math.random` scan green
(still no RNG draws — the deferred "tick advances RNG" test remains deferred to
step 5/6); the step-1 purity test (`ADVANCE_TICK` deep-equal on identical input)
still holds, since 4a/4b are deterministic; full suite green.

---

## What this unblocks

Step 5 picks up exactly where 4b stops: when `workTicksElapsed ≥
ticksRequired`, decide the outcome (resolve-once, using `averageCoverage` ×
stamina-multiplier from steps 2/3's groundwork), store `result`, set status to
`resolved_won`/`resolved_lost` → `completed`, apply lossStatus if any, and run
the chaining branch (idle-at-slot or forced `returning`). Because 4a/4b already
handle movement/assignment/work-counting correctly, step 5 is purely "the
payoff" — no movement or assignment logic to revisit.