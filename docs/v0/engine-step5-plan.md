# Engine Build — Step 5 Plan: Resolution (5a) · Progression bookkeeping (5b)

**Goal.** "The payoff" — when `workTicksElapsed ≥ ticksRequired` (post-4b),
decide the outcome ONCE (resolve-once), apply it (xp/level-up, lossStatus),
release the heroes per the chaining rule, and record the result. This is the
**first step that draws RNG** since step 1 — the deferred "tick advances RNG"
proof finally gets a real instance here.

**Framing — resolve-once + chaining are ATOMIC, not phased.** Re-reading the
spec's tick algorithm, step 7 ("auto-dismiss applies the stored result — xp on
win, lossStatus on loss") was written for an OLD model and was never updated
when chaining landed. Chaining requires heroes released *immediately* on
completion (your scenario has no "click to acknowledge" gap). So step 5 applies
**everything** — result, xp/level-up, lossStatus, hero release — in the SAME
tick as completion. `ACKNOWLEDGE_RESULT`/auto-dismiss become a **step-6 slot-
lifecycle** concern only (when can the spawner reuse this slot) — out of scope
here, stays an inert passthrough like `UNASSIGN_HERO`. `'completed'` as a
distinct *persisted* status is effectively superseded (resolution sets
`resolved_won`/`resolved_lost` directly) — a type-hygiene note, not a blocker.

---

## New config/type gaps (verified against the old reference files)

Step 5 needs three additions beyond steps 1–4's footprint — each ported from a
concrete old function, not invented:

1. **`GameState.totalEventsResolved: number`** — new engine-maintained
   aggregate (like `totalHeroLevels`), incremented on every resolution. Feeds
   the lossStatus gate below. `initGame` sets it to 0.
2. **`GameConfig.lossStatusGateTiers`** — replaces the old hardcoded
   `lossStatusActivationChance(totalEventsResolved)`:
   `<6→0, <13→0.3, <21→0.55, else→0.8`. Config shape: ascending
   `{ minEventsResolved: number; chance: number }[]`, same band-picking pattern
   as `difficultyFromCoverage` (step 2).
3. **`GameConfig.progression`** — replaces old `calcXpToNextLevel(level) =
   level * 10` and the `level < 16` cap: `{ xpPerLevel: number;
   levelPointsPerLevel: number; maxLevel: number }` = `{10, 1, 16}`.

All three are small, config-driven, and directly ported — same shape as
`tiedDeficitFallback` (step 2).

---

## Decisions to confirm

**A. Status naming (non-blocking).** `resolveEvent` sets `status` directly to
`resolved_won`/`resolved_lost` (atomic with resolve-once); `'completed'` stays
in the `EventStatus` union but is effectively unused now. Flagging as type
hygiene, not asking you to remove it.

**B. LossStatus roll is per-EVENT, not per-hero.** One activation roll + one
`deficitLossStatus` kind (from the COMBINED effective props vs requirements,
matching the old code's single combined-props deficit calc); if it activates,
**every** assigned hero gets that same lossStatus and is forced `returning`.
*(rec: yes — fewer draws, matches old shape, and a 2-hero event having one
hero idle-chainable and the other forced home would be an odd split outcome.)*

**C. 2-hero stamina multiplier — genuinely new, no prior decision covers this.**
The agreed formula (`min(1, staminaAtEntry/staminaCost)`) is per-hero. For
2-hero events I propose **MIN of the two heroes' ratios** — the weaker
contributor sets the team's stamina-effectiveness. *(rec: MIN; AVERAGE is the
alternative if you'd rather a strong hero partially offset a tired one.)*

**D. LossStatus duration on application = `durationTicks ?? 1`, fixed (no 3rd
RNG draw).** Old code rolled a random 1–4 duration; with `durationTicks`
already in config for `exposed`/`discredited` (=4), the other three statuses
(`tired`/`depressed`/`injured`, whose *mechanical* effect via `restBonusTurns`
was already consumed when resting began, step 3) get a default of 1 — the label
clears after one base tick. *(rec: yes — deterministic, "no magic numbers," and
removes a draw.)*

**E. Gate tier values — port verbatim as defaults**: `<6→0, 6–12→0.3,
13–20→0.55, 21+→0.8`. Confirm or retune.

**F. Level-up — port `applyXpAndLevelUp` verbatim** (while-loop: `xp -=
xpToNextLevel; level++; xpToNextLevel = level*xpPerLevel; unspentLevelPoints++`,
capped at `maxLevel`). **Skill-unlock-at-5/10/15 is skipped entirely** — no
`pendingSkillChoice` type exists yet (skills deferred); the loop just doesn't
branch there. *(rec: yes.)*

**G. `ACKNOWLEDGE_RESULT` stays an inert passthrough** — slot-lifecycle is
step 6. *(confirmed by the framing above.)*

---

## 5a — Resolution core (the payoff; draws RNG)

**Scope.** `resolveCompletedEvents(ctx, state, rng)` — for every `in_progress`
event with `workTicksElapsed ≥ ticksRequired` (`events.ids` order, post-4b):

1. **Effective props**: 1-hero → `getEffectiveProperties`; 2-hero →
   `combineProps(getEffectiveProperties(h1), getEffectiveProperties(h2))`
   (steps 2).
2. **`coverage = averageCoverage(effectiveProps, requirements)`** (step 2).
3. **`staminaMultiplier`** — per-hero `min(1, stamina/staminaCost)` (stamina
   already charged at arrival, step 4); 2-hero → MIN (decision C).
4. **`winProbability = coverage × staminaMultiplier`**; `roll = rng.next();
   won = roll < winProbability`.
5. **If lost**: `roll2 = rng.next(); activated = roll2 < gate(config,
   totalEventsResolved)` (decision E); if activated, `kind =
   deficitLossStatus(effectiveProps, requirements)` (step 2),
   `ticksRemaining = durationTicks(kind) ?? 1` (decision D).
6. **Apply to each assigned hero**: on win, `awardXpAndLevelUp(config, hero,
   event.rewardXp)` (decision F); on loss-with-activation, write
   `hero.lossStatus = {key, ticksRemaining}` (decision B — uniform).
7. **Chaining release**: won or loss-without-activation → `idle` at current
   tile (slot), `assignedEventId = null`, `path = []`; loss-with-activation →
   `returning` via `findPath(map, tile, baseSlot)`, `assignedEventId = null`.
8. **Event**: `result = {won, winProbability, coverage, xpAwarded,
   lossStatusApplied}`, `status = resolved_won/resolved_lost`,
   `completedTick = tick`.
9. `state.totalEventsResolved += 1`.

**New files**
```
src/engine/resolution.ts        resolveEvent (core), awardXpAndLevelUp
src/engine/resolution.test.ts
```

**Changed files**
```
src/types.ts          + GameState.totalEventsResolved;
                       + GameConfig.lossStatusGateTiers, GameConfig.progression
src/config/index.ts    + lossStatusGateTiers (decision E), progression
                        ({10,1,16})
src/engine/tick.ts     + resolveCompletedEvents (threads rng cursor across
                        possibly-multiple resolving events, events.ids order)
src/engine/index.ts    ADVANCE_TICK: advanceEventWork → resolveCompletedEvents
                        (now actually advances rng.state when something
                        resolves) → ... ; initGame sets totalEventsResolved:0
```

---

## 5b — LossStatus countdown

**Scope.** `advanceLossStatusCountdown(heroes)` — for `idle`/`resting` heroes
with `lossStatus.key !== 'none' && ticksRemaining > 0`, decrement; at 0 → reset
to `{key:'none', ticksRemaining:0}`. Runs **first** in the composed tick (spec's
step-3-before-step-5 ordering), on PRE-resolution lossStatus — so a status
applied by 5a *this* tick isn't decremented until next tick.

**Changed files**
```
src/engine/tick.ts    + advanceLossStatusCountdown
src/engine/index.ts   ADVANCE_TICK calls it FIRST, before advanceHeroes
```
No new types/config — uses existing `HeroLossStatus`.

---

## Tests

**`resolution.test.ts`**
- 1-hero and 2-hero coverage/staminaMultiplier/winProbability computed
  correctly (incl. MIN for 2-hero, decision C).
- **Win path**: xp awarded, level-up triggers when crossed (incl. a
  multi-level jump from a large `rewardXp`), hero → `idle` at slot,
  `assignedEventId = null`, event → `resolved_won`.
- **Loss, no activation**: hero → `idle` at slot (same as win, chaining-wise),
  `lossStatus` stays `none`, event → `resolved_lost`.
- **Loss, activated** (force via `totalEventsResolved` tier or a seed that
  rolls below the gate): `hero.lossStatus` set with `ticksRemaining =
  durationTicks ?? 1`, hero → `returning` with a path to base, event →
  `resolved_lost`.
- 2-hero event: both heroes released together; uniform lossStatus if activated
  (decision B).
- `totalEventsResolved` increments once per resolved event.
- Multiple events resolving the same tick: deterministic order (`events.ids`),
  rng cursor threaded across all of them.
- **Replay**: same seed + same setup → identical `won`/`lossStatus`/result —
  the actual "resolve-once is deterministic" proof.

**`tick.test.ts` additions (5b)**
- Countdown decrements only `idle`/`resting` heroes; resets to `none` at 0;
  `travelling`/`working`/`exhausted` heroes untouched.
- A status applied by resolution THIS tick is not decremented THIS tick
  (ordering test, composed via `applyAction`).

**Standing guards**: `tsc -b` clean; no-`Date.now`/`Math.random` scan still
green (RNG only via the cursor); full suite green. The step-1 "tick advances
RNG" test, deferred since step 1, **finally gets a real positive instance**:
a tick that resolves an event changes `rngState`; a tick that resolves nothing
still doesn't (both provable now).

---

## What this unblocks

Step 6 (pools spawner): slot occupancy reads `event.status`
(`active`/`in_progress`/`resolved_*`/`expired`); `calcSpawnInterval`/
`calcDeadlineTurns`/`calcMaxActiveEvents` are the SAME gate-tier pattern as
`lossStatusGateTiers`, now established twice; the first-event-at-init
refinements (spawn ~2 turns out, seeded easy) finally have a difficulty calc
(`difficultyFromCoverage`, step 2) and a resolution path to be meaningful
against. Step 7: domain events for everything steps 4–6 produced.