// =============================================================================
// engine/tick.test.ts — 4a/4b tick orchestration.
// =============================================================================

import { describe, it, expect } from 'vitest';
import {
  advanceHeroes,
  redistributeColocatedHeroes,
  chargeArrivalStamina,
  advanceEventWork,
  restAtSlot,
  applyAction,
} from './index';
import { ctx, BOOT } from '../store/bootstrap';
import { CONFIG } from '../config';
import type { GameEvent, GameState, Hero } from '../types';

const baseState = BOOT.game.state;
const HERO_A = baseState.heroes.ids[0];
const HERO_B = baseState.heroes.ids[1];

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
    status: 'in_progress',
    assignedHeroIds: [],
    workTicksElapsed: 0,
    completedTick: null,
    result: null,
    ...overrides,
  };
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

describe('advanceHeroes', () => {
  it('maps tickHero over every hero — travelling hero advances, arrives, goes working', () => {
    // Hero starts at base tile (slotId ≠ null): free slot exit consumes first
    // path step at zero stamina, then normal movement charges the rest.
    const state = withHero(baseState, HERO_A, {
      status: 'travelling',
      path: [5, 6, 7],
      speed: 4,
      stamina: 12,
      assignedEventId: 1,
    });
    const next = advanceHeroes(ctx.config, state);
    const hero = next.heroes.entities[HERO_A];
    expect(hero.tileId).toBe(7); // same end tile
    expect(hero.path).toEqual([]);
    expect(hero.stamina).toBe(10); // 12 - 2 paid steps (first exit was free)
    expect(hero.status).toBe('working'); // path emptied → arrive
  });

  it('free slot exit: hero at road tile pays full cost for every step', () => {
    // Tile 50 is confirmed road (slotId: null) — no free exit applies.
    expect(baseState.map.tiles[50].slotId).toBeNull();
    const state = withHero(baseState, HERO_A, {
      status: 'travelling',
      tileId: 50,
      path: [51, 52, 53],
      speed: 4,
      stamina: 12,
      assignedEventId: 1,
    });
    const next = advanceHeroes(ctx.config, state);
    const hero = next.heroes.entities[HERO_A];
    expect(hero.stamina).toBe(9); // all 3 steps paid
  });

  it('free slot exit: returning hero leaving event slot also exits for free', () => {
    // Hero idle-at-slot after event, now returning — first road step is free.
    const state = withHero(baseState, HERO_A, {
      status: 'returning',
      tileId: 34, // event slot 0 tile
      path: [35, 50, 119], // first step exits the slot
      speed: 4,
      stamina: 12,
    });
    expect(baseState.map.tiles[34].slotId).not.toBeNull();
    const next = advanceHeroes(ctx.config, state);
    const hero = next.heroes.entities[HERO_A];
    expect(hero.stamina).toBe(10); // 2 paid steps (exit was free)
  });
});

describe('chargeArrivalStamina', () => {
  it('charges event.staminaCost on a travelling→working transition this tick', () => {
    const event = makeEvent({ id: 1, staminaCost: 4 });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      status: 'travelling',
      assignedEventId: 1,
      stamina: 10,
    });
    const prevHeroes = state.heroes; // status still 'travelling'

    const arrived = withHero(state, HERO_A, { status: 'working' });
    const next = chargeArrivalStamina(arrived, prevHeroes);

    expect(next.heroes.entities[HERO_A].stamina).toBe(6); // 10 - 4
  });

  it('clamps at 0 when stamina < staminaCost', () => {
    const event = makeEvent({ id: 1, staminaCost: 4 });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      status: 'travelling',
      assignedEventId: 1,
      stamina: 2,
    });
    const prevHeroes = state.heroes;

    const arrived = withHero(state, HERO_A, { status: 'working' });
    const next = chargeArrivalStamina(arrived, prevHeroes);

    expect(next.heroes.entities[HERO_A].stamina).toBe(0);
  });

  it('leaves a hero unchanged if it did NOT just transition (already working)', () => {
    const event = makeEvent({ id: 1, staminaCost: 4 });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      status: 'working',
      assignedEventId: 1,
      stamina: 10,
    });
    const prevHeroes = state.heroes; // already 'working' in prev too

    const next = chargeArrivalStamina(state, prevHeroes);
    expect(next).toBe(state); // no arrivals — same reference, untouched
  });

  it('triggers pendingRefill on returning→resting transition: stamina refilled to max, flag cleared', () => {
    const maxStamina = 20;
    const before = withHero(baseState, HERO_A, {
      status: 'returning',
      stamina: 3, // low stamina
      maxStamina,
      pendingRefill: true,
    });
    const after = withHero(before, HERO_A, {
      status: 'resting', // transition happened in advanceHeroes
    });
    const next = chargeArrivalStamina(after, before.heroes);

    const hero = next.heroes.entities[HERO_A];
    expect(hero.stamina).toBe(maxStamina); // fully refilled
    expect(hero.pendingRefill).toBe(false); // flag consumed
  });

  it('does not refill when pendingRefill is false on home arrival', () => {
    const before = withHero(baseState, HERO_A, {
      status: 'returning',
      stamina: 3,
      maxStamina: 20,
      pendingRefill: false,
    });
    const after = withHero(before, HERO_A, { status: 'resting' });
    const next = chargeArrivalStamina(after, before.heroes);
    expect(next.heroes.entities[HERO_A].stamina).toBe(3); // unchanged
  });
});

describe('advanceEventWork', () => {
  it('does NOT increment when not all assigned heroes are working', () => {
    const event = makeEvent({
      id: 1,
      heroSlotsRequired: 2,
      assignedHeroIds: [HERO_A, HERO_B],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, { status: 'working' });
    state = withHero(state, HERO_B, { status: 'travelling' });

    const next = advanceEventWork(state);
    expect(next.events.entities[1].workTicksElapsed).toBe(0);
  });

  it('increments by 1 when ALL assigned heroes are working (2-hero event)', () => {
    const event = makeEvent({
      id: 1,
      heroSlotsRequired: 2,
      assignedHeroIds: [HERO_A, HERO_B],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, { status: 'working' });
    state = withHero(state, HERO_B, { status: 'working' });

    const next = advanceEventWork(state);
    expect(next.events.entities[1].workTicksElapsed).toBe(1);
  });

  it('increments for a single-hero event whose hero is working', () => {
    const event = makeEvent({
      id: 1,
      heroSlotsRequired: 1,
      assignedHeroIds: [HERO_A],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, { status: 'working' });

    const next = advanceEventWork(state);
    expect(next.events.entities[1].workTicksElapsed).toBe(1);
  });

  it('ignores active events and events with no assigned heroes', () => {
    const active = makeEvent({ id: 1, status: 'active', assignedHeroIds: [] });
    const empty = makeEvent({
      id: 2,
      status: 'in_progress',
      assignedHeroIds: [],
    });
    const state = withEvents(baseState, active, empty);

    const next = advanceEventWork(state);
    expect(next).toBe(state); // nothing progressed — same reference
  });
});

describe('ADVANCE_TICK integration (4a + 4b)', () => {
  it('arrival tick is entry-only (no work tick); 1-tick event resolves on the tick AFTER entry', () => {
    // advanceEventWork now runs BEFORE advanceHeroes, so a hero that arrives
    // this tick (travelling→working in 4a) is not yet 'working' when 4b runs.
    // Tick 1: hero arrives, stamina charged, workTicksElapsed stays 0.
    // Tick 2: hero is already 'working' when 4b runs → first work tick →
    //         workTicksElapsed=1 >= ticksRequired=1 → 5a resolves the event.
    const event = makeEvent({
      id: 1,
      slotId: 0, // tiles [17,18,33,34]
      heroSlotsRequired: 1,
      assignedHeroIds: [HERO_A],
      ticksRequired: 1,
      staminaCost: 4,
      rewardXp: 10,
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      status: 'travelling',
      path: [34], // one tile from slot-0
      assignedEventId: 1,
      stamina: 10,
      speed: 4,
    });

    // --- tick 1: arrival, entry-stamina charged, event still in_progress ---
    const { state: s1 } = applyAction(ctx, state, { type: 'ADVANCE_TICK' });
    const heroT1 = s1.heroes.entities[HERO_A];
    const evT1 = s1.events.entities[1];

    // 4a: free slot exit from base (path=[34]→tileId=34,path=[]) + arrive +
    // entry charge: 10 - 0 travel (free exit) - 4 entry = 6
    expect(heroT1.tileId).toBe(34);
    expect(heroT1.stamina).toBe(6);
    expect(heroT1.status).toBe('working');

    // 4b ran BEFORE 4a this tick, so the arrival does NOT count as a work tick.
    expect(evT1.workTicksElapsed).toBe(0);
    expect(evT1.status).toBe('in_progress');

    // --- tick 2: first work tick → resolves ---
    // coverage=1 (operator covers all axes ≥ requirements),
    // staminaMultiplier=min(1, 5/4)=1 → winProbability=1 → guaranteed win.
    const { state: s2 } = applyAction(ctx, s1, { type: 'ADVANCE_TICK' });
    const heroT2 = s2.heroes.entities[HERO_A];
    const evT2 = s2.events.entities[1];

    expect(evT2.status).toBe('resolved_won');
    expect(evT2.result).not.toBeNull();
    expect(evT2.result?.won).toBe(true);
    expect(evT2.result?.coverage).toBe(1);
    expect(evT2.result?.winProbability).toBe(1);
    expect(evT2.result?.xpAwarded).toBe(10);
    expect(evT2.completedTick).toBe(s2.tick);

    // Chaining: win → idle AT THE SLOT (tile 34), assignable, no path.
    expect(heroT2.status).toBe('idle');
    expect(heroT2.tileId).toBe(34);
    expect(heroT2.path).toEqual([]);
    expect(heroT2.assignedEventId).toBeNull();

    // xp/level-up: hero starts xp:0 level:1. +10 xp → level 2.
    expect(heroT2.level).toBe(2);
    expect(heroT2.xp).toBe(0);
    expect(heroT2.xpToNextLevel).toBe(20);
    expect(heroT2.unspentLevelPoints).toBe(CONFIG.progression.levelPointsPerLevel);

    expect(s2.totalEventsResolved).toBe(1);
    expect(s2.totalHeroLevels).toBe(baseState.totalHeroLevels + 1);
  });

  it('remains deterministic — same input state, applied twice, deep-equal', () => {
    const event = makeEvent({ id: 1, slotId: 0, assignedHeroIds: [HERO_A] });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      status: 'travelling',
      path: [34],
      assignedEventId: 1,
    });

    const r1 = applyAction(ctx, state, { type: 'ADVANCE_TICK' });
    const r2 = applyAction(ctx, state, { type: 'ADVANCE_TICK' });
    expect(r2).toEqual(r1);
  });
});

describe('redistributeColocatedHeroes', () => {
  const baseTiles = [119, 120, 135, 136]; // the 4 base-block tiles (CONFIG)

  it('no collisions: state unchanged (same reference)', () => {
    // boot placement already puts heroes on distinct base tiles
    const next = redistributeColocatedHeroes(ctx.config, baseState);
    expect(next).toBe(baseState);
  });

  it('two heroes sharing a base tile are spread to distinct tiles in the block', () => {
    let state = withHero(baseState, HERO_A, { status: 'idle', tileId: 119 });
    state = withHero(state, HERO_B, { status: 'idle', tileId: 119 });

    const next = redistributeColocatedHeroes(ctx.config, state);
    const tileA = next.heroes.entities[HERO_A].tileId;
    const tileB = next.heroes.entities[HERO_B].tileId;

    expect(tileA).not.toBe(tileB);
    for (const t of [tileA, tileB]) expect(baseTiles).toContain(t);
    // HERO_A (processed first, heroes.ids order) keeps its tile.
    expect(tileA).toBe(119);
  });

  it('heroes sharing a ROAD tile (slotId null) are left untouched', () => {
    let state = withHero(baseState, HERO_A, {
      status: 'exhausted',
      tileId: 50,
    });
    state = withHero(state, HERO_B, { status: 'exhausted', tileId: 50 });
    expect(state.map.tiles[50].slotId).toBeNull();

    const next = redistributeColocatedHeroes(ctx.config, state);
    expect(next).toBe(state); // no-op
  });

  it('idempotent: a second pass over an already-redistributed state is a no-op', () => {
    let state = withHero(baseState, HERO_A, { status: 'idle', tileId: 119 });
    state = withHero(state, HERO_B, { status: 'idle', tileId: 119 });

    const once = redistributeColocatedHeroes(ctx.config, state);
    const twice = redistributeColocatedHeroes(ctx.config, once);
    expect(twice).toBe(once);
  });

  it('ADVANCE_TICK: a returning hero arriving on an occupied base tile is placed on a free one, for free', () => {
    // HERO_A already resting on tile 119.
    let state = withHero(baseState, HERO_A, { status: 'idle', tileId: 119 });
    // HERO_B one step from arriving AT 119 too.
    state = withHero(state, HERO_B, {
      status: 'returning',
      tileId: 103,
      path: [119],
    });
    const staminaBefore = state.heroes.entities[HERO_B].stamina;

    const { state: next } = applyAction(ctx, state, { type: 'ADVANCE_TICK' });

    expect(next.heroes.entities[HERO_A].tileId).toBe(119); // unchanged
    expect(next.heroes.entities[HERO_B].status).toBe('resting'); // arrived
    expect(next.heroes.entities[HERO_B].tileId).not.toBe(119); // redirected
    expect(baseTiles).toContain(next.heroes.entities[HERO_B].tileId);
    // redistribution costs nothing extra beyond the normal 1-cell arrival.
    // Hero B starts at road tile 103 (no free exit), so one paid step.
    const cost = ctx.config.movement.staminaCostPerCell;
    expect(next.heroes.entities[HERO_B].stamina).toBe(staminaBefore - cost);
  });
});

describe('restAtSlot', () => {
  // Slot 0 tiles: [17, 18, 33, 34]. Base tiles: [119, 120, 135, 136].

  it('idle hero on event slot tile recovers increaseStamina per tick', () => {
    const { increaseStamina } = CONFIG.progression;
    const stamina = 5;
    const state = withHero(baseState, HERO_A, {
      status: 'idle',
      tileId: 34, // slot 0 tile (not base)
      stamina,
    });
    expect(baseState.map.tiles[34].slotId).not.toBeNull();

    const next = restAtSlot(CONFIG, state);
    expect(next.heroes.entities[HERO_A].stamina).toBe(stamina + increaseStamina);
  });

  it('caps stamina at maxStamina', () => {
    const { increaseStamina } = CONFIG.progression;
    const maxStamina = 10;
    const state = withHero(baseState, HERO_A, {
      status: 'idle',
      tileId: 34,
      stamina: maxStamina - increaseStamina + 1, // one below the cap after recovery
      maxStamina,
    });
    const next = restAtSlot(CONFIG, state);
    expect(next.heroes.entities[HERO_A].stamina).toBe(maxStamina);
  });

  it('no recovery when already at maxStamina — returns same reference', () => {
    const state = withHero(baseState, HERO_A, {
      status: 'idle',
      tileId: 34,
      stamina: 20,
      maxStamina: 20,
    });
    expect(restAtSlot(CONFIG, state)).toBe(state);
  });

  it('idle hero at base tile does NOT recover', () => {
    const stamina = 5;
    const state = withHero(baseState, HERO_A, {
      status: 'idle',
      tileId: 119, // base tile
      stamina,
    });
    const next = restAtSlot(CONFIG, state);
    expect(next.heroes.entities[HERO_A].stamina).toBe(stamina); // unchanged
  });

  it('non-idle hero (working) at event slot does NOT recover', () => {
    const stamina = 5;
    const state = withHero(baseState, HERO_A, {
      status: 'working',
      tileId: 34,
      stamina,
    });
    expect(restAtSlot(CONFIG, state)).toBe(state);
  });
});
