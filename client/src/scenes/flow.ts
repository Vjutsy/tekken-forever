// What carries from the menu through the day: schedule → chores → fight.
export interface DayConfig {
  c1: string;
  c2: string;
  vsCpu: boolean;
  touch: boolean;
  /** seeds the chores draw, the random hour and the CPU */
  seed: number;
  /** CPU plays both sides (screenshots) */
  demo?: boolean;
}

/** Player colors used on the schedule and chores screens. */
export const P_COLORS = [0x5cd6ff, 0xff6fa8] as const;
export const P_CSS = ['#5cd6ff', '#ff6fa8'] as const;

export function fmtSeconds(frames: number): string {
  return `${(frames / 60).toFixed(1).replace('.', ',')} с`;
}
