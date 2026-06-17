// =============================================================================
// components/panels/HeroPanel.test.tsx - step 4: per-hero canAssign/
// canSendHome derivation (HeroCard's own rendering is covered separately).
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { HeroPanel } from './HeroPanel';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import type { Hero } from '../../types';

const propDefs = CONFIG.props.map((p) => ({
  key: p.key,
  label: p.label,
  max: p.max,
}));

const hero1: Hero = {
  ...structuredClone(BOOT.game.state.heroes.entities['hero-1']),
  status: 'idle',
};
const hero2: Hero = {
  ...structuredClone(BOOT.game.state.heroes.entities['hero-2']),
  status: 'working',
};

function getButtons(heroId: string) {
  const card = screen.getByTestId(`hero-card-${heroId}`);
  return {
    assign: within(card).getByRole('button', { name: 'Assign' }),
    sendHome: within(card).getByRole('button', { name: 'Go Base' }),
  };
}

describe('HeroPanel — canAssign/canSendHome derivation', () => {
  it('idle hero: canAssign follows selectedEventHasOpenSlot; canSendHome follows isHeroAtBase', () => {
    render(
      <HeroPanel
        heroes={[hero1]}
        selectedHeroId={hero1.id}
        selectedEventHasOpenSlot={true}
        isHeroAtBase={() => false}
        lossStatusLabels={{}}
        propDefs={propDefs}
        onSelectHero={vi.fn()}
        onAssign={vi.fn()}
        onSendHome={vi.fn()}
        onCancelSendHome={vi.fn()}
        onSpendLevelPoint={vi.fn()}
      />,
    );
    const { assign, sendHome } = getButtons(hero1.id);
    expect(assign).toBeEnabled(); // idle + open slot
    expect(sendHome).toBeEnabled(); // idle + not at base
  });

  it('idle hero at base: canSendHome is false (engine no-ops sendHome when already home)', () => {
    render(
      <HeroPanel
        heroes={[hero1]}
        selectedHeroId={hero1.id}
        selectedEventHasOpenSlot={false}
        isHeroAtBase={() => true}
        lossStatusLabels={{}}
        propDefs={propDefs}
        onSelectHero={vi.fn()}
        onAssign={vi.fn()}
        onSendHome={vi.fn()}
        onCancelSendHome={vi.fn()}
        onSpendLevelPoint={vi.fn()}
      />,
    );
    const { assign, sendHome } = getButtons(hero1.id);
    expect(assign).toBeDisabled(); // no open slot selected
    expect(sendHome).toBeDisabled(); // already at base
  });

  it('non-idle hero: both actions disabled regardless of other flags', () => {
    render(
      <HeroPanel
        heroes={[hero2]}
        selectedHeroId={hero2.id}
        selectedEventHasOpenSlot={true}
        isHeroAtBase={() => false}
        lossStatusLabels={{}}
        propDefs={propDefs}
        onSelectHero={vi.fn()}
        onAssign={vi.fn()}
        onSendHome={vi.fn()}
        onCancelSendHome={vi.fn()}
        onSpendLevelPoint={vi.fn()}
      />,
    );
    const { assign, sendHome } = getButtons(hero2.id);
    expect(assign).toBeDisabled();
    expect(sendHome).toBeDisabled();
  });
});
