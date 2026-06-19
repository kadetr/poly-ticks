// =============================================================================
// engine/resolution.test.ts — 5a (resolveEvent/resolveCompletedEvents,
// awardXpAndLevelUp, lossStatusGate) and 5b (advanceLossStatusCountdown).
// =============================================================================

import { describe, it, expect } from 'vitest';
import {
  resolveEvent,
  resolveCompletedEvents,
  awardXpAndLevelUp,
  lossStatusGate,
  advanceLossStatusCountdown,
  applyAction,
  makeRng,
  baseSlot,
} from './index';
import { ctx, BOOT } from '../store/bootstrap';
import { CONFIG } from '../config';
import type { GameEvent, GameState, Hero } from '../types';

const baseState = BOOT.game.state;
const HERO_A = baseState.heroes.ids[0]; // hero-1, operator
const HERO_B = baseState.heroes.ids[1]; // hero-2, talker

// Requirements at prop.max for each axis — ensures a loss scenario for seed=6
// regardless of hero baseProps scaling (coverage stays well below 0.526).
const MAX_REQS = Object.fromEntries(CONFIG.props.map((p) => [p.key, p.max])) as Record<string, number>;

// Slot 0 tiles: [17, 18, 33, 34].
const SLOT0_TILE = 34;

function makeEvent(overrides: Partial<GameEvent>): GameEvent {
  return {
    id: 1,
    slotId: 0,
    title: 'Test event',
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
    workTicksElapsed: 1, // already at threshold — ready to resolve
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

const WORKING_AT_SLOT0: Partial<Hero> = {
  status: 'working',
  tileId: SLOT0_TILE,
  path: [],
};

describe('lossStatusGate', () => {
  it('picks the highest matching tier by minEventsResolved', () => {
    const tiers = CONFIG.lossStatusGateTiers;
    expect(lossStatusGate(CONFIG, 0)).toBe(tiers[0].chance);
    expect(lossStatusGate(CONFIG, tiers[1].minEventsResolved - 1)).toBe(tiers[0].chance);
    expect(lossStatusGate(CONFIG, tiers[1].minEventsResolved)).toBe(tiers[1].chance);
    expect(lossStatusGate(CONFIG, tiers[2].minEventsResolved)).toBe(tiers[2].chance);
    expect(lossStatusGate(CONFIG, tiers[3].minEventsResolved)).toBe(tiers[3].chance);
    const last = tiers[tiers.length - 1];
    expect(lossStatusGate(CONFIG, last.minEventsResolved)).toBe(last.chance);
    expect(lossStatusGate(CONFIG, last.minEventsResolved + 100)).toBe(last.chance);
  });
});

describe('awardXpAndLevelUp', () => {
  it('awards xp without crossing a level', () => {
    const hero = baseState.heroes.entities[HERO_A]; // xp:0, xpToNextLevel:10, level:1
    const h = awardXpAndLevelUp(CONFIG, hero, 5, 1);
    expect(h.xp).toBe(5);
    expect(h.level).toBe(1);
    expect(h.unspentLevelPoints).toBe(0);
  });

  it('levels up once on exact threshold', () => {
    const hero = baseState.heroes.entities[HERO_A];
    const h = awardXpAndLevelUp(CONFIG, hero, CONFIG.progression.xpPerLevel, 1);
    expect(h.level).toBe(2);
    expect(h.xp).toBe(0);
    expect(h.xpToNextLevel).toBe(2 * CONFIG.progression.xpPerLevel);
    expect(h.unspentLevelPoints).toBe(CONFIG.progression.levelPointsPerLevel);
  });

  it('handles a multi-level jump from a large award', () => {
    const hero = baseState.heroes.entities[HERO_A]; // level1, xpToNextLevel = xpPerLevel
    // xpPerLevel (lvl1->2) + 2*xpPerLevel (lvl2->3) = 3*xpPerLevel consumed; +5 leftover
    const h = awardXpAndLevelUp(CONFIG, hero, 3 * CONFIG.progression.xpPerLevel + 5, 1);
    expect(h.level).toBe(3);
    expect(h.xp).toBe(5);
    expect(h.xpToNextLevel).toBe(3 * CONFIG.progression.xpPerLevel);
    expect(h.unspentLevelPoints).toBe(2 * CONFIG.progression.levelPointsPerLevel);
  });

  it('caps at maxLevel - leftover xp is not consumed further', () => {
    const hero: Hero = {
      ...baseState.heroes.entities[HERO_A],
      level: 16,
      xpToNextLevel: 160,
    };
    const h = awardXpAndLevelUp(CONFIG, hero, 1000, 1);
    expect(h.level).toBe(16);
    expect(h.xp).toBe(1000); // loop never runs (level < maxLevel is false)
  });

  it('auto-grants refill skill and sets pendingRefill on reaching refillLevel', () => {
    // Start just below refillLevel so one level-up crosses the threshold.
    const refillLevel = CONFIG.skills.refillLevel; // 5
    const hero: Hero = {
      ...baseState.heroes.entities[HERO_A],
      level: refillLevel - 1,
      xp: 0,
      xpToNextLevel: (refillLevel - 1) * CONFIG.progression.xpPerLevel,
    };
    const xpNeeded = hero.xpToNextLevel;
    const h = awardXpAndLevelUp(CONFIG, hero, xpNeeded, 42);
    expect(h.level).toBe(refillLevel);
    expect(h.skills).toHaveLength(1);
    expect(h.skills[0]).toEqual({ kind: 'refill', acquiredTick: 42 });
    expect(h.pendingRefill).toBe(true);
    expect(h.lossStatusShield).toBe(false); // cleanUp not yet reached
  });

  it('auto-grants cleanUp and arms shield when no lossStatus at acquisition', () => {
    const cleanUpLevel = CONFIG.skills.cleanUpLevel; // 10
    const hero: Hero = {
      ...baseState.heroes.entities[HERO_A],
      level: cleanUpLevel - 1,
      xp: 0,
      xpToNextLevel: (cleanUpLevel - 1) * CONFIG.progression.xpPerLevel,
      skills: [{ kind: 'refill', acquiredTick: 5 }],
      lossStatus: { key: 'none', ticksRemaining: 0 },
    };
    const h = awardXpAndLevelUp(CONFIG, hero, hero.xpToNextLevel, 99);
    expect(h.level).toBe(cleanUpLevel);
    expect(h.skills.find((s) => s.kind === 'cleanUp')).toEqual({ kind: 'cleanUp', acquiredTick: 99 });
    expect(h.lossStatusShield).toBe(true);
    expect(h.lossStatus).toEqual({ key: 'none', ticksRemaining: 0 });
  });

  it('auto-grants cleanUp and clears existing lossStatus immediately at acquisition', () => {
    const cleanUpLevel = CONFIG.skills.cleanUpLevel;
    const hero: Hero = {
      ...baseState.heroes.entities[HERO_A],
      level: cleanUpLevel - 1,
      xp: 0,
      xpToNextLevel: (cleanUpLevel - 1) * CONFIG.progression.xpPerLevel,
      skills: [{ kind: 'refill', acquiredTick: 5 }],
      lossStatus: { key: 'exposed', ticksRemaining: 2 }, // pre-existing status
    };
    const h = awardXpAndLevelUp(CONFIG, hero, hero.xpToNextLevel, 99);
    expect(h.skills.find((s) => s.kind === 'cleanUp')).toBeDefined();
    expect(h.lossStatus).toEqual({ key: 'none', ticksRemaining: 0 }); // cleared
    expect(h.lossStatusShield).toBe(false); // shield NOT armed (status was cleared, not blocked)
  });

  it('does not grant refill twice if hero already has it (guard)', () => {
    const refillLevel = CONFIG.skills.refillLevel;
    const hero: Hero = {
      ...baseState.heroes.entities[HERO_A],
      level: refillLevel,
      xp: 0,
      xpToNextLevel: refillLevel * CONFIG.progression.xpPerLevel,
      skills: [{ kind: 'refill', acquiredTick: 1 }],
    };
    const h = awardXpAndLevelUp(CONFIG, hero, hero.xpToNextLevel, 99);
    expect(h.skills.filter((s) => s.kind === 'refill')).toHaveLength(1);
  });
});

describe('resolveEvent - win path', () => {
  it('coverage=1, staminaMultiplier=1 -> guaranteed win; idle-at-slot chaining, xp+level-up', () => {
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
      assignedHeroIds: [HERO_A],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
    });

    const rng = makeRng(42);
    const next = resolveEvent(ctx, state, rng, 1, 99);
    const hero = next.heroes.entities[HERO_A];
    const ev = next.events.entities[1];

    expect(ev.status).toBe('resolved_won');
    expect(ev.result?.won).toBe(true);
    expect(ev.result?.coverage).toBe(1);
    expect(ev.result?.winProbability).toBe(1);
    expect(ev.completedTick).toBe(99);

    expect(hero.status).toBe('idle');
    expect(hero.tileId).toBe(SLOT0_TILE);
    expect(hero.path).toEqual([]);
    expect(hero.assignedEventId).toBeNull();
    expect(hero.level).toBe(2); // +10 xp crosses the level-1 threshold
    expect(hero.lossStatus).toEqual({ key: 'none', ticksRemaining: 0 });

    expect(next.totalEventsResolved).toBe(baseState.totalEventsResolved + 1);
    expect(next.totalHeroLevels).toBe(baseState.totalHeroLevels + 1);
  });
});

describe('resolveEvent - loss, no activation (totalEventsResolved=0 -> gate=0)', () => {
  it('seed=6: roll1 loses (winProb=0.3125); gate=0 -> never activates -> idle-at-slot, no lossStatus', () => {
    const event = makeEvent({
      id: 1,
      staminaCost: 4,
      rewardXp: 10,
      assignedHeroIds: [HERO_A],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
    });
    // baseState.totalEventsResolved === 0 -> gate(0) === 0

    const rng = makeRng(6); // roll1 approx 0.526 > winProb(0.3125) -> loss
    const next = resolveEvent(ctx, state, rng, 1, 5);
    const hero = next.heroes.entities[HERO_A];
    const ev = next.events.entities[1];

    expect(ev.status).toBe('resolved_lost');
    expect(ev.result?.won).toBe(false);
    expect(Object.keys(ev.result?.lossStatusApplied ?? {})).toEqual([]);

    expect(hero.status).toBe('idle'); // loss WITHOUT activation -> still idle-at-slot
    expect(hero.tileId).toBe(SLOT0_TILE);
    expect(hero.lossStatus).toEqual({ key: 'none', ticksRemaining: 0 });
    expect(hero.xp).toBe(0); // no xp on loss
  });
});

describe('resolveEvent - loss WITH activation', () => {
  it("seed=6: roll1 loses, roll2 approx 0.1125 < gate[1].chance -> activates 'exposed' (deficit-max axis, props order), forced returning", () => {
    const event = makeEvent({
      id: 1,
      staminaCost: 4,
      rewardXp: 10,
      assignedHeroIds: [HERO_A],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
    });
    // gate[3].chance === 0.55; roll2 ≈ 0.1125 < 0.55 → activates
    const gateThreshold = CONFIG.lossStatusGateTiers[3].minEventsResolved;
    state = { ...state, totalEventsResolved: gateThreshold };

    const rng = makeRng(6);
    const next = resolveEvent(ctx, state, rng, 1, 5);
    const hero = next.heroes.entities[HERO_A];
    const ev = next.events.entities[1];

    expect(ev.status).toBe('resolved_lost');
    expect(ev.result?.lossStatusApplied[HERO_A]).toBe('exposed');

    // With MAX_REQS and operator hero, influence has the max deficit tied with
    // intelligence and perception; influence wins the 3-way tie by props order → 'exposed'
    const exposedDuration = CONFIG.lossStatuses.find((s) => s.key === 'exposed')!.durationTicks!;
    expect(hero.lossStatus).toEqual({ key: 'exposed', ticksRemaining: exposedDuration });

    // Chaining: forced returning, path to base from tile 34.
    expect(hero.status).toBe('returning');
    expect(hero.path.length).toBeGreaterThan(0);
    const base = baseSlot(state.map);
    const baseTiles = state.map.tiles
      .filter((t) => t.slotId === base.id)
      .map((t) => t.id);
    expect(baseTiles).toContain(hero.path[hero.path.length - 1]);
    expect(hero.assignedEventId).toBeNull();

    expect(next.totalEventsResolved).toBe(gateThreshold + 1);
  });
});

describe('resolveEvent - 2-hero event, stamina multiplier MIN', () => {
  it('combineProps + MIN(stamina ratios); both heroes released together on win', () => {
    const event = makeEvent({
      id: 1,
      heroSlotsRequired: 2,
      requirements: {
        influence: 12,
        courage: 12,
        intelligence: 8,
        perception: 8,
      },
      staminaCost: 4,
      rewardXp: 10,
      assignedHeroIds: [HERO_A, HERO_B],
    });
    let state = withEvents(baseState, event);
    // HERO_A: ratio min(1,10/4)=1 ; HERO_B: ratio min(1,2/4)=0.5 -> MIN=0.5
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
    });
    state = withHero(state, HERO_B, {
      ...WORKING_AT_SLOT0,
      stamina: 2,
      assignedEventId: 1,
    });

    // combined props: {influence:12,courage:12,intelligence:8,perception:8}
    // vs requirements (same) -> coverage=1; winProbability = 1*0.5 = 0.5
    const rng = makeRng(14); // roll1 approx 0.448 < 0.5 -> win
    const next = resolveEvent(ctx, state, rng, 1, 5);

    const ev = next.events.entities[1];
    expect(ev.result?.coverage).toBe(1);
    expect(ev.result?.winProbability).toBe(0.5);
    expect(ev.status).toBe('resolved_won');

    for (const id of [HERO_A, HERO_B]) {
      const hero = next.heroes.entities[id];
      expect(hero.status).toBe('idle');
      expect(hero.tileId).toBe(SLOT0_TILE);
      expect(hero.assignedEventId).toBeNull();
      expect(hero.level).toBe(2); // both started level 1, xpToNextLevel 10; +10 xp → level 2 (xp resets to 0)
    }
  });
});

describe('resolveEvent - lossStatusShield blocks lossStatus', () => {
  it('shield consumed: no lossStatus applied, hero stays idle at slot (chainable)', () => {
    const event = makeEvent({
      id: 1,
      staminaCost: 4,
      rewardXp: 10,
      assignedHeroIds: [HERO_A],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
      lossStatusShield: true,
    });
    // gate[3].chance = 0.55; seed=6 roll2 ≈ 0.1125 < 0.55 → would normally activate
    const gateThreshold = CONFIG.lossStatusGateTiers[3].minEventsResolved;
    state = { ...state, totalEventsResolved: gateThreshold };

    const rng = makeRng(6);
    const next = resolveEvent(ctx, state, rng, 1, 5);
    const hero = next.heroes.entities[HERO_A];
    const ev = next.events.entities[1];

    expect(ev.status).toBe('resolved_lost');
    expect(Object.keys(ev.result?.lossStatusApplied ?? {})).toHaveLength(0); // blocked
    expect(hero.lossStatusShield).toBe(false); // consumed
    expect(hero.lossStatus).toEqual({ key: 'none', ticksRemaining: 0 }); // no penalty
    expect(hero.status).toBe('idle'); // stays at slot — chainable, not forced home
    expect(hero.tileId).toBe(SLOT0_TILE);
  });
});

describe('resolveCompletedEvents - multiple events, deterministic order', () => {
  it('resolves events in events.ids order, consuming one shared rng cursor', () => {
    const eventA = makeEvent({
      id: 1,
      requirements: {
        influence: 4,
        courage: 4,
        intelligence: 4,
        perception: 4,
      },
      staminaCost: 4,
      assignedHeroIds: [HERO_A],
    });
    const eventB = makeEvent({
      id: 2,
      slotId: 8,
      requirements: {
        influence: 4,
        courage: 4,
        intelligence: 4,
        perception: 4,
      },
      staminaCost: 4,
      assignedHeroIds: [HERO_B],
    });
    let state = withEvents(baseState, eventA, eventB);
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
    });
    state = withHero(state, HERO_B, {
      status: 'working',
      tileId: 74,
      path: [],
      stamina: 10,
      assignedEventId: 2,
    });

    const rng = makeRng(7);
    const next = resolveCompletedEvents(ctx, state, rng, 5);

    // Both have coverage=1, staminaMultiplier=1 -> winProbability=1 -> both
    // win, each consuming exactly one draw (no lossStatus roll).
    expect(next.events.entities[1].status).toBe('resolved_won');
    expect(next.events.entities[2].status).toBe('resolved_won');
    expect(next.totalEventsResolved).toBe(baseState.totalEventsResolved + 2);

    // rng advanced exactly twice from seed 7.
    const step1 = mulberry32Step(7);
    const step2 = mulberry32Step(step1.state);
    expect(rng.state).toBe(step2.state);
  });
});

// Local mulberry32 step, mirroring engine/rng.ts's nextRandom, used only to
// verify the rng cursor advanced by the expected number of draws above.
function mulberry32Step(seed: number): { value: number; state: number } {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: t | 0 };
}

describe('resolution replay - same seed/setup gives identical outcome (loss + lossStatus path)', () => {
  it('two resolveEvent calls from the same starting state are deep-equal', () => {
    const event = makeEvent({
      id: 1,
      requirements: {
        influence: 16,
        courage: 16,
        intelligence: 16,
        perception: 16,
      },
      staminaCost: 4,
      assignedHeroIds: [HERO_A],
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      ...WORKING_AT_SLOT0,
      stamina: 10,
      assignedEventId: 1,
    });
    state = { ...state, totalEventsResolved: 6 };

    const r1 = resolveEvent(ctx, state, makeRng(6), 1, 5);
    const r2 = resolveEvent(ctx, state, makeRng(6), 1, 5);
    expect(r2).toEqual(r1);
  });
});

describe('advanceLossStatusCountdown (5b)', () => {
  it('decrements for idle/resting heroes; resets to none at 0', () => {
    let state = withHero(baseState, HERO_A, {
      status: 'idle',
      lossStatus: { key: 'tired', ticksRemaining: 1 },
    });
    let next = advanceLossStatusCountdown(state);
    expect(next.heroes.entities[HERO_A].lossStatus).toEqual({
      key: 'none',
      ticksRemaining: 0,
    });

    state = withHero(baseState, HERO_A, {
      status: 'resting',
      lossStatus: { key: 'exposed', ticksRemaining: 4 },
    });
    next = advanceLossStatusCountdown(state);
    expect(next.heroes.entities[HERO_A].lossStatus).toEqual({
      key: 'exposed',
      ticksRemaining: 3,
    });
  });

  it('does NOT decrement travelling/working/returning/exhausted heroes', () => {
    for (const status of [
      'travelling',
      'working',
      'returning',
      'exhausted',
    ] as const) {
      const state = withHero(baseState, HERO_A, {
        status,
        lossStatus: { key: 'injured', ticksRemaining: 2 },
      });
      const next = advanceLossStatusCountdown(state);
      expect(next.heroes.entities[HERO_A].lossStatus).toEqual({
        key: 'injured',
        ticksRemaining: 2,
      });
    }
  });

  it('returns the same reference when nothing is counting down (all-none baseState)', () => {
    expect(advanceLossStatusCountdown(baseState)).toBe(baseState);
  });
});

describe('ordering - a lossStatus applied THIS tick is not decremented THIS tick', () => {
  it('hero arrives (tick 1), loses with activation on tick 2, lossStatus.ticksRemaining is the FULL value (not pre-decremented)', () => {
    // advanceEventWork now runs BEFORE advanceHeroes, so the arrival tick is
    // entry-only. Resolution happens on tick 2 (first full working tick).
    const event = makeEvent({
      id: 1,
      slotId: 0,
      staminaCost: 4,
      ticksRequired: 1,
      assignedHeroIds: [HERO_A],
      workTicksElapsed: 0,
    });
    let state = withEvents(baseState, event);
    state = withHero(state, HERO_A, {
      status: 'travelling',
      path: [SLOT0_TILE],
      assignedEventId: 1,
      stamina: 14, // 14-1(travel)-4(entry)=9 -> multiplier min(1,9/4)=1
      speed: 4,
    });
    const gateThreshold = CONFIG.lossStatusGateTiers[3].minEventsResolved;
    state = { ...state, totalEventsResolved: gateThreshold, rngState: 6 }; // gate[3].chance=0.55, seed=6

    // Tick 1: hero arrives; no resolution yet (4b ran before 4a).
    const { state: s1 } = applyAction(ctx, state, { type: 'ADVANCE_TICK' });
    expect(s1.events.entities[1].status).toBe('in_progress');

    // Tick 2: first work tick → resolves. rngState unchanged (no draws on tick
    // 1), so rolls are identical to the pre-fix single-tick scenario.
    // coverage=0.3125, staminaMultiplier=1 -> winProbability=0.3125; seed 6's
    // roll1 approx 0.526 -> loss; roll2 approx 0.1125 < gate[3].chance (0.55)
    // -> activates 'exposed'.
    const { state: s2 } = applyAction(ctx, s1, { type: 'ADVANCE_TICK' });
    const hero = s2.heroes.entities[HERO_A];
    const exposedDuration = CONFIG.lossStatuses.find((s) => s.key === 'exposed')!.durationTicks!;
    expect(s2.events.entities[1].status).toBe('resolved_lost');
    expect(hero.lossStatus).toEqual({ key: 'exposed', ticksRemaining: exposedDuration }); // FULL value — not pre-decremented
    expect(hero.status).toBe('returning');
  });
});
