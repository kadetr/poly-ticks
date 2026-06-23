// =============================================================================
// engine/domain-events.test.ts - step 7
// =============================================================================

import { describe, it, expect } from 'vitest';
import { applyAction } from './index';
import { ctx, BOOT } from '../store/bootstrap';
import { CONFIG } from '../config';
import type { GameContext, GameEvent, GameState, Hero } from '../types';

const baseState = BOOT.game.state;
const [H1, H2, H3, H4] = baseState.heroes.ids;

// Requirements at prop.max — ensures a loss scenario for seed=6.
const MAX_REQS = Object.fromEntries(CONFIG.props.map((p) => [p.key, p.max])) as Record<string, number>;

const SLOT0_TILE = 34; // slot 0 tiles: [17,18,33,34]

function emptyEvents(state: GameState): GameState {
  return { ...state, events: { ids: [], entities: {} } };
}

function withEvents(state: GameState, ...events: GameEvent[]): GameState {
  return {
    ...state,
    events: {
      ids: events.map((e) => e.id),
      entities: Object.fromEntries(events.map((e) => [e.id, e])),
    },
  };
}

function withHeroes(
  state: GameState,
  patches: Record<string, Partial<Hero>>,
): GameState {
  const entities = { ...state.heroes.entities };
  for (const [id, patch] of Object.entries(patches)) {
    entities[id] = { ...entities[id], ...patch };
  }
  return { ...state, heroes: { ...state.heroes, entities } };
}

function makeEvent(overrides: Partial<GameEvent>): GameEvent {
  return {
    id: 1,
    slotId: 0,
    title: 'X',
    tasks: [],
    requirements: MAX_REQS,
    staminaCost: 4,
    heroSlotsRequired: 1,
    rewardXp: 10,
    spawnTick: 0,
    deadlineTick: 100,
    ticksRequired: 1,
    status: 'in_progress',
    assignedHeroIds: [],
    workTicksElapsed: 0,
    completedTick: null,
    result: null,
    ...overrides,
  };
}

describe('ADVANCE_TICK domain events - win path (arrival tick 1, resolve tick 2)', () => {
  it('tick 1 emits hero_arrived; tick 2 emits event_completed, event_resolved(won), hero_leveled_up', () => {
    const event = makeEvent({
      id: 1,
      requirements: {
        influence: 4,
        courage: 4,
        intelligence: 4,
        perception: 4,
      },
      staminaCost: 4,
      rewardXp: 10,
      assignedHeroIds: [H1],
    });
    let state = withEvents(baseState, event);
    state = withHeroes(state, {
      [H1]: {
        status: 'travelling',
        path: [SLOT0_TILE],
        assignedEventId: 1,
        stamina: 10,
        speed: 4,
      },
    });
    state = { ...state, nextEventSpawnTick: 1000 }; // suppress spawn noise

    // Tick 1: hero arrives; arrival tick is entry-only (4b runs before 4a).
    const { state: s1, events: e1 } = applyAction(ctx, state, {
      type: 'ADVANCE_TICK',
    });
    expect(e1).toContainEqual({
      type: 'hero_arrived',
      heroId: H1,
      eventId: 1,
      tick: 1,
    });
    expect(e1.map((e) => e.type)).not.toContain('event_completed');

    // Tick 2: first work tick fires → event resolves.
    const { events: e2 } = applyAction(ctx, s1, { type: 'ADVANCE_TICK' });
    expect(e2).toContainEqual({ type: 'event_completed', eventId: 1, tick: 2 });
    expect(e2).toContainEqual({
      type: 'event_resolved',
      eventId: 1,
      won: true,
      auto: false,
      tick: 2,
    });
    expect(e2).toContainEqual({
      type: 'hero_leveled_up',
      heroId: H1,
      level: 2,
      tick: 2,
    });
  });
});

describe('ADVANCE_TICK domain events - loss WITH lossStatus activation (arrival tick 1, resolve tick 2)', () => {
  it('tick 1 emits hero_arrived; tick 2 emits event_completed, event_resolved(lost), loss_status_applied', () => {
    const event = makeEvent({ id: 1, staminaCost: 4, assignedHeroIds: [H1] });
    let state = withEvents(baseState, event);
    state = withHeroes(state, {
      [H1]: {
        status: 'travelling',
        path: [SLOT0_TILE],
        assignedEventId: 1,
        stamina: 14,
        speed: 4,
      },
    });
    state = {
      ...state,
      totalEventsResolved: CONFIG.lossStatusGateTiers[3].minEventsResolved, // gate[3].chance=0.55 > roll2≈0.1125
      rngState: 6,
      nextEventSpawnTick: 1000,
    };

    // Tick 1: hero arrives; no resolution yet.
    const { state: s1, events: e1 } = applyAction(ctx, state, {
      type: 'ADVANCE_TICK',
    });
    expect(e1).toContainEqual({
      type: 'hero_arrived',
      heroId: H1,
      eventId: 1,
      tick: 1,
    });
    expect(e1.map((e) => e.type)).not.toContain('event_completed');

    // Tick 2: first work tick → resolves as loss (rngState unchanged from tick
    // 1 since no draws happened; same roll sequence as before the fix).
    const { events: e2 } = applyAction(ctx, s1, { type: 'ADVANCE_TICK' });
    expect(e2).toContainEqual({ type: 'event_completed', eventId: 1, tick: 2 });
    expect(e2).toContainEqual({
      type: 'event_resolved',
      eventId: 1,
      won: false,
      auto: false,
      tick: 2,
    });
    expect(e2).toContainEqual({
      type: 'loss_status_applied',
      heroId: H1,
      key: 'exposed',
      tick: 2,
    });
  });
});

describe('ADVANCE_TICK domain events - movement transitions (returned/rested/exhausted/recovered)', () => {
  it('emits the four movement-stage events for four heroes in one tick', () => {
    let state = emptyEvents(baseState);
    state = { ...state, nextEventSpawnTick: 1000 };
    state = withHeroes(state, {
      // H1: returning, one tile from base -> arrives -> resting (hero_returned)
      [H1]: {
        status: 'returning',
        path: [state.heroes.entities[H1].tileId],
        stamina: 10,
      },
      // H2: resting with 1 tick left -> idle (hero_rested)
      [H2]: { status: 'resting', restTicksRemaining: 1 },
      // H3: exhausted with 1 tick left, assignedEventId set -> resumes travelling (hero_recovered)
      [H3]: {
        status: 'exhausted',
        exhaustedTicksRemaining: 1,
        assignedEventId: 1,
        path: [SLOT0_TILE],
      },
      // H4: travelling from a road tile with 0 stamina -> exhausted (hero_exhausted)
      // Must start at a road tile (not slot) so the free slot-exit doesn't apply.
      [H4]: {
        status: 'travelling',
        tileId: 50, // confirmed road tile (slotId: null)
        stamina: 0,
        path: [SLOT0_TILE],
        assignedEventId: 1,
      },
    });

    const { events } = applyAction(ctx, state, { type: 'ADVANCE_TICK' });

    expect(events).toContainEqual({
      type: 'hero_returned',
      heroId: H1,
      tick: 1,
    });
    expect(events).toContainEqual({ type: 'hero_rested', heroId: H2, tick: 1 });
    expect(events).toContainEqual({
      type: 'hero_recovered',
      heroId: H3,
      tick: 1,
    });
    expect(events).toContainEqual({
      type: 'hero_exhausted',
      heroId: H4,
      tileId: 50, // road tile where H4 was positioned
      tick: 1,
    });
  });
});

describe('ADVANCE_TICK domain events - loss_status_cleared', () => {
  it("emits loss_status_cleared when an idle hero's countdown reaches 0", () => {
    let state = emptyEvents(baseState);
    state = { ...state, nextEventSpawnTick: 1000 };
    state = withHeroes(state, {
      [H1]: { status: 'idle', lossStatus: { key: 'tired', ticksRemaining: 1 } },
    });

    const { events } = applyAction(ctx, state, { type: 'ADVANCE_TICK' });

    expect(events).toContainEqual({
      type: 'loss_status_cleared',
      heroId: H1,
      key: 'tired',
      tick: 1,
    });
  });
});

describe('ADVANCE_TICK domain events - event_spawned', () => {
  it('emits event_spawned when advanceSpawning creates a new event', () => {
    let state = emptyEvents(baseState);
    state = { ...state, nextEventSpawnTick: 1 }; // tick(1) >= nextEventSpawnTick -> spawns

    const { state: next, events } = applyAction(ctx, state, {
      type: 'ADVANCE_TICK',
    });

    const spawnedId = next.events.ids[0];
    expect(spawnedId).toBeDefined();
    const spawned = next.events.entities[spawnedId];
    expect(events).toContainEqual({
      type: 'event_spawned',
      eventId: spawnedId,
      slotId: spawned.slotId,
      tick: 1,
    });
  });
});

describe('ADVANCE_TICK domain events - expiry + game over + phase_changed, and the gameOver guard', () => {
  const ctxLowCap: GameContext = {
    ...ctx,
    config: { ...CONFIG, maxMissedEvents: 1 },
  };

  it('an active event past its deadline expires, triggers game over and phase_changed', () => {
    let state = withEvents(
      baseState,
      makeEvent({ id: 1, status: 'active', deadlineTick: 0 }),
    );
    state = {
      ...state,
      nextEventSpawnTick: 1000,
      missedEventCount: 0,
      gameOver: false,
      phase: 'playing',
    };

    const { state: next, events } = applyAction(ctxLowCap, state, {
      type: 'ADVANCE_TICK',
    });

    expect(events).toContainEqual({
      type: 'event_expired',
      eventId: 1,
      tick: 1,
    });
    expect(events).toContainEqual({
      type: 'phase_changed',
      phase: 'game_over',
      tick: 1,
    });
    expect(events).toContainEqual({
      type: 'game_over',
      reason: 'missed_events',
      tick: 1,
    });
    expect(next.gameOver).toBe(true);
    expect(next.phase).toBe('game_over');
    expect(next.missedEventCount).toBe(1);
  });

  it('ADVANCE_TICK is a no-op once gameOver is true', () => {
    const state: GameState = {
      ...emptyEvents(baseState),
      gameOver: true,
      phase: 'game_over',
    };
    const { state: next, events } = applyAction(ctxLowCap, state, {
      type: 'ADVANCE_TICK',
    });
    expect(next).toBe(state); // same reference - passthrough
    expect(events).toEqual([]);
  });
});

describe('ASSIGN_HERO domain events', () => {
  it('emits hero_assigned on success', () => {
    let state = withEvents(
      baseState,
      makeEvent({ id: 1, status: 'active', heroSlotsRequired: 1 }),
    );
    state = withHeroes(state, { [H1]: { status: 'idle' } });

    const { events } = applyAction(ctx, state, {
      type: 'ASSIGN_HERO',
      heroId: H1,
      eventId: 1,
    });
    expect(events).toEqual([
      { type: 'hero_assigned', heroId: H1, eventId: 1, tick: state.tick },
    ]);
  });

  it('emits nothing when the guard fails (hero not idle)', () => {
    let state = withEvents(
      baseState,
      makeEvent({ id: 1, status: 'active', heroSlotsRequired: 1 }),
    );
    state = withHeroes(state, { [H1]: { status: 'working' } });

    const { events } = applyAction(ctx, state, {
      type: 'ASSIGN_HERO',
      heroId: H1,
      eventId: 1,
    });
    expect(events).toEqual([]);
  });
});
