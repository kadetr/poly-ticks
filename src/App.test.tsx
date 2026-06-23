// =============================================================================
// App.test.tsx - step 4 integration smoke test: select event -> assign hero
// -> end turn -> hero starts travelling. Walks the real store end-to-end
// (single test — the singleton store carries state across `it()` blocks
// within a file, so this is written as one sequential scenario).
// =============================================================================

import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { store } from './store';
import App from './App';

describe('App — full turn loop', () => {
  it('select event -> assign hero -> end turn -> hero travels toward it', () => {
    render(
      <Provider store={store}>
        <App />
      </Provider>,
    );

    const hero1Id = store.getState().game.heroes.ids[0];
    const hero1Name = store.getState().game.heroes.entities[hero1Id].name;
    const initialTileId = store.getState().game.heroes.entities[hero1Id].tileId;

    // Derive the spawned event's slot ID from state (seed-independent).
    const firstEventId = store.getState().game.events.ids[0];
    const firstSlotId = store.getState().game.events.entities[firstEventId].slotId;

    // First event is always auto-expanded on render.
    expect(screen.queryByTestId('event-card')).toBeInTheDocument();

    // Clicking the slot explicitly selects it (no visual change — already open).
    fireEvent.click(screen.getByTestId(`slot-${firstSlotId}`));
    const eventCard = screen.getByTestId('event-card'); // still expanded
    expect(screen.getByTestId(`slot-${firstSlotId}`)).toHaveAttribute('data-event-status', 'active');

    // Assign hero-1 from the EventCard's assignable list.
    const row = within(eventCard).getByText(hero1Name).closest('li')!;
    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: 'Assign' }));

    // Event becomes in_progress; hero stays idle until end turn; EventCard's
    // assign section for this (now-full, 1-slot) event disappears entirely.
    expect(screen.getByTestId(`slot-${firstSlotId}`)).toHaveAttribute('data-event-status', 'in_progress');
    expect(screen.getByTestId(`hero-card-${hero1Id}`)).toHaveTextContent('Ready');
    expect(within(eventCard).queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument();

    // End Turn — engine advances the travelling hero along its path.
    fireEvent.click(screen.getByRole('button', { name: 'End Turn' }));
    const after = store.getState().game.heroes.entities[hero1Id];
    expect(after.tileId).not.toBe(initialTileId);
    expect(store.getState().game.tick).toBe(1);
  });
});
