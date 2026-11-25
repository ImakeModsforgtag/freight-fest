import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export let pool = null;
export const dbState = { ok: false, lastError: null };

function wantsSsl(url) {
  if (config.databaseSsl === 'true') return true;
  if (config.databaseSsl === 'false') return false;
  // Render INTERNAL urls (host like dpg-xxxx-a) do not need SSL. EXTERNAL urls (*.render.com) do.
  return /\.render\.com|sslmode=require/i.test(url);
}

export function initPool() {
  const url = config.databaseUrl;
  pool = new pg.Pool({
    connectionString: url,
    ssl: wantsSsl(url) ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  pool.on('error', (err) => {
    dbState.ok = false;
    dbState.lastError = err.message;
    console.error('[db] idle client error:', err.message);
  });
  return pool;
}

export async function q(text, params) {
  try {
    const r = await pool.query(text, params);
    dbState.ok = true;
    return r;
  } catch (err) {
    if (/ECONNREFUSED|ETIMEDOUT|terminat|Connection/i.test(err.message)) {
      dbState.ok = false;
      dbState.lastError = err.message;
    }
    throw err;
  }
}

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function waitForDatabase(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      dbState.ok = true;
      return;
    } catch (err) {
      dbState.lastError = err.message;
      console.warn(`[db] not ready (attempt ${i}/${attempts}): ${err.message}`);
      await new Promise((r) => setTimeout(r, Math.min(2000 * i, 10000)));
    }
  }
  throw new Error('Database unavailable after retries: ' + dbState.lastError);
}

// Simple ordered SQL migrations stored in server/migrations/NNN_name.sql.
// Each migration runs once inside a transaction; an advisory lock prevents two
// instances from migrating at the same time.
export async function migrate() {
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(724001)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(dir, f), 'utf8');
      console.log('[db] applying migration', f);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${f} failed: ${err.message}`);
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(724001)').catch(() => {});
    client.release();
  }
}
