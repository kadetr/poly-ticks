// =============================================================================
// components/panels/HeroPanel.tsx — list of HeroCards.
//
// Container passes whole-roster data; per-hero enablement is derived here
// from already-resolved flags (not re-deriving engine logic, just simple
// boolean combination):
//   canAssign   = hero.status === 'idle' && selectedEventHasOpenSlot
//   canSendHome = hero.status === 'idle' && !isHeroAtBase(hero.id)
// =============================================================================

import type { Hero, HeroId, PropKey } from '../../types';
import type { RadarAxisDef } from '../shared';
import { HeroCard } from './HeroCard';

export interface HeroPanelProps {
  heroes: Hero[];
  selectedHeroId: HeroId | null;
  selectedEventHasOpenSlot: boolean;
  isHeroAtBase: (heroId: HeroId) => boolean;
  lossStatusLabels: Record<HeroId, string | null>;
  propDefs: RadarAxisDef[];
  onSelectHero: (heroId: HeroId) => void;
  onAssign: (heroId: HeroId) => void;
  onSendHome: (heroId: HeroId) => void;
  onCancelSendHome: (heroId: HeroId) => void;
  onSpendLevelPoint: (heroId: HeroId, propKey: PropKey) => void;
}

export function HeroPanel({
  heroes,
  selectedHeroId,
  selectedEventHasOpenSlot,
  isHeroAtBase,
  lossStatusLabels,
  propDefs,
  onSelectHero,
  onAssign,
  onSendHome,
  onCancelSendHome,
  onSpendLevelPoint,
}: HeroPanelProps) {
  return (
    <section className="hero-panel" data-testid="hero-panel">
      {heroes.map((hero) => (
        <HeroCard
          key={hero.id}
          hero={hero}
          selected={selectedHeroId === hero.id}
          canAssign={hero.status === 'idle' && selectedEventHasOpenSlot}
          canSendHome={hero.status === 'idle' && !isHeroAtBase(hero.id) && hero.assignedEventId === null && !hero.returningHome}
          lossStatusLabel={lossStatusLabels[hero.id] ?? null}
          propDefs={propDefs}
          onSelect={onSelectHero}
          onAssign={onAssign}
          onSendHome={onSendHome}
          onCancelSendHome={onCancelSendHome}
          onSpendLevelPoint={onSpendLevelPoint}
        />
      ))}
    </section>
  );
}
