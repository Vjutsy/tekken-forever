// Rollback netcode for a 2-player deterministic game (GGPO-style, simplified).
//
// Every frame each side:
//   1. records its own input for frame (now + delay) and sends it to the peer,
//   2. predicts the peer's missing inputs by repeating the last known one,
//   3. when a real peer input arrives that differs from the prediction, loads the
//      saved state of that frame and re-simulates up to now.
// The sim must be deterministic and save/load everything (see CLAUDE.md).
// No DOM, no clocks: the caller decides when to tick, so this is unit-testable.

export interface RollbackGame<S> {
  step(in0: number, in1: number): void;
  saveState(): S;
  loadState(s: S): void;
  checksum(): number;
}

/** What goes over the wire: the sender's inputs for frames start .. start+bits.length-1. */
export interface InputPacket {
  /** first frame in `bits` */
  s: number;
  bits: number[];
  /** highest peer frame the sender has received (lets the peer drop old inputs) */
  ack: number;
}

export interface RollbackOptions {
  /** frames of input delay: hides small latency without rollbacks */
  delay?: number;
  /** don't run further than this ahead of the last confirmed peer frame */
  maxPrediction?: number;
  /** inputs per packet are re-sent until acked, at most this many */
  maxResend?: number;
}

export class RollbackSession<S> {
  readonly delay: number;
  readonly maxPrediction: number;
  readonly maxResend: number;
  /** next frame to simulate (frames 0..frame-1 are done) */
  frame = 0;
  /** stats for the HUD / tests */
  rollbacks = 0;
  maxRollback = 0;

  private readonly local: number[] = [];
  private readonly remote: number[] = [];
  /** remote inputs we used for each simulated frame (prediction or real) */
  private readonly used: number[] = [];
  /** saved state at the START of each frame, kept while not confirmed */
  private readonly states = new Map<number, S>();
  /** first frame not yet received from the peer */
  private remoteNext = 0;
  /** first frame of ours the peer has not acked */
  private peerAck = 0;
  /** earliest frame whose remote input turned out different from what we used */
  private dirty = -1;

  constructor(
    private readonly game: RollbackGame<S>,
    /** 0 if we are player 1, 1 if we are player 2 */
    readonly me: number,
    opts: RollbackOptions = {},
  ) {
    this.delay = opts.delay ?? 2;
    this.maxPrediction = opts.maxPrediction ?? 8;
    this.maxResend = opts.maxResend ?? 30;
    // The first `delay` frames have no input from anybody.
    for (let f = 0; f < this.delay; f++) {
      this.local[f] = 0;
      this.remote[f] = 0;
    }
    this.remoteNext = this.delay;
  }

  /** Last frame confirmed by both sides. */
  get confirmed(): number {
    return Math.min(this.remoteNext, this.frame) - 1;
  }

  /** True when we are too far ahead of the peer and must wait (frame is skipped). */
  get stalled(): boolean {
    return this.frame - this.remoteNext >= this.maxPrediction;
  }

  /** How many frames we run ahead of the peer's confirmed input. */
  get lead(): number {
    return this.frame - this.remoteNext;
  }

  /** Feeds a packet from the peer. */
  receive(p: InputPacket): void {
    this.peerAck = Math.max(this.peerAck, p.ack + 1);
    for (let i = 0; i < p.bits.length; i++) {
      const f = p.s + i;
      if (f < this.remoteNext) continue; // already have it
      if (f > this.remoteNext) break; // gap: wait for a resend
      this.remote[f] = p.bits[i];
      this.remoteNext = f + 1;
      if (f < this.frame && this.used[f] !== p.bits[i] && (this.dirty < 0 || f < this.dirty)) this.dirty = f;
    }
  }

  /**
   * Advances one frame with our current input. Returns the packet to send to the
   * peer, or null when stalled (waiting for the peer; nothing advanced).
   */
  advance(input: number): InputPacket | null {
    this.rollbackIfNeeded();
    if (this.stalled) return this.packet();
    this.local[this.frame + this.delay] = input;
    this.simulate(this.frame);
    this.frame += 1;
    this.prune();
    return this.packet();
  }

  /**
   * Hash of the newest state that both sides know for sure (start of frame f),
   * for desync checks. Null while a correction is pending.
   */
  confirmedHash(hash: (s: S) => number): { f: number; c: number } | null {
    const f = this.confirmed + 1;
    const c = this.hashAt(f, hash);
    return c === null ? null : { f, c };
  }

  /** Hash of the state at the start of frame f, if f is confirmed and still kept. */
  hashAt(f: number, hash: (s: S) => number): number | null {
    if (this.dirty >= 0 || f > this.confirmed + 1) return null;
    const s = f === this.frame ? this.game.saveState() : this.states.get(f);
    return s === undefined ? null : hash(s);
  }

  /** Applies a pending rollback now (normally done at the start of advance()). */
  flush(): void {
    this.rollbackIfNeeded();
  }

  /** Our input for frame f (tests, replays). */
  localInput(f: number): number {
    return this.local[f] ?? 0;
  }

  /** Packet with all our inputs the peer has not acked yet. */
  packet(): InputPacket {
    const end = this.frame + this.delay; // exclusive: highest recorded local frame + 1
    const s = Math.max(this.peerAck, end - this.maxResend, 0);
    return { s, bits: this.local.slice(s, end), ack: this.remoteNext - 1 };
  }

  private remoteFor(f: number): number {
    if (f < this.remoteNext) return this.remote[f];
    // prediction: repeat the last known input
    return this.remoteNext > 0 ? this.remote[this.remoteNext - 1] : 0;
  }

  private simulate(f: number): void {
    this.states.set(f, this.game.saveState());
    const r = this.remoteFor(f);
    this.used[f] = r;
    const l = this.local[f] ?? 0;
    if (this.me === 0) this.game.step(l, r);
    else this.game.step(r, l);
  }

  private rollbackIfNeeded(): void {
    if (this.dirty < 0) return;
    const from = this.dirty;
    this.dirty = -1;
    const s = this.states.get(from);
    if (s === undefined) throw new Error(`rollback: no saved state for frame ${from}`);
    this.game.loadState(s);
    const depth = this.frame - from;
    this.rollbacks += 1;
    this.maxRollback = Math.max(this.maxRollback, depth);
    for (let f = from; f < this.frame; f++) this.simulate(f);
  }

  /** Drops states and inputs nobody can roll back to anymore. */
  private prune(): void {
    // Keep a second of confirmed history for desync checks.
    const keepFrom = Math.min(this.remoteNext, this.frame) - 1 - 60;
    for (const f of this.states.keys()) if (f < keepFrom) this.states.delete(f);
  }
}
