// Start Northwind Tickets: `npm start` (reads .env if present).
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createApp } from './src/app.js';

if (existsSync(new URL('.env', import.meta.url))) process.loadEnvFile(new URL('.env', import.meta.url));
const env = process.env;
const port = Number(env.PORT || 4310);
const host = env.HOST || '127.0.0.1';
const baseURL = env.APP_URL || `http://localhost:${port}`;
const secret = env.BETTER_AUTH_SECRET || randomBytes(32).toString('hex');

const app = await createApp({ env, baseURL, secret, databasePath: env.DATABASE_PATH });
await app.listen(port, host);
console.log(`Northwind Tickets is running at ${baseURL} (mail: ${app.mail.kind}, sms: ${app.sms.kind})`);
if (!env.BETTER_AUTH_SECRET) console.log('BETTER_AUTH_SECRET is not set, so sessions end when the server stops.');

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await app.close().catch(() => {});
    process.exit(0);
  });
}
