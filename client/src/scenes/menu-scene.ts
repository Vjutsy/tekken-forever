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
import { LEVEL_NAMES, type CpuLevel } from '../input/cpu-ai.ts';
import { PAD, PLATFORM_NAMES, applyCursor, nextPlatform, platform, prompt, setPlatform } from '../input/platform.ts';
import { NAV_BACK, NAV_OK, NAV_Y, padCount } from '../input/pad-nav.ts';
import { FocusNav } from './focus-nav.ts';

const LEVEL_KEY = 'tf-cpu-level';
const DAY_KEY = 'tf-day';

/** Whole day (chores → fight) or straight to the fight, as picked last time. */
function savedDay(): boolean {
  try {
    return localStorage.getItem(DAY_KEY) !== '0';
  } catch {
    return true;
  }
}

/** The CPU level the player picked last time (kept on this device). */
function savedLevel(): CpuLevel {
  try {
    const v = Number(localStorage.getItem(LEVEL_KEY));
    if (v === 1 || v === 2 || v === 3) return v;
  } catch {
    // storage blocked: use the default
  }
  return 2;
}

export class MenuScene extends Phaser.Scene {
  private picks = [0, 1];
  /** whole day (chores → fight) or straight to the fight */
  private day = savedDay();
  private cpuLevel: CpuLevel = savedLevel();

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
    // Skip the chores: straight to the fight, in every mode (CPU, two players, online).
    const dayBtn = button(this, W / 2 - 118, 510, 228, 50, '', () => {
      this.day = !this.day;
      try {
        localStorage.setItem(DAY_KEY, this.day ? '1' : '0');
      } catch {
        // storage blocked: keep it for this session only
      }
      dayLabel();
    }, { size: 16, fill: 0xc58cff });
    const dayLabel = () => dayBtn.setLabel(this.day ? 'Хатні справи: так' : 'Без справ — одразу бій');
    dayLabel();
    const help = this.add.text(W / 2, 672, '', {
      fontFamily: FONT, fontSize: '15px', color: '#ffffffaa', align: 'center', lineSpacing: 6,
    }).setOrigin(0.5);
    const platBtn = button(this, W / 2 + 118, 510, 228, 50, '', () => {
      setPlatform(nextPlatform(platform()));
      platLabel();
    }, { size: 16, fill: 0x9ad8ff });
    const platLabel = () => {
      platBtn.setLabel(`Граю на: ${PLATFORM_NAMES[platform()]}`);
      movesBtn.setLabel(`Прийоми і комбо (${prompt('moves')})`);
      help.setText(this.helpText()).setFontSize(platform() === 'console' ? 19 : 15);
    };
    const soundBtn = button(this, W - 68, 52, 64, 56, '', () => {
      sfx.setMuted(!sfx.muted);
      soundLabel();
    }, { size: 15, fill: 0xffe066 });
    const soundLabel = () => soundBtn.setLabel(sfx.muted ? 'Звук\nвимк.' : 'Звук\nувімк.');
    soundLabel();

    const moves = new MoveListPanel(this, () => moves.hide());
    const showMoves = () => (moves.visible ? moves.hide() : moves.show([ORDER[this.picks[0]], ORDER[this.picks[1]]]));
    const movesBtn = button(this, W / 2 - 118, 590, 228, 50, '', showMoves, { size: 16, fill: 0x5cd6ff });
    const lvlBtn = button(this, W / 2 + 118, 590, 228, 50, '', () => {
      this.cpuLevel = ((this.cpuLevel % 3) + 1) as CpuLevel;
      try {
        localStorage.setItem(LEVEL_KEY, String(this.cpuLevel));
      } catch {
        // storage blocked: keep it for this session only
      }
      lvlLabel();
    }, { size: 16, fill: 0xff9a6a });
    const lvlLabel = () => lvlBtn.setLabel(`Комп'ютер: ${LEVEL_NAMES[this.cpuLevel]}`);
    lvlLabel();
    platLabel();
    nav.add(dayBtn, platBtn, movesBtn, lvlBtn, soundBtn);

    // Gamepad: the focus moves between the buttons, A presses, Y opens the moves, B closes them.
    let pads = -1;
    this.events.on('update', () => {
      const p = nav.update(!moves.visible);
      if (moves.visible) {
        if (p & (NAV_OK | NAV_BACK | NAV_Y)) moves.hide();
      } else if (p & NAV_Y) {
        showMoves();
      }
      const n = padCount();
      if (n !== pads) {
        pads = n;
        help.setText(this.helpText());
      }
    });

    const off = keys().onPress((code) => {
      if (code === 'KeyP') return showMoves();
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
        `Хрестовина — вибір  •  ${PAD.a} — натиснути  •  ${PAD.y} — прийоми  •  ${PAD.b} — назад`,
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
      'Комбо і спецприйоми кожного бійця — кнопка «Прийоми» або P  •  1, 2, 3 — режими',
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
    const cfg: LobbyConfig = { char: ORDER[this.picks[0]], touch: this.touch, day: this.day, code: room };
    this.scene.start('lobby', cfg);
  }

  private start(vsCpu: boolean): void {
    const c1 = ORDER[this.picks[0]];
    const c2 = ORDER[this.picks[1]];
    if (this.day) {
      const day: DayConfig = { c1, c2, vsCpu, touch: this.touch, cpuLevel: this.cpuLevel, seed: Date.now() & 0x7fffffff };
      startDay(this, day);
      return;
    }
    const cfg: MatchConfig = { c1, c2, vsCpu, touch: this.touch, cpuLevel: this.cpuLevel };
    this.scene.start('match', cfg);
  }
}
