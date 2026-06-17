// =============================================================================
// store/index.ts — store assembly + typed surface.
//
//   - combines the four slices into RootState { game, ui, settings, log }
//   - prepends the listener middleware
//   - seeds the log with the init DomainEvents via gameInitialized
//   - exports typed hooks, AppDispatch, AppThunk, and an inferred RootState
//
// A compile-time assertion checks the inferred RootState matches the contract
// declared in types.ts — the store shape and the type stay in lockstep.
// =============================================================================

import { configureStore, type ThunkAction, type Action } from '@reduxjs/toolkit';
import { useDispatch, useSelector, type TypedUseSelectorHook } from 'react-redux';
import type { RootState as ContractRootState } from '../types';

import gameReducer from './gameSlice';
import uiReducer from './uiSlice';
import settingsReducer from './settingsSlice';
import logReducer from './logSlice';
import { listenerMiddleware } from './listeners';
import { gameInitialized } from './actions';
import { BOOT } from './bootstrap';

export const store = configureStore({
  reducer: {
    game: gameReducer,
    ui: uiReducer,
    settings: settingsReducer,
    log: logReducer,
  },
  middleware: (getDefault) => getDefault().prepend(listenerMiddleware.middleware),
});

// Seed the log with the init events (game_started). gameSlice already holds the
// init state as its initialState; this routes the init events through the same
// shared-action path so the log is consistent from t0.
store.dispatch(gameInitialized({ state: BOOT.game.state, events: BOOT.events }));

// --- Typed surface --------------------------------------------------------

export type AppStore = typeof store;
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export type AppThunk<R = void> = ThunkAction<R, RootState, unknown, Action<string>>;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

// Compile-time guarantee: the assembled store matches the types.ts contract.
// (Bidirectional assignment — fails to compile if either side drifts.)
const _contractCheck: ContractRootState = undefined as unknown as RootState;
const _inverseCheck: RootState = undefined as unknown as ContractRootState;
void _contractCheck;
void _inverseCheck;
