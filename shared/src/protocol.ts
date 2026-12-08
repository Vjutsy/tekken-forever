// Lobby + signaling protocol shared by the game client and the Node server.
// One JSON object per WebSocket message; field `t` is the type.
// Erasable TypeScript only (no enums), so Node can run this file directly.

export const PROTOCOL_VERSION = 1;
export const MAX_MESSAGE_BYTES = 8 * 1024;

/** No 0/O, 1/I/L: codes are read aloud and typed on phones. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

/** Uppercases and validates a room code typed by a player. Returns null if invalid. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== CODE_LENGTH) return null;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** Player slot in a room: 0 = host (player 1), 1 = guest (player 2). */
export type Slot = 0 | 1;

export type ClientMessage =
  | { t: 'create' }
  | { t: 'join'; code: string }
  /** forwarded to the peer (WebRTC offer/answer/ICE) */
  | { t: 'signal'; data: unknown }
  /** forwarded to the peer (fallback input path when WebRTC fails) */
  | { t: 'relay'; data: unknown }
  | { t: 'leave' }
  | { t: 'ping'; id: number };

export type ErrorReason =
  | 'bad_json' | 'bad_message' | 'unknown_type' | 'binary_not_supported'
  | 'already_in_room' | 'not_in_room' | 'no_peer'
  | 'bad_code' | 'not_found' | 'full' | 'server_full' | 'room_expired';

export type ServerMessage =
  | { t: 'created'; code: string; slot: Slot }
  | { t: 'joined'; code: string; slot: Slot }
  /** sent to the host when someone joins */
  | { t: 'peer_joined' }
  | { t: 'signal'; data: unknown }
  | { t: 'relay'; data: unknown }
  | { t: 'peer_left' }
  | { t: 'pong'; id: number }
  | { t: 'error'; reason: ErrorReason };

export interface HealthResponse {
  ok: true;
  rooms: number;
  protocol: number;
}
