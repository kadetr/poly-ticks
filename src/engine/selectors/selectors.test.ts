// =============================================================================
// engine/selectors/selectors.test.ts - step 4.
// =============================================================================

import { describe, it, expect } from 'vitest';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import type { GameEvent, GameState } from '../../types';
import {
  getAssignableHeroes,
  isHeroAtBase,
  getEventAtSlot,
  getEventOccupancy,
  getEventDifficulty,
  difficultyLabel,
  lossStatusLabel,
  phaseLabel,
} from './index';

function freshState(): GameState {
  return structuredClone(BOOT.game.state);
}

// Derive from BOOT so it stays correct regardless of base placement seed.
const SPAWNED_SLOT_ID = BOOT.game.state.events.entities[1].slotId;

describe('getAssignableHeroes', () => {
  it('all heroes idle at boot', () => {
    const s = freshState();
    expect(getAssignableHeroes(s)).toHaveLength(s.heroes.ids.length);
  });

  it('excludes non-idle heroes', () => {
    const s = freshState();
    s.heroes.entities['hero-1'].status = 'working';
    const ids = getAssignableHeroes(s).map((h) => h.id);
    expect(ids).not.toContain('hero-1');
    expect(ids).toHaveLength(s.heroes.ids.length - 1);
  });
});

describe('isHeroAtBase', () => {
  it('true at boot (all heroes placed at base)', () => {
    const s = freshState();
    expect(isHeroAtBase(CONFIG, s, 'hero-1')).toBe(true);
  });

  it('false once a hero is standing on an event slot tile', () => {
    const s = freshState();
    const slot = s.map.slots.find((sl) => sl.id === SPAWNED_SLOT_ID)!;
    const slotTile = s.map.tiles.find((t) => t.slotId === slot.id)!;
    s.heroes.entities['hero-1'].tileId = slotTile.id;
    expect(isHeroAtBase(CONFIG, s, 'hero-1')).toBe(false);
  });
});

describe('getEventAtSlot / getEventOccupancy', () => {
  it('empty slot -> event null, no countdown', () => {
    const s = freshState();
    const emptySlotId = s.map.slots.find((sl) => sl.kind === 'event' && sl.id !== SPAWNED_SLOT_ID)!.id;
    const occ = getEventOccupancy(CONFIG, s, emptySlotId, 0);
    expect(occ.event).toBeNull();
    expect(occ.countdownKind).toBeNull();
    expect(occ.countdownTicks).toBeNull();
  });

  it('active event -> deadline countdown', () => {
    const s = freshState();
    const event = s.events.entities[1];
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 0);
    expect(occ.event?.id).toBe(1);
    expect(occ.countdownKind).toBe('deadline');
    expect(occ.countdownTicks).toBe(event.deadlineTick - 0);
  });

  it('in_progress, slots not full -> no countdown ("waiting")', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'in_progress';
    event.heroSlotsRequired = 2;
    event.assignedHeroIds = ['hero-1'];
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 0);
    expect(occ.countdownKind).toBeNull();
    expect(occ.countdownTicks).toBeNull();
  });

  it('in_progress, slots full but hero still travelling -> no countdown', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'in_progress';
    event.heroSlotsRequired = 1;
    event.assignedHeroIds = ['hero-1'];
    s.heroes.entities['hero-1'].status = 'travelling'; // hero en route, not yet at event
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 0);
    expect(occ.countdownKind).toBeNull();
    expect(occ.countdownTicks).toBeNull();
  });

  it('in_progress, all assigned heroes working -> work countdown', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'in_progress';
    event.heroSlotsRequired = 1;
    event.assignedHeroIds = ['hero-1'];
    event.workTicksElapsed = 0;
    s.heroes.entities['hero-1'].status = 'working'; // hero is at the event
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 0);
    expect(occ.countdownKind).toBe('work');
    expect(occ.countdownTicks).toBe(event.ticksRequired);
  });

  it('resolved_won on the resolution tick (elapsed=0) -> dismiss countdown shown', () => {
    // autoDismissTurns=1: the window is elapsed < 1, so only elapsed=0 qualifies.
    // completedTick is always set to state.tick after resolution, so the UI
    // reads elapsed=0 on the turn the event resolves.
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'resolved_won';
    event.completedTick = 5;
    event.result = { won: true, winProbability: 0.9, coverage: 0.9, xpAwarded: 14, lossStatusApplied: {} };
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 5); // elapsed = 5-5 = 0 < 1 -> shown
    expect(occ.event?.status).toBe('resolved_won');
    expect(occ.countdownKind).toBe('dismiss');
    expect(occ.countdownTicks).toBe(1); // autoDismissTurns(1) - elapsed(0)
  });

  it('resolved_won the turn after resolution (elapsed=1) -> slot already empty', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'resolved_won';
    event.completedTick = 5;
    event.result = { won: true, winProbability: 0.9, coverage: 0.9, xpAwarded: 14, lossStatusApplied: {} };
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 6); // elapsed = 6-5 = 1, not < 1 -> gone
    expect(occ.event).toBeNull();
    expect(occ.countdownKind).toBeNull();
  });

  it('resolved_lost shows dismiss countdown for autoDismissLostTurns (2) ticks', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'resolved_lost';
    event.completedTick = 5;
    event.result = { won: false, winProbability: 0.1, coverage: 0.1, xpAwarded: 0, lossStatusApplied: {} };
    // elapsed=0: 2 ticks remain
    const occ0 = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 5);
    expect(occ0.event?.status).toBe('resolved_lost');
    expect(occ0.countdownKind).toBe('dismiss');
    expect(occ0.countdownTicks).toBe(CONFIG.events.autoDismissLostTurns);
    // elapsed=1: 1 tick remains
    const occ1 = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 6);
    expect(occ1.event?.status).toBe('resolved_lost');
    expect(occ1.countdownKind).toBe('dismiss');
    expect(occ1.countdownTicks).toBe(CONFIG.events.autoDismissLostTurns - 1);
    // elapsed=2: gone
    const occ2 = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 7);
    expect(occ2.event).toBeNull();
    expect(occ2.countdownKind).toBeNull();
  });

  it('expired event is not shown (slot reads empty immediately)', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'expired';
    const occ = getEventOccupancy(CONFIG, s, SPAWNED_SLOT_ID, 100);
    expect(occ.event).toBeNull();
  });

  it('getEventAtSlot prefers active/in_progress over a still-dismissing resolved event at the same slot', () => {
    const s = freshState();
    const old = s.events.entities[1];
    old.status = 'resolved_won';
    old.completedTick = 0;
    old.result = { won: true, winProbability: 1, coverage: 1, xpAwarded: 1, lossStatusApplied: {} };

    const fresh: GameEvent = {
      ...structuredClone(old),
      id: 2,
      status: 'active',
      completedTick: null,
      result: null,
    };
    s.events.ids.push(2);
    s.events.entities[2] = fresh;

    const found = getEventAtSlot(CONFIG, s, SPAWNED_SLOT_ID, 1);
    expect(found?.id).toBe(2);
  });
});

describe('getEventDifficulty', () => {
  it('null for active (unassigned) events', () => {
    const s = freshState();
    const event = s.events.entities[1];
    expect(getEventDifficulty(CONFIG, event, [])).toBeNull();
  });

  it('null for in_progress with no assigned heroes (defensive)', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'in_progress';
    expect(getEventDifficulty(CONFIG, event, [])).toBeNull();
  });

  it('returns a configured difficulty key for in_progress with 1 hero', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'in_progress';
    const hero = s.heroes.entities['hero-1'];
    const diff = getEventDifficulty(CONFIG, event, [hero]);
    expect(CONFIG.difficulties.map((d) => d.key)).toContain(diff);
  });

  it('returns a configured difficulty key for in_progress with 2 heroes (combineProps path)', () => {
    const s = freshState();
    const event = s.events.entities[1];
    event.status = 'in_progress';
    const heroes = [s.heroes.entities['hero-1'], s.heroes.entities['hero-2']];
    const diff = getEventDifficulty(CONFIG, event, heroes);
    expect(CONFIG.difficulties.map((d) => d.key)).toContain(diff);
  });
});

describe('label resolution - graceful fallback to raw key', () => {
  it('difficultyLabel', () => {
    expect(difficultyLabel(CONFIG, 'easy')).toBe('Easy');
    expect(difficultyLabel(CONFIG, 'totally-unknown')).toBe('totally-unknown');
  });

  it('lossStatusLabel - null for none, label for known, raw key for unknown', () => {
    expect(lossStatusLabel(CONFIG, 'none')).toBeNull();
    expect(lossStatusLabel(CONFIG, 'depressed')).toBe('Depressed');
    expect(lossStatusLabel(CONFIG, 'totally-unknown')).toBe('totally-unknown');
  });

  it('phaseLabel', () => {
    expect(phaseLabel(CONFIG, 'playing')).toBe('Playing');
    expect(phaseLabel(CONFIG, 'totally-unknown')).toBe('totally-unknown');
  });
});
