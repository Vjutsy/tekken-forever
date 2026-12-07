// WebSocket lobby + signaling server.
//
// Protocol: one JSON object per message, field `t` is the type.
//   client -> server
//     {t:"create"}                       make a room, you are player 1 (slot 0)
//     {t:"join", code}                   join a room, you are player 2 (slot 1)
//     {t:"signal", data}                 forwarded to the peer (WebRTC offer/answer/ICE)
//     {t:"relay", data}                  forwarded to the peer (fallback input path)
//     {t:"leave"}
//     {t:"ping", id}
//   server -> client
//     {t:"created", code, slot}
//     {t:"joined", code, slot}
//     {t:"peer_joined"}                  sent to the host when someone joins
//     {t:"signal", data} / {t:"relay", data}
//     {t:"peer_left"}
//     {t:"pong", id}
//     {t:"error", reason}

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { RoomRegistry } from './rooms.js';

export const MAX_MESSAGE_BYTES = 8 * 1024;
export const PROTOCOL_VERSION = 1;

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

/**
 * Starts the server. Returns {server, wss, registry, close(), port}.
 * @param {object} [opts]
 * @param {number} [opts.port] 0 = random free port
 * @param {string} [opts.host]
 * @param {string[]} [opts.allowedOrigins] empty = allow any (dev)
 * @param {number} [opts.sweepMs]
 * @param {RoomRegistry} [opts.registry]
 */
export function startServer({ port = 8080, host = '0.0.0.0', allowedOrigins = [], sweepMs = 30_000, registry = new RoomRegistry() } = {}) {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: registry.rooms.size, protocol: PROTOCOL_VERSION }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Weirdo Clash lobby. Connect with WebSocket.\n');
  });

  const wss = new WebSocketServer({
    server,
    maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: ({ origin }) => allowedOrigins.length === 0 || allowedOrigins.includes(origin),
  });

  wss.on('connection', (ws) => {
    ws.room = null;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    // Oversized or malformed frames: ws closes the socket itself; just don't crash.
    ws.on('error', () => {});

    ws.on('message', (raw, isBinary) => {
      if (isBinary) return send(ws, { t: 'error', reason: 'binary_not_supported' });
      let msg;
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
          const host = registry.peerOf(r.code, ws);
          if (host) send(host, { t: 'peer_joined' });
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

  function leave(ws) {
    if (!ws.room) return;
    const peer = registry.leave(ws.room, ws);
    ws.room = null;
    if (peer) send(peer, { t: 'peer_left' });
  }

  // Drop dead connections and rooms nobody joined.
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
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
        port: server.address().port,
        close: () => new Promise((done) => {
          clearInterval(timer);
          for (const ws of wss.clients) ws.terminate();
          wss.close(() => server.close(() => done()));
        }),
      });
    });
  });
}
