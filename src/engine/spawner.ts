// =============================================================================
// engine/spawner.ts — pools-based event spawner.
//
// "Generation tier" (easy/medium/hard) is a SPAWN-TIME target for requirement
// magnitude — distinct from the LIVE difficulty label (difficultyFromCoverage,
// step 2) computed against current heroes. Slot occupancy waits for
// autoDismissTurns after resolution (no new status/fields — computed check).
// All randomness here (which slot, which tier, which tasks, which ranges) is
// legitimate variety-RNG, drawn from the SAME mutable cursor as step 5
// (resolveCompletedEvents) — same in-place-mutation pattern, no new threading.
// =============================================================================

import type {
  EventDifficulty,
  EventId,
  EventRequirements,
  EventTask,
  GameConfig,
  GameContext,
  GameEvent,
  GameState,
  LevelTier,
  MapSlot,
  TickTier,
} from '../types';
import type { RngCursor } from './rng';
import { findPath } from './pathfinding';

/** Pick the highest tier whose minTick <= tick. */
export function pickTickTier<T>(tiers: TickTier<T>[], tick: number): T {
  let value = tiers[0]?.value as T;
  for (const tier of tiers) {
    if (tick >= tier.minTick) value = tier.value;
  }
  return value;
}

/** Pick the highest tier whose minTotalHeroLevels <= totalHeroLevels. */
export function pickLevelTier<T>(tiers: LevelTier<T>[], totalHeroLevels: number): T {
  let value = tiers[0]?.value as T;
  for (const tier of tiers) {
    if (totalHeroLevels >= tier.minTotalHeroLevels) value = tier.value;
  }
  return value;
}

/**
 * Is this slot occupied? active/in_progress -> always. resolved_won/lost ->
 * occupied while tick - completedTick < autoDismissTurns, then free. No new
 * status/fields - purely computed from existing event records.
 */
export function isSlotOccupied(config: GameConfig, state: GameState, slotId: number, tick: number): boolean {
  for (const id of state.events.ids) {
    const e = state.events.entities[id];
    if (e.slotId !== slotId) continue;
    if (e.status === 'active' || e.status === 'in_progress') return true;
    if (e.status === 'resolved_won' || e.status === 'resolved_lost') {
      const dismissTurns = e.status === 'resolved_lost' ? config.events.autoDismissLostTurns : config.events.autoDismissTurns;
      const dismissed = tick - (e.completedTick ?? tick) >= dismissTurns;
      if (!dismissed) return true;
    }
  }
  return false;
}

/**
 * Weighted pick of a generation tier from tierWeightsByTick. Falls back to
 * the first configured generationTier if weights are empty/zero.
 */
export function pickGenerationTier(config: GameConfig, rng: RngCursor, tick: number): EventDifficulty {
  const weights = pickTickTier(config.events.tierWeightsByTick, tick);
  const entries = Object.entries(weights).filter(([, w]) => (w ?? 0) > 0) as Array<[EventDifficulty, number]>;
  const total = entries.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return config.events.generationTiers[0]?.key ?? 'easy';

  const roll = rng.next() * total;
  let acc = 0;
  for (const [key, w] of entries) {
    acc += w;
    if (roll < acc) return key;
  }
  return entries[entries.length - 1][0];
}

/**
 * Candidate event slots not currently occupied, optionally filtered further
 * (e.g. first-event placement). Among candidates, prefer those FARTHEST
 * (max min-Manhattan-distance in block coords) from existing active/
 * in_progress events; tie-break via rng.pick (legitimate variety-RNG).
 * Returns null if no candidate.
 */
export function pickSpawnLocation(
  config: GameConfig,
  state: GameState,
  rng: RngCursor,
  tick: number,
  candidateFilter?: (slot: MapSlot) => boolean,
): MapSlot | null {
  let candidates = state.map.slots.filter(
    (s) => s.kind === 'event' && !isSlotOccupied(config, state, s.id, tick),
  );
  if (candidateFilter) candidates = candidates.filter(candidateFilter);
  if (candidates.length === 0) return null;

  const activeSlotIds = state.events.ids
    .map((id) => state.events.entities[id])
    .filter((e) => e.status === 'active' || e.status === 'in_progress')
    .map((e) => e.slotId);
  const activeSlots = state.map.slots.filter((s) => activeSlotIds.includes(s.id));

  if (activeSlots.length === 0) {
    return rng.pick(candidates);
  }

  const scored = candidates.map((slot) => {
    const minDist = Math.min(
      ...activeSlots.map((a) => Math.abs(slot.blockRow - a.blockRow) + Math.abs(slot.blockCol - a.blockCol)),
    );
    return { slot, score: minDist };
  });
  const maxScore = Math.max(...scored.map((s) => s.score));
  const best = scored.filter((s) => s.score === maxScore).map((s) => s.slot);
  return rng.pick(best);
}

interface GeneratedContent {
  requirements: EventRequirements;
  tasks: EventTask[];
  heroSlotsRequired: number;
}

/**
 * Sample taskCount tasks from pools.taskTemplates; each sampled task's
 * propKey gets a requirement from reqRange, other axes get baselineReq
 * ("tasks ARE the hints"). heroSlotsRequired is the flat twoHeroEventChance
 * knob (independent of taskCount).
 */
function generateContent(
  ctx: GameContext,
  rng: RngCursor,
  tierCfg: GameConfig['events']['generationTiers'][number],
): GeneratedContent {
  const { config, pools } = ctx;
  const n = rng.nextRange(tierCfg.taskCount[0], tierCfg.taskCount[1]);
  const sampled = rng.pickN(pools.taskTemplates, n);
  const taskPropKeys = new Set(sampled.map((t) => t.propKey));

  const requirements: EventRequirements = {};
  for (const prop of config.props) {
    if (taskPropKeys.has(prop.key)) {
      requirements[prop.key] = rng.nextRange(tierCfg.reqRange[0], tierCfg.reqRange[1]);
    } else if (tierCfg.baselineReqRange) {
      requirements[prop.key] = rng.nextRange(tierCfg.baselineReqRange[0], tierCfg.baselineReqRange[1]);
    } else {
      requirements[prop.key] = tierCfg.baselineReq;
    }
  }

  const tasks: EventTask[] = sampled.map((t, i) => ({ id: i + 1, text: t.text, propKey: t.propKey }));

  const heroSlotsRequired = Math.min(
    config.events.maxHeroSlotsPerEvent,
    rng.next() < config.events.twoHeroEventChance ? 2 : 1,
  );

  return { requirements, tasks, heroSlotsRequired };
}

/**
 * Spawn one event at `id` (caller allocates via allocateEventId, step 1).
 * `opts.forcedTier`/`opts.candidateFilter` support first-event placement
 * (init forces 'easy' + a base-proximity filter). Returns null if no slot is
 * available.
 */
export function spawnEvent(
  ctx: GameContext,
  state: GameState,
  rng: RngCursor,
  tick: number,
  id: EventId,
  opts?: { forcedTier?: EventDifficulty; candidateFilter?: (slot: MapSlot) => boolean },
): GameEvent | null {
  const { config, pools } = ctx;
  const slot = pickSpawnLocation(config, state, rng, tick, opts?.candidateFilter);
  if (!slot) return null;

  const tierKey = opts?.forcedTier ?? pickGenerationTier(config, rng, tick);
  const tierCfg = config.events.generationTiers.find((t) => t.key === tierKey) ?? config.events.generationTiers[0];

  const { requirements, tasks, heroSlotsRequired } = generateContent(ctx, rng, tierCfg);

  const staminaCost = rng.nextRange(tierCfg.staminaCostRange[0], tierCfg.staminaCostRange[1]);
  const ticksRequired = rng.nextRange(tierCfg.ticksRequiredRange[0], tierCfg.ticksRequiredRange[1]);
  const rewardXp = rng.nextRange(tierCfg.rewardXpRange[0], tierCfg.rewardXpRange[1]);
  const deadlineTurns = pickTickTier(config.events.deadlineTurnTiers, tick);
  const title = rng.pick(pools.eventTitles);

  return {
    id,
    slotId: slot.id,
    title,
    tasks,
    requirements,
    staminaCost,
    heroSlotsRequired,
    rewardXp,
    spawnTick: tick,
    deadlineTick: tick + deadlineTurns,
    ticksRequired,
    status: 'active',
    assignedHeroIds: [],
    workTicksElapsed: 0,
    completedTick: null,
    result: null,
  };
}

/**
 * Distance-from-base filter for first-event placement (decision 9a):
 * candidate slots reachable in [minTiles, maxTiles] from a representative
 * base tile.
 */
export function baseProximityFilter(
  state: GameState,
  fromTileId: number,
  minTiles: number,
  maxTiles: number,
): (slot: MapSlot) => boolean {
  return (slot: MapSlot) => {
    const len = findPath(state.map, fromTileId, slot).length;
    return len >= minTiles && len <= maxTiles;
  };
}
