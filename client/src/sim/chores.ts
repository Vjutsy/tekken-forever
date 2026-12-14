// Household chores: four tiny speed games (from the owner's sketches). Each match draws CHORES_PER_MATCH of them.
// Both players play the same chore at the same time, with the same seed (same
// layout), and race. Deterministic: one step() per 60 Hz frame with InputBits,
// ints only, no clocks, so results can be checked on both peers later.
import { H, L, LEFT, RIGHT } from './input-bits.ts';
import { Rng } from './rng.ts';
import { RAGE_MAX, div } from './match-sim.ts';

export const CHORE_IDS = ['dishes', 'sweep', 'papers', 'plants'] as const;
export type ChoreId = (typeof CHORE_IDS)[number];
export const CHORES_PER_MATCH = 3;
/** Time limit of one chore. Not finished in time = no rage for it. */
export const CHORE_LIMIT = 20 * 60;

export const CHORE_INFO: Readonly<Record<ChoreId, { name: string; how: string }>> = {
  dishes: { name: 'Помити миску', how: 'Чергуй легкий і сильний удар, щоб терти' },
  sweep: { name: 'Підмести підлогу', how: 'Чергуй ← і →, щоб махати віником' },
  papers: { name: 'Розібрати папірці', how: 'Тисни легкий удар, коли печатка над аркушем' },
  plants: { name: 'Полити квіти', how: 'Тримай легкий удар і відпусти в зеленій зоні' },
};

/** Base for all chores: edge-detected presses, error freeze, timer. */
export abstract class Chore {
  abstract readonly id: ChoreId;
  frames = 0;
  done = false;
  /** frames frozen after a mistake */
  penalty = 0;
  mistakes = 0;
  protected prev = 0;
  protected readonly rng: Rng;

  constructor(seed: number) {
    this.rng = new Rng(seed);
  }

  get failed(): boolean {
    return !this.done && this.frames >= CHORE_LIMIT;
  }

  get over(): boolean {
    return this.done || this.failed;
  }

  step(bits: number): void {
    if (this.over) return;
    this.frames += 1;
    const pressed = bits & ~this.prev;
    this.prev = bits;
    this.tick(bits);
    if (this.penalty > 0) {
      this.penalty -= 1;
      return;
    }
    this.update(bits, pressed);
  }

  protected miss(frames: number): void {
    this.penalty = frames;
    this.mistakes += 1;
  }

  /** Runs every frame, even when frozen (moving targets). */
  protected tick(_bits: number): void {}
  protected abstract update(bits: number, pressed: number): void;
  /** 0..1000 */
  abstract progress(): number;
}

/** Alternate L and H to scrub the bowl clean. */
export class Dishes extends Chore {
  readonly id = 'dishes';
  static readonly SCRUBS = 24;
  scrubs = 0;
  last = 0;

  protected update(_bits: number, pressed: number): void {
    const b = pressed & (L | H);
    if (b !== L && b !== H) return;
    if (b !== this.last) {
      this.scrubs += 1;
      this.last = b;
    }
    if (this.scrubs >= Dishes.SCRUBS) this.done = true;
  }

  progress(): number {
    return div(this.scrubs * 1000, Dishes.SCRUBS);
  }
}

/** Alternate LEFT and RIGHT to sweep the dust pile away. */
export class Sweep extends Chore {
  readonly id = 'sweep';
  static readonly SWEEPS = 20;
  sweeps = 0;
  last = 0;

  protected update(_bits: number, pressed: number): void {
    const d = pressed & (LEFT | RIGHT);
    if (d !== LEFT && d !== RIGHT) return;
    if (d !== this.last) {
      this.sweeps += 1;
      this.last = d;
    }
    if (this.sweeps >= Sweep.SWEEPS) this.done = true;
  }

  progress(): number {
    return div(this.sweeps * 1000, Sweep.SWEEPS);
  }
}

/** The stamp swings over the desk; press L when it is over the sheet. A miss crumples the sheet. */
export class Papers extends Chore {
  readonly id = 'papers';
  static readonly SHEETS = 4;
  static readonly TARGET = 500;
  static readonly WINDOW = 90;
  /** stamp position 0..1000 */
  pos: number;
  vel: number;
  sheets = 0;

  constructor(seed: number) {
    super(seed);
    this.pos = this.rng.int(0, 1000);
    this.vel = this.rng.int(0, 1) ? 18 : -18;
  }

  protected override tick(): void {
    this.pos += this.vel;
    if (this.pos <= 0 || this.pos >= 1000) {
      this.pos = this.pos <= 0 ? 0 : 1000;
      this.vel = -this.vel;
    }
  }

  protected update(_bits: number, pressed: number): void {
    if (!(pressed & L)) return;
    if (Math.abs(this.pos - Papers.TARGET) <= Papers.WINDOW) {
      this.sheets += 1;
      this.vel += this.vel > 0 ? 4 : -4; // faster each time
      if (this.sheets >= Papers.SHEETS) this.done = true;
    } else {
      this.miss(30);
    }
  }

  progress(): number {
    return div(this.sheets * 1000, Papers.SHEETS);
  }
}

/** Hold L to pour, release inside the green zone. Overflow or a bad release droops the flower. 3 waterings. */
export class Plants extends Chore {
  readonly id = 'plants';
  static readonly COUNT = 3;
  static readonly FILL = 10;
  static readonly ZONE = 130;
  water = 0;
  pouring = false;
  grown = 0;
  readonly targets: number[] = [];

  constructor(seed: number) {
    super(seed);
    for (let i = 0; i < Plants.COUNT; i++) this.targets.push(this.rng.int(450, 820));
  }

  get target(): number {
    return this.targets[Math.min(this.grown, Plants.COUNT - 1)];
  }

  protected update(bits: number): void {
    if (bits & L) {
      this.pouring = true;
      this.water += Plants.FILL;
      if (this.water >= 1000) this.spill(30);
      return;
    }
    if (!this.pouring) return;
    this.pouring = false;
    if (Math.abs(this.water - this.target) * 2 <= Plants.ZONE) {
      this.grown += 1;
      this.water = 0;
      if (this.grown >= Plants.COUNT) this.done = true;
    } else {
      this.spill(20);
    }
  }

  private spill(frames: number): void {
    this.water = 0;
    this.pouring = false;
    this.miss(frames);
  }

  progress(): number {
    return div(this.grown * 1000, Plants.COUNT);
  }
}

export function makeChore(id: ChoreId, seed: number): Chore {
  switch (id) {
    case 'dishes': return new Dishes(seed);
    case 'sweep': return new Sweep(seed);
    case 'papers': return new Papers(seed);
    case 'plants': return new Plants(seed);
  }
}

/** Draws CHORES_PER_MATCH different chores. */
export function pickChores(seed: number): ChoreId[] {
  const rng = new Rng(seed);
  const pool: ChoreId[] = [...CHORE_IDS];
  const out: ChoreId[] = [];
  for (let i = 0; i < CHORES_PER_MATCH; i++) out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  return out;
}

/** Frames it took, or null if not finished in time. */
export type ChoreTime = number | null;

/**
 * Rage for one chore. The faster player gets the full share, the slower one a
 * share scaled by how close they were. Not finished = 0.
 */
export function choreRage(mine: ChoreTime, theirs: ChoreTime): number {
  const share = div(RAGE_MAX, CHORES_PER_MATCH);
  if (mine === null) return 0;
  if (theirs === null || mine <= theirs) return share;
  return div(share * theirs, mine);
}

export interface ChoresResult {
  rage: [number, number];
  /** player who finished all chores first (lower total time), -1 on a tie */
  first: number;
  totals: [number, number];
}

/** Sums up all chores. times[c] = [player 0, player 1]. */
export function choresResult(times: readonly (readonly [ChoreTime, ChoreTime])[]): ChoresResult {
  const rage: [number, number] = [0, 0];
  const totals: [number, number] = [0, 0];
  for (const [a, b] of times) {
    rage[0] += choreRage(a, b);
    rage[1] += choreRage(b, a);
    totals[0] += a ?? CHORE_LIMIT;
    totals[1] += b ?? CHORE_LIMIT;
  }
  const first = totals[0] === totals[1] ? -1 : totals[0] < totals[1] ? 0 : 1;
  return { rage: [Math.min(rage[0], RAGE_MAX), Math.min(rage[1], RAGE_MAX)], first, totals };
}

/** Rage shown live during the chores (top bar). */
export interface LiveRage {
  /** rage already earned from finished chores (what choresResult gives) */
  banked: [number, number];
  /** the current chore's share, growing with progress; settles to choreRage when it ends */
  pending: [number, number];
}

/**
 * Rage so far: finished chores plus the current chore's share scaled by progress
 * (0..1000 per player). Never more than RAGE_MAX in total.
 */
export function liveRage(
  times: readonly (readonly [ChoreTime, ChoreTime])[], prog: readonly [number, number],
): LiveRage {
  const banked = choresResult(times).rage;
  const share = div(RAGE_MAX, CHORES_PER_MATCH);
  const pending: [number, number] = [0, 0];
  for (let i = 0; i < 2; i++) {
    const p = Math.max(0, Math.min(1000, prog[i]));
    pending[i] = Math.max(0, Math.min(div(share * p, 1000), RAGE_MAX - banked[i]));
  }
  return { banked, pending };
}

/** How long the CPU takes for a chore: a typical time ± 25%, seeded. */
export function cpuChoreFrames(id: ChoreId, seed: number, skill = 100): number {
  const typical: Record<ChoreId, number> = {
    dishes: 300, sweep: 270, papers: 360, plants: 420,
  };
  const rng = new Rng(seed);
  return div(typical[id] * rng.int(80, 130) * 100, 100 * skill);
}

/** Once one player is done, the other has this long to finish. */
export const RUSH_FRAMES = 6 * 60;

/** Both players doing the same chore at once. */
export class ChoreRace {
  readonly id: ChoreId;
  readonly c: [Chore, Chore];
  frame = 0;
  deadline = CHORE_LIMIT;

  constructor(id: ChoreId, seed: number) {
    this.id = id;
    this.c = [makeChore(id, seed), makeChore(id, seed)];
  }

  get over(): boolean {
    return (this.c[0].over && this.c[1].over) || this.frame >= this.deadline;
  }

  step(b0: number, b1: number): void {
    if (this.over) return;
    this.frame += 1;
    this.c[0].step(b0);
    this.c[1].step(b1);
    if (this.deadline === CHORE_LIMIT && (this.c[0].done || this.c[1].done)) {
      this.deadline = Math.min(CHORE_LIMIT, this.frame + RUSH_FRAMES);
    }
  }

  /** Frames player i took, or null if not finished. */
  time(i: number): ChoreTime {
    return this.c[i].done ? this.c[i].frames : null;
  }
}
