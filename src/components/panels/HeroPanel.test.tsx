// =============================================================================
// components/panels/HeroPanel.test.tsx — renders a HeroCard per hero and
// passes through selection state correctly.
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HeroPanel } from './HeroPanel';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import type { Hero } from '../../types';

const propDefs = CONFIG.props.map((p) => ({
  key: p.key,
  label: p.label,
  max: p.max,
  color: p.color,
}));

const hero1: Hero = { ...structuredClone(BOOT.game.state.heroes.entities['hero-1']), status: 'idle' };
const hero2: Hero = { ...structuredClone(BOOT.game.state.heroes.entities['hero-2']), status: 'working' };

const baseProps = {
  heroes: [hero1, hero2],
  selectedHeroId: null,
  heroOStates: { [hero1.id]: 'Ready', [hero2.id]: 'Busy' },
  heroLocationLabels: { [hero1.id]: 'Base', [hero2.id]: 'On the Road' },
  heroRoleLabels: { [hero1.id]: 'Operator', [hero2.id]: 'Talker' },
  heroDescriptions: { [hero1.id]: 'Field agent.', [hero2.id]: 'Negotiator.' },
  lossStatusLabels: { [hero1.id]: null, [hero2.id]: null },
  isHeroAtBase: () => true,
  propDefs,
  onSelectHero: vi.fn(),
  onSendHome: vi.fn(),
  onCancelSendHome: vi.fn(),
  onSpendLevelPoint: vi.fn(),
};

describe('HeroPanel', () => {
  it('renders a card for each hero', () => {
    render(<HeroPanel {...baseProps} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`hero-card-${hero2.id}`)).toBeInTheDocument();
  });

  it('selected hero card gets the highlight class; others do not', () => {
    render(<HeroPanel {...baseProps} selectedHeroId={hero1.id} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`).className).toContain('hero-card--selected');
    expect(screen.getByTestId(`hero-card-${hero2.id}`).className).not.toContain('hero-card--selected');
  });

  it('passes oState through to each card', () => {
    render(<HeroPanel {...baseProps} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`)).toHaveTextContent('Ready');
    expect(screen.getByTestId(`hero-card-${hero2.id}`)).toHaveTextContent('Busy');
  });
});
