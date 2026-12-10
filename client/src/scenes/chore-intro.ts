// Before each chore: a short tutorial card (what to do, which keys, a looping key demo),
// then a 3-2-1 countdown. Pure timing (no Phaser) so it can be tested.
import type { ChoreId } from '../sim/chores.ts';

/** Tutorial card on screen; locally it can be skipped after TUTORIAL_MIN frames. */
export const TUTORIAL_FRAMES = 210;
export const TUTORIAL_MIN = 30;
/** Each number of the countdown. */
export const COUNT_STEP = 45;
export const COUNT_FROM = 3;
export const COUNT_FRAMES = COUNT_STEP * COUNT_FROM;
/** "ВПЕРЕД!" stays up this long once the chore has started. */
export const GO_FRAMES = 40;

/** What the countdown shows with `left` frames still to go ('' when it is over). */
export function countdownLabel(left: number): string {
  if (left <= 0) return '';
  return String(Math.min(COUNT_FROM, Math.ceil(left / COUNT_STEP)));
}

/** Can the tutorial end now? Online it always runs its full length (both sides start together). */
export function tutorialCanSkip(t: number, online: boolean): boolean {
  return !online && t >= TUTORIAL_MIN;
}

export type KeySlot = 'l' | 'h' | 'a' | 'd';

export interface KeyDemo {
  /** keys shown on the card, in order */
  keys: KeySlot[];
  /** keys drawn as pressed right now */
  lit: KeySlot[];
  /** for timing chores: a meter with a moving marker (0..1) and the green zone */
  meter?: { pos: number; zone: [number, number]; label: string };
}

/** A looping demo of the right way to do the chore, frame t of the tutorial. */
export function keyDemo(id: ChoreId, t: number): KeyDemo {
  switch (id) {
    case 'dishes':
      return { keys: ['l', 'h'], lit: [Math.floor(t / 14) % 2 === 0 ? 'l' : 'h'] };
    case 'sweep':
      return { keys: ['a', 'd'], lit: [Math.floor(t / 14) % 2 === 0 ? 'a' : 'd'] };
    case 'papers': {
      // the stamp swings back and forth; press while it is over the green
      const ph = (t % 80) / 80;
      const pos = ph < 0.5 ? ph * 2 : 2 - ph * 2;
      const zone: [number, number] = [0.41, 0.59];
      const on = Math.abs(pos - 0.5) < 0.05;
      return { keys: ['l'], lit: on ? ['l'] : [], meter: { pos, zone, label: 'печатка' } };
    }
    case 'plants': {
      // hold to pour, the water rises; let go inside the green
      const ph = t % 100;
      const holding = ph < 68;
      const pos = holding ? (ph / 68) * 0.68 : 0.68;
      const zone: [number, number] = [0.62, 0.75];
      return { keys: ['l'], lit: holding ? ['l'] : [], meter: { pos, zone, label: 'вода' } };
    }
  }
}
