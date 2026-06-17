# Engine Build — Step 3 Plan: Movement (pathfinding · stamina · exhaustion)

**Goal.** Heroes traverse the road network tile-by-tile: BFS pathfinding to a
target slot, per-tick advance limited by speed and stamina, exhaustion at zero,
and the arrival/rest/exhaust transitions of the hero state machine — under
**Model B** (heroes stand on slot tiles) and the **chaining** model (no
auto-return).

**Why it's different from steps 1–2.** First *spatial* step (leans on `map.ts`
geometry) and first to encode the hero state machine's movement half. Still pure
and deterministic — no RNG (movement draws none), so the step-1 purity test keeps
holding.

**Decisions settled (8.1–8.3):** Model B; travel stamina = tiles moved; chaining
confirmed (no auto-return, idle-at-slot, SEND_HOME, lossStatus-loss forces
return); event entry stamina charged at arrival (step 4, not `tickHero`); pure
functions only this step.

---

## 1. Position model — Model B (settled)

Heroes stand **on a slot's own tiles** when at a slot (base or event); roads are
the travel network. "At slot X" = standing on one of X's tiles.

- **Init:** the 4 heroes take the 4 distinct base tiles (the centre block is
  2×2 = 4 tiles), so no stacking at start.
- **On-event stacking** (≤2 heroes converging on the same tile) is a frontend
  concern — hover-fan of tokens with initials. The engine allows shared tiles
  (no collisions).
- **Chaining fit:** a finished hero stays standing on the event slot as `idle`;
  the next assignment paths *from that slot tile*. Model B is the natural fit for
  this (the hero departs from where it stands).

---

## 2. Scope

**In scope — pure functions, tested in isolation (NOT wired into the tick yet):**
- `findPath` — BFS to the nearest target-slot tile.
- `tickHero` — one hero, one tick: advance / deplete stamina / exhaust / arrive /
  rest-countdown / exhaust-countdown.
- `initGame` hero placement → the 4 base tiles (Model B).

**Out of scope (later steps):**
- Wiring `tickHero` into `advanceTick` and `findPath` into `ASSIGN_HERO`/
  `SEND_HOME` — that's the **step-4** tick/player-handler/spawner refactor. Step 3
  mirrors step 2: build pure functions, prove them, wire during integration.
- **Chaining transitions** (completion → idle-at-slot, or forced `returning` on
  lossStatus-loss; `SEND_HOME`) — these are completion/assignment logic, **step
  4/5**. `tickHero` must NOT auto-return; it only advances movement statuses.
- **Event-entry stamina cost + win-prob multiplier** — `tickHero(config, hero)`
  has no event in scope, so entry cost is charged at the arrival point in step-4
  orchestration; the multiplier is read at resolution (**step 5**). Step 3 touches
  only *travel* stamina.
- Event work progress / completion (`workTicksElapsed`) — event-side, step 4/5.
- `lossStatus` countdown at base — nothing assigns a lossStatus until resolution
  (step 5), so it lands then.

So step 3 owns **travelling→working** (arrive at event) and
**returning→resting→idle** (arrive home, rest, full refill), plus **exhausted**.
It does *not* own **idle→travelling** (assignment), **working→idle/returning**
(completion+chaining), or **SEND_HOME** — those feed heroes *into* the statuses
step 3 advances.

---

## 3. Movement rules (settled)

1. **Cells per tick** = `min(speed, floor(stamina / movement.staminaCostPerCell))`.
   With cost 1, `min(speed, stamina)`. Step that many tiles off the front of
   `hero.path`; `tileId` = last tile stepped; **stamina decremented by the tiles
   actually moved** (× costPerCell) — never a flat speed charge.
2. **Exhaustion** fires only when stamina reaches **literally 0** with path
   remaining: status → `exhausted`, `exhaustedTicksRemaining =
   movement.exhaustedTurns`.
3. **Exhausted recovery**: each exhausted tick, refill
   `movement.staminaRefillPercent × maxStamina` (clamped) and decrement the
   counter; at 0, resume the prior direction (inferred from `assignedEventId`:
   set → travelling; null → returning).
4. **Arrival**: path empties while travelling → `working`; while returning →
   `resting` with `restTicksRemaining = restTurns(config, lossStatus.key, hero)`
   (the step-2 function).
5. **Rest → idle**: `restTicksRemaining` counts down; at 0 → `idle` at base, and
   **stamina refills to `maxStamina`** (full refill on completing base rest —
   separate from the partial exhausted top-up, and never while idling on an event
   slot).
6. **No collisions** — heroes may share a tile.

---

## 4. Pathfinding (`findPath`)

`findPath(map, fromTileId, targetSlot): TileId[]`
- BFS from `fromTileId` to the **nearest tile of `targetSlot`**, over walkable =
  `road ∪ {start tile} ∪ {target-slot tiles}`. Other slots' tiles are blocked
  (no cutting through blocks). Returns the tile sequence to walk
  (start-exclusive, target-inclusive); `[]` if already on a target tile.
- **Determinism**: fixed neighbour order **N, E, S, W**; among equidistant target
  tiles, lowest tile id wins. Reproducible.
- Pure; needs `map`, no RNG.

---

## 5. Files

**New**
```
src/engine/pathfinding.ts        findPath (BFS, road∪start∪target-slot)
src/engine/movement.ts           tickHero (per-hero per-tick transform)
src/engine/pathfinding.test.ts
src/engine/movement.test.ts
```

**Changed**
```
src/engine/index.ts              buildHeroes → 4 distinct base tiles (Model B);
                                 re-export findPath / tickHero
```

No further `types-v2` change for step 3 (the chaining/SEND_HOME/idle updates were
already applied in the foundation pass). No new config fields — uses
`movement.{staminaCostPerCell, staminaRefillPercent, exhaustedTurns}` and
`rest.{baseTurns,minTurns}` (via step-2 `restTurns`).

---

## 6. Key functions & contracts

- `findPath(map: MapState, from: TileId, target: MapSlot): TileId[]` — §4.
- `tickHero(config: GameConfig, hero: Hero): Hero` — pure; dispatches on
  `hero.status`:
  - `travelling` / `returning` → advance per §3.1–3.4
  - `exhausted` → recover per §3.3
  - `resting` → countdown per §3.5
  - `idle` / `working` → unchanged (driven by assignment / work / completion
    elsewhere — `tickHero` never auto-returns)
  No `map` needed — it consumes the stored `path` that `findPath` produced at
  assignment time.

---

## 7. Tests

**`pathfinding.test.ts`**
- Shortest path to a 2×2 slot's nearest tile; route is road-only except the
  final step onto the slot tile; never routes through other slots.
- **Determinism**: same inputs → identical path; N/E/S/W order + lowest-id
  tiebreak give a stable route where ties exist.
- Already on a target tile → empty path.

**`movement.test.ts`** — one per state-machine branch:
- Travels `min(speed, stamina)` tiles/tick; `tileId`/`stamina` update; path
  shrinks from the front; stamina drops by tiles moved.
- Stamina to exactly 0 with path left → `exhausted`, counter set.
- Exhausted tick refills `staminaRefillPercent × max` and counts down; at 0
  resumes travelling (assignedEventId set) or returning (null).
- Arrival travelling → `working`; arrival returning → `resting` with correct
  `restTicksRemaining`.
- Rest counts down → `idle` with stamina restored to `maxStamina`.
- `idle`/`working` pass through unchanged (no auto-return).

**Init**
- After `initGame`, the 4 heroes sit on the **4 distinct base tiles** (none
  equal) — locks Model B's placement.

Plus standing guards: `tsc -b` clean; no-`Date.now`/`Math.random` scan green
(movement is RNG-free); full suite green; step-1 purity test still holds
(`tickHero` isn't wired into the tick this step).

---

## 8. What this unblocks

Step 4 (integration) calls `findPath` in `ASSIGN_HERO` (and chaining) and
`SEND_HOME` to set a hero's `path` + direction, maps heroes through `tickHero` in
the refactored `advanceTick`, charges entry stamina at arrival, and applies the
chaining transitions on completion. With movement proven in isolation here, step
4 is wiring + event-state handling, not new movement logic. The replay property
carries through: pathfinding and movement are deterministic, so the whole travel
system is reproducible from a seed.