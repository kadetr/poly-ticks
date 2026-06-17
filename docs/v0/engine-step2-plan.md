# Engine Build — Step 2 Plan: Config-Driven Property Axes

**Goal.** Replace the hardcoded four properties
(`influence/courage/intelligence/perception`) with config-driven math that
iterates `config.props`. After this step, a 3-prop or 7-prop config resolves
correctly with **zero code change** — that invariant is the headline deliverable.

**Why now.** The old code hardcodes the four prop keys in `properties-calculator`,
`win-probability-engine`, `loss-status`, and `event-spawner`. Everything
downstream (resolution, difficulty, loss assignment) is built on those, so the
property math has to become data-driven before any of it can be ported.

---

## 1. Scope

**In scope — pure, config-driven functions (the math core):**
- Effective properties (base + lossStatus penalty, clamped per-axis).
- Property combination for 2-hero events.
- Average per-axis coverage (decision 1) — the metric for both win-prob and
  difficulty.
- Difficulty label from coverage (decision 4's mapping half).
- Loss-status deficit → kind, and rest turns.

**Out of scope (later steps, by dependency):**
- Wiring these into a full `resolveEvent` — needs stamina (step 5) and the tick
  (step 4). Step 2 produces **pure, unwired functions** tested in isolation.
- The stamina multiplier on win-prob (step 5).
- The loss-status **activation-chance ramp** (when a loss inflicts a status) —
  that's resolution-flow, step 5; step 2 only does *which* status.
- Spawner requirement **generation** — entangled with difficulty-targeting and
  pools (step 6). Step 2 builds the helpers the spawner will call, not the
  spawner.
- Aura / heal / second_chance effects — skill-gated, deferred (decision 8). The
  effective-props function leaves a documented hook but applies no aura yet.
- The radar **polygon** helper from the old `win-probability-engine` — the radar
  is now purely visual (decision 1 made area non-load-bearing), so vertex math
  belongs to the frontend `RadarChart`, not the engine. Dropped here.

These functions are **not yet called by `applyAction`** — that's deliberate.
They're the de-hardcoded cores; steps 4–5 orchestrate them. Low risk: nothing in
the store or frontend changes.

---

## 2. Required config / types change

Config-driving loss-status surfaces one genuine gap: the old `calcLossStatusKind`
hardcodes a tied/no-deficit fallback (`'tired'`) and a priority order for ties.
The new version resolves ties by **`config.props` order** (deterministic, no new
field) but still needs the no-deficit fallback as data:

- **Add `tiedDeficitFallback: LossStatusKey` to `GameConfig`** (types-v2) and
  `config/index.ts` (e.g. `'tired'`). One field; small additive change.

Everything else reads existing config: `props` (with `max` and
`deficitLossStatus`), `lossStatuses` (`restBonusTurns`, `propPenalty`),
`difficulties` (`minCoverage`), `rest` (`baseTurns`, `minTurns`). No `propMax`
needed — clamping uses each `PropDefinition.max`.

The loss-status **activation gate** (`lossStatusGateTiers`) is *not* added now —
it's a step-5 concern; flagging so we remember it's still owed to config then.

---

## 3. Files

**New (pure modules + tests)**
```
src/engine/props.ts          getEffectiveProperties, combineProps, averageCoverage
src/engine/loss-status.ts    deficitLossStatus, restTurns
src/engine/difficulty.ts     difficultyFromCoverage
src/engine/props.test.ts     property math + the variable-prop-count invariant
src/engine/loss-status.test.ts
src/engine/difficulty.test.ts
```

**Changed**
```
src/types.ts                 + tiedDeficitFallback on GameConfig
src/config/index.ts          + tiedDeficitFallback: 'tired'
src/engine/index.ts          re-export the new pure functions
```

No frontend/store changes. `map.ts`, `rng.ts`, `applyAction` untouched.

---

## 4. Key functions & contracts (signatures only)

All take `config` (or just `config.props` etc.) and iterate it — **no literal
prop keys anywhere**.

**`props.ts`**
- `getEffectiveProperties(config, hero): HeroProps`
  base props, minus any active `LossStatusDefinition.propPenalty`, clamped to
  `[0, prop.max]` per axis. (Aura hook documented but deferred with skills.)
- `combineProps(config, a, b): HeroProps`
  per-axis `min(a[k] + b[k], prop.max)` for 2-hero events.
- `averageCoverage(config, props, reqs): number`
  `mean over config.props of (reqs[k] === 0 ? 1 : min(1, props[k] / reqs[k]))`.
  0–1; over-coverage capped; the single metric for win-prob and difficulty.

**`difficulty.ts`**
- `difficultyFromCoverage(config, coverage): EventDifficulty`
  pick the highest-`minCoverage` band ≤ coverage (bands ascending). The
  *coverage source* (which hero/pair — decision 4's "best achievable
  assignment") is a later selector; this is just the band mapping.

**`loss-status.ts`**
- `deficitLossStatus(config, effectiveProps, reqs): LossStatusKey`
  deficit per axis = `max(0, reqs[k] − effective[k])`; pick the axis with the
  greatest deficit (ties broken by `config.props` order); map via that
  `PropDefinition.deficitLossStatus`. No deficit → `config.tiedDeficitFallback`.
- `restTurns(config, lossStatusKey, hero): number`
  `max(rest.minTurns, rest.baseTurns + lossStatus.restBonusTurns − healBonus)`;
  `healBonus` = 0 until skills land.

---

## 5. Decisions to confirm

1. **Tie-resolution among equal max deficits** — old code used a fixed priority
   (courage→injured first); new uses **`config.props` order**. Deterministic and
   data-driven. Confirm the order-based rule (it means prop ordering in config
   now also decides loss-status ties, on top of being the radar order).
2. **`tiedDeficitFallback` value** — `'tired'` *(rec)*, matching old behaviour.
3. **Aura deferred** — effective-props applies no aura in step 2 (skills
   deferred); confirm the hook-but-dormant approach vs leaving it out entirely.

None are blocking; (1) is the only one with a real consequence.

---

## 6. Tests — the invariant is the point

For each function, two layers:

- **Default 4-prop config** — known-value checks (e.g. a hero covering 3 axes
  fully and one at half gives coverage 0.875 → medium; `exposed` penalty drops
  influence by 1 then clamps; deficit on the courage axis → `injured`).
- **Variable-prop-count invariant** *(the headline)* — define a **3-prop** config
  and a **7-prop** config inside the test, with arbitrary keys (e.g.
  `['power','health','agility']` and a 7-fruit set), and assert every function
  runs correctly with no code change: coverage averages over the right count,
  deficit mapping uses the right `deficitLossStatus`, clamping uses each axis's
  `max`. This is what proves the hardcoding is actually gone.

Edge cases: `req = 0` → that axis coverage = 1; over-coverage capped at 1; clamp
at 0 and at `prop.max`; deficit tie resolves by prop order deterministically;
empty-deficit → fallback.

Plus the standing guards still pass: `tsc -b` clean, the no-`Date.now`/`Math.random`
engine scan still green (these new files draw no time/global randomness), full
suite green.

---

## 7. Acceptance criteria

- `tsc -b` clean; all existing tests green; new property/loss/difficulty tests
  green, including the 3-prop and 7-prop invariant.
- One config field added (`tiedDeficitFallback`); no other config/types churn.
- New functions are pure, config-driven, and exported but **not yet wired** into
  `applyAction` (correct for this step).
- MANIFEST gets a "Engine step 2" entry.

---

## 8. What this unblocks

Resolution (step 5) composes these directly: `combineProps` →
`getEffectiveProperties` → `averageCoverage` → win-prob × stamina, and
`deficitLossStatus` → `restTurns` for the loss path. Difficulty (the live label,
decision 4) is `difficultyFromCoverage` over a coverage computed against the
current roster. The spawner (step 6) calls `averageCoverage` to target a
relative difficulty when generating requirements. All of it now iterates
`config.props`, so adding or renaming an axis is a config edit, not a code
change — verified by the invariant test.
