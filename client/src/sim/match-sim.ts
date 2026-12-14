// Deterministic fighting-game simulation. One call to step() = one 60 Hz frame.
// Rules for this file (see CLAUDE.md):
//   - integers only (use div() for division), no Math.random, no clocks, no engine objects
//   - every piece of state is saved by saveState() so rollback can rewind it
import { BTN_MASK, DOWN, H, LEFT, RIGHT, toNumpad } from './input-bits.ts';
import { matches, matchesName } from './motion.ts';
import { Fighter, S, type FighterData, type FighterState } from './fighter.ts';
import type { Box, CmdDir, HitProps, ProjectileSpec } from './fighter-defs.ts';

export const U = 100; // sim units per pixel
export const STAGE_L = 70 * U;
export const STAGE_R = 1210 * U;
export const START_X = [440 * U, 840 * U] as const;
export const ROUND_FRAMES = 99 * 60;
export const ROUNDS_TO_WIN = 2;
export const INTRO_FRAMES = 70;
export const ROUND_END_FRAMES = 150;
export const HIST_LEN = 32;
export const BUF_FRAMES = 5;
export const MOTION_WINDOW = 14;
export const PREJUMP_FRAMES = 3;
export const THROW_RANGE = 115 * U;
export const THROW_FRAMES = 26;
export const THROW_TECH = 7;
export const THROW_DMG = 110;
export const KD_FRAMES = 40;
export const LAND_FRAMES = 3;
export const HITSTOP_HIT = 9;
export const HITSTOP_BLOCK = 6;
export const MIN_SCALING = 30;
/** Rage meter: 0..RAGE_MAX. Full rage adds RAGE_BONUS percent damage. */
export const RAGE_MAX = 1000;
export const RAGE_BONUS = 50;
/** Rage lost per frame while the round is on (1000 → 0 in about 25 s). */
export const RAGE_DECAY = 2;
/** Whoever finished the chores first strikes first: the other is winded this long in round 1. */
export const HEADSTART_FRAMES = 90;
/** «ДОБИВАЙ!»: after the match-deciding KO the winner has this long to do their finisher. */
export const FINISH_FRAMES = 420;
/** Frames the KO'd loser lies down before standing up woozy. */
export const DIZZY_AFTER = 30;
/** Length of a finisher, then the match ends. */
export const FINISHER_FRAMES = 150;
/** Frames the finisher input may take. */
export const FINISHER_WINDOW = 24;

/** Setup for one match, decided before the fight (chores). */
export interface MatchOptions {
  /** starting rage of each player, 0..RAGE_MAX */
  rage?: readonly [number, number];
  /** player who finished the chores first (gets a head start), -1/undefined = nobody */
  first?: number;
}

export const P = { INTRO: 0, FIGHT: 1, ROUND_END: 2, MATCH_END: 3, FINISH_ME: 4 } as const;
export type Phase = (typeof P)[keyof typeof P];

/** World rect [x0, y0, x1, y1] in sim units, y up. */
export type Rect = [number, number, number, number];

export interface Projectile {
  /** owner: 0 or 1 */
  o: number;
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  life: number;
  move: string;
}

/** Cosmetic output for the view (sparks, banners). Never read back by the sim. */
export type SimEvent =
  | { type: 'move'; who: number; move: string }
  | { type: 'teleport' | 'throw' | 'tech' | 'projectile' | 'ko' | 'land_hard'; who: number }
  | { type: 'hit'; who: number; x: number; y: number; heavy: boolean; combo?: number }
  | { type: 'block'; who: number; x: number; y: number }
  | { type: 'clash'; x: number; y: number }
  | { type: 'string'; who: number; name: string }
  | { type: 'finish_him'; who: number }
  | { type: 'finisher_start'; who: number }
  | { type: 'finisher'; who: number; name: string }
  | { type: 'fight' }
  | { type: 'round_end'; winner: number; timeout: boolean }
  | { type: 'round_start'; round: number }
  | { type: 'match_end'; winner: number };

export interface SimState {
  frame: number;
  phase: Phase;
  phase_t: number;
  timer: number;
  round_no: number;
  hitstop: number;
  round_winner: number;
  projectiles: Projectile[];
  fighters: [FighterData, FighterData];
}

/** Integer division that truncates toward zero (like C / GDScript). */
export function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

/** True if numpad direction `d` satisfies a command / string step direction. */
export function dirMatches(want: CmdDir | undefined, d: number): boolean {
  if (want === undefined) return true;
  if (want === 'fwd') return d === 6;
  if (want === 'back') return d === 4;
  return d <= 3;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function overlaps(a: readonly number[], b: readonly number[]): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}

const THROWABLE: readonly FighterState[] = [S.IDLE, S.WALK_F, S.WALK_B, S.CROUCH, S.ATTACK, S.LAND, S.PREJUMP];

export class MatchSim {
  f: [Fighter, Fighter];
  projectiles: Projectile[] = [];
  phase: Phase = P.INTRO;
  phase_t = 0;
  timer = 0;
  round_no = 1;
  frame = 0;
  hitstop = 0;
  /** 0, 1, or 2 for a draw */
  round_winner = -1;
  /** Cosmetic events of the last step. Not saved: a re-simulated frame recreates them. */
  events: SimEvent[] = [];

  constructor(c1 = 'glorp', c2 = 'zix', opts: MatchOptions = {}) {
    this.f = [new Fighter(c1), new Fighter(c2)];
    for (let i = 0; i < 2; i++) {
      const me = this.f[i];
      me.rage = clamp(opts.rage?.[i] ?? 0, 0, RAGE_MAX);
      if (opts.first === 1 - i) me.winded = HEADSTART_FRAMES;
    }
    this.resetRound();
  }

  // ------------------------------------------------------------ state io

  saveState(): SimState {
    return {
      frame: this.frame, phase: this.phase, phase_t: this.phase_t, timer: this.timer,
      round_no: this.round_no, hitstop: this.hitstop, round_winner: this.round_winner,
      projectiles: this.projectiles.map((p) => ({ ...p })),
      fighters: [this.f[0].save(), this.f[1].save()],
    };
  }

  loadState(s: SimState): void {
    this.frame = s.frame;
    this.phase = s.phase;
    this.phase_t = s.phase_t;
    this.timer = s.timer;
    this.round_no = s.round_no;
    this.hitstop = s.hitstop;
    this.round_winner = s.round_winner;
    this.projectiles = s.projectiles.map((p) => ({ ...p }));
    this.f[0].load(s.fighters[0]);
    this.f[1].load(s.fighters[1]);
  }

  /** 32-bit FNV-1a hash of the full state; equal on every machine for equal states. */
  checksum(): number {
    return hashState(this.saveState());
  }

  healthPermille(me: Fighter): number {
    return div(me.health * 1000, me.def.health);
  }

  matchWinner(): number {
    if (this.phase !== P.MATCH_END) return -1;
    const a = this.f[0].rounds;
    const b = this.f[1].rounds;
    if (a === b) return 2;
    return a > b ? 0 : 1;
  }

  // ------------------------------------------------------------ main step

  step(in0: number, in1: number): void {
    this.frame += 1;
    this.events = [];
    const fighting = this.phase === P.FIGHT;
    const live = (i: number) => (fighting && !this.f[i].winded) || (this.phase === P.FINISH_ME && i === this.round_winner);
    const ins = [live(0) ? in0 : 0, live(1) ? in1 : 0];

    for (let i = 0; i < 2; i++) this.recordInput(this.f[i], ins[i], this.hitstop > 0);

    if (this.hitstop > 0) {
      this.hitstop -= 1;
      return;
    }

    for (let i = 0; i < 2; i++) this.updateFacing(this.f[i], this.f[1 - i]);
    for (let i = 0; i < 2; i++) this.updateFighter(i);
    for (let i = 0; i < 2; i++) this.physics(this.f[i]);
    this.separate();
    this.updateProjectiles();
    if (this.phase === P.FIGHT) this.detectHits();
    this.updatePhase();
  }

  // ------------------------------------------------------------ input

  /**
   * During hitstop the button buffer does not decay, so a combo input pressed
   * while the screen is frozen still comes out.
   */
  private recordInput(me: Fighter, bits: number, frozen: boolean): void {
    const pressed = bits & ~me.bits & BTN_MASK;
    if (pressed) {
      me.buf |= pressed;
      me.buf_t = BUF_FRAMES;
    } else if (me.buf_t > 0 && !frozen) {
      me.buf_t -= 1;
      if (me.buf_t === 0) me.buf = 0;
    }
    me.bits = bits;
    me.hist.push(toNumpad(bits, me.facing) | (bits & BTN_MASK));
    if (me.hist.length > HIST_LEN) me.hist.shift();
  }

  private consumeBuf(me: Fighter): void {
    me.buf = 0;
    me.buf_t = 0;
  }

  // ------------------------------------------------------------ fighter logic

  private setState(me: Fighter, s: FighterState): void {
    if (me.state !== s) {
      me.state = s;
      me.sf = 0;
    }
  }

  private updateFacing(me: Fighter, op: Fighter): void {
    if (me.y === 0 && (me.isActionable() || me.state === S.PREJUMP)) {
      if (op.x > me.x) me.facing = 1;
      else if (op.x < me.x) me.facing = -1;
    }
  }

  private updateFighter(i: number): void {
    const me = this.f[i];
    const op = this.f[1 - i];
    me.sf += 1;
    switch (me.state) {
      case S.IDLE:
      case S.WALK_F:
      case S.WALK_B:
      case S.CROUCH:
        this.groundActions(i);
        break;
      case S.PREJUMP:
        if (me.sf >= PREJUMP_FRAMES) {
          const d = me.jump_dir;
          const fwd = d === 9 ? 1 : d === 7 ? -1 : 0;
          me.vx = fwd * me.facing * me.def.jump_vx;
          me.vy = me.def.jump_vy;
          me.air_used = false;
          this.setState(me, S.JUMP);
        }
        break;
      case S.JUMP:
        if (me.buf && !me.air_used) {
          this.startMove(i, me.buf & H ? 'jH' : 'jL');
          me.air_used = true;
        }
        break;
      case S.ATTACK:
        this.updateAttack(i);
        break;
      case S.LAND:
      case S.HITSTUN:
      case S.BLOCKSTUN:
        me.stun -= 1;
        if (me.stun <= 0) {
          me.combo = 0;
          this.setState(me, S.IDLE);
          this.groundActions(i);
        }
        break;
      case S.KNOCKDOWN:
        if (me.sf >= KD_FRAMES) {
          me.combo = 0;
          this.setState(me, S.IDLE);
        }
        break;
      case S.THROWING:
        this.updateThrow(me, op);
        break;
      default:
        break; // THROWN, AIR_HIT, KO, WIN: driven by physics / the other fighter
    }
  }

  private groundActions(i: number): void {
    const me = this.f[i];
    const op = this.f[1 - i];
    const d = me.dir();
    if (me.buf) {
      if (this.tryFinisher(i)) return;
      if (this.trySpecial(i)) return;
      if (me.buf & H && (d === 6 || d === 4) && this.canThrow(me, op)) {
        this.startThrow(me, op, d === 4);
        return;
      }
      // Heavy wins when both buttons are buffered (same rule as chains).
      const btn = me.buf & H ? H : me.buf & BTN_MASK;
      for (const c of me.def.commands) {
        if (c.btn === btn && dirMatches(c.dir, d)) {
          this.startMove(i, c.move);
          return;
        }
      }
      const crouch = d <= 3;
      const heavy = (me.buf & H) !== 0;
      this.startMove(i, (crouch ? '2' : '5') + (heavy ? 'H' : 'L'));
      return;
    }
    if (d >= 7) {
      me.jump_dir = d;
      me.vx = 0;
      this.setState(me, S.PREJUMP);
    } else if (d <= 3) {
      me.vx = 0;
      this.setState(me, S.CROUCH);
    } else if (d === 6) {
      me.vx = me.def.walk_f * me.facing;
      this.setState(me, S.WALK_F);
    } else if (d === 4) {
      me.vx = -me.def.walk_b * me.facing;
      this.setState(me, S.WALK_B);
    } else {
      me.vx = 0;
      this.setState(me, S.IDLE);
    }
  }

  /** In the «ДОБИВАЙ!» window: the winner's finisher input starts the finisher. */
  private tryFinisher(i: number): boolean {
    const me = this.f[i];
    const op = this.f[1 - i];
    const fin = me.def.finisher;
    if (this.phase !== P.FINISH_ME || i !== this.round_winner || op.state !== S.DIZZY) return false;
    if (!(me.buf & fin.btn) || !matches(me.hist, fin.seq, FINISHER_WINDOW)) return false;
    this.consumeBuf(me);
    me.facing = op.x > me.x ? 1 : -1;
    me.x = clamp(op.x - me.facing * 110 * U, STAGE_L, STAGE_R);
    me.vx = 0;
    me.move_id = '';
    this.setState(me, S.FINISHING);
    op.state = S.FINISHED;
    op.sf = 0;
    op.vx = 0;
    op.facing = -me.facing;
    this.events.push({ type: 'finisher_start', who: i });
    return true;
  }

  private trySpecial(i: number): boolean {
    const me = this.f[i];
    for (const id of me.def.specials) {
      const m = me.def.moves[id];
      if (!(me.buf & (m.btn ?? 0))) continue;
      if (m.proj && this.hasProjectile(i)) continue;
      if (m.motion && matchesName(me.hist, m.motion, MOTION_WINDOW)) {
        this.startMove(i, id);
        return true;
      }
    }
    return false;
  }

  private startMove(i: number, id: string): void {
    const me = this.f[i];
    this.consumeBuf(me);
    me.move_id = id;
    me.move_hit = false;
    me.state = S.ATTACK;
    me.sf = 0;
    if (!me.isAirborne()) me.vx = 0;
    this.events.push({ type: 'move', who: i, move: id });
  }

  private updateAttack(i: number): void {
    const me = this.f[i];
    const op = this.f[1 - i];
    const m = me.move()!;
    const startup = m.startup;
    const total = startup + m.active + m.recovery;

    if (m.teleport && me.sf === m.teleport.at) {
      const gap = 90 * U;
      if (m.teleport.side === 'behind') {
        me.x = op.x + me.facing * gap;
        me.facing = -me.facing;
      } else {
        me.x = op.x - me.facing * gap;
      }
      me.x = clamp(me.x, STAGE_L, STAGE_R);
      this.events.push({ type: 'teleport', who: i });
    }
    if (m.dash && me.sf < startup + m.active && !me.move_hit) {
      me.x = clamp(me.x + m.dash * me.facing, STAGE_L, STAGE_R);
    }
    if (me.sf === startup) {
      if (m.rise) {
        me.vx = m.rise[0] * me.facing;
        me.vy = m.rise[1];
      }
      if (m.proj) this.spawnProjectile(i, m.proj);
    }

    // Cancels: a normal that touched the opponent can chain or go into a special.
    if (me.move_hit && me.buf && me.sf < total) {
      if (m.cancel && this.trySpecial(i)) return;
      const d = me.dir();
      // Combo strings: a specific button (and direction) after this move goes into the next step.
      const btn = me.buf & H ? H : me.buf & BTN_MASK;
      for (const f of m.follow ?? []) {
        if (f.btn === btn && dirMatches(f.dir, d)) {
          this.startMove(i, f.to);
          return;
        }
      }
      for (const c of m.chain ?? []) {
        const wantHeavy = c.endsWith('H');
        const wantCrouch = c.startsWith('2');
        const heavy = (me.buf & H) !== 0;
        if (heavy === wantHeavy && (d <= 3) === wantCrouch) {
          this.startMove(i, c);
          return;
        }
      }
    }

    if (me.sf >= total) {
      if (me.isAirborne()) {
        me.state = S.JUMP;
        me.air_used = true;
      } else {
        this.setState(me, S.IDLE);
        this.groundActions(i);
      }
    }
  }

  // ------------------------------------------------------------ throws

  private canThrow(me: Fighter, op: Fighter): boolean {
    if (op.isAirborne() || me.isAirborne()) return false;
    if (Math.abs(op.x - me.x) > THROW_RANGE) return false;
    return THROWABLE.includes(op.state);
  }

  private startThrow(me: Fighter, op: Fighter, backThrow: boolean): void {
    this.consumeBuf(me);
    this.consumeBuf(op);
    me.vx = 0;
    op.vx = 0;
    op.vy = 0;
    me.move_id = backThrow ? 'throw_back' : 'throw';
    this.setState(me, S.THROWING);
    op.state = S.THROWN;
    op.sf = 0;
    op.move_id = '';
    this.events.push({ type: 'throw', who: this.f.indexOf(me) });
  }

  private updateThrow(me: Fighter, op: Fighter): void {
    op.sf = me.sf;
    op.x = me.x + me.facing * 70 * U;
    // Tech: the victim presses heavy in the first frames of the grab.
    if (me.sf <= THROW_TECH && op.buf & H) {
      this.consumeBuf(op);
      for (const who of [me, op]) {
        who.state = S.BLOCKSTUN;
        who.sf = 0;
        who.stun = 14;
      }
      me.slide = -me.facing * 1400;
      op.slide = me.facing * 1400;
      this.events.push({ type: 'tech', who: this.f.indexOf(me) });
      return;
    }
    if (me.sf >= THROW_FRAMES) {
      let dirx = me.facing;
      if (me.move_id === 'throw_back') {
        // Toss the victim over to the other side.
        op.x = me.x - me.facing * 70 * U;
        dirx = -me.facing;
      }
      op.x = clamp(op.x, STAGE_L, STAGE_R);
      this.damage(op, this.rageDamage(me, THROW_DMG));
      if (op.health > 0) {
        op.state = S.AIR_HIT;
        op.sf = 0;
        op.vx = dirx * 500;
        op.vy = 900;
        op.y = 1;
      }
      me.move_id = '';
      this.setState(me, S.IDLE);
      this.events.push({ type: 'hit', who: this.f.indexOf(me), x: op.x, y: 100 * U, heavy: true });
    }
  }

  // ------------------------------------------------------------ physics

  private physics(me: Fighter): void {
    if (me.state === S.THROWN) return;
    if (me.isAirborne()) {
      me.x += me.vx;
      me.y += me.vy;
      me.vy -= me.def.gravity;
      if (me.y <= 0 && me.vy < 0) {
        me.y = 0;
        me.vy = 0;
        me.vx = 0;
        this.onLand(me);
      }
    } else if (me.state === S.WALK_F || me.state === S.WALK_B) {
      me.x += me.vx;
    }
    me.x += me.slide;
    me.slide = div(me.slide * 3, 4);
    me.x = clamp(me.x, STAGE_L, STAGE_R);
  }

  private onLand(me: Fighter): void {
    switch (me.state) {
      case S.JUMP:
        me.stun = LAND_FRAMES;
        this.setState(me, S.LAND);
        break;
      case S.ATTACK:
        me.stun = me.move()?.rise ? 12 : 4;
        this.setState(me, S.LAND);
        break;
      case S.AIR_HIT:
        this.setState(me, S.KNOCKDOWN);
        this.events.push({ type: 'land_hard', who: this.f.indexOf(me) });
        break;
      case S.KO:
        me.sf = 0;
        break;
    }
  }

  private boxHeight(me: Fighter): number {
    if (me.isCrouching() || me.state === S.KNOCKDOWN) return me.def.crouch_h * U;
    return me.def.height * U;
  }

  /** Keeps fighters from overlapping. Jumping over the other fighter is allowed. */
  private separate(): void {
    const [a, b] = this.f;
    const grab = (x: Fighter) => x.state === S.THROWING || x.state === S.THROWN;
    if (grab(a) || grab(b)) return;
    if (a.state === S.KO || b.state === S.KO) return;
    const minGap = (a.def.half_w + b.def.half_w) * U;
    const dx = b.x - a.x;
    if (Math.abs(dx) >= minGap) return;
    if (!(a.y < b.y + this.boxHeight(b) && b.y < a.y + this.boxHeight(a))) return;
    const side = dx > 0 ? 1 : dx < 0 ? -1 : a.facing;
    const overlap = minGap - Math.abs(dx);
    const half = div(overlap, 2);
    a.x -= side * half;
    b.x += side * (overlap - half);
    // Walls: push the other one fully instead.
    if (a.x < STAGE_L) {
      b.x += STAGE_L - a.x;
      a.x = STAGE_L;
    } else if (a.x > STAGE_R) {
      b.x -= a.x - STAGE_R;
      a.x = STAGE_R;
    }
    if (b.x < STAGE_L) {
      a.x += STAGE_L - b.x;
      b.x = STAGE_L;
    } else if (b.x > STAGE_R) {
      a.x -= b.x - STAGE_R;
      b.x = STAGE_R;
    }
  }

  // ------------------------------------------------------------ boxes

  /** World rect from a fighter-relative px box. */
  private worldBox(me: Fighter, box: Box): Rect {
    const x0 = box[0] * U;
    const x1 = box[2] * U;
    const y0 = me.y + box[1] * U;
    const y1 = me.y + box[3] * U;
    if (me.facing > 0) return [me.x + x0, y0, me.x + x1, y1];
    return [me.x - x1, y0, me.x - x0, y1];
  }

  hurtbox(me: Fighter): Rect {
    const hw = me.def.half_w;
    return this.worldBox(me, [-hw, 0, hw, div(this.boxHeight(me), U)]);
  }

  /**
   * The attacking limb is hittable too, from the first active frame to the end of recovery,
   * so a long poke that misses can be punished by hitting the arm or leg (not only the body).
   */
  limbBox(me: Fighter): Rect | null {
    if (me.state !== S.ATTACK) return null;
    const m = me.move();
    if (!m || !m.box || m.teleport) return null;
    if (me.sf < m.startup || me.sf >= m.startup + m.active + m.recovery) return null;
    return this.worldBox(me, m.box);
  }

  /** True if a rect touches the fighter's body or attacking limb. */
  touches(r: Rect, d: Fighter): boolean {
    if (overlaps(r, this.hurtbox(d))) return true;
    const limb = this.limbBox(d);
    return limb !== null && overlaps(r, limb);
  }

  /** Active hitbox of the current move, or null if none. */
  hitbox(me: Fighter): Rect | null {
    if (me.state !== S.ATTACK || me.move_hit) return null;
    const m = me.move();
    if (!m || !m.box) return null;
    if (me.sf < m.startup || me.sf >= m.startup + m.active) return null;
    return this.worldBox(me, m.box);
  }

  isInvulnerable(me: Fighter, juggle = false): boolean {
    switch (me.state) {
      case S.KNOCKDOWN:
      case S.THROWN:
      case S.THROWING:
      case S.KO:
      case S.WIN:
        return true;
      case S.AIR_HIT:
        return !juggle;
      case S.ATTACK: {
        const inv = me.move()?.invuln;
        return !!inv && me.sf >= inv[0] && me.sf <= inv[1];
      }
    }
    return false;
  }

  private isBlocking(d: Fighter, fromX: number, guard: string): boolean {
    if (d.isAirborne()) return false;
    if (!(d.isActionable() || d.state === S.BLOCKSTUN)) return false;
    const away = d.x > fromX ? 1 : d.x < fromX ? -1 : -d.facing;
    const holdingAway = ((d.bits & RIGHT) !== 0 && away > 0) || ((d.bits & LEFT) !== 0 && away < 0);
    if (!holdingAway) return false;
    const crouching = (d.bits & DOWN) !== 0;
    if (guard === 'low' && !crouching) return false;
    if (guard === 'high' && crouching) return false;
    return true;
  }

  // ------------------------------------------------------------ hits

  private detectHits(): void {
    const landed: number[] = [];
    for (let i = 0; i < 2; i++) {
      const a = this.f[i];
      const d = this.f[1 - i];
      const hb = this.hitbox(a);
      if (!hb) continue;
      if (this.isInvulnerable(d, !!a.move()?.launch)) continue;
      if (this.touches(hb, d)) landed.push(i);
    }
    // Resolve after checking both so trades are fair (same frame = both hit).
    for (const i of landed) {
      const a = this.f[i];
      a.move_hit = true;
      this.applyHit(i, a.move()!, a.facing, true);
    }
  }

  private applyHit(ai: number, p: HitProps, dirx: number, melee: boolean): void {
    const a = this.f[ai];
    const d = this.f[1 - ai];
    const fromX = melee ? a.x : d.x - dirx;
    const push = p.push ?? 700;
    const hbY = d.y + div(this.boxHeight(d) * 2, 3);
    if (this.isBlocking(d, fromX, p.guard ?? 'mid')) {
      d.state = S.BLOCKSTUN;
      d.sf = 0;
      d.stun = p.blockstun;
      d.vx = 0;
      d.slide = dirx * push;
      if (p.special || !melee) this.damage(d, this.rageDamage(a, div(p.dmg, 8)));
      this.hitstop = HITSTOP_BLOCK;
      this.events.push({ type: 'block', who: ai, x: d.x - dirx * 30 * U, y: hbY });
    } else {
      d.combo += 1;
      const scale = Math.max(MIN_SCALING, 100 - 12 * (d.combo - 1));
      this.damage(d, this.rageDamage(a, div(p.dmg * scale, 100)));
      let launch = p.launch;
      if (d.health <= 0) {
        // damage() already set KO
      } else if (launch || d.isAirborne() || p.knockdown) {
        if (!launch) launch = d.isAirborne() ? [350, 1000] : [300, 900];
        d.state = S.AIR_HIT;
        d.sf = 0;
        d.vx = dirx * launch[0];
        d.vy = launch[1];
        d.y = Math.max(d.y, 1);
      } else {
        d.state = S.HITSTUN;
        d.sf = 0;
        d.stun = p.hitstun;
        d.vx = 0;
        d.slide = dirx * push;
      }
      this.hitstop = HITSTOP_HIT;
      this.events.push({ type: 'hit', who: ai, x: d.x - dirx * 25 * U, y: hbY, heavy: p.dmg >= 70, combo: d.combo });
      if (melee) {
        // A whole combo string landed: the announcer calls its name (cosmetic only).
        for (const c of a.def.combos) {
          if (c.moves[c.moves.length - 1] === a.move_id && d.combo >= c.moves.length) {
            this.events.push({ type: 'string', who: ai, name: c.name });
          }
        }
      }
    }
    // Corner pushback: if the defender is at the wall, the attacker slides back.
    if (melee && (d.x <= STAGE_L + 20 * U || d.x >= STAGE_R - 20 * U)) {
      a.slide = div(-dirx * push, 2);
    }
  }

  /** Damage after the attacker's rage bonus. */
  rageDamage(a: Fighter, amount: number): number {
    return amount + div(amount * RAGE_BONUS * a.rage, 100 * RAGE_MAX);
  }

  private damage(d: Fighter, amount: number): void {
    d.health = Math.max(0, d.health - amount);
    if (d.health === 0 && d.state !== S.KO) {
      d.state = S.KO;
      d.sf = 0;
      d.vx = -d.facing * 400;
      d.vy = 1400;
      d.y = Math.max(d.y, 1);
      d.stun = 0;
      this.events.push({ type: 'ko', who: this.f.indexOf(d) });
    }
  }

  // ------------------------------------------------------------ projectiles

  private hasProjectile(i: number): boolean {
    return this.projectiles.some((p) => p.o === i);
  }

  private spawnProjectile(i: number, spec: ProjectileSpec): void {
    const me = this.f[i];
    this.projectiles.push({
      o: i,
      x: me.x + me.facing * spec.x * U,
      y: me.y + spec.y * U,
      vx: me.facing * spec.vx,
      w: spec.w * U,
      h: spec.h * U,
      life: spec.life,
      move: me.move_id,
    });
    this.events.push({ type: 'projectile', who: i });
  }

  private projBox(p: Projectile): Rect {
    return [p.x - p.w, p.y - p.h, p.x + p.w, p.y + p.h];
  }

  private updateProjectiles(): void {
    const keep: Projectile[] = [];
    for (const p of this.projectiles) {
      p.x += p.vx;
      p.life -= 1;
      if (p.life > 0 && p.x > STAGE_L - 100 * U && p.x < STAGE_R + 100 * U) keep.push(p);
    }
    this.projectiles = keep;
    if (this.phase !== P.FIGHT) return;
    // Two projectiles cancel each other out.
    if (this.projectiles.length >= 2) {
      const gone = new Set<number>();
      const ps = this.projectiles;
      for (let a = 0; a < ps.length; a++) {
        for (let b = a + 1; b < ps.length; b++) {
          if (ps[a].o !== ps[b].o && overlaps(this.projBox(ps[a]), this.projBox(ps[b]))) {
            gone.add(a);
            gone.add(b);
            this.events.push({ type: 'clash', x: div(ps[a].x + ps[b].x, 2), y: ps[a].y });
          }
        }
      }
      if (gone.size > 0) this.projectiles = ps.filter((_, k) => !gone.has(k));
    }
    const rest: Projectile[] = [];
    for (const p of this.projectiles) {
      const d = this.f[1 - p.o];
      if (!this.isInvulnerable(d) && this.touches(this.projBox(p), d)) {
        const spec = this.f[p.o].def.moves[p.move].proj!;
        this.applyHit(p.o, spec, p.vx > 0 ? 1 : -1, false);
      } else {
        rest.push(p);
      }
    }
    this.projectiles = rest;
  }

  // ------------------------------------------------------------ rounds

  private updatePhase(): void {
    switch (this.phase) {
      case P.INTRO:
        this.phase_t -= 1;
        if (this.phase_t <= 0) {
          this.phase = P.FIGHT;
          this.events.push({ type: 'fight' });
        }
        break;
      case P.FIGHT: {
        this.timer -= 1;
        for (const me of this.f) {
          me.rage = Math.max(0, me.rage - RAGE_DECAY);
          if (me.winded > 0) me.winded -= 1;
        }
        const ko0 = this.f[0].health <= 0;
        const ko1 = this.f[1].health <= 0;
        if (ko0 || ko1 || this.timer <= 0) {
          if (ko0 && ko1) this.round_winner = 2;
          else if (ko1) this.round_winner = 0;
          else if (ko0) this.round_winner = 1;
          else {
            // Time out: compare health as a share of each fighter's max.
            const r0 = this.healthPermille(this.f[0]);
            const r1 = this.healthPermille(this.f[1]);
            this.round_winner = r0 === r1 ? 2 : r0 > r1 ? 0 : 1;
          }
          if (this.round_winner === 2) {
            this.f[0].rounds += 1;
            this.f[1].rounds += 1;
          } else {
            this.f[this.round_winner].rounds += 1;
          }
          const w = this.round_winner;
          if (w !== 2 && this.timer > 0 && this.f[w].rounds >= ROUNDS_TO_WIN) {
            // Match-deciding KO: «ДОБИВАЙ!»
            this.phase = P.FINISH_ME;
            this.phase_t = FINISH_FRAMES;
            this.projectiles = [];
            this.events.push({ type: 'finish_him', who: w });
            break;
          }
          this.phase = P.ROUND_END;
          this.phase_t = ROUND_END_FRAMES;
          this.events.push({ type: 'round_end', winner: this.round_winner, timeout: this.timer <= 0 });
        }
        break;
      }
      case P.FINISH_ME: {
        this.phase_t -= 1;
        const w = this.f[this.round_winner];
        const l = this.f[1 - this.round_winner];
        if (l.state === S.KO && l.y === 0 && l.sf >= DIZZY_AFTER && this.phase_t > 0) {
          l.state = S.DIZZY;
          l.sf = 0;
          l.vx = 0;
          l.facing = w.x > l.x ? 1 : -1;
        }
        if (w.state === S.FINISHING) {
          if (w.sf >= FINISHER_FRAMES) {
            this.setState(w, S.WIN);
            this.phase = P.ROUND_END;
            this.phase_t = ROUND_END_FRAMES;
            this.events.push({ type: 'finisher', who: this.round_winner, name: w.def.finisher.name });
          }
        } else if (this.phase_t <= 0) {
          // Too slow: the loser just falls down.
          if (l.state === S.DIZZY) {
            l.state = S.KO;
            l.sf = 0;
          }
          this.phase = P.ROUND_END;
          this.phase_t = 60;
          this.events.push({ type: 'round_end', winner: this.round_winner, timeout: false });
        }
        break;
      }
      case P.ROUND_END:
        this.phase_t -= 1;
        if (this.round_winner !== 2) {
          const w = this.f[this.round_winner];
          if (w.isActionable() && w.y === 0) {
            this.setState(w, S.WIN);
            w.vx = 0;
          }
        }
        if (this.phase_t <= 0) {
          if (this.f[0].rounds >= ROUNDS_TO_WIN || this.f[1].rounds >= ROUNDS_TO_WIN) {
            this.phase = P.MATCH_END;
            this.events.push({ type: 'match_end', winner: this.matchWinner() });
          } else {
            this.round_no += 1;
            this.resetRound();
            this.events.push({ type: 'round_start', round: this.round_no });
          }
        }
        break;
    }
  }

  private resetRound(): void {
    this.projectiles = [];
    this.phase = P.INTRO;
    this.phase_t = INTRO_FRAMES;
    this.timer = ROUND_FRAMES;
    this.hitstop = 0;
    this.round_winner = -1;
    for (let i = 0; i < 2; i++) {
      const me = this.f[i];
      me.x = START_X[i];
      me.y = 0;
      me.vx = 0;
      me.vy = 0;
      me.slide = 0;
      me.facing = i === 0 ? 1 : -1;
      me.state = S.IDLE;
      me.sf = 0;
      me.move_id = '';
      me.move_hit = false;
      me.health = me.def.health;
      me.stun = 0;
      me.combo = 0;
      me.buf = 0;
      me.buf_t = 0;
      me.air_used = false;
      if (this.round_no > 1) me.winded = 0;
    }
  }
}

/** FNV-1a over a canonical JSON string. Key order is fixed by saveState(). */
export function hashState(s: SimState): number {
  const str = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
