import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../src/server.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
let base = '';

before(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wc-static-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'), '<!doctype html><title>game</title>');
  await writeFile(join(dir, 'assets', 'app.js'), 'console.log(1)');
  srv = await startServer({ port: 0, host: '127.0.0.1', staticDir: dir });
  base = `http://127.0.0.1:${srv.port}`;
});

after(async () => {
  await srv.close();
});

test('serves the game: index and assets', async () => {
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /text\/html/);
  assert.match(await r.text(), /game/);
  const js = await fetch(`${base}/assets/app.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('cache-control') ?? '', /immutable/);
});

test('never serves files outside the folder', async () => {
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/assets/../../package.json']) {
    const r = await fetch(`${base}${p}`);
    assert.equal(r.status, 404, p);
  }
});

test('health still works', async () => {
  const r = await fetch(`${base}/health`);
  assert.equal(r.status, 200);
});
