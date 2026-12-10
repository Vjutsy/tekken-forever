// Reads keyboard + gamepad (+ on-screen touch) into InputBits.
//
// Player 1: W A S D to move, J = light, K = heavy (first gamepad)
// Player 2: arrows, comma / Numpad1 = light, period / Numpad2 = heavy (second gamepad)
import { DOWN, H, L, LEFT, RIGHT, UP } from '../sim/input-bits.ts';
import type { InputSource } from './input-source.ts';
import type { KeyState } from './keyboard.ts';

interface KeyMap {
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  l: string[];
  h: string[];
}

export const KEYMAPS: readonly KeyMap[] = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], l: ['KeyJ', 'KeyU'], h: ['KeyK', 'KeyI'] },
  {
    up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
    l: ['Numpad1', 'Comma'], h: ['Numpad2', 'Period'],
  },
];

const DEADZONE = 0.45;

/** Standard-mapping gamepad -> bits. A/X = light, B/Y = heavy, d-pad or left stick to move. */
export function readPad(pad: Gamepad | null | undefined): number {
  if (!pad || !pad.connected) return 0;
  const b = (i: number) => pad.buttons[i]?.pressed ?? false;
  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;
  let bits = 0;
  if (ax < -DEADZONE || b(14)) bits |= LEFT;
  if (ax > DEADZONE || b(15)) bits |= RIGHT;
  if (ay < -DEADZONE || b(12)) bits |= UP;
  if (ay > DEADZONE || b(13)) bits |= DOWN;
  if (b(0) || b(2)) bits |= L;
  if (b(1) || b(3)) bits |= H;
  return bits;
}

/** Opposite directions cancel out (SOCD: left+right = neutral, up+down = down). */
export function cleanSocd(bits: number): number {
  if (bits & LEFT && bits & RIGHT) bits &= ~(LEFT | RIGHT);
  if (bits & UP && bits & DOWN) bits &= ~UP;
  return bits;
}

export class LocalInput implements InputSource {
  constructor(
    private readonly player: number,
    private readonly keys: KeyState,
    /** which gamepad slots this player reads; vs CPU player 1 takes any pad */
    private readonly pads: number[],
    private readonly touch: { read(): number } | null = null,
  ) {}

  read(): number {
    let bits = 0;
    const k = KEYMAPS[this.player];
    if (this.keys.any(k.up)) bits |= UP;
    if (this.keys.any(k.down)) bits |= DOWN;
    if (this.keys.any(k.left)) bits |= LEFT;
    if (this.keys.any(k.right)) bits |= RIGHT;
    if (this.keys.any(k.l)) bits |= L;
    if (this.keys.any(k.h)) bits |= H;
    const all = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const i of this.pads) bits |= readPad(all[i]);
    if (this.touch) bits |= this.touch.read();
    return cleanSocd(bits);
  }
}
