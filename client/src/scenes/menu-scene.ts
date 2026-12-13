// Title screen: pick fighters and a mode.
import Phaser from 'phaser';
import { ORDER, getDef } from '../sim/fighter-defs.ts';
import { keys } from '../input/keyboard.ts';
import { MatchSim } from '../sim/match-sim.ts';
import { FighterView } from '../view/fighter-view.ts';
import { FONT } from '../view/theme.ts';
import { button } from './button.ts';
import { sfx } from '../view/sfx.ts';
import type { MatchConfig } from './match-scene.ts';
import { startDay, type DayConfig } from './flow.ts';
import { MoveListPanel } from '../view/move-list.ts';
import type { LobbyConfig } from './lobby-scene.ts';
import { PAD, applyCursor, platform, prompt } from '../input/platform.ts';
import { settings, settingsSummary } from '../settings.ts';
import { NAV_BACK, NAV_OK, NAV_SELECT, NAV_Y, padCount } from '../input/pad-nav.ts';
import { FocusNav } from './focus-nav.ts';

export class MenuScene extends Phaser.Scene {
  private picks = [0, 1];

  constructor() {
    super('menu');
  }

  create(): void {
    const W = this.scale.width;
    const H = this.scale.height;
    applyCursor();
    const nav = new FocusNav(this, { keyboard: true });
    this.cameras.main.setBackgroundColor(0x1b0d33);
    this.drawBackdrop(W, H);

    // title: tilted sticker letters with a hard shadow
    const title = (dx: number, dy: number, color: string) => this.add.text(W / 2 + dx, 72 + dy, 'TEKKEN FOREVER', {
      fontFamily: FONT, fontSize: '84px', color, fontStyle: 'bold',
    }).setOrigin(0.5).setAngle(-3).setStroke('#141414', 14);
    title(7, 7, '#141414');
    title(0, 0, '#ffe066');
    this.add.text(W / 2, 134, 'Бійка космічних диваків', {
      fontFamily: FONT, fontSize: '22px', color: '#e8dcff', fontStyle: 'bold',
    }).setOrigin(0.5).setStroke('#141414', 5);

    // fighter cards, each with a live idle fighter and arrows to switch
    const sim = new MatchSim(ORDER[this.picks[0]], ORDER[this.picks[1]]);
    const cardX = [195, W - 195];
    const views: FighterView[] = [];
    const names: Phaser.GameObjects.Text[] = [];
    const tags: Phaser.GameObjects.Text[] = [];
    const g = this.add.graphics();
    for (let i = 0; i < 2; i++) {
      const cx = cardX[i];
      this.add.text(cx, 200, `ГРАВЕЦЬ ${i + 1}`, { fontFamily: FONT, fontSize: '17px', color: '#ffe066', fontStyle: 'bold' })
        .setOrigin(0.5);
      g.fillStyle(0x000000, 1).fillRoundedRect(cx - 135 + 7, 225 + 7, 270, 290, 22);
      g.fillStyle(0x24123f, 1).fillRoundedRect(cx - 135, 225, 270, 290, 22);
      g.lineStyle(5, 0x141414, 1).strokeRoundedRect(cx - 135, 225, 270, 290, 22);
      const fv = new FighterView(this, sim, i);
      fv.at = { x: cx, y: 500, s: 1.15, facing: i === 0 ? 1 : -1 };
      views.push(fv);
      names.push(this.add.text(cx, 556, '', { fontFamily: FONT, fontSize: '30px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5).setStroke('#141414', 6));
      tags.push(this.add.text(cx, 598, '', { fontFamily: FONT, fontSize: '16px', color: '#d8c8ff' }).setOrigin(0.5));
      nav.add(
        button(this, cx - 110, 556, 46, 46, '<', () => this.cycle(i, -1), { size: 24, fill: 0xffe066 }),
        button(this, cx + 110, 556, 46, 46, '>', () => this.cycle(i, 1), { size: 24, fill: 0xffe066 }),
      );
    }
    let sims = sim;
    const refresh = () => {
      sims = new MatchSim(ORDER[this.picks[0]], ORDER[this.picks[1]]);
      for (let i = 0; i < 2; i++) {
        const d = getDef(ORDER[this.picks[i]]);
        names[i].setText(d.name);
        tags[i].setText(d.tagline);
        views[i].setSim(sims);
      }
    };
    this.cycle = (i: number, step: number) => {
      this.picks[i] = (this.picks[i] + step + ORDER.length) % ORDER.length;
      refresh();
    };
    refresh();
    // idle animation: step the menu sim without input
    this.events.on('update', () => {
      sims.frame += 1;
      for (const v of views) v.update();
    });

    const vsCpu = button(this, W / 2, 268, 436, 62, "Проти комп'ютера", () => this.start(true), { size: 25, fill: 0xffe066 });
    nav.add(
      vsCpu,
      button(this, W / 2, 348, 436, 62, 'Удвох на одному пристрої', () => this.start(false), { size: 25, fill: 0x7ce35a }),
      button(this, W / 2, 428, 436, 62, 'Онлайн: з різних пристроїв', () => this.online(), { size: 25, fill: 0xffa23a }),
    );
    nav.set(vsCpu);
    const help = this.add.text(W / 2, 672, this.helpText(), {
      fontFamily: FONT, fontSize: platform() === 'console' ? '19px' : '15px', color: '#ffffffaa', align: 'center', lineSpacing: 6,
    }).setOrigin(0.5);
    const moves = new MoveListPanel(this, () => moves.hide());
    const showMoves = () => (moves.visible ? moves.hide() : moves.show([ORDER[this.picks[0]], ORDER[this.picks[1]]]));
    const openSettings = () => this.scene.start('settings');
    const movesBtn = button(this, W / 2 - 118, 510, 228, 50, `Прийоми і комбо (${prompt('moves')})`, showMoves,
      { size: 16, fill: 0x5cd6ff });
    const setBtn = button(this, W / 2 + 118, 510, 228, 50,
      `Налаштування (${platform() === 'console' ? PAD.select : 'O'})`, openSettings, { size: 16, fill: 0xc58cff });
    nav.add(movesBtn, setBtn);
    // What the settings are now, in one quiet line (the no-chores mode stands out).
    const s = settings();
    const summary = this.add.text(W / 2, 572, settingsSummary(s, platform(), sfx.muted), {
      fontFamily: FONT, fontSize: '15px', color: s.day ? '#d8c8ff' : '#ffe066', align: 'center', fontStyle: s.day ? '' : 'bold',
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    summary.on('pointerup', openSettings);

    // Gamepad: the focus moves between the buttons, A presses, Y opens the moves, B closes them.
    let pads = -1;
    this.events.on('update', () => {
      const p = nav.update(!moves.visible);
      if (moves.visible) {
        if (p & (NAV_OK | NAV_BACK | NAV_Y)) moves.hide();
      } else if (p & NAV_Y) {
        showMoves();
      } else if (p & NAV_SELECT) {
        openSettings();
      }
      const n = padCount();
      if (n !== pads) {
        pads = n;
        help.setText(this.helpText());
      }
      summary.setVisible(!moves.visible);
    });

    const off = keys().onPress((code) => {
      if (code === 'KeyP') return showMoves();
      if (code === 'KeyO' && !moves.visible) return openSettings();
      if (moves.visible) {
        if (code === 'Escape') moves.hide();
        return;
      }
      if (code === 'Digit1' || code === 'Numpad1') this.start(true);
      else if (code === 'Digit2') this.start(false);
      else if (code === 'Digit3') this.online();
    });
    this.events.once('shutdown', () => {
      off();
      this.events.off('update');
    });
  }

  private helpText(): string {
    if (platform() === 'console') {
      const n = padCount();
      return [
        `Хрестовина — вибір  •  ${PAD.a} — натиснути  •  ${PAD.y} — прийоми  •  ${PAD.select} — налаштування`,
        n === 0 ? 'Геймпад не видно: натисни на ньому будь-яку кнопку'
          : n === 1 ? 'Геймпад підключено. Для гри удвох підключи другий'
          : `Підключено геймпадів: ${n}. Гравець 1 — перший, гравець 2 — другий`,
      ].join('\n');
    }
    if (platform() === 'phone') {
      return 'Торкнися кнопки  •  у бою: стік ліворуч, кнопки Л і С праворуч';
    }
    return [
      'Гравець 1: WASD, J — легкий, K — сильний  •  Гравець 2: стрілки, «,» — легкий, «.» — сильний',
      'Прийоми і комбо — P  •  Налаштування — O  •  1, 2, 3 — режими',
    ].join('\n');
  }

  /** Sunburst rays and a few stars, like the design's title screen. */
  private drawBackdrop(W: number, H: number): void {
    const g = this.add.graphics();
    const cx = W / 2;
    const cy = H * 0.62;
    const R = 1400;
    const n = 28;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2;
      const a1 = ((k + 0.5) / n) * Math.PI * 2;
      g.fillStyle(0x24123f, 1).fillTriangle(cx, cy, cx + Math.cos(a0) * R, cy + Math.sin(a0) * R,
        cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
    }
    g.lineStyle(3, 0x120822, 0.9);
    for (let k = 0; k < n * 2; k++) {
      const a = (k / (n * 2)) * Math.PI * 2;
      g.lineBetween(cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    }
    for (const [x, y] of [[90, 60], [240, 140], [420, 40], [880, 120], [1180, 90], [1230, 470], [60, 420]]) {
      g.fillStyle(0xffe066, 1).fillCircle(x, y, 3);
    }
  }

  /** on-screen touch buttons: the phone choice */
  private get touch(): boolean {
    return platform() === 'phone';
  }

  private cycle = (_i: number, _step: number): void => {};

  private online(room?: string): void {
    const cfg: LobbyConfig = { char: ORDER[this.picks[0]], touch: this.touch, day: settings().day, code: room };
    this.scene.start('lobby', cfg);
  }

  private start(vsCpu: boolean): void {
    const c1 = ORDER[this.picks[0]];
    const c2 = ORDER[this.picks[1]];
    const { day: withChores, cpuLevel } = settings();
    if (withChores) {
      const day: DayConfig = { c1, c2, vsCpu, touch: this.touch, cpuLevel, seed: Date.now() & 0x7fffffff };
      startDay(this, day);
      return;
    }
    const cfg: MatchConfig = { c1, c2, vsCpu, touch: this.touch, cpuLevel };
    this.scene.start('match', cfg);
  }
}
