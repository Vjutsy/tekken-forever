// Renders the built game in headless Chrome and saves screenshots for visual checks.
// Usage: npm run build && node tools/screenshots.ts [outDir]
// Needs Chrome/Chromium; set CHROME=/path/to/chrome if it is not at the default path.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const dist = resolve(import.meta.dirname, '../dist');
const out = resolve(process.argv[2] ?? '/tmp/shots');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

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
await browser.close();
server.close();
console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no page errors');
console.log(`screenshots in ${out}`);
