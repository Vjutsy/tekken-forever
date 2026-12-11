import { describe, expect, it } from 'vitest';
import { DOWN, H, L, LEFT, RIGHT } from '../src/sim/input-bits.ts';
import { ALL, ORDER } from '../src/sim/fighter-defs.ts';
import { S } from '../src/sim/fighter.ts';
import { fight, motion, place, run } from './helpers.ts';

describe('roster', () => {
  it('has four fighters, each with a name, a tagline and the three motions', () => {
    expect(ORDER).toEqual(['glorp', 'zix', 'fungo', 'bzyk']);
    for (const id of ORDER) {
      const d = ALL[id];
      expect(d.name.length).toBeGreaterThan(0);
      expect(d.tagline.length).toBeLessThanOrEqual(40); // fits under the menu card
      const motions = new Set(d.specials.map((s) => d.moves[s].motion));
      expect([...motions].sort()).toEqual(['dp', 'qcb', 'qcf']);
    }
  });
});

describe('Fungo', () => {
  it('low spore roll must be blocked crouching', () => {
    // P2 stand-blocks (holds back = RIGHT): the low spore gets through.
    const sim = fight('fungo', 'zix');
    place(sim, 300);
    for (const b of motion([2, 3, 6], H, 1)) sim.step(b, RIGHT);
    expect(sim.f[0].move_id).toBe('spore_h');
    let hit = false;
    for (let i = 0; i < 150 && !hit; i++) {
      sim.step(0, RIGHT);
      hit = sim.events.some((e) => e.type === 'hit' && e.who === 0);
    }
    expect(hit).toBe(true);
    // Crouch-blocking stops it.
    const s2 = fight('fungo', 'zix');
    place(s2, 300);
    for (const b of motion([2, 3, 6], H, 1)) s2.step(b, RIGHT | DOWN);
    let hit2 = false;
    for (let i = 0; i < 150; i++) {
      s2.step(0, RIGHT | DOWN);
      if (s2.events.some((e) => e.type === 'hit' && e.who === 0)) hit2 = true;
    }
    expect(hit2).toBe(false);
  });

  it('root bursts out of the floor far away', () => {
    const sim = fight('fungo', 'glorp');
    place(sim, 280); // out of reach of every normal
    for (const b of motion([2, 1, 4], H, 1)) sim.step(b, 0);
    expect(sim.f[0].move_id).toBe('root_h');
    run(sim, 30);
    expect(sim.f[1].state).toBe(S.AIR_HIT);
  });
});

describe('Bzyk', () => {
  it('express delivery dashes through an attack and knocks down', () => {
    const sim = fight('bzyk', 'glorp');
    place(sim, 260);
    const x0 = sim.f[0].x;
    for (const b of motion([2, 3, 6], L, 1)) sim.step(b, 0);
    expect(sim.f[0].move_id).toBe('rush_l');
    sim.step(0, H); // Glorp swings a heavy into the ram
    let downed = false;
    for (let i = 0; i < 30 && !downed; i++) {
      sim.step(0, 0);
      downed = sim.f[1].state === S.AIR_HIT || sim.f[1].state === S.KNOCKDOWN;
    }
    expect(sim.f[0].x - x0).toBeGreaterThan(100 * 100);
    expect(sim.f[0].health).toBe(ALL.bzyk.health);
    expect(downed).toBe(true);
  });

  it('four arms: a four-hit string', () => {
    expect(ALL.bzyk.combos[0].moves).toHaveLength(4);
  });

  it('the parcel flies toward the opponent and hits', () => {
    const sim = fight('bzyk', 'zix');
    place(sim, 400);
    for (const b of motion([2, 1, 4], L, 1)) sim.step(b, 0);
    expect(sim.f[0].move_id).toBe('parcel_l');
    let hit = false;
    for (let i = 0; i < 90 && !hit; i++) {
      sim.step(0, LEFT); // Zix walks forward into it
      hit = sim.events.some((e) => e.type === 'hit' && e.who === 0);
    }
    expect(hit).toBe(true);
  });
});
