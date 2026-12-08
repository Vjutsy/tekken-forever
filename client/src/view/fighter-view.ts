// Draws one fighter from its sim state. Placeholder "cutout" art: body parts are
// posed every frame by a tiny procedural rig (2-bone IK for limbs). Real skeletal
// art can replace this file later without touching the sim.
// Floats are fine here: the view never feeds back into the sim.
import Phaser from 'phaser';
import type { MatchSim } from '../sim/match-sim.ts';
import { S, type Fighter } from '../sim/fighter.ts';
import {
  Pen, add, angle, clampf, darken, dist, fromAngle, lerp, lerpf, lighten, mul, norm, scale, sub, v, type V,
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

const INK = 0x2a0b1e;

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

  constructor(scene: Phaser.Scene, private readonly sim: MatchSim, private readonly idx: number) {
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
    this.shadow.clear().fillStyle(0x000000, 0.35).fillEllipse(x, GROUND_Y, 92 * s, 14 * s, 16);

    const g = this.g;
    g.clear();
    g.setPosition(x, GROUND_Y - hpx);
    g.setScale(me.facing, 1);
    const pal = PALETTES[me.charId];
    const pose = this.pose(me);
    const flash = me.state === S.HITSTUN && me.sf < 3 ? 1.6 : 1;
    g.save();
    g.translateCanvas(pose.lean, pose.drop);
    g.rotateCanvas(pose.rot);
    if (me.charId === 'glorp') this.drawGlorp(pal, pose, flash);
    else this.drawZix(pal, pose, flash);
    g.restore();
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

  private limb(root: V, target: V, l1: number, l2: number, bend: number, width: number, col: number, stretchy = false): V {
    let end = target;
    const far = dist(root, target) > l1 + l2;
    if (!stretchy && far) end = add(root, scale(norm(sub(target, root)), l1 + l2));
    let mid = ik(root, end, l1, l2, bend);
    if (stretchy && far) mid = lerp(root, end, 0.5);
    const pen = this.pen;
    pen.line(root, mid, col, width);
    pen.line(mid, end, col, width);
    pen.circle(mid, width * 0.5, col);
    pen.circle(root, width * 0.5, col);
    pen.circle(end, width * 0.5, col);
    return end;
  }

  private eye(c: V, r: number, kind: Eyes, eyeCol: number): void {
    const pen = this.pen;
    if (kind === 'x') {
      pen.circle(c, r, eyeCol);
      pen.line(add(c, v(-r * 0.5, -r * 0.5)), add(c, v(r * 0.5, r * 0.5)), 0x000000, 3);
      pen.line(add(c, v(-r * 0.5, r * 0.5)), add(c, v(r * 0.5, -r * 0.5)), 0x000000, 3);
    } else if (kind === 'squint') {
      pen.line(add(c, v(-r, 0)), add(c, v(r, 0)), 0x000000, 4);
    } else {
      pen.circle(c, r, eyeCol);
      pen.circle(add(c, v(r * 0.35, 0)), r * 0.45, 0x000000);
      pen.circle(add(c, v(r * 0.15, -r * 0.3)), r * 0.15, 0xffffff);
    }
  }

  private mouth(c: V, kind: Mouth, w: number): void {
    const pen = this.pen;
    switch (kind) {
      case 'yell':
        pen.ellipse(c, w * 0.5, w * 0.4, INK);
        break;
      case 'ouch':
        pen.arc(add(c, v(0, 6)), w * 0.4, Math.PI + 0.4, Math.PI * 2 - 0.4, INK, 3);
        break;
      case 'grin':
        pen.arc(c, w * 0.5, 0.2, Math.PI - 0.2, INK, 4);
        break;
      default:
        pen.line(add(c, v(-w * 0.3, 0)), add(c, v(w * 0.3, 2)), INK, 3);
    }
  }

  // ------------------------------------------------------------ characters

  /** Glorp: a wobbly jelly blob with rubber arms and one big eye on a stalk. */
  private drawGlorp(pal: Palette, p: Pose, flash: number): void {
    const pen = this.pen;
    const sq = p.squash;
    const body = mul(pal.body, flash);
    const dark = mul(pal.dark, flash);
    const hipY = -40 * sq;
    this.limb(v(-12, hipY), p.foot_b, 26, 24, 1, 15, dark);
    this.limb(v(16, -100 * sq), p.hand_b, 34, 34, 1, 14, dark, true);
    const c = v(0, -92 * sq + p.bob);
    pen.ellipse(c, 46 + (1 - sq) * 14, 62 * sq, body);
    pen.ellipse(add(c, v(10, 18 * sq)), 26, 30 * sq, lighten(body, 0.15));
    this.limb(v(12, hipY), p.foot_f, 26, 24, 1, 16, darken(body, 0.1));
    const stalkTop = add(c, v(6, -62 * sq - 34));
    pen.line(add(c, v(4, -50 * sq)), stalkTop, body, 9);
    this.eye(stalkTop, 17, p.eyes, pal.eye);
    this.mouth(add(c, v(22, -8 * sq)), p.mouth, 22);
    const hand = this.limb(v(18, -100 * sq + p.bob), p.hand_f, 34, 34, 1, 15, body, true);
    pen.circle(hand, 13, lighten(body, 0.1));
    pen.circle(add(hand, v(6, -4)), 4, pal.accent);
  }

  /** Zix: small, three eyes, antenna, spindly two-bone limbs and a jet backpack. */
  private drawZix(pal: Palette, p: Pose, flash: number): void {
    const pen = this.pen;
    const t = this.sim.frame;
    const sq = p.squash;
    const body = mul(pal.body, flash);
    const dark = mul(pal.dark, flash);
    const accent = mul(pal.accent, flash);
    const hipY = -55 * sq;
    this.limb(v(-8, hipY), p.foot_b, 32, 30, 1, 8, dark);
    this.limb(v(10, -110 * sq), p.hand_b, 30, 30, -1, 7, dark);
    const c = v(0, -105 * sq + p.bob);
    // Jet pack
    pen.rect(c.x - 42, c.y - 22, 18, 44, accent);
    if (t % 6 < 3) pen.tri(add(c, v(-40, 22)), add(c, v(-26, 22)), add(c, v(-33, 40)), 0xffe066);
    pen.ellipse(c, 32, 52 * sq, body);
    pen.ellipse(add(c, v(4, 16 * sq)), 18, 22 * sq, lighten(body, 0.2));
    this.limb(v(8, hipY), p.foot_f, 32, 30, 1, 9, darken(body, 0.1));
    // Antenna
    const ant = add(c, v(-2, -52 * sq - 30 + Math.sin(t * 0.25) * 3));
    pen.line(add(c, v(0, -48 * sq)), ant, dark, 3);
    pen.circle(ant, 6, accent);
    for (let k = 0; k < 3; k++) this.eye(add(c, v(-6 + k * 12, -24 * sq + (k % 2) * -8)), 7, p.eyes, pal.eye);
    this.mouth(add(c, v(14, 6 * sq)), p.mouth, 16);
    const hand = this.limb(v(14, -110 * sq + p.bob), p.hand_f, 30, 30, -1, 8, body);
    pen.circle(hand, 8, accent);
  }
}
