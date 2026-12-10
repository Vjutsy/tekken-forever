import { describe, expect, it } from 'vitest';
import { HINT_FRAMES, hintAlpha, hintText } from '../src/view/controls-hint.ts';
import { MatchSim, P } from '../src/sim/match-sim.ts';

describe('controls hint', () => {
  it('shows in the round 1 intro, fades out after the first seconds of the fight', () => {
    const sim = new MatchSim('glorp', 'zix');
    expect(hintAlpha(sim)).toBe(1);
    while (sim.phase !== P.FIGHT) sim.step(0, 0);
    expect(hintAlpha(sim)).toBe(1);
    for (let i = 0; i < HINT_FRAMES; i++) sim.step(0, 0);
    expect(hintAlpha(sim)).toBe(0);
  });

  it('is gone in later rounds', () => {
    expect(hintAlpha({ round_no: 2, phase: P.INTRO, timer: 0 })).toBe(0);
  });

  it('names the attack keys for each mode', () => {
    expect(hintText('one')).toContain('J — легкий');
    expect(hintText('two')).toContain('Гравець 2');
    expect(hintText('touch')).toContain('Л — легкий');
    for (const m of ['one', 'two', 'touch'] as const) expect(hintText(m)).toContain('блок');
  });
});
