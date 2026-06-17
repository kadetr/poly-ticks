// =============================================================================
// engine/difficulty.ts — relative difficulty label from coverage.
//
// difficultyFromCoverage maps an average-coverage number (0–1) to a band label.
// The coverage SOURCE — which hero/pair the requirements are measured against
// (decision 4's "best achievable assignment") — is a later selector; this is
// only the band mapping. Difficulty is derived live, never stored (so a 'hard'
// event can decay to 'medium' as heroes level).
// =============================================================================

import type { EventDifficulty, GameConfig } from '../types';

/**
 * Pick the highest-minCoverage band the coverage clears.
 * config.difficulties is ascending by minCoverage (e.g. hard 0, medium 0.7,
 * easy 0.9). coverage 0.95 → easy, 0.8 → medium, 0.5 → hard.
 */
export function difficultyFromCoverage(
  config: GameConfig,
  coverage: number,
): EventDifficulty {
  let result: EventDifficulty = config.difficulties[0]?.key ?? 'hard';
  for (const band of config.difficulties) {
    if (coverage >= band.minCoverage) result = band.key;
  }
  return result;
}
