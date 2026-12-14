// Renders the built game in headless Chrome and saves screenshots for visual checks.
// Usage: npm run build && node tools/screenshots.ts [outDir]
// Needs Chrome/Chromium; set CHROME=/path/to/chrome if it is not at the default path.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const dist = resolve(import.meta.dirname, '../dist');
const out = resolve(process.argv[2] ?? '/tmp/shots');
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
};

const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  try {
    const body = await readFile(join(dist, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const port = (server.address() as { port: number }).port;

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(`http://localhost:${port}/`);
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'menu.png') });

await page.goto(`http://localhost:${port}/?demo=1&touch=1&rage=1000,400`);
for (const t of [1500, 3000, 3000, 4000]) {
  await page.waitForTimeout(t);
  await page.screenshot({ path: join(out, `match-${Date.now()}.png`) });
}
// The whole day with CPUs: chores → summary → fight.
await page.goto(`http://localhost:${port}/?demo=1&day=1&seed=7`);
const active = () => page.evaluate(() => window.__game?.scene.getScenes(true).map((x) => x.scene.key).join(','));
const waitFor = async (key: string, ms = 60000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await active())?.includes(key)) return;
    await page.waitForTimeout(200);
  }
  throw new Error(`scene ${key} did not start`);
};
await waitFor('chores');
const phase = () => page.evaluate(() => {
  const s = window.__game?.scene.getScene('chores') as unknown as { phase?: string; t?: number } | undefined;
  return `${s?.phase}:${s?.t}`;
});
/** Waits for the chores scene's phase, with its timer t passing `ok` (intro counts down). */
const waitPhase = async (want: string, ok: (t: number) => boolean = () => true, ms = 60000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const [p, t] = (await phase()).split(':');
    if (p === want && ok(Number(t))) return;
    await page.waitForTimeout(50);
  }
  throw new Error(`phase ${want} did not come`);
};
// the quarrel before the chores, then each chore's tutorial card and countdown
await page.waitForTimeout(1100);
await page.screenshot({ path: join(out, 'day-2a-faceoff.png') });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'day-2b-faceoff.png') });
for (let k = 0; k < 3; k++) {
  await waitPhase('intro', (t) => t < 360);
  await page.screenshot({ path: join(out, k === 0 ? 'day-3-chore-intro.png' : `day-4-tutorial-${k}.png`) });
  if (k === 0) {
    await waitPhase('intro', (t) => t < 120);
    await page.screenshot({ path: join(out, 'day-3b-countdown.png') });
  }
  await waitPhase('play');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, `day-4-chore-${k}.png`) });
}
const t0 = Date.now();
while (Date.now() - t0 < 60000) {
  const sum = await page.evaluate(() => {
    const s = window.__game?.scene.getScene('chores') as unknown as { phase?: string } | undefined;
    return s?.phase;
  });
  if (sum === 'summary') break;
  await page.waitForTimeout(300);
}
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'day-5-summary.png') });
await waitFor('match');
await page.waitForTimeout(1600);
await page.screenshot({ path: join(out, 'day-6-fight.png') });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'day-7-fight.png') });

await browser.close();
server.close();
console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no page errors');
console.log(`screenshots in ${out}`);
