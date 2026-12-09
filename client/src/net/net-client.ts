// One WebSocket to the lobby server, shared by the lobby, schedule, chores and match scenes.
import type { ClientMessage, ServerMessage, Slot } from '../../../shared/src/protocol.ts';
import { isPeerMsg, type PeerMsg } from './peer-msg.ts';

/** ws(s)://… of the lobby server: ?server=… , then the build setting, then same host :8080. */
export function serverUrl(): string {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const secure = location.protocol === 'https:';
  // Dev (vite on :5173) talks to the lobby on :8080; in production the lobby serves the game itself.
  if (location.port === '5173' || !location.host) return `ws://${location.hostname || 'localhost'}:8080`;
  return `${secure ? 'wss' : 'ws'}://${location.host}`;
}

type Listener = (m: ServerMessage) => void;
/** Return true when the message was used; unused ones wait for the next scene. */
type PeerListener = (m: PeerMsg) => boolean;

export class NetClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private peerListeners = new Set<PeerListener>();
  /** peer messages that arrived while no scene was listening (scene switch) */
  private backlog: PeerMsg[] = [];
  code = '';
  slot: Slot = 0;
  connected = false;
  peerHere = false;

  connect(url = serverUrl()): Promise<void> {
    this.close();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('timeout')), 70_000); // free hosts may wake up slowly
      ws.onopen = () => {
        clearTimeout(timer);
        this.connected = true;
        resolve();
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error('connect failed'));
      };
      ws.onclose = () => {
        this.connected = false;
        this.peerHere = false;
        for (const l of this.listeners) l({ t: 'peer_left' });
      };
      ws.onmessage = (e) => {
        let m: ServerMessage;
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m.t === 'created' || m.t === 'joined') {
          this.code = m.code;
          this.slot = m.slot;
          this.peerHere = m.t === 'joined';
        }
        if (m.t === 'peer_joined') this.peerHere = true;
        if (m.t === 'peer_left') this.peerHere = false;
        if (m.t === 'relay' && isPeerMsg(m.data)) {
          let used = false;
          for (const l of this.peerListeners) used = l(m.data) || used;
          if (!used) this.backlog.push(m.data);
          return;
        }
        for (const l of this.listeners) l(m);
      };
    });
  }

  send(m: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  toPeer(m: PeerMsg): void {
    this.send({ t: 'relay', data: m });
  }

  /** Subscribes to server messages; returns unsubscribe. */
  on(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Subscribes to peer messages (replays any backlog first); returns unsubscribe. */
  onPeer(l: PeerListener): () => void {
    this.peerListeners.add(l);
    const old = this.backlog;
    this.backlog = [];
    for (const m of old) if (!l(m)) this.backlog.push(m);
    return () => this.peerListeners.delete(l);
  }

  close(): void {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    this.ws = null;
    this.connected = false;
    this.peerHere = false;
    this.backlog = [];
  }
}

let shared: NetClient | null = null;
export function net(): NetClient {
  shared ??= new NetClient();
  return shared;
}
