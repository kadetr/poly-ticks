// =============================================================================
// components/map/SlotMarker.tsx — overlay element over a slot's block.
//
// Step 4/5: full per-slot lifecycle (§4.1). Presentational — occupancy and
// labels are pre-resolved by the container (App.tsx) via
// engine/selectors + difficultyLabel.
//
//   empty            -> slot.label (E1–E24, Center) — unchanged from step 2
//   active           -> slot.label (small, corner) + title + "expires in N"
//   in_progress      -> slot.label + title (+ difficulty if any assigned) +
//                        "working N left" OR "waiting N more"
//   resolved_won     -> slot.label + title + WON + "clears in N"
//   resolved_lost    -> slot.label + title + LOST + "clears in N"
//
// Detailed resolution info (xp, lossStatus) is EventCard-only now — the slot
// shows just the win/lose badge + title + dismiss countdown, distinguished
// visually by a status-tinted background (map.css).
//
// 'expired' is not a persistent display state (getEventOccupancy excludes
// it — the slot frees immediately; step 6's listener handles the transient
// "missed" cue), so it falls through to empty here, same as no event.
// =============================================================================

import { memo, type ReactElement } from 'react';
import type { MapSlot } from '../../types';
import type { EventOccupancy } from '../../engine';
import { CountdownPill } from '../shared';
import { slotRect, type MapGeometry } from './layout';

interface SlotMarkerProps {
  slot: MapSlot;
  geom: MapGeometry;
  selected: boolean;
  onClick: (slotId: number) => void;
  occupancy: EventOccupancy;
  difficultyLabel: string | null;
}

function SlotMarkerImpl({
  slot,
  geom,
  selected,
  onClick,
  occupancy,
}: SlotMarkerProps) {
  const r = slotRect(geom, slot);
  const event = occupancy.event;

  let body: ReactElement;

  if (
    !event ||
    !(
      event.status === 'active' ||
      event.status === 'in_progress' ||
      event.status === 'resolved_won' ||
      event.status === 'resolved_lost'
    )
  ) {
    body = <span className='slot__label'></span>;
  } else {
    const won = event.status === 'resolved_won';
    const lost = event.status === 'resolved_lost';
    const waiting = event.heroSlotsRequired - event.assignedHeroIds.length;

    body = (
      <>
        {/* <span className='slot__id'>{slot.label}</span> */}
        <span className='slot__title'>{event.title}</span>

        {event.status === 'active' && (
          <CountdownPill
            kind={occupancy.countdownKind}
            ticks={occupancy.countdownTicks}
          />
        )}

        {event.status === 'in_progress' && (
          <>
            {/* {difficultyLabel && (
              <span className='slot__difficulty'>{difficultyLabel}</span>
            )} */}
            {occupancy.countdownKind === 'work' ? (
              <CountdownPill
                kind={occupancy.countdownKind}
                ticks={occupancy.countdownTicks}
              />
            ) : (
              waiting > 0 && (
                <span className='slot__countdown'>waiting {waiting}</span>
              )
            )}
          </>
        )}

        {(won || lost) && (
          <>
            {/* <span className={`slot__result slot__result--${won ? 'won' : 'lost'}`}>{won ? 'WON' : 'LOST'}</span> */}
            <CountdownPill
              kind={occupancy.countdownKind}
              ticks={occupancy.countdownTicks}
            />
          </>
        )}
      </>
    );
  }

  return (
    <div
      className={`slot slot--${slot.kind}${selected ? ' slot--selected' : ''}`}
      data-testid={`slot-${slot.id}`}
      data-kind={slot.kind}
      data-event-status={event?.status}
      style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
      onClick={() => onClick(slot.id)}
    >
      {body}
    </div>
  );
}

export const SlotMarker = memo(SlotMarkerImpl);
