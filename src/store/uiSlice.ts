// =============================================================================
// store/uiSlice.ts — ephemeral UI state. Never enters the engine or any save.
// =============================================================================

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AcquiredSkill, EventId, HeroId, SlotId, TileId, UiState } from '../types';

const initialState: UiState = {
  selectedSlotId: null,
  selectedHeroId: null,
  hoveredTileId: null,
  modal: null,
  pendingSkillNotifications: [],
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
    pushSkillNotification: (
      state,
      action: PayloadAction<{ heroId: HeroId; skill: AcquiredSkill }>,
    ) => {
      state.pendingSkillNotifications.push(action.payload);
    },
    dismissSkillNotification: (state) => {
      state.pendingSkillNotifications.shift();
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
  pushSkillNotification,
  dismissSkillNotification,
} = uiSlice.actions;
export default uiSlice.reducer;
