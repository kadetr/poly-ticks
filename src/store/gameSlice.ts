// =============================================================================
// store/gameSlice.ts — holds the engine's GameState VERBATIM.
//
// The slice does no game logic. The engine produces the next state (in the
// thunk); this slice just swaps it in atomically when a shared action fires.
// Keeping it logic-free is what preserves engine purity and testability.
// =============================================================================

import { createSlice } from '@reduxjs/toolkit';
import type { GameState } from '../types';
import { BOOT } from './bootstrap';
import { gameActionApplied, gameInitialized } from './actions';

const initialState: GameState = BOOT.game.state;

const gameSlice = createSlice({
  name: 'game',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(gameInitialized, (_state, action) => action.payload.state)
      .addCase(gameActionApplied, (_state, action) => action.payload.state);
  },
});

export default gameSlice.reducer;
