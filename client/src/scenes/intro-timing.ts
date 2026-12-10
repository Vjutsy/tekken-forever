// Timing of the chore intro card (tutorial, then 3-2-1). Pure logic, no Phaser, so it is tested.
//
// `t` counts down from the intro length to 0; at `go` the 3-2-1 countdown starts.
// Offline, the card waits for every human on this device to press a key: a first-time
// player gets as long as they need to read it. Everyone ready skips straight to 3-2-1.
// Online both devices keep the fixed length, so the chores start together.

export interface IntroState {
  t: number;
  go: number;
  ready: readonly boolean[];
  /** a person plays on this device (not only CPUs) */
  human: boolean;
  online: boolean;
}

/** True while the card holds on its last tutorial frame, waiting for a key press. */
export function introWaiting(s: IntroState): boolean {
  return !s.online && s.human && !s.ready.every(Boolean) && s.t <= s.go + 1;
}

/** The next value of `t`. */
export function introNext(s: IntroState): number {
  if (!s.online && s.human && s.ready.every(Boolean) && s.t > s.go) return s.go;
  if (introWaiting(s)) return s.go + 1;
  return s.t - 1;
}
