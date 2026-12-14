// Draws a fighter's body from a pose: the cartoon "cutout" art of every character.
// Shared by the fight (FighterView), the menu and the chore scenes, which pose it themselves.
// Floats are fine here: the view never feeds back into the sim.
import Phaser from 'phaser';
import {
  INK, OUTLINE, Pen, add, mix, angle, clampf, darken, dist, fromAngle, lerp, lighten, mul, norm, scale, sub, v, type V,
} from './draw.ts';

export interface Palette {
  body: number;
  dark: number;
  accent: number;
  eye: number;
}

export const PALETTES: Record<string, Palette> = {
  glorp: { body: 0x7ce35a, dark: 0x3e9a2e, accent: 0xff6fa8, eye: 0xffffff },
  zix: { body: 0x9b6bff, dark: 0x5a3aae, accent: 0xffa23a, eye: 0x7ff9ff },
  fungo: { body: 0xf3e3c3, dark: 0xc9a774, accent: 0xe8412e, eye: 0xffffff },
  bzyk: { body: 0xffd23a, dark: 0x2b2540, accent: 0x2fc9b4, eye: 0xff4d6d },
};

export type Eyes = 'open' | 'squint' | 'x' | 'angry';
export type Mouth = 'neutral' | 'yell' | 'ouch' | 'grin';

export interface Pose {
  lean: number;
  rot: number;
  drop: number;
  squash: number;
  bob: number;
  hand_f: V;
  hand_b: V;
  foot_f: V;
  foot_b: V;
  eyes: Eyes;
  mouth: Mouth;
}

/** Some bodies hold their hands lower than the pose asks (Fungo's arms grow from the stem's middle). */
export const HAND_SHIFT: Record<string, V> = { fungo: v(14, 40) };

/** The standing pose (hands up, feet apart) that the fight and the chores start from. */
export function restPose(bodyH = 1): Pose {
  return {
    lean: 0, rot: 0, drop: 0, squash: bodyH, bob: 0,
    hand_f: v(32, -105 * bodyH), hand_b: v(-22, -100 * bodyH),
    foot_f: v(18, 0), foot_b: v(-18, 0),
    eyes: 'open', mouth: 'neutral',
  };
}

/** Two-bone IK: returns the elbow/knee point. `bend` = +1 / -1 picks the side. */
export function ik(root: V, target: V, l1: number, l2: number, bend: number): V {
  const d = clampf(dist(root, target), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
  const a = Math.acos(clampf((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return add(root, scale(fromAngle(angle(sub(target, root)) + a * bend), l1));
}

export class FighterPainter {
  private readonly pen: Pen;
  /** animation clock in frames (wobbles, blinks, flames) */
  private t = 0;
  /** 0..1: angry faces go red (the quarrel before the chores) */
  private anger = 0;

  constructor(private readonly g: Phaser.GameObjects.Graphics) {
    this.pen = new Pen(g);
  }

  /** Draws `charId` in `pose` at the Graphics' origin (feet at 0, facing right, y up is negative). */
  draw(charId: string, pose: Pose, flash: number, t: number, anger = 0): void {
    this.t = t;
    this.anger = anger;
    const pal = PALETTES[charId] ?? PALETTES.glorp;
    const g = this.g;
    g.save();
    g.translateCanvas(pose.lean, pose.drop);
    g.rotateCanvas(pose.rot);
    if (charId === 'zix') this.drawZix(pal, pose, flash);
    else if (charId === 'fungo') this.drawFungo(pal, pose, flash);
    else if (charId === 'bzyk') this.drawBzyk(pal, pose, flash);
    else this.drawGlorp(pal, pose, flash);
    g.restore();
  }

  /** Angry faces go red. */
  private tint(c: number): number {
    return this.anger > 0 ? mix(c, 0xff3a2a, 0.45 * this.anger) : c;
  }

  // ------------------------------------------------------------ rig helpers

  /** A two-bone limb with ink outline. Returns the end point (hand / foot). */
  private limb(root: V, target: V, l1: number, l2: number, bend: number, width: number, col: number, stretchy = false): V {
    let end = target;
    const far = dist(root, target) > l1 + l2;
    if (!stretchy && far) end = add(root, scale(norm(sub(target, root)), l1 + l2));
    let mid = ik(root, end, l1, l2, bend);
    if (stretchy && far) mid = lerp(root, end, 0.5);
    const pen = this.pen;
    // ink pass for both bones first, then the fill, so the elbow has no seam
    for (const [a, b] of [[root, mid], [mid, end]] as const) {
      pen.line(a, b, INK, width + OUTLINE * 2);
      pen.circle(a, width / 2 + OUTLINE, INK);
      pen.circle(b, width / 2 + OUTLINE, INK);
    }
    for (const [a, b] of [[root, mid], [mid, end]] as const) {
      pen.line(a, b, col, width);
      pen.circle(a, width / 2, col);
      pen.circle(b, width / 2, col);
    }
    return end;
  }

  /** A cartoon foot: an outlined oval pointing forward. */
  private foot(at: V, col: number, size: number): void {
    this.pen.oEllipse(add(at, v(size * 0.35, -size * 0.15)), size * 0.75, size * 0.42, col);
  }

  /** A three-finger mitten. */
  private mitten(at: V, col: number, r: number, open: boolean): void {
    const pen = this.pen;
    pen.oCircle(at, r, col);
    if (open) {
      for (const a of [-0.7, 0, 0.7]) pen.oCircle(add(at, scale(fromAngle(a), r * 0.95)), r * 0.38, col, 3);
      pen.circle(at, r * 0.8, col);
    } else {
      pen.oCircle(add(at, v(-r * 0.2, -r * 0.85)), r * 0.42, col, 3); // thumb
      pen.circle(at, r * 0.8, col);
    }
  }

  private eye(c: V, r: number, kind: Eyes, eyeCol: number, lid: number | null = null): void {
    const pen = this.pen;
    if (kind === 'x') {
      pen.oCircle(c, r, eyeCol, 3);
      pen.line(add(c, v(-r * 0.5, -r * 0.5)), add(c, v(r * 0.5, r * 0.5)), INK, 3);
      pen.line(add(c, v(-r * 0.5, r * 0.5)), add(c, v(r * 0.5, -r * 0.5)), INK, 3);
      return;
    }
    if (kind === 'angry') {
      pen.oCircle(c, r, eyeCol, 3);
      pen.circle(add(c, v(r * 0.38, r * 0.12)), r * 0.42, INK);
      // a heavy brow that slopes down toward the opponent (characters face +x)
      this.g.fillStyle(INK, 1).beginPath();
      this.g.moveTo(c.x - r * 1.05, c.y - r * 1.05).lineTo(c.x + r * 1.05, c.y - r * 0.2)
        .lineTo(c.x + r * 1.05, c.y - r * 1.2).lineTo(c.x - r * 1.05, c.y - r * 1.2).closePath().fillPath();
      return;
    }
    if (kind === 'squint') {
      pen.oCircle(c, r, lid ?? eyeCol, 3);
      pen.line(add(c, v(-r * 0.8, 0)), add(c, v(r * 0.8, 0)), INK, 4);
      return;
    }
    pen.oCircle(c, r, eyeCol, 3);
    pen.circle(add(c, v(r * 0.32, r * 0.05)), r * 0.5, INK);
    pen.circle(add(c, v(r * 0.15, -r * 0.18)), r * 0.17, 0xffffff);
    // heavy upper lid gives the bored, unimpressed cartoon look
    if (lid !== null) {
      this.g.fillStyle(lid, 1).slice(c.x, c.y, r, Math.PI * 1.08, Math.PI * 1.92, false).fillPath();
      pen.line(add(c, v(-r * 0.95, -r * 0.28)), add(c, v(r * 0.95, -r * 0.28)), INK, 3);
    }
  }

  private mouth(c: V, kind: Mouth, w: number): void {
    const pen = this.pen;
    switch (kind) {
      case 'yell':
        pen.oEllipse(c, w * 0.5, w * 0.42, 0x5a0a22, 3);
        pen.rect(c.x - w * 0.35, c.y - w * 0.42, w * 0.7, w * 0.18, 0xffffff); // teeth
        pen.ellipse(add(c, v(0, w * 0.2)), w * 0.28, w * 0.14, 0xff6f8a); // tongue
        break;
      case 'ouch':
        pen.oEllipse(add(c, v(0, 4)), w * 0.3, w * 0.2, 0x5a0a22, 3);
        break;
      case 'grin':
        this.g.fillStyle(0x5a0a22, 1).slice(c.x, c.y, w * 0.5, 0.15, Math.PI - 0.15, false).fillPath();
        pen.arc(c, w * 0.5, 0.15, Math.PI - 0.15, INK, 3);
        pen.line(add(c, v(-w * 0.48, 1)), add(c, v(w * 0.48, 1)), INK, 3);
        pen.rect(c.x - w * 0.38, c.y + 1, w * 0.76, w * 0.14, 0xffffff);
        break;
      default:
        pen.line(add(c, v(-w * 0.32, 0)), add(c, v(w * 0.3, 3)), INK, 4);
    }
  }

  // ------------------------------------------------------------ characters

  /** Glorp (design variant C, "Здоровань"): a wide, squat green jelly with thick rubber arms,
   *  big fists, one eye on a stalk, a single tooth, and a swallowed bolt in the belly. */
  private drawGlorp(pal: Palette, p: Pose, flash: number): void {
    const pen = this.pen;
    const t = this.t;
    const sq = p.squash;
    const body = this.tint(mul(pal.body, flash));
    const dark = this.tint(mul(pal.dark, flash));
    const hipY = -40 * sq;
    // back limbs
    const fb = this.limb(v(-12, hipY), p.foot_b, 26, 24, 1, 16, dark);
    this.foot(fb, dark, 20);
    const hb = this.limb(v(16, -92 * sq), p.hand_b, 34, 34, 1, 18, dark, true);
    this.mitten(hb, dark, 16, false);
    // body: wobble on the outline
    const wob = Math.sin(t * 0.18) * 2;
    const c = v(0, -84 * sq + p.bob);
    const rx = 58 + (1 - sq) * 14 + wob;
    const ry = 56 * sq - wob;
    pen.oEllipse(c, rx, ry, body);
    // jelly shine + belly with a swallowed bolt inside
    pen.ellipse(add(c, v(-18, -26 * sq)), 10, 16 * sq, lighten(body, 0.55));
    pen.ellipse(add(c, v(8, 20 * sq)), 26, 28 * sq, lighten(body, 0.22));
    pen.rect(c.x + 2, c.y + 14 * sq, 14, 6, 0x9aa4b0);
    pen.circle(add(c, v(2, 17 * sq)), 5, 0x9aa4b0);
    // bubbles drift up inside the jelly
    for (let k = 0; k < 3; k++) {
      const by = ((t * 0.6 + k * 30) % 70) - 35;
      pen.circle(add(c, v(-10 + k * 12, by * sq)), 3, lighten(body, 0.4));
    }
    // front leg
    const ff = this.limb(v(12, hipY), p.foot_f, 26, 24, 1, 17, darken(body, 0.08));
    this.foot(ff, darken(body, 0.08), 22);
    // eye stalk
    const stalkTop = add(c, v(8 + Math.sin(t * 0.1) * 3, -ry - 30));
    pen.oLine(add(c, v(4, -ry + 12)), stalkTop, body, 10);
    this.eye(stalkTop, 19, p.eyes, pal.eye, p.eyes === 'open' ? body : null);
    this.mouth(add(c, v(28, -6 * sq)), p.mouth, 24);
    if (p.mouth === 'neutral') {
      // the one tooth that sticks out
      pen.oTri(add(c, v(30, -4 * sq)), add(c, v(38, -4 * sq)), add(c, v(34, 5 * sq)), 0xffffff);
    }
    // cheek spot
    pen.circle(add(c, v(42, 6 * sq)), 6, pal.accent);
    // front arm last: rubber, stretches for the long punch
    const hand = this.limb(v(22, -92 * sq + p.bob), p.hand_f, 34, 34, 1, 20, body, true);
    this.mitten(hand, lighten(body, 0.08), 19, p.mouth === 'grin');
  }

  /** Zix (design variant B, "Шолом-акваріум"): small and twitchy, three eyes under a glass
   *  dome helmet with a grey rim, antenna, spindly limbs, boots and a jet backpack. */
  private drawZix(pal: Palette, p: Pose, flash: number): void {
    const pen = this.pen;
    const t = this.t;
    const sq = p.squash;
    const body = this.tint(mul(pal.body, flash));
    const dark = this.tint(mul(pal.dark, flash));
    const accent = mul(pal.accent, flash);
    const hipY = -55 * sq;
    const fb = this.limb(v(-8, hipY), p.foot_b, 32, 30, 1, 9, dark);
    this.boot(fb, darken(accent, 0.3));
    const hb = this.limb(v(10, -110 * sq), p.hand_b, 30, 30, -1, 8, dark);
    pen.oCircle(hb, 7, dark, 3);
    const c = v(0, -105 * sq + p.bob);
    // jet pack with flame
    pen.oRect(c.x - 46, c.y - 24, 20, 48, accent);
    pen.rect(c.x - 42, c.y - 18, 12, 6, lighten(accent, 0.4));
    if (t % 6 < 4) {
      const fl = 14 + (t % 3) * 6;
      pen.oTri(add(c, v(-44, 26)), add(c, v(-28, 26)), add(c, v(-36, 26 + fl)), 0xffe066);
    }
    pen.oEllipse(c, 33, 53 * sq, body);
    pen.ellipse(add(c, v(-12, -22 * sq)), 7, 14 * sq, lighten(body, 0.45));
    pen.ellipse(add(c, v(5, 18 * sq)), 18, 22 * sq, lighten(body, 0.22));
    // belt
    pen.rect(c.x - 31, c.y + 30 * sq, 62, 7, darken(accent, 0.25));
    pen.rect(c.x - 5, c.y + 29 * sq, 10, 9, 0xffe066);
    const ff = this.limb(v(8, hipY), p.foot_f, 32, 30, 1, 10, darken(body, 0.08));
    this.boot(ff, darken(accent, 0.2));
    // antenna on top of the dome
    const domeC = add(c, v(0, -20 * sq));
    const domeR = 38;
    const ant = add(domeC, v(-2 + Math.sin(t * 0.25) * 4, -domeR * sq - 30));
    pen.oLine(add(domeC, v(0, -domeR * sq)), ant, dark, 4, 3);
    pen.oCircle(ant, 7, t % 40 < 20 ? accent : lighten(accent, 0.5), 3);
    // three eyes, slightly out of sync (blink), seen through the glass
    for (let k = 0; k < 3; k++) {
      const blink = (t + k * 17) % 150 < 6;
      this.eye(add(c, v(-8 + k * 13, -24 * sq + (k % 2) * -9)), 8, blink ? 'squint' : p.eyes, pal.eye);
    }
    this.mouth(add(c, v(15, 8 * sq)), p.mouth, 18);
    // glass dome: a pale tint, an ink edge and two shine marks, then the grey rim
    const g = this.g;
    g.fillStyle(0xc7aeff, 0.28).slice(domeC.x, domeC.y, domeR, Math.PI, 0, false).fillPath();
    g.lineStyle(OUTLINE, INK, 1).beginPath();
    g.arc(domeC.x, domeC.y, domeR, Math.PI, 0, false);
    g.strokePath();
    pen.arc(domeC, domeR - 8, Math.PI * 1.12, Math.PI * 1.38, 0xffffff, 4, 0.9);
    pen.circle(add(domeC, v(-domeR * 0.72, -domeR * 0.15)), 3, 0xffffff, 0.9);
    pen.oRect(domeC.x - domeR - 6, domeC.y - 3, (domeR + 6) * 2, 8, 0xb8c0cc, 3);
    pen.rect(domeC.x - domeR - 2, domeC.y - 2, (domeR + 2) * 2, 2, 0xffffff, 0.8);
    const hand = this.limb(v(14, -110 * sq + p.bob), p.hand_f, 30, 30, -1, 9, body);
    pen.oCircle(hand, 9, accent, 3);
  }

  private boot(at: V, col: number): void {
    const pen = this.pen;
    pen.oEllipse(add(at, v(8, -6)), 15, 9, col);
    pen.rect(at.x - 4, at.y - 14, 16, 4, lighten(col, 0.4));
  }

  /** Fungo: a pale mushroom stem with a huge red spotted cap, sleepy eyes behind round glasses,
   *  a moss beard, root-tendril arms (they stretch for the long pokes) and stubby root feet. */
  private drawFungo(pal: Palette, p: Pose, flash: number): void {
    const pen = this.pen;
    const t = this.t;
    const sq = p.squash;
    const body = this.tint(mul(pal.body, flash));
    const dark = this.tint(mul(pal.dark, flash));
    const cap = mul(pal.accent, flash);
    const root = mul(0xa8794a, flash);
    const hipY = -22 * sq;
    // back limbs
    const fb = this.limb(v(-12, hipY), p.foot_b, 14, 13, 1, 16, dark);
    this.rootFoot(fb, darken(root, 0.15));
    const low = HAND_SHIFT.fungo;
    const hb = this.limb(v(0, -66 * sq), add(p.hand_b, low), 36, 36, 1, 9, darken(dark, 0.1), true);
    this.rootClaw(hb, darken(dark, 0.1));
    // stem body, a little wider at the bottom
    const c = v(0, -70 * sq + p.bob);
    pen.oEllipse(add(c, v(0, 16 * sq)), 40, 38 * sq, body);
    pen.oEllipse(c, 34, 54 * sq, body);
    pen.ellipse(add(c, v(0, 16 * sq)), 40, 38 * sq, body);
    pen.ellipse(add(c, v(-15, 4 * sq)), 7, 24 * sq, lighten(body, 0.5));
    // front leg
    const ff = this.limb(v(12, hipY), p.foot_f, 14, 13, 1, 17, darken(body, 0.06));
    this.rootFoot(ff, root);
    // face on the stem: round glasses, sleepy lids, moss beard
    const faceY = c.y - 28 * sq;
    for (const ex of [8, 30]) {
      this.eye(v(ex, faceY), 9, p.eyes, pal.eye, p.eyes === 'open' ? body : null);
      pen.ring(v(ex, faceY), 13, INK, 3);
    }
    pen.line(v(17, faceY - 2), v(21, faceY - 2), INK, 3);
    for (const [bx, by, r] of [[14, 22, 8], [25, 25, 9], [35, 20, 7], [5, 17, 6]]) {
      pen.oCircle(v(bx, faceY + by * sq), r, mul(0x6fbf4a, flash), 3);
    }
    this.mouth(v(24, faceY + 16 * sq), p.mouth, 15);
    // the cap: a wide dome with white spots and gills underneath
    const capC = v(4, c.y - 62 * sq);
    const rx = 72;
    const ry = 50 * Math.max(0.75, sq);
    const gill = lighten(cap, 0.75);
    pen.oEllipse(add(capC, v(0, 3)), rx - 8, 11, gill, 3);
    for (let k = -4; k <= 4; k++) pen.line(add(capC, v(k * 13, 0)), add(capC, v(k * 14, 11)), darken(gill, 0.25), 2);
    const g = this.g;
    g.save();
    g.translateCanvas(capC.x, capC.y);
    g.scaleCanvas(1, ry / rx);
    g.fillStyle(INK, 1).slice(0, 0, rx + OUTLINE, Math.PI, 0, false).fillPath();
    g.fillStyle(cap, 1).slice(0, 0, rx, Math.PI, 0, false).fillPath();
    g.restore();
    g.fillStyle(INK, 1).fillEllipse(capC.x, capC.y, (rx + OUTLINE) * 2, 18, 28);
    g.fillStyle(cap, 1).fillEllipse(capC.x, capC.y - 1, rx * 2, 12, 28);
    for (const [sx, sy, r] of [[-40, -20, 11], [-4, -38, 13], [32, -24, 10], [54, -8, 6], [-60, -6, 6], [10, -14, 7]]) {
      pen.circle(add(capC, v(sx, sy * (ry / 50))), r, 0xfff6e6);
    }
    pen.arc(add(capC, v(-6, 6)), rx - 14, Math.PI * 1.15, Math.PI * 1.38, 0xffffff, 4, 0.55);
    // a few spores drift up from the cap
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.7 + k * 40) % 120;
      pen.circle(add(capC, v(-30 + k * 30 + Math.sin((t + k * 20) * 0.08) * 8, -ry - ph * 0.6)), 3, 0xc8ff6a, 1 - ph / 120);
    }
    // front arm last: a long root tendril
    const hand = this.limb(v(8, -66 * sq + p.bob), add(p.hand_f, low), 36, 36, 1, 10, dark, true);
    this.rootClaw(hand, dark);
  }

  private rootFoot(at: V, col: number): void {
    const pen = this.pen;
    pen.oEllipse(add(at, v(6, -5)), 17, 9, col);
    pen.line(add(at, v(18, -2)), add(at, v(28, 2)), INK, 7);
    pen.line(add(at, v(18, -2)), add(at, v(28, 2)), col, 3);
  }

  /** The end of a root arm: a knot with three little rootlets. */
  private rootClaw(at: V, col: number): void {
    const pen = this.pen;
    for (const a of [-0.6, 0, 0.6]) {
      const tip = add(at, scale(fromAngle(a), 15));
      pen.line(at, tip, INK, 9);
      pen.line(at, tip, col, 4);
    }
    pen.oCircle(at, 9, col, 3);
  }

  /** Bzyk: a striped yellow fly courier with four arms, huge red compound eyes, a teal cap,
   *  buzzing see-through wings, sneakers and a parcel bag on a strap. */
  private drawBzyk(pal: Palette, p: Pose, flash: number): void {
    const pen = this.pen;
    const t = this.t;
    const sq = p.squash;
    const body = this.tint(mul(pal.body, flash));
    const dark = this.tint(mul(pal.dark, flash));
    const accent = mul(pal.accent, flash);
    const hipY = -52 * sq;
    // wings behind everything: a fast flutter
    const flap = Math.abs(Math.sin(t * 1.3));
    const wingRoot = v(-14, -112 * sq + p.bob);
    for (const [dx, a] of [[-6, -0.5], [4, -0.2]]) {
      const g = this.g;
      g.save();
      g.translateCanvas(wingRoot.x + dx, wingRoot.y);
      g.rotateCanvas(a - flap * 0.35);
      g.fillStyle(0xdff8ff, 0.55).fillEllipse(-24, -16, 56, 26 + flap * 8, 24);
      g.lineStyle(3, INK, 0.9).strokeEllipse(-24, -16, 56, 26 + flap * 8, 24);
      g.lineStyle(2, 0x9fd8ec, 0.9).lineBetween(-4, -6, -44, -20);
      g.restore();
    }
    // back legs and the two back arms
    const fb = this.limb(v(-8, hipY), p.foot_b, 28, 28, 1, 8, dark);
    this.sneaker(fb, darken(accent, 0.25));
    const glove = mul(0xffffff, flash);
    const hb = this.limb(v(8, -104 * sq + p.bob), p.hand_b, 24, 24, 1, 7, dark);
    pen.oCircle(hb, 7, darken(glove, 0.15), 3);
    const hb2 = this.limb(v(4, -84 * sq + p.bob), add(p.hand_b, v(-4, 26)), 22, 22, 1, 6, dark);
    pen.oCircle(hb2, 6, darken(glove, 0.15), 3);
    // abdomen (behind) with stripes, then the thorax
    const ab = v(-24, -72 * sq + p.bob);
    const arx = 26;
    const ary = 30 * sq;
    pen.oEllipse(ab, arx, ary, body);
    for (const dx of [-12, 0, 12]) {
      const hh = ary * Math.sqrt(Math.max(0, 1 - (dx / arx) ** 2)) - 3;
      pen.line(add(ab, v(dx, -hh)), add(ab, v(dx, hh)), dark, 6);
    }
    pen.oTri(add(ab, v(-arx + 2, -4)), add(ab, v(-arx + 2, 6)), add(ab, v(-arx - 12, 2)), dark);
    const c = v(2, -92 * sq + p.bob);
    pen.oEllipse(c, 26, 32 * sq, body);
    pen.ellipse(add(c, v(-8, -12 * sq)), 6, 11 * sq, lighten(body, 0.5));
    // parcel bag on a strap across the chest
    pen.line(add(c, v(16, -28 * sq)), add(c, v(-16, 22 * sq)), INK, 9);
    pen.line(add(c, v(16, -28 * sq)), add(c, v(-16, 22 * sq)), mul(0x8a5a2b, flash), 5);
    pen.oRect(c.x - 34, c.y + 14 * sq, 28, 22, mul(0xc98a44, flash), 3);
    pen.rect(c.x - 34, c.y + 22 * sq, 28, 5, mul(0xf2e6c8, flash));
    // front leg
    const ff = this.limb(v(8, hipY), p.foot_f, 28, 28, 1, 9, lighten(dark, 0.12));
    this.sneaker(ff, accent);
    // head: big compound eyes, small mouth, courier cap with antennae
    const hc = v(12, c.y - 46 * sq);
    pen.oCircle(hc, 24, body);
    for (const [ex, ey] of [[2, -4], [24, -2]]) {
      const ec = add(hc, v(ex, ey));
      if (p.eyes === 'x') {
        this.eye(ec, 12, 'x', pal.eye);
        continue;
      }
      pen.oCircle(ec, 13, p.eyes === 'squint' ? darken(pal.eye, 0.3) : pal.eye, 3);
      for (const [dx, dy] of [[-4, -4], [3, -5], [-5, 3], [3, 3], [8, -1]]) pen.circle(add(ec, v(dx, dy)), 2, lighten(pal.eye, 0.35));
      pen.circle(add(ec, v(-4, -6)), 3.5, 0xffffff);
      if (p.eyes === 'squint') pen.line(add(ec, v(-12, -2)), add(ec, v(12, -2)), INK, 4);
    }
    this.mouth(add(hc, v(16, 15)), p.mouth, 12);
    const capTop = add(hc, v(0, -16));
    const g = this.g;
    g.fillStyle(INK, 1).slice(capTop.x, capTop.y + 2, 26, Math.PI, 0, false).fillPath();
    g.fillStyle(accent, 1).slice(capTop.x, capTop.y, 22, Math.PI, 0, false).fillPath();
    pen.oRect(capTop.x + 6, capTop.y - 3, 30, 7, darken(accent, 0.2), 3); // visor
    pen.circle(add(capTop, v(0, -12)), 5, 0xffe066);
    for (const [ax, sway] of [[-8, 0], [8, 9]]) {
      const base = add(capTop, v(ax, -18));
      const tip = add(base, v(-10 + Math.sin((t + sway) * 0.3) * 4, -22));
      pen.line(base, tip, INK, 3);
      pen.circle(tip, 4, INK);
    }
    // front arms: the lower one first, then the main one
    const hf2 = this.limb(v(14, -82 * sq + p.bob), add(p.hand_f, v(-6, 24)), 24, 24, 1, 7, lighten(dark, 0.12));
    pen.oCircle(hf2, 7, glove, 3);
    const hand = this.limb(v(16, -104 * sq + p.bob), p.hand_f, 26, 26, 1, 8, lighten(dark, 0.18));
    pen.oCircle(hand, 8, glove, 3);
  }

  private sneaker(at: V, col: number): void {
    const pen = this.pen;
    pen.oEllipse(add(at, v(7, -5)), 14, 8, 0xffffff);
    pen.rect(at.x - 6, at.y - 12, 20, 5, col);
  }
}
