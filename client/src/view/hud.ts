// Health bars, timer, round pips, combo counter and big announcer text.
import Phaser from 'phaser';
import { RAGE_BONUS, RAGE_MAX, ROUNDS_TO_WIN, type MatchSim, type SimEvent } from '../sim/match-sim.ts';
import { FONT } from './theme.ts';
import { buffEffects } from './buff-text.ts';

const W = 1280;

export class Hud {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly names: Phaser.GameObjects.Text[];
  private readonly combos: Phaser.GameObjects.Text[];
  private readonly rageTxt: Phaser.GameObjects.Text[];
  private readonly buffTxt: Phaser.GameObjects.Text[];
  private readonly windTxt: Phaser.GameObjects.Text[];
  private readonly timer: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private bannerT = 0;
  private comboT = [0, 0];
  private shownHealth: number[];

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim) {
    this.g = scene.add.graphics().setDepth(100);
    const txt = (x: number, y: number, size: number, color = '#ffffff') =>
      scene.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold' })
        .setStroke('#140826', 5).setDepth(101);
    this.names = [
      txt(30, 66, 26).setText(sim.f[0].def.name),
      txt(W - 30, 66, 26).setText(sim.f[1].def.name).setOrigin(1, 0),
    ];
    this.combos = [txt(40, 170, 40, '#ffe066'), txt(W - 40, 170, 40, '#ffe066').setOrigin(1, 0)];
    this.rageTxt = [txt(30, 112, 18, '#ff9a6a'), txt(W - 30, 112, 18, '#ff9a6a').setOrigin(1, 0)];
    const buff = (i: number) => {
      const b = sim.f[i].buff;
      const eff = buffEffects(b);
      return b.label ? `${b.label}${eff.length ? ': ' + eff.join(', ') : ''}` : '';
    };
    this.buffTxt = [
      txt(30, 136, 16, '#d8c8ff').setText(buff(0)),
      txt(W - 30, 136, 16, '#d8c8ff').setText(buff(1)).setOrigin(1, 0),
    ];
    this.windTxt = [txt(40, 230, 30, '#9ad8ff'), txt(W - 40, 230, 30, '#9ad8ff').setOrigin(1, 0)];
    this.timer = txt(W / 2, 22, 48).setOrigin(0.5, 0);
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
      const target = this.sim.f[i].health;
      const d = target - this.shownHealth[i];
      this.shownHealth[i] += Math.sign(d) * Math.min(Math.abs(d), 6);
    }
  }

  draw(): void {
    const g = this.g.clear();
    const barW = 500;
    for (let i = 0; i < 2; i++) {
      const me = this.sim.f[i];
      const maxH = me.def.health;
      const x0 = i === 0 ? 30 : W - 30 - barW;
      g.fillStyle(0x140826).fillRect(x0 - 4, 26, barW + 8, 36);
      g.fillStyle(0x5a1030).fillRect(x0, 30, barW, 28);
      const lag = (barW * this.shownHealth[i]) / maxH;
      const cur = me.health / maxH;
      const curW = barW * cur;
      g.fillStyle(0xff5a5a).fillRect(i === 0 ? x0 : x0 + barW - lag, 30, lag, 28);
      g.fillStyle(cur > 0.3 ? 0xffd84a : 0xff8a3a).fillRect(i === 0 ? x0 : x0 + barW - curW, 30, curW, 28);
      for (let k = 0; k < ROUNDS_TO_WIN; k++) {
        const px = i === 0 ? x0 + barW - 20 - k * 26 : x0 + 20 + k * 26;
        g.fillStyle(0x140826).fillCircle(px, 82, 9);
        if (me.rounds > k) g.fillStyle(0xffd84a).fillCircle(px, 82, 7);
      }
      // Rage meter: under the health bar, fills from the outer edge.
      const rageW = 300;
      const rx = i === 0 ? 30 : W - 30 - rageW;
      const rage = me.rage / RAGE_MAX;
      g.fillStyle(0x140826).fillRect(rx - 3, 97, rageW + 6, 16);
      g.fillStyle(0x3a1420).fillRect(rx, 100, rageW, 10);
      if (rage > 0) {
        const pulse = rage > 0.75 ? 0xff3b1f : 0xff7a2a;
        g.fillStyle(pulse).fillRect(i === 0 ? rx : rx + rageW - rageW * rage, 100, rageW * rage, 10);
      }
      const bonus = Math.floor((RAGE_BONUS * me.rage) / RAGE_MAX);
      this.rageTxt[i].setText(bonus > 0 ? `ГНІВ +${bonus}% урону` : 'ГНІВ');
      this.rageTxt[i].setAlpha(rage > 0 ? 1 : 0.45);
      this.combos[i].setVisible(this.comboT[i] > 0);
      this.windTxt[i].setText(me.winded > 0 ? `Задихався… ${Math.ceil(me.winded / 60)}` : '');
    }
    this.timer.setText(String(Math.ceil(this.sim.timer / 60)));
    this.banner.setVisible(this.bannerT > 0);
  }
}
