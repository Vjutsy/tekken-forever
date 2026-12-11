// Background (the arena art from the design canvas), projectiles, hit sparks and the
// optional hitbox overlay (F1).
import Phaser from 'phaser';
import type { MatchSim, Rect, SimEvent } from '../sim/match-sim.ts';
import { Pen, add, fromAngle, scale, v, type V } from './draw.ts';
import { GROUND_Y } from './fighter-view.ts';

interface Spark {
  pos: V;
  age: number;
  heavy: boolean;
  kind: string;
}

// Arena layers are bundled as SVG text and handed to Phaser as data URLs (like the chores).
const sources = import.meta.glob('../assets/arena/*.svg', { query: '?raw', import: 'default', eager: true }) as
  Record<string, string>;
const url = (name: string) => {
  const raw = sources[`../assets/arena/${name}.svg`];
  const bytes = new TextEncoder().encode(raw);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
};
const FULL = ['sky', 'far', 'mid', 'floor'];
const key = (name: string) => `arena-${name}`;

/** Queues the arena textures. Call from the match scene's preload(). */
export function preloadArenaArt(scene: Phaser.Scene): void {
  const svg = (name: string, w: number, h: number) => {
    if (!scene.textures.exists(key(name))) scene.load.svg(key(name), url(name), { width: w, height: h });
  };
  for (const n of FULL) svg(n, 1280, 720);
  svg('cloud', 148, 54);
  svg('saucer', 148, 54);
}

/** Cloud lanes: start x, y, scale, speed in px per frame. */
const CLOUDS: [number, number, number, number][] = [[160, 210, 1, 0.12], [620, 140, 0.8, 0.08], [1100, 260, 0.7, 0.1]];

export class StageView {
  showBoxes = false;
  private sparks: Spark[] = [];
  private readonly clouds: Phaser.GameObjects.Image[];
  private readonly saucer: Phaser.GameObjects.Image;
  private readonly overlay: Pen;

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim) {
    const img = (name: string, depth: number) => scene.add.image(0, 0, key(name)).setOrigin(0, 0).setDepth(depth);
    img('sky', -10);
    this.clouds = CLOUDS.map(([x, y, s]) => scene.add.image(x, y, key('cloud')).setScale(s).setDepth(-9.5));
    img('far', -9);
    this.saucer = scene.add.image(560, 250, key('saucer')).setScale(0.9).setDepth(-8.5);
    img('mid', -8);
    img('floor', -5);
    this.overlay = new Pen(scene.add.graphics().setDepth(50));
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
    // clouds drift right and wrap; the saucer hovers over the rooftops
    CLOUDS.forEach(([x, , , speed], i) => {
      this.clouds[i].x = ((x + t * speed + 160) % 1600) - 160;
    });
    this.saucer.y = 250 + Math.sin(t * 0.07) * 8;
    this.saucer.x = 560 + Math.sin(t * 0.011) * 120;
    this.drawOverlay();
  }

  private drawOverlay(): void {
    const pen = this.overlay;
    const sim = this.sim;
    pen.g.clear();
    for (const p of sim.projectiles) {
      const c = v(p.x / 100, GROUND_Y - p.y / 100);
      const r = p.w / 100;
      const wob = Math.sin(sim.frame * 0.6) * 3;
      const owner = sim.f[p.o].charId;
      if (owner === 'fungo') {
        // a puffy cloud of glowing spores (rolls along the floor when thrown low)
        for (let k = 0; k < 5; k++) {
          const a = sim.frame * 0.15 * (p.vx > 0 ? 1 : -1) + (k * Math.PI * 2) / 5;
          pen.oCircle(add(c, scale(fromAngle(a), r * 0.5)), r * 0.5, k % 2 ? 0xc8ff6a : 0x9be04a, 3);
        }
        pen.circle(c, r * 0.4, 0xeaffb0);
        pen.circle(add(c, v(-r * 0.3 + wob, -r * 0.7)), 3, 0xc8ff6a, 0.8);
      } else if (owner === 'bzyk') {
        // a spinning parcel with tape
        const g = pen.g;
        g.save();
        g.translateCanvas(c.x, c.y);
        g.rotateCanvas(sim.frame * 0.25 * (p.vx > 0 ? 1 : -1));
        pen.oRect(-r, -r * 0.8, r * 2, r * 1.6, 0xc98a44, 3);
        pen.rect(-r, -r * 0.12, r * 2, r * 0.24, 0xf2e6c8);
        pen.rect(-r * 0.12, -r * 0.8, r * 0.24, r * 1.6, 0xf2e6c8);
        g.restore();
      } else {
        pen.circle(c, r + 8 + wob, 0x80ffff, 0.25);
        pen.circle(c, r, 0x7ff9ff);
        pen.circle(add(c, v(-r * 0.3, -r * 0.3)), r * 0.3, 0xffffff);
      }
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
        const limb = sim.limbBox(me);
        if (limb) this.box(limb, 0x33ccff, 0.2);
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
