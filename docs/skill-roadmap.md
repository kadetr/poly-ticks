# Skill System Roadmap

## Phase 9a — Data Structures (current scope)

Only types, config, and pools. No engine logic or UI.

| Step | What | Rationale |
|------|------|-----------|
| 1 | `HeroSkill` discriminated union type + `BasicSkillKind`, `HeroSkillKind`, `TeamSkillKind` | Foundation everything else builds on |
| 2 | Basic skills pool (`refill`, `cleanUp`) + level thresholds in config | Simplest shape — auto-acquired, no choice, establishes the pattern |
| 3 | Hero skills pool (speedUp, staminaUp, propsUp, propXUp×4) + config bounds | All permanent stat mutations — uniform shape `{ kind, delta }` |
| 4 | Team skills pool (nearMiss, radarSight, timeWarp, goodAsNew, horsePower) + config bounds | Build up from simplest (flag/scalar) to multi-draw |
| 5 | `winner` hero skill + `winnerMode` field on Hero | Transient state field needed on Hero type — do after permanent skills are settled |
| 6 | `clone` team skill + `cloneActive` flag on Hero | Most complex, define last so the type shape is informed by everything else |
| 7 | `availableTeamSkillPool` on `GameState` | Team pool depletion mechanic — add once all team skill types are defined |

---

## Phase 9b — Engine Logic (next idea)

| Order | Skill | Why this order |
|-------|-------|----------------|
| 1 | `refill` | Simplest conditional trigger |
| 2 | `cleanUp` | Same pattern, adds `lossStatusShield` flag |
| 3 | `nearMiss` | Single scalar mutation, immediate |
| 4 | `radarSight` | Boolean flag flip only |
| 5 | `timeWarp` | Loop over active events, bump `deadlineTick` |
| 6 | `speedUp` / `staminaUp` | Permanent scalar on hero |
| 7 | `propsUp` / `propXUp` | Same pattern, prop variants |
| 8 | `goodAsNew` | Team scope, multi-hero, straightforward |
| 9 | `horsePower` | Team scope, three draws |
| 10 | `winner` | Transient state + resolution override + stamina multiplier |
| 11 | `clone` | Last — most invasive assignment logic change |

---

## Phase 9c — UI (later idea)

- Basic modal: notify player on level-up (L5, L10), player clicks OK
- Hero/team choice modal: show 3 random skills, player picks 1 (L8, L12)
- Winner mode indicator on hero card / token
- radarSight radar overlay on event slots

---

## Phase 9a Starting Point Design

### Core type

```ts
// types.ts additions

// --- Skill kinds by category ---
export type BasicSkillKind = 'refill' | 'cleanUp';
export type HeroSkillKind = 'speedUp' | 'staminaUp' | 'propsUp' | 'propXUp' | 'winner';
export type TeamSkillKind =
  | 'goodAsNew' | 'horsePower' | 'radarSight'
  | 'nearMiss' | 'timeWarp' | 'clone';
export type SkillKind = BasicSkillKind | HeroSkillKind | TeamSkillKind;

// --- Per-skill shapes (delta stored at acquisition — not re-rolled later) ---
export type AcquiredSkill =
  // Basic
  | { kind: 'refill';      acquiredTick: number }
  | { kind: 'cleanUp';     acquiredTick: number }
  // Hero
  | { kind: 'speedUp';     acquiredTick: number; delta: number }
  | { kind: 'staminaUp';   acquiredTick: number; delta: number }
  | { kind: 'propsUp';     acquiredTick: number; delta: number }
  | { kind: 'propXUp';     acquiredTick: number; propKey: PropKey; delta: number }
  | { kind: 'winner';      acquiredTick: number; eventsGranted: number }
  // Team
  | { kind: 'goodAsNew';   acquiredTick: number; propPenalty: number }
  | { kind: 'horsePower';  acquiredTick: number; staminaDelta: number; speedDelta: number; propPenalty: number }
  | { kind: 'radarSight';  acquiredTick: number }
  | { kind: 'nearMiss';    acquiredTick: number; delta: number }
  | { kind: 'timeWarp';    acquiredTick: number; delta: number }
  | { kind: 'clone';       acquiredTick: number }
```

### New Hero fields

```ts
// Added to Hero interface
skills: AcquiredSkill[];             // max 4: 2 basics + 1 hero + 1 team
pendingRefill: boolean;              // refill armed but not yet triggered
lossStatusShield: boolean;           // cleanUp armed, blocks next lossStatus
winnerMode: { eventsRemaining: number } | null;  // active winner streak
cloneActive: boolean;                // hero fills 2 slots in a 2-hero event
```

### New GameState field

```ts
// Added to GameState
availableTeamSkillPool: TeamSkillKind[];  // initialised with all 6 kinds; shrinks on acquisition
```

### Config additions (config/index.ts)

```ts
maxSkillCount: number;           // safety cap — implicitly 4 (2+1+1) but explicit for clarity

skills: {
  basicSkills: {
    refillLevel: number;         // 5
    cleanUpLevel: number;        // 10
  };
  heroSkillLevel: number;        // 8
  teamSkillLevel: number;        // 12

  // Bounds — one draw at acquisition, stored on the skill entry
  minSpeedUp: number;   maxSpeedUp: number;
  minStaminaUp: number; maxStaminaUp: number;
  minPropsUp: number;   maxPropsUp: number;
  minPropXUp: number;   maxPropXUp: number;
  minWinner: number;    maxWinner: number;

  minGoodAsNewPenalty: number;   maxGoodAsNewPenalty: number;
  minHorsePowerStamina: number;  maxHorsePowerStamina: number;
  minHorsePowerSpeed: number;    maxHorsePowerSpeed: number;
  minHorsePowerPenalty: number;  maxHorsePowerPenalty: number;
  minNearMiss: number;           maxNearMiss: number;
  minTimeWarp: number;           maxTimeWarp: number;
};
```

### Skill pool (pools/index.ts)

```ts
// SkillPool — static descriptors; deltas are NOT stored here (rolled at acquisition)
export interface SkillEntry {
  kind: SkillKind;
  name: string;
  description: string;
}

heroSkillPool: SkillEntry[];    // speedUp, staminaUp, propsUp, propXUp×4, winner (8 entries)
teamSkillPool: SkillEntry[];    // goodAsNew, horsePower, radarSight, nearMiss, timeWarp, clone (6 entries)
// basics are not pooled — auto-assigned at level threshold
```

### Key design decisions

- **Delta stored on skill entry, not re-rolled**: `{ kind: 'speedUp', delta: 3 }` — the exact value is recorded, making the game fully replayable from the action log + seed. Never re-derive it from config bounds after acquisition.
- **`propXUp` vs 4 separate kinds**: one kind with a `propKey` field — cleaner union, single config param pair, engine handles all 4 in one branch.
- **`winner` stores `eventsGranted` not `eventsRemaining`**: `eventsRemaining` is the live counter on `winnerMode`; the original grant is on the skill entry for display/audit. Both fields exist but serve different purposes.
- **`clone` is data-only in 9a**: just the `cloneActive: boolean` flag. The assignment engine change (treat hero as filling 2 slots) happens in 9b.
- **Team pool on `GameState`, not config**: `availableTeamSkillPool` is mutable game state — it shrinks when heroes acquire team skills. The static descriptor list lives in pools, the runtime availability lives in state.
