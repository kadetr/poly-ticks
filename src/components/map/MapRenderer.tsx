// =============================================================================
// components/map/MapRenderer.tsx — the DOM/canvas boundary.
//
// MapRendererProps is the CONTRACT: tile-space data in, semantic callbacks
// out. A future CanvasMapRenderer implements the same props and drops in with
// zero changes above it. This is the ONLY component aware of pixels.
//
// Layers:
//   background — CSS grid of <Tile> (auto-placed, row-major = id order)
//   overlay    — absolutely positioned <SlotMarker> and <HeroToken>
// =============================================================================

import type { Hero, MapSlot, MapTile, SlotId } from '../../types';
import type { EventOccupancy } from '../../engine';
import type { RadarAxisDef } from '../shared';
import type { MapGeometry } from './layout';
import { Tile } from './Tile';
import { SlotMarker } from './SlotMarker';
import { HeroToken } from './HeroToken';
import './map.css';

export interface MapSelection {
  slotId: number | null;
  heroId: string | null;
  hoveredTileId: number | null;
}

export interface SlotDisplay {
  occupancy: EventOccupancy;
  difficultyLabel: string | null;
}

export interface MapRendererProps {
  tiles: MapTile[];
  slots: MapSlot[];
  heroes: Hero[];
  geom: MapGeometry;
  propDefs: RadarAxisDef[];
  selection: MapSelection;
  slotDisplays: Record<SlotId, SlotDisplay>;
  onSlotClick: (slotId: number) => void;
  onHeroClick: (heroId: string) => void;
  onTileHover: (tileId: number | null) => void;
}

export function DomMapRenderer({
  tiles,
  slots,
  heroes,
  geom,
  propDefs,
  selection,
  slotDisplays,
  onSlotClick,
  onHeroClick,
  onTileHover,
}: MapRendererProps) {
  const side = geom.size * geom.tileSize;

  return (
    <div
      className="map"
      data-testid="map"
      style={{ width: side, height: side }}
    >
      <div
        className="map__grid"
        style={{
          gridTemplateColumns: `repeat(${geom.size}, var(--tile-size))`,
          gridTemplateRows: `repeat(${geom.size}, var(--tile-size))`,
        }}
      >
        {tiles.map((t) => (
          <Tile
            key={t.id}
            tile={t}
            hovered={selection.hoveredTileId === t.id}
            onHover={onTileHover}
          />
        ))}
      </div>

      <div className="map__overlay">
        {slots.map((s) => (
          <SlotMarker
            key={s.id}
            slot={s}
            geom={geom}
            selected={selection.slotId === s.id}
            onClick={onSlotClick}
            occupancy={slotDisplays[s.id]?.occupancy ?? { event: null, countdownKind: null, countdownTicks: null }}
            difficultyLabel={slotDisplays[s.id]?.difficultyLabel ?? null}
          />
        ))}
        {heroes.map((h) => (
          <HeroToken
            key={h.id}
            hero={h}
            geom={geom}
            selected={selection.heroId === h.id}
            propDefs={propDefs}
            onClick={onHeroClick}
          />
        ))}
      </div>
    </div>
  );
}
