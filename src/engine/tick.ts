// =============================================================================
// engine/tick.ts — per-tick orchestration helpers, composed by
// applyAction(ADVANCE_TICK) in index.ts.
//
// 4a: advanceHeroes (movement via tickHero), chargeArrivalStamina (entry cost
// on travelling→working arrival).
// 4b: advanceEventWork (work-tick increment) — added next pass.
// =============================================================================

import type { EventId, GameConfig, GameContext, GameEvent, GameState, Hero, TileId } from '../types';
import { tickHero } from './movement';
import { resolveEvent } from './resolution';
import { slotTileIds, baseSlot } from './map';
import { pickTickTier, pickLevelTier, spawnEvent } from './spawner';
import type { RngCursor } from './rng';

// Deterministic entity-id allocation (step 1). Replaces the old generateId
// (which used Date.now() — non-replayable). Pure: reads/advances
// state.nextEventId. Lives here (not index.ts) so advanceSpawning can use it
// without a circular import.
export function allocateEventId(state: GameState): { id: EventId; nextEventId: number } {
  return { id: state.nextEventId, nextEventId: state.nextEventId + 1 };
}

/**
 * Map tickHero over every hero, in heroes.ids order (deterministic).
 *
 * Two pre-tickHero transitions:
 *  1. Idle-committed heroes (assignedEventId set) begin travelling this tick.
 *  2. Free slot exit: a travelling/returning hero whose current tile is inside
 *     a slot block steps to the first road tile at zero stamina cost — the
 *     hero is "inside the slot" and exits to the road for free before the
 *     normal movement budget is charged.
 */
export function advanceHeroes(config: GameConfig, state: GameState): GameState {
  const entities: Record<string, Hero> = { ...state.heroes.entities };
  for (const id of state.heroes.ids) {
    let hero = entities[id];
    // 1a. Committed-returning-home idle → returning
    if (hero.status === 'idle' && hero.returningHome) {
      hero = { ...hero, status: 'returning', returningHome: false };
    }
    // 1b. Committed-assigned idle → travelling
    if (hero.status === 'idle' && hero.assignedEventId !== null) {
      hero = { ...hero, status: 'travelling' };
    }
    // 2. Free slot exit: step from slot tile to first road tile at no stamina cost
    if (
      (hero.status === 'travelling' || hero.status === 'returning') &&
      hero.path.length > 0 &&
      state.map.tiles[hero.tileId]?.slotId != null
    ) {
      hero = { ...hero, tileId: hero.path[0], path: hero.path.slice(1) };
    }
    entities[id] = tickHero(config, hero);
  }
  return { ...state, heroes: { ...state.heroes, entities } };
}

/**
 * Heroes sharing a tile WITHIN THE SAME multi-tile slot block (base, or a
 * 2-hero event slot) are spread across that block's tiles — free (no
 * stamina/tick cost: they're already "inside" the slot, this is just
 * bookkeeping for which exact cell they stand on).
 *
 * Why this is needed: findPath's tie-break (nearest target-slot tile, ties
 * -> lowest tile id) has no occupancy awareness, so multiple heroes
 * returning to base (or two heroes assigned to the same event) commonly
 * compute paths ending on the SAME tile.
 *
 * Processed in heroes.ids order (deterministic): the first hero to reach a
 * tile this pass keeps it; a later hero sharing it moves to the first
 * unclaimed tile in the SAME block. Road tiles (slotId === null) are never
 * touched — this only applies within slot/base blocks. Pure position
 * bookkeeping (tileId only); idempotent — a no-op once everyone's on a
 * distinct tile, so safe to run every tick.
 */
export function redistributeColocatedHeroes(config: GameConfig, state: GameState): GameState {
  const claimedBySlot = new Map<number, Set<TileId>>();
  let entities: Record<string, Hero> | null = null;

  for (const id of state.heroes.ids) {
    const hero = (entities ?? state.heroes.entities)[id];
    const slotId = state.map.tiles[hero.tileId]?.slotId;
    if (slotId === null || slotId === undefined) continue; // road tile — not a block

    let claimed = claimedBySlot.get(slotId);
    if (!claimed) {
      claimed = new Set<TileId>();
      claimedBySlot.set(slotId, claimed);
    }

    if (!claimed.has(hero.tileId)) {
      claimed.add(hero.tileId);
      continue; // first to this tile this pass — keeps it
    }

    const slot = state.map.slots.find((s) => s.id === slotId);
    if (!slot) continue;
    const blockTiles = slotTileIds(config.map, slot);
    const free = blockTiles.find((t) => !claimed!.has(t));
    if (free === undefined) continue; // block fully occupied — leave as-is

    claimed.add(free);
    entities ??= { ...state.heroes.entities };
    entities[id] = { ...hero, tileId: free };
  }

  if (!entities) return state; // no collisions — unchanged
  return { ...state, heroes: { ...state.heroes, entities } };
}

/**
 * Charge event.staminaCost (clamped at 0) for any hero that transitioned
 * travelling→working THIS tick (compares prevHeroes — the heroes collection
 * before advanceHeroes ran — against the current state). Pure arrival-handling;
 * the stamina multiplier that READS this value is step 5.
 */
export function chargeArrivalStamina(
  state: GameState,
  prevHeroes: GameState['heroes'],
): GameState {
  let entities: Record<string, Hero> | null = null;
  for (const id of state.heroes.ids) {
    const before = prevHeroes.entities[id];
    const after = state.heroes.entities[id];
    if (before?.status === 'travelling' && after.status === 'working') {
      const event = after.assignedEventId != null ? state.events.entities[after.assignedEventId] : undefined;
      const cost = event?.staminaCost ?? 0;
      if (cost > 0) {
        entities ??= { ...state.heroes.entities };
        entities[id] = { ...after, stamina: Math.max(0, after.stamina - cost) };
      }
    }
    // Home arrival: returning → resting — trigger pendingRefill if armed.
    if (before?.status === 'returning' && after.status === 'resting' && after.pendingRefill) {
      entities ??= { ...state.heroes.entities };
      const current = entities[id] ?? after;
      entities[id] = { ...current, stamina: current.maxStamina, pendingRefill: false };
    }
  }
  if (!entities) return state; // no arrivals this tick — unchanged
  return { ...state, heroes: { ...state.heroes, entities } };
}

/**
 * 4b — for every `in_progress` event, if ALL assignedHeroIds have status
 * 'working' (the allPresent rule), increment workTicksElapsed by 1. No
 * completion check, no status change — that's step 5 (resolve-once + chaining,
 * "what happens when work finishes" is one unit, deliberately not split here).
 * Runs AFTER advanceHeroes/chargeArrivalStamina, so a hero arriving this tick
 * already counts toward allPresent this tick.
 */
export function advanceEventWork(state: GameState): GameState {
  let entities: Record<string, GameEvent> | null = null;
  for (const id of state.events.ids) {
    const event = state.events.entities[id];
    if (event.status !== 'in_progress') continue;
    if (event.assignedHeroIds.length === 0) continue;
    const allPresent = event.assignedHeroIds.every(
      (heroId) => state.heroes.entities[heroId]?.status === 'working',
    );
    if (!allPresent) continue;
    entities ??= { ...state.events.entities };
    entities[id] = { ...event, workTicksElapsed: event.workTicksElapsed + 1 };
  }
  if (!entities) return state; // nothing progressed — unchanged
  return { ...state, events: { ...state.events, entities } };
}

/**
 * 5b — LossStatus countdown. For idle/resting heroes with an active lossStatus
 * (key !== 'none' && ticksRemaining > 0), decrement; at 0, reset to
 * {key:'none', ticksRemaining:0}. Runs FIRST in the composed tick (spec's
 * step-3-before-step-5 ordering) on PRE-resolution lossStatus — so a status
 * applied by resolution THIS tick is untouched until next tick.
 *
 * travelling/working/exhausted/returning heroes are untouched even if
 * lossStatus.key !== 'none' — the countdown only progresses while at base or
 * idling on a finished slot (matches getEffectiveProperties's penalty window).
 */
export function advanceLossStatusCountdown(state: GameState): GameState {
  let entities: Record<string, Hero> | null = null;
  for (const id of state.heroes.ids) {
    const hero = state.heroes.entities[id];
    if (
      (hero.status === 'idle' || hero.status === 'resting') &&
      hero.lossStatus.key !== 'none' &&
      hero.lossStatus.ticksRemaining > 0
    ) {
      const remaining = hero.lossStatus.ticksRemaining - 1;
      entities ??= { ...state.heroes.entities };
      entities[id] = {
        ...hero,
        lossStatus:
          remaining <= 0
            ? { key: 'none', ticksRemaining: 0 }
            : { key: hero.lossStatus.key, ticksRemaining: remaining },
      };
    }
  }
  if (!entities) return state; // nothing counting down — unchanged
  return { ...state, heroes: { ...state.heroes, entities } };
}

/**
 * Slot rest — stamina recovery for idle heroes resting on a completed event
 * slot (not base, not road). Each tick they stay, stamina rises by
 * config.progression.increaseStamina (capped at maxStamina). Heroes can only
 * rest here if they finished an event on that slot; they cannot enter empty
 * slots to rest (enforced by the rest of the engine — idle heroes on road
 * tiles or base tiles are simply not matched by the slot-tile check).
 *
 * Runs right after advanceLossStatusCountdown: heroes who became idle at a
 * slot last tick recover starting this tick.
 */
export function restAtSlot(config: GameConfig, state: GameState): GameState {
  const base = baseSlot(state.map);
  let entities: Record<string, Hero> | null = null;
  for (const id of state.heroes.ids) {
    const hero = state.heroes.entities[id];
    if (hero.status !== 'idle') continue;
    const tile = state.map.tiles[hero.tileId];
    if (!tile || tile.slotId === null || tile.slotId === base.id) continue;
    if (hero.stamina >= hero.maxStamina) continue;
    const stamina = Math.min(hero.maxStamina, hero.stamina + config.progression.increaseStamina);
    entities ??= { ...state.heroes.entities };
    entities[id] = { ...hero, stamina };
  }
  if (!entities) return state;
  return { ...state, heroes: { ...state.heroes, entities } };
}

/**
 * 5a orchestration — for every `in_progress` event whose workTicksElapsed has
 * reached ticksRequired (events.ids order, deterministic), call resolveEvent.
 * `rng` is threaded by mutation (see resolution.ts header) — resolving zero
 * events leaves rng.state untouched; resolving N events advances it by 1 or 2
 * draws each.
 */
export function resolveCompletedEvents(
  ctx: GameContext,
  state: GameState,
  rng: RngCursor,
  completedTick: number,
): GameState {
  let next = state;
  for (const id of next.events.ids) {
    const event = next.events.entities[id];
    if (event.status === 'in_progress' && event.workTicksElapsed >= event.ticksRequired) {
      next = resolveEvent(ctx, next, rng, id, completedTick);
    }
  }
  return next;
}

/**
 * Step 6 — spawning. Recomputes spawnInterval/maxActiveEvents from the live
 * tiers (so they track tick / totalHeroLevels even if config changes between
 * runs). If tick >= nextEventSpawnTick and active|in_progress count <
 * maxActiveEvents, attempts one spawn (which itself may fail if no slot is
 * free, e.g. all occupied or pending autoDismissTurns). Either way,
 * nextEventSpawnTick advances by the (recomputed) spawnInterval — avoids
 * re-attempting every tick when blocked.
 *
 * `rng` is the same mutable cursor as resolveCompletedEvents (5a) — spawning
 * may draw (location tie-break, tier weight, task sampling, ranges, title).
 */
export function advanceSpawning(ctx: GameContext, state: GameState, rng: RngCursor, tick: number): GameState {
  const { config } = ctx;
  const spawnInterval = pickTickTier(config.events.spawnIntervalTiers, tick);
  const maxActiveEvents = pickLevelTier(config.events.maxActiveEventsTiers, state.totalHeroLevels);
  let next: GameState = { ...state, spawnInterval, maxActiveEvents };

  if (tick < next.nextEventSpawnTick) return next;

  const activeCount = next.events.ids.filter((id) => {
    const e = next.events.entities[id];
    return e.status === 'active' || e.status === 'in_progress';
  }).length;

  if (activeCount < maxActiveEvents) {
    const { id, nextEventId } = allocateEventId(next);
    const event = spawnEvent(ctx, next, rng, tick, id);
    if (event) {
      next = {
        ...next,
        events: { ids: [...next.events.ids, id], entities: { ...next.events.entities, [id]: event } },
        nextEventId,
      };
    }
  }

  return { ...next, nextEventSpawnTick: tick + spawnInterval };
}

/**
 * NEW mechanic (step 7) — event expiry + game over. Previously ungated:
 * `active` events with no deadline check could sit forever; `missedEventCount`/
 * `gameOver`/`phase` were write-once-at-init fields nothing ever updated.
 *
 * For `status==='active'` events past their deadline (tick > deadlineTick —
 * `in_progress` events "never expire" per the EventStatus comment, untouched
 * here): status -> 'expired', missedEventCount++. If missedEventCount reaches
 * config.maxMissedEvents: gameOver=true, phase='game_over'.
 *
 * 'expired' already falls through isSlotOccupied as unoccupied (no new status
 * there needed) — an expired slot is spawn-eligible THIS SAME TICK since this
 * runs before advanceSpawning.
 */
export function advanceExpiry(config: GameConfig, state: GameState, tick: number): GameState {
  let entities: Record<string, GameEvent> | null = null;
  let newlyExpired = 0;
  for (const id of state.events.ids) {
    const event = state.events.entities[id];
    if (event.status === 'active' && tick > event.deadlineTick) {
      entities ??= { ...state.events.entities };
      entities[id] = { ...event, status: 'expired' };
      newlyExpired++;
    }
  }
  if (!entities) return state; // nothing expired — unchanged

  const missedEventCount = state.missedEventCount + newlyExpired;
  const gameOver = missedEventCount >= config.maxMissedEvents;
  return {
    ...state,
    events: { ...state.events, entities },
    missedEventCount,
    gameOver,
    phase: gameOver ? 'game_over' : state.phase,
  };
}
