import { describe, expect, it } from 'vitest';
import {
  COUNT_FRAMES, COUNT_STEP, TUTORIAL_FRAMES, TUTORIAL_MIN, countdownLabel, keyDemo, tutorialCanSkip,
} from '../src/scenes/chore-intro.ts';
import { CHORE_IDS } from '../src/sim/chores.ts';

describe('before each chore: tutorial, then countdown', () => {
  it('tutorial is short and can be skipped locally after a moment, never online', () => {
    expect(TUTORIAL_FRAMES).toBeLessThanOrEqual(4 * 60);
    expect(tutorialCanSkip(0, false)).toBe(false);
    expect(tutorialCanSkip(TUTORIAL_MIN, false)).toBe(true);
    expect(tutorialCanSkip(TUTORIAL_FRAMES, true)).toBe(false);
  });

  it('counts 3, 2, 1, then nothing', () => {
    const seen: string[] = [];
    for (let left = COUNT_FRAMES; left >= 0; left--) {
      const s = countdownLabel(left);
      if (seen[seen.length - 1] !== s) seen.push(s);
    }
    expect(seen).toEqual(['3', '2', '1', '']);
    expect(countdownLabel(COUNT_STEP)).toBe('1');
  });

  it('every chore has a key demo that presses its keys over a loop', () => {
    for (const id of CHORE_IDS) {
      const lit = new Set<string>();
      let idle = 0;
      for (let t = 0; t < 200; t++) {
        const d = keyDemo(id, t);
        expect(d.keys.length).toBeGreaterThan(0);
        for (const k of d.lit) {
          expect(d.keys).toContain(k);
          lit.add(k);
        }
        if (d.lit.length === 0) idle += 1;
        if (d.meter) {
          expect(d.meter.pos).toBeGreaterThanOrEqual(0);
          expect(d.meter.pos).toBeLessThanOrEqual(1);
        }
      }
      expect([...lit].sort()).toEqual([...keyDemo(id, 0).keys].sort());
      if (id === 'papers' || id === 'plants') expect(idle).toBeGreaterThan(0); // timing: wait, then press
    }
  });

  it('timing demos press only inside the green zone (papers) or let go inside it (plants)', () => {
    for (let t = 0; t < 200; t++) {
      const p = keyDemo('papers', t);
      if (p.lit.length) expect(p.meter!.pos >= p.meter!.zone[0] && p.meter!.pos <= p.meter!.zone[1]).toBe(true);
      const prev = keyDemo('plants', t);
      const next = keyDemo('plants', t + 1);
      if (prev.lit.length && !next.lit.length) {
        expect(next.meter!.pos).toBeGreaterThanOrEqual(next.meter!.zone[0]);
        expect(next.meter!.pos).toBeLessThanOrEqual(next.meter!.zone[1]);
      }
    }
  });
});
