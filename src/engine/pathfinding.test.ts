// =============================================================================
// engine/pathfinding.test.ts
// =============================================================================

import { describe, it, expect } from 'vitest';
import { findPath, generateMap, initGame } from './index';
import { ctx } from '../store/bootstrap';
import { CONFIG } from '../config';
import type { MapSlot } from '../types';

const map = generateMap(CONFIG.map);
const slot = (id: number): MapSlot =>
  map.slots.find((s) => s.id === id) as MapSlot;
const tilesOf = (slotId: number): number[] =>
  map.tiles.filter((t) => t.slotId === slotId).map((t) => t.id);

describe('findPath (Model B — road∪start∪target-slot)', () => {
  it('routes from a base tile to an event slot, ending ON a target tile', () => {
    const baseTiles = tilesOf(12); // [119,120,135,136]
    const target = slot(0); // corner event slot
    const path = findPath(map, baseTiles[0], target);

    expect(path.length).toBeGreaterThan(0);
    // ends on a target-slot tile
    expect(tilesOf(0)).toContain(path[path.length - 1]);
    // every step except the last is a road tile
    for (let i = 0; i < path.length - 1; i++) {
      expect(map.tiles[path[i]].kind).toBe('road');
    }
    // never routes through any OTHER slot's tiles
    for (let i = 0; i < path.length - 1; i++) {
      expect(map.tiles[path[i]].slotId).toBeNull();
    }
  });

  it('takes a single step when already adjacent to the slot', () => {
    // tile 16 = (row 1, col 0) sits directly left of slot-0 tile 17 = (1,1)
    expect(findPath(map, 16, slot(0))).toEqual([17]);
  });

  it('returns an empty path when already standing on a target tile', () => {
    expect(findPath(map, 17, slot(0))).toEqual([]);
  });

  it('is deterministic — identical inputs give identical paths', () => {
    const a = findPath(map, 119, slot(8));
    const b = findPath(map, 119, slot(8));
    expect(b).toEqual(a);
  });

  it('reaches the nearest tile of the target slot', () => {
    // from tile 16, slot-0 nearest tile is 17 (dist 1), not 18/33/34
    const path = findPath(map, 16, slot(0));
    expect(path[path.length - 1]).toBe(17);
  });
});

describe('Model B init placement', () => {
  it('places the heroes on distinct base tiles', () => {
    const { game } = initGame(ctx, { name: 'test', seed: 1 });
    const baseTileIds = game.state.map.tiles
      .filter((t) => t.kind === 'base')
      .map((t) => t.id);
    const heroTiles = game.state.heroes.ids.map(
      (id) => game.state.heroes.entities[id].tileId,
    );
    // all on base tiles, and all distinct (no stacking)
    for (const t of heroTiles) expect(baseTileIds).toContain(t);
    expect(new Set(heroTiles).size).toBe(heroTiles.length);
  });
});
