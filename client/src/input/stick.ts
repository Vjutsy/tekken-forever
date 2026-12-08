import { DOWN, LEFT, RIGHT, UP } from '../sim/input-bits.ts';

/** Finger travel (px) before the virtual stick registers a direction. */
export const STICK_DEAD = 22;

/** 8 sectors of 45 degrees, starting at screen-right and going clockwise (y down). */
const SECTOR_BITS = [RIGHT, RIGHT | DOWN, DOWN, LEFT | DOWN, LEFT, LEFT | UP, UP, RIGHT | UP];

/** Virtual stick offset (screen px, y down) -> direction bits. */
export function stickBits(dx: number, dy: number): number {
  if (Math.hypot(dx, dy) <= STICK_DEAD) return 0;
  let sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8;
  if (sector < 0) sector += 8;
  return SECTOR_BITS[sector];
}
