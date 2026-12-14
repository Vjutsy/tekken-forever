import { describe, expect, it } from 'vitest';
import {
  FACEOFF_FRAMES, FACEOFF_LINES, FACEOFF_SLIDE, canSkipFaceOff, faceOffBeat,
} from '../src/scenes/face-off-timeline.ts';

describe('face-off before the chores', () => {
  it('is short: under 4 seconds', () => {
    expect(FACEOFF_FRAMES).toBeLessThanOrEqual(4 * 60);
  });

  it('fighters slide in, then anger only grows to full', () => {
    expect(faceOffBeat(0).slide).toBe(0);
    expect(faceOffBeat(FACEOFF_SLIDE).slide).toBe(1);
    expect(faceOffBeat(0).anger).toBe(0);
    let last = 0;
    for (let t = 0; t <= FACEOFF_FRAMES; t++) {
      const b = faceOffBeat(t);
      expect(b.anger).toBeGreaterThanOrEqual(last);
      expect(b.slide).toBeGreaterThanOrEqual(0);
      expect(b.slide).toBeLessThanOrEqual(1);
      last = b.anger;
    }
    expect(last).toBe(1);
    expect(faceOffBeat(FACEOFF_FRAMES).flash).toBe(1);
  });

  it('runs the quarrel in order: accuse, deny, shout, then the hint about rage', () => {
    const first = (pick: (t: number) => boolean) => {
      for (let t = 0; t <= FACEOFF_FRAMES; t++) if (pick(t)) return t;
      return -1;
    };
    const accuse = first((t) => faceOffBeat(t).say[0] === FACEOFF_LINES.accuse);
    const deny = first((t) => faceOffBeat(t).say[1] === FACEOFF_LINES.deny);
    const shout = first((t) => faceOffBeat(t).shout !== '');
    const caption = first((t) => faceOffBeat(t).caption !== '');
    expect(accuse).toBeGreaterThan(0);
    expect(deny).toBeGreaterThan(accuse);
    expect(shout).toBeGreaterThan(deny);
    expect(caption).toBeGreaterThan(0);
    expect(caption).toBeLessThan(FACEOFF_FRAMES - 30); // readable for at least half a second
    expect(FACEOFF_LINES.caption).toMatch(/гнів/);
  });

  it('can be skipped locally, not online', () => {
    expect(canSkipFaceOff({})).toBe(true);
    expect(canSkipFaceOff({ online: { me: 0 } })).toBe(false);
  });
});
