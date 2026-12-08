import { describe, expect, it } from 'vitest';
import { MatchSim, hashState, type SimState } from '../src/sim/match-sim.ts';
import { RollbackSession, type InputPacket } from '../src/net/rollback.ts';
import { lcgInputs } from './helpers.ts';
import { Rng } from '../src/sim/rng.ts';

/** A fake network: packets arrive after `lat` ± `jitter` ticks, some get lost. */
class Wire {
  private q: { at: number; to: number; p: InputPacket }[] = [];
  t = 0;
  constructor(private lat: number, private jitter: number, private loss: number, private rng: Rng) {}
  send(to: number, p: InputPacket): void {
    if (this.rng.int(0, 99) < this.loss) return;
    const at = this.t + this.lat + this.rng.int(0, this.jitter);
    this.q.push({ at, to, p: { s: p.s, bits: p.bits.slice(), ack: p.ack } });
  }
  deliver(sessions: RollbackSession<SimState>[]): void {
    const due = this.q.filter((m) => m.at <= this.t);
    this.q = this.q.filter((m) => m.at > this.t);
    for (const m of due) sessions[m.to].receive(m.p);
  }
}

function playOnline(frames: number, lat: number, jitter: number, loss: number, seed: number) {
  const sims = [new MatchSim('glorp', 'zix'), new MatchSim('glorp', 'zix')];
  const ses = [new RollbackSession(sims[0], 0, { delay: 2 }), new RollbackSession(sims[1], 1, { delay: 2 })];
  const ins = [lcgInputs(seed, frames + 50), lcgInputs(seed + 1, frames + 50)];
  const wire = new Wire(lat, jitter, loss, new Rng(seed));
  // A second, slower clock for player 2 now and then, like a real device.
  let guard = 0;
  while ((ses[0].frame < frames || ses[1].frame < frames) && guard++ < frames * 20) {
    wire.t += 1;
    wire.deliver(ses);
    for (let i = 0; i < 2; i++) {
      if (ses[i].frame >= frames) {
        wire.send(1 - i, ses[i].packet());
        continue;
      }
      if (i === 1 && wire.t % 7 === 0) continue; // hiccup
      const p = ses[i].advance(ins[i][ses[i].frame]);
      if (p) wire.send(1 - i, p);
    }
  }
  // Let the last inputs arrive, then apply the final corrections.
  for (let k = 0; k < 200; k++) {
    wire.t += 1;
    wire.deliver(ses);
    for (let i = 0; i < 2; i++) wire.send(1 - i, ses[i].packet());
  }
  ses.forEach((s) => s.flush());
  // Reference: one sim fed the true inputs of both players.
  const ref = new MatchSim('glorp', 'zix');
  for (let f = 0; f < frames; f++) ref.step(ses[0].localInput(f), ses[1].localInput(f));
  return { sims, ses, ref };
}

describe('rollback netcode', () => {
  it('no latency (with hiccups): both sides match the reference', () => {
    const { sims, ses, ref } = playOnline(600, 0, 0, 0, 3);
    expect(sims[0].checksum()).toBe(ref.checksum());
    expect(sims[1].checksum()).toBe(ref.checksum());
  });

  it('latency + jitter + packet loss: both sides still end identical', () => {
    for (const seed of [1, 2, 3]) {
      const { sims, ses, ref } = playOnline(1500, 4, 5, 15, seed);
      expect(ses[0].frame).toBe(1500);
      expect(ses[1].frame).toBe(1500);
      expect(sims[0].checksum()).toBe(ref.checksum());
      expect(sims[1].checksum()).toBe(ref.checksum());
      expect(ses[0].rollbacks + ses[1].rollbacks).toBeGreaterThan(0);
      expect(Math.max(ses[0].maxRollback, ses[1].maxRollback)).toBeLessThanOrEqual(ses[0].maxPrediction + 1);
    }
  });

  it('confirmed hashes agree on both sides', () => {
    const { ses } = playOnline(300, 3, 2, 0, 5);
    // after the flush everything up to frame 300 is confirmed on both sides
    const a = ses[0].confirmedHash(hashState);
    const b = ses[1].confirmedHash(hashState);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
  });

  it('stalls instead of running too far ahead of a silent peer', () => {
    const s = new RollbackSession(new MatchSim(), 0, { delay: 2, maxPrediction: 8 });
    for (let i = 0; i < 50; i++) s.advance(0);
    expect(s.frame).toBe(2 + 8);
    expect(s.stalled).toBe(true);
  });

  it('packets carry only unacked inputs', () => {
    const s = new RollbackSession(new MatchSim(), 0, { delay: 2 });
    for (let i = 0; i < 5; i++) s.advance(i);
    let p = s.packet();
    expect(p.s).toBe(0);
    expect(p.bits).toEqual([0, 0, 0, 1, 2, 3, 4]);
    s.receive({ s: 2, bits: [], ack: 4 });
    p = s.packet();
    expect(p.s).toBe(5);
  });
});
