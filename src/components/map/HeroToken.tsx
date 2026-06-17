// =============================================================================
// components/map/HeroToken.tsx — overlay token positioned by hero.tileId.
//
// Step 3: animate-through-path (settled, §4.1/§9). Self-contained — no store
// or thunk changes: each token compares its INCOMING hero prop to the
// PREVIOUS one (via ref) on every change.
//
// If hero.tileId changed, tickHero moved the hero along its PREVIOUS path —
// the "consumed" tiles are the prefix of prev.path ending at hero.tileId
// (chaining/lossStatus never change tileId without going through tickHero's
// movement, so this is always well-formed; idx===-1 is a defensive
// fallback that shouldn't occur). The token steps its DISPLAYED position
// through prevTileId -> consumed[0] -> ... -> hero.tileId, one tile every
// STEP_MS, riding the existing CSS position transition for each hop — so a
// speed>1 multi-cell move reads as motion along the road network, not a
// diagonal cut to the destination.
//
// Heroes sharing a tile are NOT a rendering concern here — engine/tick.ts's
// redistributeColocatedHeroes keeps hero.tileId values distinct within any
// shared slot block (base or a 2-hero event), so this token just renders at
// its own tileId. (A real position change via redistribution — landing on a
// different tile than findPath's tie-break picked — falls into the idx===-1
// fallback above and reads as a one-hop slide, same as any other move.)
//
// Heroes that DIDN'T change this action keep the SAME object reference
// (immutable-update pattern, engine/store) — memo + reference-stable props
// mean this effect simply doesn't run for them.
// =============================================================================

import { memo, useEffect, useRef, useState } from 'react';
import type { Hero } from '../../types';
import type { RadarAxisDef } from '../shared';
import { tileRect, type MapGeometry } from './layout';

interface HeroTokenProps {
  hero: Hero;
  geom: MapGeometry;
  selected: boolean;
  propDefs: RadarAxisDef[];
  onClick: (heroId: string) => void;
}

function powerPropColor(hero: Hero, propDefs: RadarAxisDef[]): string {
  let best = propDefs[0];
  for (const def of propDefs) {
    if ((hero.props[def.key] ?? 0) > (hero.props[best?.key] ?? 0)) best = def;
  }
  return best?.color ?? '#2f6fb0';
}

// Per-tile step duration — MUST match --hero-move-duration in tokens.css
// (the CSS transition that animates left/top for each hop).
const STEP_MS = 180;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function HeroTokenImpl({ hero, geom, selected, propDefs, onClick }: HeroTokenProps) {
  const [displayedTileId, setDisplayedTileId] = useState(hero.tileId);
  const prevHeroRef = useRef(hero);

  useEffect(() => {
    const prev = prevHeroRef.current;
    prevHeroRef.current = hero;

    if (prev.tileId === hero.tileId) return; // no movement this action

    const idx = prev.path.indexOf(hero.tileId);
    const consumed = idx === -1 ? [hero.tileId] : prev.path.slice(0, idx + 1);

    if (prefersReducedMotion()) {
      setDisplayedTileId(hero.tileId);
      return;
    }

    let i = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = () => {
      setDisplayedTileId(consumed[i]);
      i++;
      if (i < consumed.length) timer = setTimeout(step, STEP_MS);
    };
    step(); // first hop starts immediately, transitioning from the old position

    return () => clearTimeout(timer);
  }, [hero]);

  const r = tileRect(geom, displayedTileId);
  const bgColor = powerPropColor(hero, propDefs);
  return (
    <div
      className={`hero-token${selected ? ' hero-token--selected' : ''}`}
      data-testid={`hero-${hero.id}`}
      data-status={hero.status}
      style={{ left: r.left, top: r.top, background: bgColor }}
      title={`${hero.name} (${hero.role})`}
      onClick={() => onClick(hero.id)}
    >
      <span className="hero-token__initial">{hero.name.charAt(0)}</span>
    </div>
  );
}

export const HeroToken = memo(HeroTokenImpl);
