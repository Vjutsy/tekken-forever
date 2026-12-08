import { describe, expect, it } from 'vitest';
import {
  CHORE_IDS, CHORE_LIMIT, CHORES_PER_MATCH, Dishes, Socks, Trash, Bed, Plants,
  ChoreRace, RUSH_FRAMES, choreRage, choresResult, cpuChoreFrames, makeChore, pickChores, type Chore,
} from '../src/sim/chores.ts';
import { H, L, LEFT, RIGHT, UP, DOWN } from '../src/sim/input-bits.ts';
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
    const c = makeChore('socks', 1);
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

  it('socks: wrong basket freezes the player', () => {
    const c = new Socks(3);
    tap(c, c.colors[0] === 0 ? RIGHT : LEFT);
    expect(c.mistakes).toBe(1);
    expect(c.penalty).toBeGreaterThan(0);
    const right = c.colors[0] === 0 ? LEFT : RIGHT;
    tap(c, right); // ignored while frozen
    expect(c.index).toBe(0);
  });

  it('trash: pressing far from the bag is a miss', () => {
    const c = new Trash(1);
    while (Math.abs(c.pos - Trash.TARGET) < 300) c.step(0);
    tap(c, L);
    expect(c.bags).toBe(0);
    expect(c.mistakes).toBe(1);
  });

  it('bed: a wrong arrow restarts the sequence', () => {
    const c = new Bed(2);
    tap(c, c.seqs[0][0]);
    expect(c.index).toBe(1);
    const wrong = [UP, DOWN, LEFT, RIGHT].find((d) => d !== c.seqs[0][1])!;
    tap(c, wrong);
    expect(c.index).toBe(0);
  });

  it('plants: overflow spills the water', () => {
    const c = new Plants(1);
    for (let i = 0; i < 1000 / Plants.FILL + 5; i++) c.step(L);
    expect(c.plant).toBe(0);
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
    const t = cpuChoreFrames('bed', 4);
    expect(t).toBe(cpuChoreFrames('bed', 4));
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
});

describe('chore race', () => {
  it('after one finishes, the other has a few seconds left', () => {
    const r = new ChoreRace('socks', 3);
    const bot = new ChoreBot(3, 1);
    while (!r.over) r.step(bot.read(r.c[0]), 0);
    expect(r.time(0)).not.toBeNull();
    expect(r.time(1)).toBeNull();
    expect(r.frame).toBe(r.time(0)! + RUSH_FRAMES);
  });

  it('two bots race and both finish', () => {
    const r = new ChoreRace('bed', 8);
    const a = new ChoreBot(3, 1);
    const b = new ChoreBot(5, 2);
    while (!r.over) r.step(a.read(r.c[0]), b.read(r.c[1]));
    expect(r.time(0)).not.toBeNull();
    expect(r.time(1)).not.toBeNull();
    expect(r.time(0)!).toBeLessThan(r.time(1)!);
  });
});
