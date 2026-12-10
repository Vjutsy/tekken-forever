import { describe, expect, it } from 'vitest';
import { DOWN, H, L, LEFT, RIGHT, UP, fromNumpad, toNumpad } from '../src/sim/input-bits.ts';
import { DP, QCF, matches } from '../src/sim/motion.ts';

describe('input bits', () => {
  it('converts to numpad relative to facing', () => {
    expect(toNumpad(RIGHT, 1)).toBe(6);
    expect(toNumpad(RIGHT, -1)).toBe(4);
    expect(toNumpad(DOWN | LEFT, -1)).toBe(3);
    expect(toNumpad(UP | RIGHT, 1)).toBe(9);
    expect(toNumpad(0, 1)).toBe(5);
  });

  it('round-trips numpad <-> bits', () => {
    for (const facing of [1, -1]) {
      for (let n = 1; n <= 9; n++) expect(toNumpad(fromNumpad(n, facing), facing)).toBe(n);
    }
  });
});

describe('motion detection', () => {
  it('detects quarter circle forward', () => {
    expect(matches([5, 2, 3, 6], QCF, 14)).toBe(true);
    expect(matches([2, 2, 3, 3, 6 | L], QCF, 14)).toBe(true);
    expect(matches([2, 6, 3], QCF, 14)).toBe(false);
  });

  it('respects the window and freshness', () => {
    const old = [2, 3, 6, ...Array(10).fill(5)];
    expect(matches(old, QCF, 14)).toBe(false);
    const slow = [2, ...Array(20).fill(3), 6];
    expect(matches(slow, QCF, 14)).toBe(false);
  });

  it('detects dragon punch, leniently', () => {
    expect(matches([6, 5, 2, 3], DP, 14)).toBe(true);
    expect(matches([6, 3, 2, 3], DP, 14)).toBe(true);
  });
});

describe('device input', () => {
  it('touch stick maps 8 directions and has a dead zone', async () => {
    const { stickBits } = await import('../src/input/stick.ts');
    expect(stickBits(5, 5)).toBe(0);
    expect(stickBits(50, 0)).toBe(RIGHT);
    expect(stickBits(-50, 0)).toBe(LEFT);
    expect(stickBits(0, 50)).toBe(DOWN);
    expect(stickBits(0, -50)).toBe(UP);
    expect(stickBits(40, 40)).toBe(RIGHT | DOWN);
    expect(stickBits(-40, -40)).toBe(LEFT | UP);
  });

  it('opposite directions cancel (SOCD)', async () => {
    const { cleanSocd } = await import('../src/input/local-input.ts');
    expect(cleanSocd(LEFT | RIGHT | L)).toBe(L);
    expect(cleanSocd(UP | DOWN)).toBe(DOWN);
  });

  it('standard gamepad mapping', async () => {
    const { readPad } = await import('../src/input/local-input.ts');
    const pad = (pressed: number[], axes = [0, 0]) => ({
      connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })),
    }) as unknown as Gamepad;
    expect(readPad(pad([0]))).toBe(L);
    expect(readPad(pad([3]))).toBe(16 * 2);
    expect(readPad(pad([], [0.9, 0.9]))).toBe(RIGHT | DOWN);
    expect(readPad(pad([14]))).toBe(LEFT);
    expect(readPad(null)).toBe(0);
  });
});

describe('touch tap latch', () => {
  it('keeps a tap that is shorter than a frame for one read', async () => {
    const { TapLatch } = await import('../src/input/tap-latch.ts');
    const t = new TapLatch();
    t.set(L);
    t.set(0); // finger lifted before the frame read the input
    expect(t.read()).toBe(L);
    expect(t.read()).toBe(0);
  });

  it('reports held buttons every frame and new taps on top', async () => {
    const { TapLatch } = await import('../src/input/tap-latch.ts');
    const t = new TapLatch();
    t.set(L);
    expect(t.read()).toBe(L);
    expect(t.read()).toBe(L);
    t.set(L | H);
    t.set(L);
    expect(t.read()).toBe(L | H);
    expect(t.read()).toBe(L);
  });
});
