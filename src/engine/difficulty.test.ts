// =============================================================================
// engine/difficulty.test.ts
// =============================================================================

import { describe, it, expect } from 'vitest';
import { difficultyFromCoverage } from './difficulty';
import { CONFIG } from '../config';
import type { GameConfig } from '../types';

describe('difficultyFromCoverage (bands: hard 0, medium 0.7, easy 0.9)', () => {
  it('maps coverage into the right band', () => {
    expect(difficultyFromCoverage(CONFIG, 0.95)).toBe('easy');
    expect(difficultyFromCoverage(CONFIG, 0.9)).toBe('easy'); // inclusive lower bound
    expect(difficultyFromCoverage(CONFIG, 0.8)).toBe('medium');
    expect(difficultyFromCoverage(CONFIG, 0.7)).toBe('medium');
    expect(difficultyFromCoverage(CONFIG, 0.5)).toBe('hard');
    expect(difficultyFromCoverage(CONFIG, 0)).toBe('hard');
  });

  it('respects custom bands from config', () => {
    const cfg: GameConfig = {
      ...CONFIG,
      difficulties: [
        { key: 'trivial', label: 'Trivial', minCoverage: 0 },
        { key: 'tough', label: 'Tough', minCoverage: 0.5 },
      ],
    };
    expect(difficultyFromCoverage(cfg, 0.6)).toBe('tough');
    expect(difficultyFromCoverage(cfg, 0.4)).toBe('trivial');
  });
});
