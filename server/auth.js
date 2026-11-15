// Account registration / login over HTTPS. Passwords are hashed with bcrypt.
// The session cookie (httpOnly, secure in production) is shared with Socket.IO.
import express from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import * as store from './store.js';
import * as hub from './hub.js';

// Used to keep login timing similar whether or not the username exists.
const DUMMY_HASH = bcrypt.hashSync('freight-fest-dummy-password', 10);

export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
export const DISPLAY_RE = /^[A-Za-z0-9_ .'-]{3,20}$/;

export function cleanDisplayName(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

export function authRouter() {
  const r = express.Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: 'Too many attempts. Please wait a few minutes and try again.' },
  });

  const requireJson = (req, res, next) => {
    if (!req.is('application/json')) return res.status(415).json({ ok: false, error: 'JSON required' });
    next();
  };

  r.post('/register', limiter, requireJson, async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      const displayName = cleanDisplayName(req.body?.displayName || username);
      if (!USERNAME_RE.test(username)) return res.status(400).json({ ok: false, error: 'Username must be 3 to 16 letters, numbers or underscores.' });
      if (password.length < 6 || password.length > 72) return res.status(400).json({ ok: false, error: 'Password must be 6 to 72 characters.' });
      if (!DISPLAY_RE.test(displayName)) return res.status(400).json({ ok: false, error: 'Display name must be 3 to 20 characters (letters, numbers, spaces, _ . \' -).' });
      const hash = await bcrypt.hash(password, 10);
      const id = await store.createPlayer(username, displayName, hash);
      const role = await store.getRole(id);
      store.logActivity('register', id, null, { username });
      req.session.regenerate((err) => {
        if (err) return res.status(500).json({ ok: false, error: 'Session error' });
        req.session.playerId = id;
        res.json({ ok: true, player: { id, username, displayName, role } });
      });
    } catch (err) {
      if (err.userMessage) return res.status(400).json({ ok: false, error: err.userMessage });
      console.error('[register]', err);
      res.status(503).json({ ok: false, error: 'The game database is unavailable right now. Please try again shortly.' });
    }
  });

  r.post('/login', limiter, requireJson, async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      const row = await store.findByUsername(username);
      const okPw = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);
      if (!row || !okPw) return res.status(401).json({ ok: false, error: 'Wrong username or password.' });
      if (row.banned_until && new Date(row.banned_until) > new Date()) {
        return res.status(403).json({ ok: false, error: `This account is banned until ${new Date(row.banned_until).toUTCString()}. Reason: ${row.ban_reason || 'not given'}` });
      }
      const role = await store.getRole(row.id);
      req.session.regenerate((err) => {
        if (err) return res.status(500).json({ ok: false, error: 'Session error' });
        req.session.playerId = row.id;
        res.json({ ok: true, player: { id: row.id, username: row.username, displayName: row.display_name, role } });
      });
    } catch (err) {
      console.error('[login]', err);
      res.status(503).json({ ok: false, error: 'The game database is unavailable right now. Please try again shortly.' });
    }
  });

  r.post('/logout', (req, res) => {
    const id = req.session?.playerId;
    req.session.destroy(() => {
      if (id != null) {
        const o = hub.online.get(id);
        if (o?.socket) o.socket.disconnect(true);
      }
      res.json({ ok: true });
    });
  });

  r.get('/me', async (req, res) => {
    const id = req.session?.playerId;
    if (id == null) return res.status(401).json({ ok: false });
    try {
      const row = await store.getRow(id);
      if (!row) return res.status(401).json({ ok: false });
      const role = await store.getRole(id);
      res.json({ ok: true, player: { id: row.id, username: row.username, displayName: row.display_name, role } });
    } catch {
      res.status(503).json({ ok: false, error: 'Database unavailable' });
    }
  });

  return r;
}
