// =============================================================================
// components/panels/EventCard.tsx — event detail card (wireframe redesign).
//
// Three distinct states drive the layout:
//   active/in_progress  — Tasks + Requirements (Turns/Energy + hero token
//                         slots) + assignable hero list
//   in_progress (full)  — same but no assign list; shows "Turns Left"
//   resolved_won/lost   — Tasks + Requirements + RadarChart + WIN/LOSS
//                         verdict + per-hero result rows with Go Base button
//
// The battlefield RadarChart is a POST-RESOLUTION reveal only.
// =============================================================================

import type { GameEvent, Hero, HeroId, HeroProps } from '../../types';
import type { EventOccupancy } from '../../engine';
import { RadarChart, type RadarAxisDef } from '../shared';
import './panels.css';

export interface EventCardProps {
  event: GameEvent | null;
  occupancy: EventOccupancy;
  difficultyLabel: string | null;
  assignedHeroes: Hero[];
  assignableHeroes: Hero[];
  assignablePreviewDifficulty: Record<HeroId, string | null>;
  lossStatusEntries: { heroName: string; label: string }[];
  propDefs: RadarAxisDef[];
  combinedEffectiveProps: HeroProps | null;
  radarSightActive?: boolean;
  onAssign: (heroId: HeroId) => void;
  onUnassign: (heroId: HeroId) => void;
  onSendHome: (heroId: HeroId) => void;
  onCancelSendHome: (heroId: HeroId) => void;
  /** When false, suppresses the title/status header row (used by EventPanel accordion). */
  showHeader?: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  in_progress: 'In Progress',
  resolved_won: 'Won',
  resolved_lost: 'Lost',
  expired: 'Expired',
};

export function EventCard({
  event,
  occupancy,
  difficultyLabel,
  assignedHeroes,
  assignableHeroes,
  assignablePreviewDifficulty,
  lossStatusEntries,
  propDefs,
  combinedEffectiveProps,
  radarSightActive = false,
  onAssign,
  onUnassign,
  onSendHome,
  onCancelSendHome,
  showHeader = true,
}: EventCardProps) {
  if (!event) {
    return (
      <section
        className='event-card event-card--empty'
        data-testid='event-card'
      >
        <p className='event-card__placeholder'>
          Select an event slot on the map to see its details.
        </p>
      </section>
    );
  }

  const canAssign =
    (event.status === 'active' || event.status === 'in_progress') &&
    event.assignedHeroIds.length < event.heroSlotsRequired;
  const resolved =
    event.status === 'resolved_won' || event.status === 'resolved_lost';
  const won = event.status === 'resolved_won';
  // Show remaining work turns when all heroes are present and working
  const isWorking =
    event.status === 'in_progress' && occupancy.countdownKind === 'work';
  const turnsLabel = isWorking ? 'Turns' : 'Turns';
  const turnsValue =
    isWorking && occupancy.countdownTicks != null
      ? occupancy.countdownTicks
      : event.ticksRequired;

  return (
    <section className='event-card' data-testid='event-card'>
      {/* ── Title ── */}
      {showHeader && (
        <div className='event-card__title-row'>
          <h3 className='event-card__title'>{event.title}</h3>
          {/* <span className='event-card__status-chip'>
            {STATUS_LABELS[event.status] ?? event.status}
          </span> */}
        </div>
      )}

      {/* ── Tasks ── */}
      <div className='event-card__section'>
        <p className='event-card__section-label'>Tasks</p>
        <ul className='event-card__tasks'>
          {event.tasks.map((t) => (
            <li key={t.id}>{t.text}</li>
          ))}
        </ul>
      </div>

      {/* ── Requirements ── */}
      <div className='event-card__section'>
        <p className='event-card__section-label'>Requirements</p>

        {/* Turns + Energy + Difficulty stats */}
        <div className='event-card__req-stats'>
          <div className='event-card__req-stat'>
            <span className='event-card__req-stat-label'>
              {turnsLabel}&nbsp;
            </span>
            <strong className='event-card__req-stat-value'>
              {!!won ? 0 : turnsValue}
            </strong>
          </div>
          <div className='event-card__req-stat'>
            <span className='event-card__req-stat-label'>Energy&nbsp;</span>
            <strong className='event-card__req-stat-value'>
              {event.staminaCost}
            </strong>
          </div>
          {difficultyLabel && (
            <div className='event-card__req-stat'>
              <span className='event-card__req-stat-label'>Difficulty</span>
              <strong className='event-card__req-stat-value event-card__req-stat-value--difficulty'>
                {difficultyLabel}
              </strong>
            </div>
          )}
        </div>

        {/* Hero rows — one per slot */}
        <div className='event-card__hero-rows'>
          {Array.from({ length: event.heroSlotsRequired }, (_, i) => {
            const hero = assignedHeroes[i];
            return (
              <div key={i} className='event-card__hero-row'>
                {hero ? (
                  <>
                    <span className='event-card__hero-row-name'>
                      {hero.name}
                    </span>
                    <span className='event-card__hero-row-status'>
                      {hero.status}
                    </span>
                    {hero.status === 'idle' && (
                      <button
                        className='btn btn--small btn--ghost'
                        onClick={() => onUnassign(hero.id)}
                      >
                        Unassign
                      </button>
                    )}
                  </>
                ) : (
                  <span className='event-card__hero-row-empty'>— empty —</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Radar Sight (always-on requirements reveal) ── */}
      {radarSightActive && !resolved && (
        <div className='event-card__radar-wrap'>
          <RadarChart
            axes={propDefs}
            requirements={event.requirements}
            combined={null}
          />
        </div>
      )}

      {/* ── Result (resolved only) ── */}
      {resolved && event.result && (
        <div className='event-card__resolution'>
          <div className='event-card__radar-wrap'>
            <RadarChart
              axes={propDefs}
              requirements={event.requirements}
              combined={combinedEffectiveProps}
            />
          </div>

          <div
            className={`event-card__verdict${won ? ' event-card__verdict--won' : ' event-card__verdict--lost'}`}
          >
            {won ? 'WIN' : 'LOSS'}
          </div>

          <div className='event-card__result-heroes'>
            {assignedHeroes.map((h) => {
              const lossEntry = lossStatusEntries.find(
                (e) => e.heroName === h.name,
              );
              return (
                <div key={h.id} className='event-card__result-row'>
                  <span className='event-card__result-name'>{h.name}</span>
                  {won ? (
                    <span className='event-card__result-xp'>
                      +{event.result!.xpAwarded} XP
                    </span>
                  ) : lossEntry ? (
                    <span className='event-card__result-loss-status'>
                      {lossEntry.label}
                    </span>
                  ) : null}
                  {h.status === 'idle' &&
                    (h.returningHome ? (
                      <button
                        className='btn btn--small btn--ghost'
                        onClick={() => onCancelSendHome(h.id)}
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        className='btn btn--small'
                        onClick={() => onSendHome(h.id)}
                      >
                        Go Base
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Assign ── */}
      {canAssign && (
        <div className='event-card__section event-card__section--assign'>
          {assignableHeroes.length === 0 ? (
            <p className='event-card__no-heroes'>No idle heroes available.</p>
          ) : (
            <ul className='event-card__assignable'>
              {assignableHeroes.map((h) => (
                <li key={h.id}>
                  <span className='event-card__assignable-name'>{h.name}</span>
                  {assignablePreviewDifficulty[h.id] && (
                    <span className='event-card__preview-difficulty'>
                      {assignablePreviewDifficulty[h.id]}
                    </span>
                  )}
                  <button
                    className='btn btn--small'
                    onClick={() => onAssign(h.id)}
                  >
                    Assign
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
