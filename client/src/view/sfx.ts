// Cartoon sound effects, synthesized with Web Audio (no sound files, nothing borrowed).
// Browsers only allow audio after a tap or key press, so the context starts on the first one.
import type { SimEvent } from '../sim/match-sim.ts';

type Wave = OscillatorType;

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('wc-muted') === '1';
    } catch {
      /* storage may be blocked */
    }
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.ensure();
      void this.ctx?.resume();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    try {
      localStorage.setItem('wc-muted', m ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 0.5;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return this.ctx;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /** A pitched blip that slides from f0 to f1. */
  private tone(f0: number, f1: number, dur: number, wave: Wave = 'square', vol = 0.5, delay = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A burst of filtered noise (punches, whooshes). */
  private noise(dur: number, freq: number, q: number, vol = 0.6, delay = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // ---------------------------------------------------------------- named sounds

  hit(heavy: boolean): void {
    this.noise(heavy ? 0.22 : 0.12, heavy ? 500 : 1200, 1.2, heavy ? 0.9 : 0.6);
    this.tone(heavy ? 180 : 320, heavy ? 50 : 120, heavy ? 0.2 : 0.1, 'triangle', 0.6);
  }
  block(): void {
    this.tone(900, 700, 0.07, 'square', 0.25);
    this.noise(0.06, 3000, 3, 0.3);
  }
  whoosh(): void {
    this.noise(0.12, 1800, 0.8, 0.25);
  }
  boing(): void {
    this.tone(220, 660, 0.18, 'sine', 0.5);
  }
  zap(): void {
    this.tone(1400, 300, 0.18, 'sawtooth', 0.25);
  }
  ko(): void {
    this.tone(400, 60, 0.7, 'sawtooth', 0.4);
    this.noise(0.4, 300, 1, 0.7);
  }
  bell(): void {
    this.tone(880, 860, 0.5, 'sine', 0.4);
    this.tone(1320, 1300, 0.4, 'sine', 0.2);
  }
  fanfare(): void {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.18, 'square', 0.25, i * 0.12));
  }
  click(): void {
    this.tone(700, 500, 0.05, 'square', 0.2);
  }
  good(): void {
    this.tone(660, 990, 0.1, 'square', 0.25);
  }
  bad(): void {
    this.tone(200, 120, 0.25, 'square', 0.3);
  }
  done(): void {
    [784, 988, 1175].forEach((f, i) => this.tone(f, f, 0.12, 'square', 0.25, i * 0.08));
  }

  /** Plays what a fight event sounds like. */
  event(e: SimEvent): void {
    switch (e.type) {
      case 'hit': return this.hit(e.heavy);
      case 'block': return this.block();
      case 'move': return this.whoosh();
      case 'teleport': return this.zap();
      case 'projectile': return this.zap();
      case 'throw': return this.boing();
      case 'tech': return this.block();
      case 'ko': return this.ko();
      case 'finish_him': return this.bell();
      case 'finisher_start': return this.zap();
      case 'finisher': return this.fanfare();
      case 'fight': return this.bell();
      case 'round_start': return this.bell();
      case 'match_end': return this.fanfare();
    }
  }
}

export const sfx = new Sfx();
