// One frame of player input packed into a small int.
// Directions are absolute (screen left/right); the sim converts them to
// numpad notation relative to where the fighter faces:
//   7 8 9
//   4 5 6     6 = forward, 4 = back, 2 = down, 8 = up
//   1 2 3

export const UP = 1;
export const DOWN = 2;
export const LEFT = 4;
export const RIGHT = 8;
export const L = 16; // light attack
export const H = 32; // heavy attack

export const DIR_MASK = 15;
export const BTN_MASK = 48;

/** Converts raw bits to a numpad direction relative to `facing` (1 = right, -1 = left). */
export function toNumpad(bits: number, facing: number): number {
  let x = 0;
  if (bits & RIGHT) x += 1;
  if (bits & LEFT) x -= 1;
  let y = 0;
  if (bits & UP) y += 1;
  if (bits & DOWN) y -= 1;
  return 5 + x * facing + 3 * y;
}

/** Builds raw bits from a numpad direction relative to `facing`. Handy for tests and the CPU. */
export function fromNumpad(numpad: number, facing: number): number {
  let bits = 0;
  const fwd = ((numpad - 1) % 3) - 1; // -1 back, 0 neutral, 1 forward
  const vert = Math.trunc((numpad - 1) / 3) - 1; // -1 down, 0 neutral, 1 up
  if (vert > 0) bits |= UP;
  else if (vert < 0) bits |= DOWN;
  const x = fwd * facing;
  if (x > 0) bits |= RIGHT;
  else if (x < 0) bits |= LEFT;
  return bits;
}
