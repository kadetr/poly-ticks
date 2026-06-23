// =============================================================================
// components/panels/HeroCard.test.tsx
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
  color: p.color,
}));

const baseProps = {
  hero: hero1,
  selected: true,
  oState: 'Idle',
  locationLabel: 'Base',
  roleLabel: 'Operator',
  description: 'A seasoned field agent.',
  lossStatusLabel: null,
  canSendHome: false,
  propDefs,
  onSelect: vi.fn(),
  onSendHome: vi.fn(),
  onCancelSendHome: vi.fn(),
  onSpendLevelPoint: vi.fn(),
};

describe('HeroCard', () => {
  it('collapsed (selected=false): shows name, oState, level and bars; hides meta and props', () => {
    render(<HeroCard {...baseProps} selected={false} />);
    expect(screen.getByText(hero1.name)).toBeInTheDocument();
    expect(screen.getByText('Idle')).toBeInTheDocument();
    expect(screen.getByText(`Lv ${hero1.level}`)).toBeInTheDocument();
    expect(screen.getByTitle(`stamina ${hero1.stamina}/${hero1.maxStamina}`)).toBeInTheDocument();
    expect(screen.getByTitle(`xp ${hero1.xp}/${hero1.xpToNextLevel}`)).toBeInTheDocument();
    expect(screen.queryByText('Action')).not.toBeInTheDocument();
    expect(screen.queryByText('Location')).not.toBeInTheDocument();
  });

  it('expanded (selected=true): shows name, oState, level, meta, props, role+description at bottom', () => {
    render(<HeroCard {...baseProps} selected={true} />);
    expect(screen.getByText(hero1.name)).toBeInTheDocument();
    // 'Idle' appears in both oState and Action value
    expect(screen.getAllByText('Idle').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(`Lv ${hero1.level}`)).toBeInTheDocument();
    expect(screen.getByText('Action')).toBeInTheDocument();
    expect(screen.getByText('Mood')).toBeInTheDocument();
    expect(screen.getByText('Location')).toBeInTheDocument();
    expect(screen.getByText('Base')).toBeInTheDocument();
    // Role and description shown together at the bottom
    expect(screen.getByText('Operator')).toBeInTheDocument();
    expect(screen.getByText('A seasoned field agent.')).toBeInTheDocument();
  });

  it('selected state adds the highlight class', () => {
    const { rerender } = render(<HeroCard {...baseProps} selected={false} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`).className).not.toContain('hero-card--selected');
    rerender(<HeroCard {...baseProps} selected={true} />);
    expect(screen.getByTestId(`hero-card-${hero1.id}`).className).toContain('hero-card--selected');
  });

  it('expanded: Mood shows lossStatusLabel when present', () => {
    render(<HeroCard {...baseProps} selected={true} lossStatusLabel='Exposed' />);
    expect(screen.getByText('Exposed')).toBeInTheDocument();
  });

  it('expanded: Mood shows "Immune" when lossStatusShield=true and no active lossStatus', () => {
    render(<HeroCard {...baseProps} selected={true} hero={{ ...hero1, lossStatusShield: true }} />);
    expect(screen.getByText('Immune')).toBeInTheDocument();
  });

  it('collapsed oState=Idle + canSendHome: shows Go Base button that dispatches onSendHome', () => {
    const onSendHome = vi.fn();
    const onSelect = vi.fn();
    render(<HeroCard {...baseProps} selected={false} oState='Idle' canSendHome={true} onSendHome={onSendHome} onSelect={onSelect} />);
    const btn = screen.getByRole('button', { name: 'Go Base' });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onSendHome).toHaveBeenCalledWith(hero1.id);
    expect(onSelect).not.toHaveBeenCalled(); // doesn't bubble
  });

  it('collapsed oState=Idle + returningHome: shows Cancel button that dispatches onCancelSendHome', () => {
    const onCancelSendHome = vi.fn();
    render(<HeroCard {...baseProps} selected={false} oState='Idle' hero={{ ...hero1, returningHome: true }} onCancelSendHome={onCancelSendHome} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancelSendHome).toHaveBeenCalledWith(hero1.id);
  });

  it('collapsed oState=Idle + not canSendHome + not returningHome: shows "Idle" text', () => {
    render(<HeroCard {...baseProps} selected={false} oState='Idle' canSendHome={false} />);
    expect(screen.getByText('Idle')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Go Base' })).not.toBeInTheDocument();
  });

  it('collapsed oState=Busy/Tired/Ready: shows text, no buttons', () => {
    for (const state of ['Busy', 'Tired', 'Ready'] as const) {
      const { unmount } = render(<HeroCard {...baseProps} selected={false} oState={state} />);
      expect(screen.getByText(state)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Go Base' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('clicking the card selects the hero', () => {
    const onSelect = vi.fn();
    render(<HeroCard {...baseProps} onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId(`hero-card-${hero1.id}`));
    expect(onSelect).toHaveBeenCalledWith(hero1.id);
  });

  it("expanded: renders a PropSpendBar row per propDef with the hero's current value", () => {
    render(<HeroCard {...baseProps} selected={true} />);
    for (const def of propDefs) {
      expect(screen.getByTitle(`${def.label} ${hero1.props[def.key]}/${def.max}`)).toBeInTheDocument();
      expect(screen.getByText(def.label, { exact: false })).toBeInTheDocument();
    }
  });

  it('expanded: shows "Available Points" only when unspentLevelPoints > 0', () => {
    const { rerender } = render(<HeroCard {...baseProps} hero={{ ...hero1, unspentLevelPoints: 0 }} />);
    expect(screen.queryByText('Available Points')).not.toBeInTheDocument();
    rerender(<HeroCard {...baseProps} hero={{ ...hero1, unspentLevelPoints: 3 }} />);
    expect(screen.getByText('Available Points')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('collapsed: AP indicator shown only when unspentLevelPoints > 0', () => {
    const { rerender } = render(<HeroCard {...baseProps} selected={false} hero={{ ...hero1, unspentLevelPoints: 0 }} />);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    rerender(<HeroCard {...baseProps} selected={false} hero={{ ...hero1, unspentLevelPoints: 2 }} />);
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('no unspentLevelPoints: every "+" is present but disabled', () => {
    render(<HeroCard {...baseProps} hero={{ ...hero1, unspentLevelPoints: 0 }} />);
    const buttons = screen.getAllByRole('button', { name: /Spend level point/ });
    expect(buttons).toHaveLength(propDefs.length);
    for (const b of buttons) expect(b).toBeDisabled();
  });

  it('unspentLevelPoints > 0: clicking a "+" dispatches onSpendLevelPoint(heroId, propKey) without selecting the card', () => {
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
    const btn = screen.getByRole('button', { name: `Spend level point on ${influenceDef.label}` });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onSpendLevelPoint).toHaveBeenCalledWith(hero1.id, 'influence');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a maxed-out prop has a disabled "+" even with unspent points; others stay enabled', () => {
    const maxedHero = {
      ...hero1,
      unspentLevelPoints: 1,
      props: { ...hero1.props, influence: propDefs.find((d) => d.key === 'influence')!.max },
    };
    render(<HeroCard {...baseProps} hero={maxedHero} />);
    expect(screen.getByRole('button', { name: /Spend level point on Influence/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Spend level point on Courage/ })).toBeEnabled();
  });
});
