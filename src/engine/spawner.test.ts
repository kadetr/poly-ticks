// =============================================================================
// engine/spawner.test.ts - step 6
// =============================================================================

import { describe, it, expect } from 'vitest';
import {
  pickTickTier,
  pickLevelTier,
  isSlotOccupied,
  pickGenerationTier,
  pickSpawnLocation,
  spawnEvent,
  baseProximityFilter,
  advanceSpawning,
  allocateEventId,
  findPath,
  makeRng,
} from './index';
import { ctx, BOOT } from '../store/bootstrap';
import { CONFIG } from '../config';
import type { GameEvent, GameState, TickTier } from '../types';

const baseState = BOOT.game.state;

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

function makeEvent(overrides: Partial<GameEvent>): GameEvent {
  return {
    id: 1,
    slotId: 0,
    title: 'X',
    tasks: [],
    requirements: { influence: 1, courage: 1, intelligence: 1, perception: 1 },
    staminaCost: 3,
    heroSlotsRequired: 1,
    rewardXp: 10,
    spawnTick: 0,
    deadlineTick: 12,
    ticksRequired: 1,
    status: 'active',
    assignedHeroIds: [],
    workTicksElapsed: 0,
    completedTick: null,
    result: null,
    ...overrides,
  };
}

describe('pickTickTier / pickLevelTier', () => {
  const tiers: TickTier<string>[] = [
    { minTick: 0, value: 'a' },
    { minTick: 21, value: 'b' },
    { minTick: 51, value: 'c' },
  ];
  it('picks the highest tier <= value, at boundaries', () => {
    expect(pickTickTier(tiers, 0)).toBe('a');
    expect(pickTickTier(tiers, 20)).toBe('a');
    expect(pickTickTier(tiers, 21)).toBe('b');
    expect(pickTickTier(tiers, 50)).toBe('b');
    expect(pickTickTier(tiers, 51)).toBe('c');
    expect(pickTickTier(tiers, 1000)).toBe('c');
  });

  it('real config tiers: spawnInterval and maxActiveEvents at boundaries', () => {
    const st = CONFIG.events.spawnIntervalTiers;
    expect(pickTickTier(st, st[1].minTick - 1)).toBe(st[0].value);
    expect(pickTickTier(st, st[1].minTick)).toBe(st[1].value);
    const lt = CONFIG.events.maxActiveEventsTiers;
    expect(pickLevelTier(lt, lt[1].minTotalHeroLevels - 1)).toBe(lt[0].value);
    expect(pickLevelTier(lt, lt[1].minTotalHeroLevels)).toBe(lt[1].value);
  });
});

describe('isSlotOccupied', () => {
  it('active/in_progress always occupies', () => {
    const state = withEvents(
      baseState,
      makeEvent({ id: 1, slotId: 0, status: 'active' }),
    );
    expect(isSlotOccupied(CONFIG, state, 0, 100)).toBe(true);
  });

  it('resolved_* occupies until tick - completedTick >= autoDismissTurns, then frees', () => {
    const state = withEvents(
      baseState,
      makeEvent({ id: 1, slotId: 0, status: 'resolved_won', completedTick: 5 }),
    );
    const dismiss = CONFIG.events.autoDismissTurns; // 4
    expect(isSlotOccupied(CONFIG, state, 0, 5 + dismiss - 1)).toBe(true); // 3 < 4
    expect(isSlotOccupied(CONFIG, state, 0, 5 + dismiss)).toBe(false); // 4 >= 4
  });

  it('resolved_lost occupies for autoDismissLostTurns ticks, then frees', () => {
    const state = withEvents(
      baseState,
      makeEvent({
        id: 1,
        slotId: 0,
        status: 'resolved_lost',
        completedTick: 5,
      }),
    );
    const dismiss = CONFIG.events.autoDismissLostTurns;
    expect(isSlotOccupied(CONFIG, state, 0, 5 + dismiss - 1)).toBe(true);
    expect(isSlotOccupied(CONFIG, state, 0, 5 + dismiss)).toBe(false);
  });

  it('an unrelated slot is never occupied by another slots event', () => {
    const state = withEvents(
      baseState,
      makeEvent({ id: 1, slotId: 0, status: 'active' }),
    );
    expect(isSlotOccupied(CONFIG, state, 8, 0)).toBe(false);
  });
});

describe('pickGenerationTier', () => {
  it('always returns the only nonzero-weight tier, any seed', () => {
    const cfg = {
      ...CONFIG,
      events: {
        ...CONFIG.events,
        tierWeightsByTick: [{ minTick: 0, value: { medium: 1 } }],
      },
    };
    for (const seed of [1, 2, 3, 99]) {
      expect(pickGenerationTier(cfg, makeRng(seed), 0)).toBe('medium');
    }
  });
});

describe('pickSpawnLocation', () => {
  it('with no active events, returns some unoccupied event slot', () => {
    const state = emptyEvents(baseState);
    const slot = pickSpawnLocation(CONFIG, state, makeRng(1), 0);
    expect(slot).not.toBeNull();
    expect(slot?.kind).toBe('event');
  });

  it('excludes occupied slots and prefers the farthest from active events', () => {
    const state = withEvents(
      baseState,
      makeEvent({ id: 1, slotId: 0, status: 'active' }),
    );
    const slot = pickSpawnLocation(CONFIG, state, makeRng(1), 0);
    expect(slot).not.toBeNull();
    expect(slot?.id).not.toBe(0);

    const slot0 = baseState.map.slots.find((s) => s.id === 0)!;
    const candidates = baseState.map.slots.filter(
      (s) => s.kind === 'event' && s.id !== 0,
    );
    const maxDist = Math.max(
      ...candidates.map(
        (s) =>
          Math.abs(s.blockRow - slot0.blockRow) +
          Math.abs(s.blockCol - slot0.blockCol),
      ),
    );
    const dist =
      Math.abs(slot!.blockRow - slot0.blockRow) +
      Math.abs(slot!.blockCol - slot0.blockCol);
    expect(dist).toBe(maxDist);
  });

  it('returns null when every event slot is occupied', () => {
    const allOccupied = baseState.map.slots
      .filter((s) => s.kind === 'event')
      .map((s, i) => makeEvent({ id: i + 1, slotId: s.id, status: 'active' }));
    const state = withEvents(baseState, ...allOccupied);
    expect(pickSpawnLocation(CONFIG, state, makeRng(1), 0)).toBeNull();
  });
});

describe('spawnEvent', () => {
  it("generates content within the forced 'easy' tier's ranges", () => {
    const state = emptyEvents(baseState);
    const tierCfg = CONFIG.events.generationTiers.find(
      (t) => t.key === 'easy',
    )!;
    const event = spawnEvent(ctx, state, makeRng(5), 0, 99, {
      forcedTier: 'easy',
    });

    expect(event).not.toBeNull();
    const ev = event!;
    expect(ev.id).toBe(99);
    expect(ev.status).toBe('active');
    expect(ev.tasks.length).toBeGreaterThanOrEqual(tierCfg.taskCount[0]);
    expect(ev.tasks.length).toBeLessThanOrEqual(tierCfg.taskCount[1]);
    expect(ev.staminaCost).toBeGreaterThanOrEqual(tierCfg.staminaCostRange[0]);
    expect(ev.staminaCost).toBeLessThanOrEqual(tierCfg.staminaCostRange[1]);
    expect(ev.ticksRequired).toBeGreaterThanOrEqual(
      tierCfg.ticksRequiredRange[0],
    );
    expect(ev.rewardXp).toBeGreaterThanOrEqual(tierCfg.rewardXpRange[0]);
    expect(ev.deadlineTick).toBe(0 + 12); // deadlineTurnTiers@tick0 = 12
    expect([1, 2]).toContain(ev.heroSlotsRequired);

    const taskKeys = new Set(ev.tasks.map((t) => t.propKey));
    for (const prop of CONFIG.props) {
      const req = ev.requirements[prop.key]!;
      if (taskKeys.has(prop.key)) {
        expect(req).toBeGreaterThanOrEqual(tierCfg.reqRange[0]);
        expect(req).toBeLessThanOrEqual(tierCfg.reqRange[1]);
      } else if (tierCfg.baselineReqRange) {
        expect(req).toBeGreaterThanOrEqual(tierCfg.baselineReqRange[0]);
        expect(req).toBeLessThanOrEqual(tierCfg.baselineReqRange[1]);
      } else {
        expect(req).toBe(tierCfg.baselineReq);
      }
    }
  });

  it('returns null when no slot is available', () => {
    const allOccupied = baseState.map.slots
      .filter((s) => s.kind === 'event')
      .map((s, i) => makeEvent({ id: i + 1, slotId: s.id, status: 'active' }));
    const state = withEvents(baseState, ...allOccupied);
    expect(spawnEvent(ctx, state, makeRng(1), 0, 999)).toBeNull();
  });
});

describe('baseProximityFilter', () => {
  it('selects event slots reachable from base in [2,4] tiles', () => {
    const state = emptyEvents(baseState);
    const baseTile = state.heroes.entities[state.heroes.ids[0]].tileId;
    const filter = baseProximityFilter(state, baseTile, 2, 4);
    const matches = state.map.slots.filter(
      (s) => s.kind === 'event' && filter(s),
    );
    expect(matches.length).toBeGreaterThan(0);
    for (const s of matches) {
      const len = findPath(state.map, baseTile, s).length;
      expect(len).toBeGreaterThanOrEqual(2);
      expect(len).toBeLessThanOrEqual(4);
    }
  });
});

describe('initGame - first event', () => {
  it('spawns one easy-tier event, 2-4 tiles from a base tile', () => {
    expect(baseState.events.ids.length).toBe(1);
    const ev = baseState.events.entities[baseState.events.ids[0]];
    expect(ev.status).toBe('active');

    const easyTier = CONFIG.events.generationTiers.find(
      (t) => t.key === 'easy',
    )!;
    expect(ev.staminaCost).toBeGreaterThanOrEqual(easyTier.staminaCostRange[0]);
    expect(ev.staminaCost).toBeLessThanOrEqual(easyTier.staminaCostRange[1]);

    const baseTile = baseState.heroes.entities[baseState.heroes.ids[0]].tileId;
    const slot = baseState.map.slots.find((s) => s.id === ev.slotId)!;
    const len = findPath(baseState.map, baseTile, slot).length;
    expect(len).toBeGreaterThanOrEqual(2);
    expect(len).toBeLessThanOrEqual(4);
  });
});

describe('advanceSpawning', () => {
  it('does nothing before nextEventSpawnTick (deep-equal aside from recomputed tiers)', () => {
    const state: GameState = {
      ...emptyEvents(baseState),
      nextEventSpawnTick: 100,
      totalHeroLevels: 4,
    };
    const next = advanceSpawning(ctx, state, makeRng(1), 0);
    expect(next).toEqual(state); // spawnInterval(8)/maxActiveEvents(1) unchanged at tick0/levels4
  });

  it('respects maxActiveEvents - does not spawn when at cap', () => {
    const cap = CONFIG.events.maxActiveEventsTiers[0].value;
    const spawnInterval = CONFIG.events.spawnIntervalTiers[0].value;
    const events = Array.from({ length: cap }, (_, i) =>
      makeEvent({ id: i + 1, slotId: i, status: 'active' }),
    );
    const state = withEvents(baseState, ...events);
    const next = advanceSpawning(
      ctx,
      { ...state, nextEventSpawnTick: 0 },
      makeRng(1),
      0,
    );
    expect(next.events.ids.length).toBe(cap); // unchanged
    expect(next.nextEventSpawnTick).toBe(0 + spawnInterval); // advanced by spawnInterval
  });

  it('a slot freed past autoDismissTurns becomes spawn-eligible again', () => {
    const dismiss = CONFIG.events.autoDismissTurns; // 4
    const resolved = makeEvent({
      id: 1,
      slotId: 0,
      status: 'resolved_won',
      completedTick: 0,
    });
    const state = withEvents(baseState, resolved); // 0 active/in_progress -> below cap
    const tick = dismiss; // exactly dismissed
    const { id: allocatedId } = allocateEventId({
      ...state,
      nextEventSpawnTick: tick,
    });
    const next = advanceSpawning(
      ctx,
      { ...state, nextEventSpawnTick: tick },
      makeRng(2),
      tick,
    );

    expect(next.events.ids.length).toBe(2); // old resolved record kept + new spawned
    const newEvent = next.events.entities[allocatedId];
    expect(newEvent.status).toBe('active');
    expect(next.nextEventId).toBe(allocatedId + 1);
    expect(next.nextEventSpawnTick).toBe(tick + next.spawnInterval);
  });
});
