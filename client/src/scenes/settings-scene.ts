// Settings screen, opened from the main menu: chores before the fight, platform, CPU level,
// sound, the controls hint. Every change is saved on this device right away.
import Phaser from 'phaser';
import { keys } from '../input/keyboard.ts';
import { FONT } from '../view/theme.ts';
import { button, type Button } from './button.ts';
import { sfx } from '../view/sfx.ts';
import { LEVEL_NAMES } from '../input/cpu-ai.ts';
import { PAD, PLATFORM_NAMES, applyCursor, nextPlatform, platform, setPlatform } from '../input/platform.ts';
import { NAV_BACK, NAV_START } from '../input/pad-nav.ts';
import { FocusNav } from './focus-nav.ts';
import { nextLevel, settings, updateSettings } from '../settings.ts';

interface Row {
  title: string;
  note: () => string;
  value: () => string;
  change: () => void;
  fill: number;
}

/** The rows of the settings screen, in order. */
function settingRows(): Row[] {
  return [
    {
      title: 'Хатні справи перед боєм',
      note: () => (settings().day ? 'Спершу справи наввипередки, потім бій' : 'Одразу бій, у всіх режимах'),
      value: () => (settings().day ? 'Так' : 'Ні — одразу бій'),
      change: () => updateSettings({ day: !settings().day }),
      fill: 0xc58cff,
    },
    {
      title: 'Граю на',
      note: () => ({
        pc: 'Клавіатура і миша',
        console: 'Геймпад: підказки з кнопками геймпада, без курсора',
        phone: 'Сенсорні кнопки на екрані',
      })[platform()],
      value: () => PLATFORM_NAMES[platform()],
      change: () => setPlatform(nextPlatform(platform())),
      fill: 0x9ad8ff,
    },
    {
      title: "Сила комп'ютера",
      note: () => "Для гри проти комп'ютера",
      value: () => LEVEL_NAMES[settings().cpuLevel],
      change: () => updateSettings({ cpuLevel: nextLevel(settings().cpuLevel) }),
      fill: 0xff9a6a,
    },
    {
      title: 'Звук',
      note: () => 'Удари, кнопки, оголошення',
      value: () => (sfx.muted ? 'Вимкнено' : 'Увімкнено'),
      change: () => sfx.setMuted(!sfx.muted),
      fill: 0xffe066,
    },
    {
      title: 'Підказка керування в бою',
      note: () => 'Рядок з кнопками внизу на початку бою',
      value: () => (settings().hints ? 'Так' : 'Ні'),
      change: () => updateSettings({ hints: !settings().hints }),
      fill: 0x7ce35a,
    },
  ];
}

export class SettingsScene extends Phaser.Scene {
  constructor() {
    super('settings');
  }

  create(): void {
    const W = this.scale.width;
    this.cameras.main.setBackgroundColor(0x1b0d33);
    applyCursor();
    const nav = new FocusNav(this, { keyboard: true });
    const pad = () => platform() === 'console';

    this.add.text(W / 2 + 5, 70 + 5, 'НАЛАШТУВАННЯ', { fontFamily: FONT, fontSize: '56px', color: '#141414', fontStyle: 'bold' })
      .setOrigin(0.5).setAngle(-2).setStroke('#141414', 12);
    this.add.text(W / 2, 70, 'НАЛАШТУВАННЯ', { fontFamily: FONT, fontSize: '56px', color: '#ffe066', fontStyle: 'bold' })
      .setOrigin(0.5).setAngle(-2).setStroke('#141414', 12);

    const g = this.add.graphics();
    const rows = settingRows();
    const left = 250;
    const top = 150;
    const step = 92;
    const buttons: Button[] = [];
    const notes: Phaser.GameObjects.Text[] = [];
    const refresh = () => {
      rows.forEach((r, i) => {
        buttons[i].setLabel(r.value());
        notes[i].setText(r.note());
      });
      back.setLabel(pad() ? `← Назад (${PAD.b})` : '← Назад (Esc)');
      done.setLabel(pad() ? `Готово (${PAD.b})` : 'Готово');
    };
    rows.forEach((r, i) => {
      const y = top + i * step;
      g.fillStyle(0x000000, 1).fillRoundedRect(left - 30 + 6, y - 38 + 6, 820, 76, 18);
      g.fillStyle(0x24123f, 1).fillRoundedRect(left - 30, y - 38, 820, 76, 18);
      g.lineStyle(4, 0x141414, 1).strokeRoundedRect(left - 30, y - 38, 820, 76, 18);
      this.add.text(left, y - 12, r.title, { fontFamily: FONT, fontSize: '24px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0, 0.5);
      notes.push(this.add.text(left, y + 17, '', { fontFamily: FONT, fontSize: '15px', color: '#d8c8ff' }).setOrigin(0, 0.5));
      buttons.push(button(this, left + 620, y, 280, 54, '', () => {
        r.change();
        refresh();
      }, { size: 20, fill: r.fill }));
    });
    const back = button(this, 120, 40, 200, 52, '', () => this.back(), { size: 20 });
    const done = button(this, W / 2, top + rows.length * step + 10, 300, 62, '', () => this.back(), { size: 25, fill: 0xffe066 });
    nav.add(...buttons, done, back);
    nav.set(buttons[0]);
    refresh();

    this.events.on('update', () => {
      const p = nav.update();
      if (p & (NAV_BACK | NAV_START)) this.back();
    });
    const off = keys().onPress((code) => {
      if (code === 'KeyO') this.back(); // Esc comes through the FocusNav as B
    });
    this.events.once('shutdown', () => {
      off();
      this.events.off('update');
    });
  }

  private back(): void {
    this.scene.start('menu');
  }
}
