# Igimaga — Build Manifest

Per-step record of **exactly which files are new or changed** and **which
dependencies to install**, so reassembling the project in your Vite scaffold
never drops a file again. Copy everything listed under a step; run the install
line if present.

Project root for all paths below is the Vite project root (where
`package.json` lives). Source paths are under `src/`.

---

## One-time scaffold (before step 1)

```bash
npm create vite@latest igimaga -- --template react-ts
cd igimaga
npm install
npm install @reduxjs/toolkit react-redux
```

Set the typecheck script in `package.json` (the scaffold's default
`tsc --noEmit` checks zero files — see requirements §2):

```json
"scripts": { "dev": "vite", "build": "tsc -b && vite build", "typecheck": "tsc -b", "test": "vitest run" }
```

---

## Step 1 — store skeleton

**Install**

```bash
npm install -D vitest
```

**New files**

```
src/types.ts                  # the locked data contract
src/engine/index.ts           # initGame, applyAction (placeholder engine)
src/engine/map.ts             # generateMap + geometry helpers
src/engine/rng.ts             # seeded PRNG
src/config/index.ts           # single frozen GameConfig
src/pools/index.ts            # ContentPools
src/store/index.ts            # configureStore, RootState, typed hooks
src/store/bootstrap.ts        # engine ctx + one-time BOOT init
src/store/actions.ts          # gameInitialized, gameActionApplied
src/store/thunks.ts           # applyGameAction / endTurn
src/store/gameSlice.ts
src/store/uiSlice.ts
src/store/settingsSlice.ts    # STUB
src/store/logSlice.ts
src/store/listeners.ts
src/store/store.test.ts        # 8 tests
```

**Verify:** `npm run typecheck` (→ `tsc -b`) clean; `npm test` → 8 passing.

**Gotcha:** if `npm run typecheck` reports zero errors *and* zero files, the
script is still the scaffold's `tsc --noEmit` against the solution config — fix
it to `tsc -b` (above).

---

## Step 2 — map renderer (DOM) + geometry

**Install**

```bash
npm install -D @testing-library/react @testing-library/jest-dom jsdom @vitejs/plugin-react
```

**New config files (required for component tests + CSS imports)**

```
vitest.config.ts              # jsdom environment + react plugin
src/test-setup.ts             # import '@testing-library/jest-dom/vitest'
src/css.d.ts                  # declare module '*.css';  (or tsc -b fails)
index.html                    # (scaffold has one; ensure #root + main.tsx)
```

**New source files**

```
src/styles/tokens.css                     # debug palette, all visual values
src/components/map/layout.ts              # tile/slot → pixel math
src/components/map/Tile.tsx
src/components/map/SlotMarker.tsx
src/components/map/HeroToken.tsx
src/components/map/MapRenderer.tsx        # DomMapRenderer + props contract
src/components/map/index.ts               # barrel (exports DomMapRenderer)
src/components/map/map.css
src/components/map/MapRenderer.test.tsx   # 6 render tests
src/components/map/layout.test.ts         # 8 geometry unit tests
```

**Changed files**

```
src/App.tsx                   # mounts DomMapRenderer from store state
src/App.css                   # app shell styling
src/main.tsx                  # <Provider store={store}> wrapper
src/engine/index.ts           # export blockOrigin; add `void _never;`
```

**Verify:** `npm run typecheck` clean; `npm test` → 22 passing (8 store +
6 render + 8 geometry).

**Gotchas:**
- `@testing-library/*` "not recognized" → the install line above wasn't run.
- CSS import errors under `tsc -b` → `src/css.d.ts` is missing.
- `tsc.app.json` must target ES2022+ (`Array.at` in tests).

---

## Step 3 — (next) hero movement

Hero token position binding, animate-through-path, End Turn button. Manifest
entry added when built.

---

## Test inventory (running total)

| File | Tests | Covers |
|---|---|---|
| `store/store.test.ts` | 8 | init → RootState, engine delegation, DomainEvent fan-out, ui isolation |
| `components/map/MapRenderer.test.tsx` | 6 | tile/slot/token render counts, positions, semantic callbacks |
| `components/map/layout.test.ts` | 8 | tileRect/slotRect math, layout↔generation agreement |
| **Total** | **22** | |
