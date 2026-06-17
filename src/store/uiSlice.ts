// =============================================================================
// store/uiSlice.ts — ephemeral UI state. Never enters the engine or any save.
// =============================================================================

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { EventId, HeroId, SlotId, TileId, UiState } from '../types';

const initialState: UiState = {
  selectedSlotId: null,
  selectedHeroId: null,
  hoveredTileId: null,
  modal: null,
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    selectSlot: (state, action: PayloadAction<SlotId | null>) => {
      state.selectedSlotId = action.payload;
    },
    selectHero: (state, action: PayloadAction<HeroId | null>) => {
      state.selectedHeroId = action.payload;
    },
    hoverTile: (state, action: PayloadAction<TileId | null>) => {
      state.hoveredTileId = action.payload;
    },
    openResultModal: (state, action: PayloadAction<EventId>) => {
      state.modal = { kind: 'event_result', eventId: action.payload };
    },
    openGameOverModal: (state) => {
      state.modal = { kind: 'game_over' };
    },
    closeModal: (state) => {
      state.modal = null;
    },
  },
});

export const {
  selectSlot,
  selectHero,
  hoverTile,
  openResultModal,
  openGameOverModal,
  closeModal,
} = uiSlice.actions;
export default uiSlice.reducer;
