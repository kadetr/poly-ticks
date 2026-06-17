// =============================================================================
// components/map/layout.ts — tile-space → pixel-space conversion.
//
// The ONLY place coordinate→pixel math lives (renderer pixel isolation, §8).
// Reuses the engine's geometry helper (blockOrigin) so block placement has a
// single source of truth shared with map generation — components may import
// pure geometry from engine; the reverse is forbidden.
// =============================================================================

import { blockOrigin } from '../../engine';
import type { MapConfig, MapSlot, TileId } from '../../types';

// Single JS-side source for tile pixel size — MUST match --tile-size in
// tokens.css (the CSS grid/overlay sizing). Two sources (JS const + CSS
// custom property) is an accepted PoC tradeoff — avoids a runtime
// getComputedStyle read on mount; keep them in sync by hand.
export const TILE_SIZE = 40;

export interface MapGeometry {
  size: number; // tiles per side
  eventSize: number; // tiles per block side
  tileSize: number; // px per tile
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Pixel rect of a single tile id.
export function tileRect(geom: MapGeometry, tileId: TileId): Rect {
  const row = Math.floor(tileId / geom.size);
  const col = tileId % geom.size;
  return {
    left: col * geom.tileSize,
    top: row * geom.tileSize,
    width: geom.tileSize,
    height: geom.tileSize,
  };
}

// Pixel rect of a slot's eventSize×eventSize block (from block coords).
export function slotRect(geom: MapGeometry, slot: MapSlot): Rect {
  const cfg: MapConfig = {
    blocksPerSide: 0, // unused by blockOrigin
    eventSize: geom.eventSize,
  };
  const { row, col } = blockOrigin(cfg, slot.blockRow, slot.blockCol);
  return {
    left: col * geom.tileSize,
    top: row * geom.tileSize,
    width: geom.eventSize * geom.tileSize,
    height: geom.eventSize * geom.tileSize,
  };
}
