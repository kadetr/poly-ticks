// =============================================================================
// engine/rng.ts — deterministic randomness substrate.
//
// Two layers:
//   nextRandom(state) → { value, state }   the PURE mulberry32 primitive
//   makeRng(seed) → RngCursor              the ERGONOMIC consumer wrapper
//
// The cursor wraps the threaded state behind .next() so a tick can draw freely,
// then writes cursor.state back into GameState.rngState ONCE. State stays
// explicit and captured — so any run is replayable bit-for-bit from its seed +
// action log. No Math.random, no Date.now anywhere in the engine.
// =============================================================================

export interface RngDraw {
  value: number; // [0, 1)
  state: number; // next rng state
}

/** Pure mulberry32 draw. Same state in → same { value, state } out. */
export function nextRandom(state: number): RngDraw {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: t | 0 };
}

export interface RngCursor {
  /** Draw a float in [0, 1) and advance. */
  next(): number;
  /** Integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
  /** Inclusive integer in [min, max]. */
  nextRange(min: number, max: number): number;
  /** One element of arr (arr must be non-empty). */
  pick<T>(arr: readonly T[]): T;
  /** n unique elements (Fisher–Yates); clamps n to [0, arr.length]. */
  pickN<T>(arr: readonly T[], n: number): T[];
  /** Current rng state — write this back into GameState.rngState. */
  readonly state: number;
}

/**
 * Cursor over the mulberry32 stream. Factory (not a class) to stay erasable
 * under `erasableSyntaxOnly`. The closed-over `s` is the *only* mutable bit;
 * it is surfaced read-only via `state` for write-back.
 */
export function makeRng(seed: number): RngCursor {
  let s = seed | 0;
  const draw = (): number => {
    const r = nextRandom(s);
    s = r.state;
    return r.value;
  };
  return {
    next: draw,
    nextInt: (maxExclusive: number) => Math.floor(draw() * maxExclusive),
    nextRange: (min: number, max: number) =>
      min + Math.floor(draw() * (max - min + 1)),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(draw() * arr.length)],
    pickN: <T>(arr: readonly T[], n: number): T[] => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(draw() * (i + 1));
        const tmp = a[i];
        a[i] = a[j];
        a[j] = tmp;
      }
      return a.slice(0, Math.max(0, Math.min(n, a.length)));
    },
    get state() {
      return s;
    },
  };
}
