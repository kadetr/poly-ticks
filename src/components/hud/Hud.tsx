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

import type { GamePhase } from '../../types';
import './hud.css';

export interface HudProps {
  tick: number;
  phase: GamePhase;
  gameOver: boolean;
  score: number;
  missedEventCount: number;
  maxMissedEvents: number;
  onEndTurn: () => void;
}

export function Hud({ tick, phase, gameOver, score, missedEventCount, maxMissedEvents, onEndTurn }: HudProps) {
  return (
    <header className="hud">
      <span className="hud__title">Igimaga</span>
      <span className="hud__stat" data-testid="hud-tick">
        tick {tick}
      </span>
      <span className="hud__stat" data-testid="hud-phase">
        {phase}
      </span>
      <span className="hud__stat" data-testid="hud-score">
        score {score}
      </span>
      <span className="hud__stat" data-testid="hud-missed">
        missed {missedEventCount}/{maxMissedEvents}
      </span>
      <button className="hud__end-turn" onClick={onEndTurn} disabled={gameOver}>
        {gameOver ? 'Game Over' : 'End Turn'}
      </button>
    </header>
  );
}
