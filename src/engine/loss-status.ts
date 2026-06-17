// =============================================================================
// engine/loss-status.ts — config-driven loss-status math.
//
// deficitLossStatus: which status a loss inflicts (which prop axis failed
//   hardest). WHEN a loss inflicts a status (the activation-chance ramp) is
//   resolution-flow — step 5, not here.
// restTurns: how long the hero rests at base afterwards.
// =============================================================================

import type {
  EventRequirements,
  GameConfig,
  Hero,
  HeroProps,
  LossStatusKey,
} from '../types';

/**
 * The lossStatus kind a loss inflicts, from the MOST-deficient prop axis.
 * deficit = max(0, req − effective). Ties among equal deficits resolve by
 * config.props ORDER (first wins) — deterministic. No deficit (hero fully
 * covered) → config.tiedDeficitFallback.
 */
export function deficitLossStatus(
  config: GameConfig,
  effectiveProps: HeroProps,
  reqs: EventRequirements,
): LossStatusKey {
  let worstKey: string | null = null;
  let worstDeficit = 0;
  for (const prop of config.props) {
    const deficit = Math.max(
      0,
      (reqs[prop.key] ?? 0) - (effectiveProps[prop.key] ?? 0),
    );
    // strict > → the FIRST axis (config order) at the max deficit wins the tie
    if (deficit > worstDeficit) {
      worstDeficit = deficit;
      worstKey = prop.key;
    }
  }
  if (worstKey === null) return config.tiedDeficitFallback;
  const prop = config.props.find((p) => p.key === worstKey);
  return prop?.deficitLossStatus ?? config.tiedDeficitFallback;
}

/**
 * Rest turns at base after an event.
 * max(rest.minTurns, rest.baseTurns + lossStatus.restBonusTurns − healBonus).
 * healBonus is 0 until the heal skill lands (decision 8); `hero` is carried for
 * that future hook.
 */
export function restTurns(
  config: GameConfig,
  lossStatusKey: LossStatusKey,
  _hero: Hero,
): number {
  const def = config.lossStatuses.find((ls) => ls.key === lossStatusKey);
  const bonus = def?.restBonusTurns ?? 0;
  const healBonus = 0; // skills deferred
  return Math.max(config.rest.minTurns, config.rest.baseTurns + bonus - healBonus);
}
