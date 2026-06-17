// =============================================================================
// store/store.test.ts — step 1 acceptance: the store wiring is real.
// Pure store-level tests (no React); engine is the placeholder.
// =============================================================================

import { describe, it, expect } from 'vitest';
import { store } from './index';
import { applyGameAction, endTurn } from './thunks';
import { gameActionApplied } from './actions';
import { selectSlot } from './uiSlice';
import { CONFIG } from '../config';
import { mapSize } from '../engine';
import type { DomainEvent } from '../types';

describe('init → initial RootState', () => {
  it('boots a valid GameState', () => {
    const s = store.getState();
    expect(s.game.tick).toBe(0);
    expect(s.game.phase).toBe('playing');
    expect(s.game.gameOver).toBe(false);
    expect(s.game.heroes.ids).toHaveLength(CONFIG.heroCount);
  });

  it('generates the map geometry from config', () => {
    const s = store.getState();
    const size = mapSize(CONFIG.map); // 5*2 + 5 + 1 = 16
    expect(s.game.map.size).toBe(size);
    expect(s.game.map.tiles).toHaveLength(size * size);
    // 5×5 blocks = 24 event slots + 1 base
    expect(s.game.map.slots).toHaveLength(CONFIG.map.blocksPerSide ** 2);
    expect(s.game.map.slots.filter((sl) => sl.kind === 'base')).toHaveLength(1);
    expect(s.game.map.slots.filter((sl) => sl.kind === 'event')).toHaveLength(24);
  });

  it('places all heroes at the base tile', () => {
    const s = store.getState();
    const baseSlot = s.game.map.slots.find((sl) => sl.kind === 'base')!;
    const baseTileIds = s.game.map.tiles
      .filter((t) => t.slotId === baseSlot.id)
      .map((t) => t.id);
    for (const id of s.game.heroes.ids) {
      expect(baseTileIds).toContain(s.game.heroes.entities[id].tileId);
    }
  });

  it('seeds the log with the game_started event', () => {
    const s = store.getState();
    expect(s.log.entries.some((e) => e.type === 'game_started')).toBe(true);
  });
});

describe('engine delegation through the thunk', () => {
  it('ADVANCE_TICK advances the clock', () => {
    const before = store.getState().game.tick;
    store.dispatch(endTurn());
    expect(store.getState().game.tick).toBe(before + 1);
  });

  it('applyGameAction routes any PlayerAction through the engine', () => {
    const before = store.getState().game.tick;
    store.dispatch(applyGameAction({ type: 'ADVANCE_TICK' }));
    expect(store.getState().game.tick).toBe(before + 1);
  });
});

describe('DomainEvent fan-out', () => {
  it('appends engine events to the log with monotonic ids', () => {
    const beforeLen = store.getState().log.entries.length;
    const beforeNextId = store.getState().log.nextId;
    const synthetic: DomainEvent[] = [
      { type: 'event_spawned', tick: 1, eventId: 1, slotId: 0 },
      { type: 'phase_changed', tick: 1, phase: 'playing' },
    ];
    store.dispatch(
      gameActionApplied({
        playerAction: { type: 'ADVANCE_TICK' },
        state: store.getState().game,
        events: synthetic,
      }),
    );
    const after = store.getState().log;
    expect(after.entries).toHaveLength(beforeLen + 2);
    expect(after.nextId).toBe(beforeNextId + 2);
    expect(after.entries.at(-1)!.id).toBe(beforeNextId + 1);
  });
});

describe('uiSlice is independent of game state', () => {
  it('records selection without touching the engine', () => {
    const tickBefore = store.getState().game.tick;
    store.dispatch(selectSlot(42));
    expect(store.getState().ui.selectedSlotId).toBe(42);
    expect(store.getState().game.tick).toBe(tickBefore); // engine untouched
  });
});
