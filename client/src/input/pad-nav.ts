// Gamepad (and arrow keys) for menus: d-pad / left stick to move the focus, A to press,
// B to go back. Directions repeat while held, like on a console. Pure logic + a reader for
// the browser Gamepad API (standard mapping), so it is tested.

export const NAV_UP = 1;
export const NAV_DOWN = 2;
export const NAV_LEFT = 4;
export const NAV_RIGHT = 8;
export const NAV_OK = 16;
export const NAV_BACK = 32;
export const NAV_X = 64;
export const NAV_Y = 128;
export const NAV_START = 256;
export const NAV_SELECT = 512;
export const NAV_DIRS = NAV_UP | NAV_DOWN | NAV_LEFT | NAV_RIGHT;

const DEADZONE = 0.5;

/** Standard-mapping gamepad → held nav bits. */
export function readNavPad(pad: Gamepad | null | undefined): number {
  if (!pad || !pad.connected) return 0;
  const b = (i: number) => pad.buttons[i]?.pressed ?? false;
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  let bits = 0;
  if (ay < -DEADZONE || b(12)) bits |= NAV_UP;
  if (ay > DEADZONE || b(13)) bits |= NAV_DOWN;
  if (ax < -DEADZONE || b(14)) bits |= NAV_LEFT;
  if (ax > DEADZONE || b(15)) bits |= NAV_RIGHT;
  if (b(0)) bits |= NAV_OK;
  if (b(1)) bits |= NAV_BACK;
  if (b(2)) bits |= NAV_X;
  if (b(3)) bits |= NAV_Y;
  if (b(9)) bits |= NAV_START;
  if (b(8)) bits |= NAV_SELECT;
  return bits;
}

/** All connected pads together (any controller can drive the menus). */
export function readAllPads(): number {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return 0;
  let bits = 0;
  for (const p of navigator.getGamepads()) bits |= readNavPad(p);
  return bits;
}

export function padCount(): number {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return 0;
  return navigator.getGamepads().filter((p) => p?.connected).length;
}

/** Frames a direction is held before it starts repeating, then frames between repeats. */
export const REPEAT_DELAY = 24;
export const REPEAT_EVERY = 7;

/**
 * Held bits → "pressed now" bits. Buttons fire once per press; directions also repeat
 * while held. The first call only learns what is already held (a button still down from
 * the last screen must not press anything here).
 */
export class NavRepeat {
  private prev = -1;
  private held = 0;

  step(now: number): number {
    if (this.prev < 0) {
      this.prev = now;
      return 0;
    }
    let pressed = now & ~this.prev;
    const dirs = now & NAV_DIRS;
    if (dirs && dirs === (this.prev & NAV_DIRS)) {
      this.held += 1;
      if (this.held >= REPEAT_DELAY && (this.held - REPEAT_DELAY) % REPEAT_EVERY === 0) pressed |= dirs;
    } else {
      this.held = 0;
    }
    this.prev = now;
    return pressed;
  }
}

export interface Spot {
  x: number;
  y: number;
}

/**
 * Index of the item to move the focus to from `from` in a direction, or `from` if there is
 * none that way. Prefers items straight in that direction: the sideways distance costs double.
 */
export function pickNext(items: readonly (Spot | null)[], from: number, dir: number): number {
  const a = items[from];
  if (!a) return items.findIndex((s) => s !== null);
  const [dx, dy] = dir === NAV_LEFT ? [-1, 0] : dir === NAV_RIGHT ? [1, 0] : dir === NAV_UP ? [0, -1] : [0, 1];
  let best = from;
  let bestScore = Infinity;
  items.forEach((b, i) => {
    if (!b || i === from) return;
    const along = (b.x - a.x) * dx + (b.y - a.y) * dy;
    if (along <= 4) return;
    const side = Math.abs((b.x - a.x) * dy) + Math.abs((b.y - a.y) * dx);
    if (side > along * 2.5) return; // far off to the side: not "that way"
    const score = along + side * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}
