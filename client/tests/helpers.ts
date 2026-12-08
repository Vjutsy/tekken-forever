import { fromNumpad } from '../src/sim/input-bits.ts';
import { MatchSim, P, U, type MatchOptions } from '../src/sim/match-sim.ts';

/** A sim already past the round intro. */
export function fight(c1 = 'glorp', c2 = 'zix', opts: MatchOptions = {}): MatchSim {
  const sim = new MatchSim(c1, c2, opts);
  while (sim.phase !== P.FIGHT) sim.step(0, 0);
  return sim;
}

export function run(sim: MatchSim, frames: number, in0 = 0, in1 = 0): void {
  for (let i = 0; i < frames; i++) sim.step(in0, in1);
}

/** Feeds input bits for player `who`, one per frame. The other player is idle. */
export function feed(sim: MatchSim, who: number, seq: number[]): void {
  for (const bits of seq) {
    if (who === 0) sim.step(bits, 0);
    else sim.step(0, bits);
  }
}

/** Numpad motion + button for a fighter facing `facing`, e.g. motion([2, 3, 6], L, 1). */
export function motion(dirs: number[], button: number, facing: number): number[] {
  const seq = dirs.map((d) => fromNumpad(d, facing));
  seq[seq.length - 1] |= button;
  return seq;
}

/** Places the two fighters `gapPx` apart in the middle of the stage. */
export function place(sim: MatchSim, gapPx: number): void {
  const mid = 640 * U;
  sim.f[0].x = mid - (gapPx * U) / 2;
  sim.f[1].x = mid + (gapPx * U) / 2;
  sim.f[0].facing = 1;
  sim.f[1].facing = -1;
}

/** Deterministic pseudo-random input stream (LCG), for fuzz/determinism tests. */
export function lcgInputs(seed: number, count: number): number[] {
  const out: number[] = [];
  let s = BigInt(seed);
  let held = 0;
  for (let i = 0; i < count; i++) {
    s = (s * 1103515245n + 12345n) % 2147483648n;
    if (s % 5n === 0n) held = Number((s / 7n) % 64n);
    out.push(held);
  }
  return out;
}
