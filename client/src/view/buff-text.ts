import type { HourBuff } from '../sim/fighter-defs.ts';

/** "+15% урону", "−15% швидкості" … ; empty for a neutral hour. */
export function buffEffects(b: HourBuff): string[] {
  const out: string[] = [];
  const pct = (n: number | undefined, what: string) => {
    if (n) out.push(`${n > 0 ? '+' : '−'}${Math.abs(n)}% ${what}`);
  };
  pct(b.dmg, 'урону');
  pct(b.def, 'захисту');
  pct(b.speed, 'швидкості');
  if (b.rage) out.push(`+${b.rage / 10}% гніву`);
  return out;
}

/** 1 good, -1 bad, 0 neutral. */
export function buffSign(b: HourBuff): number {
  const v = (b.dmg ?? 0) + (b.def ?? 0) + (b.speed ?? 0) + (b.rage ?? 0);
  return Math.sign(v);
}
