// Rollback netcode needs two things from the sim:
//   1. same inputs -> same result, on every machine
//   2. saveState()/loadState() restores everything exactly
import { describe, expect, it } from 'vitest';
import { L, RIGHT } from '../src/sim/input-bits.ts';
import { MatchSim, hashState, type SimState } from '../src/sim/match-sim.ts';
import { fight, lcgInputs, run } from './helpers.ts';

function play(a: number[], b: number[], c1 = 'glorp', c2 = 'zix'): MatchSim {
  const sim = new MatchSim(c1, c2);
  for (let i = 0; i < a.length; i++) sim.step(a[i], b[i]);
  return sim;
}

describe('determinism', () => {
  it('same inputs give the same result', () => {
    const a = lcgInputs(7, 3000);
    const b = lcgInputs(99, 3000);
    expect(play(a, b).checksum()).toBe(play(a, b).checksum());
  });

  it('different inputs diverge', () => {
    const a = lcgInputs(7, 1200);
    expect(play(a, lcgInputs(99, 1200)).checksum()).not.toBe(play(a, lcgInputs(100, 1200)).checksum());
  });

  it('rewind + resimulate matches', () => {
    const a = lcgInputs(3, 2400);
    const b = lcgInputs(4, 2400);
    const sim = new MatchSim('zix', 'glorp');
    let saved: SimState | null = null;
    for (let i = 0; i < 2400; i++) {
      if (i === 1000) saved = sim.saveState();
      sim.step(a[i], b[i]);
    }
    const expected = sim.checksum();
    sim.loadState(saved!);
    for (let i = 1000; i < 2400; i++) sim.step(a[i], b[i]);
    expect(sim.checksum()).toBe(expected);
  });

  it('rollback loop (rewind 7 frames every frame) matches straight play', () => {
    const a = lcgInputs(11, 900);
    const b = lcgInputs(12, 900);
    const ref = play(a, b);
    const sim = new MatchSim('glorp', 'zix');
    const snaps: SimState[] = [];
    for (let i = 0; i < 900; i++) {
      snaps[i] = sim.saveState();
      sim.step(a[i], b[i]);
      if (i >= 7) {
        sim.loadState(snaps[i - 7]);
        for (let k = i - 7; k <= i; k++) sim.step(a[k], b[k]);
      }
    }
    expect(sim.checksum()).toBe(ref.checksum());
  });

  it('saved state is a copy', () => {
    const sim = fight();
    const s = sim.saveState();
    const before = hashState(s);
    run(sim, 100, RIGHT, L);
    expect(hashState(s)).toBe(before);
  });

  it('only integers ever appear in the state', () => {
    const a = lcgInputs(21, 4000);
    const b = lcgInputs(22, 4000);
    const sim = new MatchSim('zix', 'zix');
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'number') {
        if (!Number.isInteger(v)) throw new Error(`non-integer at ${path}: ${v}`);
      } else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
      }
    };
    for (let i = 0; i < a.length; i++) {
      sim.step(a[i], b[i]);
      if (i % 50 === 0) walk(sim.saveState(), 'state');
    }
    walk(sim.saveState(), 'state');
  });
});
