// A one-line reminder of the controls at the bottom of the screen during the first
// seconds of round 1, so a first-time player knows how to move, hit and block.
// View only.
import type Phaser from 'phaser';
import { P, ROUND_FRAMES, type MatchSim } from '../sim/match-sim.ts';
import { FONT } from './theme.ts';

/** How long the hint stays up after FIGHT!, in frames. */
export const HINT_FRAMES = 15 * 60;

export type HintMode = 'one' | 'two' | 'touch' | 'pad' | 'pad2';

export function hintText(mode: HintMode): string {
  switch (mode) {
    case 'pad':
      return 'Стік або хрестовина — рух  •  Ⓐ / Ⓧ — легкий удар, Ⓑ / Ⓨ — сильний  •  назад від суперника — блок  •  Start — прийоми';
    case 'pad2':
      return 'Геймпад 1 — гравець 1, геймпад 2 — гравець 2  •  Ⓐ / Ⓧ — легкий, Ⓑ / Ⓨ — сильний  •  назад — блок  •  Start — прийоми';
    case 'touch':
      return 'Стік — рух і стрибок  •  Л — легкий удар, С — сильний  •  стік від суперника — блок';
    case 'two':
      return 'Гравець 1: WASD, J / K  •  Гравець 2: стрілки, «,» / «.»  •  назад від суперника — блок  •  P — прийоми';
    case 'one':
      return 'WASD або стрілки — рух  •  J — легкий удар, K — сильний  •  назад від суперника — блок  •  P — прийоми';
  }
}

/** 0..1: how visible the hint is at this point of the match. */
export function hintAlpha(sim: Pick<MatchSim, 'round_no' | 'phase' | 'timer'>): number {
  if (sim.round_no !== 1) return 0;
  if (sim.phase === P.INTRO) return 1;
  if (sim.phase !== P.FIGHT) return 0;
  const left = HINT_FRAMES - (ROUND_FRAMES - sim.timer);
  return Math.max(0, Math.min(1, left / 60));
}

export class ControlsHint {
  private readonly text: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim, mode: HintMode | null) {
    this.text = scene.add.text(640, 694, mode ? hintText(mode) : '', {
      fontFamily: FONT, fontSize: '17px', color: '#ffffff', fontStyle: 'bold',
      backgroundColor: '#1b0d33cc', padding: { x: 14, y: 6 },
    }).setOrigin(0.5).setDepth(120).setVisible(mode !== null);
  }

  draw(): void {
    this.text.setAlpha(hintAlpha(this.sim));
  }
}
