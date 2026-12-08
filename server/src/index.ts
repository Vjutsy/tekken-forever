import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 8080);
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const { port: actual } = await startServer({ port, allowedOrigins });
console.log(`Weirdo Clash lobby listening on :${actual}` +
  (allowedOrigins.length ? ` (origins: ${allowedOrigins.join(', ')})` : ' (any origin)'));
