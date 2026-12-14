// Health bars, timer, round pips, combo counter and big announcer text.
import Phaser from 'phaser';
import { RAGE_BONUS, RAGE_MAX, ROUNDS_TO_WIN, type MatchSim, type SimEvent } from '../sim/match-sim.ts';
import { FONT } from './theme.ts';
import { fighterColor } from './chore-view.ts';

const W = 1280;

export class Hud {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly names: Phaser.GameObjects.Text[];
  private readonly combos: Phaser.GameObjects.Text[];
  private readonly rageTxt: Phaser.GameObjects.Text[];
  private readonly windTxt: Phaser.GameObjects.Text[];
  private readonly timer: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private bannerT = 0;
  private comboT = [0, 0];
  private readonly strTxt: Phaser.GameObjects.Text[];
  private strT = [0, 0];
  private shownHealth: number[];

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim) {
    this.g = scene.add.graphics().setDepth(100);
    const txt = (x: number, y: number, size: number, color = '#ffffff') =>
      scene.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold' })
        .setStroke('#141414', 5).setDepth(101);
    this.names = [
      txt(126, 14, 24).setText(sim.f[0].def.name),
      txt(W - 126, 14, 24).setText(sim.f[1].def.name).setOrigin(1, 0),
    ];
    this.combos = [txt(40, 190, 46, '#ffe066').setAngle(-5), txt(W - 40, 190, 46, '#ffe066').setOrigin(1, 0).setAngle(5)];
    for (const c of this.combos) c.setStroke('#141414', 9);
    this.strTxt = [txt(44, 250, 30, '#ff9a6a').setAngle(-4), txt(W - 44, 250, 30, '#ff9a6a').setOrigin(1, 0).setAngle(4)];
    for (const t of this.strTxt) t.setStroke('#141414', 7);
    this.rageTxt = [txt(442, 99, 16, '#ff9a6a'), txt(W - 442, 99, 16, '#ff9a6a').setOrigin(1, 0)];
    this.windTxt = [txt(40, 230, 30, '#9ad8ff'), txt(W - 40, 230, 30, '#9ad8ff').setOrigin(1, 0)];
    this.timer = txt(W / 2, 64, 50, '#ffe066').setOrigin(0.5).setStroke('#141414', 8);
    this.banner = txt(W / 2, 300, 84, '#ffe066').setOrigin(0.5).setStroke('#2a0b4a', 14);
    this.shownHealth = sim.f.map((f) => f.health);
    this.addEvent({ type: 'round_start', round: sim.round_no });
  }

  addEvent(e: SimEvent): void {
    switch (e.type) {
      case 'round_start':
        this.show(`РАУНД ${e.round}`, 60);
        break;
      case 'fight':
        this.show('БІЙ!', 50);
        break;
      case 'hit':
        if ((e.combo ?? 0) >= 2) {
          this.combos[e.who].setText(`${e.combo} ${e.combo! < 5 ? 'УДАРИ' : 'УДАРІВ'}!`);
          this.comboT[e.who] = 70;
        }
        break;
      case 'finish_him':
        this.show('ДОБИВАЙ!', 110);
        break;
      case 'finisher':
        this.show(`${e.name.toUpperCase()}!`, 140);
        break;
      case 'string':
        this.strTxt[e.who].setText(`«${e.name}»!`);
        this.strT[e.who] = 100;
        break;
      case 'tech':
        this.show('ВИРВАВСЯ!', 40);
        break;
      case 'round_end':
        this.show(e.timeout ? 'ЧАС!' : 'НОКАУТ!', 120);
        break;
      case 'match_end':
        this.show(e.winner === 2 ? 'НІЧИЯ!' : `${this.sim.f[e.winner].def.name.toUpperCase()} ПЕРЕМІГ!`, Infinity);
        break;
    }
  }

  private show(text: string, frames: number): void {
    this.banner.setText(text);
    this.bannerT = frames;
  }

  /** Called once per sim frame. */
  tick(): void {
    this.bannerT = Math.max(0, this.bannerT - 1);
    for (let i = 0; i < 2; i++) {
      this.comboT[i] = Math.max(0, this.comboT[i] - 1);
      this.strT[i] = Math.max(0, this.strT[i] - 1);
      const target = this.sim.f[i].health;
      const d = target - this.shownHealth[i];
      this.shownHealth[i] += Math.sign(d) * Math.min(Math.abs(d), 6);
    }
  }

  draw(): void {
    const g = this.g.clear();
    const barW = 450;
    const slant = 16;
    for (let i = 0; i < 2; i++) {
      const me = this.sim.f[i];
      const maxH = me.def.health;
      const left = i === 0;
      const col = fighterColor(me.charId);
      // portrait
      const px = left ? 66 : W - 66;
      g.fillStyle(0x000000, 1).fillCircle(px + 4, 64 + 4, 48);
      g.fillStyle(0x2a1a4a, 1).fillCircle(px, 64, 48);
      this.face(g, me.charId, px, 64, left ? 1 : -1);
      g.lineStyle(5, 0x141414, 1).strokeCircle(px, 64, 48);
      // health: a slanted sticker bar, drains toward the portrait
      const x0 = left ? 126 : W - 126 - barW;
      const y0 = 50;
      const h = 38;
      const para = (x: number, w: number, color: number) => {
        if (w <= 0) return;
        g.fillStyle(color, 1).beginPath();
        g.moveTo(x + slant, y0).lineTo(x + w + slant, y0).lineTo(x + w, y0 + h).lineTo(x, y0 + h).closePath().fillPath();
      };
      para(x0 + 5, barW, 0x000000);
      para(x0, barW, 0x5a1030);
      const lag = (barW * this.shownHealth[i]) / maxH;
      const cur = me.health / maxH;
      const curW = barW * cur;
      para(left ? x0 : x0 + barW - lag, lag, 0xffffff);
      para(left ? x0 : x0 + barW - curW, curW, cur > 0.3 ? 0xffe066 : 0xff8a3a);
      g.lineStyle(5, 0x141414, 1).beginPath();
      g.moveTo(x0 + slant, y0).lineTo(x0 + barW + slant, y0).lineTo(x0 + barW, y0 + h).lineTo(x0, y0 + h).closePath().strokePath();
      // round pips next to the name
      for (let k = 0; k < ROUNDS_TO_WIN; k++) {
        const nameW = this.names[i].width;
        const pxp = left ? 126 + nameW + 26 + k * 30 : W - 126 - nameW - 26 - k * 30;
        g.fillStyle(me.rounds > k ? 0xffe066 : 0x2a1a4a, 1).fillCircle(pxp, 28, 11);
        g.lineStyle(4, 0x141414, 1).strokeCircle(pxp, 28, 11);
      }
      // rage meter under the health bar, fills from the portrait side
      const rageW = 306;
      const rx = left ? 126 : W - 126 - rageW;
      const rage = me.rage / RAGE_MAX;
      g.fillStyle(0x3a1420, 1).fillRoundedRect(rx, 100, rageW, 20, 10);
      if (rage > 0) {
        const pulse = rage > 0.75 ? 0xff3b1f : col === 0x7ce35a ? 0xff4a2a : 0xffa23a;
        const w = Math.max(20, rageW * rage);
        g.fillStyle(pulse, 1).fillRoundedRect(left ? rx : rx + rageW - w, 100, w, 20, 10);
      }
      g.lineStyle(4, 0x141414, 1).strokeRoundedRect(rx, 100, rageW, 20, 10);
      const bonus = Math.floor((RAGE_BONUS * me.rage) / RAGE_MAX);
      this.rageTxt[i].setText(bonus > 0 ? `ГНІВ +${bonus}%` : 'ГНІВ');
      this.rageTxt[i].setAlpha(rage > 0 ? 1 : 0.45);
      this.combos[i].setVisible(this.comboT[i] > 0);
      this.strTxt[i].setVisible(this.strT[i] > 0);
      this.windTxt[i].setText(me.winded > 0 ? `Задихався… ${Math.ceil(me.winded / 60)}` : '');
    }
    // timer box
    g.fillStyle(0x000000, 1).fillRoundedRect(W / 2 - 50 + 6, 14 + 6, 100, 96, 18);
    g.fillStyle(0x2a1a4a, 1).fillRoundedRect(W / 2 - 50, 14, 100, 96, 18);
    g.lineStyle(5, 0x141414, 1).strokeRoundedRect(W / 2 - 50, 14, 100, 96, 18);
    this.timer.setText(String(Math.ceil(this.sim.timer / 60)));
    this.banner.setVisible(this.bannerT > 0);
  }

  /** A tiny head for the portrait circle. */
  private face(g: Phaser.GameObjects.Graphics, id: string, x: number, y: number, dir: number): void {
    const col = fighterColor(id);
    // the body fills the bottom of the circle (a chord), so nothing pokes out
    const a0 = Math.asin(14 / 46);
    g.fillStyle(col, 1).beginPath();
    g.arc(x, y, 46, a0, Math.PI - a0, false);
    g.closePath().fillPath();
    g.lineStyle(4, 0x141414, 1).lineBetween(x - 46 * Math.cos(a0), y + 14, x + 46 * Math.cos(a0), y + 14);
    if (id === 'zix') {
      for (let k = 0; k < 3; k++) {
        const ex = x - 13 * dir + k * 13 * dir;
        const ey = y + 14 - (k % 2) * 7;
        g.fillStyle(0x7ff9ff, 1).fillCircle(ex, ey, 7);
        g.lineStyle(3, 0x141414, 1).strokeCircle(ex, ey, 7);
        g.fillStyle(0x141414, 1).fillCircle(ex + 2 * dir, ey, 3);
      }
      g.fillStyle(0xc7aeff, 0.3).slice(x, y + 22, 34, Math.PI, 0, false).fillPath();
      g.lineStyle(4, 0x141414, 1).beginPath();
      g.arc(x, y + 22, 34, Math.PI, 0, false);
      g.strokePath();
      g.fillStyle(0xb8c0cc, 1).fillRect(x - 40, y + 20, 80, 8);
      g.lineStyle(3, 0x141414, 1).strokeRect(x - 40, y + 20, 80, 8);
    } else if (id === 'fungo') {
      // pale stem face with round glasses under a red spotted cap
      g.fillStyle(0xf3e3c3, 1).fillCircle(x, y + 30, 30);
      for (const k of [-1, 1]) {
        const ex = x + (6 + k * 11) * dir;
        g.fillStyle(0xffffff, 1).fillCircle(ex, y + 14, 6);
        g.fillStyle(0x141414, 1).fillCircle(ex + 2 * dir, y + 15, 3);
        g.lineStyle(3, 0x141414, 1).strokeCircle(ex, y + 14, 9);
      }
      g.fillStyle(0x141414, 1).slice(x, y + 4, 44, Math.PI, 0, false).fillPath();
      g.fillStyle(0xe8412e, 1).slice(x, y + 2, 40, Math.PI, 0, false).fillPath();
      for (const [sx, sy, r] of [[-20, -10, 6], [4, -26, 7], [22, -8, 5]]) g.fillStyle(0xfff6e6, 1).fillCircle(x + sx * dir, y + sy, r);
    } else if (id === 'bzyk') {
      // two big red compound eyes and a teal courier cap
      for (const k of [-1, 1]) {
        const ex = x + (4 + k * 13) * dir;
        g.fillStyle(0xff4d6d, 1).fillCircle(ex, y + 8, 12);
        g.lineStyle(3, 0x141414, 1).strokeCircle(ex, y + 8, 12);
        g.fillStyle(0xffffff, 1).fillCircle(ex - 4, y + 3, 3);
      }
      g.fillStyle(0x141414, 1).slice(x, y - 6, 30, Math.PI, 0, false).fillPath();
      g.fillStyle(0x2fc9b4, 1).slice(x, y - 8, 26, Math.PI, 0, false).fillPath();
      g.fillStyle(0x23a08f, 1).fillRect(x + (dir > 0 ? 8 : -40), y - 11, 32, 6);
      g.lineStyle(3, 0x141414, 1).strokeRect(x + (dir > 0 ? 8 : -40), y - 11, 32, 6);
    } else {
      g.lineStyle(12, 0x141414, 1).lineBetween(x + 4 * dir, y + 10, x + 8 * dir, y - 10);
      g.lineStyle(6, col, 1).lineBetween(x + 4 * dir, y + 10, x + 8 * dir, y - 10);
      g.fillStyle(0xffffff, 1).fillCircle(x + 8 * dir, y - 16, 14);
      g.lineStyle(4, 0x141414, 1).strokeCircle(x + 8 * dir, y - 16, 14);
      g.fillStyle(0x141414, 1).fillCircle(x + 12 * dir, y - 15, 6);
      g.fillStyle(col, 1).slice(x + 8 * dir, y - 16, 14, Math.PI * 1.05, Math.PI * 1.95, false).fillPath();
    }
  }
}
