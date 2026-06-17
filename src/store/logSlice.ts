// =============================================================================
// store/logSlice.ts — the DomainEvent feed.
//
// Appends events emitted by the engine (via the shared actions). This is the
// turn feed the UI renders AND the replay trace. Each entry gets a monotonic
// id for stable React keys.
// =============================================================================

import { createSlice } from '@reduxjs/toolkit';
import type { DomainEvent, LogState } from '../types';
import { gameActionApplied, gameInitialized } from './actions';

const initialState: LogState = { entries: [], nextId: 0 };

const appendAll = (state: LogState, events: DomainEvent[]) => {
  for (const ev of events) {
    state.entries.push({ ...ev, id: state.nextId++ });
  }
};

const logSlice = createSlice({
  name: 'log',
  initialState,
  reducers: {
    clear: () => ({ entries: [], nextId: 0 }),
  },
  extraReducers: (builder) => {
    builder
      .addCase(gameInitialized, (state, action) => appendAll(state, action.payload.events))
      .addCase(gameActionApplied, (state, action) => appendAll(state, action.payload.events));
  },
});

export const { clear: clearLog } = logSlice.actions;
export default logSlice.reducer;
