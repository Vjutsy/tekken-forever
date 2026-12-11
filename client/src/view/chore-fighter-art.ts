// Chore frames for fighters that have no drawn SVG frames yet (Fungo, Bzyk): the fighter
// painter poses them with the chore's tool (sponge, broom, stamp, watering can) and the
// result is baked into textures named like the SVG frames, so ChoreView and the tutorial
// card use them the same way. The room layers (wall, sink, desk) are shared with Glorp's art.
import Phaser from 'phaser';
import type { ChoreId } from '../sim/chores.ts';
import { INK, Pen, add, lerp, sub, v, type V } from './draw.ts';
import { FighterPainter, HAND_SHIFT, PALETTES, restPose, type Pose } from './fighter-painter.ts';

/** Fighters with hand-drawn chore SVGs from the design canvas. */
export const SVG_FIGHTERS = ['glorp', 'zix'];
const VB = { x: -190, y: -240, w: 420, h: 260 };

/** Texture key of a chore layer (bg, back, front, f1..fN) for a fighter. */
export function choreKey(id: ChoreId, fighter: string, layer: string): string {
  const own = SVG_FIGHTERS.includes(fighter);
  if (!own && /^f\d$/.test(layer) && PALETTES[fighter]) return `${id}-${fighter}-${layer}`;
  return `${id}-${own ? fighter : 'glorp'}-${layer}`;
}

/** Hand positions and the tool for frame `k` of a chore (viewBox units, fighter at 0, facing right). */
function chorePose(id: ChoreId, k: number): { pose: Pose; tool: (pen: Pen, p: Pose) => void } {
  const p = restPose();
  if (id === 'dishes') {
    p.hand_f = v([68, 100, 80, 108][k], [-96, -92, -100, -94][k]);
    p.hand_b = v([44, 60, 70, 52][k], -90);
    p.mouth = k % 2 ? 'yell' : 'grin';
    return { pose: p, tool: (pen, q) => sponge(pen, q.hand_f) };
  }
  if (id === 'sweep') {
    const bottom = v([82, 102, 124, 102][k], 0);
    const top = add(bottom, v(-30, -150));
    p.hand_b = lerp(top, bottom, 0.22);
    p.hand_f = lerp(top, bottom, 0.5);
    p.lean = [0, 3, 6, 3][k];
    p.foot_f = v(22, 0);
    p.mouth = k === 2 ? 'yell' : 'neutral';
    return { pose: p, tool: (pen) => broom(pen, top, bottom) };
  }
  if (id === 'papers') {
    p.hand_f = k ? v(80, -100) : v(70, -152);
    p.hand_b = v(-10, -100);
    p.eyes = k ? 'squint' : 'open';
    p.mouth = k ? 'grin' : 'neutral';
    return { pose: p, tool: (pen, q) => stamp(pen, q.hand_f) };
  }
  // plants
  p.hand_f = v(64, -104);
  p.hand_b = v(40, -96);
  p.mouth = k ? 'grin' : 'neutral';
  return { pose: p, tool: (pen, q) => can(pen, q.hand_f, k ? 0.45 : 0) };
}

function sponge(pen: Pen, at: V): void {
  pen.oRect(at.x - 4, at.y - 2, 26, 15, 0xffe066, 3);
  pen.rect(at.x - 4, at.y - 2, 26, 5, 0x7ce35a);
}

function broom(pen: Pen, top: V, bottom: V): void {
  pen.line(top, bottom, INK, 9);
  pen.line(top, bottom, 0xb8742a, 5);
  const b = add(bottom, v(0, -4));
  pen.oTri(add(b, v(-16, 4)), add(b, v(18, 4)), add(b, v(2, -22)), 0xf2c94c);
  for (const dx of [-8, 0, 8]) pen.line(add(b, v(dx, 2)), add(b, v(dx * 0.4 + 2, -14)), 0xb8902a, 2);
}

function stamp(pen: Pen, at: V): void {
  pen.oCircle(add(at, v(0, -14)), 8, 0xff4d6a, 3);
  pen.oRect(at.x - 4, at.y - 8, 8, 14, 0x8a5a2b, 3);
  pen.oRect(at.x - 14, at.y + 6, 28, 9, 0xff4d6a, 3);
}

function can(pen: Pen, at: V, tilt: number): void {
  const g = pen.g;
  g.save();
  g.translateCanvas(at.x, at.y);
  g.rotateCanvas(tilt);
  pen.line(v(26, 0), v(66, -8), INK, 9);
  pen.line(v(26, 0), v(66, -8), 0x2fc9b4, 5);
  pen.oRect(-4, -14, 36, 30, 0x2fc9b4, 3);
  pen.rect(0, -10, 10, 22, 0x7ff0e0);
  g.restore();
}

/** Bakes the chore frames of `fighters` that have no SVG frames. Call after preloadChoreArt's textures load. */
export function bakeChoreFighters(scene: Phaser.Scene, fighters: readonly string[], frames: Record<ChoreId, number>,
  width: number): void {
  const s = width / VB.w;
  const h = Math.round(VB.h * s);
  for (const f of fighters) {
    if (SVG_FIGHTERS.includes(f) || !PALETTES[f]) continue;
    for (const id of Object.keys(frames) as ChoreId[]) {
      for (let k = 0; k < frames[id]; k++) {
        const key = choreKey(id, f, `f${k + 1}`);
        if (scene.textures.exists(key)) continue;
        const g = new Phaser.GameObjects.Graphics(scene);
        const pen = new Pen(g);
        g.save();
        g.translateCanvas(-VB.x * s, -VB.y * s);
        g.scaleCanvas(s, s);
        const { pose, tool } = chorePose(id, k);
        if (id === 'sweep') tool(pen, pose); // the broom stands in front of the body, behind the hands
        // the painter moves some fighters' hands; ask for less so they land on the tool
        const shift = HAND_SHIFT[f] ?? v(0, 0);
        const asked = { ...pose, hand_f: sub(pose.hand_f, shift), hand_b: sub(pose.hand_b, shift) };
        new FighterPainter(g).draw(f, asked, 1, 20 + k * 7);
        if (id !== 'sweep') tool(pen, pose);
        g.restore();
        g.generateTexture(key, width, h);
        g.destroy();
      }
    }
  }
}
