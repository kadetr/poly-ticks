// =============================================================================
// engine/assignment.ts — ASSIGN_HERO, SEND_HOME, UNASSIGN_HERO.
//
// Pure: (state, ids...) => GameState. No config/rng — findPath reads
// state.map; guards use fields already on Hero/GameEvent.
//
// UNASSIGN_HERO: only valid while hero.status === 'travelling' (not yet
// working). Reverts hero to idle at current position; removes hero from
// event.assignedHeroIds; reverts event back to 'active' if no heroes remain.
// =============================================================================

import type { EventId, GameState, HeroId } from '../types';
import { findPath } from './pathfinding';
import { baseSlot } from './map';

/**
 * Assign an idle hero to an event. Pre-computes the path but keeps the hero
 * 'idle' — travel begins only when the turn advances (ADVANCE_TICK transitions
 * idle-committed heroes to 'travelling' in advanceHeroes). This gives the
 * player a chance to unassign within the same turn.
 *
 * Guards (silent no-op, deep-equal state, if violated):
 *  - hero.status === 'idle' && hero.assignedEventId === null
 *  - event.status ∈ {'active','in_progress'}
 *  - event.assignedHeroIds.length < event.heroSlotsRequired
 */
export function assignHero(state: GameState, heroId: HeroId, eventId: EventId): GameState {
  const hero = state.heroes.entities[heroId];
  const event = state.events.entities[eventId];
  if (!hero || !event) return state;

  if (hero.status !== 'idle' || hero.assignedEventId !== null || hero.returningHome) return state;
  if (event.status !== 'active' && event.status !== 'in_progress') return state;
  if (event.assignedHeroIds.length >= event.heroSlotsRequired) return state;

  const targetSlot = state.map.slots.find((s) => s.id === event.slotId);
  if (!targetSlot) return state;

  const path = findPath(state.map, hero.tileId, targetSlot);

  // Clone: a hero with cloneActive fills BOTH slots of a 2-hero event when
  // assigned solo (counts as two heroes). Their ID appears twice so the
  // coverage calculation (combineProps) and UI slot rows behave naturally.
  const isCloneFill =
    hero.cloneActive &&
    event.heroSlotsRequired === 2 &&
    event.assignedHeroIds.length === 0;
  const newAssignedHeroIds = isCloneFill
    ? [heroId, heroId]
    : [...event.assignedHeroIds, heroId];

  return {
    ...state,
    heroes: {
      ...state.heroes,
      entities: {
        ...state.heroes.entities,
        [heroId]: {
          ...hero,
          status: 'idle',
          path,
          assignedEventId: eventId,
        },
      },
    },
    events: {
      ...state.events,
      entities: {
        ...state.events.entities,
        [eventId]: {
          ...event,
          status: 'in_progress',
          assignedHeroIds: newAssignedHeroIds,
        },
      },
    },
  };
}

/**
 * Unassign a committed-idle hero from their event. Only valid within the same
 * turn as assignment (hero is still 'idle' with assignedEventId set). Once
 * the turn advances and the hero becomes 'travelling', unassign is no longer
 * possible.
 *
 * Guards (silent no-op if violated):
 *  - hero.status === 'idle' && hero.assignedEventId !== null
 *  - the event exists
 */
export function unassignHero(state: GameState, heroId: HeroId): GameState {
  const hero = state.heroes.entities[heroId];
  if (!hero) return state;
  if (hero.status !== 'idle' || hero.assignedEventId === null) return state;

  const eventId = hero.assignedEventId;
  if (!eventId) return state;
  const event = state.events.entities[eventId];
  if (!event) return state;

  const remainingHeroIds = event.assignedHeroIds.filter((id) => id !== heroId);
  const updatedEvent = {
    ...event,
    assignedHeroIds: remainingHeroIds,
    status: remainingHeroIds.length === 0 ? ('active' as const) : event.status,
  };

  return {
    ...state,
    heroes: {
      ...state.heroes,
      entities: {
        ...state.heroes.entities,
        [heroId]: {
          ...hero,
          status: 'idle' as const,
          path: [],
          assignedEventId: null,
        },
      },
    },
    events: {
      ...state.events,
      entities: {
        ...state.events.entities,
        [eventId]: updatedEvent,
      },
    },
  };
}

/**
 * Commit an idle-at-slot hero to return home. Stays 'idle' until ADVANCE_TICK
 * transitions it to 'returning', giving the player a chance to cancel within
 * the same turn. Idle-at-base is a no-op (already home).
 *
 * Guards: hero.status === 'idle', hero.assignedEventId === null, not already
 * returningHome. If already at base, no-op.
 */
export function sendHome(state: GameState, heroId: HeroId): GameState {
  const hero = state.heroes.entities[heroId];
  if (!hero) return state;
  if (hero.status !== 'idle' || hero.assignedEventId !== null || hero.returningHome) return state;

  const base = baseSlot(state.map);
  const path = findPath(state.map, hero.tileId, base);
  if (path.length === 0) return state; // already at base

  return {
    ...state,
    heroes: {
      ...state.heroes,
      entities: {
        ...state.heroes.entities,
        [heroId]: {
          ...hero,
          status: 'idle',
          returningHome: true,
          path,
        },
      },
    },
  };
}

/**
 * Cancel a pending SEND_HOME within the same turn. Only valid while the hero
 * is still idle with returningHome set (i.e. turn not yet ended).
 *
 * Guards: hero.status === 'idle' && hero.returningHome
 */
export function cancelSendHome(state: GameState, heroId: HeroId): GameState {
  const hero = state.heroes.entities[heroId];
  if (!hero) return state;
  if (hero.status !== 'idle' || !hero.returningHome) return state;

  return {
    ...state,
    heroes: {
      ...state.heroes,
      entities: {
        ...state.heroes.entities,
        [heroId]: {
          ...hero,
          returningHome: false,
          path: [],
        },
      },
    },
  };
}
