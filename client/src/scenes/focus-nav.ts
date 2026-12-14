// Moves a highlight between a screen's buttons with a gamepad (or the arrow keys), so every
// menu works from the sofa without a mouse. A presses the highlighted button.
import Phaser from 'phaser';
import { keys } from '../input/keyboard.ts';
import { platform } from '../input/platform.ts';
import {
  NAV_BACK, NAV_DOWN, NAV_LEFT, NAV_OK, NAV_RIGHT, NAV_UP, NavRepeat, pickNext, readAllPads,
} from '../input/pad-nav.ts';
import type { Button } from './button.ts';

const KEY_BITS: Record<string, number> = {
  ArrowUp: NAV_UP, ArrowDown: NAV_DOWN, ArrowLeft: NAV_LEFT, ArrowRight: NAV_RIGHT,
  Enter: NAV_OK, NumpadEnter: NAV_OK, Escape: NAV_BACK,
};

/** Is the object drawn (it and every container around it visible)? */
function shown(o: Phaser.GameObjects.Container): boolean {
  let c: Phaser.GameObjects.Container | null = o;
  while (c) {
    if (!c.visible) return false;
    c = c.parentContainer;
  }
  return true;
}

function topDepth(o: Phaser.GameObjects.Container): number {
  let c = o;
  while (c.parentContainer) c = c.parentContainer;
  return c.depth;
}

export class FocusNav {
  private items: Button[] = [];
  private focus = 0;
  private readonly rep = new NavRepeat();
  private readonly ring: Phaser.GameObjects.Graphics;
  /** the ring shows on a console, or once someone navigates without the mouse */
  private used = platform() === 'console';
  private keyBits = 0;
  private readonly offKeys: (() => void) | null = null;

  /** `keyboard`: the arrow keys and Enter move the focus too (screens without typing). */
  constructor(private readonly scene: Phaser.Scene, opts: { keyboard?: boolean } = {}) {
    this.ring = scene.add.graphics();
    if (opts.keyboard) {
      this.offKeys = keys().onPress((code) => {
        const b = KEY_BITS[code];
        if (b) this.keyBits |= b;
      });
    }
    scene.events.once('shutdown', () => this.offKeys?.());
  }

  add(...b: Button[]): this {
    this.items.push(...b);
    return this;
  }

  set(b: Button): void {
    const i = this.items.indexOf(b);
    if (i >= 0) this.focus = i;
  }

  get current(): Button | undefined {
    return this.items[this.focus];
  }

  /**
   * Call every frame. Moves the focus and presses the focused button on A / Enter.
   * Returns the nav bits pressed this frame, for the scene's own actions (B, Y, Start…).
   * With `active` false (an overlay is open) only the bits are returned.
   */
  update(active = true): number {
    const pressed = this.rep.step(readAllPads()) | this.keyBits;
    this.keyBits = 0;
    if (pressed) this.used = true;
    const spots = this.items.map((b) => (shown(b.container) ? { x: b.container.x, y: b.container.y } : null));
    if (!spots[this.focus]) this.focus = Math.max(0, spots.findIndex((s) => s !== null));
    const cur = this.items[this.focus];
    if (active && cur && spots[this.focus]) {
      for (const d of [NAV_UP, NAV_DOWN, NAV_LEFT, NAV_RIGHT]) {
        if (pressed & d) this.focus = pickNext(spots, this.focus, d);
      }
      if (pressed & NAV_OK) this.items[this.focus].press();
    }
    this.draw();
    return pressed;
  }

  private draw(): void {
    const b = this.items[this.focus];
    this.ring.clear();
    if (!b || !this.used || !shown(b.container) || !this.scene.sys.isActive()) return;
    const pulse = 0.65 + 0.35 * Math.sin(this.scene.time.now / 140);
    const { x, y } = b.container;
    const pad = 7;
    this.ring.setDepth(topDepth(b.container) + 1);
    this.ring.lineStyle(6, 0xffffff, pulse).strokeRoundedRect(x - b.w / 2 - pad, y - b.h / 2 - pad, b.w + pad * 2 + 6, b.h + pad * 2 + 6, 18);
    this.ring.lineStyle(3, 0xff4fa0, 1).strokeRoundedRect(x - b.w / 2 - pad + 3, y - b.h / 2 - pad + 3, b.w + pad * 2, b.h + pad * 2, 16);
  }
}
