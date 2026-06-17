// =============================================================================
// components/panels/HeroCard.test.tsx - step 4.
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HeroCard } from './HeroCard';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';

const hero1 = structuredClone(BOOT.game.state.heroes.entities['hero-1']);
const propDefs = CONFIG.props.map((p) => ({
  key: p.key,
  label: p.label,
  max: p.max,
}));

const baseProps = {
  hero: hero1,
  selected: true,
  canAssign: false,
  canSendHome: false,
  lossStatusLabel: null,
  propDefs,
  onSelect: vi.fn(),
  onAssign: vi.fn(),
  onSendHome: vi.fn(),
  onCancelSendHome: vi.fn(),
  onSpendLevelPoint: vi.fn(),
};

describe('HeroCard', () => {
  it('always shows full details — header row (name, role, status/loss-status, level), bars, props and actions regardless of selected state', () => {
    render(
      <HeroCard {...baseProps} selected={false} lossStatusLabel='Tired' />,
    );
    expect(screen.getByText(hero1.name)).toBeInTheDocument();
    expect(screen.getByText(hero1.role)).toBeInTheDocument();
    // loss-status replaces status in the header when present
    expect(screen.queryByText(hero1.status)).not.toBeInTheDocument();
    expect(screen.getByText('Tired')).toBeInTheDocument();
    expect(screen.getByText(`Lv ${hero1.level}`)).toBeInTheDocument();
    expect(
      screen.getByTitle(`stamina ${hero1.stamina}/${hero1.maxStamina}`),
    ).toBeInTheDocument();
    expect(
      screen.getByTitle(`xp ${hero1.xp}/${hero1.xpToNextLevel}`),
    ).toBeInTheDocument();
    expect(screen.getByText('Available Points')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument();
  });

  it('selected state adds the highlight class', () => {
    const { rerender } = render(<HeroCard {...baseProps} selected={false} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`).className).not.toContain(
      'hero-card--selected',
    );
    rerender(<HeroCard {...baseProps} selected={true} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`).className).toContain(
      'hero-card--selected',
    );
  });

  it('shows a warning badge for an active lossStatus', () => {
    render(<HeroCard {...baseProps} lossStatusLabel='Tired' />);
    expect(screen.getByText('Tired')).toBeInTheDocument();
  });

  it('Assign disabled when canAssign=false, enabled+dispatches when true', () => {
    const onAssign = vi.fn();
    const { rerender } = render(
      <HeroCard {...baseProps} onAssign={onAssign} />,
    );
    expect(screen.getByRole('button', { name: 'Assign' })).toBeDisabled();

    rerender(<HeroCard {...baseProps} canAssign onAssign={onAssign} />);
    const btn = screen.getByRole('button', { name: 'Assign' });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onAssign).toHaveBeenCalledWith(hero1.id);
  });

  it('Go Base disabled when canSendHome=false, enabled+dispatches when true', () => {
    const onSendHome = vi.fn();
    const { rerender } = render(
      <HeroCard {...baseProps} onSendHome={onSendHome} />,
    );
    expect(screen.getByRole('button', { name: 'Go Base' })).toBeDisabled();

    rerender(<HeroCard {...baseProps} canSendHome onSendHome={onSendHome} />);
    const btn = screen.getByRole('button', { name: 'Go Base' });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onSendHome).toHaveBeenCalledWith(hero1.id);
  });

  it('clicking the card (not a button) selects the hero', () => {
    const onSelect = vi.fn();
    render(<HeroCard {...baseProps} onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId(`hero-card-${hero1.id}`));
    expect(onSelect).toHaveBeenCalledWith(hero1.id);
  });

  it("renders a PropSpendBar row per propDef with the hero's current value", () => {
    render(<HeroCard {...baseProps} />);
    for (const def of propDefs) {
      // label + value/max are combined inside the bar: "Influence 20/80"
      expect(screen.getByTitle(`${def.label} ${hero1.props[def.key]}/${def.max}`)).toBeInTheDocument();
      expect(screen.getByText(def.label, { exact: false })).toBeInTheDocument();
    }
  });

  it('shows "Available Points" with the hero\'s unspentLevelPoints', () => {
    render(
      <HeroCard {...baseProps} hero={{ ...hero1, unspentLevelPoints: 3 }} />,
    );
    expect(screen.getByText('Available Points')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('no unspentLevelPoints: every "+" is present but disabled', () => {
    render(
      <HeroCard {...baseProps} hero={{ ...hero1, unspentLevelPoints: 0 }} />,
    );
    const buttons = screen.getAllByRole('button', {
      name: /Spend level point/,
    });
    expect(buttons).toHaveLength(propDefs.length);
    for (const b of buttons) expect(b).toBeDisabled();
  });

  it('unspentLevelPoints > 0: clicking a "+" dispatches onSpendLevelPoint(heroId, propKey), without selecting the card', () => {
    const onSpendLevelPoint = vi.fn();
    const onSelect = vi.fn();
    render(
      <HeroCard
        {...baseProps}
        hero={{ ...hero1, unspentLevelPoints: 1 }}
        onSpendLevelPoint={onSpendLevelPoint}
        onSelect={onSelect}
      />,
    );
    const influenceDef = propDefs.find((d) => d.key === 'influence')!;
    const btn = screen.getByRole('button', {
      name: `Spend level point on ${influenceDef.label}`,
    });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onSpendLevelPoint).toHaveBeenCalledWith(hero1.id, 'influence');
    expect(onSelect).not.toHaveBeenCalled(); // doesn't bubble into card selection
  });

  it('a maxed-out prop has a disabled "+" even with unspent points; others stay enabled', () => {
    const maxedHero = {
      ...hero1,
      unspentLevelPoints: 1,
      props: {
        ...hero1.props,
        influence: propDefs.find((d) => d.key === 'influence')!.max,
      },
    };
    render(<HeroCard {...baseProps} hero={maxedHero} />);
    expect(
      screen.getByRole('button', { name: /Spend level point on Influence/ }),
    ).toBeDisabled();
    // other props still spendable
    expect(
      screen.getByRole('button', { name: /Spend level point on Courage/ }),
    ).toBeEnabled();
  });
});
