// Detects motion inputs (quarter circles, dragon punch) in an input history.
// History entries are packed `numpad | buttons` ints, newest last.
import { DIR_MASK } from './input-bits.ts';

export const QCF = [2, 3, 6] as const;
export const QCB = [2, 1, 4] as const;
export const DP = [6, 2, 3] as const;

export type MotionName = 'qcf' | 'qcb' | 'dp';

export const SEQS: Record<MotionName, readonly number[]> = { qcf: QCF, qcb: QCB, dp: DP };

/**
 * True if `seq` appears in order inside the last `window` entries of `history`.
 * The final direction must be within the last `lastWithin` frames, so an old
 * motion does not fire a special much later.
 */
export function matches(history: readonly number[], seq: readonly number[], window: number, lastWithin = 6): boolean {
  const n = history.length;
  if (n === 0) return false;
  let idx = seq.length - 1;
  let i = n - 1;
  const limit = Math.max(0, n - window);
  let firstHit = -1;
  while (i >= limit && idx >= 0) {
    if ((history[i] & DIR_MASK) === seq[idx]) {
      if (firstHit < 0) firstHit = i;
      idx -= 1;
    }
    i -= 1;
  }
  if (idx >= 0) return false;
  return n - 1 - firstHit < lastWithin;
}

export function matchesName(history: readonly number[], name: MotionName, window: number): boolean {
  return matches(history, SEQS[name], window);
}
