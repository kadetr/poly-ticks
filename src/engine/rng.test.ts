// =============================================================================
// engine/rng.test.ts — Step 1 acceptance: the determinism backbone holds.
// =============================================================================

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextRandom, makeRng } from './rng';
import { allocateEventId, applyAction } from './index';
import { ctx, BOOT } from '../store/bootstrap';
import type { GameState } from '../types';

const SEED = 0xc0ffee;

describe('nextRandom — pure primitive', () => {
  it('is a pure function of its state', () => {
    expect(nextRandom(SEED)).toEqual(nextRandom(SEED));
  });

  it('produces a stable chained sequence from a fixed seed', () => {
    const seq: number[] = [];
    let s = SEED;
    for (let i = 0; i < 5; i++) {
      const r = nextRandom(s);
      seq.push(r.value);
      s = r.state;
    }
    // Re-run from the same seed → identical sequence.
    const seq2: number[] = [];
    let s2 = SEED;
    for (let i = 0; i < 5; i++) {
      const r = nextRandom(s2);
      seq2.push(r.value);
      s2 = r.state;
    }
    expect(seq2).toEqual(seq);
  });

  it('stays within [0, 1)', () => {
    let s = 1;
    for (let i = 0; i < 2000; i++) {
      const r = nextRandom(s);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThan(1);
      s = r.state;
    }
  });
});

describe('makeRng — cursor', () => {
  it('matches manual chaining of nextRandom', () => {
    const rng = makeRng(SEED);
    const cursorSeq = [rng.next(), rng.next(), rng.next()];

    const manual: number[] = [];
    let s = SEED;
    for (let i = 0; i < 3; i++) {
      const r = nextRandom(s);
      manual.push(r.value);
      s = r.state;
    }
    expect(cursorSeq).toEqual(manual);
  });

  it('round-trips state — a fresh cursor at the captured state continues the sequence', () => {
    const a = makeRng(SEED);
    a.next();
    a.next();
    const captured = a.state; // write-back point
    const continuationA = [a.next(), a.next()];

    const b = makeRng(captured); // as if loaded from GameState.rngState
    const continuationB = [b.next(), b.next()];
    expect(continuationB).toEqual(continuationA);
  });

  it('drawing advances state; not drawing leaves it unchanged', () => {
    const rng = makeRng(SEED);
    const before = rng.state;
    expect(rng.state).toBe(before); // no draw → unchanged
    rng.next();
    expect(rng.state).not.toBe(before); // draw → advanced
  });

  it('nextInt / nextRange stay in bounds and are deterministic', () => {
    const a = makeRng(SEED);
    const b = makeRng(SEED);
    for (let i = 0; i < 100; i++) {
      const ai = a.nextInt(6);
      const bi = b.nextInt(6);
      expect(ai).toBe(bi);
      expect(ai).toBeGreaterThanOrEqual(0);
      expect(ai).toBeLessThan(6);
    }
    const r = makeRng(SEED).nextRange(3, 7);
    expect(r).toBeGreaterThanOrEqual(3);
    expect(r).toBeLessThanOrEqual(7);
  });

  it('pickN is deterministic, returns n unique elements, and clamps', () => {
    const pool = ['a', 'b', 'c', 'd', 'e'];
    const x = makeRng(SEED).pickN(pool, 3);
    const y = makeRng(SEED).pickN(pool, 3);
    expect(y).toEqual(x);
    expect(x).toHaveLength(3);
    expect(new Set(x).size).toBe(3); // unique
    expect(makeRng(SEED).pickN(pool, 99)).toHaveLength(5); // clamp up
    expect(makeRng(SEED).pickN(pool, 0)).toHaveLength(0); // clamp down
  });
});

describe('allocateEventId — deterministic ids (replaces Date.now)', () => {
  it('is pure and monotonic', () => {
    const s = BOOT.game.state;
    const a = allocateEventId(s);
    const b = allocateEventId(s); // same state → same id (pure)
    expect(a).toEqual(b);
    expect(a.id).toBe(s.nextEventId);
    expect(a.nextEventId).toBe(s.nextEventId + 1);
    // threading forward advances
    const next: GameState = { ...s, nextEventId: a.nextEventId };
    expect(allocateEventId(next).id).toBe(a.id + 1);
  });
});

describe('engine purity / replay', () => {
  it('ADVANCE_TICK is deterministic — same input state yields deep-equal output', () => {
    const s = BOOT.game.state;
    const r1 = applyAction(ctx, s, { type: 'ADVANCE_TICK' });
    const r2 = applyAction(ctx, s, { type: 'ADVANCE_TICK' });
    expect(r2).toEqual(r1);
  });

  it('threads rngState through the tick (write-back wired, even with no draws yet)', () => {
    const s = BOOT.game.state;
    const { state: next } = applyAction(ctx, s, { type: 'ADVANCE_TICK' });
    // No game logic draws yet, so rngState is unchanged — but the field is
    // carried through, not dropped. (Tick-level "advances RNG" test arrives
    // when the spawner/resolution actually draw.)
    expect(next.rngState).toBe(s.rngState);
    expect(next.tick).toBe(s.tick + 1);
  });
});

describe('no wall-clock or global randomness in engine source', () => {
  it('contains no Date.now / Math.random / new Date', () => {
    const dir = join(process.cwd(), 'src', 'engine');
    const offenders: string[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
      const raw = readFileSync(join(dir, file), 'utf8');
      // Strip comments first — a comment that *mentions* Date.now (e.g.
      // documenting why we avoid it) is not a usage.
      const code = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      if (/\bDate\.now\b|\bMath\.random\b|new Date\(/.test(code)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
