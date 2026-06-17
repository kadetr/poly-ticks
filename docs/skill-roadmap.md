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

## Phase 9b — Basic Skills: Engine + UI

Scope: `refill` and `cleanUp` only. Validates the full skill pipeline (acquisition → state → effect → UI notification) before any choice mechanics are introduced.

### Engine

| Step | What |
|------|------|
| 1 | In `awardXpAndLevelUp` (resolution.ts): on level-up to `skills.refillLevel` (5), auto-append `{ kind: 'refill', acquiredTick }` to `hero.skills`; set `pendingRefill: true` |
| 2 | In `awardXpAndLevelUp`: on level-up to `skills.cleanUpLevel` (10), auto-append `{ kind: 'cleanUp', acquiredTick }` to `hero.skills`; set `lossStatusShield: true` |
| 3 | In `chargeArrivalStamina` or home-arrival logic: if hero arrives at base and `pendingRefill: true`, refill `stamina` to `maxStamina`, clear flag |
| 4 | In `lossStatusGate` (resolution.ts): if `hero.lossStatusShield: true`, block the lossStatus application, clear the shield |

### UI

| Step | What |
|------|------|
| 5 | `hero_level_up` domain event already fires — add `skillUnlocked?: AcquiredSkill` field to it |
| 6 | In `listeners.ts`: on `hero_level_up` with `skillUnlocked`, push a notification entry to a new `notificationsSlice` |
| 7 | Notification modal: dismiss-only (no choice), shows "Hero [Name] reached Level [N] — [Skill Name] unlocked." |

---

## Phase 9c — Remaining Skills (one task per skill)

Each task covers engine logic + UI for that skill. Skills requiring a player choice (L8 hero skill, L12 team skill) share a choice modal introduced in Task 1 (nearMiss is the first task but the modal is built once and reused).

| Task | Skill(s) | Engine | UI |
|------|----------|--------|----|
| 1 | `nearMiss` | On acquisition: decrement `state.missedEventCount` by `delta` (clamped to 0) | Choice modal (hero skill at L8): show 3 random picks from heroSkillPool, player picks 1 |
| 2 | `radarSight` | On acquisition: set `state.radarSightActive = true` | Radar chart on event slot shows full requirement axes when `radarSightActive` |
| 3 | `timeWarp` | On acquisition: add `delta` to `deadlineTick` on all active events | No extra UI beyond choice modal |
| 4 | `speedUp` + `staminaUp` | On acquisition: add `delta` to `hero.speed` / `hero.maxStamina` (permanent) | No extra UI beyond choice modal |
| 5 | `propsUp` + `propXUp` | On acquisition: add `delta` to all props / the specific `propKey` (permanent) | No extra UI beyond choice modal |
| 6 | `goodAsNew` | On acquisition: refill all heroes' stamina to max, clear all lossStatuses, apply `propPenalty` to all props | Team skill choice modal at L12 (reuses modal, draws from `availableTeamSkillPool`, removes chosen kind from pool) |
| 7 | `horsePower` | On acquisition: add `staminaDelta` to all heroes' `maxStamina`, `speedDelta` to `speed`, apply `propPenalty` to all props | Reuses team choice modal |
| 8 | `winner` | On acquisition: set `hero.winnerMode = { eventsRemaining: eventsGranted }`; in resolution: if `winnerMode` active, force win outcome, apply 1.5× stamina cost, decrement counter (clear when 0) | Winner mode indicator on hero card / token |
| 9 | `clone` | On acquisition: set `hero.cloneActive = true`; in assignment: if `cloneActive`, hero counts as filling both slots of a 2-hero event | Clone indicator on hero card |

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
