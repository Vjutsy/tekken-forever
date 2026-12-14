// The quarrel before the chores: both fighters slide in, glare, go red, shake their
// fists and steam. Cartoon only. View: an idle MatchSim just animates the fighters.
import Phaser from 'phaser';
import { MatchSim } from '../sim/match-sim.ts';
import { getDef } from '../sim/fighter-defs.ts';
import { FACEOFF_FRAMES, faceOffBeat } from '../scenes/face-off-timeline.ts';
import { FighterView } from './fighter-view.ts';
import { INK, Pen, mix, v, type V } from './draw.ts';
import { FONT } from './theme.ts';

const FEET_Y = 640;
const SCALE = 1.5;
const HOME_X = [440, 840];
const FROM_X = [-220, 1500];
/** Points on each fighter (local px, facing right): eye level and top of the head. */
const HEAD: Record<string, { eye: V; top: V }> = {
  glorp: { eye: v(10, -172), top: v(0, -142) },
  zix: { eye: v(6, -134), top: v(0, -168) },
  fungo: { eye: v(10, -120), top: v(0, -190) },
  bzyk: { eye: v(10, -128), top: v(0, -160) },
};
const DEPTH = 25;

export class FaceOffView {
  private readonly sim: MatchSim;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly pen: Pen;
  private readonly fighters: FighterView[];
  private readonly say: Phaser.GameObjects.Text[];
  private readonly shout: Phaser.GameObjects.Text;
  private readonly caption: Phaser.GameObjects.Text;
  private readonly title: Phaser.GameObjects.Text;
  private readonly skip: Phaser.GameObjects.Text;
  private readonly all: { destroy(): void }[] = [];
  private shook = false;
  t = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly ids: [string, string], skippable: boolean) {
    this.sim = new MatchSim(ids[0], ids[1]);
    this.bg = scene.add.graphics().setDepth(DEPTH);
    this.fighters = [0, 1].map((i) => {
      const fv = new FighterView(scene, this.sim, i);
      fv.setDepth(DEPTH + 2 + i);
      return fv;
    });
    this.fx = scene.add.graphics().setDepth(DEPTH + 4);
    this.pen = new Pen(this.fx);
    const text = (size: number, color: string) => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold', align: 'center',
    }).setDepth(DEPTH + 5);
    this.say = [0, 1].map(() => text(26, '#141414').setOrigin(0.5, 1));
    this.shout = text(96, '#ff5a3a').setOrigin(0.5).setStroke('#141414', 14).setPosition(640, 240);
    this.caption = text(26, '#ffe066').setOrigin(0.5).setStroke('#141414', 7).setPosition(640, 680);
    const names = ids.map((id) => getDef(id).name);
    this.title = text(30, '#ffffff').setOrigin(0.5, 0).setStroke('#141414', 7).setPosition(640, 124)
      .setText(`${names[0]}  проти  ${names[1]}`);
    this.skip = text(17, '#d8c8ff').setOrigin(1, 1).setPosition(1262, 712)
      .setText('J / Enter / тап — пропустити').setVisible(skippable);
    this.all.push(this.bg, this.fx, ...this.say, this.shout, this.caption, this.title, this.skip);
  }

  /** One 60 Hz frame. */
  tick(): void {
    this.t += 1;
    this.sim.step(0, 0);
  }

  get done(): boolean {
    return this.t >= FACEOFF_FRAMES;
  }

  draw(): void {
    const b = faceOffBeat(this.t);
    const t = this.t;
    this.drawBackdrop(b.anger);
    const g = this.fx.clear();
    const pos = [0, 1].map((i) => FROM_X[i] + (HOME_X[i] - FROM_X[i]) * b.slide);
    const facing = [1, -1];
    const at = (i: number, p: V): V => v(pos[i] + p.x * SCALE * facing[i], FEET_Y + p.y * SCALE);
    for (let i = 0; i < 2; i++) {
      const fv = this.fighters[i];
      fv.anger = b.anger;
      fv.yell = b.shout !== '' || b.say[i] !== '';
      fv.at = { x: pos[i], y: FEET_Y, s: SCALE, facing: facing[i] };
      fv.update();
    }
    const head = (i: number) => HEAD[this.ids[i]] ?? HEAD.glorp;
    // the glare: a crackling bolt from eye to eye once they are face to face
    if (b.slide >= 1 && b.anger > 0.15) {
      const a = at(0, head(0).eye);
      const c = at(1, head(1).eye);
      const n = 9;
      const pts: V[] = [];
      for (let k = 0; k <= n; k++) {
        const j = k === 0 || k === n ? 0 : (((t * 7 + k * 13) % 17) - 8) * 2.2 * b.anger;
        pts.push(v(a.x + ((c.x - a.x) * k) / n + 20 * (k === 0 ? 1 : k === n ? -1 : 0), a.y + ((c.y - a.y) * k) / n + j));
      }
      for (const [w, col] of [[11, INK], [6, 0xffe066]] as const) {
        g.lineStyle(w, col, t % 6 < 4 ? 1 : 0.55).beginPath();
        g.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
        g.strokePath();
      }
    }
    for (let i = 0; i < 2; i++) {
      const top = at(i, head(i).top);
      // steam from the top of the head, two plumes
      if (b.anger > 0.35) {
        for (let k = 0; k < 8; k++) {
          const ph = (t * 1.6 + k * 15) % 60;
          const side = k % 2 === 0 ? -1 : 1;
          const r = 7 + ph * 0.3;
          const alpha = (1 - ph / 60) * Math.min(1, (b.anger - 0.35) * 3) * 0.9;
          this.pen.circle(v(top.x + side * (22 + ph * 0.5), top.y - 10 - ph * 1.5), r, 0xffffff, alpha);
        }
      }
      // the cartoon "angry vein" mark next to the head
      if (b.anger > 0.55) {
        const c = at(i, v(-46, head(i).top.y + 4));
        const s = 13 + Math.sin(t * 0.5) * 3;
        for (let q = 0; q < 4; q++) {
          const ang = (q * Math.PI) / 2 + Math.PI / 4;
          const m = v(c.x + Math.cos(ang) * s, c.y + Math.sin(ang) * s);
          g.lineStyle(5, 0xff2a3a, 1).beginPath();
          g.arc(m.x, m.y, s * 0.75, ang + Math.PI * 0.6, ang + Math.PI * 1.4, false);
          g.strokePath();
        }
      }
      // speech bubble
      const say = this.say[i];
      say.setText(b.say[i]).setVisible(b.say[i] !== '');
      if (b.say[i]) {
        const bx = pos[i] + (i === 0 ? -20 : 20);
        const by = 250;
        say.setPosition(bx, by);
        const w = say.width + 36;
        const h = say.height + 22;
        const x0 = bx - w / 2;
        const y0 = by - h + 11;
        g.fillStyle(INK, 1).fillRoundedRect(x0 + 5, y0 + 5, w, h, 18);
        g.fillStyle(0xffffff, 1).fillRoundedRect(x0, y0, w, h, 18);
        g.lineStyle(5, INK, 1).strokeRoundedRect(x0, y0, w, h, 18);
        const tx = bx + (i === 0 ? 30 : -30);
        g.fillStyle(0xffffff, 1).fillTriangle(tx - 14, y0 + h - 3, tx + 14, y0 + h - 3, tx + (i === 0 ? 4 : -4), y0 + h + 26);
        g.lineStyle(5, INK, 1).beginPath();
        g.moveTo(tx - 14, y0 + h).lineTo(tx + (i === 0 ? 4 : -4), y0 + h + 26).lineTo(tx + 14, y0 + h).strokePath();
      }
    }
    // the shout, shaking
    this.shout.setText(b.shout).setVisible(b.shout !== '')
      .setPosition(640 + Math.sin(t * 2.7) * 6, 250 + Math.cos(t * 3.1) * 4)
      .setScale(1 + Math.max(0, 1 - Math.abs(t - 143) / 8) * 0.25);
    if (b.shout && !this.shook) {
      this.shook = true;
      this.scene.cameras.main.shake(260, 0.008);
    }
    this.caption.setText(b.caption).setVisible(b.caption !== '');
    this.title.setAlpha(1 - b.anger * 0.6);
    if (b.flash > 0) g.fillStyle(0xffffff, b.flash * 0.85).fillRect(0, 104, 1280, 616);
  }

  /** Sunburst behind the fighters that turns from purple to angry red. */
  private drawBackdrop(anger: number): void {
    const g = this.bg.clear();
    g.fillStyle(mix(0x2a1a4a, 0x5a1426, anger), 1).fillRect(0, 104, 1280, 616);
    const cx = 640;
    const cy = 430;
    const rays = 18;
    const spin = this.t * 0.004;
    g.fillStyle(mix(0x3a2466, 0x9a2232, anger), 1);
    for (let k = 0; k < rays; k++) {
      const a0 = spin + (k * Math.PI * 2) / rays;
      const a1 = a0 + Math.PI / rays;
      g.fillTriangle(cx, cy, cx + Math.cos(a0) * 1400, cy + Math.sin(a0) * 1400, cx + Math.cos(a1) * 1400, cy + Math.sin(a1) * 1400);
    }
    // a hot glow between the two of them
    for (let r = 5; r >= 1; r--) {
      g.fillStyle(0xff7a3a, 0.07 * anger).fillCircle(cx, cy - 40, 60 * r);
    }
    // floor
    g.fillStyle(0x2ec4b6, 1).fillRect(0, FEET_Y, 1280, 720 - FEET_Y);
    g.fillStyle(0x000000, 1).fillRect(0, FEET_Y, 1280, 6);
    // shadows under the feet
    for (let i = 0; i < 2; i++) g.fillStyle(0x000000, 0.3).fillEllipse(HOME_X[i], FEET_Y + 4, 150, 18);
  }

  destroy(): void {
    for (const o of this.all) o.destroy();
    for (const f of this.fighters) f.destroy();
  }
}
