// =============================================================================
// components/panels/HeroCard.tsx — per-hero info card (display only).
//
// Collapsed: 2-row compact view — Name, OState, HP squares, AP indicator,
//   Level, XP bar, Energy bar.
// Expanded (selected): full detail — Role, OState, bars, Action/Mood/Location,
//   prop spend bars, available points, hero description.
//
// Hero actions (assign/unassign/go base) are managed in EventPanel.
// =============================================================================

import type { Hero, HeroId, PropKey } from '../../types';
import { StaminaBar, XpBar, PropSpendBar, type RadarAxisDef } from '../shared';

const ACTION_LABELS: Record<string, string> = {
  idle: 'Idle',
  travelling: 'Travelling',
  working: 'Working',
  returning: 'Returning',
  resting: 'Resting',
  exhausted: 'Tired',
};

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
  oState: string;
  locationLabel: string;
  roleLabel: string;
  description: string;
  lossStatusLabel: string | null;
  propDefs: RadarAxisDef[];
  onSelect: (heroId: HeroId) => void;
  onSpendLevelPoint: (heroId: HeroId, propKey: PropKey) => void;
}

export function HeroCard({
  hero,
  selected,
  oState,
  locationLabel,
  roleLabel,
  description,
  lossStatusLabel,
  propDefs,
  onSelect,
  onSpendLevelPoint,
}: HeroCardProps) {
  const hasPoints = hero.unspentLevelPoints > 0;
  const propColor = powerPropColor(hero, propDefs);

  const moodLabel = hero.lossStatusShield && hero.lossStatus.key === 'none'
    ? 'Immune'
    : hero.lossStatusShield && lossStatusLabel
    ? `Immune · ${lossStatusLabel}`
    : lossStatusLabel ?? 'Healthy';

  return (
    <article
      className={`hero-card${selected ? ' hero-card--selected' : ''}`}
      style={{ background: propColor + '20' }}
      data-testid={`hero-card-${hero.id}`}
      onClick={() => onSelect(hero.id)}
    >
      {/* ── Header (always visible) ── */}
      <header className='hero-card__header'>
        <span className='hero-card__name'>{hero.name}</span>
        {selected && <span className='hero-card__role'>{roleLabel}</span>}
        <span className='hero-card__ostate'>{oState}</span>
        {!selected && (
          <div className='hero-card__hp-squares'>
            {propDefs.map((def) => (
              <span
                key={def.key}
                className='hero-card__hp-sq'
                style={{ background: def.color + 'cc' }}
              >
                {hero.props[def.key] ?? 0}
              </span>
            ))}
          </div>
        )}
        {!selected && hero.unspentLevelPoints > 0 && (
          <span className='hero-card__ap hero-card__ap--active'>
            {hero.unspentLevelPoints}
          </span>
        )}
        <span className='hero-card__level'>Lv {hero.level}</span>
      </header>

      {/* ── Bars (always visible) ── */}
      <div className='hero-card__bars'>
        <XpBar current={hero.xp} max={hero.xpToNextLevel} />
        <StaminaBar current={hero.stamina} max={hero.maxStamina} />
      </div>

      {/* ── Expanded only ── */}
      {selected && (
        <>
          <div className='hero-card__meta'>
            <div>
              <span className='hero-card__meta-label'>Action</span>
              <span>{ACTION_LABELS[hero.status] ?? hero.status}</span>
            </div>
            <div>
              <span className='hero-card__meta-label'>Mood</span>
              <span>{moodLabel}</span>
            </div>
            <div>
              <span className='hero-card__meta-label'>Location</span>
              <span>{locationLabel}</span>
            </div>
          </div>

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

          {hasPoints && (
            <div className='hero-card__available-points'>
              Available Points <strong>{hero.unspentLevelPoints}</strong>
            </div>
          )}

          {description && (
            <p className='hero-card__description'>{description}</p>
          )}
        </>
      )}
    </article>
  );
}
