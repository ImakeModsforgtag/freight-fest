// "npm run local": run Freight Fest on your own PC with a private, embedded PostgreSQL
// database stored in the .localdb folder. No PostgreSQL install needed.
// This is ONLY for local testing. The real online game runs on Render (see README.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.LOCAL_DB_DIR || path.join(root, '.localdb');
const port = Number(process.env.LOCAL_DB_PORT || 54329);
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'freightfest', password: 'freightfest', port, persistent: true });

const firstRun = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));
if (firstRun) {
  console.log('[local] creating a local database in .localdb (first run only)...');
  await pg.initialise();
}
await pg.start();
if (firstRun) await pg.createDatabase('freightfest');

process.env.DATABASE_URL = `postgres://freightfest:freightfest@127.0.0.1:${port}/freightfest`;
process.env.DATABASE_SSL = 'false';
process.env.SESSION_SECRET ||= 'local-development-secret-not-for-production';
process.env.PORT ||= '3000';

const stop = async () => { try { await pg.stop(); } catch {} process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
await import('../server/index.js');
setTimeout(() => console.log(`\n[local] Freight Fest is running. Open http://localhost:${process.env.PORT} in your browser. Press Ctrl+C to stop.\n`), 4000);
