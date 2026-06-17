// =============================================================================
// components/map/SlotMarker.test.tsx - step 4/5: full lifecycle rendering.
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SlotMarker } from './SlotMarker';
import { TILE_SIZE, type MapGeometry } from './layout';
import { BOOT } from '../../store/bootstrap';
import { CONFIG } from '../../config';
import type { EventOccupancy } from '../../engine';
import type { GameEvent, MapSlot } from '../../types';

const geom: MapGeometry = {
  size: BOOT.game.state.map.size,
  eventSize: CONFIG.map.eventSize,
  tileSize: TILE_SIZE,
};

const eventSlot: MapSlot = BOOT.game.state.map.slots.find((s) => s.id === 6)!;
const baseEvent: GameEvent = structuredClone(BOOT.game.state.events.entities[1]);

const EMPTY_OCC: EventOccupancy = { event: null, countdownKind: null, countdownTicks: null };

function renderSlot(occupancy: EventOccupancy, difficultyLabel: string | null = null) {
  return render(
    <SlotMarker
      slot={eventSlot}
      geom={geom}
      selected={false}
      onClick={vi.fn()}
      occupancy={occupancy}
      difficultyLabel={difficultyLabel}
    />,
  );
}

describe('SlotMarker lifecycle', () => {
  it('empty: slot renders with no event body', () => {
    renderSlot(EMPTY_OCC);
    expect(screen.getByTestId(`slot-${eventSlot.id}`)).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('active: title + deadline countdown', () => {
    const event = { ...baseEvent, status: 'active' as const };
    renderSlot({ event, countdownKind: 'deadline', countdownTicks: 12 });
    expect(screen.getByText(event.title)).toBeInTheDocument();
    expect(screen.getByText(/expires in 12/)).toBeInTheDocument();
  });

  it('in_progress, slots full: title + work countdown (difficulty not shown on slot)', () => {
    const event = { ...baseEvent, status: 'in_progress' as const, assignedHeroIds: ['hero-1'] };
    renderSlot({ event, countdownKind: 'work', countdownTicks: 1 }, 'Easy');
    expect(screen.getByText(event.title)).toBeInTheDocument();
    expect(screen.queryByText('Easy')).not.toBeInTheDocument();
    expect(screen.getByText(/working, 1 left/)).toBeInTheDocument();
  });

  it('in_progress, slots not full: "waiting N" span, no countdown', () => {
    const event = { ...baseEvent, status: 'in_progress' as const, heroSlotsRequired: 2, assignedHeroIds: ['hero-1'] };
    renderSlot({ event, countdownKind: null, countdownTicks: null });
    expect(screen.getByText(/waiting 1/)).toBeInTheDocument();
  });

  it('resolved_won: title + dismiss countdown (no WON badge, no xp detail)', () => {
    const event = {
      ...baseEvent,
      status: 'resolved_won' as const,
      completedTick: 5,
      result: { won: true, winProbability: 0.9, coverage: 0.9, xpAwarded: 14, lossStatusApplied: {} },
    };
    renderSlot({ event, countdownKind: 'dismiss', countdownTicks: 3 });
    expect(screen.getByText(event.title)).toBeInTheDocument();
    expect(screen.queryByText('WON')).not.toBeInTheDocument();
    expect(screen.getByText(/clears in 3/)).toBeInTheDocument();
    expect(screen.queryByText(/xp/)).not.toBeInTheDocument();
  });

  it('resolved_lost: title + dismiss countdown (no LOST badge, no lossStatus detail)', () => {
    const event = {
      ...baseEvent,
      status: 'resolved_lost' as const,
      completedTick: 5,
      result: { won: false, winProbability: 0.2, coverage: 0.2, xpAwarded: 0, lossStatusApplied: { 'hero-1': 'tired' } },
    };
    renderSlot({ event, countdownKind: 'dismiss', countdownTicks: 2 });
    expect(screen.getByText(event.title)).toBeInTheDocument();
    expect(screen.queryByText('LOST')).not.toBeInTheDocument();
    expect(screen.getByText(/clears in 2/)).toBeInTheDocument();
    expect(screen.queryByText('Tired')).not.toBeInTheDocument();
  });
});
