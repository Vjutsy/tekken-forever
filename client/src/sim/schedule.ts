// Picking the fight hour. An in-game day has SLOTS hours (0:00, 3:00 … 21:00).
// Players take turns: one proposes an hour, the other accepts or counters with
// another hour. Every counter is a rejection; after MAX_REJECTS the game picks
// a random hour. Deterministic (seeded), no clocks, so it can run on both peers.
import { Rng } from './rng.ts';
import type { FighterDef, HourBuff } from './fighter-defs.ts';
import { div } from './match-sim.ts';

export const SLOTS = 8;
export const SLOT_HOURS = 3;
export const MAX_REJECTS = 3;

export function slotLabel(slot: number): string {
  return `${slot * SLOT_HOURS}:00`;
}

export interface Proposal {
  who: number;
  slot: number;
}

export class Schedule {
  /** whose move it is: the proposer, or the responder when a proposal is open */
  turn: number;
  /** open proposal, or null */
  open: Proposal | null = null;
  rejects = 0;
  /** chosen slot, -1 while haggling */
  slot = -1;
  /** true when no deal was made and the hour was drawn at random */
  random = false;
  readonly history: Proposal[] = [];
  private readonly rng: Rng;

  constructor(seed: number, first = 0) {
    this.rng = new Rng(seed);
    this.turn = first;
  }

  get done(): boolean {
    return this.slot >= 0;
  }

  /** Opens a proposal. Only the player whose turn it is, when nothing is open. */
  propose(who: number, slot: number): boolean {
    if (this.done || this.open || who !== this.turn || !validSlot(slot)) return false;
    this.open = { who, slot };
    this.history.push(this.open);
    this.turn = 1 - who;
    return true;
  }

  accept(who: number): boolean {
    if (this.done || !this.open || who !== this.turn) return false;
    this.slot = this.open.slot;
    this.open = null;
    return true;
  }

  /** Rejects the open proposal and proposes another hour instead. */
  counter(who: number, slot: number): boolean {
    if (this.done || !this.open || who !== this.turn || !validSlot(slot) || slot === this.open.slot) return false;
    this.rejects += 1;
    this.open = null;
    if (this.rejects >= MAX_REJECTS) {
      this.slot = this.rng.int(0, SLOTS - 1);
      this.random = true;
      return true;
    }
    this.turn = who;
    return this.propose(who, slot);
  }
}

function validSlot(slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < SLOTS;
}

/** Rough worth of an hour buff, for the CPU and for hints. */
export function buffValue(b: HourBuff): number {
  return (b.dmg ?? 0) + (b.def ?? 0) + (b.speed ?? 0) + div(b.rage ?? 0, 10);
}

/** How good a slot is for `me` against `op`: my buff minus theirs. */
export function slotScore(me: FighterDef, op: FighterDef, slot: number): number {
  return buffValue(me.hours[slot]) - buffValue(op.hours[slot]);
}

/** The CPU's move in the haggle: propose its best hour, accept anything not worse for it. */
export function cpuScheduleMove(s: Schedule, who: number, me: FighterDef, op: FighterDef): void {
  if (s.done || s.turn !== who) return;
  let best = 0;
  for (let k = 1; k < SLOTS; k++) if (slotScore(me, op, k) > slotScore(me, op, best)) best = k;
  if (!s.open) {
    s.propose(who, best);
    return;
  }
  // Be a bit more agreeable on the last chance, to avoid a random hour.
  const need = s.rejects >= MAX_REJECTS - 1 ? -10 : 0;
  if (slotScore(me, op, s.open.slot) >= need || best === s.open.slot) s.accept(who);
  else s.counter(who, best);
}
