import { describe, expect, it } from 'vitest';
import { DOWN, H, L, LEFT, RIGHT, UP } from '../src/sim/input-bits.ts';
import { ALL, ORDER } from '../src/sim/fighter-defs.ts';
import { comboSteps, dirBits } from '../src/sim/combos.ts';
import { MatchSim, P, type SimEvent } from '../src/sim/match-sim.ts';
import { CpuAI } from '../src/input/cpu-ai.ts';
import { moveList } from '../src/view/move-text.ts';
import { S } from '../src/sim/fighter.ts';
import { fight, motion, place, run } from './helpers.ts';

/** Player 0 dials in a whole combo string: press, hold the direction, press the next once the hit lands. */
function dial(sim: MatchSim, moves: readonly string[], steps: ReturnType<typeof comboSteps>, p1 = 0): SimEvent[] {
  const events: SimEvent[] = [];
  const me = sim.f[0];
  for (let k = 0; k < steps.length; k++) {
    const dir = dirBits(steps[k].dir, me.facing);
    sim.step(dir | steps[k].btn, p1);
    events.push(...sim.events);
    for (let i = 0; i < 60; i++) {
      if (me.move_id === moves[k] && me.move_hit) break;
      sim.step(dir, p1);
      events.push(...sim.events);
    }
    expect(me.move_id, `step ${k + 1}`).toBe(moves[k]);
  }
  run(sim, 5);
  return events;
}

describe('combo strings (move data)', () => {
  for (const id of ORDER) {
    const def = ALL[id];
    it(`${id}: every string is reachable and every move exists`, () => {
      expect(def.combos.length).toBeGreaterThanOrEqual(3);
      for (const c of def.combos) {
        for (const m of c.moves) expect(def.moves[m], m).toBeDefined();
        expect(comboSteps(def, c).length).toBe(c.moves.length);
      }
      for (const m of Object.values(def.moves)) {
        for (const f of m.follow ?? []) expect(def.moves[f.to], f.to).toBeDefined();
      }
      for (const c of def.commands) expect(def.moves[c.move], c.move).toBeDefined();
      for (const s of def.specials) expect(def.moves[s].motion, s).toBeDefined();
    });
  }

  it('every fighter has its own strings and specials', () => {
    const names = (id: string) => ALL[id].combos.map((c) => c.name);
    const specials = (id: string) => ALL[id].specials.map((s) => ALL[id].moves[s].name);
    for (const a of ORDER) {
      for (const b of ORDER) {
        if (a === b) continue;
        expect(names(a).filter((n) => names(b).includes(n)), `${a}/${b}`).toEqual([]);
        expect(specials(a).filter((n) => specials(b).includes(n)), `${a}/${b}`).toEqual([]);
      }
    }
  });
});

describe('combo strings (in the sim)', () => {
  for (const id of ORDER) {
    for (const c of ALL[id].combos) {
      it(`${id}: «${c.name}» combos in full and gets announced`, () => {
        const sim = fight(id, id === 'zix' ? 'glorp' : 'zix');
        place(sim, 90);
        const events = dial(sim, c.moves, comboSteps(ALL[id], c));
        expect(Math.max(...events.filter((e) => e.type === 'hit').map((e) => (e.type === 'hit' ? e.combo ?? 0 : 0))))
          .toBe(c.moves.length);
        expect(events).toContainEqual({ type: 'string', who: 0, name: c.name });
      });
    }
  }

  it('half a string is not announced', () => {
    const sim = fight();
    place(sim, 90);
    const c = ALL.glorp.combos[0];
    const events = dial(sim, c.moves.slice(0, 2), comboSteps(ALL.glorp, c).slice(0, 2));
    expect(events.some((e) => e.type === 'string')).toBe(false);
  });

  it('a follow-up only comes out on contact', () => {
    const sim = fight();
    place(sim, 400); // too far: the jab whiffs
    sim.step(L, 0);
    run(sim, 3);
    sim.step(L, 0);
    run(sim, 3);
    expect(sim.f[0].move_id).not.toBe('slap2');
  });

  it('command normals: forward / back + light', () => {
    const sim = fight();
    place(sim, 300);
    sim.step(RIGHT | L, 0);
    expect(sim.f[0].move_id).toBe('whip1');
    const s2 = fight();
    place(s2, 300);
    s2.step(LEFT | L, 0); // facing right: LEFT is back
    expect(s2.f[0].move_id).toBe('hammer1');
  });

  it('close forward + heavy is still a throw', () => {
    const sim = fight();
    place(sim, 90);
    sim.step(RIGHT | H, 0);
    expect(sim.f[0].state).toBe(S.THROWING);
  });

  it('Glorp overhead hits a crouch-blocker; Glorp low sweep hits a stand-blocker', () => {
    const sim = fight();
    place(sim, 90);
    // P2 faces left: holding RIGHT is back.
    dial(sim, ['hammer1'], [{ dir: 'back', btn: L }], RIGHT | DOWN);
    expect(sim.f[1].combo).toBe(1);
    const s2 = fight();
    place(s2, 90);
    const c = ALL.glorp.combos[1];
    // Stand-blocking: the first two hits are blocked, the low sweep is not blockable standing.
    s2.step(RIGHT | L, RIGHT);
    for (let i = 0; i < 30 && !s2.f[0].move_hit; i++) s2.step(RIGHT, RIGHT);
    s2.step(L, RIGHT);
    for (let i = 0; i < 30 && !(s2.f[0].move_id === 'whip2' && s2.f[0].move_hit); i++) s2.step(0, RIGHT);
    s2.step(DOWN | H, RIGHT);
    for (let i = 0; i < 30 && !(s2.f[0].move_id === 'whip3' && s2.f[0].move_hit); i++) s2.step(DOWN, RIGHT);
    expect(c.moves[2]).toBe('whip3');
    expect(s2.f[1].state).toBe(S.AIR_HIT);
  });

  it('Glorp belly ram slides forward', () => {
    const sim = fight();
    place(sim, 500);
    const x0 = sim.f[0].x;
    for (const b of motion([2, 1, 4], H, 1)) sim.step(b, 0);
    expect(sim.f[0].move_id).toBe('belly_h');
    run(sim, 20);
    expect(sim.f[0].x - x0).toBeGreaterThan(150 * 100);
  });

  it('Zix eye beam knocks a jumping Glorp out of the air', () => {
    const sim = fight('zix', 'glorp');
    place(sim, 160);
    sim.step(0, UP | LEFT); // Glorp (P2, facing left) jumps forward
    for (const b of motion([6, 2, 3], L, 1)) sim.step(b, UP);
    let hit = false;
    for (let i = 0; i < 30; i++) {
      sim.step(0, 0);
      if (sim.events.some((e) => e.type === 'hit' && e.who === 0)) hit = true;
    }
    expect(hit).toBe(true);
  });

  it('strings stay deterministic through save / load', () => {
    const sim = fight();
    place(sim, 90);
    const snap = sim.saveState();
    const c = ALL.glorp.combos[2];
    dial(sim, c.moves, comboSteps(ALL.glorp, c));
    const after = sim.checksum();
    sim.loadState(snap);
    dial(sim, c.moves, comboSteps(ALL.glorp, c));
    expect(sim.checksum()).toBe(after);
  });
});

describe('CPU', () => {
  it('lands named combo strings against a dummy that walks in', () => {
    for (const id of ORDER) {
      const sim = fight(id, id === 'zix' ? 'glorp' : 'zix');
      const cpu = new CpuAI(sim, 0, 5);
      const names = new Set<string>();
      for (let i = 0; i < 6000 && sim.phase !== P.MATCH_END; i++) {
        // The dummy walks toward the CPU (a zoning Zix would otherwise keep it away all match).
        sim.step(cpu.read(), sim.f[0].x < sim.f[1].x ? LEFT : RIGHT);
        for (const e of sim.events) if (e.type === 'string') names.add(e.name);
      }
      expect(names.size, id).toBeGreaterThan(0);
    }
  });
});

describe('move list text', () => {
  it('shows every string and special with its inputs', () => {
    const rows = moveList(ALL.glorp);
    expect(rows[0].rows).toContainEqual({ name: 'Гумовий батіг', input: '→Л, Л, ↓С' });
    expect(rows[1].rows).toContainEqual({ name: 'Пузо-таран', input: '↓↙← Л / С' });
    const zix = moveList(ALL.zix);
    expect(zix[0].rows.map((r) => r.input)).toEqual(['Л, Л, Л', '→Л, ↓Л, С', '←Л, С']);
    expect(zix[1].rows.map((r) => r.name)).toContain('Промінь третього ока');
  });
});
