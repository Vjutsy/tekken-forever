// The animated "how to play" card shown before each chore (design canvas: "Підказки до справ").
// One command word, the fighter doing the chore, keys that press themselves (or a finger on
// the touch buttons), a timing zone / water meter where it matters, and a ready chip per player.
// View only: the scene tells it the chore, who is ready and how much intro time is left.
import Phaser from 'phaser';
import { CHORE_INFO, type ChoreId } from '../sim/chores.ts';
import { FONT } from './theme.ts';
import { CHORE_FRAMES, CHORE_LAYERS, PANEL_W } from './chore-view.ts';
import { choreKey } from './chore-fighter-art.ts';

const INK = 0x141414;
const WORD: Record<ChoreId, string> = { dishes: 'ТРИ!', sweep: 'МЕТИ!', papers: 'ЛЯП!', plants: 'ЛИЙ!' };
const WALL: Record<ChoreId, number> = { dishes: 0xbfe9ff, sweep: 0xffd9a8, papers: 0xd8ccff, plants: 0xc9f5c0 };
/** Loop length of each chore's demo, in frames. */
const CYCLE: Record<ChoreId, number> = { dishes: 48, sweep: 42, papers: 84, plants: 132 };

/** What one player presses: two keys to alternate, or one key; touch shows round buttons and a finger. */
export interface TutorialKeys {
  label: string;
  a: string;
  b: string;
  touch: boolean;
}

// Panel geometry (inside the chore area between the top and bottom bars).
const PX = 110;
const PY = 120;
const PW = 1060;
const PH = 468;
const DEMO = { x: PX + 36, y: PY + 158, w: 380, h: 236 };
const KX = PX + 470;

export class ChoreTutorial {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly word: Phaser.GameObjects.Text;
  private readonly how: Phaser.GameObjects.Text;
  private readonly foot: Phaser.GameObjects.Text;
  private readonly day: Phaser.GameObjects.Text;
  private names: [string, string] = ['', ''];
  private showDay = false;
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private readonly caps: Phaser.GameObjects.Text[] = [];
  private readonly chips: Phaser.GameObjects.Text[] = [];
  private demo: Phaser.GameObjects.Image[][] = [];
  private id: ChoreId = 'dishes';
  private rows: TutorialKeys[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    const text = (size: number, color: string) => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold',
    }).setDepth(41);
    this.g = scene.add.graphics().setDepth(40);
    this.word = text(92, '#ffe066').setStroke('#141414', 12).setShadow(7, 7, '#141414', 0, true, true)
      .setOrigin(0, 0.5).setPosition(PX + 40, PY + 70);
    this.how = text(22, '#ffffff').setPosition(PX + 40, PY + 122).setWordWrapWidth(PW - 80);
    this.foot = text(16, '#cbbfe8').setPosition(PX + 40, PY + PH - 44).setFontStyle('normal')
      .setText('Натисни будь-яку кнопку, коли готовий');
    // Before the first chore: what the whole day is about, for someone who has never played.
    this.day = text(17, '#ffe066').setPosition(KX, DEMO.y + 168).setWordWrapWidth(PX + PW - 40 - KX)
      .setLineSpacing(4)
      .setText([
        'Перед бійкою: 3 хатні справи навипередки.',
        'Швидше впорався = більше гніву (до +50% урону в бою).',
        'Хто перший зробить усі справи, той б\'є першим.',
      ].join('\n'));
    for (let i = 0; i < 3; i++) this.labels.push(text(16, '#cbbfe8'));
    for (let i = 0; i < 6; i++) this.caps.push(text(26, '#141414').setOrigin(0.5).setDepth(42));
    for (let i = 0; i < 2; i++) {
      this.chips.push(text(18, '#141414').setOrigin(1, 0.5).setPadding(16, 6, 16, 6));
    }
    this.hide();
  }

  /** Sets up the card for a chore. `rows` lists the players on this device (none for CPUs). */
  show(
    id: ChoreId, fighter: string, rows: TutorialKeys[], names: [string, string], colors: [number, number], first = false,
  ): void {
    this.id = id;
    this.names = names;
    this.showDay = first;
    this.rows = rows.slice(0, 3);
    for (const layer of this.demo) for (const im of layer) im.destroy();
    this.demo = [];
    // the fighter doing the chore: the chore's own SVG layers, scaled into the demo box
    const s = DEMO.w / PANEL_W;
    const key = (l: string) => choreKey(id, fighter, l);
    const img = (k: string) => this.scene.textures.exists(k)
      ? this.scene.add.image(DEMO.x, DEMO.y + DEMO.h - 4, k).setOrigin(0, 1).setScale(s).setDepth(41)
        .setCrop(...demoCrop(this.scene.textures.getFrame(k), s))
      : null;
    const back = CHORE_LAYERS[id].includes('back') ? img(key('back')) : null;
    const frames: Phaser.GameObjects.Image[] = [];
    for (let k = 1; k <= CHORE_FRAMES[id]; k++) {
      const im = img(key(`f${k}`));
      if (im) frames.push(im);
    }
    const front = CHORE_LAYERS[id].includes('front') ? img(key('front')) : null;
    this.demo = [back ? [back] : [], frames, front ? [front] : []];
    this.word.setText(WORD[id]);
    this.how.setText(CHORE_INFO[id].how);
    this.rows.forEach((r, i) => this.labels[i].setText(r.label));
    for (let i = 0; i < 2; i++) {
      this.chips[i].setData('col', colors[i]).setData('ready', null);
    }
    this.setVisible(true);
  }

  hide(): void {
    this.setVisible(false);
  }

  private setVisible(on: boolean): void {
    this.g.setVisible(on);
    for (const o of [this.word, this.how, ...this.chips]) o.setVisible(on);
    this.foot.setVisible(on && this.rows.length > 0);
    this.day.setVisible(on && this.showDay);
    this.labels.forEach((l, i) => l.setVisible(on && i < this.rows.length));
    this.caps.forEach((c) => c.setVisible(false));
    for (const layer of this.demo) for (const im of layer) im.setVisible(on);
    if (!on) this.g.clear();
  }

  /** `age` = frames since the card appeared, `left` = 0..1 of intro time left, `ready` per player. */
  draw(age: number, left: number, ready: [boolean, boolean], waiting = false): void {
    const g = this.g.clear();
    const id = this.id;
    const ph = (age % CYCLE[id]) / CYCLE[id];
    // dim the chore panels, then the card with a hard shadow
    g.fillStyle(0x000000, 0.55).fillRect(0, 110, 1280, 490);
    g.fillStyle(0x000000, 1).fillRoundedRect(PX + 10, PY + 10, PW, PH, 28);
    g.fillStyle(0x1b0d33, 1).fillRoundedRect(PX, PY, PW, PH, 28);
    g.lineStyle(6, 0x000000, 1).strokeRoundedRect(PX, PY, PW, PH, 28);
    this.word.setRotation(Math.sin(age * 0.12) * 0.06).setScale(1 + Math.sin(age * 0.24) * 0.03);
    // timer ring
    const rx = PX + PW - 70;
    const ry = PY + 66;
    // (no ring while it waits for a key press: there is no time limit then)
    if (!waiting) {
      g.fillStyle(0x2b1a4f, 1).fillCircle(rx, ry, 30).lineStyle(5, 0x000000, 1).strokeCircle(rx, ry, 30);
      g.lineStyle(8, 0xffe066, 1).beginPath()
        .arc(rx, ry, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, left), false).strokePath();
    }
    // demo box: wall, fighter frames cycling
    g.fillStyle(WALL[id], 1).fillRect(DEMO.x, DEMO.y, DEMO.w, DEMO.h);
    g.fillStyle(0x5a3aae, 1).fillRect(DEMO.x, DEMO.y + DEMO.h - 14, DEMO.w, 14);
    const frames = this.demo[1] ?? [];
    const fi = Math.floor(ph * frames.length) % Math.max(1, frames.length);
    frames.forEach((im, i) => im.setVisible(i === fi));
    g.lineStyle(5, 0x000000, 1).strokeRoundedRect(DEMO.x, DEMO.y, DEMO.w, DEMO.h, 14);

    // keys per player row
    this.caps.forEach((c) => c.setVisible(false));
    const press = this.pressed(ph);
    this.rows.forEach((r, i) => {
      const y = DEMO.y + 22 + i * 76;
      this.labels[i].setPosition(KX, y + 18).setVisible(true);
      const x0 = KX + 112;
      const two = id === 'dishes' || id === 'sweep';
      this.cap(i * 2, x0, y, r.a, r.touch, two ? press[0] : press[0] || press[1]);
      if (two) {
        // arrows between the two keys light up toward the key being pressed
        const ax = x0 + 78;
        this.arrow(ax, y + 29, -1, press[0]);
        this.arrow(ax + 46, y + 29, 1, press[1]);
        this.cap(i * 2 + 1, x0 + 150, y, r.b, r.touch, press[1]);
        if (r.touch) this.finger(press[0] ? x0 + 44 : x0 + 194, y + 40);
      } else if (r.touch) {
        this.finger(x0 + 44, y + (press[0] || press[1] ? 40 : 26));
      }
    });
    // timing zone (papers) or water meter (plants)
    const ex = KX + 250;
    const ey = DEMO.y + 22;
    if (id === 'papers') {
      g.fillStyle(0x2b1a4f, 1).fillRoundedRect(ex, ey + 40, 160, 30, 15);
      g.fillStyle(press[0] ? 0xb6ff8e : 0x3e9a2e, 1).fillRect(ex + 70, ey + 40, 36, 30);
      g.lineStyle(4, 0x000000, 1).strokeRoundedRect(ex, ey + 40, 160, 30, 15);
      const mx = ex + 6 + ph * 140;
      g.fillStyle(0xff4f6d, 1).fillRoundedRect(mx, ey + 44, 14, 22, 5).lineStyle(3, 0x000000, 1)
        .strokeRoundedRect(mx, ey + 44, 14, 22, 5);
    } else if (id === 'plants') {
      const h = 130;
      g.fillStyle(0x2b1a4f, 1).fillRoundedRect(ex + 50, ey, 44, h, 10);
      g.fillStyle(0x7ce35a, 1).fillRect(ex + 50, ey + h * 0.22, 44, h * 0.16);
      const fill = ph < 0.1 ? 0 : Math.min(0.7, ((ph - 0.1) / 0.62) * 0.7);
      g.fillStyle(0x7ff9ff, 1).fillRect(ex + 50, ey + h * (1 - fill), 44, h * fill);
      g.lineStyle(4, 0x000000, 1).strokeRoundedRect(ex + 50, ey, 44, h, 10);
    }
    // waiting for a key: the hint pulses so a first-time player sees what to do
    this.foot.setText(waiting ? 'Натисни будь-яку кнопку, щоб почати!' : 'Натисни будь-яку кнопку, коли готовий')
      .setColor(waiting ? '#ffe066' : '#cbbfe8').setFontSize(waiting ? 20 : 16)
      .setAlpha(waiting ? 0.8 + 0.2 * Math.sin(age * 0.15) : 1);
    // ready chips
    let cx = PX + PW - 36;
    for (let i = 1; i >= 0; i--) {
      const c = this.chips[i];
      if (c.getData('ready') !== ready[i]) {
        c.setData('ready', ready[i]).setText(ready[i] ? `${this.names[i]} готовий ✓` : `${this.names[i]}: тисни кнопку`);
      }
      const col = (c.getData('col') as number | undefined) ?? 0x7ce35a;
      c.setPosition(cx, PY + PH - 34)
        .setBackgroundColor(ready[i] ? `#${col.toString(16).padStart(6, '0')}` : '#2b1a4f')
        .setColor(ready[i] ? '#141414' : '#cbbfe8');
      cx -= c.width + 14;
    }
  }

  /** Which of the two demo keys is down at this point of the loop. */
  private pressed(ph: number): [boolean, boolean] {
    switch (this.id) {
      case 'dishes':
      case 'sweep':
        return [ph < 0.5, ph >= 0.5];
      case 'papers':
        return [ph >= 0.5 && ph < 0.64, false];
      case 'plants':
        return [ph >= 0.1 && ph < 0.72, false];
    }
  }

  private cap(slot: number, x: number, y: number, label: string, round: boolean, down: boolean): void {
    const g = this.g;
    const dy = down ? 7 : 0;
    const fill = down ? 0xffe066 : 0xffffff;
    if (round) {
      if (!down) g.fillStyle(0x000000, 1).fillCircle(x + 29, y + 36, 31);
      g.fillStyle(fill, 1).fillCircle(x + 29, y + 29 + dy, 31).lineStyle(4, 0x000000, 1).strokeCircle(x + 29, y + 29 + dy, 31);
    } else {
      if (!down) g.fillStyle(0x000000, 1).fillRoundedRect(x, y + 7, 58, 58, 12);
      g.fillStyle(fill, 1).fillRoundedRect(x, y + dy, 58, 58, 12);
      g.lineStyle(4, 0x000000, 1).strokeRoundedRect(x, y + dy, 58, 58, 12);
    }
    this.caps[slot].setText(label).setPosition(x + 29, y + 29 + dy).setVisible(true);
  }

  private arrow(x: number, y: number, dir: number, on: boolean): void {
    const g = this.g;
    g.lineStyle(5, 0xffe066, on ? 1 : 0.25).beginPath();
    g.moveTo(x - 14 * dir, y).lineTo(x + 14 * dir, y);
    g.moveTo(x + 4 * dir, y - 9).lineTo(x + 14 * dir, y).lineTo(x + 4 * dir, y + 9);
    g.strokePath();
  }

  /** A cartoon fingertip pointing down at (x, y). */
  private finger(x: number, y: number): void {
    const g = this.g;
    g.fillStyle(0xffd9a8, 1).fillRoundedRect(x - 9, y - 6, 18, 40, 9).fillRoundedRect(x - 6, y + 18, 34, 26, 10);
    g.lineStyle(3.5, INK, 1).strokeRoundedRect(x - 9, y - 6, 18, 40, 9).strokeRoundedRect(x - 6, y + 18, 34, 26, 10);
  }
}

/** Crop (in texture pixels) that keeps a bottom-left anchored image inside the demo box.
 * Phaser 4 has no geometry masks in WebGL, and a crop is cheaper anyway. */
function demoCrop(f: Phaser.Textures.Frame, scale: number): [number, number, number, number] {
  const w = Math.min(f.width, DEMO.w / scale);
  const h = Math.min(f.height, DEMO.h / scale);
  return [0, f.height - h, w, h];
}
