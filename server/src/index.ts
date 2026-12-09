import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 8080);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// STATIC_DIR=../client/dist also serves the game itself, so one host runs everything.
const staticDir = process.env.STATIC_DIR || undefined;
const { port: actual } = await startServer({ port, allowedOrigins, staticDir });
if (staticDir) console.log(`Serving the game from ${staticDir}`);
console.log(`Tekken Forever lobby listening on :${actual}` +
  (allowedOrigins.length ? ` (origins: ${allowedOrigins.join(', ')})` : ' (any origin)'));
