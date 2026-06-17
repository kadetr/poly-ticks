# Igimaga — Engine Requirements & Migration Spec (Draft for Discussion)

**Purpose.** Take the existing 14-file engine (written against the old `types.ts`
/ v6) and specify the engine for the **new `types-v2.ts`** and the mechanics
we've since agreed. The engine lives as a folder inside the frontend project
(Node/TS, no backend), pure and React-free, exposing the `InitGameFn` /
`ApplyActionFn` surface the store already delegates to.

**Status.** Spec + migration map. All §9 decisions are now **ruled** (recorded
in §9). Recommendations that became decisions are folded into the body.

**Confirmed this round.** Turn animation is *visual only* — the engine processes
a tick in batch (all heroes per step), the UI replays hero-by-hero; no
sequential ordering inside the engine. Exhaustion triggers *only at literally
zero* stamina.

---

## 1. The single biggest fact

The old engine assumes a **4×4 grid of 16 abstract locations** (`id = row*4+col`,
base off-map at `-1`) with **abstract travel time** (`travelTicksRemaining` from
`calcTravelTurns`). The new world is a **16×16 tile grid, 5×5 blocks, 24 event
slots + an on-map base**, with **tile-by-tile movement** along roads, **speed**,
and **stamina**. Almost every spatial assumption in the old code is invalidated.
This is not a port; it's a re-implementation of movement/space against a kept
core of resolution, scaling, level-up, and loss-status *logic* — which migrate
with edits rather than rewrites.

A second pervasive fact: the old code **hardcodes the four properties**
(`influence/courage/intelligence/perception`) in at least five files. The new
model is **config-driven dynamic props** (`Record<PropKey, number>` over
`config.props`). Every per-axis loop must iterate `config.props`, not literal
keys.

**Coverage metric (decided).** Both win-probability and difficulty use the
**average of per-axis coverage ratios** — `mean over config.props of
min(1, heroValue / req)` (req 0 → axis counts as 1). Order-insensitive; rewards
covering every axis. Radar-**area** was considered and rejected: area is
order-sensitive (depends on which props sit adjacent on the chart) and rewards
spiky bowtie builds in ways we don't want. The radar chart stays a *visual*; the
math is the average, not the polygon area.

---

## 2. Module inventory (old) → disposition

| Old file | What it does | Disposition under types-v2 |
|---|---|---|
| `utilities.ts` | rng (mulberry32), shuffle, pickN, `generateId` (uses `Date.now()`), `locationCoords` (4×4) | **rng**: replace ad-hoc seeding with threaded `rngState`. **generateId**: drop — `Date.now()` breaks determinism; use `nextEventId` counter. **locationCoords**: drop — superseded by tile geometry. shuffle/pickN: keep (make rng-threaded). |
| `travel-calculator.ts` | abstract turns via manhattan/euclidean ÷ 1.5 + fly | **Replace** with BFS pathfinding over road tiles + per-tick path advance (§4). |
| `properties-calculator.ts` | effective props: penalties + aura | **Migrate** to config-driven; the new `getEffectiveProperties` selector already exists in types-v2 — reuse it. |
| `win-probability-engine.ts` | per-axis coverage, combine 2 heroes, win-prob curve, radar polygon | **Migrate** to config-driven props. Keep the per-axis **average** coverage (it already does this); drop the `rawP²·2` curve; feed the same coverage to relative difficulty (§6) and to win-prob × stamina (§5). |
| `loss-status.ts` | activation chance, deficit→kind, rest turns | **Migrate** to config: gate tiers, `PropDefinition.deficitLossStatus`, `LossStatusDefinition` (restBonus/penalty/duration). Logic shape is correct; remove hardcoded maps. |
| `event-resolution.ts` | resolve event, second_chance, lossStatus assign | **Migrate**; add **stamina multiplier** (§5); fix **resolve-once** determinism (§5). second_chance is skill-gated → dormant until skills phase. |
| `event-spawner.ts` | templates by difficulty, pick location (4×4), difficulty roll | **Rewrite spatial part** (slot picking on 16×16); **content → pools** (titles/tasks); difficulty model flips to *relative/coverage* (§6); requirements generation becomes config-prop-driven. |
| `scaling-helpers.ts` | spawn interval, deadline, maxActive, xp curve, difficulty-from-sum | **Move bands to config** (`scalingTiers`, `eventCapTiers`); `calcEventDifficulty` (sum-based) is **replaced** by coverage difficulty (§6). xp curve → config. |
| `level-up.ts` | xp→level, skill unlock at 5/10/15 | **Keep**, config-drive the skill pool and unlock levels; skill *choice* UI deferred but the level/xp/point logic is needed now. |
| `player-handler.ts` | the `applyAction` reducer | **Rewrite** ASSIGN (also chains idle-at-slot heroes) / UNASSIGN (abort) for paths+slots+single-event-record; **add SEND_HOME** (idle-at-slot → returning); keep level-up/skill/acknowledge with edits. |
| `tick.ts` | the 12-step tick processor | **Rewrite** around single event record, tile movement, stamina; keep the *sequence* of concerns (countdowns → completion → resolution → spawn → expire → game-over → scaling) which is sound. |
| `initializer.ts` | builds initial state (4×4) | **Replace** with `initGame` (already exists in placeholder; extend to spawn a first event — §9). |
| `engine.ts` | barrel (re-export `advanceTick`) | Becomes the typed engine surface (`initGame`, `applyAction`) + domain-event emission. |

---

## 3. Target architecture

- **Pure & rng-threaded.** No `Date.now()`, no ad-hoc `createRng(...)` per call.
  All randomness draws from `state.rngState` via `(state) → { value, state }`;
  the new state already carries `rngState`. This is what makes runs replayable
  and is currently **broken** in the old code (three different seeding schemes,
  one of them wall-clock). *(This is the determinism backbone — non-negotiable.)*
- **Single event collection.** `events: Record<EventId, GameEvent>`; `status` is
  the source of truth. The old `activeEvents`/`eventHistory` split and
  `MapLocation.eventId` pointer are gone (now selectors). Every place the old
  code migrates an event between arrays or nulls a `location.eventId` becomes a
  status write.
- **Config-driven, not hardcoded.** Props, lossStatuses, difficulties, roles,
  phases, scaling tiers, rest formula, movement costs, game-over threshold — all
  read from `GameConfig`. The engine should contain *no* magic numbers and *no*
  literal prop keys.
- **Batch tick, visual replay.** One `advanceTick` computes the whole next state;
  it emits a `DomainEvent[]` the UI uses to animate hero-by-hero. Engine never
  needs per-hero sequencing.
- **Emits domain events.** Each tick/action returns `{ state, events }` per the
  `EngineResult` contract, feeding the log slice + listeners.

---

## 4. Movement (new — replaces travel-calculator)

**Position model (Model B — heroes stand ON slot tiles).** A hero occupies a
slot's own tile when at a slot (base or event); roads are the travel network.
"At slot X" = standing on one of X's tiles. Hero carries `tileId` + `path:
TileId[]` (remaining route), replacing `locationId` + `travelTicksRemaining`.
Base is the centre block, on-map; at init the 4 heroes take the 4 distinct base
tiles (no stacking). On-event stacking (≤2 heroes converging on the same tile)
is handled in the frontend by a hover-fan of tokens.

**Pathfinding.** On assignment, BFS from the hero's current tile to the nearest
tile of the target slot, over a walkability predicate of `road ∪ {start tile} ∪
{target-slot tiles}` — other slots' tiles are blocked (no cutting through
blocks). Destination = the nearest target-slot tile reached. Store the resulting
tile sequence as `path`; the hero ends standing on that slot tile.

**Determinism of pathfinding.** Shortest-path alone is *not* deterministic (many
equal-length Manhattan routes). Pinned by two fixed orderings: (1) a fixed
neighbour-visit order in BFS (N, E, S, W); (2) a fixed tiebreak when multiple
target tiles tie on distance (lowest tile id). With both, fully deterministic.

**Per-tick advance.** Each tick, a travelling/returning hero consumes up to
`min(speed, floor(stamina / staminaCostPerCell))` tiles from the front of `path`,
spending `staminaCostPerCell` (flat 1) per tile moved — i.e. travel stamina = the
tiles actually moved, never a flat speed charge. Arrival (path empty) →
`working` (at an event) or `resting` (at base).

**Exhaustion.** Only when stamina hits **literally zero** mid-route: status →
`exhausted` for `exhaustedTurns`, refilling `staminaRefillPercent` of `maxStamina`
per exhausted turn, then resume the stored `path` (direction inferred from
`assignedEventId`: set → travelling, null → returning). Because `path` is stored,
resuming is trivial.

**Chaining — no auto-return.** A hero that completes an event does NOT
automatically head home. On win, or loss without a lossStatus, it becomes `idle`
**on the event slot** — assignable from there, so the player can chain it to a
new event (path computed from the current tile, not base) or `SEND_HOME` it. A
loss that applies a lossStatus forces `returning`. `idle` is therefore
position-agnostic (at base or on a finished event slot). **Rest and stamina
refill happen ONLY at base** — so chaining is cheap in time but drains stamina,
and the only refill is a round trip home. This replaces the old engine's
auto-return-on-completion.

**Event entry stamina cost.** Charged once when a hero *enters* an event (the
travelling→working transition), at the arrival point in tick orchestration (step
4) — `tickHero` itself never touches event stamina. The stamina at entry feeds
the win-prob multiplier at resolution (§5).

**Two-hero events.** Each assigned hero travels independently (own path, own
stamina). **Work begins only when all assigned heroes are present** at the event
(decided — the old `anyWorking` check flips to `allPresent`). Until the last
required hero arrives, `workTicksElapsed` does not advance.

**Stamina regen.** Mid-route exhaustion gives the partial
`movement.staminaRefillPercent` top-up only (enough to limp onward). A **full
refill to `maxStamina`** happens on completing base rest (`rest.baseTurns` dwell)
when the hero returns to `idle` at base. The two are deliberately separate, and
neither happens while idling on an event slot.

---

## 5. Resolution (migrate event-resolution + fix two issues)

**Effective properties.** Reuse the config-driven `getEffectiveProperties`
selector from types-v2 (base props + co-assigned aura + active lossStatus
penalty, virtual not stored). The old 4-prop version is replaced.

**Win probability (decided).** `winProb = avgCoverage × staminaMultiplier`,
where `avgCoverage` is the average per-axis coverage (above) of effective props
vs requirements, and `staminaMultiplier = min(1, staminaAtEntry /
event.staminaCost)`. No separate non-linear curve — the old `rawP² · 2` kink is
dropped; stamina is now the distinct second factor. (A gentle curve on coverage
remains a future tuning knob, but raw average is the starting point.)

**Stamina multiplier (decided).** A hero entering an event spends
`event.staminaCost`; if stamina at entry is below cost, the shortfall scales
win-prob proportionally (3 of 4 → ×0.75). `event.staminaCost` is a per-event
fixed value sampled from a pool, frozen at spawn — now present on the event type
(§7).

**Resolve-once (decided).** The outcome is decided **once**, deterministically,
when work completes (status → `completed`), and stored in `event.result`.
ACKNOWLEDGE and auto-dismiss only reveal/apply the stored result — they never
re-roll. This fixes the old click-vs-autodismiss divergence (different rng seeds
producing different outcomes for the same event).

**second_chance** replay and **aura** are skill-gated; dormant until the skills
phase (heroes have no skills before level 5). Keep the hooks, config-drive the
numbers later.

---

## 6. Difficulty — relative, coverage-based (was absolute, sum-based)

Old: `calcEventDifficulty` = sum of requirement values → bands 1/2/3, and the
spawner *picks* difficulty then generates requirements from hint ranges. New
(decided): difficulty is a **relative label** — the **average per-axis coverage**
(§1) of `requirements` against current `HeroProps` maps to `easy/medium/hard` via
`config.difficulties` `minCoverage` bands (≥0.9 easy, 0.7–0.9 medium, else hard).
Difficulty is a *function of party strength*, not absolute.

**Decided: live recompute, derived not stored.** Difficulty is recomputed as
heroes level, so a `hard` event can decay to `medium` while it sits on the map.
It is therefore **not stored** on the event — the stored field is removed from
types-v2 (§7); difficulty is an engine selector computed on read. The label the
player sees can change turn to turn; that's intended.

**Sub-question (minor, next-phase):** coverage against *which* hero
configuration — best single hero, best available pair for 2-slot events, or the
roster? Natural reading *(rec)*: the best achievable assignment for the event's
slot count. Not blocking; settle when the difficulty calc is built.

Consequence for the spawner: it no longer needs difficulty-keyed templates — it
samples content from **pools** and generates requirements, with difficulty
derived. The calc itself is next-phase; the spec fixes the model and data shapes
now.

---

## 7. Required `types-v2.ts` changes

The migration surfaced concrete gaps in the types. **Applied** in the current
types-v2:

1. **Event stamina cost — DONE.** `GameEvent` now has `staminaCost: number`
   (frozen at spawn, per-event, from a pool) for the stamina multiplier (§5).
2. **Difficulty removed from the event — DONE.** The stored `difficulty` field is
   gone; difficulty is a live-derived selector (§6). `EventDifficulty` and
   `DifficultyDefinition` (config bands) remain.
3. **Tasks vs bullets — already modelled.** Old events used `bullets: string[]`;
   types-v2 already uses `tasks: EventTask[]` with `propKey`. The spawner must
   populate `tasks` from `TaskTemplate` pools (clue-to-prop). No type change.

**Not needed (reconciled):** stamina regen at base reuses the existing rest
mechanic — a hero refills to `maxStamina` on completing base rest (`rest.baseTurns`
dwell), no new config field. The mid-route **exhausted** partial top-up
(`movement.staminaRefillPercent`) stays separate from this full base refill.

---

## 8. Tick algorithm (target shape; keeps the old sequence)

The old 12-step order is sound and is kept, re-expressed for the new model:

1. Guard: blocking phase (skill choice) / game over → no-op.
2. Advance rng-threaded clock.
3. lossStatus countdown (only at base: `idle`/`resting`).
4. Movement: advance `path` by speed/stamina (travel stamina = tiles moved);
   handle exhaustion; travelling→working, returning→resting on arrival; charge
   `event.staminaCost` at the travelling→working arrival point.
5. Work: in-progress events with ALL assigned heroes present increment
   `workTicksElapsed`; on completion → `completed`, **resolve-once** and store
   `result`. Then set each hero's next status by the chaining rule: win or
   loss-without-lossStatus → `idle` **on the event slot** (assignable, chainable);
   loss-WITH-lossStatus → forced `returning`. No auto-return otherwise.
6. Rest countdown at base (config rest formula); resting→idle on 0; full stamina
   refill to `maxStamina`. (Heroes idling on an event slot do NOT rest or refill.)
7. Auto-dismiss completed events past `completedTick + autoDismissTurns`: apply
   the *already-stored* result (xp on win, lossStatus on loss), free slot.
8. Expire `active` events past deadline → `expired`, increment missed count.
9. Game over at `missedEventCount ≥ config.maxMissedEvents`.
10. Recompute derived scaling (or expose as selectors).
11. Spawn if due and under `maxActiveEvents`.
12. Emit domain events for everything that happened.

Every step reads config and threads `rngState`; every event mutation is a status
write on the single record.

---

## 9. Decisions (all ruled)

1. **Coverage metric** — average of per-axis ratios (NOT radar-area).
   Order-insensitive; rewards covering every axis.
2. **Win-prob curve** — `winProb = avgCoverage × staminaMultiplier`, no extra
   curve. (Coverage curve is a later tuning knob only.)
3. **Stamina multiplier** — `min(1, staminaAtEntry / event.staminaCost)`,
   multiplies final win-prob. Confirmed.
4. **Difficulty: live** — recomputed as heroes level; can decay on the map.
   Therefore **derived, not stored** (field removed from types-v2). Coverage
   against the best achievable assignment *(rec, next-phase detail)*.
5. **Resolve-once** — outcome decided + stored at completion; acknowledge /
   auto-dismiss only reveal it. Confirmed (correctness fix).
6. **Stamina regen at base** — full refill on completing base rest
   (`rest.baseTurns` dwell). Reuses the rest mechanic; no new field. Mid-route
   exhausted top-up stays separate.
7. **Work presence** — work advances **only when all** assigned heroes are
   present. (`anyWorking` → `allPresent`.)
8. **Skills** — deferred. Keep hooks dormant (heroes have none before level 5);
   level / xp / unspent-point logic is live now.
9. **First event at init** — spawn one, with both refinements: (a) place it
   ~2 turns of travel from base (not adjacent) so the opening teaches movement;
   (b) seed it as relative-`easy` against starting heroes so the first loop is
   winnable and teaches the cycle before the difficulty curve bites.
10. **Event stamina-cost source** — per-event fixed value sampled from a pool,
    frozen at spawn (now `GameEvent.staminaCost`).

---

## 10. Suggested engine build order

1. Determinism backbone: thread `rngState`, delete `Date.now()`/ad-hoc seeds,
   port mulberry32 to the pure draw signature. *(Touches everything; do first.)*
2. Config-drive the property axes across resolution / loss-status / spawner
   (kill hardcoded keys).
3. Movement (Model B — heroes on slot tiles): BFS pathfinding over
   road∪start∪target-slot + per-tick path/stamina advance + exhaustion. Pure
   functions only; wired in step 4.
4. Single-event-record refactor of spawner / tick / player-handler; wire
   movement; ASSIGN (incl. chaining) + SEND_HOME; charge entry stamina at
   arrival; chaining (completion → idle-at-slot, or forced returning on
   lossStatus-loss).
5. Resolve-once + stamina multiplier in resolution.
6. Pools-based spawner + tasks; relative difficulty (next-phase calc).
7. Domain-event emission throughout.
8. Replace the placeholder engine behind `initGame`/`applyAction`; run the
   existing store tests (they should still pass) + new engine unit/replay tests.

Skills choice/effects and the final difficulty tuning are the last things in,
behind contracts that already exist.