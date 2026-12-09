// Data for every fighter. Distances are in PIXELS here (readable); the sim
// multiplies by U. Velocities are in sim units per frame.
// Change balance here, not in code.
import { H, L } from './input-bits.ts';
import type { MotionName } from './motion.ts';

export type Guard = 'mid' | 'low' | 'high';
/** [x0, y0, x1, y1] in px; x points forward, y up from the feet. */
export type Box = readonly [number, number, number, number];

export interface HitProps {
  dmg: number;
  hitstun: number;
  blockstun: number;
  /** pushback in sim units */
  push: number;
  guard: Guard;
  special?: boolean;
  knockdown?: boolean;
  /** [vx, vy] knock-up on hit (implies knockdown) */
  launch?: readonly [number, number];
}

export interface ProjectileSpec extends HitProps {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  life: number;
}

export interface MoveDef extends HitProps {
  startup: number;
  active: number;
  recovery: number;
  /** empty = no melee hitbox (projectile moves) */
  box: Box | null;
  /** normals this move can be cancelled into on contact */
  chain?: readonly string[];
  /** can be cancelled into a special on contact */
  cancel?: boolean;
  /** [from, to] frames where the attacker cannot be hit */
  invuln?: readonly [number, number];
  /** [vx, vy] attacker jumps at the first active frame (uppercuts) */
  rise?: readonly [number, number];
  teleport?: { at: number; side: 'front' | 'behind' };
  proj?: ProjectileSpec;
  /** visual only */
  limb: 'arm' | 'leg' | 'body';
  motion?: MotionName;
  btn?: number;
  name?: string;
}

/**
 * Buff or debuff for one in-game hour. Percents are ints; missing = 0.
 * dmg: more damage dealt; def: less damage taken; speed: walk speed; rage: extra starting rage.
 */
export interface HourBuff {
  label: string;
  dmg?: number;
  def?: number;
  speed?: number;
  rage?: number;
}

export interface FighterDef {
  id: string;
  name: string;
  tagline: string;
  health: number;
  half_w: number;
  height: number;
  crouch_h: number;
  walk_f: number;
  walk_b: number;
  jump_vy: number;
  jump_vx: number;
  gravity: number;
  /** checked in this order */
  specials: readonly string[];
  moves: Readonly<Record<string, MoveDef>>;
  /** one entry per schedule slot: 0:00, 3:00 … 21:00 */
  hours: readonly HourBuff[];
}

export const GLORP: FighterDef = {
  id: 'glorp',
  name: 'Глорп',
  tagline: 'Желейний гумовий здоровань',
  health: 1050,
  half_w: 40,
  height: 180,
  crouch_h: 110,
  walk_f: 300,
  walk_b: 240,
  jump_vy: 1750,
  jump_vx: 380,
  gravity: 90,
  specials: ['bounce_h', 'bounce_l', 'stretch_h', 'stretch_l'],
  // Glorp is a morning jelly: fresh after breakfast, melts in the afternoon sun.
  hours: [
    { label: 'Спить як желе', speed: -15 },
    { label: 'Глибокий сон', dmg: -10 },
    { label: 'Ранкова зарядка', speed: 15 },
    { label: 'Ситний сніданок', dmg: 15 },
    { label: 'Звичайний полудень' },
    { label: 'Розтанув на сонці', def: -15 },
    { label: 'Вечеря загартувала', def: 10 },
    { label: 'Позіхає', dmg: -10 },
  ],
  moves: {
    '5L': { startup: 4, active: 3, recovery: 7, box: [20, 110, 100, 140],
      dmg: 30, hitstun: 13, blockstun: 9, push: 700, guard: 'mid',
      chain: ['5L', '2L', '5H'], cancel: true, limb: 'arm' },
    '5H': { startup: 8, active: 4, recovery: 16, box: [25, 100, 160, 135],
      dmg: 80, hitstun: 18, blockstun: 14, push: 1000, guard: 'mid',
      chain: [], cancel: true, limb: 'arm' },
    '2L': { startup: 5, active: 3, recovery: 8, box: [20, 0, 105, 30],
      dmg: 25, hitstun: 12, blockstun: 8, push: 650, guard: 'low',
      chain: ['2L', '5L', '2H'], cancel: true, limb: 'leg' },
    '2H': { startup: 9, active: 4, recovery: 20, box: [15, 0, 145, 35],
      dmg: 70, hitstun: 20, blockstun: 12, push: 900, guard: 'low',
      knockdown: true, chain: [], cancel: true, limb: 'leg' },
    jL: { startup: 4, active: 8, recovery: 4, box: [10, 40, 85, 95],
      dmg: 35, hitstun: 14, blockstun: 10, push: 500, guard: 'high', limb: 'arm' },
    jH: { startup: 7, active: 6, recovery: 5, box: [0, 0, 95, 60],
      dmg: 70, hitstun: 18, blockstun: 13, push: 600, guard: 'high', limb: 'leg' },
    stretch_l: { motion: 'qcf', btn: L, name: 'Гумовий кулак',
      startup: 10, active: 4, recovery: 18, box: [40, 105, 240, 135],
      dmg: 70, hitstun: 18, blockstun: 14, push: 1100, guard: 'mid',
      special: true, limb: 'arm' },
    stretch_h: { motion: 'qcf', btn: H, name: 'Гумовий кулак (сильний)',
      startup: 14, active: 5, recovery: 24, box: [40, 100, 340, 135],
      dmg: 100, hitstun: 20, blockstun: 16, push: 1300, guard: 'mid',
      knockdown: true, special: true, limb: 'arm' },
    bounce_l: { motion: 'dp', btn: L, name: 'Желе-апперкот',
      startup: 3, active: 10, recovery: 20, box: [0, 80, 85, 210],
      dmg: 90, hitstun: 20, blockstun: 14, push: 600, guard: 'mid',
      invuln: [0, 6], rise: [200, 1800], launch: [300, 1500],
      special: true, limb: 'arm' },
    bounce_h: { motion: 'dp', btn: H, name: 'Желе-апперкот (сильний)',
      startup: 4, active: 12, recovery: 26, box: [0, 80, 90, 230],
      dmg: 125, hitstun: 20, blockstun: 16, push: 600, guard: 'mid',
      invuln: [0, 9], rise: [300, 2200], launch: [300, 1900],
      special: true, limb: 'arm' },
  },
};

export const ZIX: FighterDef = {
  id: 'zix',
  name: 'Зікс',
  tagline: 'Триокий телепортер-нервувальник',
  health: 920,
  half_w: 34,
  height: 165,
  crouch_h: 100,
  walk_f: 420,
  walk_b: 330,
  jump_vy: 1850,
  jump_vx: 430,
  gravity: 92,
  specials: ['blink_h', 'blink_l', 'bubble_h', 'bubble_l'],
  // Zix is a night owl: sharp after midnight, useless in the morning.
  hours: [
    { label: 'Опівнічний телепорт', dmg: 15 },
    { label: 'Нічна зміна', speed: 15 },
    { label: 'Ще не прокинувся', speed: -15 },
    { label: 'Кава не подіяла', dmg: -10 },
    { label: 'Звичайний полудень' },
    { label: 'Сонце сліпить три ока', def: -10 },
    { label: 'Сутінкова злість', rage: 200 },
    { label: 'Розігрівся', def: 10 },
  ],
  moves: {
    '5L': { startup: 3, active: 2, recovery: 7, box: [15, 100, 85, 125],
      dmg: 25, hitstun: 12, blockstun: 8, push: 650, guard: 'mid',
      chain: ['5L', '2L', '5H'], cancel: true, limb: 'arm' },
    '5H': { startup: 7, active: 3, recovery: 15, box: [20, 80, 125, 115],
      dmg: 70, hitstun: 17, blockstun: 13, push: 950, guard: 'mid',
      chain: [], cancel: true, limb: 'leg' },
    '2L': { startup: 4, active: 3, recovery: 7, box: [15, 0, 95, 28],
      dmg: 22, hitstun: 11, blockstun: 7, push: 600, guard: 'low',
      chain: ['2L', '5L', '2H'], cancel: true, limb: 'leg' },
    '2H': { startup: 8, active: 4, recovery: 18, box: [10, 0, 130, 30],
      dmg: 65, hitstun: 20, blockstun: 12, push: 900, guard: 'low',
      knockdown: true, chain: [], cancel: true, limb: 'leg' },
    jL: { startup: 3, active: 8, recovery: 4, box: [10, 40, 80, 90],
      dmg: 30, hitstun: 13, blockstun: 9, push: 500, guard: 'high', limb: 'leg' },
    jH: { startup: 6, active: 6, recovery: 6, box: [0, 0, 100, 55],
      dmg: 65, hitstun: 17, blockstun: 12, push: 600, guard: 'high', limb: 'leg' },
    bubble_l: { motion: 'qcf', btn: L, name: 'Іонна бульбашка',
      startup: 13, active: 1, recovery: 30, box: null,
      dmg: 60, hitstun: 18, blockstun: 14, push: 900, guard: 'mid',
      proj: { x: 70, y: 95, w: 26, h: 26, vx: 550, life: 150,
        dmg: 60, hitstun: 18, blockstun: 14, push: 900, guard: 'mid' },
      special: true, limb: 'arm' },
    bubble_h: { motion: 'qcf', btn: H, name: 'Іонна бульбашка (швидка)',
      startup: 15, active: 1, recovery: 30, box: null,
      dmg: 70, hitstun: 18, blockstun: 14, push: 1000, guard: 'mid',
      proj: { x: 70, y: 95, w: 30, h: 30, vx: 900, life: 110,
        dmg: 70, hitstun: 18, blockstun: 14, push: 1000, guard: 'mid' },
      special: true, limb: 'arm' },
    blink_l: { motion: 'qcb', btn: L, name: 'Блінк-удар (спереду)',
      startup: 16, active: 3, recovery: 14, box: [10, 60, 95, 150],
      dmg: 60, hitstun: 17, blockstun: 12, push: 800, guard: 'high',
      teleport: { at: 10, side: 'front' }, invuln: [4, 12],
      special: true, limb: 'leg' },
    blink_h: { motion: 'qcb', btn: H, name: 'Блінк-удар (ззаду)',
      startup: 18, active: 3, recovery: 16, box: [10, 60, 95, 150],
      dmg: 70, hitstun: 17, blockstun: 12, push: 800, guard: 'mid',
      teleport: { at: 11, side: 'behind' }, invuln: [4, 13],
      special: true, limb: 'leg' },
  },
};

export const ALL: Readonly<Record<string, FighterDef>> = { glorp: GLORP, zix: ZIX };
export const ORDER = ['glorp', 'zix'] as const;
export type FighterId = (typeof ORDER)[number];

export function getDef(id: string): FighterDef {
  const d = ALL[id];
  if (!d) throw new Error(`unknown fighter ${id}`);
  return d;
}
