import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../src/server.ts';

let srv;
let url;

before(async () => {
  srv = await startServer({ port: 0, host: '127.0.0.1' });
  url = `ws://127.0.0.1:${srv.port}`;
});

after(async () => {
  await srv.close();
});

/** Connects and returns a client with a promise-based `next()` for incoming messages. */
async function connect() {
  const ws = new WebSocket(url);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const w = waiters.shift();
    if (w) w(msg);
    else inbox.push(msg);
  });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  return {
    ws,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    next: () => (inbox.length ? Promise.resolve(inbox.shift()) : new Promise((res) => waiters.push(res))),
    close: () => ws.close(),
  };
}

test('health endpoint', async () => {
  const res = await fetch(`http://127.0.0.1:${srv.port}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
});

test('create, join, signal both ways, peer_left', async () => {
  const host = await connect();
  host.send({ t: 'create' });
  const created = await host.next();
  assert.equal(created.t, 'created');
  assert.equal(created.slot, 0);

  const guest = await connect();
  guest.send({ t: 'join', code: created.code.toLowerCase() });
  assert.deepEqual(await guest.next(), { t: 'joined', code: created.code, slot: 1 });
  assert.deepEqual(await host.next(), { t: 'peer_joined' });

  host.send({ t: 'signal', data: { type: 'offer', sdp: 'x' } });
  assert.deepEqual(await guest.next(), { t: 'signal', data: { type: 'offer', sdp: 'x' } });
  guest.send({ t: 'relay', data: [1, 2, 3] });
  assert.deepEqual(await host.next(), { t: 'relay', data: [1, 2, 3] });

  guest.close();
  assert.deepEqual(await host.next(), { t: 'peer_left' });
  host.close();
});

test('errors: unknown room, full room, junk', async () => {
  const a = await connect();
  a.send({ t: 'join', code: 'ZZZZZ' });
  assert.deepEqual(await a.next(), { t: 'error', reason: 'not_found' });
  a.send('not json');
  assert.deepEqual(await a.next(), { t: 'error', reason: 'bad_json' });
  a.send({ t: 'signal', data: 1 });
  assert.deepEqual(await a.next(), { t: 'error', reason: 'not_in_room' });
  a.send({ t: 'wat' });
  assert.deepEqual(await a.next(), { t: 'error', reason: 'unknown_type' });

  a.send({ t: 'create' });
  const { code } = await a.next();
  const b = await connect();
  b.send({ t: 'join', code });
  await b.next();
  const c = await connect();
  c.send({ t: 'join', code });
  assert.deepEqual(await c.next(), { t: 'error', reason: 'full' });
  for (const x of [a, b, c]) x.close();
});

test('ping/pong', async () => {
  const a = await connect();
  a.send({ t: 'ping', id: 7 });
  assert.deepEqual(await a.next(), { t: 'pong', id: 7 });
  a.close();
});

test('oversized messages close the connection', async () => {
  const a = await connect();
  const closed = new Promise((res) => a.ws.once('close', (code) => res(code)));
  a.send({ t: 'relay', data: 'x'.repeat(20_000) });
  assert.equal(await closed, 1009);
});
