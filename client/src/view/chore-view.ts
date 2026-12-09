// Draws one player's chore inside a panel. Placeholder vector art, view only.
import Phaser from 'phaser';
import {
  Bed, CHORE_INFO, type Chore, type ChoreId, type ChoreTime, Dishes, Plants, Socks, Trash, Vacuum,
} from '../sim/chores.ts';
import { DOWN, H, L, LEFT, RIGHT, UP } from '../sim/input-bits.ts';
import { FONT } from './theme.ts';

export class ChoreView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly how: Phaser.GameObjects.Text;
  private readonly big: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    private readonly x: number,
    private readonly y: number,
    private readonly w: number,
    private readonly h: number,
    private readonly color: number,
    private readonly playerName: string,
    private readonly keysHint: string,
  ) {
    this.g = scene.add.graphics();
    const t = (size: number, color = '#ffffff', bold = true) =>
      scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : '', align: 'center' });
    this.title = t(24).setPosition(x + w / 2, y + 10).setOrigin(0.5, 0);
    this.how = t(16, '#d8c8ff', false).setPosition(x + w / 2, y + 42).setOrigin(0.5, 0);
    this.big = t(44, '#ffe066').setPosition(x + w / 2, y + h / 2 + 20).setOrigin(0.5).setStroke('#2a0b4a', 10).setDepth(5);
    this.hint = t(28).setOrigin(0.5).setDepth(4);
  }

  draw(c: Chore, rushLeft: number, frame: number): void {
    const g = this.g.clear();
    const { x, y, w, h } = this;
    g.fillStyle(0x24103f, 1).fillRoundedRect(x, y, w, h, 18);
    g.lineStyle(4, this.color, 0.9).strokeRoundedRect(x, y, w, h, 18);
    this.title.setText(`${this.playerName} · ${CHORE_INFO[c.id].name}`);
    this.how.setText(`${CHORE_INFO[c.id].how}   (${this.keysHint})`);
    this.hint.setText('');
    const cx = x + w / 2;
    const cy = y + 70 + (h - 130) / 2;

    if (c instanceof Dishes) this.dishes(g, c, cx, cy);
    else if (c instanceof Trash) this.trash(g, c, cx, cy);
    else if (c instanceof Socks) this.socks(g, c, cx, cy);
    else if (c instanceof Vacuum) this.vacuum(g, c, cx, cy);
    else if (c instanceof Plants) this.plants(g, c, cx, cy);
    else if (c instanceof Bed) this.bed(g, c, cx, cy);

    // progress bar + timer
    const bw = w - 60;
    g.fillStyle(0x140826).fillRoundedRect(x + 30, y + h - 40, bw, 18, 9);
    g.fillStyle(this.color).fillRoundedRect(x + 30, y + h - 40, Math.max(18, (bw * c.progress()) / 1000), 18, 9);

    if (c.penalty > 0) g.fillStyle(0xff2a2a, 0.18 + 0.1 * Math.sin(frame / 2)).fillRoundedRect(x, y, w, h, 18);
    if (c.done) this.big.setText(`ГОТОВО!\n${(c.frames / 60).toFixed(1).replace('.', ',')} с`);
    else if (c.failed || rushLeft === 0) this.big.setText('НЕ ВСТИГ!');
    else if (c.penalty > 0) this.big.setText('ОЙ!');
    else if (rushLeft > 0) this.big.setText(`Швидше! ${Math.ceil(rushLeft / 60)}`);
    else this.big.setText('');
  }

  /** The other player's panel in an online game: only progress is known. */
  drawGhost(id: ChoreId, prog: number, done: boolean, final: ChoreTime | undefined, iAmDone: boolean): void {
    const g = this.g.clear();
    const { x, y, w, h } = this;
    g.fillStyle(0x24103f, 1).fillRoundedRect(x, y, w, h, 18);
    g.lineStyle(4, this.color, 0.9).strokeRoundedRect(x, y, w, h, 18);
    this.title.setText(`${this.playerName} · ${CHORE_INFO[id].name}`);
    this.how.setText(`(${this.keysHint})`);
    this.hint.setText('');
    // big progress ring
    const cx = x + w / 2;
    const cy = y + h / 2 - 10;
    g.lineStyle(18, 0x3a2060).strokeCircle(cx, cy, 110);
    g.lineStyle(18, this.color).beginPath();
    g.arc(cx, cy, 110, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * prog) / 1000, false).strokePath();
    const bw = w - 60;
    g.fillStyle(0x140826).fillRoundedRect(x + 30, y + h - 40, bw, 18, 9);
    g.fillStyle(this.color).fillRoundedRect(x + 30, y + h - 40, Math.max(18, (bw * prog) / 1000), 18, 9);
    if (final !== undefined) this.big.setText(final === null ? 'НЕ ВСТИГ!' : `ГОТОВО!\n${(final / 60).toFixed(1).replace('.', ',')} с`);
    else if (done) this.big.setText('ГОТОВО!');
    else if (iAmDone) this.big.setText('Ще робить…');
    else this.big.setText(`${Math.round(prog / 10)}%`);
  }

  destroy(): void {
    for (const o of [this.g, this.title, this.how, this.big, this.hint]) o.destroy();
  }

  private btnBadge(g: Phaser.GameObjects.Graphics, bx: number, by: number, label: string, col: number, on: boolean): void {
    g.fillStyle(col, on ? 0.95 : 0.25).fillCircle(bx, by, 30);
    g.lineStyle(3, col, 1).strokeCircle(bx, by, 30);
    this.hint.setPosition(bx, by).setText(label);
  }

  private dishes(g: Phaser.GameObjects.Graphics, c: Dishes, cx: number, cy: number): void {
    // clean stack on the right
    const clean = Math.floor(c.scrubs / Dishes.SCRUBS);
    for (let i = 0; i < clean; i++) {
      g.fillStyle(0xf2f6ff).fillEllipse(cx + 190, cy + 70 - i * 14, 110, 26);
      g.lineStyle(2, 0x9fb0d0).strokeEllipse(cx + 190, cy + 70 - i * 14, 110, 26);
    }
    if (c.done) return;
    g.fillStyle(0xf2f6ff).fillCircle(cx - 20, cy, 95);
    g.lineStyle(4, 0x9fb0d0).strokeCircle(cx - 20, cy, 95);
    g.lineStyle(2, 0xc8d4ea).strokeCircle(cx - 20, cy, 62);
    const dirt = Dishes.SCRUBS - (c.scrubs % Dishes.SCRUBS);
    for (let i = 0; i < dirt; i++) {
      const a = i * 2.4;
      const r = 20 + (i % 3) * 20;
      g.fillStyle(i % 2 ? 0x8a5a2a : 0xa8743a, 0.9).fillCircle(cx - 20 + Math.cos(a) * r, cy + Math.sin(a) * r, 13);
    }
    const next = c.last === L ? H : L;
    this.btnBadge(g, cx - 210, cy, next === L ? 'Л' : 'С', next === L ? 0x5cd6ff : 0xff6fa8, true);
  }

  private trash(g: Phaser.GameObjects.Graphics, c: Trash, cx: number, cy: number): void {
    const span = this.w - 140;
    const left = cx - span / 2;
    const tx = left + (span * Trash.TARGET) / 1000;
    const win = (span * Trash.WINDOW) / 1000;
    // window marks
    g.fillStyle(0x7dff8a, 0.18).fillRect(tx - win, cy - 110, win * 2, 230);
    // bag
    if (!c.done) {
      g.fillStyle(0x222222).fillEllipse(tx, cy - 80, 70, 80);
      g.fillStyle(0x444444).fillTriangle(tx - 12, cy - 130, tx + 12, cy - 130, tx, cy - 112);
    }
    // bin
    const bx = left + (span * c.pos) / 1000;
    g.fillStyle(0x2f9a52).fillRect(bx - 48, cy + 20, 96, 100);
    g.fillStyle(0x1f6a38).fillRect(bx - 56, cy + 10, 112, 16);
    g.lineStyle(3, 0x154a26);
    for (let i = -1; i <= 1; i++) g.lineBetween(bx + i * 26, cy + 36, bx + i * 26, cy + 108);
    for (let i = 0; i < Trash.BAGS; i++) {
      g.fillStyle(i < c.bags ? 0x7dff8a : 0x3a2060).fillCircle(cx - 30 + i * 30, cy + 150, 10);
    }
  }

  private sock(g: Phaser.GameObjects.Graphics, sx: number, sy: number, k: number, color: number): void {
    g.fillStyle(color).fillRoundedRect(sx - 22 * k, sy - 60 * k, 44 * k, 90 * k, 14 * k);
    g.fillRoundedRect(sx - 22 * k, sy + 10 * k, 80 * k, 40 * k, 18 * k);
    g.fillStyle(0xffffff, 0.6).fillRect(sx - 22 * k, sy - 60 * k, 44 * k, 12 * k);
  }

  private socks(g: Phaser.GameObjects.Graphics, c: Socks, cx: number, cy: number): void {
    const cols = [0x4a8cff, 0xff6fa8];
    // baskets
    for (const [side, col] of [[-1, cols[0]], [1, cols[1]]] as const) {
      const bx = cx + side * 210;
      g.fillStyle(0x8a5a2a).fillRoundedRect(bx - 70, cy + 20, 140, 90, 12);
      g.fillStyle(col).fillRect(bx - 70, cy + 20, 140, 14);
      this.arrow(g, bx, cy - 40, side < 0 ? LEFT : RIGHT, col, 26);
    }
    if (c.done) return;
    this.sock(g, cx, cy, 1.4, cols[c.colors[c.index]]);
    for (let i = 1; i <= 3 && c.index + i < Socks.COUNT; i++) {
      this.sock(g, cx - 60 + i * 30, cy + 140, 0.35, cols[c.colors[c.index + i]]);
    }
  }

  private vacuum(g: Phaser.GameObjects.Graphics, c: Vacuum, cx: number, cy: number): void {
    const cell = 80;
    const ox = cx - cell * 1.5;
    const oy = cy - cell * 1.5;
    for (let i = 0; i < 9; i++) {
      const gx = ox + (i % 3) * cell;
      const gy = oy + Math.floor(i / 3) * cell;
      g.fillStyle((i + Math.floor(i / 3)) % 2 ? 0x6a4a8a : 0x5a3a7a).fillRect(gx, gy, cell, cell);
    }
    if (!c.done) {
      const t = c.piles[c.index];
      const px = ox + (t % 3) * cell + cell / 2;
      const py = oy + Math.floor(t / 3) * cell + cell / 2;
      g.fillStyle(0x9a7a5a).fillCircle(px - 10, py + 6, 16).fillCircle(px + 10, py + 4, 18).fillCircle(px, py - 8, 14);
    }
    const ux = ox + (c.cursor % 3) * cell + cell / 2;
    const uy = oy + Math.floor(c.cursor / 3) * cell + cell / 2;
    g.lineStyle(6, 0xffe066).strokeCircle(ux, uy, 32);
    g.fillStyle(0xff7a2a).fillRect(ux - 6, uy - 70, 12, 40);
    for (let i = 0; i < Vacuum.PILES; i++) {
      g.fillStyle(i < c.index ? 0x7dff8a : 0x3a2060).fillCircle(cx - 75 + i * 30, cy + 150, 10);
    }
  }

  private plants(g: Phaser.GameObjects.Graphics, c: Plants, cx: number, cy: number): void {
    // gauge
    const gx = cx + 150;
    const top = cy - 120;
    const hh = 240;
    g.fillStyle(0x140826).fillRect(gx - 22, top, 44, hh);
    const lo = c.target - Plants.ZONE / 2;
    g.fillStyle(0x2f9a52).fillRect(gx - 22, top + hh - (hh * (lo + Plants.ZONE)) / 1000, 44, (hh * Plants.ZONE) / 1000);
    g.fillStyle(0x4ab0ff, 0.9).fillRect(gx - 14, top + hh - (hh * c.water) / 1000, 28, (hh * c.water) / 1000);
    // pot + plant
    const grown = c.plant;
    g.fillStyle(0xb5562a).fillTriangle(cx - 120, cy + 40, cx - 20, cy + 40, cx - 70, cy + 40);
    g.fillRoundedRect(cx - 115, cy + 30, 90, 80, 10);
    g.fillStyle(0x3fbf5a);
    g.fillRect(cx - 73, cy - 30 - grown * 20, 6, 60 + grown * 20);
    g.fillEllipse(cx - 95, cy - 20 - grown * 15, 40, 18).fillEllipse(cx - 45, cy - 30 - grown * 18, 40, 18);
    if (c.pouring) {
      g.fillStyle(0x4ab0ff, 0.8);
      for (let i = 0; i < 5; i++) g.fillCircle(cx - 70 + (i % 2) * 6, cy - 90 + i * 22, 5);
    }
    this.btnBadge(g, cx - 220, cy, 'Л', 0x5cd6ff, c.pouring);
    for (let i = 0; i < Plants.COUNT; i++) {
      g.fillStyle(i < c.plant ? 0x7dff8a : 0x3a2060).fillCircle(cx - 30 + i * 30, cy + 150, 10);
    }
  }

  private bed(g: Phaser.GameObjects.Graphics, c: Bed, cx: number, cy: number): void {
    g.fillStyle(0x8a5a2a).fillRect(cx - 200, cy + 20, 400, 30);
    const made = c.done ? 1 : (c.seq * Bed.LEN + c.index) / (Bed.SEQS * Bed.LEN);
    g.fillStyle(0xe8e0ff).fillRect(cx - 190, cy - 10, 380, 34);
    g.fillStyle(0x8a6aff).fillRect(cx - 190, cy - 10, 380 * made, 34);
    g.fillStyle(0xffffff).fillRoundedRect(cx - 185, cy - 30, 80, 30, 10);
    if (c.done) return;
    const row = c.seqs[c.seq];
    for (let i = 0; i < row.length; i++) {
      const ax = cx - 160 + i * 80;
      const col = i < c.index ? 0x7dff8a : i === c.index ? 0xffe066 : 0x8a7aaa;
      this.arrow(g, ax, cy - 100, row[i], col, i === c.index ? 30 : 24);
    }
    for (let i = 0; i < Bed.SEQS; i++) {
      g.fillStyle(i < c.seq ? 0x7dff8a : 0x3a2060).fillCircle(cx - 30 + i * 30, cy + 150, 10);
    }
  }

  private arrow(g: Phaser.GameObjects.Graphics, ax: number, ay: number, dir: number, col: number, r: number): void {
    const rot = dir === UP ? -Math.PI / 2 : dir === DOWN ? Math.PI / 2 : dir === LEFT ? Math.PI : 0;
    const p = (dx: number, dy: number) => ({
      x: ax + dx * Math.cos(rot) - dy * Math.sin(rot),
      y: ay + dx * Math.sin(rot) + dy * Math.cos(rot),
    });
    const a = p(r, 0);
    const b = p(-r * 0.6, -r * 0.8);
    const d = p(-r * 0.6, r * 0.8);
    g.fillStyle(col).fillTriangle(a.x, a.y, b.x, b.y, d.x, d.y);
  }
}
