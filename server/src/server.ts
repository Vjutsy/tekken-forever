// WebSocket lobby + signaling server. Message types live in shared/src/protocol.ts.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomRegistry } from './rooms.ts';
import {
  MAX_MESSAGE_BYTES, PROTOCOL_VERSION,
  type ClientMessage, type HealthResponse, type ServerMessage,
} from '../../shared/src/protocol.ts';

export { MAX_MESSAGE_BYTES, PROTOCOL_VERSION };

/** A connected player: the socket plus our bookkeeping. */
interface Player extends WebSocket {
  room: string | null;
  isAlive: boolean;
}

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

export interface ServerOptions {
  /** 0 = random free port */
  port?: number;
  host?: string;
  /** empty = allow any (dev) */
  allowedOrigins?: string[];
  sweepMs?: number;
  registry?: RoomRegistry<Player>;
  /** folder with the built game (client/dist) to serve over HTTP; none = lobby only */
  staticDir?: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2',
};

/** Serves a file from `root`, never outside it. Returns false if not found. */
async function serveStatic(root: string, urlPath: string, res: http.ServerResponse): Promise<boolean> {
  let path: string;
  try {
    path = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return false;
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) return false;
  try {
    const body = await readFile(file);
    const immutable = file.includes(`${sep}assets${sep}`);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(body);
    return true;
  } catch {
    return false;
  }
}

export interface RunningServer {
  server: http.Server;
  wss: WebSocketServer;
  registry: RoomRegistry<Player>;
  port: number;
  close(): Promise<void>;
}

export function startServer({
  port = 8080,
  host = '0.0.0.0',
  allowedOrigins = [],
  sweepMs = 30_000,
  registry = new RoomRegistry<Player>(),
  staticDir,
}: ServerOptions = {}): Promise<RunningServer> {
  const root = staticDir ? resolve(staticDir) : null;
  const server = http.createServer(async (req, res) => {
    if (req.url === '/health') {
      const body: HealthResponse = { ok: true, rooms: registry.rooms.size, protocol: PROTOCOL_VERSION };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
      return;
    }
    if (root && req.method === 'GET' && (await serveStatic(root, req.url ?? '/', res))) return;
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Tekken Forever lobby. Connect with WebSocket.\n');
  });

  const wss = new WebSocketServer({
    server,
    maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: ({ origin }: { origin: string }) => allowedOrigins.length === 0 || allowedOrigins.includes(origin),
  });

  wss.on('connection', (socket: WebSocket) => {
    const ws = socket as Player;
    ws.room = null;
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    // Oversized or malformed frames: ws closes the socket itself; just don't crash.
    ws.on('error', () => {});

    ws.on('message', (raw, isBinary) => {
      if (isBinary) return send(ws, { t: 'error', reason: 'binary_not_supported' });
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send(ws, { t: 'error', reason: 'bad_json' });
      }
      if (!msg || typeof msg.t !== 'string') return send(ws, { t: 'error', reason: 'bad_message' });

      switch (msg.t) {
        case 'create': {
          if (ws.room) return send(ws, { t: 'error', reason: 'already_in_room' });
          const r = registry.create(ws);
          if (r.error) return send(ws, { t: 'error', reason: r.error });
          ws.room = r.code;
          return send(ws, { t: 'created', code: r.code, slot: r.slot });
        }
        case 'join': {
          if (ws.room) return send(ws, { t: 'error', reason: 'already_in_room' });
          const r = registry.join(msg.code, ws);
          if (r.error) return send(ws, { t: 'error', reason: r.error });
          ws.room = r.code;
          send(ws, { t: 'joined', code: r.code, slot: r.slot });
          const hostWs = registry.peerOf(r.code, ws);
          if (hostWs) send(hostWs, { t: 'peer_joined' });
          return;
        }
        case 'signal':
        case 'relay': {
          if (!ws.room) return send(ws, { t: 'error', reason: 'not_in_room' });
          const peer = registry.peerOf(ws.room, ws);
          if (!peer) return send(ws, { t: 'error', reason: 'no_peer' });
          return send(peer, { t: msg.t, data: msg.data });
        }
        case 'leave':
          return leave(ws);
        case 'ping':
          return send(ws, { t: 'pong', id: msg.id });
        default:
          return send(ws, { t: 'error', reason: 'unknown_type' });
      }
    });

    ws.on('close', () => leave(ws));
  });

  function leave(ws: Player): void {
    if (!ws.room) return;
    const peer = registry.leave(ws.room, ws);
    ws.room = null;
    if (peer) send(peer, { t: 'peer_left' });
  }

  // Drop dead connections and rooms nobody joined.
  const timer = setInterval(() => {
    for (const client of wss.clients) {
      const ws = client as Player;
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
    for (const ws of registry.sweep()) {
      send(ws, { t: 'error', reason: 'room_expired' });
      ws.room = null;
    }
  }, sweepMs);
  timer.unref();

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      resolve({
        server,
        wss,
        registry,
        port: (server.address() as AddressInfo).port,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(timer);
            for (const ws of wss.clients) ws.terminate();
            wss.close(() => server.close(() => done()));
          }),
      });
    });
  });
}
