// =============================================================================
// components/panels/HeroPanel.tsx — list of HeroCards (display only).
// Hero actions (assign/unassign/go base) are managed in EventPanel.
// =============================================================================

import type { Hero, HeroId, PropKey } from '../../types';
import type { RadarAxisDef } from '../shared';
import { HeroCard } from './HeroCard';

export interface HeroPanelProps {
  heroes: Hero[];
  selectedHeroId: HeroId | null;
  heroOStates: Record<HeroId, string>;
  heroLocationLabels: Record<HeroId, string>;
  heroRoleLabels: Record<HeroId, string>;
  heroDescriptions: Record<HeroId, string>;
  lossStatusLabels: Record<HeroId, string | null>;
  propDefs: RadarAxisDef[];
  onSelectHero: (heroId: HeroId) => void;
  onSpendLevelPoint: (heroId: HeroId, propKey: PropKey) => void;
}

export function HeroPanel({
  heroes,
  selectedHeroId,
  heroOStates,
  heroLocationLabels,
  heroRoleLabels,
  heroDescriptions,
  lossStatusLabels,
  propDefs,
  onSelectHero,
  onSpendLevelPoint,
}: HeroPanelProps) {
  return (
    <section className="hero-panel" data-testid="hero-panel">
      {heroes.map((hero) => (
        <HeroCard
          key={hero.id}
          hero={hero}
          selected={selectedHeroId === hero.id}
          oState={heroOStates[hero.id] ?? 'Idle'}
          locationLabel={heroLocationLabels[hero.id] ?? ''}
          roleLabel={heroRoleLabels[hero.id] ?? hero.role}
          description={heroDescriptions[hero.id] ?? ''}
          lossStatusLabel={lossStatusLabels[hero.id] ?? null}
          propDefs={propDefs}
          onSelect={onSelectHero}
          onSpendLevelPoint={onSpendLevelPoint}
        />
      ))}
    </section>
  );
}
