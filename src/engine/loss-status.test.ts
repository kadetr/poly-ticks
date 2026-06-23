// =============================================================================
// engine/loss-status.test.ts
// =============================================================================

import { describe, it, expect } from 'vitest';
import { deficitLossStatus, restTurns } from './loss-status';
import { CONFIG } from '../config';
import type { GameConfig, Hero, PropDefinition } from '../types';

const dummyHero = { skills: [] } as unknown as Hero; // restTurns ignores it (heal deferred)

describe('deficitLossStatus (4-prop default)', () => {
  it('maps the most-deficient axis to its configured status', () => {
    // courage deficit largest → operator's deficitLossStatus 'injured'
    const eff = { influence: 9, courage: 1, intelligence: 9, perception: 9 };
    const reqs = { influence: 9, courage: 9, intelligence: 9, perception: 9 };
    expect(deficitLossStatus(CONFIG, eff, reqs)).toBe('injured');
  });

  it('no deficit → tiedDeficitFallback', () => {
    const eff = { influence: 9, courage: 9, intelligence: 9, perception: 9 };
    const reqs = { influence: 5, courage: 5, intelligence: 5, perception: 5 };
    expect(deficitLossStatus(CONFIG, eff, reqs)).toBe(
      CONFIG.tiedDeficitFallback,
    );
  });

  it('breaks ties by config.props order (first axis wins)', () => {
    // influence and courage tie on deficit; influence is earlier in props
    const eff = { influence: 0, courage: 0, intelligence: 9, perception: 9 };
    const reqs = { influence: 5, courage: 5, intelligence: 9, perception: 9 };
    // influence → 'exposed' (its deficitLossStatus), not courage → 'injured'
    expect(deficitLossStatus(CONFIG, eff, reqs)).toBe('exposed');
  });
});

describe('restTurns', () => {
  it('base + lossStatus bonus, floored at minTurns', () => {
    const base = CONFIG.rest.baseTurns;
    const bonus = (key: string) =>
      CONFIG.lossStatuses.find((s) => s.key === key)!.restBonusTurns;
    expect(restTurns(CONFIG, 'none', dummyHero)).toBe(base + bonus('none'));
    expect(restTurns(CONFIG, 'depressed', dummyHero)).toBe(base + bonus('depressed'));
    expect(restTurns(CONFIG, 'injured', dummyHero)).toBe(
      base + bonus('injured'),
    );
  });

  it('never below rest.minTurns', () => {
    const cfg: GameConfig = { ...CONFIG, rest: { baseTurns: 0, minTurns: 1 } };
    expect(restTurns(cfg, 'none', dummyHero)).toBe(1);
  });
});

describe('variable prop count — deficit mapping is config-driven', () => {
  it('uses each prop deficitLossStatus key for arbitrary axes', () => {
    const props: PropDefinition[] = [
      { key: 'power', label: 'Power', max: 20, color: '#fff', deficitLossStatus: 'injured' },
      { key: 'health', label: 'Health', max: 20, color: '#fff', deficitLossStatus: 'depressed' },
      { key: 'agility', label: 'Agility', max: 20, color: '#fff', deficitLossStatus: 'tired' },
    ];
    const cfg: GameConfig = { ...CONFIG, props };
    const eff = { power: 20, health: 2, agility: 20 };
    const reqs = { power: 20, health: 20, agility: 20 };
    expect(deficitLossStatus(cfg, eff, reqs)).toBe('depressed'); // health axis
  });
});
