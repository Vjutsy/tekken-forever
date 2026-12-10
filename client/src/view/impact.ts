// Game feel for hits: screen shake, a white flash and a short slow motion on the KO.
// View only: it reads sim events and never writes to the sim. Floats are fine here.
import type { SimEvent } from '../sim/match-sim.ts';

/** How hard each kind of event shakes the screen: [pixels, frames]. */
export const SHAKE = {
  heavy: [5, 8],
  land: [3, 6],
  ko: [12, 22],
} as const;
/** Sim frames that run in slow motion after a KO (offline only), and how slow (1 / n speed). */
export const KO_SLOW_FRAMES = 45;
export const KO_SLOW_RATE = 3;
/** Frames the white KO flash takes to fade. */
export const FLASH_FRAMES = 12;

/** Pure state for the effects; the match scene applies it to the camera. */
export class Impact {
  private amp = 0;
  private len = 1;
  private t = 0;
  /** sim frames of slow motion left */
  slow = 0;
  /** 0..1, white flash over the arena */
  flash = 0;

  constructor(private readonly slowMotion = true) {}

  addEvent(e: SimEvent): void {
    switch (e.type) {
      case 'hit':
        if (e.heavy) this.kick(...SHAKE.heavy);
        break;
      case 'land_hard':
        this.kick(...SHAKE.land);
        break;
      case 'ko':
        this.kick(...SHAKE.ko);
        this.flash = 1;
        if (this.slowMotion) this.slow = KO_SLOW_FRAMES;
        break;
    }
  }

  /** Starts a shake unless a stronger one is still running. */
  kick(px: number, frames: number): void {
    if (this.t > 0 && this.amp * (this.t / this.len) >= px) return;
    this.amp = px;
    this.len = frames;
    this.t = frames;
  }

  /** Called once per sim frame. */
  tick(): void {
    this.t = Math.max(0, this.t - 1);
    this.slow = Math.max(0, this.slow - 1);
    this.flash = Math.max(0, this.flash - 1 / FLASH_FRAMES);
  }

  /** Camera offset in pixels for this moment; fades out linearly. */
  offset(time: number): { x: number; y: number } {
    if (this.t === 0) return { x: 0, y: 0 };
    const a = this.amp * (this.t / this.len);
    return { x: Math.round(Math.sin(time * 1.9) * a), y: Math.round(Math.cos(time * 2.7) * a * 0.6) };
  }

  /** Real milliseconds one sim frame takes right now. */
  stepMs(base: number): number {
    return this.slow > 0 ? base * KO_SLOW_RATE : base;
  }
}
