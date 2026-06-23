// =============================================================================
// components/panels/HeroCard.tsx — per-hero info card (display only).
//
// Collapsed: 2-row compact view.
//   OState: Busy | Tired | Ready | [Go Base] | [Cancel] | Idle
//   Row 1: Name  OState  HP[0..3]  [AP]  Level
//   Row 2: XP bar  Energy bar
// Expanded (selected): full detail — OState, bars, Action/Mood/Location,
//   prop spend bars, available points, Role + description.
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

const HERO_SKILL_KINDS = new Set(['speedUp', 'staminaUp', 'propsUp', 'propXUp', 'winner']);
const TEAM_SKILL_KINDS = new Set(['goodAsNew', 'horsePower', 'radarSight', 'nearMiss', 'timeWarp', 'clone']);

const HERO_SKILL_LABELS: Record<string, string> = {
  speedUp: 'Speed Up',
  staminaUp: 'Stamina Up',
  propsUp: 'All Props Up',
  winner: 'Winner',
};

const TEAM_SKILL_LABELS: Record<string, string> = {
  goodAsNew: 'Good As New',
  horsePower: 'Horse Power',
  radarSight: 'Radar Sight',
  nearMiss: 'Near Miss',
  timeWarp: 'Time Warp',
  clone: 'Clone',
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
  canSendHome: boolean;
  propDefs: RadarAxisDef[];
  onSelect: (heroId: HeroId) => void;
  onSendHome: (heroId: HeroId) => void;
  onCancelSendHome: (heroId: HeroId) => void;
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
  canSendHome,
  propDefs,
  onSelect,
  onSendHome,
  onCancelSendHome,
  onSpendLevelPoint,
}: HeroCardProps) {
  const hasPoints = hero.unspentLevelPoints > 0;
  const propColor = powerPropColor(hero, propDefs);

  // Mood: just the loss-status label; shield state is surfaced in the chip row
  const moodLabel = lossStatusLabel ?? 'Healthy';

  // Skill chips (expanded only)
  const chip0 = hero.pendingRefill ? 'Energy' : null;
  const chip1 = hero.lossStatusShield ? 'Immune' : null;
  const heroSkill = hero.skills.find((s) => HERO_SKILL_KINDS.has(s.kind));
  const teamSkill = hero.skills.find((s) => TEAM_SKILL_KINDS.has(s.kind));
  const chip2 = heroSkill
    ? heroSkill.kind === 'propXUp'
      ? (propDefs.find((d) => d.key === (heroSkill as { propKey?: string }).propKey)?.label ?? 'Prop') + ' Up'
      : heroSkill.kind === 'winner'
      ? hero.winnerMode && hero.winnerMode.eventsRemaining > 0
        ? `Winner ×${hero.winnerMode.eventsRemaining}`
        : 'Winner'
      : (HERO_SKILL_LABELS[heroSkill.kind] ?? heroSkill.kind)
    : null;
  const chip3 = teamSkill ? (TEAM_SKILL_LABELS[teamSkill.kind] ?? teamSkill.kind) : null;
  const chips = [chip0, chip1, chip2, chip3].filter(Boolean) as string[];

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
        {/* OState: text for Busy/Tired/Ready/Idle; button for Go Base / Cancel */}
        {oState !== 'Idle'
          ? <span className='hero-card__ostate'>{oState}</span>
          : hero.returningHome
          ? <button className='hero-card__inline-btn' onClick={(e) => { e.stopPropagation(); onCancelSendHome(hero.id); }}>Cancel</button>
          : canSendHome
          ? <button className='hero-card__inline-btn' onClick={(e) => { e.stopPropagation(); onSendHome(hero.id); }}>Go Base</button>
          : <span className='hero-card__ostate'>Idle</span>
        }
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
          {chips.length > 0 && (
            <div className='hero-card__skills'>
              {chips.map((label) => (
                <span key={label} className='hero-card__skill-chip'>{label}</span>
              ))}
            </div>
          )}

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
            <div>
              <span className='hero-card__meta-label'>Speed</span>
              <span>{hero.speed}</span>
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
            <div className='hero-card__description-row'>
              <span className='hero-card__role'>{roleLabel}</span>
              <p className='hero-card__description'>{description}</p>
            </div>
          )}
        </>
      )}
    </article>
  );
}
