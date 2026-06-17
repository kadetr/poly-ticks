// =============================================================================
// engine/progression.test.ts — SPEND_LEVEL_POINT
// =============================================================================

import { describe, it, expect } from 'vitest';
import { spendLevelPoint, applyAction } from './index';
import { ctx, BOOT } from '../store/bootstrap';
import { CONFIG } from '../config';
import type { GameState, Hero } from '../types';

const baseState = BOOT.game.state;
const HERO_A = baseState.heroes.ids[0]; // operator — baseProps from CONFIG.roles[0].baseProps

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

describe('spendLevelPoint', () => {
  it('increments the chosen prop by 1 and decrements unspentLevelPoints', () => {
    const state = withHero(baseState, HERO_A, { unspentLevelPoints: 1 });
    const next = spendLevelPoint(CONFIG, state, HERO_A, 'influence');
    const hero = next.heroes.entities[HERO_A];
    const baseInfluence = baseState.heroes.entities[HERO_A].props.influence;
    expect(hero.props.influence).toBe(baseInfluence + 1);
    expect(hero.unspentLevelPoints).toBe(0);
  });

  it('is a no-op when unspentLevelPoints is 0', () => {
    const next = spendLevelPoint(CONFIG, baseState, HERO_A, 'influence'); // baseState: 0 points
    expect(next).toEqual(baseState);
  });

  it('is a no-op (point kept) when the prop is already at max', () => {
    const influenceMax = CONFIG.props.find((p) => p.key === 'influence')!.max;
    const baseHero = baseState.heroes.entities[HERO_A];
    const state = withHero(baseState, HERO_A, {
      unspentLevelPoints: 1,
      props: { ...baseHero.props, influence: influenceMax },
    });
    const next = spendLevelPoint(CONFIG, state, HERO_A, 'influence');
    expect(next).toEqual(state); // unchanged — point not consumed
  });

  it('via applyAction(SPEND_LEVEL_POINT)', () => {
    const state = withHero(baseState, HERO_A, { unspentLevelPoints: 2 });
    const { state: next } = applyAction(ctx, state, {
      type: 'SPEND_LEVEL_POINT',
      heroId: HERO_A,
      propKey: 'courage',
    });
    const hero = next.heroes.entities[HERO_A];
    const baseCourage = baseState.heroes.entities[HERO_A].props.courage;
    expect(hero.props.courage).toBe(baseCourage + 1);
    expect(hero.unspentLevelPoints).toBe(1);
  });
});
