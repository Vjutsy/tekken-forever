// Background, projectiles, hit sparks and the optional hitbox overlay (F1).
import Phaser from 'phaser';
import type { MatchSim, Rect, SimEvent } from '../sim/match-sim.ts';
import { Pen, add, fromAngle, scale, v, type V } from './draw.ts';
import { GROUND_Y } from './fighter-view.ts';
import { Rng } from '../sim/rng.ts';

interface Spark {
  pos: V;
  age: number;
  heavy: boolean;
  kind: string;
}

export class StageView {
  showBoxes = false;
  private sparks: Spark[] = [];
  private stars: { x: number; y: number; r: number }[] = [];
  private readonly sky: Pen;
  private readonly overlay: Pen;

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim) {
    const rng = new Rng(42);
    for (let i = 0; i < 70; i++) {
      this.stars.push({ x: rng.int(0, 1280), y: rng.int(0, 430), r: 1 + rng.int(0, 150) / 100 });
    }
    const bg = new Pen(scene.add.graphics().setDepth(-10));
    this.drawStatic(bg);
    this.sky = new Pen(scene.add.graphics().setDepth(-9));
    this.overlay = new Pen(scene.add.graphics().setDepth(50));
    const fg = new Pen(scene.add.graphics().setDepth(-5));
    this.drawFloor(fg);
  }

  addEvent(e: SimEvent): void {
    if ('x' in e) {
      this.sparks.push({
        pos: v(e.x / 100, GROUND_Y - e.y / 100),
        age: 0,
        heavy: 'heavy' in e ? e.heavy : false,
        kind: e.type,
      });
    }
  }

  /** Called once per sim frame. */
  tick(): void {
    for (const s of this.sparks) s.age += 1;
    this.sparks = this.sparks.filter((s) => s.age < 16);
  }

  /** Called once per rendered frame. */
  draw(): void {
    const t = this.sim.frame;
    const sky = this.sky;
    sky.g.clear();
    for (const s of this.stars) {
      const tw = 0.5 + 0.5 * Math.sin(t * 0.05 + s.x);
      sky.circle(v(s.x, s.y), s.r, 0xffffff, 0.3 + 0.5 * tw);
    }
    this.drawOverlay();
  }

  private drawStatic(pen: Pen): void {
    pen.rect(0, 0, 1280, 720, 0x1b0d33);
    pen.rect(0, 260, 1280, 380, 0x2c1450);
    // Planets
    pen.circle(v(1040, 150), 90, 0xff8a5c);
    pen.arc(v(1040, 150), 130, 2.6, 6.2, 0xffd36e, 6);
    pen.circle(v(220, 110), 34, 0x5cd6ff);
    // Alien city silhouettes
    let x = 0;
    let k = 0;
    while (x < 1280) {
      const w = 60 + ((k * 37) % 70);
      const h = 90 + ((k * 53) % 160);
      pen.rect(x, GROUND_Y - 40 - h, w - 10, h, 0x3a1d63);
      pen.circle(v(x + (w - 10) / 2, GROUND_Y - 40 - h), (w - 10) / 2, 0x3a1d63);
      if (k % 3 === 0) pen.circle(v(x + 20, GROUND_Y - 20 - h), 4, 0xffe066);
      x += w;
      k += 1;
    }
  }

  private drawFloor(pen: Pen): void {
    pen.rect(0, GROUND_Y - 40, 1280, 120, 0x4a2a7a);
    pen.rect(0, GROUND_Y, 1280, 80, 0x2b1747);
    for (let i = 0; i < 17; i++) {
      pen.line(v(640 + (i - 8) * 60, GROUND_Y), v(640 + (i - 8) * 160, 720), 0x5b3a90, 2);
    }
    pen.line(v(0, GROUND_Y), v(1280, GROUND_Y), 0xa383ff, 3);
  }

  private drawOverlay(): void {
    const pen = this.overlay;
    const sim = this.sim;
    pen.g.clear();
    for (const p of sim.projectiles) {
      const c = v(p.x / 100, GROUND_Y - p.y / 100);
      const r = p.w / 100;
      const wob = Math.sin(sim.frame * 0.6) * 3;
      pen.circle(c, r + 8 + wob, 0x80ffff, 0.25);
      pen.circle(c, r, 0x7ff9ff);
      pen.circle(add(c, v(-r * 0.3, -r * 0.3)), r * 0.3, 0xffffff);
    }
    for (const s of this.sparks) {
      const a = 1 - s.age / 16;
      const r = (s.heavy ? 28 : 18) + s.age * 3;
      const col = s.kind === 'hit' ? 0xffe64d : 0x80ccff;
      for (let i = 0; i < 8; i++) {
        const dir = fromAngle((Math.PI * 2 * i) / 8 + s.age * 0.1);
        pen.line(add(s.pos, scale(dir, r * 0.4)), add(s.pos, scale(dir, r)), col, 4, a);
      }
    }
    if (this.showBoxes) {
      for (const me of sim.f) {
        this.box(sim.hurtbox(me), 0x3399ff, 0.35);
        const hb = sim.hitbox(me);
        if (hb) this.box(hb, 0xff3333, 0.5);
      }
    }
  }

  private box(b: Rect, col: number, alpha: number): void {
    const x = b[0] / 100;
    const y = GROUND_Y - b[3] / 100;
    const w = (b[2] - b[0]) / 100;
    const h = (b[3] - b[1]) / 100;
    this.overlay.rect(x, y, w, h, col, alpha);
    this.overlay.rectOutline(x, y, w, h, col, 2);
  }
}
