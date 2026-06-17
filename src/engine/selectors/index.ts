// =============================================================================
// engine/selectors/index.ts — pure (GameConfig, GameState) -> derived view.
// No RTK, no React. store/selectors.ts wraps the ones that need RootState
// reactivity for useSelector; cheap derivations (getEventDifficulty, label
// resolution, isHeroAtBase) are called directly from component containers —
// not every pure function needs a Redux wrapper.
// =============================================================================

import type { EventDifficulty, GameConfig, GameEvent, GameState, Hero, HeroId, HeroProps, SlotId } from '../../types';
import { getEffectiveProperties, combineProps, averageCoverage } from '../props';
import { difficultyFromCoverage } from '../difficulty';
import { baseSlot, slotTileIds } from '../map';

/** Idle heroes with no pending assignment or pending send-home — eligible for ASSIGN_HERO. */
export function getAssignableHeroes(state: GameState): Hero[] {
  return state.heroes.ids.map((id) => state.heroes.entities[id]).filter((h) => h.status === 'idle' && h.assignedEventId === null && !h.returningHome);
}

/** Is this hero standing on a base tile (vs idle-at-a-slot from chaining)? */
export function isHeroAtBase(config: GameConfig, state: GameState, heroId: HeroId): boolean {
  const hero = state.heroes.entities[heroId];
  if (!hero) return false;
  return slotTileIds(config.map, baseSlot(state.map)).includes(hero.tileId);
}

/**
 * The CURRENT event occupying a slot — mirrors isSlotOccupied's criteria
 * (step 6): active/in_progress always wins; resolved_won/lost only while
 * tick - completedTick < autoDismissTurns; expired/completed/dismissed -> null
 * (slot reads as empty — 'expired' is a transient log/animation cue, step 6,
 * not a persistent display state, since the slot frees immediately).
 */
export function getEventAtSlot(config: GameConfig, state: GameState, slotId: SlotId, tick: number): GameEvent | null {
  let dismissedCandidate: GameEvent | null = null;
  for (const id of state.events.ids) {
    const e = state.events.entities[id];
    if (e.slotId !== slotId) continue;
    if (e.status === 'active' || e.status === 'in_progress') return e;
    if (e.status === 'resolved_won' || e.status === 'resolved_lost') {
      const elapsed = tick - (e.completedTick ?? tick);
      const dismissTurns = e.status === 'resolved_lost' ? config.events.autoDismissLostTurns : config.events.autoDismissTurns;
      if (elapsed < dismissTurns) dismissedCandidate = e;
    }
  }
  return dismissedCandidate;
}

export type CountdownKind = 'deadline' | 'work' | 'dismiss' | null;

export interface EventOccupancy {
  event: GameEvent | null;
  countdownKind: CountdownKind;
  countdownTicks: number | null;
}

/**
 * Occupancy + the ONE countdown relevant to the event's current status:
 *  - active        -> 'deadline' (ticks until expiry)
 *  - in_progress, NOT all slots filled -> null (EventCard shows "waiting for
 *    N more" from heroSlotsRequired/assignedHeroIds directly, not a countdown)
 *  - in_progress, all slots filled -> 'work' (ticksRequired - workTicksElapsed)
 *  - resolved_won/lost -> 'dismiss' (ticks until the slot frees)
 */
export function getEventOccupancy(config: GameConfig, state: GameState, slotId: SlotId, tick: number): EventOccupancy {
  const event = getEventAtSlot(config, state, slotId, tick);
  if (!event) return { event: null, countdownKind: null, countdownTicks: null };

  if (event.status === 'active') {
    return { event, countdownKind: 'deadline', countdownTicks: Math.max(0, event.deadlineTick - tick) };
  }
  if (event.status === 'in_progress') {
    // Show the work countdown only once all required heroes are at the event
    // (status 'working'). While slots are unfilled OR heroes are still
    // travelling, return null so the caller shows "waiting / en route" instead.
    const allPresent =
      event.assignedHeroIds.length >= event.heroSlotsRequired &&
      event.assignedHeroIds.every((id) => state.heroes.entities[id]?.status === 'working');
    if (!allPresent) {
      return { event, countdownKind: null, countdownTicks: null };
    }
    return { event, countdownKind: 'work', countdownTicks: Math.max(0, event.ticksRequired - event.workTicksElapsed) };
  }
  // resolved_won / resolved_lost
  const elapsed = tick - (event.completedTick ?? tick);
  const dismissTurns = event.status === 'resolved_lost' ? config.events.autoDismissLostTurns : config.events.autoDismissTurns;
  return { event, countdownKind: 'dismiss', countdownTicks: Math.max(0, dismissTurns - elapsed) };
}

/**
 * Combined effective props of 1 or 2 heroes — the SAME vector
 * getEventDifficulty evaluates against, and what the post-resolution
 * "battlefield" radar plots as its "what we brought" polygon. null for an
 * empty list (nothing to combine).
 */
export function getCombinedEffectiveProps(config: GameConfig, heroes: Hero[]): HeroProps | null {
  if (heroes.length === 0) return null;
  const effective = heroes.map((h) => getEffectiveProperties(config, h));
  return effective.length === 2 ? combineProps(config, effective[0], effective[1]) : effective[0];
}

/**
 * Live difficulty — ONLY for in_progress events with at least one assigned
 * hero (decided: coverage-against-nobody isn't a meaningful label for
 * unassigned 'active' events). 1 assigned hero on a 2-slot event previews
 * "if work started now with just this hero".
 */
export function getEventDifficulty(config: GameConfig, event: GameEvent, assignedHeroes: Hero[]): EventDifficulty | null {
  if (event.status !== 'in_progress' || assignedHeroes.length === 0) return null;
  const combined = getCombinedEffectiveProps(config, assignedHeroes)!;
  const coverage = averageCoverage(config, combined, event.requirements);
  return difficultyFromCoverage(config, coverage);
}

/**
 * Per-candidate difficulty preview: "if `candidate` joined the heroes
 * already assigned to this event, how hard would it be?" Shown next to each
 * assignable hero so the player has a signal for WHO to pick — unlike
 * getEventDifficulty (in_progress + already-assigned only), this works for
 * 'active' events too (assignedHeroes may be empty: candidate-alone
 * preview), and always returns a label — there's always a candidate.
 *
 * Still an abstracted Easy/Medium/Hard signal, not raw requirement numbers —
 * consistent with getEventDifficulty's existing pre-resolution visibility.
 */
export function previewDifficulty(config: GameConfig, event: GameEvent, assignedHeroes: Hero[], candidate: Hero): EventDifficulty {
  const combined = getCombinedEffectiveProps(config, [...assignedHeroes, candidate])!;
  const coverage = averageCoverage(config, combined, event.requirements);
  return difficultyFromCoverage(config, coverage);
}


// --- Label resolution (§6: config-driven, graceful fallback to raw key) ----

export function difficultyLabel(config: GameConfig, key: EventDifficulty): string {
  return config.difficulties.find((d) => d.key === key)?.label ?? key;
}

/** null for 'none' (nothing to show); falls back to the raw key if unknown. */
export function lossStatusLabel(config: GameConfig, key: string): string | null {
  if (key === 'none') return null;
  return config.lossStatuses.find((l) => l.key === key)?.label ?? key;
}

export function phaseLabel(config: GameConfig, key: string): string {
  return config.phases.find((p) => p.key === key)?.label ?? key;
}
