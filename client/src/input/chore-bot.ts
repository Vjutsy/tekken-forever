// Plays a chore by reading its state: the CPU opponent in the chores race,
// and a solver for tests. `pace` = frames between actions (bigger = slower).
import { L, H, UP, DOWN, LEFT, RIGHT } from '../sim/input-bits.ts';
import { Bed, type Chore, Dishes, Plants, Socks, Trash, Vacuum } from '../sim/chores.ts';
import { Rng } from '../sim/rng.ts';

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
    const pace = c instanceof Dishes ? Math.max(1, this.pace >> 1) : this.pace;
    if (bits) this.wait = pace + this.rng.int(0, pace);
    return bits;
  }

  private action(c: Chore): number {
    if (c instanceof Dishes) return c.last === L ? H : L;
    if (c instanceof Trash) return Math.abs(c.pos - Trash.TARGET) <= Trash.WINDOW - 20 ? L : 0;
    if (c instanceof Socks) return c.colors[c.index] === 0 ? LEFT : RIGHT;
    if (c instanceof Bed) return c.seqs[c.seq][c.index];
    if (c instanceof Vacuum) {
      const t = c.piles[c.index];
      const dx = (t % 3) - (c.cursor % 3);
      const dy = Math.trunc(t / 3) - Math.trunc(c.cursor / 3);
      if (dx < 0) return LEFT;
      if (dx > 0) return RIGHT;
      if (dy < 0) return UP;
      if (dy > 0) return DOWN;
      return L;
    }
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
