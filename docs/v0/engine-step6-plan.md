# Engine Build — Step 6 Plan: Pools-based Spawner

**Goal.** Generate new events: pick a slot, a target requirement-tier, tasks
(from `ContentPools`) and per-axis requirements, `staminaCost`, `ticksRequired`,
`rewardXp`. Apply the deferred first-event refinements (spawn ~2 tiles from
base, seeded easy).

---

## The slot-occupancy / ACKNOWLEDGE_RESULT question, resolved

Deferred from step 5. **A slot frees the instant its event resolves** —
`resolved_won`/`resolved_lost` events do NOT block a new event spawning at the
same `slotId`; only `active`/`in_progress` does. The resolved record stays in
`events` for history/log. `ACKNOWLEDGE_RESULT` and `autoDismissTurns` become
**purely cosmetic** (how long a result toast lingers in the UI) — no engine
role. This is consistent with chaining: a hero released onto a slot can
immediately be assigned to a *new* event that spawns there (the step-4
zero-distance-assignment path already handles this).

## Generation-tier vs. live-difficulty — two different things

`difficultyFromCoverage` (step 2) is a **live label** computed against
*current* heroes — it can decay as heroes level. The spawner instead needs a
**generation tier** to pick requirement *ranges* at spawn time — a property of
the tick, not the heroes. Reusing `easy`/`medium`/`hard` as KEYS for both is
fine (same vocabulary), but they're computed differently and serve different
purposes: generation tier → "how big should these numbers be"; live difficulty
→ "how hard does THIS roster find it right now."

---

## New config (all tiered, same band-picking pattern as steps 2/5)

1. **`EventConfig.spawnIntervalTiers`** / **`deadlineTurnTiers`** — by `tick`.
   Ports `calcSpawnInterval`/`calcDeadlineTurns` (8/6/4/3 and 12/10/8/6 at
   tick ≤20/50/100/else).
2. **`EventConfig.maxActiveEventsTiers`** — by `totalHeroLevels`. Ports
   `calcMaxActiveEvents` (1/2/3/4 at ≤8/16/20/else).
3. **`EventConfig.generationTiers`** — replaces old hardcoded
   `EVENT_TEMPLATES`/`hintToRange`. Per tier (`easy`/`medium`/`hard`):
   `{ key, weight, taskCount: [min,max], reqRange: [min,max],
   baselineReq: number, staminaCostRange: [min,max],
   ticksRequiredRange: [min,max], rewardXpRange: [min,max] }`.
   - `taskCount` tasks are sampled from `pools.taskTemplates`; each task's
     `propKey` gets a requirement rolled from `reqRange`; OTHER axes get
     `baselineReq` (a low floor, e.g. 1–2) — replaces the old "hint" concept
     with "tasks ARE the hints."
   - `heroSlotsRequired` = 2 if `taskCount` rolls ≥ some threshold (e.g. 3+
     tasks → 2-hero), else 1. *(simple, config-free rule — flag for confirm)*
4. **Tier-selection roll** — replaces the old tick-banded if/else
   (`diffRoll<0.7→1` etc.) with **`EventConfig.tierWeightsByTick`**: per
   tick-band (reuse `spawnIntervalTiers`' bands or a separate small table),
   `{tier, weight}[]`; weighted pick via `rng.pick`-style cumulative roll.

All additive to `EventConfig`; no `GameState` changes beyond what step 5 added.

---

## Spawn location

Port `pickSpawnLocation`: among slots with no `active`/`in_progress` event,
score by **min Manhattan distance (block coords) to existing active/in_progress
events** (0 active → all score 1); pick the max-score slot(s), tiebreak via
`rng.pick` for determinism-with-variety (this is a legitimate RNG use — unlike
pathfinding, "which empty slot" has no single correct answer).

**First event at init** (decisions 9a/9b, still owed): restrict candidates to
slots whose **BFS path length from a base tile is in [2, 4]** tiles (≈2 turns
at typical speed), and force **generation tier = `easy`** regardless of the
tick-roll. Implemented as a parameter to the spawn function (`forcedTier?`,
`candidateFilter?`) rather than a separate code path.

---

## Files

**New**
```
src/engine/spawner.ts        spawnEvent (location + tier + requirements/tasks/
                              staminaCost/ticksRequired/rewardXp), pickSpawnLocation,
                              pickGenerationTier
src/engine/spawner.test.ts
```

**Changed**
```
src/types.ts          EventConfig: + spawnIntervalTiers, deadlineTurnTiers,
                       maxActiveEventsTiers, generationTiers, tierWeightsByTick
src/config/index.ts    + the above (ported values from old scaling-helpers)
src/engine/tick.ts     + advanceSpawning(ctx, state, rng, tick) — recompute
                       spawnInterval/maxActiveEvents from tiers; if
                       tick >= nextEventSpawnTick AND
                       count(active|in_progress) < maxActiveEvents AND a slot
                       is free: spawnEvent, allocateEventId (step 1!),
                       advance nextEventSpawnTick
src/engine/index.ts    ADVANCE_TICK: ...resolveCompletedEvents → advanceSpawning
                       (last, after slots may have freed this tick). initGame:
                       force-spawn the first event (forcedTier='easy',
                       candidateFilter=2-4 tiles from base).
```

---

## Decisions to confirm

1. **`heroSlotsRequired` from `taskCount`** (≥3 tasks → 2-hero, else 1) —
   simple, config-free. *(rec: yes; revisit if it feels arbitrary in play.)*
2. **Slot frees immediately on resolution** (the occupancy resolution above) —
   confirms `ACKNOWLEDGE_RESULT`/`autoDismissTurns` are UI-only. *(rec: yes —
   matches chaining; no engine work needed for either.)*
3. **Tier-weight roll uses the SAME tick-bands as `spawnIntervalTiers`** (avoid
   a second parallel tier table) — e.g. tick≤20: `{easy:.7,medium:.3}`,
   ≤50: `{easy:.3,medium:.5,hard:.2}`, else `{easy:.1,medium:.4,hard:.5}`
   (ported from old `diffRoll` bands). *(rec: yes.)*
4. **Ported numeric ranges** (`reqRange`, `staminaCostRange`,
   `ticksRequiredRange`, `rewardXpRange`, `baselineReq`) — old code: req hints
   low/mid/high = [1,4]/[5,9]/[10,14]; `workTicks`∈[2,6]; `rewardXp` =
   `difficulty*10 + [0,4]`. I'd map tiers→these ranges roughly
   (easy≈low/mid, medium≈mid, hard≈mid/high) and pick `staminaCostRange`
   relative to `maxStamina` (e.g. [3,6]) since the old code had no such field.
   *(needs your eyes — these are balance numbers, not mechanism; defaults
   are placeholders to make it bootable, not final.)*

---

## Tests (brief)

- Tier band-picking (spawnInterval/maxActiveEvents/deadline/tier-weights) —
  same shape as `difficultyFromCoverage`/`lossStatusGate` tests, terse.
- `pickSpawnLocation`: empty board → any slot; with active events → prefers
  farthest; occupied slots excluded; deterministic for a fixed seed.
- `spawnEvent`: requirements has `baselineReq` on non-task axes and
  `reqRange`-bounded on task axes; `heroSlotsRequired` follows rule 1;
  `tasks.length` matches tier's `taskCount`.
- `advanceSpawning` integration: a freed slot (from a resolved event, same
  tick) becomes spawn-eligible; `maxActiveEvents` gate respected;
  `nextEventSpawnTick` advances correctly.
- `initGame`: first event is `easy`-tier, slot is 2–4 tiles from a base tile.
- Standing guards: `tsc -b`, full suite, no-`Date.now`/`Math.random` scan,
  purity/replay (spawning draws RNG — same mutation pattern as step 5).

---

## What this unblocks

A genuinely playable headless loop: spawn → assign → travel → work → resolve →
chain/respawn, indefinitely, all driven by `ADVANCE_TICK` + `ASSIGN_HERO` +
`SEND_HOME`. Step 7 (domain events) then narrates this loop for the frontend.