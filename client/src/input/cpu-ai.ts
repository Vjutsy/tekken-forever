// The CPU opponent. Reads the sim and returns input bits. Uses its own seeded RNG,
// so a match against the CPU with a given seed is reproducible.
//
// Three levels (see LEVELS): how often it sees an attack coming and blocks it the right
// way (low / high), how fast it reacts, whether it knocks jumpers out of the air and
// punishes a whiffed or blocked move, and how often it just stands there.
import { DIR_MASK, DOWN, H, L, LEFT, RIGHT, UP, fromNumpad } from '../sim/input-bits.ts';
import { MatchSim, P, U } from '../sim/match-sim.ts';
import { S, type Fighter } from '../sim/fighter.ts';
import { Rng } from '../sim/rng.ts';
import { comboSteps, dirBits } from '../sim/combos.ts';
import type { InputSource } from './input-source.ts';

export type CpuLevel = 1 | 2 | 3;

export interface CpuTuning {
  /** % chance to block an attack it has seen */
  block: number;
  /** frames into the opponent's move before the CPU notices it */
  react: number;
  /** % chance to pick the right guard (low / high) when it blocks */
  guard: number;
  /** % chance to anti-air a jump-in */
  antiAir: number;
  /** % chance to punish a move that missed or was blocked */
  punish: number;
  /** frames of idle between decisions */
  think: number;
  /** % chance to stand still instead of acting */
  idle: number;
}

export const LEVELS: Readonly<Record<CpuLevel, CpuTuning>> = {
  1: { block: 30, react: 12, guard: 55, antiAir: 5, punish: 10, think: 14, idle: 30 },
  2: { block: 60, react: 8, guard: 80, antiAir: 35, punish: 45, think: 6, idle: 8 },
  3: { block: 85, react: 5, guard: 95, antiAir: 75, punish: 85, think: 2, idle: 0 },
};

export const LEVEL_NAMES: Readonly<Record<CpuLevel, string>> = { 1: 'легкий', 2: 'середній', 3: 'важкий' };

/** The motion of the fighter's projectile special, if it has one. */
function projectileMotion(me: Fighter): string | undefined {
  for (const id of me.def.specials) {
    const m = me.def.moves[id];
    if (m.proj) return m.motion;
  }
  return undefined;
}

function zonesWithQcf(me: Fighter): boolean {
  return projectileMotion(me) === 'qcf';
}

export class CpuAI implements InputSource {
  readonly level: CpuLevel;
  private readonly t: CpuTuning;
  private queue: number[] = [];
  /** the queue is only walking / waiting, so a threat may cut it short */
  private soft = true;
  private rng: Rng;
  private cooldown = 0;
  /** the opponent's move we already decided about (so we roll once per move) */
  private seenMove = '';
  private seenAt = -1;

  constructor(
    private readonly sim: MatchSim,
    readonly meIdx = 1,
    seed = 1234,
    level: CpuLevel = 2,
  ) {
    this.rng = new Rng(seed);
    this.level = level;
    this.t = LEVELS[level];
  }

  read(): number {
    const sim = this.sim;
    if (sim.phase === P.FINISH_ME) return this.finish();
    if (sim.phase !== P.FIGHT) {
      this.queue.length = 0;
      return 0;
    }
    const me = sim.f[this.meIdx];
    const op = sim.f[1 - this.meIdx];
    const fwd = op.x > me.x ? RIGHT : LEFT;
    const back = fwd === RIGHT ? LEFT : RIGHT;
    const dist = Math.trunc(Math.abs(op.x - me.x) / U);

    if (this.queue.length === 0 || this.soft) {
      const r = this.react(me, op, fwd, back, dist);
      if (r) return this.next();
    }
    if (this.queue.length > 0) return this.next();
    if (this.cooldown > 0) {
      this.cooldown -= 1;
      return 0;
    }
    this.cooldown = this.t.think;
    this.decide(me, op, fwd, back, dist);
    return this.next();
  }

  /** «ДОБИВАЙ!»: the winning CPU does its finisher (with a little pause for drama). */
  private finish(): number {
    if (this.queue.length > 0) return this.next();
    const sim = this.sim;
    const me = sim.f[this.meIdx];
    const op = sim.f[1 - this.meIdx];
    if (sim.round_winner !== this.meIdx || op.state !== S.DIZZY || !me.isActionable()) return 0;
    const fin = me.def.finisher;
    this.set(0, 20, false);
    this.motion(fin.seq.slice(), fin.btn, op.x > me.x ? RIGHT : LEFT);
    return this.next();
  }

  /** Reactions that can cut a walk short: block, anti-air, punish. True if it queued something. */
  private react(me: Fighter, op: Fighter, fwd: number, back: number, dist: number): boolean {
    if (!me.isActionable() && me.state !== S.BLOCKSTUN) return false;
    const m = op.move();
    // An attack (or a projectile) is coming.
    const threat = (op.state === S.ATTACK && m && dist < 300 && op.sf >= this.t.react && !op.move_hit)
      || this.sim.projectiles.some((p) => p.o !== this.meIdx && Math.abs(p.x - me.x) < 260 * U);
    if (threat) {
      if (this.once(`blk:${op.move_id}:${this.sim.projectiles.length}`) && this.roll(this.t.block)) {
        // Low needs a crouch block, high (overheads, jump-ins) a standing one, mid either.
        const high = m?.guard === 'high' || (op.isAirborne() && op.state === S.ATTACK);
        let crouch = !high;
        if (!this.roll(this.t.guard)) crouch = !crouch;
        this.set(back | (crouch ? DOWN : 0), 12, true);
        return true;
      }
      return false;
    }
    // A jump coming in: knock it out of the air.
    if (op.isAirborne() && op.state === S.JUMP && dist < 230 && op.vy < 0 && me.isActionable()) {
      if (this.once(`air${op.sf < 6 ? 0 : 1}`) && this.roll(this.t.antiAir)) {
        this.queue.length = 0;
        this.soft = false;
        this.motion([6, 2, 3], H, fwd);
        return true;
      }
      return false;
    }
    // A move whiffed or got blocked and the opponent is still recovering: punish it.
    if (m && op.state === S.ATTACK && !op.isAirborne() && me.isActionable() && dist < 170) {
      const recovering = op.sf >= m.startup + m.active;
      const left = m.startup + m.active + m.recovery - op.sf;
      if (recovering && left >= 6 && this.once(`pun:${op.move_id}`) && this.roll(this.t.punish)) {
        this.queue.length = 0;
        this.soft = false;
        this.combo(me, fwd);
        return true;
      }
    }
    return false;
  }

  /** Free decisions: footsies, specials, strings, throws. */
  private decide(me: Fighter, op: Fighter, fwd: number, back: number, dist: number): void {
    if (!me.isActionable()) return;
    const r = this.rng.int(0, 99);
    if (this.roll(this.t.idle)) {
      this.set(0, 10, true);
      return;
    }
    // A zoner throws its projectile with the quarter circle forward (Zix, Fungo); a brawler
    // uses its forward specials up close. Read from the move data, so new fighters just work.
    const zoner = zonesWithQcf(me);
    const shooter = projectileMotion(me);
    if (dist > 380) {
      if (zoner && r < 40) this.motion([2, 3, 6], r < 20 ? L : H, fwd);
      else if (shooter === 'qcb' && r < 30) this.motion([2, 1, 4], r < 15 ? L : H, fwd);
      else if (r < 55) this.set(UP | fwd, 1, false);
      else this.set(fwd, 16, true);
    } else if (dist > 170) {
      if (!zoner && r < 25) this.motion([2, 3, 6], L, fwd);
      else if (zoner && r < 28) this.motion([2, 3, 6], r < 20 ? L : H, fwd);
      else if (zoner && r < 36) this.motion([2, 1, 4], L, fwd);
      else if (!zoner && r < 32) this.motion([2, 1, 4], L, fwd);
      else if (r < 60) this.set(fwd, 10, true);
      else if (r < 70) this.set(UP | fwd, 1, false);
      else if (r < 82) this.set(back, 10, true);
      else this.set(0, 8, true);
    } else {
      // Don't swing into a move that is already coming: wait it out behind a block.
      if (op.state === S.ATTACK && this.roll(this.t.block)) {
        this.set(back | DOWN, 10, true);
        return;
      }
      if (r < 30) this.combo(me, fwd);
      else if (r < 42) {
        this.press(DOWN | L);
        this.press(DOWN | H);
      } else if (r < 52 && dist < 110) {
        this.queue.push(fwd | H); // throw
        this.soft = false;
      } else if (r < 62) {
        this.press(DOWN | L);
      } else if (r < 78) {
        this.set(back | DOWN, 14, true);
      } else this.set(back, 10, true);
    }
  }

  private next(): number {
    const b = this.queue.shift() ?? 0;
    if (this.queue.length === 0) this.soft = true;
    return b;
  }

  /** Rolls a % chance. */
  private roll(pct: number): boolean {
    return this.rng.int(0, 99) < pct;
  }

  /** True the first time a key is seen in a row (one decision per opponent move). */
  private once(key: string): boolean {
    const fresh = key !== this.seenMove || this.sim.frame - this.seenAt > 40;
    if (fresh) {
      this.seenMove = key;
      this.seenAt = this.sim.frame;
    }
    return fresh;
  }

  /** Dials in one of the fighter's combo strings. */
  private combo(me: Fighter, fwd: number): void {
    const combos = me.def.combos;
    const c = combos[this.rng.int(0, combos.length - 1)];
    const facing = fwd === RIGHT ? 1 : -1;
    for (const st of comboSteps(me.def, c)) this.press(dirBits(st.dir, facing) | st.btn);
  }

  /** Replaces the queue with `bits` held for `frames`. */
  private set(bits: number, frames: number, soft: boolean): void {
    this.queue.length = 0;
    for (let i = 0; i < frames; i++) this.queue.push(bits);
    this.soft = soft;
  }

  /** Presses a button, then waits long enough for a chain to come out. */
  private press(bits: number): void {
    this.soft = false;
    this.queue.push(bits);
    for (let i = 0; i < 12; i++) this.queue.push(bits & DIR_MASK);
  }

  /** Motion in numpad notation relative to `fwd` (the direction toward the opponent). */
  private motion(dirs: number[], button: number, fwd: number): void {
    this.soft = false;
    const facing = fwd === RIGHT ? 1 : -1;
    for (const d of dirs) {
      this.queue.push(fromNumpad(d, facing));
      this.queue.push(fromNumpad(d, facing));
    }
    this.queue[this.queue.length - 1] |= button;
    for (let i = 0; i < 10; i++) this.queue.push(0);
  }
}
