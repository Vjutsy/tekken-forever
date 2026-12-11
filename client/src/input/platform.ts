// Where the game is played: PC (keyboard + mouse), console / TV (gamepad first) or a phone
// (touch buttons). The choice changes the on-screen button prompts, turns the touch
// buttons on or off and hides the mouse cursor on a console. Kept on this device.
// No Phaser here, so it is tested.

export type Platform = 'pc' | 'console' | 'phone';

export const PLATFORMS: readonly Platform[] = ['pc', 'console', 'phone'];
export const PLATFORM_NAMES: Record<Platform, string> = { pc: 'ПК', console: 'Консоль', phone: 'Телефон' };

const KEY = 'tf-platform';

/** Gamepad button glyphs (Xbox-style letters, the standard Gamepad API layout). */
export const PAD = { a: 'Ⓐ', b: 'Ⓑ', x: 'Ⓧ', y: 'Ⓨ', start: 'Start', select: 'Select' } as const;

interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function store(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The saved choice, else a guess: touch screen → phone, otherwise PC. */
export function loadPlatform(s: Store | null, touchDevice: boolean): Platform {
  let saved: string | null = null;
  try {
    saved = s?.getItem(KEY) ?? null;
  } catch {
    // storage blocked
  }
  if (saved === 'pc' || saved === 'console' || saved === 'phone') return saved;
  return touchDevice ? 'phone' : 'pc';
}

export function nextPlatform(p: Platform): Platform {
  return PLATFORMS[(PLATFORMS.indexOf(p) + 1) % PLATFORMS.length];
}

let current: Platform | null = null;

export function platform(): Platform {
  current ??= loadPlatform(store(), typeof window !== 'undefined' && 'ontouchstart' in window);
  return current;
}

export function setPlatform(p: Platform): void {
  current = p;
  try {
    store()?.setItem(KEY, p);
  } catch {
    // storage blocked: keep it for this session
  }
  applyCursor();
}

/** A console is played from the sofa: no mouse cursor over the game. */
export function applyCursor(): void {
  if (typeof document === 'undefined') return;
  document.body.style.cursor = platform() === 'console' ? 'none' : '';
}

export type Action = 'ok' | 'back' | 'moves' | 'menu';

/** The button prompt for a menu action, shown in brackets on buttons. */
export function prompt(a: Action, p: Platform = platform()): string {
  if (p === 'console') {
    return { ok: PAD.a, back: PAD.b, moves: PAD.y, menu: PAD.select }[a];
  }
  return { ok: 'J / Enter', back: 'Esc', moves: 'P', menu: 'Esc' }[a];
}

/** Keys one player presses in the chores, as shown on the tutorial card. */
export function choreKeys(p: Platform, firstPlayer: boolean, touch: boolean): { l: string; h: string; a: string; d: string } {
  if (touch) return { l: 'Л', h: 'С', a: '←', d: '→' };
  if (p === 'console') return { l: PAD.a, h: PAD.b, a: '◀', d: '▶' };
  return firstPlayer ? { l: 'J', h: 'K', a: 'A', d: 'D' } : { l: ',', h: '.', a: '←', d: '→' };
}
