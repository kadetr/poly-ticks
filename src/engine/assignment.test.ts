// =============================================================================
// engine/assignment.test.ts — ASSIGN_HERO / SEND_HOME (4a)
// =============================================================================

import { describe, it, expect } from 'vitest';
import { assignHero, sendHome, cancelSendHome, tickHero, baseSlot, applyAction } from './index';
import { ctx, BOOT } from '../store/bootstrap';
import type { GameEvent, GameState, Hero } from '../types';

const baseState = BOOT.game.state;
const HERO_ID = baseState.heroes.ids[0]; // 'hero-1', on a base tile (119/120/135/136)

// Slot 0 (label 'E1') tiles: [17, 18, 33, 34]; slot 8 (label 'E9') tiles: [74,75,90,91].
function makeEvent(overrides: Partial<GameEvent>): GameEvent {
  return {
    id: 1,
    slotId: 0,
    title: 'Test event',
    tasks: [],
    requirements: { influence: 4, courage: 4, intelligence: 4, perception: 4 },
    staminaCost: 4,
    heroSlotsRequired: 1,
    rewardXp: 10,
    spawnTick: 0,
    deadlineTick: 100,
    ticksRequired: 1,
    status: 'active',
    assignedHeroIds: [],
    workTicksElapsed: 0,
    completedTick: null,
    result: null,
    ...overrides,
  };
}

function withEvent(state: GameState, event: GameEvent): GameState {
  return {
    ...state,
    events: { ids: [event.id], entities: { [event.id]: event } },
  };
}

function withHero(
  state: GameState,
  heroId: string,
  patch: Partial<Hero>,
): GameState {
  const hero = state.heroes.entities[heroId];
  return {
    ...state,
    heroes: {
      ...state.heroes,
      entities: { ...state.heroes.entities, [heroId]: { ...hero, ...patch } },
    },
  };
}

describe('assignHero', () => {
  it('idle-at-base hero → stays idle with path pre-computed, event → in_progress', () => {
    const event = makeEvent({ id: 1, slotId: 0 }); // E1, base→E1 path is non-empty
    const state = withEvent(baseState, event);

    const next = assignHero(state, HERO_ID, 1);
    const hero = next.heroes.entities[HERO_ID];

    expect(hero.status).toBe('idle'); // stays idle until ADVANCE_TICK
    expect(hero.assignedEventId).toBe(1);
    expect(hero.path.length).toBeGreaterThan(0); // path pre-computed
    expect([17, 18, 33, 34]).toContain(hero.path[hero.path.length - 1]); // a slot-0 tile

    const updatedEvent = next.events.entities[1];
    expect(updatedEvent.status).toBe('in_progress');
    expect(updatedEvent.assignedHeroIds).toEqual([HERO_ID]);
  });

  it('chaining: an idle hero on a DIFFERENT event slot paths FROM that slot, not from base', () => {
    // Hero is idling on slot-0 tile 34 (as if it just finished event there).
    let state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 34,
      path: [],
      assignedEventId: null,
    });
    const event = makeEvent({ id: 2, slotId: 8 }); // E9
    state = withEvent(state, event);

    const next = assignHero(state, HERO_ID, 2);
    const hero = next.heroes.entities[HERO_ID];

    expect(hero.status).toBe('idle'); // stays idle until ADVANCE_TICK
    // path[0] is a road tile adjacent to slot-0 (not a base or slot tile)
    expect(next.map.tiles[hero.path[0]].kind).toBe('road');
    expect([74, 75, 90, 91]).toContain(hero.path[hero.path.length - 1]); // a slot-8 tile
  });

  it('zero-distance assignment: hero already on the target slot tile → idle with path=[], becomes working after ADVANCE_TICK', () => {
    // Hero idling on slot-0 tile 17; target event is ALSO at slot 0.
    let state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 17,
      path: [],
      assignedEventId: null,
    });
    const event = makeEvent({ id: 3, slotId: 0 });
    state = withEvent(state, event);

    const next = assignHero(state, HERO_ID, 3);
    const hero = next.heroes.entities[HERO_ID];
    expect(hero.status).toBe('idle');
    expect(hero.path).toEqual([]);

    // advanceHeroes transitions idle-committed → travelling, then tickHero
    // with path=[] immediately arrives → working.
    const travelling = { ...hero, status: 'travelling' as const };
    const arrived = tickHero(ctx.config, travelling);
    expect(arrived.status).toBe('working');
  });

  it('guard: assigning a non-idle hero is a no-op', () => {
    const event = makeEvent({ id: 1, slotId: 0 });
    let state = withEvent(baseState, event);
    state = withHero(state, HERO_ID, { status: 'travelling' });

    const next = assignHero(state, HERO_ID, 1);
    expect(next).toEqual(state);
  });

  it('guard: assigning when heroSlotsRequired is already met is a no-op', () => {
    const event = makeEvent({
      id: 1,
      slotId: 0,
      heroSlotsRequired: 1,
      assignedHeroIds: ['hero-2'],
      status: 'in_progress',
    });
    const state = withEvent(baseState, event);

    const next = assignHero(state, HERO_ID, 1);
    expect(next).toEqual(state);
  });
});

describe('sendHome', () => {
  it('idle hero at an event slot → stays idle with returningHome=true and path pre-computed', () => {
    const state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 34,
      path: [],
      assignedEventId: null,
    });

    const next = sendHome(state, HERO_ID);
    const hero = next.heroes.entities[HERO_ID];

    expect(hero.status).toBe('idle'); // stays idle until ADVANCE_TICK
    expect(hero.returningHome).toBe(true);
    expect(hero.path.length).toBeGreaterThan(0);
    const base = baseSlot(state.map);
    const baseTiles = state.map.tiles
      .filter((t) => t.slotId === base.id)
      .map((t) => t.id);
    expect(baseTiles).toContain(hero.path[hero.path.length - 1]);
  });

  it('idle hero already at base is a no-op', () => {
    const next = sendHome(baseState, HERO_ID); // hero-1 starts idle at base
    expect(next).toEqual(baseState);
  });

  it('guard: sendHome on a non-idle hero is a no-op', () => {
    const state = withHero(baseState, HERO_ID, {
      status: 'travelling',
      tileId: 34,
    });
    const next = sendHome(state, HERO_ID);
    expect(next).toEqual(state);
  });

  it('guard: sendHome on an already-returningHome hero is a no-op', () => {
    const state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 34,
      returningHome: true,
      path: [100],
    });
    const next = sendHome(state, HERO_ID);
    expect(next).toEqual(state);
  });
});

describe('cancelSendHome', () => {
  it('returningHome hero reverts to plain idle with path cleared', () => {
    const state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 34,
      path: [],
      assignedEventId: null,
    });
    const committed = sendHome(state, HERO_ID);
    expect(committed.heroes.entities[HERO_ID].returningHome).toBe(true);

    const cancelled = cancelSendHome(committed, HERO_ID);
    const hero = cancelled.heroes.entities[HERO_ID];
    expect(hero.status).toBe('idle');
    expect(hero.returningHome).toBe(false);
    expect(hero.path).toEqual([]);
  });

  it('guard: cancel on a non-returningHome hero is a no-op', () => {
    const state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 34,
      returningHome: false,
    });
    const next = cancelSendHome(state, HERO_ID);
    expect(next).toEqual(state);
  });

  it('CANCEL_SEND_HOME action: after cancel the hero can be assigned an event', () => {
    const event = makeEvent({ id: 1, slotId: 0 });
    let state = withHero(baseState, HERO_ID, {
      status: 'idle',
      tileId: 34,
      path: [],
      assignedEventId: null,
    });
    state = { ...state, events: { ids: [1], entities: { 1: event } } };
    state = sendHome(state, HERO_ID);

    const cancelled = applyAction(ctx, state, { type: 'CANCEL_SEND_HOME', heroId: HERO_ID }).state;
    expect(cancelled.heroes.entities[HERO_ID].returningHome).toBe(false);

    // Can now assign to a new event
    const assigned = applyAction(ctx, cancelled, { type: 'ASSIGN_HERO', heroId: HERO_ID, eventId: 1 }).state;
    expect(assigned.heroes.entities[HERO_ID].assignedEventId).toBe(1);
  });
});

describe('UNASSIGN_HERO', () => {
  it('committed-idle hero is unassigned: reverts to idle with no event, event reverts to active', () => {
    const event = makeEvent({ id: 1, slotId: 0 });
    let state = withEvent(baseState, event);
    state = assignHero(state, HERO_ID, 1); // hero stays idle, event in_progress

    const next = applyAction(ctx, state, { type: 'UNASSIGN_HERO', heroId: HERO_ID }).state;
    const hero = next.heroes.entities[HERO_ID];
    expect(hero.status).toBe('idle');
    expect(hero.assignedEventId).toBeNull();
    expect(hero.path).toEqual([]);
    expect(next.events.entities[1].status).toBe('active');
    expect(next.events.entities[1].assignedHeroIds).toEqual([]);
  });

  it('no-op when hero has no pending assignment (not committed)', () => {
    const result = applyAction(ctx, baseState, { type: 'UNASSIGN_HERO', heroId: HERO_ID });
    expect(result.state).toEqual(baseState);
    expect(result.events).toEqual([]);
  });

  it('no-op once hero is travelling (turn already ended)', () => {
    const event = makeEvent({ id: 1, slotId: 0 });
    let state = withEvent(baseState, event);
    state = withHero(state, HERO_ID, { status: 'travelling', assignedEventId: 1 });

    const result = applyAction(ctx, state, { type: 'UNASSIGN_HERO', heroId: HERO_ID });
    expect(result.state).toEqual(state);
  });
});

describe('clone — assignHero', () => {
  it('clone hero fills both slots of an empty 2-hero event', () => {
    const event = makeEvent({ id: 1, slotId: 0, heroSlotsRequired: 2 });
    let state = withEvent(baseState, event);
    state = withHero(state, HERO_ID, { cloneActive: true });

    const next = assignHero(state, HERO_ID, 1);
    const updatedEvent = next.events.entities[1];

    expect(updatedEvent.assignedHeroIds).toEqual([HERO_ID, HERO_ID]);
    expect(updatedEvent.status).toBe('in_progress');
    expect(next.heroes.entities[HERO_ID].assignedEventId).toBe(1);
  });

  it('unassigning a clone hero removes both copies and reverts event to active', () => {
    const event = makeEvent({ id: 1, slotId: 0, heroSlotsRequired: 2 });
    let state = withEvent(baseState, event);
    state = withHero(state, HERO_ID, { cloneActive: true });
    state = assignHero(state, HERO_ID, 1);

    const next = applyAction(ctx, state, { type: 'UNASSIGN_HERO', heroId: HERO_ID }).state;
    expect(next.events.entities[1].assignedHeroIds).toEqual([]);
    expect(next.events.entities[1].status).toBe('active');
  });

  it('clone on a 1-slot event assigns once (no doubling)', () => {
    const event = makeEvent({ id: 1, slotId: 0, heroSlotsRequired: 1 });
    let state = withEvent(baseState, event);
    state = withHero(state, HERO_ID, { cloneActive: true });

    const next = assignHero(state, HERO_ID, 1);
    expect(next.events.entities[1].assignedHeroIds).toEqual([HERO_ID]);
  });

  it('non-clone hero on an empty 2-slot event assigns once (normal)', () => {
    const event = makeEvent({ id: 1, slotId: 0, heroSlotsRequired: 2 });
    const state = withEvent(baseState, event);

    const next = assignHero(state, HERO_ID, 1);
    expect(next.events.entities[1].assignedHeroIds).toEqual([HERO_ID]);
    expect(next.events.entities[1].status).toBe('in_progress');
  });

  it('clone on a 2-slot event with 1 hero already assigned fills the second slot once', () => {
    const event = makeEvent({
      id: 1,
      slotId: 0,
      heroSlotsRequired: 2,
      assignedHeroIds: ['hero-2'],
      status: 'in_progress',
    });
    let state = withEvent(baseState, event);
    state = withHero(state, HERO_ID, { cloneActive: true });

    const next = assignHero(state, HERO_ID, 1);
    expect(next.events.entities[1].assignedHeroIds).toEqual(['hero-2', HERO_ID]);
  });
});
