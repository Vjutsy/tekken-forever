import { describe, expect, it } from 'vitest';
import {
  CHORE_IDS, CHORE_LIMIT, CHORES_PER_MATCH, Dishes, Sweep, Papers, Plants,
  ChoreRace, RUSH_FRAMES, choreRage, choresResult, cpuChoreFrames, liveRage, makeChore, pickChores, type Chore,
} from '../src/sim/chores.ts';
import { H, L, LEFT, RIGHT } from '../src/sim/input-bits.ts';
import { RAGE_MAX } from '../src/sim/match-sim.ts';
import { ChoreBot } from '../src/input/chore-bot.ts';

function solve(c: Chore, pace = 3): Chore {
  const bot = new ChoreBot(pace, 9);
  while (!c.over) c.step(bot.read(c));
  return c;
}

/** Press then release, one frame each. */
function tap(c: Chore, bits: number): void {
  c.step(bits);
  c.step(0);
}

describe('chores', () => {
  for (const id of CHORE_IDS) {
    it(`${id}: the bot finishes it in time, deterministically`, () => {
      const a = solve(makeChore(id, 5));
      expect(a.done).toBe(true);
      expect(a.progress()).toBe(1000);
      expect(a.frames).toBeLessThan(CHORE_LIMIT);
      expect(solve(makeChore(id, 5)).frames).toBe(a.frames);
    });
  }

  it('a slow bot is slower', () => {
    expect(solve(makeChore('dishes', 1), 12).frames).toBeGreaterThan(solve(makeChore('dishes', 1), 2).frames);
  });

  it('idle player runs out of time', () => {
    const c = makeChore('sweep', 1);
    for (let i = 0; i < CHORE_LIMIT + 10; i++) c.step(0);
    expect(c.failed).toBe(true);
    expect(c.done).toBe(false);
    expect(c.frames).toBe(CHORE_LIMIT);
  });

  it('dishes: only alternating buttons scrub', () => {
    const c = new Dishes(1);
    tap(c, L);
    tap(c, L);
    expect(c.scrubs).toBe(1);
    tap(c, H);
    expect(c.scrubs).toBe(2);
  });

  it('sweep: only alternating ← and → sweep', () => {
    const c = new Sweep(1);
    tap(c, LEFT);
    tap(c, LEFT);
    expect(c.sweeps).toBe(1);
    tap(c, RIGHT);
    expect(c.sweeps).toBe(2);
    tap(c, L); // buttons do nothing here
    expect(c.sweeps).toBe(2);
  });

  it('papers: stamping off the sheet is a miss and freezes', () => {
    const c = new Papers(1);
    while (Math.abs(c.pos - Papers.TARGET) < 300) c.step(0);
    tap(c, L);
    expect(c.sheets).toBe(0);
    expect(c.mistakes).toBe(1);
    expect(c.penalty).toBeGreaterThan(0);
  });

  it('papers: stamping over the sheet counts it', () => {
    const c = new Papers(1);
    while (Math.abs(c.pos - Papers.TARGET) > 10) c.step(0);
    tap(c, L);
    expect(c.sheets).toBe(1);
  });

  it('plants: overflow spills the water', () => {
    const c = new Plants(1);
    for (let i = 0; i < 1000 / Plants.FILL + 5; i++) c.step(L);
    expect(c.grown).toBe(0);
    expect(c.mistakes).toBeGreaterThan(0);
  });

  it('picks 3 different chores, seeded', () => {
    const a = pickChores(11);
    expect(a).toHaveLength(CHORES_PER_MATCH);
    expect(new Set(a).size).toBe(CHORES_PER_MATCH);
    expect(pickChores(11)).toEqual(a);
    const all = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((s) => pickChores(s)));
    expect(all.size).toBe(CHORE_IDS.length);
  });

  it('CPU time is seeded and reasonable', () => {
    const t = cpuChoreFrames('papers', 4);
    expect(t).toBe(cpuChoreFrames('papers', 4));
    expect(t).toBeLessThan(CHORE_LIMIT);
  });
});

describe('chores → rage', () => {
  const share = Math.trunc(RAGE_MAX / 3);

  it('faster gets the full share, slower a scaled share', () => {
    expect(choreRage(300, 600)).toBe(share);
    expect(choreRage(600, 300)).toBe(Math.trunc(share / 2));
    expect(choreRage(null, 300)).toBe(0);
    expect(choreRage(900, null)).toBe(share);
  });

  it('sums chores and finds who finished first', () => {
    const r = choresResult([[300, 600], [400, 400], [500, null]]);
    expect(r.rage[0]).toBe(share * 3);
    expect(r.rage[1]).toBe(Math.trunc(share / 2) + share);
    expect(r.first).toBe(0);
    expect(choresResult([[300, 300]]).first).toBe(-1);
    expect(choresResult([[500, 300], [300, 400]]).first).toBe(1);
  });

  it('live rage: banked from finished chores, the current one grows with progress', () => {
    expect(liveRage([], [0, 0])).toEqual({ banked: [0, 0], pending: [0, 0] });
    const half = liveRage([], [500, 250]);
    expect(half.banked).toEqual([0, 0]);
    expect(half.pending).toEqual([Math.trunc(share / 2), Math.trunc(share / 4)]);
    // finished chores are banked exactly as the summary will count them
    const times = [[300, 600], [400, 400]] as const;
    const live = liveRage(times, [1000, 0]);
    expect(live.banked).toEqual(choresResult(times).rage);
    expect(live.pending).toEqual([share, 0]);
    // never past full rage, progress is clamped
    expect(liveRage([[1, null], [1, null], [1, null]], [2000, -5]).pending).toEqual([RAGE_MAX - share * 3, 0]);
  });

  it('live rage grows frame by frame while a player works, and only ever up', () => {
    const r = new ChoreRace('dishes', 4);
    const bot = new ChoreBot(3, 2);
    let last = -1;
    let grew = 0;
    while (!r.c[0].done) {
      r.step(bot.read(r.c[0]), 0);
      const now = liveRage([], [r.c[0].progress(), r.c[1].progress()]).pending[0];
      expect(now).toBeGreaterThanOrEqual(last);
      if (now > last) grew += 1;
      last = now;
      expect(Number.isInteger(now)).toBe(true);
    }
    expect(grew).toBeGreaterThan(3);
    expect(last).toBe(share);
  });
});

describe('chore race', () => {
  it('after one finishes, the other has a few seconds left', () => {
    const r = new ChoreRace('sweep', 3);
    const bot = new ChoreBot(3, 1);
    while (!r.over) r.step(bot.read(r.c[0]), 0);
    expect(r.time(0)).not.toBeNull();
    expect(r.time(1)).toBeNull();
    expect(r.frame).toBe(r.time(0)! + RUSH_FRAMES);
  });

  it('two bots race and both finish', () => {
    const r = new ChoreRace('dishes', 8);
    const a = new ChoreBot(3, 1);
    const b = new ChoreBot(5, 2);
    while (!r.over) r.step(a.read(r.c[0]), b.read(r.c[1]));
    expect(r.time(0)).not.toBeNull();
    expect(r.time(1)).not.toBeNull();
    expect(r.time(0)!).toBeLessThan(r.time(1)!);
  });
});
