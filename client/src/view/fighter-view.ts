// Draws one fighter from its sim state. Placeholder "cutout" art: body parts are
// posed every frame by a tiny procedural rig (2-bone IK for limbs). Real skeletal
// art can replace this file later without touching the sim.
// Floats are fine here: the view never feeds back into the sim.
import Phaser from 'phaser';
import type { MatchSim } from '../sim/match-sim.ts';
import { S, type Fighter } from '../sim/fighter.ts';
import {
  INK, OUTLINE, Pen, add, angle, clampf, darken, dist, fromAngle, lerp, lerpf, lighten, mul, norm, scale, sub, v, type V,
} from './draw.ts';

export const GROUND_Y = 640;

interface Palette {
  body: number;
  dark: number;
  accent: number;
  eye: number;
}

const PALETTES: Record<string, Palette> = {
  glorp: { body: 0x7ce35a, dark: 0x3e9a2e, accent: 0xff6fa8, eye: 0xffffff },
  zix: { body: 0x9b6bff, dark: 0x5a3aae, accent: 0xffa23a, eye: 0x7ff9ff },
};

type Eyes = 'open' | 'squint' | 'x';
type Mouth = 'neutral' | 'yell' | 'ouch' | 'grin';

interface Pose {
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


/** Two-bone IK: returns the elbow/knee point. `bend` = +1 / -1 picks the side. */
export function ik(root: V, target: V, l1: number, l2: number, bend: number): V {
  const d = clampf(dist(root, target), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
  const a = Math.acos(clampf((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return add(root, scale(fromAngle(angle(sub(target, root)) + a * bend), l1));
}

export class FighterView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly shadow: Phaser.GameObjects.Graphics;
  private readonly pen: Pen;
  /** Draw somewhere else than the sim position (menu portraits): feet at (x, y), scaled. */
  at: { x: number; y: number; s: number; facing: number } | null = null;

  constructor(scene: Phaser.Scene, private sim: MatchSim, private readonly idx: number) {
    this.shadow = scene.add.graphics();
    this.g = scene.add.graphics();
    this.pen = new Pen(this.g);
  }

  update(): void {
    const me = this.sim.f[this.idx];
    const x = me.x / 100;
    const hpx = me.y / 100;
    // Shadow stays on the floor.
    const s = clampf(1 - hpx / 400, 0.4, 1);
    this.shadow.clear();
    const g = this.g;
    g.clear();
    if (this.at) {
      g.setPosition(this.at.x, this.at.y);
      g.setScale(this.at.facing * this.at.s, this.at.s);
    } else {
      this.shadow.fillStyle(0x000000, 0.35).fillEllipse(x, GROUND_Y, 92 * s, 14 * s, 16);
      g.setPosition(x, GROUND_Y - hpx);
      g.setScale(me.facing, 1);
    }
    const pal = PALETTES[me.charId];
    const pose = this.pose(me);
    const flash = me.state === S.HITSTUN && me.sf < 3 ? 1.6 : 1;
    // Zix's finisher shrinks the victim into a fishbowl.
    const op = this.sim.f[1 - this.idx];
    const shrink = me.state === S.FINISHED && op.charId === 'zix' ? 1 - 0.62 * clampf((me.sf - 20) / 60, 0, 1) : 1;
    if (shrink < 1) g.setScale(me.facing * shrink, shrink);
    g.save();
    g.translateCanvas(pose.lean, pose.drop);
    g.rotateCanvas(pose.rot);
    if (me.charId === 'glorp') this.drawGlorp(pal, pose, flash);
    else this.drawZix(pal, pose, flash);
    g.restore();
    if (me.state === S.DIZZY) this.drawDizzyStars();
    if (me.state === S.FINISHED) {
      if (op.charId === 'glorp') this.drawJelly(me.sf);
      else this.drawFishbowl(me.sf, shrink);
    }
    if (me.state === S.FINISHING && me.charId === 'zix') this.drawEyeBeam(me.sf);
  }

  // ------------------------------------------------------------ finisher effects (view only)

  private drawDizzyStars(): void {
    const t = this.sim.frame * 0.09;
    for (let k = 0; k < 3; k++) {
      const a = t + (k * Math.PI * 2) / 3;
      const c = v(Math.cos(a) * 42, -215 + Math.sin(a) * 10);
      this.pen.oCircle(c, 7, 0xffe066, 3);
    }
  }

  /** Glorp's «Желейний пудинг»: a wobbly translucent jelly block grows around the victim. */
  private drawJelly(sf: number): void {
    const k = clampf((sf - 30) / 25, 0, 1);
    if (k <= 0) return;
    const wob = Math.sin(this.sim.frame * 0.25) * 6 * k;
    const w = 150 + wob;
    const h = (230 - wob) * k;
    const g = this.g;
    g.fillStyle(0x7ce35a, 0.45).fillRoundedRect(-w / 2, -h, w, h, 26 * k);
    g.lineStyle(6, INK, 1).strokeRoundedRect(-w / 2, -h, w, h, 26 * k);
    g.fillStyle(0xffffff, 0.45).fillRoundedRect(-w / 2 + 14, -h + 16, 18, h * 0.45, 9);
    if (k >= 1) {
      // a cherry on top
      this.pen.oCircle(v(0, -h - 14), 13, 0xff3b5c, 4);
      this.pen.oLine(v(0, -h - 26), v(10, -h - 44), 0x3e9a2e, 4, 2);
    }
  }

  /** Zix's «Квиток в акваріум»: the victim floats in a little fishbowl with bubbles. */
  private drawFishbowl(sf: number, shrink: number): void {
    const k = clampf((sf - 60) / 25, 0, 1);
    if (k <= 0) return;
    const r = 150 / shrink * 0.5 + 40;
    const c = v(0, -r * 0.8);
    const g = this.g;
    g.fillStyle(0x5cd6ff, 0.35 * k).fillCircle(c.x, c.y, r);
    g.lineStyle(8, INK, k).strokeCircle(c.x, c.y, r);
    g.fillStyle(0xffffff, 0.5 * k).fillEllipse(c.x - r * 0.45, c.y - r * 0.45, r * 0.25, r * 0.45);
    for (let b = 0; b < 4; b++) {
      const ph = (this.sim.frame * 0.03 + b * 0.27) % 1;
      this.pen.ring(v(c.x + Math.sin(b * 2 + ph * 6) * r * 0.3, c.y + r * 0.6 - ph * r * 1.4), 5 + b, 0xffffff, 3, k * (1 - ph));
    }
  }

  /** Zix's third-eye shrink ray during the finisher. */
  private drawEyeBeam(sf: number): void {
    if (sf < 15 || sf > 80) return;
    const flick = 0.6 + 0.4 * Math.sin(sf * 0.8);
    const from = v(30, -165);
    const to = v(110, -100);
    this.g.lineStyle(18, 0x7ff9ff, 0.35 * flick).lineBetween(from.x, from.y, to.x, to.y);
    this.g.lineStyle(7, 0xffffff, flick).lineBetween(from.x, from.y, to.x, to.y);
  }

  /** Switch to another sim (menu: a new fighter was picked). */
  setSim(sim: MatchSim): void {
    this.sim = sim;
  }

  setDepth(d: number): void {
    this.shadow.setDepth(d - 1);
    this.g.setDepth(d);
  }

  // ------------------------------------------------------------ pose

  /** Limb targets (local px, y up is negative) and body offsets for this frame. */
  private pose(me: Fighter): Pose {
    const t = this.sim.frame;
    const crouch = me.isCrouching();
    const bodyH = crouch ? 0.62 : 1;
    const p: Pose = {
      lean: 0, rot: 0, drop: 0, squash: bodyH, bob: Math.sin(t * 0.12) * 3,
      hand_f: v(32, -105 * bodyH), hand_b: v(-22, -100 * bodyH),
      foot_f: v(18, 0), foot_b: v(-18, 0),
      eyes: 'open', mouth: 'neutral',
    };
    switch (me.state) {
      case S.WALK_F:
      case S.WALK_B: {
        const ph = t * 0.35 * (me.state === S.WALK_F ? 1 : -1);
        p.foot_f = v(18 + Math.sin(ph) * 16, -Math.max(0, Math.cos(ph)) * 10);
        p.foot_b = v(-18 - Math.sin(ph) * 16, -Math.max(0, -Math.cos(ph)) * 10);
        p.bob = Math.abs(Math.sin(ph)) * 4;
        break;
      }
      case S.PREJUMP:
      case S.LAND:
        p.squash = 0.8;
        break;
      case S.JUMP:
        p.foot_f = v(22, -30);
        p.foot_b = v(-10, -25);
        p.hand_b = v(-35, -140);
        break;
      case S.BLOCKSTUN:
        p.hand_f = v(28, -140 * bodyH);
        p.hand_b = v(18, -120 * bodyH);
        p.lean = -6;
        p.eyes = 'squint';
        break;
      case S.HITSTUN:
        p.lean = -14;
        p.rot = -0.15;
        p.hand_f = v(-10, -60);
        p.eyes = 'x';
        p.mouth = 'ouch';
        break;
      case S.AIR_HIT:
      case S.THROWN:
        p.rot = -0.9;
        p.eyes = 'x';
        p.mouth = 'ouch';
        p.hand_f = v(-30, -150);
        p.foot_f = v(40, -10);
        break;
      case S.KNOCKDOWN:
      case S.KO:
        if (me.y === 0) {
          p.rot = -Math.PI / 2;
          p.drop = -20;
        } else {
          p.rot = -1.2;
        }
        p.eyes = 'x';
        p.mouth = 'ouch';
        break;
      case S.THROWING:
        p.hand_f = v(60, -115);
        p.hand_b = v(55, -95);
        p.mouth = 'grin';
        break;
      case S.WIN:
        p.hand_f = v(20, -200);
        p.hand_b = v(-30, -195);
        p.mouth = 'grin';
        p.bob = Math.abs(Math.sin(t * 0.2)) * 10;
        break;
      case S.ATTACK:
        this.attackPose(me, p);
        break;
      case S.DIZZY:
        // woozy sway, arms dangling
        p.rot = Math.sin(t * 0.12) * 0.14;
        p.lean = Math.sin(t * 0.12) * 10;
        p.hand_f = v(24, -60);
        p.hand_b = v(-20, -58);
        p.eyes = 'squint';
        p.mouth = 'ouch';
        break;
      case S.FINISHING:
        if (me.charId === 'glorp') {
          // leap up and plop down on them
          const k = clampf(me.sf / 34, 0, 1);
          p.drop = -Math.sin(Math.PI * k) * 140;
          p.squash = me.sf > 34 && me.sf < 50 ? 0.7 : 1;
          p.hand_f = v(40, -190);
          p.hand_b = v(-20, -190);
          p.mouth = me.sf > 50 ? 'grin' : 'yell';
        } else {
          // point the third eye at them
          p.hand_f = v(70, -150);
          p.hand_b = v(-10, -170);
          p.lean = 6;
          p.mouth = me.sf > 90 ? 'grin' : 'yell';
        }
        break;
      case S.FINISHED:
        p.hand_f = v(30, -170);
        p.hand_b = v(-30, -165);
        p.eyes = 'x';
        p.mouth = 'ouch';
        p.bob = Math.sin(t * 0.3) * 2;
        break;
    }
    return p;
  }

  private attackPose(me: Fighter, p: Pose): void {
    const m = me.move();
    if (!m) return;
    const { startup, active, recovery } = m;
    const sf = me.sf;
    let ext: number; // 0 = rest, 1 = fully extended, < 0 = wind-up
    if (sf < startup) ext = -0.25 * (sf / startup);
    else if (sf < startup + active) ext = 1;
    else ext = clampf(1 - (sf - startup - active) / Math.max(1, recovery * 0.6), 0, 1);
    p.mouth = 'yell';
    const e = Math.max(ext, 0);
    if (!m.box) {
      // Projectile throw: palm forward.
      p.hand_f = v(lerpf(30, 75, e), -105);
      p.hand_b = v(lerpf(-20, 60, e), -95);
      return;
    }
    const target = v(m.box[2] - 8, -(m.box[1] + m.box[3]) / 2);
    if (m.limb === 'leg') {
      p.foot_f = add(lerp(p.foot_f, target, e), v(ext < 0 ? ext * 10 : 0, 0));
      p.lean = -8 * e;
    } else {
      p.hand_f = ext < 0 ? add(p.hand_f, v(-20 * -ext * 4, 0)) : lerp(p.hand_f, target, ext);
      p.lean = 8 * e;
    }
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
    const t = this.sim.frame;
    const sq = p.squash;
    const body = mul(pal.body, flash);
    const dark = mul(pal.dark, flash);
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
    const t = this.sim.frame;
    const sq = p.squash;
    const body = mul(pal.body, flash);
    const dark = mul(pal.dark, flash);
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
}
