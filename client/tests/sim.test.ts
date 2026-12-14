import { describe, expect, it } from 'vitest';
import { DOWN, H, L, LEFT, RIGHT, UP } from '../src/sim/input-bits.ts';
import { FINISH_FRAMES, INTRO_FRAMES, MatchSim, P, ROUND_END_FRAMES, STAGE_L, STAGE_R, THROW_DMG, U } from '../src/sim/match-sim.ts';
import { S } from '../src/sim/fighter.ts';
import { CpuAI } from '../src/input/cpu-ai.ts';
import { feed, fight, motion, place, run } from './helpers.ts';

describe('movement', () => {
  it('round intro, then fight', () => {
    const sim = new MatchSim();
    expect(sim.phase).toBe(P.INTRO);
    run(sim, INTRO_FRAMES);
    expect(sim.phase).toBe(P.FIGHT);
  });

  it('walks forward and back', () => {
    const sim = fight();
    const x0 = sim.f[0].x;
    run(sim, 10, RIGHT);
    expect(sim.f[0].x).toBeGreaterThan(x0);
    expect(sim.f[0].state).toBe(S.WALK_F);
    const x1 = sim.f[0].x;
    run(sim, 10, LEFT);
    expect(sim.f[0].x).toBeLessThan(x1);
  });

  it('fighters do not overlap', () => {
    const sim = fight();
    run(sim, 200, RIGHT, LEFT);
    const minGap = (sim.f[0].def.half_w + sim.f[1].def.half_w) * U;
    expect(sim.f[1].x - sim.f[0].x).toBeGreaterThanOrEqual(minGap - 1);
  });

  it('jumps up and lands', () => {
    const sim = fight();
    run(sim, 1, UP);
    run(sim, 10);
    expect(sim.f[0].y).toBeGreaterThan(0);
    run(sim, 60);
    expect(sim.f[0].y).toBe(0);
    expect(sim.f[0].state).toBe(S.IDLE);
  });

  it('fighters stay on stage', () => {
    const sim = fight();
    run(sim, 400, LEFT, RIGHT);
    expect(sim.f[0].x).toBe(STAGE_L);
    expect(sim.f[1].x).toBe(STAGE_R);
  });
});

describe('normals and blocking', () => {
  it('jab hits and damages', () => {
    const sim = fight();
    place(sim, 90);
    const hp = sim.f[1].health;
    feed(sim, 0, [L]);
    run(sim, 40);
    expect(sim.f[1].health).toBeLessThan(hp);
    expect(sim.f[1].combo).toBe(0);
  });

  it('jab whiffs from far away', () => {
    const sim = fight();
    place(sim, 400);
    const hp = sim.f[1].health;
    feed(sim, 0, [L]);
    run(sim, 20);
    expect(sim.f[1].health).toBe(hp);
  });

  it('holding back blocks a mid', () => {
    const sim = fight();
    place(sim, 90);
    const hp = sim.f[1].health;
    sim.step(L, RIGHT); // P2 faces left, so RIGHT is back
    run(sim, 15, 0, RIGHT);
    expect(sim.f[1].health).toBe(hp);
  });

  it('standing block loses to a low', () => {
    const sim = fight();
    place(sim, 90);
    const hp = sim.f[1].health;
    sim.step(DOWN | L, RIGHT);
    run(sim, 15, DOWN, RIGHT);
    expect(sim.f[1].health).toBeLessThan(hp);
  });

  it('crouch block stops a low', () => {
    const sim = fight();
    place(sim, 90);
    const hp = sim.f[1].health;
    sim.step(DOWN | L, RIGHT | DOWN);
    run(sim, 15, DOWN, RIGHT | DOWN);
    expect(sim.f[1].health).toBe(hp);
  });

  it('L, L, H chain is a 3-hit combo', () => {
    const sim = fight();
    place(sim, 90);
    let maxCombo = 0;
    // Press each button right after the previous hit's freeze ends.
    for (const button of [L, L, H]) {
      sim.step(button, 0);
      for (let i = 0; i < 40; i++) {
        sim.step(0, 0);
        maxCombo = Math.max(maxCombo, sim.f[1].combo);
        if (sim.f[0].move_hit && sim.hitstop === 0) break;
      }
    }
    expect(maxCombo).toBeGreaterThanOrEqual(3);
  });

  it('buffered heavy wins over light during hit freeze', () => {
    const sim = fight();
    place(sim, 90);
    sim.step(L, 0);
    run(sim, 5); // jab connects, screen freezes
    sim.step(L, 0);
    sim.step(H, 0);
    run(sim, 10);
    expect(sim.f[0].move_id).toBe('5H');
  });
});

describe('specials', () => {
  it('quarter circle forward starts a special', () => {
    const sim = fight();
    place(sim, 300);
    feed(sim, 0, motion([2, 3, 6], L, 1));
    expect(sim.f[0].state).toBe(S.ATTACK);
    expect(sim.f[0].move_id).toBe('stretch_l');
  });

  it('rubber punch reaches 220 px', () => {
    const sim = fight();
    place(sim, 220);
    const hp = sim.f[1].health;
    feed(sim, 0, motion([2, 3, 6], L, 1));
    run(sim, 30);
    expect(sim.f[1].health).toBeLessThan(hp);
  });

  it('projectile spawns, is limited to one, and hits', () => {
    const sim = fight('zix', 'glorp');
    place(sim, 500);
    const hp = sim.f[1].health;
    feed(sim, 0, motion([2, 3, 6], L, 1));
    run(sim, 16);
    expect(sim.projectiles.length).toBe(1);
    feed(sim, 0, motion([2, 3, 6], L, 1));
    run(sim, 5);
    expect(sim.projectiles.length).toBeLessThanOrEqual(1);
    run(sim, 80);
    expect(sim.f[1].health).toBeLessThan(hp);
    expect(sim.projectiles.length).toBe(0);
  });

  it('uppercut is invulnerable and launches', () => {
    const sim = fight();
    place(sim, 90);
    feed(sim, 0, motion([6, 2, 3], L, 1));
    expect(sim.f[0].move_id).toBe('bounce_l');
    expect(sim.isInvulnerable(sim.f[0])).toBe(true);
    let launched = false;
    for (let i = 0; i < 20; i++) {
      sim.step(0, 0);
      if (sim.f[1].state === S.AIR_HIT) launched = true;
    }
    expect(launched).toBe(true);
  });

  it('teleport behind switches sides', () => {
    const sim = fight('zix', 'glorp');
    place(sim, 300);
    feed(sim, 0, motion([2, 1, 4], H, 1));
    expect(sim.f[0].move_id).toBe('blink_h');
    run(sim, 14);
    expect(sim.f[0].x).toBeGreaterThan(sim.f[1].x);
    expect(sim.f[0].facing).toBe(-1);
  });
});

describe('throws', () => {
  it('throw does damage, tech avoids it', () => {
    const sim = fight();
    place(sim, 90);
    const hp = sim.f[1].health;
    sim.step(RIGHT | H, 0);
    expect(sim.f[0].state).toBe(S.THROWING);
    expect(sim.f[1].state).toBe(S.THROWN);
    run(sim, 40);
    expect(sim.f[1].health).toBe(hp - THROW_DMG);

    const sim2 = fight();
    place(sim2, 90);
    sim2.step(RIGHT | H, 0);
    sim2.step(0, 0);
    sim2.step(0, H); // victim techs
    run(sim2, 30);
    expect(sim2.f[1].health).toBe(sim2.f[1].def.health);
  });

  it('out of range, forward + heavy is a normal', () => {
    const sim = fight();
    place(sim, 300);
    sim.step(RIGHT | H, 0);
    expect(sim.f[0].state).toBe(S.ATTACK);
    expect(sim.f[0].move_id).toBe('5H');
  });
});

describe('rounds', () => {
  it('KO ends the round and then the match', () => {
    const sim = fight();
    for (let r = 0; r < 2; r++) {
      place(sim, 90);
      sim.f[1].health = 10;
      sim.step(L, 0);
      run(sim, 30);
      if (r === 0) {
        expect(sim.phase).toBe(P.ROUND_END);
        run(sim, ROUND_END_FRAMES);
        expect(sim.round_no).toBe(2);
        run(sim, INTRO_FRAMES);
      } else {
        // The match-deciding KO opens the finisher window; no finisher → the match just ends.
        expect(sim.phase).toBe(P.FINISH_ME);
        run(sim, FINISH_FRAMES + 60);
      }
    }
    expect(sim.phase).toBe(P.MATCH_END);
    expect(sim.matchWinner()).toBe(0);
  });

  it('time out goes to the health lead', () => {
    const sim = fight();
    sim.f[0].health -= 100;
    sim.timer = 2;
    run(sim, 3);
    expect(sim.phase).toBe(P.ROUND_END);
    expect(sim.round_winner).toBe(1);
  });
});

describe('CPU', () => {
  it('two CPUs finish a whole match without errors', () => {
    for (const [c1, c2] of [['glorp', 'zix'], ['zix', 'glorp'], ['zix', 'zix'], ['fungo', 'bzyk'], ['bzyk', 'glorp'], ['zix', 'fungo']]) {
      const sim = new MatchSim(c1, c2);
      const a = new CpuAI(sim, 0, 1);
      const b = new CpuAI(sim, 1, 2);
      let frames = 0;
      while (sim.phase !== P.MATCH_END && frames < 60 * 60 * 10) {
        sim.step(a.read(), b.read());
        frames++;
      }
      expect(sim.phase).toBe(P.MATCH_END);
    }
  });

  it('same seed, same match', () => {
    const playCpu = () => {
      const sim = new MatchSim();
      const a = new CpuAI(sim, 0, 5);
      const b = new CpuAI(sim, 1, 6);
      for (let i = 0; i < 3000; i++) sim.step(a.read(), b.read());
      return sim.checksum();
    };
    expect(playCpu()).toBe(playCpu());
  });
});
