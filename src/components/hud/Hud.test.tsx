// =============================================================================
// components/hud/Hud.test.tsx - step 3. Presentational - mock props, no
// Provider needed (renderable in isolation, §4.1).
// =============================================================================

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Hud } from './Hud';

const baseProps = {
  tick: 5,
  gameOver: false,
  score: 0,
  missedEventCount: 1,
  maxMissedEvents: 10,
  wonEventCount: 3,
  lostEventCount: 2,
};

describe('Hud', () => {
  it('renders date/score/missed/wl stats', () => {
    render(<Hud {...baseProps} onEndTurn={vi.fn()} />);
    // tick 5 from start 24-04-613 → 29-04-613
    expect(screen.getByTestId('hud-tick')).toHaveTextContent('29-04-613');
    expect(screen.getByTestId('hud-score')).toHaveTextContent('score 0');
    expect(screen.getByTestId('hud-missed')).toHaveTextContent('missed 1/10');
    expect(screen.getByTestId('hud-wl')).toHaveTextContent('won 3 / loss 2');
  });

  it('End Turn calls onEndTurn when enabled', () => {
    const onEndTurn = vi.fn();
    render(<Hud {...baseProps} onEndTurn={onEndTurn} />);
    fireEvent.click(screen.getByRole('button', { name: 'End Turn' }));
    expect(onEndTurn).toHaveBeenCalledOnce();
  });

  it('End Turn is disabled when gameOver, and labeled accordingly', () => {
    const onEndTurn = vi.fn();
    render(<Hud {...baseProps} gameOver onEndTurn={onEndTurn} />);
    const button = screen.getByRole('button', { name: 'Game Over' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onEndTurn).not.toHaveBeenCalled();
  });
});
