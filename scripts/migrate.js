// Optional manual migration runner: "npm run migrate" (the server also migrates on every start).
import { initPool, migrate, waitForDatabase, pool } from '../server/db.js';
import { config } from '../server/config.js';
if (!config.databaseUrl) { console.error('DATABASE_URL is not set'); process.exit(1); }
initPool();
await waitForDatabase(5);
await migrate();
console.log('Migrations complete');
await pool.end();
