// =============================================================================
// engine/skills.ts — CHOOSE_HERO_SKILL: apply the hero's chosen skill delta.
//
// Deltas are pre-rolled at sample-time (resolution.ts) and stored on the
// PendingSkillOption, so no additional RNG draws are needed here.
// =============================================================================

import type {
  AcquiredSkill,
  GameContext,
  GameState,
  Hero,
  HeroId,
  HeroSkillKind,
  PendingTeamSkillOption,
  PropKey,
  TeamSkillKind,
} from '../types';

/**
 * Apply the chosen hero skill to `heroId` using the pre-rolled value stored
 * in the matching PendingSkillOption. Removes the hero's entry from
 * `state.pendingHeroSkillChoices`. Silent no-op if no pending choice exists
 * or the chosen kind/propKey isn't in the offered options.
 */
export function chooseHeroSkill(
  ctx: GameContext,
  state: GameState,
  heroId: HeroId,
  kind: HeroSkillKind,
  propKey: PropKey | undefined,
  tick: number,
): GameState {
  const hero = state.heroes.entities[heroId];
  if (!hero) return state;

  const pendingIdx = state.pendingHeroSkillChoices.findIndex((c) => c.heroId === heroId);
  if (pendingIdx === -1) return state;

  const pending = state.pendingHeroSkillChoices[pendingIdx];
  const option = pending.options.find(
    (o) => o.kind === kind && (kind !== 'propXUp' || o.propKey === propKey),
  );
  if (!option) return state;

  const { value: delta } = { value: option.prerolledValue };
  const { config } = ctx;
  let h: Hero = hero;

  switch (kind) {
    case 'speedUp': {
      h = { ...h, speed: h.speed + delta, skills: [...h.skills, { kind: 'speedUp', acquiredTick: tick, delta }] };
      break;
    }
    case 'staminaUp': {
      h = {
        ...h,
        maxStamina: h.maxStamina + delta,
        stamina: h.stamina + delta,
        skills: [...h.skills, { kind: 'staminaUp', acquiredTick: tick, delta }],
      };
      break;
    }
    case 'propsUp': {
      const newProps = { ...h.props };
      for (const prop of config.props) {
        newProps[prop.key] = Math.min(prop.max, (newProps[prop.key] ?? 0) + delta);
      }
      h = { ...h, props: newProps, skills: [...h.skills, { kind: 'propsUp', acquiredTick: tick, delta }] };
      break;
    }
    case 'propXUp': {
      if (!propKey) return state;
      const propDef = config.props.find((p) => p.key === propKey);
      const maxVal = propDef?.max ?? Infinity;
      const newProps = { ...h.props, [propKey]: Math.min(maxVal, (h.props[propKey] ?? 0) + delta) };
      h = { ...h, props: newProps, skills: [...h.skills, { kind: 'propXUp', acquiredTick: tick, propKey, delta }] };
      break;
    }
    case 'winner': {
      h = {
        ...h,
        winnerMode: { eventsRemaining: delta },
        skills: [...h.skills, { kind: 'winner', acquiredTick: tick, eventsGranted: delta }],
      };
      break;
    }
    default: {
      const _never: never = kind;
      void _never;
      return state;
    }
  }

  const pendingHeroSkillChoices = state.pendingHeroSkillChoices.filter((_, i) => i !== pendingIdx);

  return {
    ...state,
    heroes: { ...state.heroes, entities: { ...state.heroes.entities, [heroId]: h } },
    pendingHeroSkillChoices,
  };
}

/**
 * Apply the chosen team skill globally. The hero who triggered the choice
 * gets the skill added to their `skills` list. All global effects (stamina
 * refill, deadline extension, etc.) are applied to the full game state.
 * Removes the chosen kind from `availableTeamSkillPool` and clears the hero's
 * entry from `pendingTeamSkillChoices`.
 */
export function chooseTeamSkill(
  ctx: GameContext,
  state: GameState,
  heroId: HeroId,
  kind: TeamSkillKind,
  tick: number,
): GameState {
  const hero = state.heroes.entities[heroId];
  if (!hero) return state;

  const pendingIdx = state.pendingTeamSkillChoices.findIndex((c) => c.heroId === heroId);
  if (pendingIdx === -1) return state;

  const pending = state.pendingTeamSkillChoices[pendingIdx];
  const option = pending.options.find((o) => o.kind === kind) as PendingTeamSkillOption | undefined;
  if (!option) return state;

  const { config } = ctx;
  let nextState = state;

  // Apply global effects
  switch (kind) {
    case 'nearMiss': {
      const delta = option.delta ?? 0;
      nextState = { ...nextState, missedEventCount: Math.max(0, nextState.missedEventCount - delta) };
      break;
    }
    case 'timeWarp': {
      const delta = option.delta ?? 0;
      const newEntities = { ...nextState.events.entities };
      for (const id of nextState.events.ids) {
        const ev = newEntities[id];
        if (ev.status === 'active' || ev.status === 'in_progress') {
          newEntities[id] = { ...ev, deadlineTick: ev.deadlineTick + delta };
        }
      }
      nextState = { ...nextState, events: { ...nextState.events, entities: newEntities } };
      break;
    }
    case 'goodAsNew': {
      const propPenalty = option.propPenalty ?? 0;
      const newHeroEntities: Record<HeroId, Hero> = {};
      for (const id of nextState.heroes.ids) {
        const h = nextState.heroes.entities[id];
        const newProps = { ...h.props };
        for (const prop of config.props) {
          newProps[prop.key] = Math.max(0, (newProps[prop.key] ?? 0) - propPenalty);
        }
        newHeroEntities[id] = { ...h, stamina: h.maxStamina, lossStatus: { key: 'none', ticksRemaining: 0 }, props: newProps };
      }
      nextState = { ...nextState, heroes: { ...nextState.heroes, entities: newHeroEntities } };
      break;
    }
    case 'horsePower': {
      const staminaDelta = option.staminaDelta ?? 0;
      const speedDelta = option.speedDelta ?? 0;
      const propPenalty = option.propPenalty ?? 0;
      const newHeroEntities: Record<HeroId, Hero> = {};
      for (const id of nextState.heroes.ids) {
        const h = nextState.heroes.entities[id];
        const newProps = { ...h.props };
        for (const prop of config.props) {
          newProps[prop.key] = Math.max(0, (newProps[prop.key] ?? 0) - propPenalty);
        }
        newHeroEntities[id] = {
          ...h,
          maxStamina: h.maxStamina + staminaDelta,
          stamina: h.stamina + staminaDelta,
          speed: h.speed + speedDelta,
          props: newProps,
        };
      }
      nextState = { ...nextState, heroes: { ...nextState.heroes, entities: newHeroEntities } };
      break;
    }
    case 'radarSight': {
      nextState = { ...nextState, radarSightActive: true };
      break;
    }
    case 'clone':
      break; // cloneActive set on hero below
    default: {
      const _never: never = kind;
      void _never;
      return state;
    }
  }

  // Build AcquiredSkill for hero's skills list
  let acquiredSkill: AcquiredSkill;
  switch (kind) {
    case 'nearMiss':
      acquiredSkill = { kind: 'nearMiss', acquiredTick: tick, delta: option.delta ?? 0 };
      break;
    case 'timeWarp':
      acquiredSkill = { kind: 'timeWarp', acquiredTick: tick, delta: option.delta ?? 0 };
      break;
    case 'goodAsNew':
      acquiredSkill = { kind: 'goodAsNew', acquiredTick: tick, propPenalty: option.propPenalty ?? 0 };
      break;
    case 'horsePower':
      acquiredSkill = {
        kind: 'horsePower',
        acquiredTick: tick,
        staminaDelta: option.staminaDelta ?? 0,
        speedDelta: option.speedDelta ?? 0,
        propPenalty: option.propPenalty ?? 0,
      };
      break;
    case 'radarSight':
      acquiredSkill = { kind: 'radarSight', acquiredTick: tick };
      break;
    case 'clone':
      acquiredSkill = { kind: 'clone', acquiredTick: tick };
      break;
  }

  // Update the choosing hero: add skill, set cloneActive if clone
  const choosingHero = nextState.heroes.entities[heroId];
  const updatedHero: Hero = {
    ...choosingHero,
    skills: [...choosingHero.skills, acquiredSkill],
    ...(kind === 'clone' ? { cloneActive: true } : {}),
  };

  const pendingTeamSkillChoices = nextState.pendingTeamSkillChoices.filter((_, i) => i !== pendingIdx);
  const availableTeamSkillPool = nextState.availableTeamSkillPool.filter((k) => k !== kind);

  return {
    ...nextState,
    heroes: { ...nextState.heroes, entities: { ...nextState.heroes.entities, [heroId]: updatedHero } },
    pendingTeamSkillChoices,
    availableTeamSkillPool,
  };
}
