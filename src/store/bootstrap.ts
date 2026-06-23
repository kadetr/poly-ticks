// =============================================================================
// store/bootstrap.ts — the single engine context and the one-time init.
//
// `ctx` (config + pools) is a frozen module constant — never stored in state,
// never serialized. `BOOT` is computed once at module load and is the single
// source of the initial GameState + init DomainEvents. It seeds both the
// gameSlice initialState and the log (via gameInitialized in store/index).
// =============================================================================

import { initGame } from '../engine';
import { CONFIG } from '../config';
import { POOLS } from '../pools';
import type { GameContext } from '../types';

export const ctx: GameContext = { config: CONFIG, pools: POOLS };

export const BOOT = initGame(ctx, { name: 'Igimaga', seed: Date.now() });
