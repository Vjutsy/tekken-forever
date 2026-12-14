// The short quarrel before the chores: both fighters glare at each other and get angry.
// Pure timing (no Phaser) so it can be tested; the drawing is in view/face-off-view.ts.

/** Length of the whole face-off, in 60 Hz frames (about 3.7 s). */
export const FACEOFF_FRAMES = 220;
/** Fighters slide in from the sides during this many frames. */
export const FACEOFF_SLIDE = 36;

export interface FaceOffBeat {
  /** 0 → 1: how far the fighters have slid in */
  slide: number;
  /** 0 → 1: how angry they are (red tint, shaking, steam) */
  anger: number;
  /** speech bubble over player 0 / player 1 ('' = none) */
  say: [string, string];
  /** big shout in the middle ('' = none) */
  shout: string;
  /** caption under the fighters: why the chores matter ('' = none) */
  caption: string;
  /** 0 → 1 white flash at the very end */
  flash: number;
}

export const FACEOFF_LINES = {
  accuse: 'Це ти не помив посуд?!',
  deny: 'Ні, це ТИ!',
  shout: 'ГРРРР!',
  caption: 'Швидше впораєшся зі справами — більше гніву і перший удар!',
} as const;

const ramp = (t: number, from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)));

/** What the face-off shows at frame t (0 .. FACEOFF_FRAMES). */
export function faceOffBeat(t: number): FaceOffBeat {
  const slide = ramp(t, 0, FACEOFF_SLIDE);
  return {
    slide: 1 - (1 - slide) * (1 - slide) * (1 - slide), // ease out
    anger: ramp(t, 30, 160),
    say: [
      t >= 40 && t < 110 ? FACEOFF_LINES.accuse : '',
      t >= 78 && t < 134 ? FACEOFF_LINES.deny : '',
    ],
    shout: t >= 138 && t < 205 ? FACEOFF_LINES.shout : '',
    caption: t >= 150 ? FACEOFF_LINES.caption : '',
    flash: ramp(t, FACEOFF_FRAMES - 14, FACEOFF_FRAMES),
  };
}

/**
 * Can this device skip the face-off? Online games cannot: each side times its own
 * chores, so skipping would let one player start earlier than the other.
 */
export function canSkipFaceOff(cfg: { online?: unknown; demo?: boolean }): boolean {
  return !cfg.online && !cfg.demo;
}
