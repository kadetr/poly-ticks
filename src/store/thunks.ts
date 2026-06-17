// =============================================================================
// store/thunks.ts — the ONLY bridge from UI intent to the engine.
//
// applyGameAction(playerAction):
//   1. reads current GameState
//   2. calls the pure engine (engine.applyAction) → { state, events }
//   3. dispatches ONE shared action carrying the whole result
//
// gameSlice + logSlice + listeners all react to that one action, so a turn is
// a single atomic, observable transaction. No game logic lives here — this is
// pure delegation.
// =============================================================================

import { applyAction as engineApplyAction } from '../engine';
import type { PlayerAction } from '../types';
import { ctx } from './bootstrap';
import { gameActionApplied } from './actions';
import type { AppThunk } from './index';

export const applyGameAction =
  (playerAction: PlayerAction): AppThunk =>
  (dispatch, getState) => {
    const current = getState().game;
    const { state, events } = engineApplyAction(ctx, current, playerAction);
    dispatch(gameActionApplied({ playerAction, state, events }));
  };

// Convenience for the End Turn button (build step 3).
export const endTurn = (): AppThunk => applyGameAction({ type: 'ADVANCE_TICK' });
