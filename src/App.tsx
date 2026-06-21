// =============================================================================
// App.tsx — step 4: full turn loop. EventCard + HeroPanel wired to
// ASSIGN_HERO/SEND_HOME; SlotMarker shows the full per-slot lifecycle via
// slotDisplays.
//
// Container subscribes to `game` as a whole (turn-based — the whole UI
// legitimately updates each turn) and derives slotDisplays / assignable
// heroes / labels via useMemo over engine selector functions, rather than
// per-field useSelector+shallowEqual wrappers (a simplification vs the
// store/selectors.ts framing sketched in ui-requirements.md §3 — contained,
// easy to split out later if profiling calls for it).
// =============================================================================

import { useMemo } from 'react';
import { useAppDispatch, useAppSelector } from './store';
import { applyGameAction, endTurn } from './store/thunks';
import { CONFIG } from './config';
import { DomMapRenderer, TILE_SIZE, type MapGeometry, type SlotDisplay } from './components/map';
import { Hud } from './components/hud';
import { EventPanel, HeroPanel } from './components/panels';
import type { VisibleEventEntry, EventColorVariant } from './components/panels';
import { SkillUnlockModal } from './components/shared/SkillUnlockModal';
import { SkillChoiceModal } from './components/shared/SkillChoiceModal';
import { TeamSkillChoiceModal } from './components/shared/TeamSkillChoiceModal';
import { selectHero, selectSlot, hoverTile, dismissSkillNotification } from './store/uiSlice';
import {
  getAssignableHeroes,
  getEventOccupancy,
  getEventDifficulty,
  getCombinedEffectiveProps,
  previewDifficulty,
  difficultyLabel,
  lossStatusLabel,
  slotTileIds,
  baseSlot,
} from './engine';
import type { Hero, HeroId, HeroSkillKind, PropKey, SlotId, TeamSkillKind, TileId } from './types';
import './styles/tokens.css';
import './App.css';

const LOCATION_FLAVORS = [
  'Visiting relatives',
  'Getting married',
  'Las Vegas',
  'Gone fishing',
  'Chasing butterflies',
];

export default function App() {
  const dispatch = useAppDispatch();
  const game = useAppSelector((s) => s.game);
  const ui = useAppSelector((s) => s.ui);

  const { map, heroes: heroesState, tick, gameOver, score, missedEventCount, wonEventCount, lostEventCount } = game;
  const heroes = heroesState.ids.map((id) => heroesState.entities[id]);

  const geom: MapGeometry = {
    size: map.size,
    eventSize: CONFIG.map.eventSize,
    tileSize: TILE_SIZE,
  };

  // Per-slot occupancy + resolved labels — drives SlotMarker's full
  // lifecycle (active/in_progress/resolved/empty, §4.1).
  const slotDisplays = useMemo<Record<SlotId, SlotDisplay>>(() => {
    const out: Record<SlotId, SlotDisplay> = {};
    for (const slot of map.slots) {
      const occupancy = getEventOccupancy(CONFIG, game, slot.id, tick);
      let difficultyLbl: string | null = null;
      const event = occupancy.event;
      if (event?.status === 'in_progress') {
        const assigned = event.assignedHeroIds
          .map((id) => heroesState.entities[id])
          .filter((h): h is Hero => !!h);
        const diff = getEventDifficulty(CONFIG, event, assigned);
        difficultyLbl = diff ? difficultyLabel(CONFIG, diff) : null;
      }
      out[slot.id] = { occupancy, difficultyLabel: difficultyLbl };
    }
    return out;
    // map/tick/heroesState all derive from `game` — re-running on `game`
    // change is exactly "recompute once per turn".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  const VARIANT_ORDER: Record<EventColorVariant, number> = {
    active: 0, travelling: 1, working: 2, lost: 3, won: 4,
  };

  const visibleEvents = useMemo<VisibleEventEntry[]>(() => {
    return map.slots
      .map((slot) => {
        const display = slotDisplays[slot.id];
        if (!display?.occupancy.event) return null;
        const event = display.occupancy.event;
        let colorVariant: EventColorVariant;
        if (event.status === 'resolved_won') colorVariant = 'won';
        else if (event.status === 'resolved_lost') colorVariant = 'lost';
        else if (event.status === 'in_progress' && event.assignedHeroIds.some((id) => heroesState.entities[id]?.status === 'travelling')) colorVariant = 'travelling';
        else if (event.status === 'in_progress') colorVariant = 'working';
        else colorVariant = 'active';
        return { slotId: slot.id, event, occupancy: display.occupancy, difficultyLabel: display.difficultyLabel, colorVariant };
      })
      .filter((e): e is VisibleEventEntry => e !== null)
      .sort((a, b) => VARIANT_ORDER[a.colorVariant] - VARIANT_ORDER[b.colorVariant]);
  }, [slotDisplays, map.slots, heroesState]);

  // Default to the first visible event when nothing is explicitly selected.
  const effectiveSelectedSlotId = ui.selectedSlotId ?? visibleEvents[0]?.slotId ?? null;

  const selectedDisplay = effectiveSelectedSlotId !== null ? slotDisplays[effectiveSelectedSlotId] : undefined;
  const selectedOccupancy = selectedDisplay?.occupancy ?? { event: null, countdownKind: null, countdownTicks: null };
  const selectedEvent = selectedOccupancy?.event ?? null;

  const assignedHeroes = selectedEvent
    ? selectedEvent.assignedHeroIds.map((id) => heroesState.entities[id]).filter((h): h is Hero => !!h)
    : [];

  const lossStatusEntries = useMemo(() => {
    if (!selectedEvent?.result) return [];
    return Object.entries(selectedEvent.result.lossStatusApplied)
      .filter((e): e is [string, string] => e[1] !== undefined)
      .map(([heroId, key]) => ({
        heroName: heroesState.entities[heroId]?.name ?? heroId,
        label: lossStatusLabel(CONFIG, key) ?? key,
      }));
  }, [selectedEvent, heroesState]);

  const assignableHeroes = useMemo(() => getAssignableHeroes(game), [game]);

  // Per-candidate difficulty preview ("if THIS hero joined, how hard would
  // this be?") — shown next to each assignable hero in EventCard. Works for
  // 'active' events too (assignedHeroes may be empty).
  const assignablePreviewDifficulty = useMemo(() => {
    const out: Record<HeroId, string | null> = {};
    if (!selectedEvent) return out;
    for (const h of assignableHeroes) {
      const diff = previewDifficulty(CONFIG, selectedEvent, assignedHeroes, h);
      out[h.id] = difficultyLabel(CONFIG, diff);
    }
    return out;
  }, [selectedEvent, assignedHeroes, assignableHeroes]);

  const baseTileIds = useMemo(() => new Set(slotTileIds(CONFIG.map, baseSlot(map))), [map]);
  const isHeroAtBase = (heroId: HeroId) => {
    const hero = heroesState.entities[heroId];
    return !!hero && baseTileIds.has(hero.tileId);
  };

  const heroOStates = useMemo(() => {
    const out: Record<HeroId, string> = {};
    for (const h of heroes) {
      if (['travelling', 'working', 'returning', 'resting'].includes(h.status)) out[h.id] = 'Busy';
      else if (h.status === 'exhausted') out[h.id] = 'Tired';
      else if (baseTileIds.has(h.tileId) && h.stamina === h.maxStamina && h.lossStatus.key === 'none') out[h.id] = 'Ready';
      else out[h.id] = 'Idle';
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroesState, baseTileIds]);

  const heroLocationLabels = useMemo(() => {
    const tileToEvent = new Map<TileId, string | null>();
    for (const slot of map.slots) {
      const event = slotDisplays[slot.id]?.occupancy.event ?? null;
      for (const tid of slotTileIds(CONFIG.map, slot))
        tileToEvent.set(tid, event ? event.title : null);
    }
    const out: Record<HeroId, string> = {};
    for (let i = 0; i < heroes.length; i++) {
      const h = heroes[i];
      if (baseTileIds.has(h.tileId)) out[h.id] = 'Base';
      else if (tileToEvent.has(h.tileId)) {
        const name = tileToEvent.get(h.tileId);
        out[h.id] = name ?? LOCATION_FLAVORS[i % LOCATION_FLAVORS.length];
      } else {
        out[h.id] = 'On the Road';
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroesState, slotDisplays, map.slots, baseTileIds]);

  const heroRoleLabels = useMemo(() => {
    const roleMap = Object.fromEntries(CONFIG.roles.map(r => [r.key, r.label]));
    const out: Record<HeroId, string> = {};
    for (const h of heroes) out[h.id] = roleMap[h.role] ?? h.role;
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroesState]);

  const heroDescriptions = useMemo(() => {
    const roleMap = Object.fromEntries(CONFIG.roles.map(r => [r.key, r.description]));
    const out: Record<HeroId, string> = {};
    for (const h of heroes) out[h.id] = roleMap[h.role] ?? '';
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroesState]);

  const lossStatusLabels = useMemo(() => {
    const out: Record<HeroId, string | null> = {};
    for (const h of heroes) out[h.id] = lossStatusLabel(CONFIG, h.lossStatus.key);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroesState]);

  const propDefs = useMemo(() => CONFIG.props.map((p) => ({ key: p.key, label: p.label, max: p.max, color: p.color })), []);

  // Battlefield radar (EventCard, resolved events only): "what we brought" —
  // the assigned heroes' CURRENT combined effective props. Cheap to compute
  // unconditionally given assignedHeroes is already derived; EventCard only
  // renders it for resolved_won/resolved_lost.
  const combinedEffectiveProps = useMemo(
    () => getCombinedEffectiveProps(CONFIG, assignedHeroes),
    [assignedHeroes],
  );

  // Single-select with toggle: clicking the already-selected hero (on the
  // map or in HeroPanel) deselects it — HeroCard collapses back to its
  // compact row, no card stays "stuck" expanded.
  const onSelectHero = (heroId: HeroId) => {
    dispatch(selectHero(ui.selectedHeroId === heroId ? null : heroId));
  };

  const onAssign = (heroId: HeroId) => {
    if (!selectedEvent) return;
    dispatch(applyGameAction({ type: 'ASSIGN_HERO', heroId, eventId: selectedEvent.id }));
  };
  const onSendHome = (heroId: HeroId) => {
    dispatch(applyGameAction({ type: 'SEND_HOME', heroId }));
  };
  const onCancelSendHome = (heroId: HeroId) => {
    dispatch(applyGameAction({ type: 'CANCEL_SEND_HOME', heroId }));
  };
  const onUnassign = (heroId: HeroId) => {
    dispatch(applyGameAction({ type: 'UNASSIGN_HERO', heroId }));
  };
  const onSpendLevelPoint = (heroId: HeroId, propKey: PropKey) => {
    dispatch(applyGameAction({ type: 'SPEND_LEVEL_POINT', heroId, propKey }));
  };

  const pendingSkillChoice = game.pendingHeroSkillChoices[0] ?? null;
  const skillChoiceHero = pendingSkillChoice ? heroesState.entities[pendingSkillChoice.heroId] : null;

  const onChooseHeroSkill = (heroId: HeroId, kind: HeroSkillKind, propKey?: PropKey) => {
    dispatch(applyGameAction({ type: 'CHOOSE_HERO_SKILL', heroId, kind, propKey }));
  };

  const pendingTeamSkillChoice = game.pendingTeamSkillChoices[0] ?? null;
  const teamSkillChoiceHero = pendingTeamSkillChoice ? heroesState.entities[pendingTeamSkillChoice.heroId] : null;

  const onChooseTeamSkill = (heroId: HeroId, kind: TeamSkillKind) => {
    dispatch(applyGameAction({ type: 'CHOOSE_TEAM_SKILL', heroId, kind }));
  };

  const skillNotification = ui.pendingSkillNotifications[0];
  const skillNotificationHero = skillNotification
    ? heroesState.entities[skillNotification.heroId]
    : null;

  return (
    <div className="app">
      <Hud
        tick={tick}
        gameOver={gameOver}
        score={score}
        missedEventCount={missedEventCount}
        maxMissedEvents={CONFIG.maxMissedEvents}
        wonEventCount={wonEventCount}
        lostEventCount={lostEventCount}
        onEndTurn={() => dispatch(endTurn())}
      />

      <main className="app__main">
        <aside className="app__event-panel">
          <EventPanel
            visibleEvents={visibleEvents}
            selectedSlotId={effectiveSelectedSlotId}
            assignedHeroes={assignedHeroes}
            assignableHeroes={assignableHeroes}
            assignablePreviewDifficulty={assignablePreviewDifficulty}
            lossStatusEntries={lossStatusEntries}
            propDefs={propDefs}
            combinedEffectiveProps={combinedEffectiveProps}
            radarSightActive={game.radarSightActive}
            onSelectEvent={(slotId) => dispatch(selectSlot(slotId))}
            onAssign={onAssign}
            onUnassign={onUnassign}
            onSendHome={onSendHome}
            onCancelSendHome={onCancelSendHome}
          />
        </aside>

        <DomMapRenderer
          tiles={map.tiles}
          slots={map.slots}
          heroes={heroes}
          geom={geom}
          propDefs={propDefs}
          selection={{
            slotId: effectiveSelectedSlotId,
            heroId: ui.selectedHeroId,
            hoveredTileId: ui.hoveredTileId,
          }}
          slotDisplays={slotDisplays}
          onSlotClick={(id) => dispatch(selectSlot(id))}
          onHeroClick={onSelectHero}
          onTileHover={(id) => dispatch(hoverTile(id))}
        />

        <aside className="app__hero-panel">
          <HeroPanel
            heroes={heroes}
            selectedHeroId={ui.selectedHeroId}
            heroOStates={heroOStates}
            heroLocationLabels={heroLocationLabels}
            heroRoleLabels={heroRoleLabels}
            heroDescriptions={heroDescriptions}
            lossStatusLabels={lossStatusLabels}
            propDefs={propDefs}
            isHeroAtBase={isHeroAtBase}
            onSelectHero={onSelectHero}
            onSendHome={onSendHome}
            onCancelSendHome={onCancelSendHome}
            onSpendLevelPoint={onSpendLevelPoint}
          />
        </aside>

      </main>

      {pendingSkillChoice && skillChoiceHero && (
        <SkillChoiceModal
          heroName={skillChoiceHero.name}
          options={pendingSkillChoice.options}
          onChoose={(kind, propKey) => onChooseHeroSkill(pendingSkillChoice.heroId, kind, propKey)}
        />
      )}

      {!pendingSkillChoice && pendingTeamSkillChoice && teamSkillChoiceHero && (
        <TeamSkillChoiceModal
          heroName={teamSkillChoiceHero.name}
          options={pendingTeamSkillChoice.options}
          onChoose={(kind) => onChooseTeamSkill(pendingTeamSkillChoice.heroId, kind)}
        />
      )}

      {!pendingSkillChoice && !pendingTeamSkillChoice && skillNotification && skillNotificationHero && (
        <SkillUnlockModal
          heroName={skillNotificationHero.name}
          skill={skillNotification.skill}
          onDismiss={() => dispatch(dismissSkillNotification())}
        />
      )}
    </div>
  );
}
