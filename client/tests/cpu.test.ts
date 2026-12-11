import { describe, expect, it } from 'vitest';
import { CpuAI, type CpuLevel } from '../src/input/cpu-ai.ts';
import { DOWN, H, L, LEFT, RIGHT, UP } from '../src/sim/input-bits.ts';
import { MatchSim, P } from '../src/sim/match-sim.ts';
import { ORDER } from '../src/sim/fighter-defs.ts';

type Src = { read(): number };
const MAX_FRAMES = 60 * 60 * 10;

/** A button masher: walks in and presses random buttons (a new player's first match). */
function masher(sim: MatchSim, seed: number): Src {
  let x = seed * 99991 + 7;
  return {
    read() {
      x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
      const r = (x >> 8) % 100;
      const fwd = sim.f[1].x > sim.f[0].x ? RIGHT : LEFT;
      if (r < 35) return fwd;
      if (r < 55) return L;
      if (r < 70) return H;
      if (r < 75) return UP | fwd;
      if (r < 80) return DOWN | L;
      return 0;
    },
  };
}

/** Plays whole matches; returns how many player 1 (index 1) won. */
function wins(c: string, p0: (sim: MatchSim, s: number) => Src, level: CpuLevel, n: number): number {
  let won = 0;
  for (let s = 1; s <= n; s++) {
    const sim = new MatchSim(c, c);
    const a = p0(sim, s);
    const b = new CpuAI(sim, 1, s * 31 + 7, level);
    for (let f = 0; f < MAX_FRAMES && sim.phase !== P.MATCH_END; f++) sim.step(a.read(), b.read());
    if (sim.f[1].rounds > sim.f[0].rounds) won += 1;
  }
  return won;
}

describe('CPU levels', () => {
  for (const c of ORDER) {
    it(`${c}: hard beats easy`, () => {
      expect(wins(c, (sim, s) => new CpuAI(sim, 0, s, 1), 3, 10)).toBeGreaterThanOrEqual(9);
    });
    it(`${c}: medium beats easy`, () => {
      expect(wins(c, (sim, s) => new CpuAI(sim, 0, s, 1), 2, 10)).toBeGreaterThanOrEqual(8);
    });
    it(`${c}: hard is not beaten by button mashing`, () => {
      expect(wins(c, masher, 3, 10)).toBeGreaterThanOrEqual(8);
    });
  }

  it('is reproducible for a given seed', () => {
    const run = () => {
      const sim = new MatchSim('zix', 'glorp');
      const a = new CpuAI(sim, 0, 3, 3);
      const b = new CpuAI(sim, 1, 4, 2);
      const out: number[] = [];
      for (let f = 0; f < 3000; f++) {
        const x = a.read();
        const y = b.read();
        out.push(x, y);
        sim.step(x, y);
      }
      return out.join(',');
    };
    expect(run()).toBe(run());
  });
});
