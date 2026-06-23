// =============================================================================
// components/panels/EventCard.test.tsx - step 4/5.
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EventCard } from './EventCard';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import { getCombinedEffectiveProps, type EventOccupancy } from '../../engine';
import type { GameEvent } from '../../types';

const baseEvent: GameEvent = structuredClone(BOOT.game.state.events.entities[1]);
const hero1 = structuredClone(BOOT.game.state.heroes.entities['hero-1']);
const hero2 = structuredClone(BOOT.game.state.heroes.entities['hero-2']);

const NO_COUNTDOWN: EventOccupancy['countdownKind'] = null;

const propDefs = CONFIG.props.map((p) => ({ key: p.key, label: p.label, max: p.max }));
const noop = vi.fn();
const defaultProps = { onAssign: noop, onUnassign: noop, onSendHome: noop, onCancelSendHome: noop };

describe('EventCard', () => {
  it('placeholder when nothing selected', () => {
    render(
      <EventCard
        event={null}
        occupancy={{ event: null, countdownKind: null, countdownTicks: null }}
        difficultyLabel={null}
        assignedHeroes={[]}
        assignableHeroes={[]}
        lossStatusEntries={[]}
        propDefs={propDefs}
        combinedEffectiveProps={null}
        assignablePreviewDifficulty={{}}
        {...defaultProps}
      />,
    );
    expect(screen.getByText(/Select an event slot/)).toBeInTheDocument();
  });

  it('shows tasks, Turns/Energy as section stats, hides raw requirements and radar before resolution', () => {
    render(
      <EventCard
        event={baseEvent}
        occupancy={{ event: baseEvent, countdownKind: 'deadline', countdownTicks: 12 }}
        difficultyLabel={null}
        assignedHeroes={[]}
        assignableHeroes={[hero1]}
        lossStatusEntries={[]}
        propDefs={propDefs}
        combinedEffectiveProps={null}
        assignablePreviewDifficulty={{}}
        {...defaultProps}
      />,
    );
    for (const task of baseEvent.tasks) {
      expect(screen.getByText(task.text)).toBeInTheDocument();
    }
    // Section labels and stat values are separate elements now
    expect(screen.getByText('Turns')).toBeInTheDocument();
    expect(screen.getAllByText(String(baseEvent.ticksRequired)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Energy')).toBeInTheDocument();
    expect(screen.getAllByText(String(baseEvent.staminaCost)).length).toBeGreaterThanOrEqual(1);
    // requirement prop keys/values must never appear as text before resolution
    expect(screen.queryByText(/influence/i)).not.toBeInTheDocument();
    // radar must not appear before resolution
    expect(screen.queryByTestId('radar-chart')).not.toBeInTheDocument();
  });

  it('active with open slot: lists assignable heroes, Assign dispatches with heroId', () => {
    const onAssign = vi.fn();
    render(
      <EventCard
        event={baseEvent}
        occupancy={{ event: baseEvent, countdownKind: 'deadline', countdownTicks: 12 }}
        difficultyLabel={null}
        assignedHeroes={[]}
        assignableHeroes={[hero1, hero2]}
        lossStatusEntries={[]}
        propDefs={propDefs}
        combinedEffectiveProps={null}
        assignablePreviewDifficulty={{ [hero1.id]: 'Easy', [hero2.id]: 'Hard' }}
        onAssign={onAssign}
        onUnassign={noop}
        onSendHome={noop}
        onCancelSendHome={noop}
      />,
    );
    // assignable names appear in the assign list
    const assignList = screen.getAllByText(hero1.name);
    expect(assignList.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Easy')).toBeInTheDocument();
    expect(screen.getByText('Hard')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Assign' });
    fireEvent.click(buttons[0]);
    expect(onAssign).toHaveBeenCalledWith(hero1.id);
  });

  it('2-hero event, 1/2 assigned: hero token shows filled slot, keeps assignable list, no radar', () => {
    const event: GameEvent = { ...baseEvent, status: 'in_progress', heroSlotsRequired: 2, assignedHeroIds: ['hero-1'] };
    render(
      <EventCard
        event={event}
        occupancy={{ event, countdownKind: NO_COUNTDOWN, countdownTicks: null }}
        difficultyLabel="Medium"
        assignedHeroes={[hero1]}
        assignableHeroes={[hero2]}
        lossStatusEntries={[]}
        propDefs={propDefs}
        combinedEffectiveProps={getCombinedEffectiveProps(CONFIG, [hero1])}
        assignablePreviewDifficulty={{}}
        {...defaultProps}
      />,
    );
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign' })).toBeInTheDocument();
    expect(screen.queryByTestId('radar-chart')).not.toBeInTheDocument();
  });

  it('resolved_won: shows WIN verdict + per-hero XP row + radar, no assign section', () => {
    const event: GameEvent = {
      ...baseEvent,
      status: 'resolved_won',
      completedTick: 5,
      result: { won: true, winProbability: 0.9, coverage: 0.9, xpAwarded: 14, lossStatusApplied: {} },
    };
    render(
      <EventCard
        event={event}
        occupancy={{ event, countdownKind: 'dismiss', countdownTicks: 3 }}
        difficultyLabel={null}
        assignedHeroes={[hero1]}
        assignableHeroes={[hero2]}
        lossStatusEntries={[]}
        propDefs={propDefs}
        combinedEffectiveProps={getCombinedEffectiveProps(CONFIG, [hero1])}
        assignablePreviewDifficulty={{}}
        {...defaultProps}
      />,
    );
    expect(screen.getByText('WIN')).toBeInTheDocument();
    expect(screen.getByText('+14 XP')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument();

    // radar now visible — requirements revealed, plotted against combined props
    const radar = screen.getByTestId('radar-chart');
    expect(radar).toBeInTheDocument();
    for (const def of propDefs) {
      const combined = getCombinedEffectiveProps(CONFIG, [hero1])!;
      const axis = screen.getByTestId(`radar-axis-${def.key}`);
      expect(axis.textContent).toContain(`${combined[def.key]}/${event.requirements[def.key]}`);
    }
  });

  it('resolved_lost: shows LOSS verdict + per-hero loss status + radar', () => {
    const event: GameEvent = {
      ...baseEvent,
      status: 'resolved_lost',
      completedTick: 5,
      result: { won: false, winProbability: 0.2, coverage: 0.2, xpAwarded: 0, lossStatusApplied: { 'hero-1': 'tired' } },
    };
    render(
      <EventCard
        event={event}
        occupancy={{ event, countdownKind: 'dismiss', countdownTicks: 2 }}
        difficultyLabel={null}
        assignedHeroes={[hero1]}
        assignableHeroes={[]}
        lossStatusEntries={[{ heroName: hero1.name, label: 'Tired' }]}
        propDefs={propDefs}
        combinedEffectiveProps={null}
        assignablePreviewDifficulty={{}}
        {...defaultProps}
      />,
    );
    expect(screen.getByText('LOSS')).toBeInTheDocument();
    // hero name and loss status are separate elements in the per-hero result row
    expect(screen.getAllByText(hero1.name).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Tired')).toBeInTheDocument();

    // combined === null -> requirements-only polygon, axis shows "need N"
    expect(screen.getByTestId('radar-chart')).toBeInTheDocument();
    const axis = screen.getByTestId(`radar-axis-${propDefs[0].key}`);
    expect(axis.textContent).toContain(`need ${event.requirements[propDefs[0].key]}`);
  });
});
