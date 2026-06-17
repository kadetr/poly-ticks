// =============================================================================
// store/listeners.ts — listener middleware: DomainEvent → side effects.
//
// This is where the event stream is consumed for effects OUTSIDE the engine:
//   - open the result modal on a player-acknowledgeable resolution (step 6)
//   - animation triggers (step 3+)
//   - cross-run stats to localStorage on game_over (step 7)
//
// In step 1 the matcher and fan-out are wired and proven; the effects
// themselves are stubbed (logged) so we don't reach into later steps. Adding
// a real effect later means filling a branch — no plumbing changes.
// =============================================================================

import { createListenerMiddleware } from '@reduxjs/toolkit';
import type { RootState, AppDispatch } from './index';
import { gameActionApplied } from './actions';
import { pushSkillNotification } from './uiSlice';

export const listenerMiddleware = createListenerMiddleware();

const startAppListening = listenerMiddleware.startListening.withTypes<
  RootState,
  AppDispatch
>();

startAppListening({
  actionCreator: gameActionApplied,
  effect: async (action, _api) => {
    for (const ev of action.payload.events) {
      switch (ev.type) {
        case 'hero_skill_unlocked':
          api.dispatch(pushSkillNotification({ heroId: ev.heroId, skill: ev.skill }));
          break;
        case 'event_resolved':
          // step 6: if (!ev.auto) api.dispatch(openResultModal(ev.eventId));
          break;
        case 'game_over':
          // step 7: persist cross-run stats to localStorage
          break;
        default:
          break;
      }
    }
  },
});
