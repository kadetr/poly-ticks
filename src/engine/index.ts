// =============================================================================
// engine/index.ts — PLACEHOLDER ENGINE.
//
// Implements the InitGameFn / ApplyActionFn signatures from types.ts so the
// store can be wired and tested NOW. The REAL game logic (spawning, travel,
// work, resolution, scaling, skills) is next-phase and will replace the bodies
// below WITHOUT changing these signatures — that is the whole point of the
// engine/store separation.
//
// What is real here: a valid initial GameState (map generated, 4 heroes at
// base, seeded rng) and a tick that advances the clock. Everything else is a
// faithful pass-through that returns state unchanged with no domain events,
// so the store layer can be exercised honestly without fabricating mechanics.
// =============================================================================

import type {
  ApplyActionFn,
  DomainEvent,
  EngineResult,
  Game,
  GameContext,
  GameState,
  Hero,
  PlayerAction,
  TileId,
} from '../types';
import { generateMap, slotTileIds, baseSlot as findBaseSlot } from './map';
import { makeRng } from './rng';
import { assignHero, sendHome, unassignHero, cancelSendHome } from './assignment';
import { spendLevelPoint } from './progression';
import { chooseHeroSkill, chooseTeamSkill } from './skills';
import { advanceHeroes, redistributeColocatedHeroes, chargeArrivalStamina, advanceEventWork, advanceLossStatusCountdown, restAtSlot, resolveCompletedEvents, advanceSpawning, advanceExpiry, allocateEventId } from './tick';
import { spawnEvent, baseProximityFilter } from './spawner';
import { deriveTickDomainEvents } from './domain-events';

export { generateMap, mapSize, slotTileIds, slotEntranceTiles, baseSlot, blockOrigin } from './map';
export { nextRandom, makeRng } from './rng';
export type { RngCursor, RngDraw } from './rng';
export { getEffectiveProperties, combineProps, averageCoverage } from './props';
export { deficitLossStatus, restTurns } from './loss-status';
export { difficultyFromCoverage } from './difficulty';
export { findPath } from './pathfinding';
export { tickHero } from './movement';
export { assignHero, sendHome, unassignHero, cancelSendHome } from './assignment';
export { spendLevelPoint } from './progression';
export { chooseHeroSkill, chooseTeamSkill } from './skills';
export { advanceHeroes, redistributeColocatedHeroes, chargeArrivalStamina, advanceEventWork, advanceLossStatusCountdown, restAtSlot, resolveCompletedEvents, advanceSpawning, advanceExpiry, allocateEventId } from './tick';
export { resolveEvent, awardXpAndLevelUp, lossStatusGate } from './resolution';
export { spawnEvent, pickSpawnLocation, pickGenerationTier, isSlotOccupied, pickTickTier, pickLevelTier, baseProximityFilter } from './spawner';
export { deriveTickDomainEvents } from './domain-events';
export type { TickSnapshots } from './domain-events';
export {
  getAssignableHeroes,
  isHeroAtBase,
  getEventAtSlot,
  getEventOccupancy,
  getEventDifficulty,
  getCombinedEffectiveProps,
  previewDifficulty,
  difficultyLabel,
  lossStatusLabel,
  phaseLabel,
} from './selectors';
export type { EventOccupancy, CountdownKind } from './selectors';

// Deterministic entity-id allocation moved to tick.ts (allocateEventId) —
// avoids a circular import (tick.ts's advanceSpawning needs it; index.ts
// imports many tick.ts orchestration functions). Re-exported below.

function buildHeroes(ctx: GameContext, baseTiles: TileId[]): Hero[] {
  const { config, pools } = ctx;
  const heroes: Hero[] = [];
  for (let i = 0; i < config.heroCount; i++) {
    const role = config.roles[i % config.roles.length];
    const name = pools.heroNames[i % pools.heroNames.length] ?? role.label;
    heroes.push({
      id: `hero-${i + 1}`,
      name,
      role: role.key,
      props: { ...role.baseProps },
      level: 1,
      xp: 0,
      xpToNextLevel: 10,
      unspentLevelPoints: 0,
      speed: role.baseSpeed,
      stamina: role.baseStamina,
      maxStamina: role.baseStamina,
      status: 'idle',
      lossStatus: { key: 'none', ticksRemaining: 0 },
      tileId: baseTiles[i % baseTiles.length], // distinct base tile per hero
      path: [],
      assignedEventId: null,
      returningHome: false,
      restTicksRemaining: 0,
      exhaustedTicksRemaining: 0,
      skills: [],
      pendingRefill: false,
      lossStatusShield: false,
      winnerMode: null,
      cloneActive: false,
    });
  }
  return heroes;
}

export const initGame = (
  ctx: GameContext,
  options: { name: string; seed: number },
): { game: Game; events: DomainEvent[] } => {
  const { config } = ctx;
  // Pick base slot from seed directly (not from the RNG cursor) so the RNG
  // sequence for the rest of the game is unaffected by base position.
  const totalBlocks = config.map.blocksPerSide * config.map.blocksPerSide;
  const baseBlockId = (options.seed >>> 0) % totalBlocks;
  const map = generateMap(config.map, baseBlockId);
  const baseTiles = slotTileIds(config.map, findBaseSlot(map));
  const heroes = buildHeroes(ctx, baseTiles);

  let state: GameState = {
    tick: 0,
    phase: 'playing',
    gameOver: false,
    score: 0,
    missedEventCount: 0,
    wonEventCount: 0,
    lostEventCount: 0,
    totalHeroLevels: heroes.reduce((s, h) => s + h.level, 0),
    totalEventsResolved: 0,
    heroes: {
      ids: heroes.map((h) => h.id),
      entities: Object.fromEntries(heroes.map((h) => [h.id, h])),
    },
    events: { ids: [], entities: {} },
    map,
    nextEventId: 1,
    nextEventSpawnTick: config.events.initialSpawnInterval,
    spawnInterval: config.events.initialSpawnInterval,
    maxActiveEvents: config.events.initialMaxActiveEvents,
    availableTeamSkillPool: ['goodAsNew', 'horsePower', 'radarSight', 'nearMiss', 'timeWarp', 'clone'],
    radarSightActive: false,
    pendingHeroSkillChoices: [],
    pendingTeamSkillChoices: [],
    rngState: options.seed | 0,
  };

  // First event (decisions 9a/9b): forced 'easy' tier, placed 2-4 tiles from
  // base — far enough that assigning it demonstrates travel, easy enough that
  // the opening loop is winnable.
  const rng = makeRng(state.rngState);
  const { id, nextEventId } = allocateEventId(state);
  const firstEvent = spawnEvent(ctx, state, rng, 0, id, {
    forcedTier: 'easy',
    candidateFilter: baseProximityFilter(state, baseTiles[0], 2, 4),
  });
  if (firstEvent) {
    state = {
      ...state,
      events: { ids: [id], entities: { [id]: firstEvent } },
      nextEventId,
      rngState: rng.state,
    };
  }

  const game: Game = { name: options.name, state };
  const events: DomainEvent[] = [{ type: 'game_started', tick: 0 }];
  return { game, events };
};

const passthrough = (state: GameState): EngineResult => ({ state, events: [] });

export const applyAction: ApplyActionFn = (
  ctx: GameContext,
  state: GameState,
  action: PlayerAction,
): EngineResult => {
  switch (action.type) {
    case 'ADVANCE_TICK': {
      // Blocking guard (tick step 1): game over or pending hero skill choice → no-op.
      if (state.gameOver) return passthrough(state);
      if (state.pendingHeroSkillChoices.length > 0) return passthrough(state);
      if (state.pendingTeamSkillChoices.length > 0) return passthrough(state);

      // Determinism backbone: the tick owns the RNG cursor for its whole run.
      // Create from state.rngState; resolveCompletedEvents (5a) and
      // advanceSpawning (6) may draw — they mutate this SAME cursor, so
      // rng.state below picks up any draws.
      const rng = makeRng(state.rngState);
      const completedTick = state.tick + 1;
      const initial = state;

      // 5b runs FIRST (spec's step-3-before-step-5 ordering): countdown on
      // PRE-resolution lossStatus, so a status applied by 5a this tick isn't
      // decremented until next tick.
      let next = advanceLossStatusCountdown(state);
      next = restAtSlot(ctx.config, next); // slot rest: idle heroes on event slots recover stamina
      const afterLossCountdown = next;

      // 4b runs BEFORE 4a: work ticks only count for heroes already 'working'
      // at the START of this tick. A hero arriving this tick (travelling →
      // working via advanceHeroes) is not yet working when advanceEventWork
      // runs, so the arrival tick is entry-only — work duration starts on the
      // tick AFTER the hero enters the event.
      next = advanceEventWork(next); // 4b: work-tick increment (allPresent)
      const afterWork = next;

      // 4a: movement, then arrival-stamina charge (compares pre/post hero
      // statuses, so prevHeroes must be captured before advanceHeroes runs;
      // advanceEventWork doesn't touch heroes so prevHeroes is still correct).
      const prevHeroes = next.heroes;
      next = advanceHeroes(ctx.config, next);
      next = redistributeColocatedHeroes(ctx.config, next);
      next = chargeArrivalStamina(next, prevHeroes);
      const afterMovement = next;

      // 5a — the payoff: resolve-once + chaining release. May draw rng.
      next = resolveCompletedEvents(ctx, next, rng, completedTick);
      const afterResolve = next;

      // expiry (new, step 7): active events past deadline -> expired,
      // missedEventCount++, gameOver/phase if threshold reached. Runs before
      // spawning so a freshly-expired slot is spawn-eligible this same tick.
      next = advanceExpiry(ctx.config, next, completedTick);
      const afterExpiry = next;

      // 6 — spawning. Runs LAST: a slot freed by 5a's resolution or this
      // tick's expiry is eligible immediately. May draw rng (location/tier/
      // content variety).
      next = advanceSpawning(ctx, next, rng, completedTick);

      next = { ...next, tick: completedTick, rngState: rng.state };

      const domainEvents = deriveTickDomainEvents(
        { initial, afterLossCountdown, afterMovement, afterWork, afterResolve, afterExpiry, final: next },
        completedTick,
      );
      return { state: next, events: domainEvents };
    }

    case 'ASSIGN_HERO': {
      const assigned = assignHero(state, action.heroId, action.eventId);
      if (assigned === state) return passthrough(assigned); // guard failed — no-op
      return {
        state: assigned,
        events: [{ type: 'hero_assigned', heroId: action.heroId, eventId: action.eventId, tick: state.tick }],
      };
    }

    case 'SEND_HOME':
      return passthrough(sendHome(state, action.heroId));

    case 'SPEND_LEVEL_POINT':
      return passthrough(spendLevelPoint(ctx.config, state, action.heroId, action.propKey));

    case 'UNASSIGN_HERO':
      return passthrough(unassignHero(state, action.heroId));

    case 'CANCEL_SEND_HOME':
      return passthrough(cancelSendHome(state, action.heroId));

    case 'CHOOSE_HERO_SKILL':
      return { state: chooseHeroSkill(ctx, state, action.heroId, action.kind, action.propKey, state.tick), events: [] };

    case 'CHOOSE_TEAM_SKILL':
      return { state: chooseTeamSkill(ctx, state, action.heroId, action.kind, state.tick), events: [] };

    // ACKNOWLEDGE_RESULT stays inert — slot-lifecycle is auto-dismiss-driven (step 6).
    case 'ACKNOWLEDGE_RESULT':
      return passthrough(state);

    default: {
      // Exhaustiveness guard — a new PlayerAction variant will fail to compile.
      const _never: never = action;
      void _never;
      return passthrough(state);
    }
  }
};
