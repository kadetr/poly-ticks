// =============================================================================
// engine/movement.ts — tickHero: one hero, one tick.
//
// Advances the MOVEMENT half of the hero state machine: travel along the stored
// path (stamina = tiles moved), exhaustion at literal zero, arrival transitions,
// rest countdown, exhaust recovery. PURE; no map needed (path is precomputed by
// findPath at assignment time); no RNG.
//
// NOT handled here (chaining model): idle→travelling (assignment),
// working→idle/returning (completion+chaining), SEND_HOME, event-entry stamina.
// `tickHero` NEVER auto-returns — `working` and `idle` pass through untouched.
// =============================================================================

import type { GameConfig, Hero, HeroStatus } from '../types';
import { restTurns } from './loss-status';

export function tickHero(config: GameConfig, hero: Hero): Hero {
  switch (hero.status) {
    case 'travelling':
    case 'returning':
      return advanceTravel(config, hero);
    case 'exhausted':
      return recoverExhausted(config, hero);
    case 'resting':
      return countdownRest(hero);
    case 'idle':
    case 'working':
      return hero;
    default: {
      const _never: never = hero.status;
      void _never;
      return hero;
    }
  }
}

function advanceTravel(config: GameConfig, hero: Hero): Hero {
  const cost = config.movement.staminaCostPerCell;

  if (hero.path.length === 0) return arrive(config, hero); // already there

  const maxByStamina = Math.floor(hero.stamina / cost);
  if (maxByStamina === 0) {
    // Stamina already at 0 with road left — fire pendingRefill if armed, else exhaust.
    if (hero.pendingRefill) {
      return advanceTravel(config, { ...hero, stamina: hero.maxStamina, pendingRefill: false });
    }
    return {
      ...hero,
      status: 'exhausted',
      exhaustedTicksRemaining: config.movement.exhaustedTurns,
    };
  }

  const steps = Math.min(hero.speed, maxByStamina, hero.path.length);
  const newTileId = hero.path[steps - 1];
  const remaining = hero.path.slice(steps);
  const newStamina = hero.stamina - steps * cost;

  if (remaining.length === 0) {
    return arrive(config, {
      ...hero,
      tileId: newTileId,
      path: [],
      stamina: newStamina,
    });
  }
  if (newStamina === 0) {
    // Stamina hit 0 mid-path — fire pendingRefill if armed, else exhaust.
    if (hero.pendingRefill) {
      return advanceTravel(config, { ...hero, tileId: newTileId, path: remaining, stamina: hero.maxStamina, pendingRefill: false });
    }
    return {
      ...hero,
      tileId: newTileId,
      path: remaining,
      stamina: 0,
      status: 'exhausted',
      exhaustedTicksRemaining: config.movement.exhaustedTurns,
    };
  }
  return { ...hero, tileId: newTileId, path: remaining, stamina: newStamina };
}

/** Arrival transition, reading the still-current travelling/returning status. */
function arrive(config: GameConfig, hero: Hero): Hero {
  if (hero.status === 'travelling') {
    return { ...hero, status: 'working' };
  }
  // returning → resting at base
  return {
    ...hero,
    status: 'resting',
    restTicksRemaining: restTurns(config, hero.lossStatus.key, hero),
  };
}

function recoverExhausted(config: GameConfig, hero: Hero): Hero {
  const refill = Math.floor(config.movement.staminaRefillPercent * hero.maxStamina);
  const newStamina = Math.min(hero.maxStamina, hero.stamina + refill);
  const remaining = hero.exhaustedTicksRemaining - 1;
  if (remaining <= 0) {
    // resume the prior direction — inferred from assignedEventId
    const resume: HeroStatus = hero.assignedEventId != null ? 'travelling' : 'returning';
    return { ...hero, stamina: newStamina, exhaustedTicksRemaining: 0, status: resume };
  }
  return { ...hero, stamina: newStamina, exhaustedTicksRemaining: remaining };
}

function countdownRest(hero: Hero): Hero {
  const remaining = hero.restTicksRemaining - 1;
  if (remaining <= 0) {
    // full stamina refill on completing base rest
    return { ...hero, status: 'idle', restTicksRemaining: 0, stamina: hero.maxStamina };
  }
  return { ...hero, restTicksRemaining: remaining };
}
