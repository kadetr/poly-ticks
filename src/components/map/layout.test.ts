// =============================================================================
// components/map/layout.test.ts — pure geometry unit tests (no React).
// Pins tileRect / slotRect formulas directly, and cross-checks that the
// renderer's layout agrees with the engine's map generation.
// =============================================================================

import { describe, it, expect } from 'vitest';
import { tileRect, slotRect, type MapGeometry } from './layout';
import { generateMap, slotTileIds } from '../../engine';
import { CONFIG } from '../../config';
import type { MapSlot } from '../../types';

const geom: MapGeometry = { size: 16, eventSize: 2, tileSize: 32 };

describe('tileRect', () => {
  it('maps tile 0 to the origin cell', () => {
    expect(tileRect(geom, 0)).toEqual({ left: 0, top: 0, width: 32, height: 32 });
  });

  it('maps a tile id to row-major pixel position', () => {
    // id 119 → row 7, col 7 → (224, 224)
    expect(tileRect(geom, 119)).toEqual({ left: 224, top: 224, width: 32, height: 32 });
  });

  it('maps the last tile to the far corner', () => {
    // id 255 → row 15, col 15 → (480, 480)
    expect(tileRect(geom, 255)).toMatchObject({ left: 480, top: 480 });
  });
});

describe('slotRect', () => {
  const slot = (blockRow: number, blockCol: number): MapSlot => ({
    id: blockRow * 5 + blockCol,
    kind: 'event',
    blockRow,
    blockCol,
    label: 'X',
  });

  it('places the top-left block at one road-tile inset', () => {
    // block (0,0), stride = eventSize+1 = 3 → origin tile (1,1) → (32, 32)
    expect(slotRect(geom, slot(0, 0))).toEqual({ left: 32, top: 32, width: 64, height: 64 });
  });

  it('places the centre block (base) at (224, 224)', () => {
    // block (2,2) → origin (7,7) → (224, 224), spanning 2×2 tiles = 64px
    expect(slotRect(geom, slot(2, 2))).toEqual({ left: 224, top: 224, width: 64, height: 64 });
  });

  it('places the far block correctly', () => {
    // block (4,4) → origin (13,13) → (416, 416)
    expect(slotRect(geom, slot(4, 4))).toMatchObject({ left: 416, top: 416 });
  });

  it("spans eventSize tiles in both dimensions", () => {
    const r = slotRect(geom, slot(1, 3));
    expect(r.width).toBe(geom.eventSize * geom.tileSize);
    expect(r.height).toBe(geom.eventSize * geom.tileSize);
  });
});

describe('layout agrees with engine map generation', () => {
  it("every slot's pixel origin equals its first generated tile's position", () => {
    const map = generateMap(CONFIG.map);
    const g: MapGeometry = { size: map.size, eventSize: CONFIG.map.eventSize, tileSize: 32 };
    for (const s of map.slots) {
      const firstTile = slotTileIds(CONFIG.map, s)[0];
      const fromTile = tileRect(g, firstTile);
      const fromSlot = slotRect(g, s);
      expect(fromSlot.left).toBe(fromTile.left);
      expect(fromSlot.top).toBe(fromTile.top);
    }
  });
});
