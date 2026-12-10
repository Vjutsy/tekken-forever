// Small drawing helpers over Phaser.Graphics, shaped like Godot's CanvasItem
// draw_* calls so the placeholder art reads the same. Colors are 0xRRGGBB.
import Phaser from 'phaser';

export interface V {
  x: number;
  y: number;
}

export const v = (x: number, y: number): V => ({ x, y });
export const add = (a: V, b: V): V => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k });
export const len = (a: V): number => Math.hypot(a.x, a.y);
export const dist = (a: V, b: V): number => len(sub(a, b));
export const lerp = (a: V, b: V, t: number): V => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const fromAngle = (a: number): V => ({ x: Math.cos(a), y: Math.sin(a) });
export const angle = (a: V): number => Math.atan2(a.y, a.x);
export const norm = (a: V): V => {
  const l = len(a);
  return l > 0 ? scale(a, 1 / l) : v(0, 0);
};
export const limit = (a: V, max: number): V => (len(a) > max ? scale(norm(a), max) : a);
export const clampf = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const lerpf = (a: number, b: number, t: number): number => a + (b - a) * t;

const ch = (c: number, s: number) => (c >> s) & 255;
const rgb = (r: number, g: number, b: number) =>
  (clampf(Math.round(r), 0, 255) << 16) | (clampf(Math.round(g), 0, 255) << 8) | clampf(Math.round(b), 0, 255);

export function lighten(c: number, t: number): number {
  return rgb(...([16, 8, 0].map((s) => lerpf(ch(c, s), 255, t)) as [number, number, number]));
}
export function darken(c: number, t: number): number {
  return rgb(...([16, 8, 0].map((s) => ch(c, s) * (1 - t)) as [number, number, number]));
}
/** Multiplies channels by `k` (k > 1 brightens, like a hit flash). */
export function mul(c: number, k: number): number {
  return k === 1 ? c : rgb(ch(c, 16) * k, ch(c, 8) * k, ch(c, 0) * k);
}

/** Blends color a toward b by t (0..1). */
export function mix(a: number, b: number, t: number): number {
  return rgb(...([16, 8, 0].map((s) => lerpf(ch(a, s), ch(b, s), t)) as [number, number, number]));
}

/** Cartoon ink: the outline color and width of every outlined shape. */
export const INK = 0x16081a;
export const OUTLINE = 4;

export class Pen {
  constructor(public g: Phaser.GameObjects.Graphics) {}

  // Outlined shapes: ink underneath, a little bigger, then the fill on top.
  oCircle(c: V, r: number, col: number, w = OUTLINE): void {
    this.circle(c, r + w, INK);
    this.circle(c, r, col);
  }

  oEllipse(c: V, rx: number, ry: number, col: number, w = OUTLINE): void {
    this.ellipse(c, rx + w, ry + w, INK);
    this.ellipse(c, rx, ry, col);
  }

  /** A thick rounded stroke with an ink edge (limbs, stalks). */
  oLine(a: V, b: V, col: number, width: number, w = OUTLINE): void {
    this.line(a, b, INK, width + w * 2);
    this.circle(a, width / 2 + w, INK);
    this.circle(b, width / 2 + w, INK);
    this.line(a, b, col, width);
    this.circle(a, width / 2, col);
    this.circle(b, width / 2, col);
  }

  oRect(x: number, y: number, w: number, h: number, col: number, ow = OUTLINE): void {
    this.rect(x - ow, y - ow, w + ow * 2, h + ow * 2, INK);
    this.rect(x, y, w, h, col);
  }

  oTri(a: V, b: V, c: V, col: number): void {
    this.tri(a, b, c, col);
    this.g.lineStyle(OUTLINE, INK, 1).strokeTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }

  circle(c: V, r: number, col: number, alpha = 1): void {
    this.g.fillStyle(col, alpha).fillCircle(c.x, c.y, r);
  }

  ring(c: V, r: number, col: number, width: number, alpha = 1): void {
    this.g.lineStyle(width, col, alpha).strokeCircle(c.x, c.y, r);
  }

  line(a: V, b: V, col: number, width: number, alpha = 1): void {
    this.g.lineStyle(width, col, alpha).lineBetween(a.x, a.y, b.x, b.y);
  }

  ellipse(c: V, rx: number, ry: number, col: number, alpha = 1): void {
    this.g.fillStyle(col, alpha).fillEllipse(c.x, c.y, rx * 2, ry * 2, 28);
  }

  arc(c: V, r: number, from: number, to: number, col: number, width: number, alpha = 1): void {
    this.g.lineStyle(width, col, alpha).beginPath();
    this.g.arc(c.x, c.y, r, from, to, false);
    this.g.strokePath();
  }

  rect(x: number, y: number, w: number, h: number, col: number, alpha = 1): void {
    this.g.fillStyle(col, alpha).fillRect(x, y, w, h);
  }

  rectOutline(x: number, y: number, w: number, h: number, col: number, width: number, alpha = 1): void {
    this.g.lineStyle(width, col, alpha).strokeRect(x, y, w, h);
  }

  tri(a: V, b: V, c: V, col: number, alpha = 1): void {
    this.g.fillStyle(col, alpha).fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }
}
