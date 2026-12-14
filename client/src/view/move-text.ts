// Text for the move list, built from the move data, so the list never goes out of date.
// No Phaser here (tested in Vitest).
import { H } from '../sim/input-bits.ts';
import type { CmdDir, FighterDef } from '../sim/fighter-defs.ts';
import type { MotionName } from '../sim/motion.ts';
import { comboSteps } from '../sim/combos.ts';

export interface MoveRow {
  name: string;
  input: string;
}

export interface MoveSection {
  title: string;
  rows: MoveRow[];
}

/** Light / heavy as shown to players. */
export const BTN_LABEL = { L: 'Л', H: 'С' } as const;

const MOTION_ARROWS: Record<MotionName, string> = { qcf: '↓↘→', qcb: '↓↙←', dp: '→↓↘' };
const DIR_ARROW: Record<CmdDir, string> = { fwd: '→', back: '←', down: '↓' };

const NUMPAD_ARROW: Record<number, string> = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 6: '→', 7: '↖', 8: '↑', 9: '↗' };

/** «↓↓→ С»: neutral (5) between repeated directions is left out. */
export function finisherInput(def: FighterDef): string {
  const f = def.finisher;
  return `${f.seq.filter((d) => d !== 5).map((d) => NUMPAD_ARROW[d]).join('')} ${btnLabel(f.btn)}`;
}

const btnLabel = (btn: number) => (btn === H ? BTN_LABEL.H : BTN_LABEL.L);

/** Combo strings, specials and throws of one fighter (directions for facing right). */
export function moveList(def: FighterDef): MoveSection[] {
  const combos = def.combos.map((c) => ({
    name: c.name,
    input: comboSteps(def, c).map((s) => (s.dir ? DIR_ARROW[s.dir] : '') + btnLabel(s.btn)).join(', '),
  }));
  // One row per special: the light and heavy versions share a motion.
  const specials: MoveRow[] = [];
  const seen = new Set<string>();
  for (const id of def.specials) {
    const m = def.moves[id];
    if (!m.motion || seen.has(m.motion)) continue;
    seen.add(m.motion);
    const pair = def.specials.map((s) => def.moves[s]).filter((x) => x.motion === m.motion);
    const light = pair.find((x) => x.btn !== H) ?? m;
    const btns = pair.length > 1 ? `${BTN_LABEL.L} / ${BTN_LABEL.H}` : btnLabel(m.btn ?? 0);
    specials.push({ name: (light.name ?? id).replace(/ \(.*\)$/, ''), input: `${MOTION_ARROWS[m.motion]} ${btns}` });
  }
  return [
    { title: 'Комбо', rows: combos },
    { title: 'Спецприйоми', rows: specials },
    { title: 'Кидки', rows: [{ name: 'Кидок / кидок назад', input: `впритул →${BTN_LABEL.H} / ←${BTN_LABEL.H}` }] },
    { title: 'Добивання (коли «ДОБИВАЙ!»)', rows: [{ name: def.finisher.name, input: finisherInput(def) }] },
  ];
}
