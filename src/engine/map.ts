// =============================================================================
// engine/map.ts — generates the regular, uniform square lattice from MapConfig.
// Roads are 1×1; event blocks are eventSize×eventSize; the centre block is the
// base. This is the geometry step 2 will render and verify.
//
// Layout (blocksPerSide=5, eventSize=2 → 16×16):
//   stride = eventSize + 1            (one road tile between blocks)
//   size   = blocksPerSide * stride + 1
//   block (br,bc) origin tile = (br*stride + 1, bc*stride + 1)
// =============================================================================

import type { MapConfig, MapState, MapTile, MapSlot, TileId } from '../types';

export function mapSize(cfg: MapConfig): number {
  const stride = cfg.eventSize + 1;
  return cfg.blocksPerSide * stride + 1;
}

export function blockOrigin(cfg: MapConfig, blockRow: number, blockCol: number): { row: number; col: number } {
  const stride = cfg.eventSize + 1;
  return { row: blockRow * stride + 1, col: blockCol * stride + 1 };
}

// Tile-space helpers (derived, never stored) — slot geometry from block coords.
export function slotTileIds(cfg: MapConfig, slot: MapSlot): TileId[] {
  const size = mapSize(cfg);
  const { row, col } = blockOrigin(cfg, slot.blockRow, slot.blockCol);
  const out: TileId[] = [];
  for (let r = row; r < row + cfg.eventSize; r++) {
    for (let c = col; c < col + cfg.eventSize; c++) out.push(r * size + c);
  }
  return out;
}

export function slotEntranceTiles(cfg: MapConfig, slot: MapSlot): TileId[] {
  const size = mapSize(cfg);
  const { row, col } = blockOrigin(cfg, slot.blockRow, slot.blockCol);
  const out: TileId[] = [];
  const push = (r: number, c: number) => {
    if (r >= 0 && r < size && c >= 0 && c < size) out.push(r * size + c);
  };
  for (let c = col; c < col + cfg.eventSize; c++) {
    push(row - 1, c); // top road row
    push(row + cfg.eventSize, c); // bottom road row
  }
  for (let r = row; r < row + cfg.eventSize; r++) {
    push(r, col - 1); // left road col
    push(r, col + cfg.eventSize); // right road col
  }
  return out;
}

interface BlockMembership {
  blockIndex: number; // 0..blocksPerSide-1
  inBlock: boolean;
}

function membership(cfg: MapConfig, coord: number): BlockMembership {
  const stride = cfg.eventSize + 1;
  if (coord < 1) return { blockIndex: -1, inBlock: false }; // leading border road
  const blockIndex = Math.floor((coord - 1) / stride);
  const within = (coord - 1) % stride;
  const inBlock = blockIndex < cfg.blocksPerSide && within < cfg.eventSize;
  return { blockIndex, inBlock };
}

export function generateMap(cfg: MapConfig): MapState {
  const size = mapSize(cfg);
  const centre = Math.floor(cfg.blocksPerSide / 2); // base block index

  // Slots: one per block, row-major. Base at the centre block.
  const slots: MapSlot[] = [];
  let eventLabel = 0;
  for (let br = 0; br < cfg.blocksPerSide; br++) {
    for (let bc = 0; bc < cfg.blocksPerSide; bc++) {
      const id = br * cfg.blocksPerSide + bc;
      const isBase = br === centre && bc === centre;
      slots.push({
        id,
        kind: isBase ? 'base' : 'event',
        blockRow: br,
        blockCol: bc,
        label: isBase ? 'Center' : `E${++eventLabel}`,
      });
    }
  }

  // Tiles: kind + slotId by block membership on both axes.
  const tiles: MapTile[] = [];
  for (let row = 0; row < size; row++) {
    const mr = membership(cfg, row);
    for (let col = 0; col < size; col++) {
      const mc = membership(cfg, col);
      const inSlot = mr.inBlock && mc.inBlock;
      let kind: MapTile['kind'] = 'road';
      let slotId: number | null = null;
      if (inSlot) {
        slotId = mr.blockIndex * cfg.blocksPerSide + mc.blockIndex;
        kind = mr.blockIndex === centre && mc.blockIndex === centre ? 'base' : 'slot';
      }
      tiles.push({ id: row * size + col, row, col, kind, slotId });
    }
  }

  return { size, tiles, slots };
}

// Origin tile id of the base block — where heroes start.
export function baseTileId(cfg: MapConfig): TileId {
  const centre = Math.floor(cfg.blocksPerSide / 2);
  const size = mapSize(cfg);
  const { row, col } = blockOrigin(cfg, centre, centre);
  return row * size + col;
}

// The base slot (kind === 'base') — used by SEND_HOME and init placement.
// MapState.slots always contains exactly one; non-null asserted at the call
// site is avoided by throwing here with a clear message if the invariant
// (set up by generateMap) is ever violated.
export function baseSlot(map: MapState): MapSlot {
  const slot = map.slots.find((s) => s.kind === 'base');
  if (!slot) throw new Error('baseSlot: no base slot in MapState');
  return slot;
}
