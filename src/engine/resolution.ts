// =============================================================================
// engine/resolution.ts — "the payoff": resolve-once + chaining, ATOMIC.
//
// resolveEvent runs for a single in_progress event whose workTicksElapsed has
// reached ticksRequired (detected by tick.ts's resolveCompletedEvents). In one
// pass it: rolls the outcome (win/loss), rolls + applies a lossStatus on loss,
// awards xp/level-ups, releases the assigned heroes per the chaining rule
// (idle-at-slot, or forced returning on an activated lossStatus), and stores
// the result. ACKNOWLEDGE_RESULT / slot-lifecycle is step 6 — out of scope.
//
// First module to draw RNG since step 1. `rng` is the SAME RngCursor created
// in applyAction(ADVANCE_TICK); calling rng.next() mutates its closure state
// in place, so the caller's eventual `rngState: rng.state` write-back picks up
// every draw made here — no separate threading needed.
// =============================================================================

import type {
  AcquiredSkill,
  EventId,
  EventResult,
  GameConfig,
  GameContext,
  GameState,
  Hero,
  HeroId,
  LossStatusKey,
  PendingSkillOption,
  PendingTeamSkillOption,
  SkillEntry,
  SkillKind,
  SkillsConfig,
  TeamSkillKind,
} from '../types';
import type { RngCursor } from './rng';

const HERO_SKILL_KINDS = new Set<SkillKind>(['speedUp', 'staminaUp', 'propsUp', 'propXUp', 'winner']);
const TEAM_SKILL_KINDS = new Set<SkillKind>(['goodAsNew', 'horsePower', 'radarSight', 'nearMiss', 'timeWarp', 'clone']);

function randInRange(rng: RngCursor, min: number, max: number): number {
  return Math.floor(rng.next() * (max - min + 1)) + min;
}

function prerollSkillValue(entry: SkillEntry, skills: SkillsConfig, rng: RngCursor): number {
  switch (entry.kind) {
    case 'speedUp':   return randInRange(rng, skills.minSpeedUp, skills.maxSpeedUp);
    case 'staminaUp': return randInRange(rng, skills.minStaminaUp, skills.maxStaminaUp);
    case 'propsUp':   return randInRange(rng, skills.minPropsUp, skills.maxPropsUp);
    case 'propXUp':   return randInRange(rng, skills.minPropXUp, skills.maxPropXUp);
    case 'winner':    return randInRange(rng, skills.minWinner, skills.maxWinner);
    default:          return 0;
  }
}

function sampleHeroSkillOptions(
  pool: SkillEntry[],
  hero: Hero,
  rng: RngCursor,
  count: number,
  skills: SkillsConfig,
): PendingSkillOption[] {
  const eligible = pool.filter(
    (entry) => !hero.skills.some(
      (s) => s.kind === entry.kind && (entry.propKey === undefined || entry.propKey === (s as { propKey?: string }).propKey),
    ),
  );
  // Fisher-Yates shuffle of eligible pool, take first `count`
  const shuffled = [...eligible];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count).map((entry) => ({
    ...entry,
    prerolledValue: prerollSkillValue(entry, skills, rng),
  }));
}
function prerollTeamSkillOption(entry: SkillEntry, skills: SkillsConfig, rng: RngCursor): PendingTeamSkillOption {
  switch (entry.kind as TeamSkillKind) {
    case 'goodAsNew':
      return { ...entry, propPenalty: randInRange(rng, skills.minGoodAsNewPenalty, skills.maxGoodAsNewPenalty) };
    case 'horsePower':
      return {
        ...entry,
        staminaDelta: randInRange(rng, skills.minHorsePowerStamina, skills.maxHorsePowerStamina),
        speedDelta:   randInRange(rng, skills.minHorsePowerSpeed,    skills.maxHorsePowerSpeed),
        propPenalty:  randInRange(rng, skills.minHorsePowerPenalty,  skills.maxHorsePowerPenalty),
      };
    case 'nearMiss':
      return { ...entry, delta: randInRange(rng, skills.minNearMiss, skills.maxNearMiss) };
    case 'timeWarp':
      return { ...entry, delta: randInRange(rng, skills.minTimeWarp, skills.maxTimeWarp) };
    default: // radarSight, clone — no values to roll
      return { ...entry };
  }
}

function sampleTeamSkillOptions(
  availableKinds: TeamSkillKind[],
  teamSkillPool: SkillEntry[],
  rng: RngCursor,
  count: number,
  skills: SkillsConfig,
): PendingTeamSkillOption[] {
  const eligible = teamSkillPool.filter((e) => availableKinds.includes(e.kind as TeamSkillKind));
  const shuffled = [...eligible];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count).map((entry) => prerollTeamSkillOption(entry, skills, rng));
}

import { getEffectiveProperties, combineProps, averageCoverage } from './props';
import { deficitLossStatus } from './loss-status';
import { findPath } from './pathfinding';
import { baseSlot } from './map';

/**
 * WHETHER a loss applies a lossStatus at all (separate from WHICH — that's
 * deficitLossStatus, step 2). Pick the highest tier whose minEventsResolved
 * <= totalEventsResolved (same band-picking pattern as difficultyFromCoverage).
 * Replaces the old hardcoded lossStatusActivationChance(totalEventsResolved).
 */
export function lossStatusGate(
  config: GameConfig,
  totalEventsResolved: number,
): number {
  let chance = config.lossStatusGateTiers[0]?.chance ?? 0;
  for (const tier of config.lossStatusGateTiers) {
    if (totalEventsResolved >= tier.minEventsResolved) chance = tier.chance;
  }
  return chance;
}

/**
 * Awards xp and applies the level-up loop. On level-up to config.skills
 * thresholds (5 → refill, 10 → cleanUp), auto-appends the skill to
 * hero.skills and sets the corresponding armed flag. The delta is stored on
 * the skill entry (acquiredTick) for replay auditability.
 */
export function awardXpAndLevelUp(
  config: GameConfig,
  hero: Hero,
  xpGained: number,
  tick: number,
): Hero {
  const { xpPerLevel, levelPointsPerLevel, maxLevel, increaseStamina } =
    config.progression;
  let xp = hero.xp + xpGained;
  let level = hero.level;
  let xpToNextLevel = hero.xpToNextLevel;
  let unspentLevelPoints = hero.unspentLevelPoints;
  let maxStamina = hero.maxStamina;
  let stamina = hero.stamina;
  let skills: AcquiredSkill[] = hero.skills;
  let pendingRefill = hero.pendingRefill;
  let lossStatusShield = hero.lossStatusShield;
  let lossStatus = hero.lossStatus;

  while (xp >= xpToNextLevel && level < maxLevel) {
    xp -= xpToNextLevel;
    level += 1;
    xpToNextLevel = level * xpPerLevel;
    unspentLevelPoints += levelPointsPerLevel;
    maxStamina += 1;
    stamina += increaseStamina;

    if (level === config.skills.refillLevel && !skills.some((s) => s.kind === 'refill')) {
      skills = [...skills, { kind: 'refill', acquiredTick: tick }];
      if (stamina === 0) {
        stamina = maxStamina; // already depleted — fire immediately
      } else {
        pendingRefill = true; // save for next depletion
      }
    }
    if (level === config.skills.cleanUpLevel && !skills.some((s) => s.kind === 'cleanUp')) {
      skills = [...skills, { kind: 'cleanUp', acquiredTick: tick }];
      if (lossStatus.key !== 'none') {
        lossStatus = { key: 'none', ticksRemaining: 0 }; // clear existing lossStatus immediately
      } else {
        lossStatusShield = true; // arm shield for next lossStatus
      }
    }
  }

  return {
    ...hero,
    xp,
    level,
    xpToNextLevel,
    unspentLevelPoints,
    maxStamina,
    stamina,
    lossStatus,
    skills,
    pendingRefill,
    lossStatusShield,
  };
}

/**
 * Resolve a single event (assumed already past its work-tick threshold).
 * Pure given `rng` as an external mutable cursor (see module header).
 *
 * `completedTick` is passed in (= the tick number AFTER this ADVANCE_TICK's
 * increment) rather than read from state, since resolution runs before the
 * tick counter is bumped in index.ts's composition.
 */
export function resolveEvent(
  ctx: GameContext,
  state: GameState,
  rng: RngCursor,
  eventId: EventId,
  completedTick: number,
): GameState {
  const { config } = ctx;
  const event = state.events.entities[eventId];
  const heroIds = event.assignedHeroIds;
  const heroesBefore = heroIds.map((id) => state.heroes.entities[id]);

  // 1. Effective props — 1-hero direct, 2-hero combined (step 2 functions).
  const effectivePerHero = heroesBefore.map((h) =>
    getEffectiveProperties(config, h),
  );
  const combinedProps =
    effectivePerHero.length === 2
      ? combineProps(config, effectivePerHero[0], effectivePerHero[1])
      : effectivePerHero[0];

  // 2. Coverage — the single metric for win-prob AND difficulty (step 2).
  const coverage = averageCoverage(config, combinedProps, event.requirements);

  // 3. Stamina multiplier — per-hero ratio; 2-hero → MIN (decision C: the
  // weaker contributor sets the team's stamina-effectiveness).
  const ratios = heroesBefore.map((h) =>
    event.staminaCost > 0 ? Math.min(1, h.stamina / event.staminaCost) : 1,
  );
  const staminaMultiplier = ratios.length > 0 ? Math.min(...ratios) : 1;

  // 4. Win roll — first RNG draw since step 1.
  // Winner mode: if any assigned hero has eventsRemaining > 0, the event is
  // forced to win. The RNG draw still happens to keep the cursor consistent.
  const winnerModeActive = heroesBefore.some((h) => (h.winnerMode?.eventsRemaining ?? 0) > 0);
  const winProbability = coverage * staminaMultiplier;
  const roll = rng.next();
  const won = winnerModeActive || roll < winProbability;

  // 5. LossStatus roll — per-EVENT (decision B), fixed duration (decision D).
  let lossKey: LossStatusKey | null = null;
  let lossTicks = 0;
  if (!won) {
    const gate = lossStatusGate(config, state.totalEventsResolved);
    const activationRoll = rng.next();
    if (activationRoll < gate) {
      lossKey = deficitLossStatus(config, combinedProps, event.requirements);
      const def = config.lossStatuses.find((ls) => ls.key === lossKey);
      lossTicks = def?.durationTicks ?? 1;
    }
  }

  // 6+7. Apply xp/level-up and/or lossStatus, then chaining release.
  const xpAwarded = won ? event.rewardXp : 0;
  const lossStatusApplied: Partial<Record<HeroId, LossStatusKey>> = {};
  const heroEntities: Record<HeroId, Hero> = { ...state.heroes.entities };
  const base = baseSlot(state.map);
  const pendingHeroSkillChoices = [...state.pendingHeroSkillChoices];
  const pendingTeamSkillChoices = [...state.pendingTeamSkillChoices];
  const heroSkillLevel = config.skills.heroSkillLevel;
  const teamSkillLevel = config.skills.teamSkillLevel;

  for (const hero of heroesBefore) {
    let h = hero;
    if (won && xpAwarded > 0) {
      h = awardXpAndLevelUp(config, h, xpAwarded, completedTick);
      // If the hero just crossed heroSkillLevel and has no hero skill yet, offer a choice.
      if (
        hero.level < heroSkillLevel &&
        h.level >= heroSkillLevel &&
        !h.skills.some((s) => HERO_SKILL_KINDS.has(s.kind))
      ) {
        const options = sampleHeroSkillOptions(ctx.pools.heroSkillPool, h, rng, 3, config.skills);
        if (options.length > 0) pendingHeroSkillChoices.push({ heroId: h.id, options });
      }
      // If the hero just crossed teamSkillLevel and has no team skill yet, offer a choice.
      if (
        hero.level < teamSkillLevel &&
        h.level >= teamSkillLevel &&
        !h.skills.some((s) => TEAM_SKILL_KINDS.has(s.kind))
      ) {
        const options = sampleTeamSkillOptions(state.availableTeamSkillPool, ctx.pools.teamSkillPool, rng, 3, config.skills);
        if (options.length > 0) pendingTeamSkillChoices.push({ heroId: h.id, options });
      }
    }
    // Winner mode: extra 0.5× stamina on top of arrival cost; decrement counter.
    if (hero.winnerMode && hero.winnerMode.eventsRemaining > 0) {
      const extraCost = Math.ceil(event.staminaCost * 0.5);
      const remaining = hero.winnerMode.eventsRemaining - 1;
      h = {
        ...h,
        stamina: Math.max(0, h.stamina - extraCost),
        winnerMode: remaining > 0 ? { eventsRemaining: remaining } : null,
      };
    }

    if (lossKey !== null) {
      if (h.lossStatusShield) {
        // Shield consumed: status blocked, hero stays idle at slot (chainable).
        h = { ...h, lossStatusShield: false, status: 'idle', path: [], assignedEventId: null };
      } else {
        h = { ...h, lossStatus: { key: lossKey, ticksRemaining: lossTicks } };
        lossStatusApplied[h.id] = lossKey;
        // Forced returning — chaining rule (loss WITH lossStatus).
        const path = findPath(state.map, h.tileId, base);
        h = { ...h, status: 'returning', path, assignedEventId: null };
      }
    } else {
      // Won, or lost without activation — idle AT THE SLOT, chainable.
      h = { ...h, status: 'idle', path: [], assignedEventId: null };
    }
    heroEntities[h.id] = h;
  }

  // Recompute totalHeroLevels (level-ups may have changed it).
  let totalHeroLevels = 0;
  for (const id of state.heroes.ids) totalHeroLevels += heroEntities[id].level;

  const result: EventResult = {
    won,
    winProbability,
    coverage,
    xpAwarded,
    lossStatusApplied,
  };

  return {
    ...state,
    score: state.score + (won ? event.rewardXp : 0),
    wonEventCount: state.wonEventCount + (won ? 1 : 0),
    lostEventCount: state.lostEventCount + (won ? 0 : 1),
    heroes: { ...state.heroes, entities: heroEntities },
    pendingHeroSkillChoices,
    pendingTeamSkillChoices,
    events: {
      ...state.events,
      entities: {
        ...state.events.entities,
        [eventId]: {
          ...event,
          status: won ? 'resolved_won' : 'resolved_lost',
          result,
          completedTick,
        },
      },
    },
    totalHeroLevels,
    totalEventsResolved: state.totalEventsResolved + 1,
  };
}
