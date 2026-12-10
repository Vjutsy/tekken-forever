import { describe, expect, it } from 'vitest';
import { H } from '../src/sim/input-bits.ts';
import { S } from '../src/sim/fighter.ts';
import { feed, fight, motion, place, run } from './helpers.ts';

describe('attacking limbs can be hit', () => {
  it('a whiffed long Rubber Fist gets its arm hit from outside body range', () => {
    const sim = fight('glorp', 'zix');
    place(sim, 400);
    const [glorp, zix] = sim.f;
    feed(sim, 0, motion([2, 3, 6], H, 1));
    while (!(glorp.state === S.ATTACK && glorp.move_id === 'stretch_h' && glorp.sf >= 19)) sim.step(0, 0);
    expect(zix.health).toBe(zix.def.health); // the fist missed
    sim.step(0, H);
    run(sim, 14);
    expect(glorp.health).toBeLessThan(glorp.def.health);
  });

  it('the same kick does not reach a fighter who is not attacking', () => {
    const sim = fight('glorp', 'zix');
    place(sim, 400);
    sim.step(0, H);
    run(sim, 14);
    expect(sim.f[0].health).toBe(sim.f[0].def.health);
  });

  it('there is no limb box before the move is active or after it ends', () => {
    const sim = fight('glorp', 'zix');
    place(sim, 400);
    const glorp = sim.f[0];
    sim.step(H, 0);
    expect(glorp.move_id).toBe('5H');
    expect(sim.limbBox(glorp)).toBeNull(); // startup
    while (glorp.sf < glorp.move()!.startup) sim.step(0, 0);
    expect(sim.limbBox(glorp)).not.toBeNull();
    while (glorp.state === S.ATTACK) sim.step(0, 0);
    expect(sim.limbBox(glorp)).toBeNull();
  });
});
