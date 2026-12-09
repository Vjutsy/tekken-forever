import { describe, expect, it } from 'vitest';
import { MAX_REJECTS, Schedule, cpuScheduleMove, slotLabel, slotScore } from '../src/sim/schedule.ts';
import { MatchSim } from '../src/sim/match-sim.ts';
import { GLORP, ZIX } from '../src/sim/fighter-defs.ts';
import { RIGHT } from '../src/sim/input-bits.ts';
import { fight, run } from './helpers.ts';

describe('schedule', () => {
  it('labels slots every 3 hours', () => {
    expect(slotLabel(0)).toBe('0:00');
    expect(slotLabel(7)).toBe('21:00');
  });

  it('propose then accept picks that hour', () => {
    const s = new Schedule(1);
    expect(s.propose(1, 3)).toBe(false); // not player 2's turn
    expect(s.propose(0, 3)).toBe(true);
    expect(s.accept(0)).toBe(false); // can't accept your own proposal
    expect(s.accept(1)).toBe(true);
    expect(s.slot).toBe(3);
    expect(s.random).toBe(false);
  });

  it('a counter-proposal hands the choice back', () => {
    const s = new Schedule(1);
    s.propose(0, 2);
    expect(s.counter(1, 2)).toBe(false); // must be a different hour
    expect(s.counter(1, 6)).toBe(true);
    expect(s.open).toEqual({ who: 1, slot: 6 });
    expect(s.accept(0)).toBe(true);
    expect(s.slot).toBe(6);
  });

  it(`after ${MAX_REJECTS} rejections the hour is random but seeded`, () => {
    const play = (seed: number) => {
      const s = new Schedule(seed);
      s.propose(0, 0);
      s.counter(1, 1);
      s.counter(0, 2);
      expect(s.done).toBe(false);
      s.counter(1, 3);
      return s;
    };
    const a = play(42);
    expect(a.done).toBe(true);
    expect(a.random).toBe(true);
    expect(a.slot).toBe(play(42).slot);
    const slots = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => play(seed).slot));
    expect(slots.size).toBeGreaterThan(1);
  });

  it('nothing changes after the deal', () => {
    const s = new Schedule(1);
    s.propose(0, 4);
    s.accept(1);
    expect(s.propose(0, 5)).toBe(false);
    expect(s.counter(1, 5)).toBe(false);
    expect(s.slot).toBe(4);
  });
});

describe('hour buffs', () => {
  it('every fighter has a buff for each of the 8 hours', () => {
    expect(GLORP.hours).toHaveLength(8);
    expect(ZIX.hours).toHaveLength(8);
  });

  it('speed buff makes walking faster', () => {
    const walked = (slot: number) => {
      const sim = fight('glorp', 'zix', { slot });
      const x0 = sim.f[0].x;
      run(sim, 10, RIGHT);
      return sim.f[0].x - x0;
    };
    expect(walked(2)).toBeGreaterThan(walked(4)); // 6:00 morning workout +15%
    expect(walked(0)).toBeLessThan(walked(4)); // 0:00 asleep -15%
  });

  it('damage and defense buffs scale hits', () => {
    const sim = new MatchSim('glorp', 'zix', { slot: 4 });
    const [g, z] = sim.f;
    expect(sim.hitDamage(g, z, 100)).toBe(100);
    g.buff = { label: '', dmg: 15 };
    expect(sim.hitDamage(g, z, 100)).toBe(115);
    z.buff = { label: '', def: 10 };
    expect(sim.hitDamage(g, z, 100)).toBe(103); // 115 * 0.9
  });

  it('a rage hour adds starting rage', () => {
    const sim = new MatchSim('glorp', 'zix', { slot: 6, rage: [100, 100] });
    expect(sim.f[0].rage).toBe(100);
    expect(sim.f[1].rage).toBe(300); // Zix at 18:00: +200
  });
});

describe('CPU haggling', () => {
  it('proposes its best hour and accepts a good one', () => {
    const s = new Schedule(1, 1);
    cpuScheduleMove(s, 1, ZIX, GLORP);
    expect(s.open?.who).toBe(1);
    expect(slotScore(ZIX, GLORP, s.open!.slot)).toBeGreaterThan(0);
    const t = new Schedule(1, 0);
    t.propose(0, 0); // midnight: good for Zix
    cpuScheduleMove(t, 1, ZIX, GLORP);
    expect(t.slot).toBe(0);
  });

  it('counters a bad hour', () => {
    const s = new Schedule(1, 0);
    s.propose(0, 3); // 9:00 breakfast: good for Glorp, bad for Zix
    cpuScheduleMove(s, 1, ZIX, GLORP);
    expect(s.rejects).toBe(1);
    expect(s.open?.who).toBe(1);
  });
});
