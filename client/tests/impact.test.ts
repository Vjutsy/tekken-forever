import { describe, expect, it } from 'vitest';
import { FLASH_FRAMES, Impact, KO_SLOW_FRAMES, KO_SLOW_RATE, SHAKE } from '../src/view/impact.ts';

const ticks = (im: Impact, n: number) => {
  for (let i = 0; i < n; i++) im.tick();
};
const maxOffset = (im: Impact) => {
  let m = 0;
  for (let t = 0; t < 200; t++) {
    const o = im.offset(t / 3);
    m = Math.max(m, Math.abs(o.x), Math.abs(o.y));
  }
  return m;
};

describe('impact effects', () => {
  it('light hits do not shake, heavy hits do and then settle', () => {
    const im = new Impact();
    im.addEvent({ type: 'hit', who: 0, x: 0, y: 0, heavy: false });
    expect(maxOffset(im)).toBe(0);
    im.addEvent({ type: 'hit', who: 0, x: 0, y: 0, heavy: true });
    expect(maxOffset(im)).toBeGreaterThan(0);
    expect(maxOffset(im)).toBeLessThanOrEqual(SHAKE.heavy[0]);
    ticks(im, SHAKE.heavy[1]);
    expect(maxOffset(im)).toBe(0);
  });

  it('a weaker shake does not cut a stronger one short', () => {
    const im = new Impact();
    im.addEvent({ type: 'ko', who: 1 });
    im.addEvent({ type: 'land_hard', who: 1 });
    ticks(im, SHAKE.land[1] + 1);
    expect(maxOffset(im)).toBeGreaterThan(0);
  });

  it('a KO flashes and slows the game down offline', () => {
    const im = new Impact(true);
    expect(im.stepMs(16)).toBe(16);
    im.addEvent({ type: 'ko', who: 0 });
    expect(im.flash).toBe(1);
    expect(im.stepMs(16)).toBe(16 * KO_SLOW_RATE);
    ticks(im, FLASH_FRAMES);
    expect(im.flash).toBeCloseTo(0);
    ticks(im, KO_SLOW_FRAMES);
    expect(im.stepMs(16)).toBe(16);
  });

  it('online games never slow down (both devices must keep the same pace)', () => {
    const im = new Impact(false);
    im.addEvent({ type: 'ko', who: 0 });
    expect(im.stepMs(16)).toBe(16);
    expect(im.flash).toBe(1);
  });
});
