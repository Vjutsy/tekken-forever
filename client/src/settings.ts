// Player settings kept on this device (localStorage): chores before the fight, CPU level,
// the controls hint in the fight. The platform (PC / console / phone) lives in
// input/platform.ts and the sound switch in view/sfx.ts; they keep their own keys.
// No Phaser here, so it is tested. The keys are the ones the menu used before, so a
// returning player keeps their choices.
import { LEVEL_NAMES, type CpuLevel } from './input/cpu-ai.ts';
import { PLATFORM_NAMES, type Platform } from './input/platform.ts';

export interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export interface Settings {
  /** whole day (chores → fight) or straight to the fight */
  day: boolean;
  cpuLevel: CpuLevel;
  /** the controls reminder at the bottom of round 1 */
  hints: boolean;
}

export const DEFAULTS: Readonly<Settings> = { day: true, cpuLevel: 2, hints: true };

export const KEYS = { day: 'tf-day', cpuLevel: 'tf-cpu-level', hints: 'tf-hints' } as const;

function read(s: Store | null, k: string): string | null {
  try {
    return s?.getItem(k) ?? null;
  } catch {
    return null; // storage blocked
  }
}

export function loadSettings(s: Store | null): Settings {
  const lvl = Number(read(s, KEYS.cpuLevel));
  return {
    day: read(s, KEYS.day) !== '0',
    cpuLevel: lvl === 1 || lvl === 2 || lvl === 3 ? lvl : DEFAULTS.cpuLevel,
    hints: read(s, KEYS.hints) !== '0',
  };
}

export function saveSettings(s: Store | null, v: Settings): void {
  try {
    s?.setItem(KEYS.day, v.day ? '1' : '0');
    s?.setItem(KEYS.cpuLevel, String(v.cpuLevel));
    s?.setItem(KEYS.hints, v.hints ? '1' : '0');
  } catch {
    // storage blocked: the choice lasts for this session only
  }
}

export function nextLevel(l: CpuLevel): CpuLevel {
  return ((l % 3) + 1) as CpuLevel;
}

function browserStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

let current: Settings | null = null;

/** This device's settings (loaded once). */
export function settings(): Readonly<Settings> {
  current ??= loadSettings(browserStore());
  return current;
}

/** Changes some settings and saves them. */
export function updateSettings(patch: Partial<Settings>): Readonly<Settings> {
  current = { ...settings(), ...patch };
  saveSettings(browserStore(), current);
  return current;
}

/** One line for the main menu: what is set now. */
export function settingsSummary(s: Settings, p: Platform, muted: boolean): string {
  return [
    s.day ? 'Справи → бій' : 'Без справ — одразу бій',
    `Комп'ютер: ${LEVEL_NAMES[s.cpuLevel]}`,
    `Граю на: ${PLATFORM_NAMES[p]}`,
    muted ? 'Звук вимк.' : 'Звук увімк.',
  ].join('  •  ');
}
