// One player's chore panel: the design canvas's animated scenes (SVG layers),
// driven by the chore's state instead of a loop. View only: reads the sim.
//
// Every layer shares the design's viewBox "-190 -240 420 260" (floor at y = 0,
// fighter at x = 0, facing right). Layer order: bg, back, frame, effects, front.
import Phaser from 'phaser';
import { type Chore, type ChoreId, type ChoreTime, Dishes, Papers, Plants, Sweep } from '../sim/chores.ts';
import { FONT } from './theme.ts';
import { SVG_FIGHTERS, bakeChoreFighters, choreKey } from './chore-fighter-art.ts';

const VB = { x: -190, y: -240, w: 420, h: 260 };
/** Panel size on screen (two side by side, as in the design's split screen). */
export const PANEL_W = 636;
export const PANEL_H = 490;
/** Scene layers fit the panel's width. */
const S = PANEL_W / VB.w;
/** The tiled wall covers the whole panel (cropped at the sides). */
const C = PANEL_H / VB.h;
const BG_W = Math.round(VB.w * C);
export const CHORE_FRAMES: Record<ChoreId, number> = { dishes: 4, sweep: 4, papers: 2, plants: 2 };
export const CHORE_LAYERS: Record<ChoreId, string[]> = {
  dishes: ['back', 'front'],
  sweep: [],
  papers: ['back', 'front'],
  plants: [],
};

// The SVG sources are bundled as text (no extra files to host) and handed to Phaser as data URLs.
const sources = import.meta.glob('../assets/chores/*.svg', { query: '?raw', import: 'default', eager: true }) as
  Record<string, string>;
const url = (name: string) => {
  const raw = sources[`../assets/chores/${name}.svg`];
  const bytes = new TextEncoder().encode(raw);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
};

/** Queues every chore texture. Call from a scene's preload(). */
export function preloadChoreArt(scene: Phaser.Scene): void {
  const svg = (key: string, w: number, h: number) => {
    if (!scene.textures.exists(key)) scene.load.svg(key, url(key), { width: w, height: h });
  };
  const lw = PANEL_W;
  const lh = Math.round(VB.h * S);
  for (const f of SVG_FIGHTERS) {
    for (const id of Object.keys(CHORE_FRAMES) as ChoreId[]) {
      svg(`${id}-${f}-bg`, BG_W, PANEL_H);
      for (const l of CHORE_LAYERS[id]) svg(`${id}-${f}-${l}`, lw, lh);
      for (let k = 1; k <= CHORE_FRAMES[id]; k++) svg(`${id}-${f}-f${k}`, lw, lh);
    }
  }
  svg('plants-flower', Math.round(90 * S), Math.round(72 * S));
  svg('plants-pot', Math.round(72 * S), Math.round(58 * S));
  svg('sweep-pile', Math.round(68 * S), Math.round(38 * S));
}

/** Bakes chore frames for the picked fighters that have no SVG art. Call from create(). */
export function prepareChoreFighters(scene: Phaser.Scene, fighters: readonly string[]): void {
  bakeChoreFighters(scene, fighters, CHORE_FRAMES, PANEL_W);
}

/** Fighter colors for bars and names (from the design's palettes). */
export const FIGHTER_COLOR: Record<string, number> = { glorp: 0x7ce35a, zix: 0x9b6bff, fungo: 0xff5a3c, bzyk: 0xffc21a };
export const fighterColor = (id: string) => FIGHTER_COLOR[id] ?? 0x5cd6ff;

interface Particle { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; kind: 'bub' | 'puff' | 'drop' }

export class ChoreView {
  private readonly root: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Image;
  private readonly back: Phaser.GameObjects.Image | null;
  private readonly frames: Phaser.GameObjects.Image[] = [];
  private readonly front: Phaser.GameObjects.Image | null;
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly ui: Phaser.GameObjects.Graphics;
  private readonly pile: Phaser.GameObjects.Image | null = null;
  private readonly flower: Phaser.GameObjects.Image | null = null;
  private readonly sign: Phaser.GameObjects.Text;
  private readonly big: Phaser.GameObjects.Text;
  private readonly count: Phaser.GameObjects.Text;
  private particles: Particle[] = [];
  private lastCount = -1;
  private stampT = 0;
  private lastMistakes = 0;
  private droop = 0;
  private readonly fighter: string;

  constructor(
    scene: Phaser.Scene,
    private readonly x: number,
    private readonly y: number,
    private readonly id: ChoreId,
    fighter: string,
  ) {
    this.fighter = fighter;
    const key = (l: string) => choreKey(id, fighter, l);
    this.root = scene.add.container(x, y);
    // Layers sit so that their floor (y = 0) meets the wall's floor.
    const floorY = -VB.y * C;
    const layerY = floorY + VB.y * S;
    this.bg = scene.add.image(0, 0, key('bg')).setOrigin(0, 0)
      .setCrop((BG_W - PANEL_W) / 2, 0, PANEL_W, PANEL_H).setX(-(BG_W - PANEL_W) / 2);
    const layer = (k: string) => scene.add.image(0, layerY, k).setOrigin(0, 0);
    this.back = CHORE_LAYERS[id].includes('back') ? layer(key('back')) : null;
    if (id === 'plants') {
      // pot and flower from the design's effects layer, so the flower can grow per watering
      const pot = scene.add.image(this.ux(108), this.uy(-54), 'plants-pot').setOrigin(0, 0);
      this.flower = scene.add.image(this.ux(144), this.uy(-40), 'plants-flower').setOrigin(44 / 90, 1);
      this.root.add([this.bg, pot, this.flower]);
    } else {
      this.root.add(this.bg);
    }
    if (this.back) this.root.add(this.back);
    for (let k = 1; k <= CHORE_FRAMES[id]; k++) this.frames.push(layer(key(`f${k}`)).setVisible(k === 1));
    this.root.add(this.frames);
    if (id === 'sweep') {
      this.pile = scene.add.image(this.ux(180), this.uy(0) + 4, 'sweep-pile').setOrigin(0.5, 0.9);
      this.root.add(this.pile);
    }
    this.fx = scene.add.graphics();
    this.root.add(this.fx);
    this.front = CHORE_LAYERS[id].includes('front') ? layer(key('front')) : null;
    if (this.front) this.root.add(this.front);
    this.ui = scene.add.graphics();
    const t = (size: number, color: string) => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold', align: 'center',
    });
    this.count = t(22, '#141414').setPosition(PANEL_W / 2, 14).setOrigin(0.5, 0);
    this.big = t(64, '#ffe066').setPosition(PANEL_W / 2, PANEL_H / 2 - 40).setOrigin(0.5).setStroke('#141414', 12);
    this.sign = t(46, '#141414').setPosition(PANEL_W - 30, 70).setOrigin(1, 0).setPadding(22, 10, 22, 10)
      .setBackgroundColor('#ffe066');
    this.root.add([this.ui, this.count, this.big, this.sign]);
  }

  /** viewBox units → panel pixels */
  private ux(u: number): number {
    return (u - VB.x) * S;
  }

  private uy(u: number): number {
    return -VB.y * C + u * S;
  }

  draw(c: Chore, rushLeft: number, frame: number): void {
    let n = 0;
    let frameIdx = 0;
    if (c instanceof Dishes) {
      n = c.scrubs;
      frameIdx = n % 4;
      if (n > this.lastCount && this.lastCount >= 0) this.burst('bub');
    } else if (c instanceof Sweep) {
      n = c.sweeps;
      frameIdx = n % 4;
      if (n > this.lastCount && this.lastCount >= 0) this.burst('puff');
      this.pile?.setScale(Math.max(0.15, 1 - (0.85 * c.progress()) / 1000));
    } else if (c instanceof Papers) {
      n = c.sheets;
      if ((n > this.lastCount && this.lastCount >= 0) || c.mistakes > this.lastMistakes) this.stampT = 16;
      frameIdx = this.stampT > 0 ? 1 : 0;
    } else if (c instanceof Plants) {
      n = c.grown;
      frameIdx = c.pouring ? 1 : 0;
      if (c.pouring && frame % 6 === 0) this.burst('drop');
      this.growFlower(c.grown, c.penalty > 0);
    }
    this.lastCount = n;
    this.lastMistakes = c.mistakes;
    if (this.stampT > 0) this.stampT -= 1;
    this.showFrame(frameIdx);
    this.stepParticles();

    const ui = this.ui.clear();
    if (c instanceof Papers) this.stampGauge(c);
    if (c instanceof Plants) this.waterGauge(c);
    this.count.setText(this.counter(c));
    if (c.penalty > 0) ui.fillStyle(0xff2a2a, 0.16 + 0.08 * Math.sin(frame / 2)).fillRect(0, 0, PANEL_W, PANEL_H);
    this.sign.setText('ГОТОВО!').setVisible(c.done);
    if (c.done) this.big.setText('');
    else if (c.failed || rushLeft === 0) this.big.setText('НЕ ВСТИГ!');
    else if (c.penalty > 0) this.big.setText('ОЙ!');
    else this.big.setText('');
  }

  /** The other player's panel online: only progress is known, so the art follows it. */
  drawGhost(_id: ChoreId, prog: number, done: boolean, final: ChoreTime | undefined, iAmDone: boolean, frame = 0): void {
    const n = Math.floor(prog / 45);
    if (this.id === 'dishes' || this.id === 'sweep') {
      if (n > this.lastCount && this.lastCount >= 0) this.burst(this.id === 'dishes' ? 'bub' : 'puff');
      this.showFrame(n % 4);
      this.pile?.setScale(Math.max(0.15, 1 - (0.85 * prog) / 1000));
    } else if (this.id === 'papers') {
      if (n > this.lastCount && this.lastCount >= 0) this.stampT = 10;
      this.showFrame(this.stampT > 0 ? 1 : 0);
      if (this.stampT > 0) this.stampT -= 1;
    } else {
      const pouring = !done && frame % 90 < 50;
      this.showFrame(pouring ? 1 : 0);
      if (pouring && frame % 6 === 0) this.burst('drop');
      this.growFlower(Math.floor((prog * 3) / 1000), false);
    }
    this.lastCount = n;
    this.stepParticles();
    this.ui.clear();
    this.count.setText(`${Math.round(prog / 10)}%`);
    this.sign.setText('ГОТОВО!').setVisible(done || (final !== undefined && final !== null));
    if (final === null) this.big.setText('НЕ ВСТИГ!');
    else if (!done && iAmDone) this.big.setText('Ще робить…');
    else this.big.setText('');
  }

  destroy(): void {
    this.root.destroy();
  }

  private counter(c: Chore): string {
    if (c instanceof Dishes) return `Миска: ${Math.round(c.progress() / 10)}%`;
    if (c instanceof Sweep) return `Пилу лишилось: ${100 - Math.round(c.progress() / 10)}%`;
    if (c instanceof Papers) return `Аркуші: ${c.sheets} з ${Papers.SHEETS}`;
    if (c instanceof Plants) return `Квітка: ${c.grown} з ${Plants.COUNT}`;
    return '';
  }

  private showFrame(k: number): void {
    this.frames.forEach((f, i) => f.setVisible(i === k));
  }

  private growFlower(stage: number, hurt: boolean): void {
    if (!this.flower) return;
    this.droop = hurt ? Math.min(1, this.droop + 0.1) : Math.max(0, this.droop - 0.05);
    const s = 0.4 + (0.6 * Math.min(stage, Plants.COUNT)) / Plants.COUNT;
    this.flower.setScale(s, s * (1 - 0.25 * this.droop)).setRotation(0.5 * this.droop);
  }

  /** Bubbles over the bowl, dust from the pile, drops from the can. */
  private burst(kind: Particle['kind']): void {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    if (kind === 'bub') {
      const bx = this.fighter === 'zix' ? 70 : 92;
      for (let i = 0; i < 1; i++) {
        this.particles.push({ x: this.ux(rnd(bx - 26, bx + 22)), y: this.uy(rnd(-104, -96)), vx: rnd(-0.3, 0.3), vy: rnd(-1.6, -1),
          r: rnd(4, 9), life: 0, max: 45, kind });
      }
    } else if (kind === 'puff') {
      for (let i = 0; i < 2; i++) {
        this.particles.push({ x: this.ux(rnd(150, 200)), y: this.uy(-10), vx: rnd(0.4, 1.4), vy: rnd(-1.4, -0.6),
          r: rnd(10, 15), life: 0, max: 50, kind });
      }
    } else {
      this.particles.push({ x: this.ux(rnd(124, 138)), y: this.uy(-112), vx: 0, vy: 2.2, r: 5, life: 0, max: 26, kind });
    }
  }

  private stepParticles(): void {
    const g = this.fx.clear();
    this.particles = this.particles.filter((p) => ++p.life < p.max);
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      const k = p.life / p.max;
      if (p.kind === 'bub') {
        const r = p.r * (0.6 + 0.6 * k);
        g.fillStyle(0xffffff, 0.85 * (1 - k)).fillCircle(p.x, p.y, r);
        g.lineStyle(3, 0x141414, 1 - k).strokeCircle(p.x, p.y, r);
      } else if (p.kind === 'puff') {
        g.fillStyle(0xc0c8d6, 0.9 * (1 - k)).fillCircle(p.x, p.y, p.r * (0.5 + 1.1 * k));
      } else {
        p.vy += 0.15;
        g.fillStyle(0x7ff9ff, 1).fillEllipse(p.x, p.y, 8, 13);
        g.lineStyle(2.5, 0x141414, 1).strokeEllipse(p.x, p.y, 8, 13);
      }
    }
  }

  /** Papers: the stamp swings left and right; hit when it is over the sheet (green). */
  private stampGauge(c: Papers): void {
    const g = this.ui;
    const x0 = 60;
    const w = PANEL_W - 120;
    const y = 56;
    g.fillStyle(0xffffff, 1).fillRoundedRect(x0, y, w, 26, 13);
    g.fillStyle(0x7ce35a, 1).fillRect(x0 + (w * (Papers.TARGET - Papers.WINDOW)) / 1000, y, (w * 2 * Papers.WINDOW) / 1000, 26);
    g.lineStyle(4, 0x141414, 1).strokeRoundedRect(x0, y, w, 26, 13);
    const sx = x0 + (w * c.pos) / 1000;
    g.fillStyle(0xff4d6a, 1).fillRoundedRect(sx - 14, y - 12, 28, 50, 8);
    g.lineStyle(4, 0x141414, 1).strokeRoundedRect(sx - 14, y - 12, 28, 50, 8);
  }

  /** Plants: hold to fill the can, let go inside the green zone. */
  private waterGauge(c: Plants): void {
    const g = this.ui;
    const x = PANEL_W - 54;
    const top = 70;
    const h = 300;
    g.fillStyle(0xffffff, 1).fillRoundedRect(x, top, 30, h, 12);
    const lo = c.target - Plants.ZONE / 2;
    g.fillStyle(0x7ce35a, 1).fillRect(x, top + h - (h * (lo + Plants.ZONE)) / 1000, 30, (h * Plants.ZONE) / 1000);
    const wh = (h * Math.min(1000, c.water)) / 1000;
    g.fillStyle(0x2fb4ff, 0.85).fillRoundedRect(x + 5, top + h - wh, 20, Math.max(0, wh), 8);
    g.lineStyle(4, 0x141414, 1).strokeRoundedRect(x, top, 30, h, 12);
  }
}
