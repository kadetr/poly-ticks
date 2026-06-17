// =============================================================================
// components/map/MapRenderer.test.tsx — step 2 acceptance: geometry renders
// where the engine helpers say it should.
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DomMapRenderer, type MapGeometry } from './index';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import { blockOrigin } from '../../engine';

const propDefs = CONFIG.props.map((p) => ({ key: p.key, label: p.label, max: p.max, color: p.color }));

const TILE = 32;
const geom: MapGeometry = {
  size: BOOT.game.state.map.size,
  eventSize: CONFIG.map.eventSize,
  tileSize: TILE,
};

const heroes = BOOT.game.state.heroes.ids.map(
  (id) => BOOT.game.state.heroes.entities[id],
);

function renderMap(overrides?: Partial<Parameters<typeof DomMapRenderer>[0]>) {
  const props = {
    tiles: BOOT.game.state.map.tiles,
    slots: BOOT.game.state.map.slots,
    heroes,
    geom,
    propDefs,
    selection: { slotId: null, heroId: null, hoveredTileId: null },
    slotDisplays: {},
    onSlotClick: vi.fn(),
    onHeroClick: vi.fn(),
    onTileHover: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<DomMapRenderer {...props} />) };
}

describe('map geometry', () => {
  it('renders one tile per cell', () => {
    renderMap();
    const size = BOOT.game.state.map.size;
    expect(screen.getAllByTestId(/^tile-/)).toHaveLength(size * size);
  });

  it('renders 24 event slots + 1 base', () => {
    renderMap();
    const slots = screen.getAllByTestId(/^slot-/);
    expect(slots).toHaveLength(CONFIG.map.blocksPerSide ** 2);
  });

  it('positions the base slot at its block origin × tile size', () => {
    renderMap();
    const baseSlot = BOOT.game.state.map.slots.find((s) => s.kind === 'base')!;
    const { row, col } = blockOrigin(
      { blocksPerSide: 0, eventSize: CONFIG.map.eventSize },
      baseSlot.blockRow,
      baseSlot.blockCol,
    );
    const el = screen.getByTestId(`slot-${baseSlot.id}`);
    expect(el.style.left).toBe(`${col * TILE}px`);
    expect(el.style.top).toBe(`${row * TILE}px`);
    expect(el.style.width).toBe(`${CONFIG.map.eventSize * TILE}px`);
  });

  it('places each hero token at its own distinct base tile (Model B)', () => {
    renderMap();
    const seen = new Set<number>();
    for (const h of heroes) {
      const row = Math.floor(h.tileId / geom.size);
      const col = h.tileId % geom.size;
      const el = screen.getByTestId(`hero-${h.id}`);
      expect(el.style.left).toBe(`${col * TILE}px`);
      expect(el.style.top).toBe(`${row * TILE}px`);
      seen.add(h.tileId);
    }
    expect(seen.size).toBe(heroes.length); // no stacking
  });
});

describe('semantic callbacks (renderer boundary)', () => {
  it('emits slotId on slot click, heroId on hero click', () => {
    const { props } = renderMap();
    const baseSlot = BOOT.game.state.map.slots.find((s) => s.kind === 'base')!;
    fireEvent.click(screen.getByTestId(`slot-${baseSlot.id}`));
    expect(props.onSlotClick).toHaveBeenCalledWith(baseSlot.id);
    fireEvent.click(screen.getByTestId(`hero-${heroes[0].id}`));
    expect(props.onHeroClick).toHaveBeenCalledWith(heroes[0].id);
  });

  it('emits tileId on hover and null on leave', () => {
    const { props } = renderMap();
    const tile = screen.getByTestId('tile-0');
    fireEvent.mouseEnter(tile);
    expect(props.onTileHover).toHaveBeenCalledWith(0);
    fireEvent.mouseLeave(tile);
    expect(props.onTileHover).toHaveBeenCalledWith(null);
  });
});
