// End-to-end check of online play: starts the lobby server and the built game,
// opens two browsers, creates a room in one, joins it from the other, plays with
// random keys and checks that both sides stay in sync (no desyncs).
// Usage: npm run build && node client/tools/online-e2e.ts [fight|day] [outDir]
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { startServer } from '../../server/src/server.ts';

const mode = process.argv[2] ?? 'fight';
const out = resolve(process.argv[3] ?? '/tmp/online');
const dist = resolve(import.meta.dirname, '../dist');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };

const lobby = await startServer({ port: 0, host: '127.0.0.1' });
const web = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  try {
    const body = await readFile(join(dist, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
await new Promise((r) => web.once('listening', r));
const port = (web.address() as { port: number }).port;
const url = `http://localhost:${port}/?server=ws://127.0.0.1:${lobby.port}`;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors: string[] = [];
async function open(name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.goto(url);
  await page.waitForTimeout(1200);
  return page;
}
const scenes = (p: Page) => p.evaluate(() => window.__game?.scene.getScenes(true).map((s) => s.scene.key).join(','));
async function waitScene(p: Page, key: string, ms = 120000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await scenes(p))?.includes(key)) return;
    await p.waitForTimeout(250);
  }
  throw new Error(`${key} did not start (now: ${await scenes(p)})`);
}
const KEYS = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyJ', 'KeyK'];
async function mash(p: Page, ms: number, seed: number): Promise<void> {
  const t0 = Date.now();
  let s = seed;
  while (Date.now() - t0 < ms) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const key = KEYS[s % KEYS.length];
    await p.keyboard.down(key);
    await p.waitForTimeout(30 + (s % 90));
    await p.keyboard.up(key);
  }
}

const a = await open('A');
const b = await open('B');
if (mode === 'fight') await a.mouse.click(495, 560); // "Тільки бій"
await a.keyboard.press('Digit3');
await b.keyboard.press('Digit3');
await a.waitForTimeout(600);
await a.mouse.click(640, 300); // Створити кімнату
let code = '';
for (let i = 0; i < 40 && code.length !== 5; i++) {
  await a.waitForTimeout(250);
  code = await a.evaluate(() => {
    const s = window.__game?.scene.getScene('lobby') as unknown as { codeTxt?: { text: string } };
    return (s?.codeTxt?.text ?? '').trim();
  });
}
console.log('room code', code);
await a.screenshot({ path: join(out, '1-host-code.png') });
await b.mouse.click(640, 410); // Увійти за кодом
await b.waitForTimeout(300);
for (const ch of code) await b.keyboard.press(/\d/.test(ch) ? `Digit${ch}` : `Key${ch}`);
await b.screenshot({ path: join(out, '2-guest-typed.png') });
await b.keyboard.press('Enter');

if (mode === 'day') {
  await waitScene(a, 'schedule');
  await waitScene(b, 'schedule');
  await a.waitForTimeout(800);
  await a.keyboard.press('KeyD');
  await a.keyboard.press('KeyJ'); // host proposes 9:00
  await a.waitForTimeout(800);
  await b.screenshot({ path: join(out, '3-guest-sees-proposal.png') });
  await b.keyboard.press('KeyK'); // guest accepts
  await waitScene(a, 'chores');
  await waitScene(b, 'chores');
  await a.waitForTimeout(2500);
  await Promise.all([mash(a, 5000, 1), mash(b, 5000, 2)]);
  await a.screenshot({ path: join(out, '4-host-chores.png') });
  await b.screenshot({ path: join(out, '4-guest-chores.png') });
  await waitScene(a, 'match', 180000);
  await waitScene(b, 'match', 180000);
} else {
  await waitScene(a, 'match');
  await waitScene(b, 'match');
}
await a.waitForTimeout(1500);
await Promise.all([mash(a, 12000, 3), mash(b, 12000, 4)]);
await a.screenshot({ path: join(out, '5-host-fight.png') });
await b.screenshot({ path: join(out, '5-guest-fight.png') });
await a.waitForTimeout(2500);
const stats = async (p: Page) => p.evaluate(() => {
  const s = window.__game?.scene.getScene('match') as unknown as { netStats?: unknown };
  return s?.netStats;
});
const sa = (await stats(a)) as { desyncs: number; checks: number } | null;
const sb = (await stats(b)) as { desyncs: number; checks: number } | null;
console.log('host', JSON.stringify(sa));
console.log('guest', JSON.stringify(sb));
await browser.close();
web.close();
await lobby.close();
console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no page errors');
const ok = !!sa && !!sb && sa.desyncs === 0 && sb.desyncs === 0 && sa.checks + sb.checks > 0 && errors.length === 0;
console.log(ok ? 'ONLINE OK' : 'ONLINE FAILED');
process.exit(ok ? 0 : 1);
