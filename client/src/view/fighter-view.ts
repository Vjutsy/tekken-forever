// Draws one fighter from its sim state. Placeholder "cutout" art: body parts are
// posed every frame by a tiny procedural rig (2-bone IK for limbs). Real skeletal
// art can replace this file later without touching the sim.
// Floats are fine here: the view never feeds back into the sim.
import Phaser from 'phaser';
import type { MatchSim } from '../sim/match-sim.ts';
import { S, type Fighter } from '../sim/fighter.ts';
import { lerp, lerpf, add, clampf, v } from './draw.ts';
import { FighterPainter, restPose, type Pose } from './fighter-painter.ts';

export { ik } from './fighter-painter.ts';

export const GROUND_Y = 640;

export class FighterView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly shadow: Phaser.GameObjects.Graphics;
  private readonly painter: FighterPainter;
  /** Draw somewhere else than the sim position (menu portraits): feet at (x, y), scaled. */
  at: { x: number; y: number; s: number; facing: number } | null = null;

  constructor(scene: Phaser.Scene, private sim: MatchSim, private readonly idx: number) {
    this.shadow = scene.add.graphics();
    this.g = scene.add.graphics();
    this.painter = new FighterPainter(this.g);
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
    const pose = this.pose(me);
    const flash = me.state === S.HITSTUN && me.sf < 3 ? 1.6 : 1;
    this.painter.draw(me.charId, pose, flash, this.sim.frame);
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
    const p: Pose = restPose(bodyH);
    p.bob = Math.sin(t * 0.12) * 3;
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
}
