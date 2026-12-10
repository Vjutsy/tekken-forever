// What carries from the menu through the day: chores → fight.
import type { CpuLevel } from '../input/cpu-ai.ts';

export interface DayConfig {
  c1: string;
  c2: string;
  vsCpu: boolean;
  touch: boolean;
  /** CPU strength 1 (easy) .. 3 (hard) */
  cpuLevel?: CpuLevel;
  /** seeds the chores draw and the CPU */
  seed: number;
  /** CPU plays both sides (screenshots) */
  demo?: boolean;
  /** online game: which player this device is */
  online?: Online;
}

export interface Online {
  me: number;
}

/** Player colors used on the chores screens. */
export const P_COLORS = [0x5cd6ff, 0xff6fa8] as const;
export const P_CSS = ['#5cd6ff', '#ff6fa8'] as const;

export function fmtSeconds(frames: number): string {
  return `${(frames / 60).toFixed(1).replace('.', ',')} с`;
}

/** Starts a day (or just a fight) on this device for an online game. */
export function startOnline(
  scene: SceneStarter,
  c1: string, c2: string, seed: number, day: boolean, touch: boolean, me: number,
): void {
  const cfg = { c1, c2, vsCpu: false, touch, seed, online: { me }, day };
  if (day) startDay(scene, cfg);
  else scene.scene.start('match', cfg);
}

type SceneStarter = { scene: { start(key: string, data?: object): unknown } };

/** Starts a whole day: the chores, then the fight. */
export function startDay(scene: SceneStarter, cfg: DayConfig & { day?: boolean }): void {
  scene.scene.start('chores', cfg);
}

/** Next seed for a new day / rematch. */
export function nextSeed(seed: number): number {
  return (Math.imul(seed | 0, 1103515245) + 12345) & 0x7fffffff;
}
