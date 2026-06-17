// =============================================================================
// engine/progression.ts — SPEND_LEVEL_POINT.
//
// Completes step 5's progression story: awardXpAndLevelUp (resolution.ts)
// GRANTS unspentLevelPoints; spendLevelPoint SPENDS one, permanently raising a
// hero's BASE value for one prop by +1 (clamped at prop.max). Without this,
// leveling up changed only the displayed level/points — never a hero's actual
// capability.
// =============================================================================

import type { GameConfig, GameState, HeroId, PropKey } from '../types';

/**
 * Spend one unspent level point on `propKey`, +1 to its base value (clamped
 * at config.props[propKey].max). Silent no-op (state unchanged) if:
 *  - hero/propKey not found
 *  - hero.unspentLevelPoints <= 0
 *  - the prop is already at its max (point NOT consumed — avoids silently
 *    wasting a point on a maxed stat)
 */
export function spendLevelPoint(
  config: GameConfig,
  state: GameState,
  heroId: HeroId,
  propKey: PropKey,
): GameState {
  const hero = state.heroes.entities[heroId];
  if (!hero) return state;
  if (hero.unspentLevelPoints <= 0) return state;

  const prop = config.props.find((p) => p.key === propKey);
  if (!prop) return state;

  const current = hero.props[propKey] ?? 0;
  if (current >= prop.max) return state; // already capped — no-op, point kept

  return {
    ...state,
    heroes: {
      ...state.heroes,
      entities: {
        ...state.heroes.entities,
        [heroId]: {
          ...hero,
          props: { ...hero.props, [propKey]: current + 1 },
          unspentLevelPoints: hero.unspentLevelPoints - 1,
        },
      },
    },
  };
}
