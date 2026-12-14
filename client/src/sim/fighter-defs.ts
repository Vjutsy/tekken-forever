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

/** Direction a command or a string step asks for ('fwd' = 6, 'back' = 4, 'down' = 1/2/3). No dir = any. */
export type CmdDir = 'fwd' | 'back' | 'down';

/** A follow-up of a combo string: press `btn` (holding `dir`) after this move touched the opponent. */
export interface Follow {
  btn: number;
  dir?: CmdDir;
  to: string;
}

/** A command normal started from the ground: hold `dir` and press `btn`. */
export interface Command {
  dir: 'fwd' | 'back';
  btn: number;
  move: string;
}

/** A named dial-in combo string (shown in the move list, announced when it lands in full). */
export interface ComboString {
  name: string;
  /** move ids in order; the first is a normal or a command, each next one a `follow` of the previous */
  moves: readonly string[];
}

/** A comic, bloodless finisher, done in the «ДОБИВАЙ!» window after the match-deciding KO. */
export interface Finisher {
  name: string;
  /** numpad directions in order (5 = let go of the stick), then press `btn` */
  seq: readonly number[];
  btn: number;
}

export interface MoveDef extends HitProps {
  startup: number;
  active: number;
  recovery: number;
  /** empty = no melee hitbox (projectile moves) */
  box: Box | null;
  /** combo-string follow-ups, checked before `chain` */
  follow?: readonly Follow[];
  /** normals this move can be cancelled into on contact */
  chain?: readonly string[];
  /** can be cancelled into a special on contact */
  cancel?: boolean;
  /** [from, to] frames where the attacker cannot be hit */
  invuln?: readonly [number, number];
  /** [vx, vy] attacker jumps at the first active frame (uppercuts) */
  rise?: readonly [number, number];
  teleport?: { at: number; side: 'front' | 'behind' };
  /** sim units per frame the attacker slides forward during startup and active frames (rams) */
  dash?: number;
  proj?: ProjectileSpec;
  /** visual only */
  limb: 'arm' | 'leg' | 'body';
  motion?: MotionName;
  btn?: number;
  name?: string;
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
  /** command normals (6L, 4L ...) */
  commands: readonly Command[];
  /** dial-in combo strings, for the move list, the CPU and the announcer */
  combos: readonly ComboString[];
  finisher: Finisher;
  moves: Readonly<Record<string, MoveDef>>;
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
  specials: ['bounce_h', 'bounce_l', 'stretch_h', 'stretch_l', 'belly_h', 'belly_l'],
  commands: [
    { dir: 'fwd', btn: L, move: 'whip1' },
    { dir: 'back', btn: L, move: 'hammer1' },
  ],
  combos: [
    { name: 'Шльоп-шльоп-бум', moves: ['5L', 'slap2', 'bump'] },
    { name: 'Гумовий батіг', moves: ['whip1', 'whip2', 'whip3'] },
    { name: 'Желе-молот', moves: ['hammer1', 'hammer2'] },
  ],
  // Glorp leaps on the opponent and sets them in a wobbly jelly pudding.
  finisher: { name: 'Желейний пудинг', seq: [2, 5, 2, 6], btn: H },
  moves: {
    '5L': { startup: 4, active: 3, recovery: 7, box: [20, 110, 100, 140],
      dmg: 30, hitstun: 13, blockstun: 9, push: 700, guard: 'mid',
      follow: [{ btn: L, to: 'slap2' }],
      chain: ['2L', '5H'], cancel: true, limb: 'arm' },
    // String «Шльоп-шльоп-бум»: L, L, H — two jelly slaps and a belly bump.
    slap2: { startup: 5, active: 3, recovery: 10, box: [20, 105, 105, 140],
      dmg: 35, hitstun: 15, blockstun: 10, push: 650, guard: 'mid',
      follow: [{ btn: H, to: 'bump' }], cancel: true, limb: 'arm' },
    bump: { startup: 9, active: 4, recovery: 22, box: [10, 40, 125, 120],
      dmg: 85, hitstun: 20, blockstun: 14, push: 1200, guard: 'mid',
      knockdown: true, limb: 'body' },
    // String «Гумовий батіг»: →L, L, ↓H — long rubber lash, backhand, low sweep.
    whip1: { startup: 9, active: 3, recovery: 14, box: [40, 105, 200, 130],
      dmg: 40, hitstun: 17, blockstun: 11, push: 700, guard: 'mid',
      follow: [{ btn: L, to: 'whip2' }], limb: 'arm' },
    whip2: { startup: 6, active: 3, recovery: 12, box: [30, 100, 190, 130],
      dmg: 35, hitstun: 16, blockstun: 10, push: 600, guard: 'mid',
      follow: [{ btn: H, dir: 'down', to: 'whip3' }], cancel: true, limb: 'arm' },
    whip3: { startup: 9, active: 4, recovery: 22, box: [20, 0, 190, 35],
      dmg: 60, hitstun: 20, blockstun: 12, push: 900, guard: 'low',
      knockdown: true, limb: 'arm' },
    // String «Желе-молот»: ←L, H — overhead fist (block standing!), then a floor slam that bounces them up.
    hammer1: { startup: 16, active: 4, recovery: 14, box: [20, 60, 135, 200],
      dmg: 55, hitstun: 19, blockstun: 12, push: 600, guard: 'high',
      follow: [{ btn: H, to: 'hammer2' }], cancel: true, limb: 'arm' },
    hammer2: { startup: 10, active: 4, recovery: 24, box: [20, 0, 150, 90],
      dmg: 70, hitstun: 20, blockstun: 14, push: 700, guard: 'mid',
      launch: [150, 1500], limb: 'arm' },
    '5H': { startup: 10, active: 4, recovery: 20, box: [25, 100, 140, 135],
      dmg: 75, hitstun: 18, blockstun: 14, push: 1000, guard: 'mid',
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
      startup: 10, active: 4, recovery: 22, box: [40, 105, 240, 135],
      dmg: 70, hitstun: 18, blockstun: 14, push: 1100, guard: 'mid',
      special: true, limb: 'arm' },
    stretch_h: { motion: 'qcf', btn: H, name: 'Гумовий кулак (сильний)',
      startup: 14, active: 5, recovery: 28, box: [40, 100, 340, 135],
      dmg: 100, hitstun: 20, blockstun: 16, push: 1300, guard: 'mid',
      knockdown: true, special: true, limb: 'arm' },
    bounce_l: { motion: 'dp', btn: L, name: 'Желе-апперкот',
      startup: 3, active: 10, recovery: 20, box: [0, 80, 85, 210],
      dmg: 90, hitstun: 20, blockstun: 14, push: 600, guard: 'mid',
      invuln: [0, 6], rise: [200, 1800], launch: [300, 1500],
      special: true, limb: 'arm' },
    bounce_h: { motion: 'dp', btn: H, name: 'Желе-апперкот (сильний)',
      startup: 4, active: 12, recovery: 26, box: [0, 80, 90, 230],
      dmg: 110, hitstun: 20, blockstun: 16, push: 600, guard: 'mid',
      invuln: [0, 9], rise: [300, 2200], launch: [300, 1900],
      special: true, limb: 'arm' },
    belly_l: { motion: 'qcb', btn: L, name: 'Пузо-таран',
      startup: 10, active: 14, recovery: 18, box: [0, 40, 90, 150], dash: 900,
      dmg: 80, hitstun: 20, blockstun: 14, push: 1200, guard: 'mid',
      knockdown: true, special: true, limb: 'body' },
    belly_h: { motion: 'qcb', btn: H, name: 'Пузо-таран (сильний)',
      startup: 12, active: 16, recovery: 24, box: [0, 40, 95, 150], dash: 1300,
      dmg: 100, hitstun: 20, blockstun: 16, push: 1400, guard: 'mid',
      knockdown: true, special: true, limb: 'body' },
  },
};

export const ZIX: FighterDef = {
  id: 'zix',
  name: 'Зікс',
  tagline: 'Триокий телепортер-нервувальник',
  health: 1000,
  half_w: 34,
  height: 165,
  crouch_h: 100,
  walk_f: 420,
  walk_b: 330,
  jump_vy: 1850,
  jump_vx: 430,
  gravity: 92,
  specials: ['beam_h', 'beam_l', 'blink_h', 'blink_l', 'bubble_h', 'bubble_l'],
  commands: [
    { dir: 'fwd', btn: L, move: 'bonk' },
    { dir: 'back', btn: L, move: 'feint' },
  ],
  combos: [
    { name: 'Тричі блимнув', moves: ['5L', 'zap2', 'zap3'] },
    { name: 'Акваріумний удар', moves: ['bonk', 'tentacle', 'splash'] },
    { name: 'Обхідний блінк', moves: ['feint', 'blinkstr'] },
  ],
  // Zix shrinks the opponent with the third eye and keeps them in a fishbowl.
  finisher: { name: 'Квиток в акваріум', seq: [4, 5, 4, 6], btn: L },
  moves: {
    '5L': { startup: 3, active: 2, recovery: 7, box: [15, 100, 85, 125],
      dmg: 25, hitstun: 12, blockstun: 8, push: 650, guard: 'mid',
      follow: [{ btn: L, to: 'zap2' }],
      chain: ['2L', '5H'], cancel: true, limb: 'arm' },
    // String «Тричі блимнув»: L, L, L — three quick zaps, the last one shoves them away.
    zap2: { startup: 3, active: 2, recovery: 8, box: [15, 105, 95, 130],
      dmg: 22, hitstun: 13, blockstun: 8, push: 600, guard: 'mid',
      follow: [{ btn: L, to: 'zap3' }], cancel: true, limb: 'arm' },
    zap3: { startup: 5, active: 3, recovery: 16, box: [15, 95, 120, 135],
      dmg: 45, hitstun: 18, blockstun: 12, push: 1300, guard: 'mid',
      knockdown: true, limb: 'arm' },
    // String «Акваріумний удар»: →L, ↓L, H — helmet bonk, low tentacle slap, water splash launcher.
    bonk: { startup: 8, active: 3, recovery: 14, box: [10, 120, 80, 175],
      dmg: 40, hitstun: 16, blockstun: 10, push: 600, guard: 'mid',
      follow: [{ btn: L, dir: 'down', to: 'tentacle' }], limb: 'body' },
    tentacle: { startup: 5, active: 3, recovery: 10, box: [15, 0, 120, 25],
      dmg: 30, hitstun: 16, blockstun: 9, push: 500, guard: 'low',
      follow: [{ btn: H, to: 'splash' }], cancel: true, limb: 'leg' },
    splash: { startup: 9, active: 4, recovery: 20, box: [10, 40, 120, 160],
      dmg: 60, hitstun: 20, blockstun: 13, push: 800, guard: 'mid',
      launch: [250, 1600], limb: 'arm' },
    // String «Обхідний блінк»: ←L, H — a nervous poke, then blink behind them and kick.
    feint: { startup: 5, active: 2, recovery: 12, box: [15, 90, 80, 120],
      dmg: 20, hitstun: 20, blockstun: 12, push: 400, guard: 'mid',
      follow: [{ btn: H, to: 'blinkstr' }], limb: 'arm' },
    blinkstr: { startup: 12, active: 3, recovery: 16, box: [10, 60, 95, 150],
      dmg: 55, hitstun: 18, blockstun: 12, push: 900, guard: 'mid',
      teleport: { at: 6, side: 'behind' }, invuln: [2, 8],
      knockdown: true, limb: 'leg' },
    '5H': { startup: 9, active: 3, recovery: 19, box: [20, 80, 140, 115],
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
        dmg: 65, hitstun: 18, blockstun: 14, push: 900, guard: 'mid' },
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
    beam_l: { motion: 'dp', btn: L, name: 'Промінь третього ока',
      startup: 8, active: 4, recovery: 20, box: [20, 120, 180, 260],
      dmg: 70, hitstun: 18, blockstun: 12, push: 700, guard: 'mid',
      invuln: [0, 4], launch: [250, 1300], special: true, limb: 'arm' },
    beam_h: { motion: 'dp', btn: H, name: 'Промінь третього ока (довгий)',
      startup: 10, active: 5, recovery: 24, box: [20, 120, 240, 300],
      dmg: 90, hitstun: 18, blockstun: 14, push: 800, guard: 'mid',
      invuln: [0, 6], launch: [300, 1500], special: true, limb: 'arm' },
  },
};

export const FUNGO: FighterDef = {
  id: 'fungo',
  name: 'Фунго',
  tagline: 'Гриб-філософ, дістане звідусіль',
  health: 960,
  half_w: 42,
  height: 185,
  crouch_h: 115,
  walk_f: 240,
  walk_b: 200,
  jump_vy: 1650,
  jump_vx: 340,
  gravity: 88,
  specials: ['cap_h', 'cap_l', 'root_h', 'root_l', 'spore_h', 'spore_l'],
  commands: [
    { dir: 'fwd', btn: L, move: 'capbonk' },
    { dir: 'back', btn: L, move: 'tendril1' },
  ],
  combos: [
    { name: 'Грибний дощик', moves: ['5L', 'drizzle2', 'drizzle3'] },
    { name: "Шапкою по тім'ю", moves: ['capbonk', 'stomp'] },
    { name: 'Міцелій', moves: ['tendril1', 'tendril2', 'rootsweep'] },
  ],
  // Fungo grows a huge mushroom over the opponent, who dozes off under it.
  finisher: { name: 'Грибна дрімота', seq: [2, 5, 2, 4], btn: L },
  moves: {
    '5L': { startup: 5, active: 3, recovery: 8, box: [20, 105, 110, 135],
      dmg: 30, hitstun: 14, blockstun: 9, push: 650, guard: 'mid',
      follow: [{ btn: L, to: 'drizzle2' }],
      chain: ['2L', '5H'], cancel: true, limb: 'arm' },
    // String «Грибний дощик»: L, L, H — two root slaps, then a shake of the cap that rains spores.
    drizzle2: { startup: 6, active: 3, recovery: 10, box: [20, 100, 115, 140],
      dmg: 35, hitstun: 16, blockstun: 10, push: 600, guard: 'mid',
      follow: [{ btn: H, to: 'drizzle3' }], cancel: true, limb: 'arm' },
    drizzle3: { startup: 10, active: 5, recovery: 22, box: [0, 60, 130, 220],
      dmg: 80, hitstun: 20, blockstun: 14, push: 1100, guard: 'mid',
      knockdown: true, limb: 'body' },
    // String «Шапкою по тім'ю»: →L, H — a slow cap smash from above (block standing!), then a stomp that bounces them up.
    capbonk: { startup: 18, active: 4, recovery: 14, box: [15, 80, 125, 215],
      dmg: 60, hitstun: 20, blockstun: 12, push: 600, guard: 'high',
      follow: [{ btn: H, to: 'stomp' }], cancel: true, limb: 'body' },
    stomp: { startup: 10, active: 4, recovery: 24, box: [20, 0, 140, 60],
      dmg: 70, hitstun: 20, blockstun: 14, push: 700, guard: 'mid',
      launch: [150, 1500], limb: 'leg' },
    // String «Міцелій»: ←L, L, ↓H — two long root lashes, then a root sweep along the floor.
    tendril1: { startup: 11, active: 3, recovery: 16, box: [40, 100, 210, 130],
      dmg: 40, hitstun: 17, blockstun: 11, push: 700, guard: 'mid',
      follow: [{ btn: L, to: 'tendril2' }], limb: 'arm' },
    tendril2: { startup: 7, active: 3, recovery: 12, box: [30, 95, 200, 125],
      dmg: 35, hitstun: 16, blockstun: 10, push: 600, guard: 'mid',
      follow: [{ btn: H, dir: 'down', to: 'rootsweep' }], cancel: true, limb: 'arm' },
    rootsweep: { startup: 10, active: 4, recovery: 22, box: [20, 0, 210, 30],
      dmg: 60, hitstun: 20, blockstun: 12, push: 900, guard: 'low',
      knockdown: true, limb: 'arm' },
    '5H': { startup: 11, active: 4, recovery: 22, box: [25, 100, 150, 135],
      dmg: 70, hitstun: 18, blockstun: 14, push: 1000, guard: 'mid',
      chain: [], cancel: true, limb: 'arm' },
    '2L': { startup: 5, active: 3, recovery: 8, box: [20, 0, 110, 30],
      dmg: 25, hitstun: 12, blockstun: 8, push: 650, guard: 'low',
      chain: ['2L', '5L', '2H'], cancel: true, limb: 'leg' },
    '2H': { startup: 10, active: 4, recovery: 21, box: [15, 0, 170, 35],
      dmg: 70, hitstun: 20, blockstun: 12, push: 900, guard: 'low',
      knockdown: true, chain: [], cancel: true, limb: 'arm' },
    jL: { startup: 5, active: 8, recovery: 4, box: [10, 40, 90, 95],
      dmg: 35, hitstun: 14, blockstun: 10, push: 500, guard: 'high', limb: 'arm' },
    jH: { startup: 8, active: 6, recovery: 6, box: [0, -10, 100, 60],
      dmg: 75, hitstun: 18, blockstun: 13, push: 600, guard: 'high', limb: 'body' },
    spore_l: { motion: 'qcf', btn: L, name: 'Спорова хмарка',
      startup: 14, active: 1, recovery: 30, box: null,
      dmg: 50, hitstun: 18, blockstun: 14, push: 800, guard: 'mid',
      proj: { x: 70, y: 110, w: 34, h: 30, vx: 380, life: 200,
        dmg: 50, hitstun: 18, blockstun: 14, push: 800, guard: 'mid' },
      special: true, limb: 'arm' },
    spore_h: { motion: 'qcf', btn: H, name: 'Спорова котилка (низом)',
      startup: 16, active: 1, recovery: 30, box: null,
      dmg: 60, hitstun: 18, blockstun: 14, push: 900, guard: 'low',
      proj: { x: 70, y: 14, w: 30, h: 26, vx: 620, life: 130,
        dmg: 60, hitstun: 18, blockstun: 14, push: 900, guard: 'low' },
      special: true, limb: 'arm' },
    root_l: { motion: 'qcb', btn: L, name: 'Корінь з-під землі',
      startup: 20, active: 5, recovery: 24, box: [120, 0, 260, 45],
      dmg: 65, hitstun: 18, blockstun: 12, push: 700, guard: 'low',
      special: true, limb: 'arm' },
    root_h: { motion: 'qcb', btn: H, name: 'Корінь з-під землі (далекий)',
      startup: 22, active: 6, recovery: 26, box: [180, 0, 330, 90],
      dmg: 75, hitstun: 20, blockstun: 14, push: 700, guard: 'mid',
      launch: [100, 1600], special: true, limb: 'arm' },
    cap_l: { motion: 'dp', btn: L, name: 'Капелюх-батут',
      startup: 4, active: 9, recovery: 22, box: [-10, 110, 90, 240],
      dmg: 80, hitstun: 20, blockstun: 14, push: 600, guard: 'mid',
      invuln: [0, 4], rise: [120, 1500], launch: [250, 1400],
      special: true, limb: 'body' },
    cap_h: { motion: 'dp', btn: H, name: 'Капелюх-батут (сильний)',
      startup: 5, active: 11, recovery: 28, box: [-10, 110, 95, 260],
      dmg: 100, hitstun: 20, blockstun: 16, push: 600, guard: 'mid',
      invuln: [0, 9], rise: [200, 1900], launch: [300, 1800],
      special: true, limb: 'body' },
  },
};

export const BZYK: FighterDef = {
  id: 'bzyk',
  name: 'Бзик',
  tagline: "Чотирирукий кур'єр, вічно запізнюється",
  health: 1000,
  half_w: 30,
  height: 160,
  crouch_h: 95,
  walk_f: 480,
  walk_b: 360,
  jump_vy: 1950,
  jump_vx: 480,
  gravity: 95,
  specials: ['screw_h', 'screw_l', 'parcel_h', 'parcel_l', 'rush_h', 'rush_l'],
  commands: [
    { dir: 'fwd', btn: L, move: 'sting' },
    { dir: 'back', btn: L, move: 'swat' },
  ],
  combos: [
    { name: 'Чотири руки', moves: ['5L', 'jab2', 'jab3', 'jab4'] },
    { name: 'Жало під ребро', moves: ['sting', 'knee', 'wingkick'] },
    { name: 'Розпишіться тут', moves: ['swat', 'stamp'] },
  ],
  // Bzyk packs the opponent into a parcel and stamps it.
  finisher: { name: 'Доставлено', seq: [6, 5, 6, 2], btn: H },
  moves: {
    '5L': { startup: 3, active: 2, recovery: 6, box: [15, 100, 85, 125],
      dmg: 20, hitstun: 12, blockstun: 8, push: 600, guard: 'mid',
      follow: [{ btn: L, to: 'jab2' }],
      chain: ['2L', '5H'], cancel: true, limb: 'arm' },
    // String «Чотири руки»: L, L, L, H — one jab per arm, the fourth sends them flying.
    jab2: { startup: 3, active: 2, recovery: 7, box: [15, 95, 90, 125],
      dmg: 18, hitstun: 13, blockstun: 8, push: 450, guard: 'mid',
      follow: [{ btn: L, to: 'jab3' }], cancel: true, limb: 'arm' },
    jab3: { startup: 3, active: 2, recovery: 7, box: [15, 105, 90, 135],
      dmg: 18, hitstun: 13, blockstun: 8, push: 450, guard: 'mid',
      follow: [{ btn: H, to: 'jab4' }], cancel: true, limb: 'arm' },
    jab4: { startup: 7, active: 3, recovery: 18, box: [15, 95, 115, 135],
      dmg: 50, hitstun: 18, blockstun: 12, push: 1300, guard: 'mid',
      knockdown: true, limb: 'arm' },
    // String «Жало під ребро»: →L, ↓L, H — a stinger lunge, a low knee, a wing-powered kick up.
    sting: { startup: 8, active: 3, recovery: 13, box: [20, 80, 130, 110], dash: 500,
      dmg: 35, hitstun: 16, blockstun: 10, push: 600, guard: 'mid',
      follow: [{ btn: L, dir: 'down', to: 'knee' }], limb: 'body' },
    knee: { startup: 4, active: 3, recovery: 9, box: [15, 0, 100, 28],
      dmg: 25, hitstun: 16, blockstun: 9, push: 450, guard: 'low',
      follow: [{ btn: H, to: 'wingkick' }], cancel: true, limb: 'leg' },
    wingkick: { startup: 8, active: 4, recovery: 20, box: [10, 50, 110, 170],
      dmg: 55, hitstun: 20, blockstun: 13, push: 800, guard: 'mid',
      launch: [250, 1600], limb: 'leg' },
    // String «Розпишіться тут»: ←L, H — a swat from above with a clipboard (block standing!), then a big stamp.
    swat: { startup: 13, active: 3, recovery: 14, box: [15, 70, 110, 190],
      dmg: 45, hitstun: 19, blockstun: 12, push: 600, guard: 'high',
      follow: [{ btn: H, to: 'stamp' }], cancel: true, limb: 'arm' },
    stamp: { startup: 9, active: 4, recovery: 20, box: [15, 40, 120, 140],
      dmg: 60, hitstun: 20, blockstun: 14, push: 1200, guard: 'mid',
      knockdown: true, limb: 'arm' },
    '5H': { startup: 9, active: 3, recovery: 20, box: [20, 85, 125, 120],
      dmg: 60, hitstun: 17, blockstun: 12, push: 900, guard: 'mid',
      chain: [], cancel: true, limb: 'leg' },
    '2L': { startup: 4, active: 2, recovery: 6, box: [15, 0, 90, 26],
      dmg: 20, hitstun: 11, blockstun: 7, push: 550, guard: 'low',
      chain: ['2L', '5L', '2H'], cancel: true, limb: 'leg' },
    '2H': { startup: 7, active: 4, recovery: 18, box: [10, 0, 125, 30],
      dmg: 60, hitstun: 20, blockstun: 12, push: 900, guard: 'low',
      knockdown: true, chain: [], cancel: true, limb: 'leg' },
    jL: { startup: 3, active: 8, recovery: 3, box: [10, 40, 80, 90],
      dmg: 28, hitstun: 13, blockstun: 9, push: 500, guard: 'high', limb: 'arm' },
    jH: { startup: 5, active: 7, recovery: 5, box: [0, 0, 100, 55],
      dmg: 60, hitstun: 17, blockstun: 12, push: 600, guard: 'high', limb: 'leg' },
    rush_l: { motion: 'qcf', btn: L, name: 'Термінова доставка',
      startup: 6, active: 10, recovery: 18, box: [0, 60, 85, 140], dash: 1500, invuln: [1, 15],
      dmg: 60, hitstun: 18, blockstun: 8, push: 1000, guard: 'mid',
      knockdown: true, special: true, limb: 'body' },
    rush_h: { motion: 'qcf', btn: H, name: 'Термінова доставка (експрес)',
      startup: 8, active: 12, recovery: 24, box: [0, 60, 90, 140], dash: 1800, invuln: [1, 16],
      dmg: 80, hitstun: 20, blockstun: 10, push: 1300, guard: 'mid',
      knockdown: true, special: true, limb: 'body' },
    parcel_l: { motion: 'qcb', btn: L, name: 'Посилка',
      startup: 12, active: 1, recovery: 28, box: null,
      dmg: 50, hitstun: 17, blockstun: 12, push: 800, guard: 'mid',
      proj: { x: 60, y: 100, w: 24, h: 20, vx: 700, life: 120,
        dmg: 50, hitstun: 17, blockstun: 12, push: 800, guard: 'mid' },
      special: true, limb: 'arm' },
    parcel_h: { motion: 'qcb', btn: H, name: 'Посилка (важка)',
      startup: 16, active: 1, recovery: 32, box: null,
      dmg: 70, hitstun: 18, blockstun: 14, push: 1100, guard: 'mid',
      proj: { x: 60, y: 100, w: 30, h: 26, vx: 500, life: 150,
        dmg: 70, hitstun: 18, blockstun: 14, push: 1100, guard: 'mid', knockdown: true },
      special: true, limb: 'arm' },
    screw_l: { motion: 'dp', btn: L, name: 'Дзиж-штопор',
      startup: 3, active: 10, recovery: 20, box: [0, 70, 80, 200],
      dmg: 75, hitstun: 20, blockstun: 14, push: 600, guard: 'mid',
      invuln: [0, 5], rise: [250, 1900], launch: [300, 1500],
      special: true, limb: 'body' },
    screw_h: { motion: 'dp', btn: H, name: 'Дзиж-штопор (сильний)',
      startup: 4, active: 12, recovery: 26, box: [0, 70, 85, 220],
      dmg: 95, hitstun: 20, blockstun: 16, push: 600, guard: 'mid',
      invuln: [0, 8], rise: [350, 2300], launch: [300, 1900],
      special: true, limb: 'body' },
  },
};

export const ALL: Readonly<Record<string, FighterDef>> = { glorp: GLORP, zix: ZIX, fungo: FUNGO, bzyk: BZYK };
export const ORDER = ['glorp', 'zix', 'fungo', 'bzyk'] as const;
export type FighterId = (typeof ORDER)[number];

export function getDef(id: string): FighterDef {
  const d = ALL[id];
  if (!d) throw new Error(`unknown fighter ${id}`);
  return d;
}
