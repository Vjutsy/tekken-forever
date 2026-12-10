import { describe, expect, it } from 'vitest';
import { introNext, introWaiting, type IntroState } from '../src/scenes/intro-timing.ts';

const base: IntroState = { t: 420, go: 150, ready: [false, true], human: true, online: false };

describe('chore intro timing', () => {
  it('offline, it waits on the tutorial until the player presses a key', () => {
    let s = { ...base };
    for (let i = 0; i < 2000; i++) s = { ...s, t: introNext(s) };
    expect(s.t).toBe(151);
    expect(introWaiting(s)).toBe(true);
    s = { ...s, ready: [true, true] };
    expect(introNext(s)).toBe(150); // 3-2-1 starts
  });

  it('everyone ready skips the rest of the tutorial', () => {
    expect(introNext({ ...base, ready: [true, true] })).toBe(150);
  });

  it('online keeps the fixed length so both devices start together', () => {
    let s = { ...base, online: true };
    let n = 0;
    while (s.t > 0) {
      s = { ...s, t: introNext(s) };
      n++;
    }
    expect(n).toBe(420);
  });

  it('a CPU-only demo never waits', () => {
    let s = { ...base, human: false };
    let n = 0;
    while (s.t > 0) {
      s = { ...s, t: introNext(s) };
      n++;
    }
    expect(n).toBe(420);
  });
});
