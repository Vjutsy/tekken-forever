// Room bookkeeping, independent of the network layer so it is easy to test.

// No 0/O, 1/I/L: codes are read aloud and typed on phones.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

export function normalizeCode(raw) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== CODE_LENGTH) return null;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
  return code;
}

export class RoomRegistry {
  /**
   * @param {object} opts
   * @param {() => number} [opts.random] returns [0, 1), injectable for tests
   * @param {() => number} [opts.now] ms clock, injectable for tests
   * @param {number} [opts.waitingTtlMs] how long a room may wait for a second player
   * @param {number} [opts.maxRooms]
   */
  constructor({ random = Math.random, now = Date.now, waitingTtlMs = 10 * 60_000, maxRooms = 5000 } = {}) {
    this.random = random;
    this.now = now;
    this.waitingTtlMs = waitingTtlMs;
    this.maxRooms = maxRooms;
    /** @type {Map<string, {code: string, players: any[], createdAt: number}>} */
    this.rooms = new Map();
  }

  _newCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) {
        code += CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('could not allocate a room code');
  }

  /** Creates a room with `player` as host. Returns {code} or {error}. */
  create(player) {
    if (this.rooms.size >= this.maxRooms) return { error: 'server_full' };
    const code = this._newCode();
    this.rooms.set(code, { code, players: [player], createdAt: this.now() });
    return { code, slot: 0 };
  }

  /** Adds `player` to an existing room. Returns {code, slot} or {error}. */
  join(rawCode, player) {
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
  peerOf(code, player) {
    const room = this.rooms.get(code);
    if (!room) return null;
    return room.players.find((p) => p !== player) ?? null;
  }

  /** Removes `player`; deletes the room when empty. Returns the remaining peer, if any. */
  leave(code, player) {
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
  sweep() {
    const expired = [];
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
