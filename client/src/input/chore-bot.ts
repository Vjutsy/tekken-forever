// Plays a chore by reading its state: the CPU opponent in the chores race,
// and a solver for tests. `pace` = frames between actions (bigger = slower).
import { L, H, LEFT, RIGHT } from '../sim/input-bits.ts';
import { Dishes, type Chore, Plants, Papers, Sweep } from '../sim/chores.ts';
import { Rng } from '../sim/rng.ts';

/** Frames between the CPU's chore actions per CPU level (bigger = slower). */
export const CHORE_PACE = { 1: 22, 2: 16, 3: 11 } as const;

export class ChoreBot {
  private wait = 0;
  private holding = false;
  private readonly rng: Rng;

  constructor(private readonly pace = 6, seed = 1) {
    this.rng = new Rng(seed);
  }

  /** Input bits for this frame. */
  read(c: Chore): number {
    if (c.over || c.penalty > 0) return 0;
    if (c instanceof Plants) return this.plants(c);
    if (this.wait > 0) {
      this.wait -= 1;
      return 0;
    }
    const bits = this.action(c);
    // Mashing is quicker than reading arrows or colors.
    const pace = c instanceof Dishes || c instanceof Sweep ? Math.max(1, this.pace >> 1) : this.pace;
    if (bits) this.wait = pace + this.rng.int(0, pace);
    return bits;
  }

  private action(c: Chore): number {
    if (c instanceof Dishes) return c.last === L ? H : L;
    if (c instanceof Sweep) return c.last === LEFT ? RIGHT : LEFT;
    if (c instanceof Papers) return Math.abs(c.pos - Papers.TARGET) <= Papers.WINDOW - 20 ? L : 0;
    return 0;
  }

  private plants(c: Plants): number {
    // Hold until the water is in the zone, then release.
    if (c.water + Plants.FILL >= c.target && this.holding) {
      this.holding = false;
      this.wait = this.pace;
      return 0;
    }
    if (this.wait > 0) {
      this.wait -= 1;
      return 0;
    }
    this.holding = true;
    return L;
  }
}
