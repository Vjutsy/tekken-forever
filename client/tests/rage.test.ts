import { describe, expect, it } from 'vitest';
import { L, LEFT, RIGHT } from '../src/sim/input-bits.ts';
import { HEADSTART_FRAMES, INTRO_FRAMES, MatchSim, P, RAGE_DECAY, RAGE_MAX, ROUND_END_FRAMES } from '../src/sim/match-sim.ts';
import { feed, fight, place, run } from './helpers.ts';

/** Damage of one jab from player 0 with the given starting rage. */
function jabDamage(rage: number): number {
  const sim = fight('glorp', 'zix', { rage: [rage, 0] });
  place(sim, 90);
  sim.f[0].rage = rage; // ignore decay during the intro wait
  const hp = sim.f[1].health;
  feed(sim, 0, [L]);
  run(sim, 40);
  return hp - sim.f[1].health;
}

describe('rage', () => {
  it('starts at the value from match options, clamped', () => {
    const sim = new MatchSim('glorp', 'zix', { rage: [400, 5000] });
    expect(sim.f[0].rage).toBe(400);
    expect(sim.f[1].rage).toBe(RAGE_MAX);
    expect(new MatchSim().f[0].rage).toBe(0);
  });

  it('does not decay during the intro, decays during the fight', () => {
    const sim = new MatchSim('glorp', 'zix', { rage: [RAGE_MAX, 10] });
    run(sim, INTRO_FRAMES - 1);
    expect(sim.f[0].rage).toBe(RAGE_MAX);
    run(sim, 1 + 30);
    expect(sim.f[0].rage).toBeLessThan(RAGE_MAX);
    expect(sim.f[0].rage).toBeGreaterThanOrEqual(RAGE_MAX - 31 * RAGE_DECAY);
    expect(sim.f[1].rage).toBe(0); // never negative
  });

  it('full rage adds +50% damage, half rage +25%', () => {
    const sim = new MatchSim();
    sim.f[0].rage = RAGE_MAX;
    expect(sim.rageDamage(sim.f[0], 100)).toBe(150);
    sim.f[0].rage = RAGE_MAX / 2;
    expect(sim.rageDamage(sim.f[0], 100)).toBe(125);
    sim.f[0].rage = 0;
    expect(sim.rageDamage(sim.f[0], 100)).toBe(100);
  });

  it('an enraged jab hurts more (rage has decayed a little by impact)', () => {
    const base = jabDamage(0);
    const raged = jabDamage(RAGE_MAX);
    expect(base).toBeGreaterThan(0);
    expect(raged).toBeGreaterThan(base + Math.trunc(base * 45 / 100));
    expect(raged).toBeLessThanOrEqual(base + Math.trunc(base / 2));
  });

  it('is not refilled in the next round (only the first round gets chore rage)', () => {
    const sim = fight('glorp', 'zix', { rage: [RAGE_MAX, 0] });
    place(sim, 90);
    sim.f[1].health = 10;
    sim.step(L, 0);
    run(sim, 30);
    expect(sim.phase).toBe(P.ROUND_END);
    const left = sim.f[0].rage;
    run(sim, ROUND_END_FRAMES);
    expect(sim.round_no).toBe(2);
    expect(sim.f[0].rage).toBe(left);
    expect(left).toBeLessThan(RAGE_MAX);
  });

  it('is part of the saved state', () => {
    const sim = fight('glorp', 'zix', { rage: [700, 300] });
    const saved = sim.saveState();
    run(sim, 100);
    sim.loadState(saved);
    expect(sim.f[0].rage).toBe(700);
    expect(sim.f[1].rage).toBe(300);
  });
});

describe('chores head start', () => {
  it('the chores winner can act while the other is winded', () => {
    const sim = fight('glorp', 'zix', { first: 1 });
    expect(sim.f[0].winded).toBe(HEADSTART_FRAMES);
    expect(sim.f[1].winded).toBe(0);
    const x0 = sim.f[0].x;
    const x1 = sim.f[1].x;
    run(sim, 30, RIGHT, LEFT);
    expect(sim.f[0].x).toBe(x0); // winded: ignores input
    expect(sim.f[1].x).toBeLessThan(x1);
    run(sim, HEADSTART_FRAMES);
    expect(sim.f[0].winded).toBe(0);
    const x2 = sim.f[0].x;
    run(sim, 5, RIGHT);
    expect(sim.f[0].x).toBeGreaterThan(x2);
  });

  it('no head start by default', () => {
    const sim = fight();
    expect(sim.f[0].winded + sim.f[1].winded).toBe(0);
  });
});
