// The move list overlay: both fighters' combo strings, specials and throws.
import Phaser from 'phaser';
import { getDef } from '../sim/fighter-defs.ts';
import { FONT } from './theme.ts';
import { fighterColor } from './chore-view.ts';
import { moveList } from './move-text.ts';
import { button } from '../scenes/button.ts';
import { PAD, platform } from '../input/platform.ts';

const W = 1280;
const H = 720;

export class MoveListPanel {
  readonly root: Phaser.GameObjects.Container;
  private readonly cols: Phaser.GameObjects.Container;

  constructor(private readonly scene: Phaser.Scene, onClose: () => void) {
    const shade = scene.add.rectangle(W / 2, H / 2, W, H, 0x0b0418, 0.88).setInteractive();
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 1).fillRoundedRect(48 + 8, 40 + 8, W - 96, H - 80, 26);
    g.fillStyle(0x24123f, 1).fillRoundedRect(48, 40, W - 96, H - 80, 26);
    g.lineStyle(5, 0x141414, 1).strokeRoundedRect(48, 40, W - 96, H - 80, 26);
    const title = scene.add.text(W / 2, 80, 'ПРИЙОМИ', {
      fontFamily: FONT, fontSize: '40px', color: '#ffe066', fontStyle: 'bold',
    }).setOrigin(0.5).setStroke('#141414', 9);
    const legend = scene.add.text(W / 2, 120,
      'Л — легкий удар, С — сильний  •  стрілки для бійця обличчям праворуч  •  комбо: наступну кнопку — коли удар влучив', {
        fontFamily: FONT, fontSize: '15px', color: '#d8c8ff',
      }).setOrigin(0.5);
    this.cols = scene.add.container(0, 0);
    const close = button(scene, W / 2, H - 80, 220, 52, `Закрити (${platform() === 'console' ? PAD.b : 'P'})`, onClose, { size: 20, fill: 0xffe066 });
    this.root = scene.add.container(0, 0, [shade, g, title, legend, this.cols, close.container])
      .setDepth(300).setVisible(false);
  }

  /** Shows the list for the given fighters (one column each; one column if both are the same). */
  show(ids: readonly string[]): void {
    this.cols.removeAll(true);
    const uniq = [...new Set(ids)];
    const colW = (W - 160) / uniq.length;
    uniq.forEach((id, k) => {
      const def = getDef(id);
      const x0 = 80 + k * colW;
      const col = `#${fighterColor(id).toString(16).padStart(6, '0')}`;
      const add = (x: number, y: number, s: string, size: number, color: string, bold = false) =>
        this.cols.add(this.scene.add.text(x, y, s, {
          fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal',
        }).setStroke('#141414', bold ? 6 : 3));
      add(x0, 150, def.name.toUpperCase(), 32, col, true);
      let y = 200;
      for (const sec of moveList(def)) {
        add(x0, y, sec.title, 20, '#ffe066', true);
        y += 30;
        for (const r of sec.rows) {
          add(x0 + 12, y, r.name, 19, '#ffffff');
          const inp = this.scene.add.text(x0 + colW - 40, y, r.input, {
            fontFamily: FONT, fontSize: '20px', color: '#9ad8ff', fontStyle: 'bold',
          }).setOrigin(1, 0).setStroke('#141414', 4);
          this.cols.add(inp);
          y += 28;
        }
        y += 12;
      }
    });
    this.root.setVisible(true);
  }

  hide(): void {
    this.root.setVisible(false);
  }

  get visible(): boolean {
    return this.root.visible;
  }
}
