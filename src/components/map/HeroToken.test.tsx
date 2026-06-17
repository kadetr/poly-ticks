// =============================================================================
// components/map/HeroToken.test.tsx - step 3: animate-through-path.
// =============================================================================

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { HeroToken } from './HeroToken';
import { TILE_SIZE, type MapGeometry } from './layout';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import type { Hero } from '../../types';

const propDefs = CONFIG.props.map((p) => ({ key: p.key, label: p.label, max: p.max, color: p.color }));

const geom: MapGeometry = {
  size: BOOT.game.state.map.size,
  eventSize: CONFIG.map.eventSize,
  tileSize: TILE_SIZE,
};

const baseHero = BOOT.game.state.heroes.entities[BOOT.game.state.heroes.ids[0]];

function makeHero(overrides: Partial<Hero>): Hero {
  return { ...baseHero, ...overrides };
}

function renderToken(hero: Hero) {
  return render(<HeroToken hero={hero} geom={geom} selected={false} propDefs={propDefs} onClick={vi.fn()} />);
}

// tile 0 = row0/col0 (left:0,top:0); tile 1 = row0/col1; tile 2 = row0/col2;
// tile 3 = row0/col3 - all same row, left increases by TILE_SIZE per tile.
const left = (tileId: number) => `${tileId * TILE_SIZE}px`;

afterEach(() => {
  vi.useRealTimers();
});

describe('HeroToken - animate-through-path', () => {
  it('no movement (tileId unchanged): position stays put, no timers needed', () => {
    const hero1 = makeHero({ tileId: 0, path: [] });
    const { rerender } = renderToken(hero1);
    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(0) });

    const hero2 = makeHero({ tileId: 0, path: [], status: 'idle' }); // some other field changes
    rerender(<HeroToken hero={hero2} geom={geom} selected={false} propDefs={propDefs} onClick={vi.fn()} />);
    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(0) });
  });

  it('multi-step move (speed>1): steps through consumed path tiles, one per STEP_MS', () => {
    vi.useFakeTimers();
    const hero1 = makeHero({ tileId: 0, path: [1, 2] }); // about to consume both this tick
    const { rerender } = renderToken(hero1);
    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(0) });

    // Tick: hero arrives at tile 2, consuming [1, 2] from the prior path.
    const hero2 = makeHero({ tileId: 2, path: [] });
    act(() => {
      rerender(<HeroToken hero={hero2} geom={geom} selected={false} propDefs={propDefs} onClick={vi.fn()} />);
    });

    // First hop is immediate - transitions FROM tile 0 TO tile 1.
    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(1) });

    // After STEP_MS, second hop to the final tile.
    act(() => {
      vi.advanceTimersByTime(180);
    });
    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(2) });
  });

  it('idx===-1 fallback (defensive): jumps directly to the new tile', () => {
    const hero1 = makeHero({ tileId: 0, path: [5] }); // path doesn't contain the destination
    const { rerender } = renderToken(hero1);

    const hero2 = makeHero({ tileId: 3, path: [] });
    act(() => {
      rerender(<HeroToken hero={hero2} geom={geom} selected={false} propDefs={propDefs} onClick={vi.fn()} />);
    });

    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(3) });
  });

  it('prefers-reduced-motion: jumps directly to the final tile, no intermediate steps', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true } as MediaQueryList));

    const hero1 = makeHero({ tileId: 0, path: [1, 2] });
    const { rerender } = renderToken(hero1);

    const hero2 = makeHero({ tileId: 2, path: [] });
    act(() => {
      rerender(<HeroToken hero={hero2} geom={geom} selected={false} propDefs={propDefs} onClick={vi.fn()} />);
    });

    // Straight to tile 2 - no intermediate tile-1 frame.
    expect(screen.getByTestId(`hero-${hero1.id}`)).toHaveStyle({ left: left(2) });

    vi.unstubAllGlobals();
  });
});
