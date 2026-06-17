// =============================================================================
// engine/movement.test.ts — tickHero state-machine branches.
// =============================================================================

import { describe, it, expect } from 'vitest';
import { tickHero } from './index';
import { CONFIG } from '../config';
import type { Hero, HeroStatus, TileId } from '../types';

function hero(overrides: Partial<Hero>): Hero {
  return {
    id: 'h',
    name: 'H',
    role: 'operator',
    props: { influence: 4, courage: 8, intelligence: 4, perception: 4 },
    level: 1,
    xp: 0,
    xpToNextLevel: 10,
    unspentLevelPoints: 0,
    speed: 4,
    stamina: 12,
    maxStamina: 12,
    status: 'idle',
    lossStatus: { key: 'none', ticksRemaining: 0 },
    tileId: 0,
    path: [],
    assignedEventId: null,
    restTicksRemaining: 0,
    exhaustedTicksRemaining: 0,
    skills: [],
    ...overrides,
  };
}
const path = (n: number): TileId[] =>
  Array.from({ length: n }, (_, i) => i + 1);

describe('tickHero — travel', () => {
  it('advances min(speed, stamina) tiles, spending one stamina per tile', () => {
    const h = tickHero(
      CONFIG,
      hero({ status: 'travelling', speed: 4, stamina: 12, path: path(10) }),
    );
    expect(h.tileId).toBe(4); // path[3]
    expect(h.path).toEqual([5, 6, 7, 8, 9, 10]);
    expect(h.stamina).toBe(8);
    expect(h.status).toBe('travelling');
  });

  it('is limited by stamina when stamina < speed', () => {
    const h = tickHero(
      CONFIG,
      hero({ status: 'travelling', speed: 6, stamina: 2, path: path(10) }),
    );
    expect(h.tileId).toBe(2);
    expect(h.stamina).toBe(0);
    expect(h.status).toBe('exhausted'); // hit zero with road left
    expect(h.exhaustedTicksRemaining).toBe(CONFIG.movement.exhaustedTurns);
  });
});

describe('tickHero — arrival', () => {
  it('travelling → working when the path empties', () => {
    const h = tickHero(
      CONFIG,
      hero({ status: 'travelling', speed: 4, stamina: 12, path: path(2) }),
    );
    expect(h.path).toEqual([]);
    expect(h.tileId).toBe(2);
    expect(h.stamina).toBe(10);
    expect(h.status).toBe('working');
  });

  it('returning → resting with restTicksRemaining from config', () => {
    const h = tickHero(
      CONFIG,
      hero({ status: 'returning', speed: 4, stamina: 12, path: path(1) }),
    );
    expect(h.status).toBe('resting');
    expect(h.restTicksRemaining).toBe(CONFIG.rest.baseTurns); // 2 + 0 bonus
  });
});

describe('tickHero — exhaustion & recovery', () => {
  it('exhausted tick refills staminaRefillPercent×max, counts down, then resumes', () => {
    const ex = hero({
      status: 'exhausted',
      stamina: 0,
      maxStamina: 12,
      exhaustedTicksRemaining: 1,
      assignedEventId: 1, // → resume travelling
      path: path(5),
    });
    const h = tickHero(CONFIG, ex);
    expect(h.stamina).toBe(6); // 0.5 * 12
    expect(h.exhaustedTicksRemaining).toBe(0);
    expect(h.status).toBe('travelling');
    expect(h.path).toEqual(path(5)); // path preserved
  });

  it('resumes returning when no event is assigned', () => {
    const h = tickHero(
      CONFIG,
      hero({
        status: 'exhausted',
        stamina: 0,
        maxStamina: 12,
        exhaustedTicksRemaining: 1,
        assignedEventId: null,
        path: path(3),
      }),
    );
    expect(h.status).toBe('returning');
  });
});

describe('tickHero — rest', () => {
  it('counts down while resting', () => {
    const h = tickHero(
      CONFIG,
      hero({ status: 'resting', restTicksRemaining: 2, stamina: 5 }),
    );
    expect(h.status).toBe('resting');
    expect(h.restTicksRemaining).toBe(1);
    expect(h.stamina).toBe(5); // no refill until rest completes
  });

  it('→ idle with full stamina when rest completes', () => {
    const h = tickHero(
      CONFIG,
      hero({
        status: 'resting',
        restTicksRemaining: 1,
        stamina: 5,
        maxStamina: 12,
      }),
    );
    expect(h.status).toBe('idle');
    expect(h.restTicksRemaining).toBe(0);
    expect(h.stamina).toBe(12);
  });
});

describe('tickHero — passthrough (no auto-return)', () => {
  it.each<HeroStatus>(['idle', 'working'])('leaves %s unchanged', (status) => {
    const h = hero({ status, tileId: 42, stamina: 7 });
    expect(tickHero(CONFIG, h)).toEqual(h);
  });
});
