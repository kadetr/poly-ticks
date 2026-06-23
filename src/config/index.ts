// =============================================================================
// config/index.ts — the single frozen GameConfig for the PoC.
// Tuning values only. Not stored in state; passed to the engine via ctx.
// Values here are placeholders to make the game bootable; balance later.
// =============================================================================

import type { GameConfig } from '../types';

export const CONFIG: GameConfig = {
  heroCount: 4,
  maxMissedEvents: 10,
  maxSkillCount: 4, // 2 basics + 1 hero + 1 team

  // ORDERED — defines radar chart axes
  props: [
    {
      key: 'influence',
      label: 'Influence',
      max: 80,
      color: '#c9a000',
      deficitLossStatus: 'exposed',
    },
    {
      key: 'courage',
      label: 'Courage',
      max: 80,
      color: '#c0392b',
      deficitLossStatus: 'injured',
    },
    {
      key: 'intelligence',
      label: 'Intelligence',
      max: 80,
      color: '#2f6fb0',
      deficitLossStatus: 'depressed',
    },
    {
      key: 'perception',
      label: 'Perception',
      max: 80,
      color: '#9b59b6',
      deficitLossStatus: 'discredited',
    },
  ],

  lossStatuses: [
    { key: 'none', label: 'Healthy', restBonusTurns: 0 },
    // { key: 'tired', label: 'Tired', restBonusTurns: 1 },
    { key: 'depressed', label: 'Depressed', restBonusTurns: 1 },
    { key: 'injured', label: 'Injured', restBonusTurns: 1 },
    {
      key: 'exposed',
      label: 'Exposed',
      restBonusTurns: 1,
      propPenalty: { influence: -1 },
      durationTicks: 3,
    },
    {
      key: 'discredited',
      label: 'Discredited',
      restBonusTurns: 1,
      propPenalty: { perception: -1 },
      durationTicks: 3,
    },
  ],

  tiedDeficitFallback: 'tired', // no-deficit loss → tired (matches old fallback)

  // WHETHER a loss applies a lossStatus at all — ported verbatim from the old
  // lossStatusActivationChance(totalEventsResolved): <6→0, <13→0.3, <21→0.55,
  // else→0.8. Ascending by minEventsResolved.
  lossStatusGateTiers: [
    { minEventsResolved: 0, chance: 0 },
    { minEventsResolved: 10, chance: 0.1 },
    { minEventsResolved: 21, chance: 0.25 },
    { minEventsResolved: 42, chance: 0.55 },
    { minEventsResolved: 61, chance: 0.75 },
  ],

  // ascending by minCoverage
  difficulties: [
    { key: 'hard', label: 'Hard', minCoverage: 0 },
    { key: 'medium', label: 'Medium', minCoverage: 0.7 },
    { key: 'easy', label: 'Easy', minCoverage: 0.9 },
  ],

  roles: [
    {
      key: 'operator',
      label: 'Operator',
      description: 'Field-hardened agent who charges headfirst into danger.',
      baseProps: {
        influence: 20,
        courage: 40,
        intelligence: 20,
        perception: 20,
      },
      baseSpeed: 4,
      baseStamina: 20,
    },
    {
      key: 'talker',
      label: 'Talker',
      description: 'Silver-tongued negotiator who wins hearts before battles begin.',
      baseProps: {
        influence: 40,
        courage: 20,
        intelligence: 20,
        perception: 20,
      },
      baseSpeed: 4,
      baseStamina: 22,
    },
    {
      key: 'strategist',
      label: 'Strategist',
      description: 'Cold analyst who reads every situation three moves ahead.',
      baseProps: {
        influence: 20,
        courage: 20,
        intelligence: 20,
        perception: 40,
      },
      baseSpeed: 3,
      baseStamina: 24,
    },
    {
      key: 'broker',
      label: 'Broker',
      description: 'Fast-moving fixer who knows where all the bodies are buried.',
      baseProps: {
        influence: 20,
        courage: 20,
        intelligence: 40,
        perception: 20,
      },
      baseSpeed: 5,
      baseStamina: 16,
    },
  ],

  // xpToNextLevel = level * xpPerLevel (old calcXpToNextLevel: level*10);
  // +levelPointsPerLevel per level-up; loop capped at maxLevel (old: 16).
  progression: {
    xpPerLevel: 10,
    levelPointsPerLevel: 5,
    maxLevel: 16,
    increaseStamina: 1,
  },

  phases: [
    { key: 'playing', label: 'Playing' },
    { key: 'game_over', label: 'Game Over' },
  ],

  map: {
    blocksPerSide: 5, // 5×5 blocks → 24 event slots + 1 base
    eventSize: 2, // 2×2 tiles per block; roads fixed 1×1
    // tile grid size = blocksPerSide * eventSize + blocksPerSide + 1 = 16
  },

  movement: {
    staminaCostPerCell: 1,
    staminaRefillPercent: 0.5,
    exhaustedTurns: 1,
  },

  events: {
    maxHeroSlotsPerEvent: 2,
    autoDismissTurns: 1,
    autoDismissLostTurns: 2,
    deadlineTurns: 12,
    initialSpawnInterval: 4,
    initialMaxActiveEvents: 3,

    // Ported from old calcSpawnInterval (tick<=20->8, <=50->6, <=100->4, else 3)
    spawnIntervalTiers: [
      { minTick: 0, value: 4 },
      { minTick: 21, value: 3 },
      { minTick: 51, value: 2 },
      { minTick: 101, value: 1 },
    ],
    // Ported from old calcDeadlineTurns (tick<=20->12, <=50->10, <=100->8, else 6)
    deadlineTurnTiers: [
      { minTick: 0, value: 12 },
      { minTick: 21, value: 10 },
      { minTick: 51, value: 8 },
      { minTick: 101, value: 6 },
    ],
    // Ported from old calcMaxActiveEvents (totalHeroLevels<=8->1,<=16->2,<=20->3,else 4)
    maxActiveEventsTiers: [
      { minTotalHeroLevels: 0, value: 3 },
      { minTotalHeroLevels: 9, value: 4 },
      { minTotalHeroLevels: 17, value: 5 },
      { minTotalHeroLevels: 21, value: 6 },
    ],

    // WHICH generation tier a new event targets. Progressively introduces
    // harder tiers as the game advances.
    tierWeightsByTick: [
      { minTick: 0, value: { newbie: 0.6, beginner: 0.4 } },
      { minTick: 11, value: { newbie: 0.2, beginner: 0.5, easy: 0.3 } },
      { minTick: 21, value: { beginner: 0.2, easy: 0.5, medium: 0.3 } },
      { minTick: 51, value: { easy: 0.1, medium: 0.4, hard: 0.5 } },
      { minTick: 101, value: { medium: 0.1, hard: 0.4, harder: 0.5 } },
      { minTick: 151, value: { hard: 0.2, harder: 0.5, godlike: 0.3 } },
    ],

    generationTiers: [
      {
        key: 'newbie',
        taskCount: [1, 1],
        reqRange: [5, 15],
        baselineReq: 1,
        baselineReqRange: [1, 4],
        staminaCostRange: [1, 2],
        ticksRequiredRange: [1, 1],
        rewardXpRange: [5, 8],
      },
      {
        key: 'beginner',
        taskCount: [1, 2],
        reqRange: [10, 25],
        baselineReq: 1,
        baselineReqRange: [2, 8],
        staminaCostRange: [1, 3],
        ticksRequiredRange: [1, 2],
        rewardXpRange: [8, 12],
      },
      {
        key: 'easy',
        taskCount: [1, 2],
        reqRange: [15, 30],
        baselineReq: 1,
        baselineReqRange: [3, 10],
        staminaCostRange: [2, 4],
        ticksRequiredRange: [1, 2],
        rewardXpRange: [10, 14],
      },
      {
        key: 'medium',
        taskCount: [2, 3],
        reqRange: [25, 40],
        baselineReq: 2,
        baselineReqRange: [5, 15],
        staminaCostRange: [2, 5],
        ticksRequiredRange: [1, 3],
        rewardXpRange: [20, 24],
      },
      {
        key: 'hard',
        taskCount: [2, 4],
        reqRange: [35, 55],
        baselineReq: 3,
        baselineReqRange: [8, 20],
        staminaCostRange: [2, 6],
        ticksRequiredRange: [1, 4],
        rewardXpRange: [30, 34],
      },
      {
        key: 'harder',
        taskCount: [3, 4],
        reqRange: [50, 70],
        baselineReq: 4,
        baselineReqRange: [12, 28],
        staminaCostRange: [3, 7],
        ticksRequiredRange: [2, 5],
        rewardXpRange: [40, 45],
      },
      {
        key: 'godlike',
        taskCount: [3, 5],
        reqRange: [65, 80],
        baselineReq: 5,
        baselineReqRange: [20, 40],
        staminaCostRange: [5, 8],
        ticksRequiredRange: [3, 6],
        rewardXpRange: [55, 65],
      },
    ],

    twoHeroEventChance: 0.1,
  },

  rest: {
    baseTurns: 1,
    minTurns: 1,
  },

  skills: {
    // Level thresholds
    refillLevel: 5,
    cleanUpLevel: 10,
    heroSkillLevel: 8,
    teamSkillLevel: 12,

    // Hero skill bounds
    minSpeedUp: 1,
    maxSpeedUp: 2,
    minStaminaUp: 2,
    maxStaminaUp: 5,
    minPropsUp: 2,
    maxPropsUp: 5,
    minPropXUp: 4,
    maxPropXUp: 10,
    minWinner: 2,
    maxWinner: 4,

    // Team skill bounds
    minGoodAsNewPenalty: 1,
    maxGoodAsNewPenalty: 3,
    minHorsePowerStamina: 2,
    maxHorsePowerStamina: 5,
    minHorsePowerSpeed: 1,
    maxHorsePowerSpeed: 2,
    minHorsePowerPenalty: 1,
    maxHorsePowerPenalty: 3,
    minNearMiss: 1,
    maxNearMiss: 2,
    minTimeWarp: 2,
    maxTimeWarp: 5,
  },
};
