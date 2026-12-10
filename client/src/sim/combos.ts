// Helpers for combo strings: which inputs a string takes, as data.
// Used by the move list, the CPU and tests. Pure: no Phaser, no DOM.
import { DOWN, H, L, fromNumpad } from './input-bits.ts';
import type { CmdDir, ComboString, FighterDef } from './fighter-defs.ts';

/** One button press of a string, with the direction held for it. */
export interface ComboStep {
  dir?: CmdDir;
  btn: number;
}

/** The inputs of a combo string, step by step. Throws if the string is not reachable in the move data. */
export function comboSteps(def: FighterDef, combo: ComboString): ComboStep[] {
  const [first, ...rest] = combo.moves;
  const steps: ComboStep[] = [];
  const cmd = def.commands.find((c) => c.move === first);
  if (cmd) steps.push({ dir: cmd.dir, btn: cmd.btn });
  else if (/^[25][LH]$/.test(first)) {
    steps.push({ dir: first[0] === '2' ? 'down' : undefined, btn: first[1] === 'H' ? H : L });
  } else throw new Error(`${def.id}: combo «${combo.name}» starts with ${first}, not a normal or command`);
  let prev = first;
  for (const id of rest) {
    const f = def.moves[prev]?.follow?.find((x) => x.to === id);
    if (!f) throw new Error(`${def.id}: combo «${combo.name}»: ${prev} has no follow-up to ${id}`);
    steps.push({ dir: f.dir, btn: f.btn });
    prev = id;
  }
  return steps;
}

/** Raw direction bits for a step direction, for a fighter facing `facing`. */
export function dirBits(dir: CmdDir | undefined, facing: number): number {
  if (dir === 'fwd') return fromNumpad(6, facing);
  if (dir === 'back') return fromNumpad(4, facing);
  if (dir === 'down') return DOWN;
  return 0;
}
