// =============================================================================
// components/panels/HeroCard.tsx — per-hero status + actions.
//
// Collapsed (default): a single compact row — "Name - Role [- lossStatus]"
// (plus a status badge). Selecting a hero (single-select, selectedHeroId)
// expands it to full detail below the row: stamina/xp bars, level, the
// prop-spend block, and Assign/Send-home. Selecting a DIFFERENT hero swaps
// which card is expanded — only one expanded at a time, driven by
// selectedHeroId (no separate expand state).
//
// lossStatus ≠ 'none' is NOT a hard-disable on assign — the engine's
// assignHero doesn't check lossStatus; the penalty applies to whatever this
// hero is assigned to next, and the player can still make that call.
//
// Send-home enabled only when idle AND not already at base — the engine
// no-ops sendHome when already-at-base, so the button reflects that rather
// than dispatching a known no-op.
// =============================================================================

import type { Hero, HeroId, PropKey } from '../../types';
import {
  StatusBadge,
  StaminaBar,
  XpBar,
  PropSpendBar,
  type RadarAxisDef,
} from '../shared';

function powerPropColor(hero: Hero, propDefs: RadarAxisDef[]): string {
  let best = propDefs[0];
  for (const def of propDefs) {
    if ((hero.props[def.key] ?? 0) > (hero.props[best?.key] ?? 0)) best = def;
  }
  return best?.color ?? '#2f6fb0';
}

export interface HeroCardProps {
  hero: Hero;
  selected: boolean;
  canAssign: boolean;
  canSendHome: boolean;
  lossStatusLabel: string | null;
  propDefs: RadarAxisDef[];
  onSelect: (heroId: HeroId) => void;
  onAssign: (heroId: HeroId) => void;
  onSendHome: (heroId: HeroId) => void;
  onCancelSendHome: (heroId: HeroId) => void;
  onSpendLevelPoint: (heroId: HeroId, propKey: PropKey) => void;
}

export function HeroCard({
  hero,
  selected,
  canAssign,
  canSendHome,
  lossStatusLabel,
  propDefs,
  onSelect,
  onAssign,
  onSendHome,
  onCancelSendHome,
  onSpendLevelPoint,
}: HeroCardProps) {
  const hasPoints = hero.unspentLevelPoints > 0;
  const propColor = powerPropColor(hero, propDefs);

  return (
    <article
      className={`hero-card${selected ? ' hero-card--selected' : ''}`}
      style={{ background: propColor + '20' }}
      data-testid={`hero-card-${hero.id}`}
      onClick={() => onSelect(hero.id)}
    >
      <header className='hero-card__header'>
        <span className='hero-card__name'>{hero.name}</span>
        <span className='hero-card__role'>{hero.role}</span>
        {lossStatusLabel ? (
          <StatusBadge label={lossStatusLabel} variant='warning' />
        ) : (
          <StatusBadge label={hero.status} />
        )}
        {hero.lossStatusShield && <StatusBadge label='immune' variant='good' />}
        <span className='hero-card__level'>Lv {hero.level}</span>
      </header>

      <div className='hero-card__bars'>
        <XpBar current={hero.xp} max={hero.xpToNextLevel} />
        <StaminaBar current={hero.stamina} max={hero.maxStamina} />
      </div>

      {/* <div className='hero-card__available-points'>
        Available Points <strong>{hero.unspentLevelPoints}</strong>
      </div> */}

      <div className='hero-card__props' onClick={(e) => e.stopPropagation()}>
        {propDefs.map((def) => (
          <PropSpendBar
            key={def.key}
            label={def.label}
            value={hero.props[def.key] ?? 0}
            max={def.max}
            color={def.color}
            canSpend={hasPoints && (hero.props[def.key] ?? 0) < def.max}
            onSpend={() => onSpendLevelPoint(hero.id, def.key)}
          />
        ))}
      </div>

      <div className='hero-card__actions'>
        <button
          className='btn'
          disabled={!canAssign}
          onClick={(e) => {
            e.stopPropagation();
            onAssign(hero.id);
          }}
        >
          Assign
        </button>
        {hero.returningHome ? (
          <button
            className='btn'
            onClick={(e) => {
              e.stopPropagation();
              onCancelSendHome(hero.id);
            }}
          >
            Cancel
          </button>
        ) : (
          <button
            className='btn'
            disabled={!canSendHome}
            onClick={(e) => {
              e.stopPropagation();
              onSendHome(hero.id);
            }}
          >
            Go Base
          </button>
        )}
        <div className='hero-card__available-points'>
          Available Points <strong>{hero.unspentLevelPoints}</strong>
        </div>
      </div>
    </article>
  );
}
