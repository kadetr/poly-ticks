// =============================================================================
// components/map/Tile.tsx — one background-grid cell. Dumb and memoized.
// Knows its kind and whether it's hovered; holds no dynamic occupants
// (heroes/markers live in the overlay layer).
// =============================================================================

import { memo } from 'react';
import type { MapTile } from '../../types';

interface TileProps {
  tile: MapTile;
  hovered: boolean;
  onHover: (tileId: number | null) => void;
}

function TileImpl({ tile, hovered, onHover }: TileProps) {
  return (
    <div
      className={`tile tile--${tile.kind}${hovered ? ' tile--hover' : ''}`}
      data-testid={`tile-${tile.id}`}
      data-kind={tile.kind}
      onMouseEnter={() => onHover(tile.id)}
      onMouseLeave={() => onHover(null)}
    />
  );
}

export const Tile = memo(TileImpl);
