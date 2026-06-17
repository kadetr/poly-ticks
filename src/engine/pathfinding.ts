// =============================================================================
// engine/pathfinding.ts — BFS route to a slot (Model B: heroes stand on slot
// tiles).
//
// Walkable = road ∪ {hero's slot block tiles} ∪ {target-slot tiles}. Other
// slots' tiles are blocked (no cutting through foreign blocks).
//
// When the hero starts inside a slot block (base or event), ALL tiles of that
// block are treated as equal starting positions (multi-source BFS, distance 0).
// The returned path begins at the FIRST ROAD TILE adjacent to the block —
// whichever exit is shortest to the target. The block tiles themselves are
// excluded from the path (they are traversed for free via the slot-exit rule
// in advanceHeroes). Heroes starting on road tiles behave as before (single-
// source BFS from their tile).
//
// Deterministic: fixed neighbour order N,E,S,W; among equidistant target tiles,
// lowest tile id wins. No RNG.
// =============================================================================

import type { MapSlot, MapState, TileId } from '../types';

// N, E, S, W — the fixed visit order that pins BFS determinism.
const NEIGHBOUR_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];

/**
 * Shortest road route from `fromTileId` to the nearest tile of `target`.
 * Returns the tiles to walk, start-EXCLUSIVE (block tiles omitted) and
 * target-INCLUSIVE; `[]` if the hero already stands on a target tile (or no
 * route exists).
 */
export function findPath(
  map: MapState,
  fromTileId: TileId,
  target: MapSlot,
): TileId[] {
  const size = map.size;
  const isTarget = (id: TileId): boolean => map.tiles[id]?.slotId === target.id;
  if (isTarget(fromTileId)) return [];

  // Multi-source: if the hero is inside a slot block, treat every tile of that
  // block as a zero-cost start. Road-tile heroes use single-source as before.
  const heroSlotId = map.tiles[fromTileId]?.slotId ?? null;
  const startTiles: TileId[] =
    heroSlotId !== null
      ? map.tiles.filter((t) => t.slotId === heroSlotId).map((t) => t.id)
      : [fromTileId];

  // Slot-block tiles of the HERO (not the target) are walkable as transit.
  const walkable = (id: TileId): boolean => {
    const t = map.tiles[id];
    if (!t) return false;
    return (
      t.kind === 'road' ||
      (heroSlotId !== null && t.slotId === heroSlotId) ||
      t.slotId === target.id
    );
  };

  const dist = new Map<TileId, number>();
  // parent === null marks a start tile (block tile with no predecessor).
  const parent = new Map<TileId, TileId | null>();
  const queue: TileId[] = [...startTiles];
  for (const s of startTiles) {
    dist.set(s, 0);
    parent.set(s, null);
  }

  const targetsReached: TileId[] = [];
  let bestDist = Infinity;

  while (queue.length > 0) {
    const cur = queue.shift() as TileId;
    const d = dist.get(cur) as number;
    if (d > bestDist) break;

    if (!startTiles.includes(cur) && isTarget(cur)) {
      targetsReached.push(cur);
      if (d < bestDist) bestDist = d;
      continue;
    }

    const row = Math.floor(cur / size);
    const col = cur % size;
    for (const [dr, dc] of NEIGHBOUR_DELTAS) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const nid = nr * size + nc;
      if (dist.has(nid) || !walkable(nid)) continue;
      dist.set(nid, d + 1);
      parent.set(nid, cur);
      queue.push(nid);
    }
  }

  if (targetsReached.length === 0) return [];
  const chosen = targetsReached
    .filter((id) => dist.get(id) === bestDist)
    .sort((a, b) => a - b)[0];

  // Trace back from chosen toward the start, excluding start tiles (parent===null).
  // Start tiles are block tiles (multi-source) or fromTileId (single-source) —
  // neither should appear in the returned path.
  const path: TileId[] = [];
  let node: TileId | undefined = chosen;
  while (node !== undefined) {
    const p = parent.get(node);
    if (p === null || p === undefined) {
      // node is a start tile — stop without pushing it
      break;
    }
    path.push(node);
    node = p;
  }
  path.reverse();
  return path;
}
