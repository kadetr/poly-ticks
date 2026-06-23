// =============================================================================
// components/hud/Hud.tsx — top bar. Presentational, renderable in isolation
// from props (§4.1) — App.tsx is the container that maps selectors to these.
//
// "End Turn" disabled when gameOver (ADVANCE_TICK is a no-op once true,
// step 7's guard — disabling avoids a dead dispatch, §5).
//
// `score` is a real GameState field, currently always 0 (the
// score/totalEventsWon engine addition is pending, flagged in
// ui-requirements.md) — shown as-is, honest placeholder.
//
// LogFeed (step 6) slots in here as a child once built.
// =============================================================================

import './hud.css';

// Calendar: 13 months × 42 days = 546 days/year. Start date: 24-04-613.
const DAYS_PER_MONTH = 42;
const MONTHS_PER_YEAR = 13;
const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR; // 546
const START_ABSOLUTE =
  (613 - 1) * DAYS_PER_YEAR + (4 - 1) * DAYS_PER_MONTH + (24 - 1); // tick 0

function tickToDate(tick: number): string {
  const abs = START_ABSOLUTE + tick;
  const year = Math.floor(abs / DAYS_PER_YEAR) + 1;
  const dayInYear = abs % DAYS_PER_YEAR;
  const month = Math.floor(dayInYear / DAYS_PER_MONTH) + 1;
  const day = (dayInYear % DAYS_PER_MONTH) + 1;
  return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
}

export interface HudProps {
  tick: number;
  gameOver: boolean;
  score: number;
  missedEventCount: number;
  maxMissedEvents: number;
  wonEventCount: number;
  lostEventCount: number;
  onEndTurn: () => void;
}

export function Hud({
  tick,
  gameOver,
  score,
  missedEventCount,
  maxMissedEvents,
  wonEventCount,
  lostEventCount,
  onEndTurn,
}: HudProps) {
  return (
    <header className='hud'>
      <span className='hud__title'>igimaga</span>
      <span className='hud__stat' data-testid='hud-tick'>
        date {tickToDate(tick)}
      </span>
      <span className='hud__stat' data-testid='hud-missed'>
        missed {missedEventCount}/{maxMissedEvents}
      </span>
      <span className='hud__stat' data-testid='hud-wl'>
        won {wonEventCount} / loss {lostEventCount}
      </span>
      <span className='hud__stat' data-testid='hud-score'>
        score {score}
      </span>
      <button className='hud__end-turn' onClick={onEndTurn} disabled={gameOver}>
        {gameOver ? 'Game Over' : 'End Turn'}
      </button>
    </header>
  );
}
