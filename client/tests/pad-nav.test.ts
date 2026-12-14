import { describe, expect, it } from 'vitest';
import {
  NAV_BACK, NAV_DOWN, NAV_LEFT, NAV_OK, NAV_RIGHT, NAV_SELECT, NAV_START, NAV_UP, NavRepeat, REPEAT_DELAY, REPEAT_EVERY,
  pickNext, readNavPad,
} from '../src/input/pad-nav.ts';
import { PAD, choreKeys, loadPlatform, nextPlatform, prompt } from '../src/input/platform.ts';
import { hintText } from '../src/view/controls-hint.ts';

function pad(pressed: number[], axes = [0, 0]): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), touched: false, value: 0 }));
  return { connected: true, buttons, axes } as unknown as Gamepad;
}

describe('gamepad menu navigation', () => {
  it('reads the standard layout: d-pad, stick, A, B, Start, Select', () => {
    expect(readNavPad(pad([12]))).toBe(NAV_UP);
    expect(readNavPad(pad([], [0.9, 0]))).toBe(NAV_RIGHT);
    expect(readNavPad(pad([], [0.2, -0.2]))).toBe(0);
    expect(readNavPad(pad([0, 1]))).toBe(NAV_OK | NAV_BACK);
    expect(readNavPad(pad([9, 8]))).toBe(NAV_START | NAV_SELECT);
    expect(readNavPad(null)).toBe(0);
  });

  it('presses once per push, ignores what was held when the screen opened, repeats held directions', () => {
    const r = new NavRepeat();
    expect(r.step(NAV_OK)).toBe(0); // A still down from the last screen
    expect(r.step(NAV_OK)).toBe(0);
    expect(r.step(0)).toBe(0);
    expect(r.step(NAV_OK)).toBe(NAV_OK);
    expect(r.step(NAV_OK)).toBe(0);
    expect(r.step(NAV_DOWN)).toBe(NAV_DOWN);
    let repeats = 0;
    for (let f = 1; f <= REPEAT_DELAY + REPEAT_EVERY * 2; f++) if (r.step(NAV_DOWN) & NAV_DOWN) repeats++;
    expect(repeats).toBe(3);
  });

  it('moves the focus to the nearest item in that direction', () => {
    // a column of three with one item to the right of the middle one
    const items = [{ x: 100, y: 100 }, { x: 100, y: 200 }, { x: 100, y: 300 }, { x: 300, y: 210 }, null];
    expect(pickNext(items, 0, NAV_DOWN)).toBe(1);
    expect(pickNext(items, 1, NAV_DOWN)).toBe(2);
    expect(pickNext(items, 2, NAV_DOWN)).toBe(2); // nothing below: stays
    expect(pickNext(items, 1, NAV_RIGHT)).toBe(3);
    expect(pickNext(items, 3, NAV_LEFT)).toBe(1);
    expect(pickNext(items, 1, NAV_UP)).toBe(0);
    expect(pickNext(items, 4, NAV_UP)).toBe(0); // focus on a hidden item jumps to the first shown
  });
});

describe('platform choice (PC / console / phone)', () => {
  const mem = (v: string | null) => ({ getItem: () => v, setItem: () => {} });

  it('remembers the choice, else guesses from the screen', () => {
    expect(loadPlatform(mem('console'), true)).toBe('console');
    expect(loadPlatform(mem(null), true)).toBe('phone');
    expect(loadPlatform(mem('junk'), false)).toBe('pc');
    expect(loadPlatform(null, false)).toBe('pc');
  });

  it('cycles through all three', () => {
    expect(nextPlatform('pc')).toBe('console');
    expect(nextPlatform('console')).toBe('phone');
    expect(nextPlatform('phone')).toBe('pc');
  });

  it('shows gamepad buttons on a console and keys on a PC', () => {
    expect(prompt('ok', 'console')).toBe(PAD.a);
    expect(prompt('back', 'console')).toBe(PAD.b);
    expect(prompt('ok', 'pc')).toContain('Enter');
    expect(choreKeys('console', false, false).l).toBe(PAD.a);
    expect(choreKeys('pc', true, false).l).toBe('J');
    expect(choreKeys('pc', false, false).l).toBe(',');
    expect(choreKeys('console', true, true).l).toBe('Л');
    expect(hintText('pad')).toContain(PAD.a);
    expect(hintText('pad2')).toContain('гравець 2');
  });
});

describe('focus cone', () => {
  it('does not jump to an item far off to the side', () => {
    const items = [{ x: 640, y: 268 }, { x: 1212, y: 52 }];
    expect(pickNext(items, 0, NAV_UP)).toBe(0);
    expect(pickNext([{ x: 1085, y: 556 }, { x: 1212, y: 52 }], 0, NAV_UP)).toBe(1);
  });
});
