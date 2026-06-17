// =============================================================================
// store/settingsSlice.ts — STUB.
//
// Settings (sound, animations, language/i18n) are NEXT-PHASE. This slice exists
// only to keep RootState's shape stable so the rest of the store and the typed
// hooks don't have to change when settings land. The SettingsState fields in
// types.ts are aspirational until then.
// =============================================================================

import { createSlice } from '@reduxjs/toolkit';
import type { SettingsState } from '../types';

// PoC defaults; not wired to anything yet.
const initialState: SettingsState = {
  soundEnabled: false,
  animationsEnabled: true,
  language: 'en',
};

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {}, // intentionally empty in the PoC
});

export default settingsSlice.reducer;
