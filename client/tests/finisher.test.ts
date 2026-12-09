import { describe, expect, it } from 'vitest';
import { L } from '../src/sim/input-bits.ts';
import { ALL, ORDER } from '../src/sim/fighter-defs.ts';
import { FINISH_FRAMES, FINISHER_FRAMES, MatchSim, P, ROUND_END_FRAMES, type SimEvent } from '../src/sim/match-sim.ts';
import { S } from '../src/sim/fighter.ts';
import { CpuAI } from '../src/input/cpu-ai.ts';
import { fight, motion, place, run } from './helpers.ts';

/** Player 0 wins round 2 by KO (round 1 is given to them), so the finisher window opens. */
function toFinishMe(c1: string, c2: string): MatchSim {
  const sim = fight(c1, c2);
  sim.f[0].rounds = 1;
  place(sim, 90);
  sim.f[1].health = 10;
  sim.step(L, 0);
  for (let i = 0; i < 40 && sim.phase !== P.FINISH_ME; i++) sim.step(0, 0);
  expect(sim.phase).toBe(P.FINISH_ME);
  return sim;
}

/** Waits until the loser stands up woozy. */
function untilDizzy(sim: MatchSim): void {
  for (let i = 0; i < 200 && sim.f[1].state !== S.DIZZY; i++) sim.step(0, 0);
  expect(sim.f[1].state).toBe(S.DIZZY);
}

function finisherInput(id: string, facing: number): number[] {
  const fin = ALL[id].finisher;
  // each direction held 2 frames, the button with the last one
  return motion(fin.seq.flatMap((d) => [d, d]), fin.btn, facing);
}

describe('finishers', () => {
  for (const id of ORDER) {
    const other = id === 'zix' ? 'glorp' : 'zix';
    it(`${id}: «${ALL[id].finisher.name}» after the match-deciding KO`, () => {
      const sim = toFinishMe(id, other);
      const evs: SimEvent[] = [...sim.events];
      untilDizzy(sim);
      for (const b of finisherInput(id, sim.f[0].facing)) sim.step(b, 0);
      expect(sim.f[0].state).toBe(S.FINISHING);
      expect(sim.f[1].state).toBe(S.FINISHED);
      for (let i = 0; i < FINISHER_FRAMES + ROUND_END_FRAMES + 5; i++) {
        sim.step(0, 0);
        evs.push(...sim.events);
      }
      expect(evs).toContainEqual({ type: 'finisher', who: 0, name: ALL[id].finisher.name });
      expect(sim.phase).toBe(P.MATCH_END);
      expect(sim.matchWinner()).toBe(0);
      expect(sim.f[1].state).toBe(S.FINISHED);
    });
  }

  it('no finisher window after the first round', () => {
    const sim = fight();
    place(sim, 90);
    sim.f[1].health = 10;
    sim.step(L, 0);
    run(sim, 30);
    expect(sim.phase).toBe(P.ROUND_END);
  });

  it('the loser cannot act and the window runs out', () => {
    const sim = toFinishMe('glorp', 'zix');
    untilDizzy(sim);
    run(sim, FINISH_FRAMES, 0, L);
    expect(sim.f[1].state).not.toBe(S.ATTACK);
    run(sim, 80);
    expect(sim.phase).toBe(P.MATCH_END);
    expect(sim.f[1].state).toBe(S.KO);
  });

  it('the wrong fighter\'s input does nothing', () => {
    const sim = toFinishMe('glorp', 'zix');
    untilDizzy(sim);
    for (const b of finisherInput('zix', sim.f[0].facing)) sim.step(b, 0);
    expect(sim.f[0].state).not.toBe(S.FINISHING);
  });

  it('is deterministic through save / load', () => {
    const sim = toFinishMe('zix', 'glorp');
    untilDizzy(sim);
    const snap = sim.saveState();
    const inp = finisherInput('zix', sim.f[0].facing);
    for (const b of inp) sim.step(b, 0);
    run(sim, 100);
    const a = sim.checksum();
    sim.loadState(snap);
    for (const b of inp) sim.step(b, 0);
    run(sim, 100);
    expect(sim.checksum()).toBe(a);
  });

  it('the CPU does its finisher', () => {
    for (const id of ORDER) {
      const sim = toFinishMe(id, id === 'zix' ? 'glorp' : 'zix');
      const cpu = new CpuAI(sim, 0, 3);
      let done = false;
      for (let i = 0; i < FINISH_FRAMES + 200 && !done; i++) {
        sim.step(cpu.read(), 0);
        done = sim.events.some((e) => e.type === 'finisher');
      }
      expect(done, id).toBe(true);
    }
  });
});

describe('finisher in the move list', () => {
  it('shows the input without the neutral steps', async () => {
    const { finisherInput } = await import('../src/view/move-text.ts');
    expect(finisherInput(ALL.glorp)).toBe('↓↓→ С');
    expect(finisherInput(ALL.zix)).toBe('←←→ Л');
  });
});
