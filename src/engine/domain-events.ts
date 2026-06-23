// =============================================================================
// engine/domain-events.ts - step 7: narration over steps 1-6 via diffing.
//
// No signature changes to any orchestration function - applyAction's
// ADVANCE_TICK already computes a sequence of intermediate states as it
// composes 5b/4a/4b/5a/expiry/6; this just captures each as a named const and
// diffs adjacent pairs. Each diff is scoped to the ONE stage that can produce
// that transition, so a transition "overwritten" later in the same tick (e.g.
// a hero arriving AND finishing in the same tick, ticksRequired=1) is still
// captured at the stage it actually happened.
//
// hero_unassigned is VESTIGIAL - no abort mechanic (decided step 4) means no
// emission site exists for it.
// =============================================================================

import type { DomainEvent, EventId, GameState } from '../types';

export interface TickSnapshots {
  initial: GameState; // tick start
  afterLossCountdown: GameState; // 5b
  afterMovement: GameState; // 4a (advanceHeroes + chargeArrivalStamina)
  afterWork: GameState; // 4b (= events snapshot just before resolution)
  afterResolve: GameState; // 5a
  afterExpiry: GameState; // new expiry mechanic
  final: GameState; // after spawning (6) + tick++/rngState
}

export function deriveTickDomainEvents(snap: TickSnapshots, tick: number): DomainEvent[] {
  const events: DomainEvent[] = [];

  // --- 5b: lossStatus countdown reaching 0 -> cleared ---
  for (const id of snap.initial.heroes.ids) {
    const before = snap.initial.heroes.entities[id];
    const after = snap.afterLossCountdown.heroes.entities[id];
    if (before.lossStatus.key !== 'none' && after.lossStatus.key === 'none') {
      events.push({ type: 'loss_status_cleared', heroId: id, key: before.lossStatus.key, tick });
    }
  }

  // --- 4a: movement transitions ---
  for (const id of snap.afterLossCountdown.heroes.ids) {
    const before = snap.afterLossCountdown.heroes.entities[id];
    const after = snap.afterMovement.heroes.entities[id];
    if (before.status === after.status) continue;

    if (before.status === 'travelling' && after.status === 'working') {
      events.push({ type: 'hero_arrived', heroId: id, eventId: before.assignedEventId as EventId, tick });
    } else if (before.status === 'returning' && after.status === 'resting') {
      events.push({ type: 'hero_returned', heroId: id, tick });
    } else if (before.status === 'resting' && after.status === 'idle') {
      events.push({ type: 'hero_rested', heroId: id, tick });
    } else if ((before.status === 'travelling' || before.status === 'returning') && after.status === 'exhausted') {
      events.push({ type: 'hero_exhausted', heroId: id, tileId: after.tileId, tick });
    } else if (before.status === 'exhausted' && (after.status === 'travelling' || after.status === 'returning')) {
      events.push({ type: 'hero_recovered', heroId: id, tick });
    }
  }

  // --- 5a: resolution - events (completed/resolved) and heroes (level-ups,
  // lossStatus applied) ---
  for (const id of snap.afterWork.events.ids) {
    const before = snap.afterWork.events.entities[id];
    const after = snap.afterResolve.events.entities[id];
    if (before.status === 'in_progress' && (after.status === 'resolved_won' || after.status === 'resolved_lost')) {
      events.push({ type: 'event_completed', eventId: id, tick });
      // auto is vestigial under atomic resolve-once (no separate
      // acknowledge/auto-dismiss step exists) - always false.
      events.push({ type: 'event_resolved', eventId: id, won: after.status === 'resolved_won', auto: false, tick });
    }
  }
  for (const id of snap.afterWork.heroes.ids) {
    const before = snap.afterWork.heroes.entities[id]; // pre-movement; level/lossStatus only change in 5a
    const after = snap.afterResolve.heroes.entities[id];
    for (let level = before.level + 1; level <= after.level; level++) {
      events.push({ type: 'hero_leveled_up', heroId: id, level, tick });
    }
    if (before.skills.length < after.skills.length) {
      for (let i = before.skills.length; i < after.skills.length; i++) {
        events.push({ type: 'hero_skill_unlocked', heroId: id, skill: after.skills[i], tick });
      }
    }
    if (before.lossStatus.key === 'none' && after.lossStatus.key !== 'none') {
      events.push({ type: 'loss_status_applied', heroId: id, key: after.lossStatus.key, tick });
    }
  }
  // Hero skill choices added this resolution step
  const choicesBefore = new Set(snap.afterWork.pendingHeroSkillChoices.map((c) => c.heroId));
  for (const choice of snap.afterResolve.pendingHeroSkillChoices) {
    if (!choicesBefore.has(choice.heroId)) {
      events.push({ type: 'hero_skill_choice_available', heroId: choice.heroId, options: choice.options, tick });
    }
  }
  // Team skill choices added this resolution step
  const teamChoicesBefore = new Set(snap.afterWork.pendingTeamSkillChoices.map((c) => c.heroId));
  for (const choice of snap.afterResolve.pendingTeamSkillChoices) {
    if (!teamChoicesBefore.has(choice.heroId)) {
      events.push({ type: 'team_skill_choice_available', heroId: choice.heroId, options: choice.options, tick });
    }
  }

  // --- expiry: active -> expired ---
  for (const id of snap.afterResolve.events.ids) {
    const before = snap.afterResolve.events.entities[id];
    const after = snap.afterExpiry.events.entities[id];
    if (before.status === 'active' && after.status === 'expired') {
      events.push({ type: 'event_expired', eventId: id, tick });
    }
  }

  // --- 6: spawning - new event ids ---
  for (const id of snap.final.events.ids) {
    if (!(id in snap.afterExpiry.events.entities)) {
      const ev = snap.final.events.entities[id];
      events.push({ type: 'event_spawned', eventId: id, slotId: ev.slotId, tick });
    }
  }

  // --- phase / game over ---
  if (snap.initial.phase !== snap.final.phase) {
    events.push({ type: 'phase_changed', phase: snap.final.phase, tick });
  }
  if (!snap.initial.gameOver && snap.final.gameOver) {
    events.push({ type: 'game_over', reason: 'missed_events', tick });
  }

  return events;
}
