// The tutorial card over one chore panel: what to do, which keys, and a looping
// demo of the keys being pressed (plus the meter for the timing chores).
import Phaser from 'phaser';
import { CHORE_INFO, type ChoreId } from '../sim/chores.ts';
import { keyDemo, type KeySlot } from '../scenes/chore-intro.ts';
import { INK } from './draw.ts';
import { PANEL_H, PANEL_W } from './chore-view.ts';
import { FONT } from './theme.ts';

const CARD_W = 540;
const CARD_H = 330;
const CAP = 74;

export class ChoreTutorialView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly texts: Phaser.GameObjects.Text[] = [];
  private readonly caps: Phaser.GameObjects.Text[] = [];
  private readonly meterLabel: Phaser.GameObjects.Text;
  private readonly cx: number;
  private readonly cy: number;

  /**
   * `keys`: labels of this player's keys, or null for the online opponent's panel.
   * `who`: a line under the title (player name, "CPU"...).
   */
  constructor(
    scene: Phaser.Scene, x: number, y: number,
    private readonly id: ChoreId, private readonly keys: Record<KeySlot, string> | null, who: string,
    step: string,
  ) {
    this.cx = x + PANEL_W / 2;
    this.cy = y + PANEL_H / 2;
    this.g = scene.add.graphics().setDepth(40);
    const t = (size: number, color: string, bold = true) => {
      const o = scene.add.text(0, 0, '', {
        fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : '', align: 'center',
        wordWrap: { width: CARD_W - 60 },
      }).setOrigin(0.5).setDepth(41);
      this.texts.push(o);
      return o;
    };
    const top = this.cy - CARD_H / 2;
    t(18, '#6a4aa8').setPosition(this.cx, top + 26).setText(`${step} · ${who}`);
    t(36, '#141414').setPosition(this.cx, top + 62).setText(CHORE_INFO[id].name);
    t(21, '#3a2a5a', false).setPosition(this.cx, top + 112).setText(keys ? CHORE_INFO[id].how : 'Суперник готується…');
    this.meterLabel = t(16, '#3a2a5a');
    if (keys) {
      for (const k of keyDemo(id, 0).keys) {
        this.caps.push(t(34, '#141414').setText(keys[k]));
      }
    }
  }

  draw(t: number): void {
    const g = this.g.clear();
    const { cx, cy } = this;
    // dim the chore scene behind the card
    g.fillStyle(0x1b0d33, 0.5).fillRect(cx - PANEL_W / 2, cy - PANEL_H / 2, PANEL_W, PANEL_H);
    const x0 = cx - CARD_W / 2;
    const y0 = cy - CARD_H / 2;
    g.fillStyle(0x000000, 1).fillRoundedRect(x0 + 8, y0 + 8, CARD_W, CARD_H, 24);
    g.fillStyle(0xfff6d8, 1).fillRoundedRect(x0, y0, CARD_W, CARD_H, 24);
    g.lineStyle(5, INK, 1).strokeRoundedRect(x0, y0, CARD_W, CARD_H, 24);
    if (!this.keys) return;
    const demo = keyDemo(this.id, t);
    const n = demo.keys.length;
    const gap = 28;
    const rowY = y0 + (demo.meter ? 178 : 196);
    const left = cx - (n * CAP + (n - 1) * gap) / 2;
    demo.keys.forEach((k, j) => {
      const on = demo.lit.includes(k);
      const kx = left + j * (CAP + gap);
      const down = on ? 6 : 0;
      g.fillStyle(INK, 1).fillRoundedRect(kx, rowY + 6, CAP, CAP, 14);
      g.fillStyle(on ? 0xffe066 : 0xffffff, 1).fillRoundedRect(kx, rowY + down, CAP, CAP, 14);
      g.lineStyle(5, INK, 1).strokeRoundedRect(kx, rowY + down, CAP, CAP, 14);
      this.caps[j].setPosition(kx + CAP / 2, rowY + down + CAP / 2);
      if (on) {
        // little "press" sparks
        for (let q = 0; q < 3; q++) {
          const a = -Math.PI / 2 + (q - 1) * 0.6;
          g.lineStyle(4, INK, 1).lineBetween(
            kx + CAP / 2 + Math.cos(a) * (CAP * 0.62), rowY - 4 + Math.sin(a) * 18,
            kx + CAP / 2 + Math.cos(a) * (CAP * 0.8), rowY - 4 + Math.sin(a) * 30,
          );
        }
      }
    });
    if (demo.meter) {
      const m = demo.meter;
      const mw = 340;
      const mx = cx - mw / 2;
      const my = y0 + CARD_H - 52;
      g.fillStyle(0xffffff, 1).fillRoundedRect(mx, my, mw, 24, 12);
      g.fillStyle(0x4cd964, 1).fillRect(mx + mw * m.zone[0], my, mw * (m.zone[1] - m.zone[0]), 24);
      if (this.id === 'plants') g.fillStyle(0x5cd6ff, 0.85).fillRect(mx + 4, my + 4, Math.max(0, mw * m.pos - 4), 16);
      g.lineStyle(4, INK, 1).strokeRoundedRect(mx, my, mw, 24, 12);
      const px = mx + mw * m.pos;
      g.fillStyle(0xff4d6a, 1).fillTriangle(px - 10, my - 14, px + 10, my - 14, px, my + 2);
      g.lineStyle(3, INK, 1).strokeTriangle(px - 10, my - 14, px + 10, my - 14, px, my + 2);
      this.meterShown = true;
      this.meterLabel.setText(m.label).setPosition(mx - 44, my + 12);
    }
  }

  setVisible(on: boolean): void {
    this.g.setVisible(on);
    for (const o of this.texts) o.setVisible(on && (o !== this.meterLabel || this.meterShown));
  }

  private meterShown = false;

  destroy(): void {
    this.g.destroy();
    for (const o of [...this.texts]) o.destroy();
  }
}
