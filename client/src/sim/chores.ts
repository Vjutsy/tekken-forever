// Household chores: six tiny speed games. Each match draws CHORES_PER_MATCH of them.
// Both players play the same chore at the same time, with the same seed (same
// layout), and race. Deterministic: one step() per 60 Hz frame with InputBits,
// ints only, no clocks, so results can be checked on both peers later.
import { DOWN, H, L, LEFT, RIGHT, UP } from './input-bits.ts';
import { Rng } from './rng.ts';
import { RAGE_MAX, div } from './match-sim.ts';

export const CHORE_IDS = ['dishes', 'trash', 'socks', 'vacuum', 'plants', 'bed'] as const;
export type ChoreId = (typeof CHORE_IDS)[number];
export const CHORES_PER_MATCH = 3;
/** Time limit of one chore. Not finished in time = no rage for it. */
export const CHORE_LIMIT = 20 * 60;

export const CHORE_INFO: Readonly<Record<ChoreId, { name: string; how: string }>> = {
  dishes: { name: 'Помити посуд', how: 'Чергуй Л і С, щоб терти тарілки' },
  trash: { name: 'Винести сміття', how: 'Тисни Л, коли бак під пакетом' },
  socks: { name: 'Розібрати шкарпетки', how: '← у синій кошик, → у рожевий' },
  vacuum: { name: 'Пропилососити', how: 'Стрілками до пилу, Л щоб всмоктати' },
  plants: { name: 'Полити квіти', how: 'Тримай Л і відпусти в зеленій зоні' },
  bed: { name: 'Застелити ліжко', how: 'Повтори стрілки по порядку' },
};

const DIRS = [UP, RIGHT, DOWN, LEFT] as const;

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

/** Alternate L and H to scrub 3 plates. */
export class Dishes extends Chore {
  readonly id = 'dishes';
  static readonly PLATES = 3;
  static readonly SCRUBS = 8;
  scrubs = 0;
  last = 0;

  protected update(_bits: number, pressed: number): void {
    const b = pressed & (L | H);
    if (b !== L && b !== H) return;
    if (b !== this.last) {
      this.scrubs += 1;
      this.last = b;
    }
    if (this.scrubs >= Dishes.PLATES * Dishes.SCRUBS) this.done = true;
  }

  get plate(): number {
    return Math.min(Dishes.PLATES - 1, div(this.scrubs, Dishes.SCRUBS));
  }

  progress(): number {
    return div(this.scrubs * 1000, Dishes.PLATES * Dishes.SCRUBS);
  }
}

/** A bin slides under the bag; press L when it is right below. 3 bags. */
export class Trash extends Chore {
  readonly id = 'trash';
  static readonly BAGS = 3;
  static readonly TARGET = 500;
  static readonly WINDOW = 80;
  /** bin position 0..1000 */
  pos: number;
  vel: number;
  bags = 0;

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
    if (Math.abs(this.pos - Trash.TARGET) <= Trash.WINDOW) {
      this.bags += 1;
      this.vel += this.vel > 0 ? 5 : -5; // faster each time
      if (this.bags >= Trash.BAGS) this.done = true;
    } else {
      this.miss(30);
    }
  }

  progress(): number {
    return div(this.bags * 1000, Trash.BAGS);
  }
}

/** Sort socks: LEFT for color 0 (blue), RIGHT for color 1 (pink). */
export class Socks extends Chore {
  readonly id = 'socks';
  static readonly COUNT = 10;
  readonly colors: number[] = [];
  index = 0;

  constructor(seed: number) {
    super(seed);
    for (let i = 0; i < Socks.COUNT; i++) this.colors.push(this.rng.int(0, 1));
  }

  protected update(_bits: number, pressed: number): void {
    const dir = pressed & (LEFT | RIGHT);
    if (dir !== LEFT && dir !== RIGHT) return;
    if ((dir === LEFT ? 0 : 1) === this.colors[this.index]) {
      this.index += 1;
      if (this.index >= Socks.COUNT) this.done = true;
    } else {
      this.miss(30);
    }
  }

  progress(): number {
    return div(this.index * 1000, Socks.COUNT);
  }
}

/** 3x3 room: move the nozzle to the dust pile and press L. 6 piles. */
export class Vacuum extends Chore {
  readonly id = 'vacuum';
  static readonly PILES = 6;
  /** cell 0..8, row-major */
  cursor = 4;
  readonly piles: number[] = [];
  index = 0;

  constructor(seed: number) {
    super(seed);
    let prev = 4;
    for (let i = 0; i < Vacuum.PILES; i++) {
      let c = this.rng.int(0, 7);
      if (c >= prev) c += 1; // never on the previous cell
      this.piles.push(c);
      prev = c;
    }
  }

  protected update(_bits: number, pressed: number): void {
    const cx = this.cursor % 3;
    const cy = div(this.cursor, 3);
    if (pressed & LEFT && cx > 0) this.cursor -= 1;
    else if (pressed & RIGHT && cx < 2) this.cursor += 1;
    else if (pressed & UP && cy > 0) this.cursor -= 3;
    else if (pressed & DOWN && cy < 2) this.cursor += 3;
    if (pressed & L) {
      if (this.cursor === this.piles[this.index]) {
        this.index += 1;
        if (this.index >= Vacuum.PILES) this.done = true;
      } else {
        this.miss(20);
      }
    }
  }

  progress(): number {
    return div(this.index * 1000, Vacuum.PILES);
  }
}

/** Hold L to pour, release inside the green zone. Overflow or a bad release spills it. 3 plants. */
export class Plants extends Chore {
  readonly id = 'plants';
  static readonly COUNT = 3;
  static readonly FILL = 10;
  static readonly ZONE = 130;
  water = 0;
  pouring = false;
  plant = 0;
  readonly targets: number[] = [];

  constructor(seed: number) {
    super(seed);
    for (let i = 0; i < Plants.COUNT; i++) this.targets.push(this.rng.int(450, 820));
  }

  get target(): number {
    return this.targets[Math.min(this.plant, Plants.COUNT - 1)];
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
      this.plant += 1;
      this.water = 0;
      if (this.plant >= Plants.COUNT) this.done = true;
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
    return div(this.plant * 1000, Plants.COUNT);
  }
}

/** Repeat 3 arrow sequences of 5. A wrong arrow restarts the sequence. */
export class Bed extends Chore {
  readonly id = 'bed';
  static readonly SEQS = 3;
  static readonly LEN = 5;
  readonly seqs: number[][] = [];
  seq = 0;
  index = 0;

  constructor(seed: number) {
    super(seed);
    for (let s = 0; s < Bed.SEQS; s++) {
      const row: number[] = [];
      for (let i = 0; i < Bed.LEN; i++) row.push(DIRS[this.rng.int(0, 3)]);
      this.seqs.push(row);
    }
  }

  protected update(_bits: number, pressed: number): void {
    const dir = pressed & (UP | DOWN | LEFT | RIGHT);
    if (dir === 0) return;
    if (dir === this.seqs[this.seq][this.index]) {
      this.index += 1;
      if (this.index >= Bed.LEN) {
        this.seq += 1;
        this.index = 0;
        if (this.seq >= Bed.SEQS) this.done = true;
      }
    } else {
      this.index = 0;
      this.miss(15);
    }
  }

  progress(): number {
    return div((this.seq * Bed.LEN + this.index) * 1000, Bed.SEQS * Bed.LEN);
  }
}

export function makeChore(id: ChoreId, seed: number): Chore {
  switch (id) {
    case 'dishes': return new Dishes(seed);
    case 'trash': return new Trash(seed);
    case 'socks': return new Socks(seed);
    case 'vacuum': return new Vacuum(seed);
    case 'plants': return new Plants(seed);
    case 'bed': return new Bed(seed);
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

/** How long the CPU takes for a chore: a typical time ± 25%, seeded. */
export function cpuChoreFrames(id: ChoreId, seed: number, skill = 100): number {
  const typical: Record<ChoreId, number> = {
    dishes: 300, trash: 330, socks: 300, vacuum: 360, plants: 420, bed: 390,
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
