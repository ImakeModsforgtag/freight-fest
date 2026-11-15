// FREIGHT FEST server entry point (Render Web Service).
// Serves the game client and the Socket.IO multiplayer backend from the same domain.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { Server } from 'socket.io';
import { config, validateConfig } from './config.js';
import { initPool, pool, migrate, waitForDatabase, dbState, q } from './db.js';
import * as store from './store.js';
import * as hub from './hub.js';
import { authRouter } from './auth.js';
import { attachRpc } from './rpc.js';
import { RoomManager } from './game/manager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const startedAt = Date.now();

const problems = validateConfig();
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '16kb' }));

// The page uses one inline <script type="importmap">; allow exactly that script by hash.
const indexHtml = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
const importMap = indexHtml.match(/<script type="importmap">([\s\S]*?)<\/script>/);
const importMapHash = importMap ? crypto.createHash('sha256').update(importMap[1]).digest('base64') : '';
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'sha256-${importMapHash}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: mediastream:",
  "connect-src 'self' ws: wss:",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'xr-spatial-tracking=(self), microphone=(self), camera=()');
  if (config.isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});

app.get('/health', async (req, res) => {
  let db = false;
  if (pool) {
    try { await pool.query('SELECT 1'); db = true; } catch { db = false; }
  }
  const totals = manager ? manager.totals() : { rooms: 0, players: 0 };
  res.status(db && problems.length === 0 ? 200 : 503).json({
    status: db && problems.length === 0 ? 'ok' : 'degraded', db, version: VERSION,
    uptime: Math.round((Date.now() - startedAt) / 1000), ...totals, problems,
  });
});

app.get('/api/status', (req, res) => {
  res.json({ ok: problems.length === 0 && dbState.ok, problems, db: dbState.ok, version: VERSION, timezone: config.timezone });
});

// Static files: three.js from node_modules, shared game data, and the client.
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules', 'three'), { maxAge: '7d', immutable: true }));
app.use('/shared', express.static(path.join(ROOT, 'shared'), { maxAge: 0 }));
app.use(express.static(PUBLIC, { maxAge: 0, extensions: ['html'] }));

let manager = null;
const server = http.createServer(app);

async function start() {
  if (problems.length) {
    console.error('\n[freight-fest] CONFIGURATION PROBLEMS:\n - ' + problems.join('\n - ') + '\n');
  }
  if (!config.databaseUrl) {
    // Still serve the page so players see a clear message instead of a dead link.
    app.use('/api', (req, res) => res.status(503).json({ ok: false, error: 'Server is not configured: DATABASE_URL is missing.' }));
    server.listen(config.port, config.host, () => console.log(`[freight-fest] listening on ${config.host}:${config.port} (NO DATABASE)`));
    return;
  }

  initPool();
  await waitForDatabase();
  await migrate();
  await store.seedItems();
  console.log('[db] ready');

  let secret = config.sessionSecret;
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    console.warn('[freight-fest] SESSION_SECRET not set: using a random one (logins reset on restart). Set it in production.');
  }
  const PgStore = connectPgSimple(session);
  const sessionMiddleware = session({
    store: new PgStore({ pool, tableName: 'user_sessions', createTableIfMissing: false, pruneSessionInterval: 60 * 15 }),
    name: 'ff.sid',
    secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 30 * 24 * 3600 * 1000 },
  });
  app.use('/api', sessionMiddleware, authRouter());

  manager = new RoomManager();
  await manager.loadSettings();
  manager.start();

  const io = new Server(server, {
    pingInterval: 20000,
    pingTimeout: 25000,
    maxHttpBufferSize: 64 * 1024,
    serveClient: true,
  });
  hub.setIo(io);
  io.engine.use(sessionMiddleware);

  io.on('connection', async (socket) => {
    const pid = socket.request.session?.playerId;
    if (pid == null) {
      socket.emit('fatal', { error: 'not_logged_in' });
      return socket.disconnect(true);
    }
    let row, role;
    try {
      row = await store.getRow(pid);
      if (!row) {
        socket.emit('fatal', { error: 'not_logged_in' });
        return socket.disconnect(true);
      }
      if (row.banned_until && new Date(row.banned_until) > new Date()) {
        socket.emit('fatal', { error: 'banned', message: `Banned until ${new Date(row.banned_until).toUTCString()}. Reason: ${row.ban_reason || 'not given'}` });
        return socket.disconnect(true);
      }
      role = await store.getRole(pid);
      await store.ensureStaffGrants(pid, role);
    } catch (err) {
      console.error('[connect]', err.message);
      socket.emit('fatal', { error: 'database', message: 'The game database is unavailable. Please try again in a minute.' });
      return socket.disconnect(true);
    }

    const existing = hub.online.get(pid);
    if (existing && existing.socket && existing.socket !== socket && existing.socket.connected) {
      existing.socket.emit('fatal', { error: 'session_replaced', message: 'You logged in somewhere else.' });
      existing.socket.disconnect(true);
    }
    const o = existing || { id: pid, roomCode: null };
    o.socket = socket;
    o.displayName = row.display_name;
    o.username = row.username;
    o.role = role;
    o.level = row.level;
    o.title = row.title;
    o.mutedUntil = row.muted_until;
    o.equipped = await store.sanitizeEquipped(pid, role);
    o.achSet = new Set(await store.achievements(pid));
    hub.online.set(pid, o);
    q('UPDATE players SET last_seen = now() WHERE id = $1', [pid]).catch(() => {});

    attachRpc(socket, o, manager);
    const resumed = manager.resume(o);
    socket.emit('hello', {
      profile: await store.profile(pid),
      serverTime: Date.now(),
      timezone: config.timezone,
      motd: manager.settings.motd,
      resumed,
    });

    socket.on('disconnect', () => {
      if (hub.online.get(pid) !== o || o.socket !== socket) return;
      manager.onDisconnect(o);
      if (!o.roomCode) hub.online.delete(pid);
    });
  });

  server.listen(config.port, config.host, () => {
    console.log(`[freight-fest] v${VERSION} listening on ${config.host}:${config.port} (${config.isProd ? 'production' : 'development'})`);
  });
}

function shutdown(sig) {
  console.log(`[freight-fest] ${sig} received, shutting down`);
  manager?.stop();
  hub.io()?.close();
  server.close(() => {
    pool?.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 8000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch((err) => {
  console.error('[freight-fest] failed to start:', err);
  // Keep serving a clear error so the Render URL explains what is wrong.
  app.use('/api', (req, res) => res.status(503).json({ ok: false, error: 'Server failed to start: ' + err.message }));
  if (!server.listening) server.listen(config.port, config.host);
});
