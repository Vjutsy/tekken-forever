// Room bookkeeping, independent of the network layer so it is easy to test.
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode, type ErrorReason, type Slot } from '../../shared/src/protocol.ts';

export { CODE_ALPHABET, CODE_LENGTH, normalizeCode };

export interface Room<P> {
  code: string;
  players: P[];
  createdAt: number;
}

export interface RegistryOptions {
  /** returns [0, 1), injectable for tests */
  random?: () => number;
  /** ms clock, injectable for tests */
  now?: () => number;
  /** how long a room may wait for a second player */
  waitingTtlMs?: number;
  maxRooms?: number;
}

export type JoinResult = { code: string; slot: Slot; error?: undefined } | { error: ErrorReason };

export class RoomRegistry<P = unknown> {
  readonly random: () => number;
  readonly now: () => number;
  readonly waitingTtlMs: number;
  readonly maxRooms: number;
  readonly rooms = new Map<string, Room<P>>();

  constructor({ random = Math.random, now = Date.now, waitingTtlMs = 10 * 60_000, maxRooms = 5000 }: RegistryOptions = {}) {
    this.random = random;
    this.now = now;
    this.waitingTtlMs = waitingTtlMs;
    this.maxRooms = maxRooms;
  }

  private newCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) {
        code += CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('could not allocate a room code');
  }

  /** Creates a room with `player` as host. */
  create(player: P): JoinResult {
    if (this.rooms.size >= this.maxRooms) return { error: 'server_full' };
    const code = this.newCode();
    this.rooms.set(code, { code, players: [player], createdAt: this.now() });
    return { code, slot: 0 };
  }

  /** Adds `player` to an existing room. */
  join(rawCode: unknown, player: P): JoinResult {
    const code = normalizeCode(rawCode);
    if (!code) return { error: 'bad_code' };
    const room = this.rooms.get(code);
    if (!room) return { error: 'not_found' };
    if (room.players.length >= 2) return { error: 'full' };
    if (room.players.includes(player)) return { error: 'already_in_room' };
    room.players.push(player);
    return { code, slot: 1 };
  }

  /** The other player in the same room, or null. */
  peerOf(code: string, player: P): P | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    return room.players.find((p) => p !== player) ?? null;
  }

  /** Removes `player`; deletes the room when empty. Returns the remaining peer, if any. */
  leave(code: string, player: P): P | null {
    const room = this.rooms.get(code);
    if (!room) return null;
    room.players = room.players.filter((p) => p !== player);
    if (room.players.length === 0) {
      this.rooms.delete(code);
      return null;
    }
    return room.players[0];
  }

  /** Deletes rooms that waited too long for a second player. Returns their host players. */
  sweep(): P[] {
    const expired: P[] = [];
    const cutoff = this.now() - this.waitingTtlMs;
    for (const [code, room] of this.rooms) {
      if (room.players.length < 2 && room.createdAt < cutoff) {
        this.rooms.delete(code);
        expired.push(...room.players);
      }
    }
    return expired;
  }
}
