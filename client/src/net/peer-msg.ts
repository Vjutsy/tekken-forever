// Messages between the two game clients. The server only relays them
// (ClientMessage 'relay' → ServerMessage 'relay'), so it never needs to change.
import type { InputPacket } from './rollback.ts';
import type { ChoreTime } from '../sim/chores.ts';

// `g` is the game's seed: messages from an earlier game (late packets after a
// rematch) are dropped by comparing it.
export type PeerMsg =
  /** first thing each side sends: who I play */
  | { k: 'hello'; char: string }
  /** host → guest: start a day or a fight */
  | { k: 'start'; c1: string; c2: string; seed: number; day: boolean }
  /** schedule action: propose / accept / counter */
  | { k: 'sch'; g: number; a: 'p' | 'a' | 'c'; slot: number }
  /** chores: live progress (0..1000) and, at the end, the final time */
  | { k: 'chore'; g: number; i: number; prog: number; done?: boolean; t?: ChoreTime }
  /** fight inputs */
  | { k: 'in'; g: number; p: InputPacket }
  /** checksum of a confirmed frame, to detect desyncs */
  | { k: 'sum'; g: number; f: number; c: number };

export function isPeerMsg(x: unknown): x is PeerMsg {
  return !!x && typeof x === 'object' && typeof (x as { k?: unknown }).k === 'string';
}
