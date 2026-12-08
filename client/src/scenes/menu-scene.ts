// Title screen: pick fighters and a mode.
import Phaser from 'phaser';
import { ORDER, getDef } from '../sim/fighter-defs.ts';
import { keys } from '../input/keyboard.ts';
import { FONT } from '../view/theme.ts';
import { button } from './button.ts';
import type { MatchConfig } from './match-scene.ts';

export class MenuScene extends Phaser.Scene {
  private picks = [0, 1];
  private touch = false;

  constructor() {
    super('menu');
  }

  create(): void {
    const W = this.scale.width;
    this.touch = this.touch || this.sys.game.device.input.touch;
    this.cameras.main.setBackgroundColor(0x1b0d33);
    this.add.text(W / 2, 90, 'WEIRDO CLASH', {
      fontFamily: FONT, fontSize: '80px', color: '#ffe066', fontStyle: 'bold',
    }).setOrigin(0.5).setStroke('#2a0b4a', 12);
    this.add.text(W / 2, 160, 'Бійка космічних диваків · робоча назва', {
      fontFamily: FONT, fontSize: '24px', color: '#d8c8ff',
    }).setOrigin(0.5);

    const pickers = [0, 1].map((i) =>
      button(this, W / 2 + (i === 0 ? -240 : 240), 260, 450, 100, '', () => this.cycle(i), { size: 24 }),
    );
    const refresh = () => {
      for (let i = 0; i < 2; i++) {
        const d = getDef(ORDER[this.picks[i]]);
        pickers[i].setLabel(`Гравець ${i + 1}: ${d.name}\n${d.tagline}`);
      }
    };
    this.cycle = (i: number) => {
      this.picks[i] = (this.picks[i] + 1) % ORDER.length;
      refresh();
    };
    refresh();

    button(this, W / 2, 380, 560, 76, "Проти комп'ютера  (1)", () => this.start(true), { size: 28 });
    button(this, W / 2, 470, 560, 76, 'Вдвох на одному пристрої  (2)', () => this.start(false), { size: 28 });
    const touchBtn = button(this, W / 2, 555, 560, 56, '', () => {
      this.touch = !this.touch;
      touchLabel();
    }, { size: 22, fill: 0x2c1450 });
    const touchLabel = () => touchBtn.setLabel(`Сенсорні кнопки на екрані: ${this.touch ? 'так' : 'ні'}`);
    touchLabel();

    this.add.text(W / 2, 650, [
      'Гравець 1: WASD, J — легкий, K — сильний   ·   Гравець 2: стрілки, «,» — легкий, «.» — сильний',
      'Геймпад: A/X — легкий, B/Y — сильний   ·   F1 — хітбокси   ·   Esc — меню',
      'Спецприйоми: ↓↘→ + удар, →↓↘ + удар, ↓↙← + удар   ·   Кидок: впритул → або ← + сильний',
    ].join('\n'), { fontFamily: FONT, fontSize: '16px', color: '#ffffffb3', align: 'center', lineSpacing: 6 }).setOrigin(0.5);

    const off = keys().onPress((code) => {
      if (code === 'Digit1' || code === 'Numpad1' || code === 'Enter') this.start(true);
      else if (code === 'Digit2') this.start(false);
    });
    this.events.once('shutdown', off);
  }

  private cycle = (_i: number): void => {};

  private start(vsCpu: boolean): void {
    const cfg: MatchConfig = { c1: ORDER[this.picks[0]], c2: ORDER[this.picks[1]], vsCpu, touch: this.touch };
    this.scene.start('match', cfg);
  }
}
