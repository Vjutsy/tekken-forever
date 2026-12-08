// Tracks which physical keys are held (KeyboardEvent.code, so layouts such as
// Ukrainian ЙЦУКЕН still map WASD to the same keys).
export class KeyState {
  private down = new Set<string>();
  private listeners: Array<(code: string) => void> = [];

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) for (const l of this.listeners) l(e.code);
      this.down.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  any(codes: readonly string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  /** Fires once per physical press. Returns an unsubscribe function. */
  onPress(fn: (code: string) => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }
}

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F1', 'F2']);

let shared: KeyState | null = null;
export function keys(): KeyState {
  shared ??= new KeyState();
  return shared;
}
