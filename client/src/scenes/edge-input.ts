// Turns an InputSource into "pressed this frame" bits, for menu-like screens.
import type { InputSource } from '../input/input-source.ts';

export class EdgeInput {
  private prev = 0;
  held = 0;
  constructor(private readonly src: InputSource) {}

  /** Call once per frame: returns bits that went down since last frame. */
  poll(): number {
    const now = this.src.read();
    const pressed = now & ~this.prev;
    this.prev = now;
    this.held = now;
    return pressed;
  }
}
