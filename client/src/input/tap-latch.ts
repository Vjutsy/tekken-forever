// Holds button bits for touch: a tap that starts and ends between two frames
// still counts as pressed for one read, so fast taps on a phone are never lost.
export class TapLatch {
  private held = 0;
  private pending = 0;

  /** set the bits that are down right now; newly pressed ones are latched */
  set(bits: number): void {
    this.pending |= bits & ~this.held;
    this.held = bits;
  }

  /** bits for this frame: what is held plus anything pressed since the last read */
  read(): number {
    const bits = this.held | this.pending;
    this.pending = 0;
    return bits;
  }
}
