// =============================================================================
// engine/props.test.ts — config-driven property math, incl. the headline
// variable-prop-count invariant (3-prop and 7-prop configs work unchanged).
// =============================================================================

import { describe, it, expect } from 'vitest';
import { getEffectiveProperties, combineProps, averageCoverage } from './props';
import { CONFIG } from '../config';
import type {
  GameConfig,
  Hero,
  HeroLossStatus,
  HeroProps,
  PropDefinition,
} from '../types';

function makeHero(props: HeroProps, lossStatus?: HeroLossStatus): Hero {
  return {
    id: 'h',
    name: 'H',
    role: 'operator',
    props,
    level: 1,
    xp: 0,
    xpToNextLevel: 10,
    unspentLevelPoints: 0,
    speed: 4,
    stamina: 10,
    maxStamina: 10,
    status: 'idle',
    lossStatus: lossStatus ?? { key: 'none', ticksRemaining: 0 },
    tileId: 0,
    path: [],
    assignedEventId: null,
    returningHome: false,
    restTicksRemaining: 0,
    exhaustedTicksRemaining: 0,
    skills: [],
    pendingRefill: false,
    lossStatusShield: false,
    winnerMode: null,
    cloneActive: false,
  };
}

// Build a config with arbitrary prop axes for the invariant tests.
function withProps(props: PropDefinition[]): GameConfig {
  return { ...CONFIG, props };
}

describe('getEffectiveProperties (4-prop default)', () => {
  it('returns base props when healthy', () => {
    const hero = makeHero({
      influence: 5,
      courage: 8,
      intelligence: 3,
      perception: 6,
    });
    expect(getEffectiveProperties(CONFIG, hero)).toEqual({
      influence: 5,
      courage: 8,
      intelligence: 3,
      perception: 6,
    });
  });

  it('applies an active lossStatus penalty, then clamps at 0', () => {
    const hero = makeHero(
      { influence: 0, courage: 8, intelligence: 3, perception: 6 },
      { key: 'exposed', ticksRemaining: 2 }, // −1 influence
    );
    const eff = getEffectiveProperties(CONFIG, hero);
    expect(eff.influence).toBe(0); // 0 − 1 → clamped to 0
    expect(eff.courage).toBe(8); // untouched
  });

  it('ignores a penalty whose timer has run out', () => {
    const hero = makeHero(
      { influence: 5, courage: 8, intelligence: 3, perception: 6 },
      { key: 'exposed', ticksRemaining: 0 },
    );
    expect(getEffectiveProperties(CONFIG, hero).influence).toBe(5);
  });
});

describe('combineProps', () => {
  it('caps the per-axis sum at prop.max', () => {
    const influenceMax = CONFIG.props.find((p) => p.key === 'influence')!.max;
    const courageMax = CONFIG.props.find((p) => p.key === 'courage')!.max;
    const a = { influence: influenceMax, courage: courageMax / 2, intelligence: 4, perception: 4 };
    const b = { influence: influenceMax, courage: 2, intelligence: 4, perception: 4 };
    expect(combineProps(CONFIG, a, b)).toEqual({
      influence: influenceMax,       // max+max capped at max
      courage: courageMax / 2 + 2,   // below max — not capped
      intelligence: 8,
      perception: 8,
    });
  });
});

describe('averageCoverage', () => {
  it('three axes full, one at half → 0.875', () => {
    const props = {
      influence: 10,
      courage: 10,
      intelligence: 10,
      perception: 5,
    };
    const reqs = {
      influence: 10,
      courage: 10,
      intelligence: 10,
      perception: 10,
    };
    expect(averageCoverage(CONFIG, props, reqs)).toBeCloseTo(0.875, 6);
  });

  it('treats a zero requirement as fully covered', () => {
    const props = { influence: 0, courage: 0, intelligence: 0, perception: 0 };
    const reqs = { influence: 0, courage: 0, intelligence: 0, perception: 0 };
    expect(averageCoverage(CONFIG, props, reqs)).toBe(1);
  });

  it('caps over-coverage at 1 per axis', () => {
    const props = {
      influence: 16,
      courage: 16,
      intelligence: 16,
      perception: 16,
    };
    const reqs = { influence: 4, courage: 4, intelligence: 4, perception: 4 };
    expect(averageCoverage(CONFIG, props, reqs)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// THE INVARIANT: arbitrary prop axes, any count, zero code change.
// ---------------------------------------------------------------------------
describe('variable prop count — config-driven, no hardcoded keys', () => {
  const threeProps: PropDefinition[] = [
    { key: 'power', label: 'Power', max: 20, color: '#fff' },
    { key: 'health', label: 'Health', max: 20, color: '#fff' },
    { key: 'agility', label: 'Agility', max: 20, color: '#fff' },
  ];
  const sevenProps: PropDefinition[] = [
    { key: 'apple', label: 'Apple', max: 10, color: '#fff' },
    { key: 'banana', label: 'Banana', max: 10, color: '#fff' },
    { key: 'kiwi', label: 'Kiwi', max: 10, color: '#fff' },
    { key: 'orange', label: 'Orange', max: 10, color: '#fff' },
    { key: 'grape', label: 'Grape', max: 10, color: '#fff' },
    { key: 'mango', label: 'Mango', max: 10, color: '#fff' },
    { key: 'pear', label: 'Pear', max: 10, color: '#fff' },
  ];

  it('averageCoverage works over 3 axes', () => {
    const cfg = withProps(threeProps);
    const props = { power: 20, health: 10, agility: 20 };
    const reqs = { power: 20, health: 20, agility: 20 };
    // (1 + 0.5 + 1) / 3
    expect(averageCoverage(cfg, props, reqs)).toBeCloseTo(0.8333, 3);
  });

  it('averageCoverage works over 7 axes', () => {
    const cfg = withProps(sevenProps);
    const full: HeroProps = {};
    for (const p of sevenProps) full[p.key] = 10;
    const reqs = { ...full };
    expect(averageCoverage(cfg, full, reqs)).toBe(1);
    // drop one axis to half
    expect(averageCoverage(cfg, { ...full, mango: 5 }, reqs)).toBeCloseTo(
      (6 + 0.5) / 7,
      6,
    );
  });

  it('combineProps clamps to each axis own max (20 here)', () => {
    const cfg = withProps(threeProps);
    const a = { power: 15, health: 15, agility: 15 };
    const b = { power: 15, health: 2, agility: 1 };
    expect(combineProps(cfg, a, b)).toEqual({
      power: 20,
      health: 17,
      agility: 16,
    });
  });

  it('getEffectiveProperties clamps to the axis max, not a literal 16', () => {
    const cfg = withProps(threeProps);
    const hero = makeHero({ power: 20, health: 20, agility: 20 });
    expect(getEffectiveProperties(cfg, hero)).toEqual({
      power: 20,
      health: 20,
      agility: 20,
    });
  });
});
