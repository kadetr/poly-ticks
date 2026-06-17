// =============================================================================
// engine/props.ts — config-driven property math.
//
// Every function iterates config.props — NO hardcoded prop keys. Adding or
// renaming an axis is a config edit, not a code change (proven by the
// variable-prop-count tests).
// =============================================================================

import type {
  EventRequirements,
  GameConfig,
  Hero,
  HeroProps,
} from '../types';

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

/**
 * A hero's effective properties for resolution: base props minus any ACTIVE
 * lossStatus penalty, clamped to [0, prop.max] per axis. Penalties are virtual
 * (computed here, never stored).
 *
 * Aura (co-assigned bonus) is skill-gated and DEFERRED (decision 8). When
 * skills land, this is where the co-assigned aura bonus folds in.
 */
export function getEffectiveProperties(config: GameConfig, hero: Hero): HeroProps {
  const penaltyActive =
    hero.lossStatus.key !== 'none' && hero.lossStatus.ticksRemaining > 0;
  const penalty = penaltyActive
    ? config.lossStatuses.find((ls) => ls.key === hero.lossStatus.key)?.propPenalty
    : undefined;

  const out: HeroProps = {};
  for (const prop of config.props) {
    const base = hero.props[prop.key] ?? 0;
    const pen = penalty?.[prop.key] ?? 0;
    out[prop.key] = clamp(base + pen, 0, prop.max);
  }
  return out;
}

/** Per-axis capped sum of two heroes' props, for 2-hero events. */
export function combineProps(
  config: GameConfig,
  a: HeroProps,
  b: HeroProps,
): HeroProps {
  const out: HeroProps = {};
  for (const prop of config.props) {
    out[prop.key] = Math.min((a[prop.key] ?? 0) + (b[prop.key] ?? 0), prop.max);
  }
  return out;
}

/**
 * Average per-axis coverage of props vs requirements (decision 1).
 * mean over config.props of (req === 0 ? 1 : min(1, hero / req)). 0–1.
 * Over-coverage does not help (capped at 1). The single metric feeding both
 * win-probability and difficulty.
 */
export function averageCoverage(
  config: GameConfig,
  props: HeroProps,
  reqs: EventRequirements,
): number {
  if (config.props.length === 0) return 1;
  let sum = 0;
  for (const prop of config.props) {
    const r = reqs[prop.key] ?? 0;
    const h = props[prop.key] ?? 0;
    sum += r === 0 ? 1 : Math.min(1, h / r);
  }
  return sum / config.props.length;
}
