// =============================================================================
// IGIMAGA — types.ts v2 (draft for discussion)
// =============================================================================
//
// ARCHITECTURE (as agreed)
//
//   ENGINE — pure TypeScript module. Owns GameState, PlayerAction, DomainEvent,
//            config & pool types. Signature: (ctx, state[, action]) →
//            { state, events }. No Redux imports anywhere in engine code;
//            runnable headless for simulation, balancing runs, replay, tests.
//
//   STORE  — Redux Toolkit adapter layer. RootState = { game, ui, settings,
//            log }. `game` is the engine's GameState verbatim; the game slice
//            delegates to engine functions. Listener middleware consumes the
//            DomainEvent stream for side effects (sound, animation triggers,
//            autosave); the log slice appends it as the turn feed / replay
//            trace.
//
//   SCOPE  — Hero skills are STUBBED (next phase). Difficulty calculation
//            (radar-area coverage), spawn scaling policy, and pathfinding are
//            engine logic (next phase); only their data shapes appear here.
//
//   VALUES — This file is types-only. Tuning values belong in config.ts,
//            content in pools.ts.
//
// =============================================================================

// -----------------------------------------------------------------------------
// §1 Shared primitives
// -----------------------------------------------------------------------------

export type HeroId = string; // stable id; Hero.name is display-only
export type EventId = number; // monotonic, from GameState.nextEventId
export type TileId = number; // row * map.size + col
export type SlotId = number;

// Config-defined string keys (legal values come from GameConfig definitions)
export type PropKey = string; // e.g. 'intelligence' — or 'kiwi'
export type LossStatusKey = string; // 'none' is reserved and always valid
export type EventDifficulty = string; // e.g. 'easy' | 'medium' | 'hard'
export type HeroRole = string; // e.g. 'operator'
export type GamePhase = string; // from GameConfig.phases

// Dynamic prop vector — axes defined by GameConfig.props, in config order.
// Used for hero stats AND event requirements (same radar chart domain).
export type HeroProps = Record<PropKey, number>;
export type EventRequirements = HeroProps;

// Normalized collection. Shape-compatible with Redux Toolkit's EntityState,
// so createEntityAdapter selectors can interop — but the engine maintains it
// by hand and never imports RTK.
export interface EntityCollection<Id extends string | number, T> {
  ids: Id[];
  entities: Record<Id, T>;
}

// -----------------------------------------------------------------------------
// §2 Config — definitions layer (data-driven; no hardcoded keys anywhere)
// -----------------------------------------------------------------------------

export interface PropDefinition {
  key: PropKey;
  label: string; // radar axis label
  max: number; // axis scale
  color: string; // CSS color for the prop bar fill (configurable per prop)
  deficitLossStatus?: LossStatusKey; // status inflicted when this prop is
  // the most-deficient axis on a loss
}

export interface LossStatusDefinition {
  key: LossStatusKey;
  label: string;
  restBonusTurns: number; // added to rest.baseTurns while recovering
  propPenalty?: Partial<HeroProps>; // applied virtually while active —
  // never baked into stored hero props
  durationTicks?: number; // for penalty-type statuses whose duration
  // is not derived from the rest formula
}

export interface DifficultyDefinition {
  key: EventDifficulty;
  label: string;
  minCoverage: number; // 0–1 lower bound of AVERAGE per-axis coverage
  // (mean over config.props of min(1, heroValue/req));
  // ordered ascending in config. NOT radar-area.
}

export interface RoleDefinition {
  key: HeroRole;
  label: string;
  description: string;
  baseProps: HeroProps; // starting prop vector
  baseSpeed: number; // cells per turn
  baseStamina: number;
}

export interface PhaseDefinition {
  key: GamePhase;
  label: string;
}

export interface MapConfig {
  blocksPerSide: number; // 5 in the current sketch → 24 event slots + base
  eventSize: number; // 2 → 2×2 blocks; 3 → 3×3; roads fixed at 1×1
  // tile grid: size = blocksPerSide * eventSize + blocksPerSide + 1
}

export interface MovementConfig {
  staminaCostPerCell: number;
  staminaRefillPercent: number; // 0–1 of maxStamina, per exhausted turn
  exhaustedTurns: number; // turns stopped when stamina depletes
}

// Ascending tier-by-tick; pick the highest minTick <= tick (same band-picking
// pattern as LossStatusGateTier/DifficultyDefinition).
export interface TickTier<T> {
  minTick: number;
  value: T;
}

// Ascending tier-by-totalHeroLevels; pick the highest minTotalHeroLevels <=
// state.totalHeroLevels.
export interface LevelTier<T> {
  minTotalHeroLevels: number;
  value: T;
}

// Per-generation-tier spawner ranges. "Generation tier" (easy/medium/hard) is
// a SPAWN-TIME target for requirement magnitude — distinct from the LIVE
// difficulty label (difficultyFromCoverage, step 2) computed against current
// heroes. taskCount tasks are sampled from pools.taskTemplates; each sampled
// task's propKey gets reqRange; other axes get baselineReq ("tasks ARE the
// hints", replacing the old hint-map).
export interface GenerationTierConfig {
  key: EventDifficulty;
  taskCount: [number, number];
  reqRange: [number, number]; // task-axis requirements (high — these are the "hot" axes)
  baselineReq: number; // fallback floor for non-task axes (unused if baselineReqRange set)
  baselineReqRange?: [number, number]; // if provided, non-task axes draw a random value in this range
  staminaCostRange: [number, number];
  ticksRequiredRange: [number, number];
  rewardXpRange: [number, number];
}

export interface EventConfig {
  maxHeroSlotsPerEvent: number;
  autoDismissTurns: number; // resolved_won: slot frees after this many ticks
  autoDismissLostTurns: number; // resolved_lost: slot frees after this many ticks
  deadlineTurns: number; // deadlineTick = spawnTick + deadlineTurns (vestigial
  // default; deadlineTurnTiers is the live-tiered version)
  initialSpawnInterval: number; // seeds GameState.spawnInterval (== tier@tick0)
  initialMaxActiveEvents: number; // seeds GameState.maxActiveEvents (== tier@4)

  // Scaling policy (step 6) — ascending tiers, same band-picking pattern as
  // lossStatusGateTiers/difficulties.
  spawnIntervalTiers: TickTier<number>[]; // ports calcSpawnInterval
  deadlineTurnTiers: TickTier<number>[]; // ports calcDeadlineTurns
  maxActiveEventsTiers: LevelTier<number>[]; // ports calcMaxActiveEvents

  // WHICH generation tier a new event targets — independent tiered weights
  // (ports the old tick-banded diffRoll; NOT forced to share
  // spawnIntervalTiers' bands, though it defaults to similar breakpoints).
  tierWeightsByTick: TickTier<Partial<Record<EventDifficulty, number>>>[];
  generationTiers: GenerationTierConfig[];

  // Flat probability a new event needs 2 heroes (capped by
  // maxHeroSlotsPerEvent). Independent of taskCount — a pools-template
  // mechanism (templates carrying their own heroSlotsRequired) is a deferred
  // future refinement.
  twoHeroEventChance: number;
}

export interface RestConfig {
  baseTurns: number;
  minTurns: number;
}

export interface SkillsConfig {
  // Level thresholds — defined in config so they can be tuned without code changes
  refillLevel: number; // basic: refill auto-granted at this level
  cleanUpLevel: number; // basic: cleanUp auto-granted at this level
  heroSkillLevel: number; // hero: skill choice offered at this level
  teamSkillLevel: number; // team: skill choice offered at this level

  // Hero skill bounds — draw range at acquisition; delta stored on AcquiredSkill
  minSpeedUp: number;
  maxSpeedUp: number;
  minStaminaUp: number;
  maxStaminaUp: number;
  minPropsUp: number;
  maxPropsUp: number;
  minPropXUp: number;
  maxPropXUp: number;
  minWinner: number;
  maxWinner: number; // eventsGranted range

  // Team skill bounds
  minGoodAsNewPenalty: number;
  maxGoodAsNewPenalty: number;
  minHorsePowerStamina: number;
  maxHorsePowerStamina: number;
  minHorsePowerSpeed: number;
  maxHorsePowerSpeed: number;
  minHorsePowerPenalty: number;
  maxHorsePowerPenalty: number;
  minNearMiss: number;
  maxNearMiss: number;
  minTimeWarp: number;
  maxTimeWarp: number;
}

// Gate on whether a LOSS applies a lossStatus at all (separate from WHICH
// status — that's deficitLossStatus, step 2). Ascending by minEventsResolved;
// pick the highest tier whose minEventsResolved <= state.totalEventsResolved.
// Replaces the old hardcoded lossStatusActivationChance(totalEventsResolved).
export interface LossStatusGateTier {
  minEventsResolved: number;
  chance: number; // 0–1
}

// XP→level scaling. xpToNextLevel = level * xpPerLevel after each level-up;
// +levelPointsPerLevel to unspentLevelPoints; loop capped at maxLevel.
// Skill-unlock-at-5/10/15 is dormant (skills deferred) — no branch for it yet.
export interface ProgressionConfig {
  xpPerLevel: number;
  levelPointsPerLevel: number;
  maxLevel: number;
  increaseStamina: number;
}

export interface GameConfig {
  heroCount: number;
  maxMissedEvents: number; // e.g. 10 → game over
  maxSkillCount: number; // safety cap: implicitly 4 (2 basics + 1 hero + 1 team)

  props: PropDefinition[]; // ORDERED — defines radar chart axes
  lossStatuses: LossStatusDefinition[];
  tiedDeficitFallback: LossStatusKey; // loss-status when a loss has no
  // deficit (hero fully covered the failed event) — also the floor for
  // deficit→kind. Ties among equal deficits resolve by props order.
  lossStatusGateTiers: LossStatusGateTier[]; // WHETHER a loss applies a status
  difficulties: DifficultyDefinition[];
  roles: RoleDefinition[];
  phases: PhaseDefinition[];
  progression: ProgressionConfig;

  map: MapConfig;
  movement: MovementConfig;
  events: EventConfig;
  rest: RestConfig;
  skills: SkillsConfig;
}

// -----------------------------------------------------------------------------
// §3 Content pools — sampled by the spawner based on game state
// -----------------------------------------------------------------------------

export interface TaskTemplate {
  text: string; // "crack the password", "protect the mayor"
  propKey: PropKey; // drives selection: tasks are the player-facing clue
  // to the requirement profile
}

export interface ContentPools {
  eventTitles: string[];
  taskTemplates: TaskTemplate[];
  heroNames: string[];
  heroSkillPool: SkillEntry[]; // 8 entries: speedUp, staminaUp, propsUp, propXUp×4, winner
  teamSkillPool: SkillEntry[]; // 6 entries: goodAsNew, horsePower, radarSight, nearMiss, timeWarp, clone
}

// -----------------------------------------------------------------------------
// §4 Map — generated once at game init from MapConfig; write-once session state
// -----------------------------------------------------------------------------

export type TileKind = 'road' | 'slot' | 'base';

export interface MapTile {
  id: TileId;
  row: number;
  col: number;
  kind: TileKind;
  slotId: SlotId | null; // set for 'slot' and 'base' tiles
}

export interface MapSlot {
  id: SlotId;
  kind: 'event' | 'base'; // spawner only targets kind 'event'
  blockRow: number; // 0..blocksPerSide-1
  blockCol: number;
  label: string; // "E12", "Center"
  // tileIds / entranceTileIds are DERIVED (slotTileIds / slotEntranceTiles)
  // from blockRow/blockCol + eventSize — never stored.
}

export interface MapState {
  size: number; // tiles per side
  tiles: MapTile[]; // length size², generated at init
  slots: MapSlot[]; // 24 event slots + 1 base in current sketch
}

// -----------------------------------------------------------------------------
// §5 Hero
// State machine (chaining model — heroes do NOT auto-return after an event):
//   idle → travelling → working → idle           (win, or loss w/o lossStatus)
//   idle → travelling → working → returning       (loss WITH lossStatus, forced)
//   idle --SEND_HOME--> returning → resting → idle (player sends hero home)
// 'exhausted' interrupts travelling/returning when stamina hits 0.
// On completion a hero stays put on the event slot as 'idle' (assignable from
// there — chain to the next event) unless a lossStatus forces it home. Rest and
// stamina refill happen ONLY at base.
// -----------------------------------------------------------------------------

export type HeroStatus =
  | 'idle' // assignable; standing at base OR on a finished event slot
  | 'travelling' // moving along path toward an event slot
  | 'working' // on the event slot; event.workTicksElapsed counting
  | 'returning' // moving along path back to base
  | 'exhausted' // stamina depleted mid-route; refilling
  | 'resting'; // at base; restTicksRemaining counting down

export interface HeroLossStatus {
  key: LossStatusKey; // 'none' | a GameConfig.lossStatuses key
  ticksRemaining: number; // ticks only at base; 0 when key is 'none'
}

// -----------------------------------------------------------------------------
// §5a Skills — data structures only (engine logic in next phase)
// -----------------------------------------------------------------------------

export type BasicSkillKind = 'refill' | 'cleanUp';
export type HeroSkillKind =
  | 'speedUp'
  | 'staminaUp'
  | 'propsUp'
  | 'propXUp'
  | 'winner';
export type TeamSkillKind =
  | 'goodAsNew'
  | 'horsePower'
  | 'radarSight'
  | 'nearMiss'
  | 'timeWarp'
  | 'clone';
export type SkillKind = BasicSkillKind | HeroSkillKind | TeamSkillKind;

// Static pool descriptor — name/description for UI display.
// propKey is set only on propXUp entries (one pool entry per prop).
export interface SkillEntry {
  kind: SkillKind;
  propKey?: PropKey;
  name: string;
  description: string;
}

// A pool entry enriched with a pre-rolled value (delta or eventsGranted),
// drawn at sample-time so the exact upgrade can be shown in the choice modal.
export interface PendingSkillOption extends SkillEntry {
  prerolledValue: number;
}

// A team skill pool entry enriched with pre-rolled values (drawn at sample-time
// so the exact effect can be shown in the team choice modal).
export interface PendingTeamSkillOption extends SkillEntry {
  delta?: number;        // nearMiss, timeWarp
  propPenalty?: number;  // goodAsNew, horsePower
  staminaDelta?: number; // horsePower
  speedDelta?: number;   // horsePower
}

// Acquired skill — delta/params drawn from RNG at acquisition time and stored
// on the entry for auditability and replay (never re-rolled from config bounds).
export type AcquiredSkill =
  // Basic — auto-granted at level threshold
  | { kind: 'refill'; acquiredTick: number }
  | { kind: 'cleanUp'; acquiredTick: number }
  // Hero — chosen from pool at heroSkillLevel
  | { kind: 'speedUp'; acquiredTick: number; delta: number }
  | { kind: 'staminaUp'; acquiredTick: number; delta: number }
  | { kind: 'propsUp'; acquiredTick: number; delta: number }
  | { kind: 'propXUp'; acquiredTick: number; propKey: PropKey; delta: number }
  | { kind: 'winner'; acquiredTick: number; eventsGranted: number }
  // Team — chosen from pool at teamSkillLevel; removed from pool after selection
  | { kind: 'goodAsNew'; acquiredTick: number; propPenalty: number }
  | {
      kind: 'horsePower';
      acquiredTick: number;
      staminaDelta: number;
      speedDelta: number;
      propPenalty: number;
    }
  | { kind: 'radarSight'; acquiredTick: number }
  | { kind: 'nearMiss'; acquiredTick: number; delta: number }
  | { kind: 'timeWarp'; acquiredTick: number; delta: number }
  | { kind: 'clone'; acquiredTick: number };

export interface Hero {
  id: HeroId;
  name: string; // display-only
  role: HeroRole;

  // Match domain (radar) — base values; effective values (penalties etc.)
  // are computed at resolution time, never stored
  props: HeroProps;

  // Progression
  level: number;
  xp: number;
  xpToNextLevel: number;
  unspentLevelPoints: number; // spend anytime via SPEND_LEVEL_POINT

  // Traversal domain — deliberately OUTSIDE props
  speed: number; // cells per turn
  stamina: number; // current; depletes per cell moved
  maxStamina: number;

  // State machine
  status: HeroStatus;
  lossStatus: HeroLossStatus;

  // Position & route
  tileId: TileId; // current position
  path: TileId[]; // remaining route (BFS over roads, computed at
  // assignment); [] when stationary
  assignedEventId: EventId | null;
  returningHome: boolean; // committed to SEND_HOME but turn not ended yet

  // Countdowns
  restTicksRemaining: number;
  exhaustedTicksRemaining: number;

  // Skills — acquired over the hero's lifetime (max maxSkillCount)
  skills: AcquiredSkill[];
  pendingRefill: boolean; // refill armed, fires on next stamina depletion
  lossStatusShield: boolean; // cleanUp armed, blocks next lossStatus application
  winnerMode: { eventsRemaining: number } | null; // active winner streak countdown
  cloneActive: boolean; // hero counts as 2 slots in a 2-hero event
}

// -----------------------------------------------------------------------------
// §6 Event
// Single canonical collection; status is the source of truth. Views
// (active / won / lost / history) are selectors, not stored arrays.
// -----------------------------------------------------------------------------

export type EventStatus =
  | 'active' // on map, awaiting assignment; expires at deadlineTick
  | 'in_progress' // heroes assigned (travelling or working); never expires
  | 'completed' // work done; awaiting click or auto-dismiss;
  // slot stays BLOCKED until resolution
  | 'resolved_won'
  | 'resolved_lost'
  | 'expired'; // increments missedEventCount

export interface EventTask {
  id: number;
  text: string; // player-facing clue line
  propKey: PropKey; // internal; optionally surfaced on result screen
}

export interface EventResult {
  won: boolean;
  winProbability: number; // 0–1; = avgCoverage × staminaMultiplier
  coverage: number; // average per-axis coverage at resolution (0–1);
  // same metric the difficulty label is derived from
  xpAwarded: number; // per assigned hero
  lossStatusApplied: Partial<Record<HeroId, LossStatusKey>>;
}

export interface GameEvent {
  id: EventId;
  slotId: SlotId; // geometry lives on the slot, not the event

  // Narrative
  title: string;
  tasks: EventTask[];

  // Mechanics — fixed at spawn
  requirements: EventRequirements;
  staminaCost: number; // consumed by each hero on ENTERING the event;
  // shortfall scales win probability (per-event value from a pool)
  heroSlotsRequired: number; // 1..config.events.maxHeroSlotsPerEvent
  rewardXp: number;
  spawnTick: number;
  deadlineTick: number;
  ticksRequired: number; // work duration
  // NOTE: difficulty is NOT stored. It is a RELATIVE label (easy/medium/hard)
  // derived live from average-coverage of requirements vs current HeroProps,
  // so it can decay as heroes level. Compute via an engine selector, never
  // freeze it on the event. EventDifficulty (the type) + DifficultyDefinition
  // (config bands) remain; only the stored field is gone.

  // Runtime
  status: EventStatus;
  assignedHeroIds: HeroId[];
  workTicksElapsed: number;
  completedTick: number | null; // auto-dismiss at completedTick +
  // config.events.autoDismissTurns
  result: EventResult | null;
}

// -----------------------------------------------------------------------------
// §7 Game state & root Game object
// -----------------------------------------------------------------------------

export interface GameState {
  tick: number; // advances ONLY on ADVANCE_TICK (no timer)
  phase: GamePhase;
  gameOver: boolean; // missedEventCount reached config.maxMissedEvents
  score: number;
  missedEventCount: number;
  wonEventCount: number;
  lostEventCount: number;

  // Engine-maintained aggregates (recomputed on level-up / resolution writes)
  totalHeroLevels: number;
  totalEventsResolved: number; // feeds lossStatusGateTiers

  // Entities
  heroes: EntityCollection<HeroId, Hero>;
  events: EntityCollection<EventId, GameEvent>; // ALL statuses
  map: MapState; // write-once after init

  // Spawn control — current values; engine scaling policy updates them
  nextEventId: EventId;
  nextEventSpawnTick: number;
  spawnInterval: number;
  maxActiveEvents: number;

  // Skills — team-scope state
  availableTeamSkillPool: TeamSkillKind[]; // shrinks as heroes acquire team skills
  radarSightActive: boolean; // set when any hero acquires radarSight
  pendingHeroSkillChoices: Array<{ heroId: HeroId; options: PendingSkillOption[] }>; // queued hero choice dialogs
  pendingTeamSkillChoices: Array<{ heroId: HeroId; options: PendingTeamSkillOption[] }>; // queued team choice dialogs

  // Determinism — seeded PRNG state; with the action log this makes any
  // game replayable bit-for-bit
  rngState: number;
}

export interface Game {
  name: string;
  description?: string;
  state: GameState;
}

// -----------------------------------------------------------------------------
// §8 Player actions — the only inputs the engine accepts besides ticks
// -----------------------------------------------------------------------------

export type PlayerAction =
  | { type: 'ASSIGN_HERO'; heroId: HeroId; eventId: EventId } // also chains an
  // idle-at-slot hero to a new event (path from current tile, not base)
  | { type: 'UNASSIGN_HERO'; heroId: HeroId } // abort a travelling/working hero
  | { type: 'SEND_HOME'; heroId: HeroId } // commit hero to return home (stays idle until ADVANCE_TICK)
  | { type: 'CANCEL_SEND_HOME'; heroId: HeroId } // cancel a pending SEND_HOME within same turn
  | { type: 'SPEND_LEVEL_POINT'; heroId: HeroId; propKey: PropKey }
  | { type: 'CHOOSE_HERO_SKILL'; heroId: HeroId; kind: HeroSkillKind; propKey?: PropKey }
  | { type: 'CHOOSE_TEAM_SKILL'; heroId: HeroId; kind: TeamSkillKind }
  | { type: 'ACKNOWLEDGE_RESULT'; eventId: EventId }
  | { type: 'ADVANCE_TICK' };

// -----------------------------------------------------------------------------
// §9 Domain events — emitted by the engine alongside the new state.
// Consumers: log slice (turn feed + replay trace), listener middleware
// (sound, animation, autosave). One mechanism, three uses.
// -----------------------------------------------------------------------------

export type DomainEvent = { tick: number } & (
  | { type: 'game_started' }
  | { type: 'event_spawned'; eventId: EventId; slotId: SlotId }
  | { type: 'event_expired'; eventId: EventId }
  | { type: 'event_completed'; eventId: EventId }
  | { type: 'event_resolved'; eventId: EventId; won: boolean; auto: boolean }
  | { type: 'hero_assigned'; heroId: HeroId; eventId: EventId }
  | { type: 'hero_unassigned'; heroId: HeroId; eventId: EventId }
  | { type: 'hero_arrived'; heroId: HeroId; eventId: EventId }
  | { type: 'hero_returned'; heroId: HeroId }
  | { type: 'hero_exhausted'; heroId: HeroId; tileId: TileId }
  | { type: 'hero_recovered'; heroId: HeroId }
  | { type: 'hero_rested'; heroId: HeroId }
  | { type: 'hero_leveled_up'; heroId: HeroId; level: number }
  | { type: 'hero_skill_unlocked'; heroId: HeroId; skill: AcquiredSkill }
  | { type: 'hero_skill_choice_available'; heroId: HeroId; options: PendingSkillOption[] }
  | { type: 'team_skill_choice_available'; heroId: HeroId; options: PendingTeamSkillOption[] }
  | { type: 'loss_status_applied'; heroId: HeroId; key: LossStatusKey }
  | { type: 'loss_status_cleared'; heroId: HeroId; key: LossStatusKey }
  | { type: 'phase_changed'; phase: GamePhase }
  | { type: 'game_over'; reason: 'missed_events' }
);

// -----------------------------------------------------------------------------
// §10 Engine API — function shapes the engine module exports.
// Pure: same inputs → same outputs; rng lives in GameState.rngState.
// -----------------------------------------------------------------------------

export interface GameContext {
  config: GameConfig;
  pools: ContentPools;
}

export interface EngineResult {
  state: GameState;
  events: DomainEvent[];
}

export type InitGameFn = (
  ctx: GameContext,
  options: { name: string; seed: number },
) => { game: Game; events: DomainEvent[] };

export type ApplyActionFn = (
  ctx: GameContext,
  state: GameState,
  action: PlayerAction,
) => EngineResult;

// -----------------------------------------------------------------------------
// §11 Store layer (Redux Toolkit) — slices per the agreed taxonomy.
// `game` holds the engine state verbatim; ui/settings/log are UI-side and
// never enter saves or the engine.
// -----------------------------------------------------------------------------

export interface UiState {
  selectedSlotId: SlotId | null; // from onSlotClick — the SLOT, not an event id
  // (a slot's occupant changes over a run via chaining/respawn — look up the
  // current event via getEventOccupancy(slotId), don't store an EventId here)
  selectedHeroId: HeroId | null;
  hoveredTileId: TileId | null;
  modal:
    | { kind: 'event_result'; eventId: EventId }
    | { kind: 'game_over' }
    | null;
  pendingSkillNotifications: Array<{ heroId: HeroId; skill: AcquiredSkill }>;
}

export interface SettingsState {
  soundEnabled: boolean;
  animationsEnabled: boolean;
  language: string; // 'tr' | 'en' | ...
}

export type LogEntry = DomainEvent & { id: number };

export interface LogState {
  entries: LogEntry[];
  nextId: number;
}

export interface RootState {
  game: GameState;
  ui: UiState;
  settings: SettingsState;
  log: LogState;
}
