// Draws one fighter from its sim state. Placeholder "cutout" art: body parts are
// posed every frame by a tiny procedural rig (2-bone IK for limbs). Real skeletal
// art can replace this file later without touching the sim.
// Floats are fine here: the view never feeds back into the sim.
import Phaser from 'phaser';
import type { MatchSim } from '../sim/match-sim.ts';
import { S, type Fighter } from '../sim/fighter.ts';
import { INK, Pen, lerp, lerpf, add, clampf, v } from './draw.ts';
import { FighterPainter, restPose, type Pose } from './fighter-painter.ts';

export { ik } from './fighter-painter.ts';

export const GROUND_Y = 640;

export class FighterView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly shadow: Phaser.GameObjects.Graphics;
  private readonly painter: FighterPainter;
  private readonly pen: Pen;
  /** Draw somewhere else than the sim position (menu portraits): feet at (x, y), scaled. */
  at: { x: number; y: number; s: number; facing: number } | null = null;
  /** 0..1, cutscenes only (the quarrel before the chores): frown, red face, shaking fists. */
  anger = 0;
  /** open-mouth shout while angry */
  yell = false;

  constructor(scene: Phaser.Scene, private sim: MatchSim, private readonly idx: number) {
    this.shadow = scene.add.graphics();
    this.g = scene.add.graphics();
    this.painter = new FighterPainter(this.g);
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
    const pose = this.pose(me);
    const flash = me.state === S.HITSTUN && me.sf < 3 ? 1.6 : 1;
    // Zix's finisher shrinks the victim into a fishbowl.
    const op = this.sim.f[1 - this.idx];
    const shrink = !this.at && me.state === S.FINISHED && op.charId === 'zix' ? 1 - 0.62 * clampf((me.sf - 20) / 60, 0, 1) : 1;
    if (shrink < 1) g.setScale(me.facing * shrink, shrink);
    this.painter.draw(me.charId, pose, flash, this.sim.frame, this.anger);
    if (this.at) return;
    if (me.state === S.DIZZY) this.drawDizzyStars();
    if (me.state === S.FINISHED) {
      if (op.charId === 'glorp') this.drawJelly(me.sf);
      else if (op.charId === 'zix') this.drawFishbowl(me.sf, shrink);
      else if (op.charId === 'fungo') this.drawMushroom(me.sf);
      else this.drawParcel(me.sf);
    }
    if (me.state === S.FINISHING && me.charId === 'zix') this.drawEyeBeam(me.sf);
    if (me.state === S.FINISHING && me.charId === 'fungo') this.drawSpores(me.sf);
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

  /** Fungo's «Грибна дрімота»: a huge spotted mushroom sprouts over the victim, who dozes off. */
  private drawMushroom(sf: number): void {
    const k = clampf((sf - 40) / 30, 0, 1);
    if (k <= 0) return;
    const g = this.g;
    const stemH = 120 * k;
    g.fillStyle(0xf3e3c3, 0.85).fillRoundedRect(-34, -stemH, 68, stemH, 14);
    g.lineStyle(6, INK, 1).strokeRoundedRect(-34, -stemH, 68, stemH, 14);
    const r = 40 + 80 * k;
    const cy = -stemH - 10;
    g.fillStyle(0xe8412e, 1).slice(0, cy, r, Math.PI, 0, false).fillPath();
    g.lineStyle(6, INK, 1).beginPath().arc(0, cy, r, Math.PI, 0, false).closePath().strokePath();
    for (const [dx, dy, rr] of [[-0.5, -0.35, 0.16], [0.1, -0.6, 0.13], [0.55, -0.3, 0.12]]) {
      this.pen.oCircle(v(dx * r, cy + dy * r), rr * r, 0xffffff, 3);
    }
    if (k >= 1) {
      // Zzz floating up
      for (let z = 0; z < 3; z++) {
        const ph = (this.sim.frame * 0.012 + z / 3) % 1;
        const x = 60 + ph * 40 + z * 6;
        const y = cy - r * 0.6 - ph * 90;
        g.lineStyle(4, 0xffffff, 1 - ph).beginPath()
          .moveTo(x, y).lineTo(x + 14, y).lineTo(x, y + 14).lineTo(x + 14, y + 14).strokePath();
      }
    }
  }

  /** Bzyk's «Доставлено!»: the victim is packed into a taped cardboard box with a stamp. */
  private drawParcel(sf: number): void {
    const k = clampf((sf - 35) / 30, 0, 1);
    if (k <= 0) return;
    const g = this.g;
    const w = 170;
    const h = 220 * k;
    g.fillStyle(0xc9925a, 1).fillRect(-w / 2, -h, w, h);
    g.lineStyle(6, INK, 1).strokeRect(-w / 2, -h, w, h);
    g.fillStyle(0xe8d9a8, 1).fillRect(-12, -h, 24, h);
    if (k >= 1) {
      // flaps and a red stamp
      g.lineStyle(6, INK, 1).beginPath().moveTo(-w / 2, -h).lineTo(-w / 2 - 22, -h - 26).strokePath();
      g.beginPath().moveTo(w / 2, -h).lineTo(w / 2 + 22, -h - 26).strokePath();
      const sk = clampf((sf - 70) / 10, 0, 1);
      g.lineStyle(5, 0xe8412e, sk).strokeRect(-60, -h * 0.55, 120, 44);
      g.lineStyle(4, 0xe8412e, sk).lineBetween(-48, -h * 0.55 + 22, 48, -h * 0.55 + 22);
    }
  }

  /** Fungo puffs a cloud of sleepy spores during the finisher. */
  private drawSpores(sf: number): void {
    if (sf < 10 || sf > 90) return;
    for (let b = 0; b < 8; b++) {
      const ph = ((sf - 10) / 40 + b * 0.13) % 1;
      this.pen.ring(v(40 + ph * 90, -150 + Math.sin(b * 3 + ph * 5) * 30), 4 + (b % 3), 0xf6efa6, 3, 1 - ph);
    }
  }

  /** Switch to another sim (menu: a new fighter was picked). */
  setSim(sim: MatchSim): void {
    this.sim = sim;
  }

  destroy(): void {
    this.g.destroy();
    this.shadow.destroy();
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
        } else if (me.charId === 'fungo') {
          // shake the cap and puff sleepy spores at them
          p.rot = Math.sin(me.sf * 0.5) * 0.08;
          p.hand_f = v(60, -120);
          p.hand_b = v(-40, -130);
          p.mouth = me.sf > 90 ? 'grin' : 'yell';
        } else if (me.charId === 'bzyk') {
          // four busy hands packing the parcel
          const w = Math.sin(me.sf * 0.9) * 22;
          p.hand_f = v(70 + w, -110 - w);
          p.hand_b = v(50 - w, -140 + w);
          p.lean = 10;
          p.mouth = me.sf > 80 ? 'grin' : 'yell';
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
    if (this.anger > 0 && me.state === S.IDLE) this.angryPose(p, t);
    return p;
  }

  /** Glaring at the opponent: brows down, fists up and shaking, the whole body trembling. */
  private angryPose(p: Pose, t: number): void {
    const a = this.anger;
    p.eyes = 'angry';
    p.mouth = this.yell ? 'yell' : a > 0.5 ? 'grin' : 'neutral';
    const shake = Math.sin(t * 1.9) * 7 * a;
    p.hand_f = lerp(p.hand_f, v(52, -150 + shake), a);
    p.hand_b = lerp(p.hand_b, v(30, -140 - shake), a);
    p.lean = 6 * a + Math.sin(t * 2.3) * 2.5 * a;
    p.squash = p.squash * (1 - 0.06 * a + Math.sin(t * 0.9) * 0.03 * a);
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
