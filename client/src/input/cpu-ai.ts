// A simple sparring partner for single-player and phone testing. Reads the sim
// and returns input bits. Uses its own seeded RNG, so a match against the CPU
// with a given seed is reproducible.
import { DIR_MASK, DOWN, H, L, LEFT, RIGHT, UP, fromNumpad } from '../sim/input-bits.ts';
import { MatchSim, P, U } from '../sim/match-sim.ts';
import { S } from '../sim/fighter.ts';
import { Rng } from '../sim/rng.ts';
import { comboSteps, dirBits } from '../sim/combos.ts';
import type { InputSource } from './input-source.ts';

export class CpuAI implements InputSource {
  /** 1 easy .. 3 hard */
  level = 2;
  private queue: number[] = [];
  private rng: Rng;
  private cooldown = 0;

  constructor(
    private readonly sim: MatchSim,
    readonly meIdx = 1,
    seed = 1234,
  ) {
    this.rng = new Rng(seed);
  }

  read(): number {
    const q = this.queue;
    if (q.length > 0) return q.shift()!;
    const sim = this.sim;
    const me = sim.f[this.meIdx];
    const op = sim.f[1 - this.meIdx];
    const fwd = op.x > me.x ? RIGHT : LEFT;
    if (sim.phase === P.FINISH_ME && sim.round_winner === this.meIdx && op.state === S.DIZZY && me.isActionable()) {
      // Finish them (with a little pause for drama).
      const fin = me.def.finisher;
      this.hold(0, 20);
      this.motion(fin.seq.slice(), fin.btn, fwd);
      return q.shift()!;
    }
    if (sim.phase !== P.FIGHT) return 0;
    const back = fwd === RIGHT ? LEFT : RIGHT;
    const dist = Math.trunc(Math.abs(op.x - me.x) / U);
    const r = this.rng.int(0, 99);
    const react = 35 + this.level * 15;

    // Defend when the opponent is swinging nearby.
    if (op.state === S.ATTACK && dist < 260 && r < react) {
      const low = op.move_id.startsWith('2');
      this.hold(back | (low ? DOWN : 0), 10);
      return q.shift()!;
    }
    if (sim.projectiles.length > 0 && r < react) {
      this.hold(back, 12);
      return q.shift()!;
    }

    if (this.cooldown > 0) {
      this.cooldown -= 1;
      return 0;
    }
    this.cooldown = 8 - this.level * 2;

    const glorp = me.charId === 'glorp';
    const hasProj = me.charId === 'zix';
    if (dist > 380) {
      if (hasProj && r < 30) this.motion([2, 3, 6], r < 15 ? L : H, fwd);
      else if (r < 45) this.hold(UP | fwd, 1);
      else this.hold(fwd, 14);
    } else if (dist > 150) {
      if (r < 25) this.hold(fwd, 10);
      else if (r < 40) this.hold(UP | fwd, 1);
      else if (r < 60) this.motion(glorp ? [2, 3, 6] : [2, 1, 4], L, fwd);
      else if (r < 75) this.hold(back, 10);
      else this.hold(0, 8);
    } else {
      if (r < 25) {
        // Dial in one of the fighter's combo strings.
        const combos = me.def.combos;
        const c = combos[this.rng.int(0, combos.length - 1)];
        const facing = fwd === RIGHT ? 1 : -1;
        for (const st of comboSteps(me.def, c)) this.press(dirBits(st.dir, facing) | st.btn);
      } else if (r < 40) {
        this.press(DOWN | L);
        this.press(DOWN | H);
      } else if (r < 50) {
        q.push(fwd | H);
      } else if (r < 58 && glorp) {
        this.motion([6, 2, 3], H, fwd);
      } else if (r < 75) {
        this.hold(back | DOWN, 12);
      } else {
        this.hold(back, 10);
      }
    }
    return q.length === 0 ? 0 : q.shift()!;
  }

  private hold(bits: number, frames: number): void {
    for (let i = 0; i < frames; i++) this.queue.push(bits);
  }

  /** Presses a button, then waits long enough for a chain to come out. */
  private press(bits: number): void {
    this.queue.push(bits);
    for (let i = 0; i < 12; i++) this.queue.push(bits & DIR_MASK);
  }

  /** Motion in numpad notation relative to `fwd` (the direction toward the opponent). */
  private motion(dirs: number[], button: number, fwd: number): void {
    const facing = fwd === RIGHT ? 1 : -1;
    for (const d of dirs) {
      this.queue.push(fromNumpad(d, facing));
      this.queue.push(fromNumpad(d, facing));
    }
    this.queue[this.queue.length - 1] |= button;
    for (let i = 0; i < 10; i++) this.queue.push(0);
  }
}
