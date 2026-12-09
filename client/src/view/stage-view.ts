// Background, projectiles, hit sparks and the optional hitbox overlay (F1).
import Phaser from 'phaser';
import type { MatchSim, Rect, SimEvent } from '../sim/match-sim.ts';
import { INK, Pen, add, darken, fromAngle, lighten, scale, v, type V } from './draw.ts';
import { GROUND_Y } from './fighter-view.ts';
import { Rng } from '../sim/rng.ts';

interface Spark {
  pos: V;
  age: number;
  heavy: boolean;
  kind: string;
}

/** Sky colors for an in-game hour (schedule slot): night, dawn, day, dusk. */
function skyFor(slot: number | undefined): { top: number; low: number; night: boolean } {
  switch (slot) {
    case 2: return { top: 0x3a6fd8, low: 0xffa27a, night: false }; // 6:00 dawn
    case 3: case 4: case 5: return { top: 0x2fa6e8, low: 0x9fe8ff, night: false };
    case 6: return { top: 0x5a2a8a, low: 0xff7a4a, night: false }; // 18:00 dusk
    default: return { top: 0x120726, low: 0x3a1660, night: true };
  }
}

interface Building {
  x: number;
  w: number;
  h: number;
  kind: number;
  col: number;
  windows: { x: number; y: number; on: boolean }[];
}

export class StageView {
  showBoxes = false;
  private sparks: Spark[] = [];
  private stars: { x: number; y: number; r: number }[] = [];
  private buildings: Building[] = [];
  private readonly sky: Pen;
  private readonly lights: Pen;
  private readonly overlay: Pen;
  private readonly night: boolean;

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim, slot?: number) {
    const rng = new Rng(42);
    for (let i = 0; i < 80; i++) {
      this.stars.push({ x: rng.int(0, 1280), y: rng.int(0, 400), r: 1 + rng.int(0, 150) / 100 });
    }
    const sky = skyFor(slot);
    this.night = sky.night;
    this.buildings = this.layout(rng, sky.top);
    const bg = new Pen(scene.add.graphics().setDepth(-10));
    this.drawSky(bg, sky.top, sky.low);
    this.sky = new Pen(scene.add.graphics().setDepth(-9));
    const city = new Pen(scene.add.graphics().setDepth(-8));
    this.drawCity(city);
    this.lights = new Pen(scene.add.graphics().setDepth(-7));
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
    if (this.night) {
      for (const s of this.stars) {
        const tw = 0.5 + 0.5 * Math.sin(t * 0.05 + s.x);
        sky.circle(v(s.x, s.y), s.r, 0xffffff, 0.3 + 0.5 * tw);
      }
    } else {
      // slow cartoon clouds
      for (let k = 0; k < 4; k++) {
        const x = ((k * 360 + t * 0.15 * (1 + k * 0.3)) % 1600) - 160;
        const y = 70 + k * 45;
        for (const [dx, dy, r] of [[0, 0, 30], [34, -12, 36], [70, 0, 28], [35, 8, 30]] as const) {
          sky.oCircle(v(x + dx, y + dy), r, 0xffffff, 3);
        }
        for (const [dx, dy, r] of [[0, 0, 30], [34, -12, 36], [70, 0, 28], [35, 8, 30]] as const) {
          sky.circle(v(x + dx, y + dy), r, 0xffffff);
        }
      }
    }
    // flying saucer traffic behind the city
    for (let k = 0; k < 3; k++) {
      const dir = k % 2 ? -1 : 1;
      const span = 1500;
      const x = dir > 0 ? ((t * (1.2 + k * 0.5) + k * 500) % span) - 110 : 1390 - ((t * (1 + k * 0.4) + k * 400) % span);
      const y = 230 + k * 50 + Math.sin(t * 0.05 + k) * 6;
      sky.oEllipse(v(x, y - 7), 12, 10, 0x9ff3ff, 3);
      sky.oEllipse(v(x, y), 30, 9, 0xb8b8d8, 3);
      sky.circle(v(x + (t % 20 < 10 ? -12 : 12), y + 1), 3, 0xffe066);
    }
    // blinking tower lights and windows that switch on and off
    const L = this.lights;
    L.g.clear();
    for (const b of this.buildings) {
      if (b.kind === 2) {
        const on = (t + b.x) % 90 < 45;
        L.oCircle(v(b.x + b.w / 2, GROUND_Y - 40 - b.h - 46), 6, on ? 0xff4a6a : 0x6a1a2a, 3);
      }
      for (const w of b.windows) {
        const flick = w.on !== ((t + w.x * 7 + w.y * 3) % 900 < 6);
        L.rect(w.x, w.y, 10, 14, flick ? 0xffe066 : darken(b.col, 0.35));
      }
    }
    this.drawOverlay();
  }

  private layout(rng: Rng, haze: number): Building[] {
    const out: Building[] = [];
    const cols = [0x6a3fb0, 0x3f8fb0, 0xb04f8f, 0x4fa86a, 0x8a5ad0];
    let x = -20;
    let k = 0;
    while (x < 1300) {
      const w = 70 + rng.int(0, 70);
      const h = 110 + rng.int(0, 170);
      const kind = rng.int(0, 3);
      // haze toward the sky so the fighters stay the most saturated thing on screen
      const col = lerpColor(cols[k % cols.length], haze, 0.4);
      const windows: Building['windows'] = [];
      for (let wy = GROUND_Y - 40 - h + 26; wy < GROUND_Y - 70; wy += 34) {
        for (let wx = x + 14; wx < x + w - 34; wx += 26) windows.push({ x: wx, y: wy, on: rng.int(0, 2) > 0 });
      }
      out.push({ x, w: w - 12, h, kind, col, windows });
      x += w;
      k += 1;
    }
    return out;
  }

  private drawSky(pen: Pen, top: number, low: number): void {
    const bands = 12;
    for (let i = 0; i < bands; i++) {
      const tt = i / (bands - 1);
      const col = lerpColor(top, low, tt);
      pen.rect(0, (i * 640) / bands, 1280, 640 / bands + 1, col);
    }
    // ringed planet and a small moon, outlined like everything else
    pen.oCircle(v(1040, 150), 88, 0xff8a5c);
    pen.circle(v(1010, 120), 22, 0xffa77f);
    pen.circle(v(1070, 190), 14, 0xe0704a);
    pen.g.lineStyle(14, INK, 1).strokeEllipse(1040, 150, 300, 70);
    pen.g.lineStyle(7, 0xffd36e, 1).strokeEllipse(1040, 150, 300, 70);
    pen.oCircle(v(220, 110), 32, 0x5cd6ff);
    pen.circle(v(210, 100), 8, 0x9fe8ff);
  }

  private drawCity(pen: Pen): void {
    for (const b of this.buildings) {
      const top = GROUND_Y - 40 - b.h;
      const cx = b.x + b.w / 2;
      switch (b.kind) {
        case 0: // dome tower
          pen.oCircle(v(cx, top), b.w / 2, lighten(b.col, 0.15));
          pen.oRect(b.x, top, b.w, b.h, b.col);
          pen.circle(v(cx, top), b.w / 2 - 4, lighten(b.col, 0.15));
          break;
        case 1: // mushroom house
          pen.oRect(b.x + b.w * 0.2, top + 20, b.w * 0.6, b.h - 20, b.col);
          pen.oEllipse(v(cx, top + 16), b.w * 0.62, 30, lighten(b.col, 0.25));
          for (const dx of [-0.3, 0.1, 0.35]) pen.circle(v(cx + dx * b.w, top + 8), 6, 0xffffff, 0.8);
          break;
        case 2: // needle with a light on top
          pen.oLine(v(cx, top), v(cx, top - 40), darken(b.col, 0.2), 6, 3);
          pen.oRect(b.x, top, b.w, b.h, b.col);
          pen.oTri(v(b.x - 6, top), v(b.x + b.w + 6, top), v(cx, top - 26), lighten(b.col, 0.2));
          break;
        default: // stacked blob
          pen.oRect(b.x, top + b.h * 0.3, b.w, b.h * 0.7, b.col);
          pen.oEllipse(v(cx, top + b.h * 0.3), b.w * 0.55, b.h * 0.3, lighten(b.col, 0.1));
      }
      // tubes between some buildings
      pen.rect(b.x + b.w - 2, GROUND_Y - 90, 16, 12, darken(b.col, 0.3));
    }
  }

  private drawFloor(pen: Pen): void {
    // street + curb with an ink line
    pen.rect(0, GROUND_Y - 44, 1280, 6, INK);
    pen.rect(0, GROUND_Y - 38, 1280, 38, 0x5a3a8a);
    for (let x = 0; x < 1280; x += 80) pen.rect(x, GROUND_Y - 38, 4, 38, 0x4a2a7a);
    pen.rect(0, GROUND_Y - 4, 1280, 6, INK);
    pen.rect(0, GROUND_Y + 2, 1280, 80, 0x2b1747);
    for (let i = 0; i < 17; i++) {
      pen.line(v(640 + (i - 8) * 60, GROUND_Y + 2), v(640 + (i - 8) * 160, 720), 0x452870, 3);
    }
    // slime puddle and a little lost sock for the "ordinary day" joke
    pen.oEllipse(v(260, GROUND_Y + 40), 50, 10, 0x7ce35a, 3);
    pen.oEllipse(v(1000, GROUND_Y + 50), 18, 8, 0xff6fa8, 3);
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

function lerpColor(a: number, b: number, t: number): number {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
