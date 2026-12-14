// Plain state of one fighter. All gameplay values are ints so the simulation is
// deterministic and can be saved/restored for rollback. Logic lives in MatchSim;
// this class only holds data.
import { DIR_MASK, DOWN } from './input-bits.ts';
import { getDef, type FighterDef, type MoveDef } from './fighter-defs.ts';

export const S = {
  IDLE: 0, WALK_F: 1, WALK_B: 2, CROUCH: 3, PREJUMP: 4, JUMP: 5, ATTACK: 6, LAND: 7,
  HITSTUN: 8, BLOCKSTUN: 9, AIR_HIT: 10, KNOCKDOWN: 11, THROWING: 12, THROWN: 13, KO: 14, WIN: 15,
  /** finisher: the loser stands woozy, the winner performs it, the loser gets turned into something silly */
  DIZZY: 16, FINISHING: 17, FINISHED: 18,
} as const;
export type FighterState = (typeof S)[keyof typeof S];

/** Everything about a fighter that changes during a match. Saved for rollback. */
export interface FighterData {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  state: FighterState;
  /** frames spent in the current state */
  sf: number;
  move_id: string;
  /** current move already connected (hit or block) */
  move_hit: boolean;
  health: number;
  /** remaining hitstun / blockstun / landing frames */
  stun: number;
  /** hits taken in the current combo */
  combo: number;
  /** pushback velocity, decays every frame */
  slide: number;
  /** packed numpad | buttons, newest last */
  hist: number[];
  /** raw input this frame */
  bits: number;
  /** buffered button presses */
  buf: number;
  buf_t: number;
  air_used: boolean;
  jump_dir: number;
  rounds: number;
  /** 0..RAGE_MAX; decays during the fight, adds damage */
  rage: number;
  /** frames left out of breath at the start of the fight (lost the chores race) */
  winded: number;
}

const ACTIONABLE: readonly FighterState[] = [S.IDLE, S.WALK_F, S.WALK_B, S.CROUCH];

export class Fighter implements FighterData {
  readonly def: FighterDef;
  readonly charId: string;

  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  facing = 1;
  state: FighterState = S.IDLE;
  sf = 0;
  move_id = '';
  move_hit = false;
  health = 0;
  stun = 0;
  combo = 0;
  slide = 0;
  hist: number[] = [];
  bits = 0;
  buf = 0;
  buf_t = 0;
  air_used = false;
  jump_dir = 8;
  rounds = 0;
  rage = 0;
  winded = 0;

  constructor(id: string) {
    this.charId = id;
    this.def = getDef(id);
    this.health = this.def.health;
  }

  /** A deep copy of every synced field. */
  save(): FighterData {
    return {
      x: this.x, y: this.y, vx: this.vx, vy: this.vy, facing: this.facing,
      state: this.state, sf: this.sf, move_id: this.move_id, move_hit: this.move_hit,
      health: this.health, stun: this.stun, combo: this.combo, slide: this.slide,
      hist: this.hist.slice(), bits: this.bits, buf: this.buf, buf_t: this.buf_t,
      air_used: this.air_used, jump_dir: this.jump_dir, rounds: this.rounds,
      rage: this.rage, winded: this.winded,
    };
  }

  load(d: FighterData): void {
    Object.assign(this, d);
    this.hist = d.hist.slice();
  }

  move(): MoveDef | null {
    return this.move_id === '' ? null : (this.def.moves[this.move_id] ?? null);
  }

  /** Current direction in numpad notation (5 when no history yet). */
  dir(): number {
    if (this.hist.length === 0) return 5;
    return this.hist[this.hist.length - 1] & DIR_MASK;
  }

  isCrouching(): boolean {
    if (this.state === S.CROUCH) return true;
    if (this.state === S.ATTACK && this.move_id.startsWith('2')) return true;
    if (this.state === S.BLOCKSTUN && (this.bits & DOWN)) return true;
    return false;
  }

  isAirborne(): boolean {
    return this.y > 0 || this.vy !== 0;
  }

  isActionable(): boolean {
    return ACTIONABLE.includes(this.state);
  }
}
