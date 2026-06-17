// =============================================================================
// store/actions.ts — shared actions that cross slice boundaries.
//
// The engine computes a whole turn atomically and returns { state, events }.
// We distribute that result with ONE action so multiple slices react in a
// single dispatch (the "shared action handled by multiple slices" pattern):
//   - gameSlice replaces game state
//   - logSlice appends the domain events
//   - listener middleware consumes the events for side effects
// One action = one observable transaction; devtools shows one entry per turn.
// =============================================================================

import { createAction } from '@reduxjs/toolkit';
import type { DomainEvent, GameState, PlayerAction } from '../types';

export const gameInitialized = createAction<{
  state: GameState;
  events: DomainEvent[];
}>('game/initialized');

export const gameActionApplied = createAction<{
  playerAction: PlayerAction;
  state: GameState;
  events: DomainEvent[];
}>('game/actionApplied');
