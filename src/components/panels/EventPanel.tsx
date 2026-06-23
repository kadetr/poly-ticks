// =============================================================================
// components/panels/EventPanel.tsx — accordion list of all on-map events.
//
// "On-map" = active, in_progress, or resolved within the dismiss window.
// One event expanded at a time; clicking a collapsed row expands it and
// collapses the previously-expanded one (driven by selectedSlotId from ui
// state, so map clicks and panel clicks stay in sync).
// =============================================================================

import type { GameEvent, Hero, HeroId, HeroProps, SlotId } from '../../types';
import type { EventOccupancy } from '../../engine';
import type { RadarAxisDef } from '../shared';
import { CountdownPill } from '../shared';
import { EventCard } from './EventCard';

export type EventColorVariant =
  | 'active'
  | 'travelling'
  | 'working'
  | 'won'
  | 'lost';

export interface VisibleEventEntry {
  slotId: SlotId;
  event: GameEvent;
  occupancy: EventOccupancy;
  difficultyLabel: string | null;
  colorVariant: EventColorVariant;
}

export interface EventPanelProps {
  visibleEvents: VisibleEventEntry[];
  selectedSlotId: SlotId | null;
  assignedHeroes: Hero[];
  assignableHeroes: Hero[];
  assignablePreviewDifficulty: Record<HeroId, string | null>;
  lossStatusEntries: { heroName: string; label: string }[];
  propDefs: RadarAxisDef[];
  combinedEffectiveProps: HeroProps | null;
  radarSightActive?: boolean;
  onSelectEvent: (slotId: SlotId) => void;
  onAssign: (heroId: HeroId) => void;
  onUnassign: (heroId: HeroId) => void;
  onSendHome: (heroId: HeroId) => void;
  onCancelSendHome: (heroId: HeroId) => void;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  in_progress: 'In Progress',
  resolved_won: 'Won',
  resolved_lost: 'Lost',
};

export function EventPanel({
  visibleEvents,
  selectedSlotId,
  assignedHeroes,
  assignableHeroes,
  assignablePreviewDifficulty,
  lossStatusEntries,
  propDefs,
  combinedEffectiveProps,
  radarSightActive = false,
  onSelectEvent,
  onAssign,
  onUnassign,
  onSendHome,
  onCancelSendHome,
}: EventPanelProps) {
  if (visibleEvents.length === 0) {
    return (
      <section className='event-panel' data-testid='event-panel'>
        <p className='event-panel__placeholder'>No events on the map.</p>
      </section>
    );
  }

  return (
    <section className='event-panel' data-testid='event-panel'>
      {visibleEvents.map(
        ({ slotId, event, occupancy, difficultyLabel, colorVariant }) => {
          const expanded = slotId === selectedSlotId;
          return (
            <article
              key={slotId}
              className={`event-item event-item--${colorVariant}${expanded ? ' event-item--expanded' : ''}`}
              onClick={() => onSelectEvent(slotId)}
            >
              <header className='event-item__header'>
                <span className='event-item__title'>{event.title}</span>
                {/* <span className="event-item__status">
                {STATUS_LABELS[event.status] ?? event.status}
              </span> */}
                <CountdownPill
                  kind={occupancy.countdownKind}
                  ticks={occupancy.countdownTicks}
                />
              </header>

              {expanded && (
                <div
                  className='event-item__detail'
                  onClick={(e) => e.stopPropagation()}
                >
                  <EventCard
                    event={event}
                    occupancy={occupancy}
                    difficultyLabel={difficultyLabel}
                    assignedHeroes={assignedHeroes}
                    assignableHeroes={assignableHeroes}
                    assignablePreviewDifficulty={assignablePreviewDifficulty}
                    lossStatusEntries={lossStatusEntries}
                    propDefs={propDefs}
                    combinedEffectiveProps={combinedEffectiveProps}
                    radarSightActive={radarSightActive}
                    onAssign={onAssign}
                    onUnassign={onUnassign}
                    onSendHome={onSendHome}
                    onCancelSendHome={onCancelSendHome}
                    showHeader={false}
                  />
                </div>
              )}
            </article>
          );
        },
      )}
    </section>
  );
}
