// Socket.IO request handlers. Each handler declares the permission it needs; the dispatcher
// checks the player's DATABASE role (cached in hub.online) before running it, rate-limits
// every socket, and never trusts IDs, roles or amounts coming from the client.
import { q } from './db.js';
import * as store from './store.js';
import * as hub from './hub.js';
import { DISPLAY_RE, cleanDisplayName } from './auth.js';
import { config } from './config.js';
import { can, canActOn, rank, ASSIGNABLE_ROLES, isOwner } from '../shared/roles.js';
import { ITEM_MAP, ITEMS, SLOTS } from '../shared/catalog.js';
import { cleanWeapon, WEAPON_PRESETS, WEAPON_EFFECTS } from '../shared/weapons.js';
import { EVENT_TYPES } from './game/events.js';
import { FREDRICK_SPOTS, GARY_REVENGE_SPOTS } from '../shared/world.js';
import { isMuted, markMod } from './game/room.js';
import { localMinutes } from './game/fredrick.js';

const UserError = store.UserError;
const REPORT_CATEGORIES = ['glitches', 'mean', 'harassment', 'inappropriate', 'esp', 'invisibility'];

// Mod Checker scoring: how much each kind of unusual behaviour counts.
const MOD_WEIGHTS = { speed: 1, walls: 2, bounds: 1, hands: 0.25, teleport: 2, restricted: 3, denied: 4, spam: 0.5 };
export function modVerdict(m = {}) {
  const minutes = Math.max(1, (Date.now() - (m.since || Date.now())) / 60000);
  let score = 0;
  for (const [k, w] of Object.entries(MOD_WEIGHTS)) score += (m[k] || 0) * w;
  const perTen = (score / minutes) * 10;
  const verdict = score < 6 || perTen < 4 ? 'CLEAN' : perTen < 15 ? 'SUSPICIOUS' : 'LIKELY MODDED';
  return { score: Math.round(score), perTen: Math.round(perTen * 10) / 10, verdict };
}

const int = (v, min, max, name = 'value') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new UserError(`Invalid ${name}.`);
  return n;
};
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, max);

class Bucket {
  constructor(capacity, perSec) { this.capacity = capacity; this.tokens = capacity; this.perSec = perSec; this.last = Date.now(); }
  take(n = 1) {
    const t = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.perSec);
    this.last = t;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}

export function attachRpc(socket, o, manager) {
  const bucket = new Bucket(25, 8);
  const room = () => manager.roomOf(o);
  const me = () => room()?.players.get(o.id);
  const requireRoom = () => {
    const p = me();
    if (!p) throw new UserError('You are not in a room.');
    return p;
  };
  const getTarget = async (id) => {
    const tid = int(id, 0, 2 ** 31 - 1, 'player id');
    const row = await store.getRow(tid);
    if (!row) throw new UserError('Player not found.');
    const role = await store.getRole(tid);
    return { id: tid, row, role, online: hub.online.get(tid) };
  };
  // Owner only: player ID 0 with the OWNER role (both come from the database), in a room.
  const owner = () => {
    if (!isOwner(o.id, o.role)) throw new UserError('Not authorized.');
    return requireRoom();
  };
  const guardTarget = (t) => {
    if (t.id === o.id) throw new UserError('You cannot do that to yourself.');
    if (!canActOn(o.role, t.role)) throw new UserError('You cannot act on someone with equal or higher rank.');
  };

  const R = {
    // ---------- rooms ----------
    'room:list': { fn: () => ({ rooms: manager.listPublic() }) },
    'room:create': {
      cost: 3,
      fn: (a) => {
        const r = manager.create(o, { name: str(a.name, 24), isPublic: !!a.isPublic, maxPlayers: a.maxPlayers });
        return { state: manager.join(o, r.code) };
      },
    },
    'room:join': { cost: 2, fn: (a) => ({ state: manager.join(o, str(a.code, 8)) }) },
    'room:quick': { cost: 2, fn: () => ({ state: manager.quick(o) }) },
    'room:resume': { fn: () => ({ state: manager.resume(o) }) },
    'room:leave': {
      cost: 2,
      fn: () => {
        manager.leave(o, 'left');
        const r = manager.create(o, { name: `${o.displayName}'s House`, isPublic: false, maxPlayers: 8 });
        return { state: manager.join(o, r.code) };
      },
    },
    'room:players': {
      fn: () => {
        const r = room();
        return { players: r ? [...r.players.values()].map((p) => r.publicPlayer(p)) : [] };
      },
    },

    // ---------- profile / inventory / shop ----------
    'profile:get': { fn: async () => ({ profile: await store.profile(o.id), stats: await store.stats(o.id) }) },
    'profile:setName': {
      cost: 3,
      fn: async (a) => {
        const name = cleanDisplayName(a.name);
        if (!DISPLAY_RE.test(name)) throw new UserError('Display name must be 3 to 20 characters.');
        await q('UPDATE players SET display_name = $2 WHERE id = $1', [o.id, name]);
        o.displayName = name;
        manager.playerChanged(o.id);
        await store.pushProfile(o.id);
        return { name };
      },
    },
    'shop:buy': {
      cost: 2,
      fn: async (a) => {
        const item = ITEM_MAP[str(a.itemId, 40)];
        if (!item) throw new UserError('Unknown item.');
        const isStaffItem = !!item.minRole;
        if (item.source === 'vault') throw new UserError('Vault armor can only be claimed inside the Staff Vault.');
        if (!item.shop && !isStaffItem) throw new UserError('That item cannot be bought.');
        if (item.minRole && rank(o.role) < rank(item.minRole)) throw new UserError('That item is staff-only.');
        if (await store.hasItem(o.id, item.id)) throw new UserError('You already own this.');
        if (item.price > 0) await store.addCoins(o.id, -item.price, 'purchase:' + item.id);
        const granted = await store.grantItem(o.id, item.id, isStaffItem ? 'staff' : 'shop');
        if (!granted && item.price > 0) {
          await store.addCoins(o.id, item.price, 'refund:' + item.id); // lost a race with a duplicate request
          throw new UserError('You already own this.');
        }
        await q('INSERT INTO purchases (player_id, item_id, price) VALUES ($1,$2,$3)', [o.id, item.id, item.price]);
        if (item.price > 0) await store.unlockAchievement(o.id, 'first_purchase');
        await store.pushProfile(o.id);
        return { itemId: item.id };
      },
    },
    'inv:equip': { cost: 1, fn: async (a) => ({ equipped: await manager.equip(o, str(a.itemId, 40)) }) },
    'inv:unequip': {
      cost: 1,
      fn: async (a) => {
        const slot = str(a.slot, 10);
        if (!SLOTS.includes(slot)) throw new UserError('Invalid slot.');
        return { equipped: await manager.unequip(o, slot) };
      },
    },
    'daily:get': { fn: async () => ({ daily: await store.daily(o.id) }) },

    // ---------- friends ----------
    'friends:list': {
      fn: async () => {
        const r = await q(
          `SELECT f.friend_id AS id, f.status, p.display_name AS name, p.level, 'out' AS dir
             FROM friendships f JOIN players p ON p.id = f.friend_id WHERE f.player_id = $1
           UNION ALL
           SELECT f.player_id AS id, f.status, p.display_name AS name, p.level, 'in' AS dir
             FROM friendships f JOIN players p ON p.id = f.player_id
            WHERE f.friend_id = $1 AND f.status = 'pending'`,
          [o.id],
        );
        const friends = [], incoming = [], outgoing = [];
        for (const x of r.rows) {
          const on = hub.online.get(x.id);
          const entry = { id: x.id, name: x.name, level: x.level, online: !!(on && on.socket?.connected) };
          if (x.status === 'accepted' && x.dir === 'out') {
            const fr = manager.roomOf(on);
            friends.push({ ...entry, room: fr ? { code: fr.code, name: fr.name } : null });
          } else if (x.dir === 'in') incoming.push(entry);
          else if (x.status === 'pending') outgoing.push(entry);
        }
        return { friends, incoming, outgoing };
      },
    },
    'friends:search': {
      cost: 2,
      fn: async (a) => {
        const qs = str(a.query, 16).toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (qs.length < 2) return { results: [] };
        const r = await q(
          `SELECT id, username, display_name AS name, level FROM players
            WHERE username_lower LIKE $1 AND id <> $2 ORDER BY username_lower LIMIT 10`,
          [qs + '%', o.id],
        );
        return { results: r.rows };
      },
    },
    'friends:request': {
      cost: 3,
      fn: async (a) => {
        const t = await getTarget(a.id);
        if (t.id === o.id) throw new UserError('You cannot friend yourself.');
        const count = await q(`SELECT count(*)::int AS n FROM friendships WHERE player_id = $1`, [o.id]);
        if (count.rows[0].n >= 150) throw new UserError('Friend list is full.');
        const reverse = await q('SELECT status FROM friendships WHERE player_id = $1 AND friend_id = $2', [t.id, o.id]);
        if (reverse.rowCount) {
          await q(`UPDATE friendships SET status = 'accepted' WHERE player_id = $1 AND friend_id = $2`, [t.id, o.id]);
          await q(`INSERT INTO friendships (player_id, friend_id, status) VALUES ($1,$2,'accepted')
                   ON CONFLICT (player_id, friend_id) DO UPDATE SET status = 'accepted'`, [o.id, t.id]);
          hub.notify(t.id, `${o.displayName} is now your friend.`, 'friend');
          return { status: 'accepted' };
        }
        await q(`INSERT INTO friendships (player_id, friend_id, status) VALUES ($1,$2,'pending') ON CONFLICT DO NOTHING`, [o.id, t.id]);
        hub.toPlayer(t.id, 'friendRequest', { id: o.id, name: o.displayName });
        return { status: 'pending' };
      },
    },
    'friends:accept': {
      fn: async (a) => {
        const t = await getTarget(a.id);
        const r = await q(`UPDATE friendships SET status = 'accepted' WHERE player_id = $1 AND friend_id = $2 AND status = 'pending' RETURNING 1`, [t.id, o.id]);
        if (!r.rowCount) throw new UserError('No pending request from that player.');
        await q(`INSERT INTO friendships (player_id, friend_id, status) VALUES ($1,$2,'accepted')
                 ON CONFLICT (player_id, friend_id) DO UPDATE SET status = 'accepted'`, [o.id, t.id]);
        hub.notify(t.id, `${o.displayName} accepted your friend request.`, 'friend');
        return {};
      },
    },
    'friends:decline': {
      fn: async (a) => {
        const t = await getTarget(a.id);
        await q(`DELETE FROM friendships WHERE player_id = $1 AND friend_id = $2 AND status = 'pending'`, [t.id, o.id]);
        return {};
      },
    },
    'friends:remove': {
      fn: async (a) => {
        const t = await getTarget(a.id);
        await q('DELETE FROM friendships WHERE (player_id = $1 AND friend_id = $2) OR (player_id = $2 AND friend_id = $1)', [o.id, t.id]);
        return {};
      },
    },
    'friends:invite': {
      cost: 3,
      fn: async (a) => {
        const t = await getTarget(a.id);
        const f = await q(`SELECT 1 FROM friendships WHERE player_id = $1 AND friend_id = $2 AND status = 'accepted'`, [o.id, t.id]);
        if (!f.rowCount) throw new UserError('You can only invite friends.');
        const r = room();
        if (!r) throw new UserError('You are not in a room.');
        if (!t.online || !t.online.socket?.connected) throw new UserError('That friend is offline.');
        hub.toPlayer(t.id, 'invite', { fromId: o.id, from: o.displayName, code: r.code, roomName: r.name });
        return {};
      },
    },
    'friends:join': {
      cost: 2,
      fn: async (a) => {
        const t = await getTarget(a.id);
        const f = await q(`SELECT 1 FROM friendships WHERE player_id = $1 AND friend_id = $2 AND status = 'accepted'`, [o.id, t.id]);
        if (!f.rowCount) throw new UserError('That player is not your friend.');
        const fr = manager.roomOf(t.online);
        if (!fr) throw new UserError('Your friend is not in a room.');
        return { state: manager.join(o, fr.code) };
      },
    },

    // ---------- leaderboard / reports ----------
    'leaderboard:get': {
      fn: async () => {
        const r = await q(
          `SELECT p.id, p.display_name AS name, p.level, p.xp, COALESCE(s.role, 'PLAYER') AS role
             FROM players p LEFT JOIN staff_roles s ON s.player_id = p.id
            WHERE p.banned_until IS NULL OR p.banned_until < now()
            ORDER BY p.level DESC, p.xp DESC, p.id ASC LIMIT 30`,
        );
        return { rows: r.rows.map((x, i) => ({ rank: i + 1, id: x.id, name: x.name, level: x.level, xp: Number(x.xp), role: x.role, online: hub.online.has(x.id) })) };
      },
    },
    'report:submit': {
      cost: 4,
      fn: async (a) => {
        const t = await getTarget(a.targetId);
        if (t.id === o.id) throw new UserError('You cannot report yourself.');
        const category = str(a.category, 20);
        if (!REPORT_CATEGORIES.includes(category)) throw new UserError('Pick a report category.');
        const explanation = str(a.explanation, 300).trim();
        const today = await q(`SELECT count(*)::int AS n FROM reports WHERE reporter_id = $1 AND created_at > now() - interval '24 hours'`, [o.id]);
        if (today.rows[0].n >= 10) throw new UserError('You have sent too many reports today.');
        try {
          await q('INSERT INTO reports (reporter_id, target_id, category, explanation, room_code) VALUES ($1,$2,$3,$4,$5)', [
            o.id, t.id, category, explanation, room()?.code || null,
          ]);
        } catch (err) {
          if (err.code === '23505') throw new UserError('You already reported this player today. Staff will review it.');
          throw err;
        }
        store.logActivity('report', o.id, room()?.code, { target: t.id, category });
        return { message: 'Report sent. Thank you. Staff will review it.' };
      },
    },

    // ---------- gameplay ----------
    'interact': { cost: 1, fn: async (a) => requireRoom() && room().interact(me(), str(a.id, 40)) },
    'keypad': { cost: 2, fn: (a) => requireRoom() && room().keypad(me(), str(a.id, 40), str(a.code, 10)) },
    'tool': { cost: 0.5, fn: async (a) => requireRoom() && room().tool(me(), { tool: str(a.tool, 40), target: a.target ?? null }) },
    'ability': { cost: 1, fn: async () => requireRoom() && room().ability(me()) },
    'grab': { cost: 1, fn: (a) => requireRoom() && room().grab(me(), str(a.id, 20)) },
    'drop': { cost: 1, fn: (a) => requireRoom() && room().drop(me(), str(a.id, 20), { x: Number(a.x), z: Number(a.z) }) },
    'time': {
      fn: () => {
        const m = localMinutes();
        return { serverTime: Date.now(), minutes: m, timezone: config.timezone, fredrickAwake: room()?.fredrick.active ?? null };
      },
    },

    // ---------- staff panel ----------
    'staff:me': {
      perm: 'staffPanel',
      fn: () => ({ role: o.role, perms: Object.fromEntries(['kick', 'mute', 'reports', 'investigate', 'logs', 'ban', 'currency', 'monsters', 'server', 'events', 'announce', 'vault', 'roles', 'settings'].map((k) => [k, can(o.role, k)])) }),
    },
    'staff:searchPlayers': {
      perm: 'investigate',
      cost: 2,
      fn: async (a) => {
        const qs = str(a.query, 20).trim();
        let rows;
        if (/^\d+$/.test(qs)) {
          rows = (await q(`SELECT p.id, p.display_name AS name, p.username, p.level, p.coins, p.banned_until, p.muted_until, COALESCE(s.role,'PLAYER') AS role
                            FROM players p LEFT JOIN staff_roles s ON s.player_id = p.id WHERE p.id = $1`, [Number(qs)])).rows;
        } else {
          rows = (await q(`SELECT p.id, p.display_name AS name, p.username, p.level, p.coins, p.banned_until, p.muted_until, COALESCE(s.role,'PLAYER') AS role
                            FROM players p LEFT JOIN staff_roles s ON s.player_id = p.id
                           WHERE p.username_lower LIKE $1 OR lower(p.display_name) LIKE $1 ORDER BY p.id LIMIT 20`,
            [`%${qs.toLowerCase().replace(/[%_]/g, '')}%`])).rows;
        }
        return {
          players: rows.map((x) => ({
            id: x.id, name: x.name, username: x.username, level: x.level, coins: Number(x.coins), role: x.role,
            online: !!hub.online.get(x.id)?.socket?.connected, room: hub.online.get(x.id)?.roomCode || null,
            banned: !!(x.banned_until && new Date(x.banned_until) > new Date()), muted: !!(x.muted_until && new Date(x.muted_until) > new Date()),
          })),
        };
      },
    },
    'staff:playerInfo': {
      perm: 'investigate',
      fn: async (a) => {
        const t = await getTarget(a.id);
        const reports = await q(`SELECT category, explanation, status, created_at FROM reports WHERE target_id = $1 ORDER BY created_at DESC LIMIT 10`, [t.id]);
        const logs = await q(`SELECT action, actor_id, details, created_at FROM staff_logs WHERE target_id = $1 ORDER BY created_at DESC LIMIT 10`, [t.id]);
        return {
          player: { id: t.id, name: t.row.display_name, username: t.row.username, level: t.row.level, xp: Number(t.row.xp), coins: Number(t.row.coins), role: t.role,
            created: t.row.created_at, lastSeen: t.row.last_seen, bannedUntil: t.row.banned_until, banReason: t.row.ban_reason, mutedUntil: t.row.muted_until },
          reports: reports.rows, logs: logs.rows, stats: await store.stats(t.id),
        };
      },
    },
    'staff:coins': {
      perm: 'currency',
      cost: 2,
      fn: async (a) => {
        const t = await getTarget(a.id);
        const mode = str(a.mode, 6);
        const amount = int(a.amount, 0, 10_000_000, 'amount');
        const reason = str(a.reason, 80) || 'staff adjustment';
        let balance;
        if (mode === 'give') balance = await store.addCoins(t.id, amount, 'staff_give: ' + reason, o.id);
        else if (mode === 'take') balance = await store.addCoins(t.id, -Math.min(amount, Number(t.row.coins)), 'staff_take: ' + reason, o.id);
        else if (mode === 'set') balance = await store.setCoins(t.id, amount, 'staff_set: ' + reason, o.id);
        else throw new UserError('Invalid mode.');
        await store.logStaff(o.id, 'coins_' + mode, t.id, { amount, reason, balance });
        await store.pushProfile(t.id);
        return { balance };
      },
    },
    'staff:transactions': {
      perm: 'currency',
      fn: async (a) => {
        const t = await getTarget(a.id);
        const r = await q(`SELECT delta, balance_after, reason, actor_id, created_at FROM coin_transactions WHERE player_id = $1 ORDER BY created_at DESC, id DESC LIMIT 40`, [t.id]);
        return { name: t.row.display_name, rows: r.rows.map((x) => ({ ...x, delta: Number(x.delta), balance_after: Number(x.balance_after) })) };
      },
    },
    'staff:setRole': {
      perm: 'roles',
      cost: 2,
      fn: async (a) => {
        const t = await getTarget(a.id);
        const role = str(a.role, 12);
        if (t.id === 0) throw new UserError('The Owner role is permanent.');
        if (!ASSIGNABLE_ROLES.includes(role)) throw new UserError('Invalid role.');
        if (role === 'PLAYER') await q('DELETE FROM staff_roles WHERE player_id = $1', [t.id]);
        else await q(`INSERT INTO staff_roles (player_id, role, granted_by) VALUES ($1,$2,$3)
                      ON CONFLICT (player_id) DO UPDATE SET role = EXCLUDED.role, granted_by = EXCLUDED.granted_by, granted_at = now()`, [t.id, role, o.id]);
        await store.ensureStaffGrants(t.id, role);
        const eq = await store.sanitizeEquipped(t.id, role);
        if (t.online) {
          t.online.role = role;
          t.online.equipped = eq;
          manager.playerChanged(t.id);
          hub.notify(t.id, role === 'PLAYER' ? 'Your staff role was removed.' : `You are now ${role}.`, 'staff');
          await store.pushProfile(t.id);
        }
        await store.logStaff(o.id, 'set_role', t.id, { from: t.role, to: role });
        return { role };
      },
    },
    'staff:kick': {
      perm: 'kick',
      cost: 2,
      fn: async (a) => {
        const t = await getTarget(a.id);
        guardTarget(t);
        const reason = str(a.reason, 80) || 'Kicked by staff';
        if (!manager.kickFromRoom(t.id, o.id, reason)) throw new UserError('That player is not in a room.');
        await store.logStaff(o.id, 'kick', t.id, { reason });
        return {};
      },
    },
    'staff:mute': {
      perm: 'mute',
      cost: 2,
      fn: async (a) => {
        const t = await getTarget(a.id);
        guardTarget(t);
        const minutes = int(a.minutes, 0, 7 * 24 * 60, 'minutes');
        const until = minutes > 0 ? new Date(Date.now() + minutes * 60000) : null;
        await q('UPDATE players SET muted_until = $2 WHERE id = $1', [t.id, until]);
        if (t.online) {
          t.online.mutedUntil = until;
          manager.playerChanged(t.id);
          hub.notify(t.id, until ? `You were muted for ${minutes} minutes.` : 'You were unmuted.', 'staff');
        }
        await store.logStaff(o.id, minutes > 0 ? 'mute' : 'unmute', t.id, { minutes });
        return { mutedUntil: until };
      },
    },
    'staff:ban': {
      perm: 'ban',
      cost: 2,
      fn: async (a) => {
        const t = await getTarget(a.id);
        guardTarget(t);
        const hours = int(a.hours, 1, 24 * 365 * 100, 'hours');
        const reason = str(a.reason, 120) || 'Rule violation';
        const until = new Date(Date.now() + hours * 3600000);
        await q('UPDATE players SET banned_until = $2, ban_reason = $3 WHERE id = $1', [t.id, until, reason]);
        if (t.online) {
          manager.leave(t.online, 'banned');
          t.online.socket?.emit('fatal', { error: 'banned', message: `You were banned until ${until.toUTCString()}. Reason: ${reason}` });
          t.online.socket?.disconnect(true);
        }
        await q(`DELETE FROM user_sessions WHERE sess->>'playerId' = $1`, [String(t.id)]);
        await store.logStaff(o.id, 'ban', t.id, { hours, reason });
        return { bannedUntil: until };
      },
    },
    'staff:unban': {
      perm: 'ban',
      fn: async (a) => {
        const t = await getTarget(a.id);
        await q('UPDATE players SET banned_until = NULL, ban_reason = NULL WHERE id = $1', [t.id]);
        await store.logStaff(o.id, 'unban', t.id, {});
        return {};
      },
    },
    'staff:monster': {
      perm: 'monsters',
      cost: 2,
      fn: async (a) => {
        const r = room();
        if (!r) throw new UserError('Join a room first. Monster tools act on your current room.');
        const monster = str(a.monster, 10);
        const action = str(a.action, 10);
        const loc = str(a.location, 20) || null;
        if (monster === 'fredrick') {
          if (action === 'spawn') r.fredrick.spawnAt(loc && FREDRICK_SPOTS[loc] ? loc : 'trampoline');
          else if (action === 'despawn') r.fredrick.despawn();
          else if (action === 'reset') r.fredrick.resetToSchedule();
          else if (action !== 'status') throw new UserError('Invalid action.');
        } else if (monster === 'gary') {
          if (action === 'spawn') r.gary.spawnAt(loc);
          else if (action === 'despawn') r.gary.despawn();
          else if (action === 'reset') r.gary.reset();
          else if (action !== 'status') throw new UserError('Invalid action.');
        } else throw new UserError('Invalid monster.');
        if (action !== 'status') await store.logStaff(o.id, `${monster}_${action}`, null, { room: r.code, location: loc });
        return {
          fredrick: r.fredrick.status(), gary: r.gary.status(),
          spots: { fredrick: Object.keys(FREDRICK_SPOTS), gary: ['home', ...GARY_REVENGE_SPOTS.map((s) => s.id)] },
        };
      },
    },
    'staff:server': {
      perm: 'server',
      fn: () => ({
        rooms: manager.serverOverview(),
        connected: [...hub.online.values()].filter((x) => x.socket?.connected).map((x) => ({ id: x.id, name: x.displayName, role: x.role, room: x.roomCode })),
        settings: manager.settings, eventTypes: Object.fromEntries(Object.entries(EVENT_TYPES).map(([k, v]) => [k, v.name])),
      }),
    },
    'staff:restartRoom': {
      perm: 'server',
      cost: 3,
      fn: async (a) => {
        const code = str(a.code, 6).toUpperCase();
        manager.restart(code);
        await store.logStaff(o.id, 'restart_room', null, { room: code });
        return {};
      },
    },
    'staff:announce': {
      perm: 'announce',
      cost: 3,
      fn: async (a) => {
        const text = str(a.text, 160).trim();
        if (!text) throw new UserError('Type an announcement.');
        const target = a.code ? manager.rooms.get(str(a.code, 6).toUpperCase()) : null;
        const payload = { text, from: o.displayName, role: o.role };
        if (target) target.emit('announce', payload);
        else hub.broadcastAll('announce', payload);
        await store.logStaff(o.id, 'announce', null, { text, room: target?.code || 'ALL' });
        return {};
      },
    },
    'staff:events': {
      perm: 'events',
      fn: async (a) => {
        const toggles = a.enabled && typeof a.enabled === 'object' ? a.enabled : {};
        for (const k of Object.keys(EVENT_TYPES)) if (k in toggles) manager.settings.eventsEnabled[k] = !!toggles[k];
        if (a.frequency != null) manager.settings.eventFrequency = Math.max(0.25, Math.min(4, Number(a.frequency) || 1));
        await manager.saveSettings(o.id);
        await store.logStaff(o.id, 'events_update', null, { enabled: manager.settings.eventsEnabled, frequency: manager.settings.eventFrequency });
        return { settings: manager.settings };
      },
    },
    'staff:triggerEvent': {
      perm: 'events',
      cost: 2,
      fn: async (a) => {
        const r = room();
        if (!r) throw new UserError('Join a room first.');
        const type = str(a.type, 30);
        if (!EVENT_TYPES[type]) throw new UserError('Unknown event.');
        if (!r.events.start(type, { byStaff: true })) throw new UserError('That event could not start right now (already running, or no valid spot).');
        await store.logStaff(o.id, 'trigger_event', null, { type, room: r.code });
        return {};
      },
    },
    'staff:reports': {
      perm: 'reports',
      fn: async (a) => {
        const status = a.status === 'reviewed' ? 'reviewed' : 'open';
        const r = await q(
          `SELECT r.id, r.category, r.explanation, r.room_code, r.created_at, r.status, r.action_taken,
                  r.target_id, t.display_name AS target_name, r.reporter_id, rp.display_name AS reporter_name
             FROM reports r JOIN players t ON t.id = r.target_id JOIN players rp ON rp.id = r.reporter_id
            WHERE r.status = $1 ORDER BY r.created_at DESC LIMIT 50`, [status]);
        return { reports: r.rows };
      },
    },
    'staff:reviewReport': {
      perm: 'reports',
      fn: async (a) => {
        const id = int(a.id, 1, Number.MAX_SAFE_INTEGER, 'report');
        const action = str(a.action, 80) || 'reviewed, no action';
        const r = await q(`UPDATE reports SET status = 'reviewed', reviewed_by = $2, reviewed_at = now(), action_taken = $3 WHERE id = $1 RETURNING target_id`, [id, o.id, action]);
        if (!r.rowCount) throw new UserError('Report not found.');
        await store.logStaff(o.id, 'review_report', r.rows[0].target_id, { report: id, action });
        return {};
      },
    },
    'staff:logs': {
      perm: 'logs',
      fn: async () => {
        const r = await q(`SELECT l.action, l.details, l.created_at, a.display_name AS actor, t.display_name AS target
                             FROM staff_logs l LEFT JOIN players a ON a.id = l.actor_id LEFT JOIN players t ON t.id = l.target_id
                            ORDER BY l.created_at DESC LIMIT 60`);
        return { logs: r.rows };
      },
    },
    'staff:activity': {
      perm: 'logs',
      fn: async () => {
        const r = await q(`SELECT l.kind, l.room_code, l.details, l.created_at, p.display_name AS player
                             FROM activity_logs l LEFT JOIN players p ON p.id = l.player_id ORDER BY l.created_at DESC LIMIT 60`);
        return { activity: r.rows };
      },
    },
    'staff:settings': {
      perm: 'settings',
      fn: async (a) => {
        if (a.goldBlasterEnabled != null) manager.settings.goldBlasterEnabled = !!a.goldBlasterEnabled;
        if (a.motd != null) manager.settings.motd = str(a.motd, 140);
        if (a.goldBlasterEnabled != null || a.motd != null) {
          await manager.saveSettings(o.id);
          await store.logStaff(o.id, 'settings_update', null, { goldBlasterEnabled: manager.settings.goldBlasterEnabled, motd: manager.settings.motd });
        }
        return { settings: manager.settings };
      },
    },

    // ---------- OWNER mod menu (ID 0 only) ----------
    'owner:state': {
      perm: 'ownerMenu',
      fn: async () => {
        const p = owner(), r = room();
        const saved = await q('SELECT id, name, spec FROM owner_weapons WHERE player_id = $1 ORDER BY created_at', [o.id]);
        return {
          me: { gorilla: p.gorilla, hideName: p.hideName, shape: p.shape, weapon: p.ownerWeapon, effect: p.weaponEffect },
          gary: r.gary.status(), fredrick: r.fredrick.status(),
          players: [...r.players.values()].filter((x) => !x.away).map((x) => ({ id: x.id, name: x.name, lv: x.lv })),
          weapons: saved.rows.map((w) => ({ id: 'saved:' + w.id, name: w.name, ...w.spec })), presets: WEAPON_PRESETS, effects: WEAPON_EFFECTS,
        };
      },
    },
    'owner:gorilla': {
      perm: 'ownerMenu', cost: 1,
      fn: (a) => { const p = owner(); p.gorilla = !!a.on; if (!p.gorilla) p.fy = 0; return { gorilla: p.gorilla }; },
    },
    'owner:modcheck': {
      perm: 'ownerMenu', cost: 2,
      fn: () => {
        owner();
        const rows = [...hub.online.values()].filter((x) => x.socket?.connected).map((x) => {
          const m = x.mod || {};
          return { id: x.id, name: x.displayName, room: x.roomCode, here: x.roomCode === o.roomCode, counts: Object.fromEntries(Object.keys(MOD_WEIGHTS).map((k) => [k, m[k] || 0])), ...modVerdict(m) };
        });
        rows.sort((a, b) => b.score - a.score);
        return { rows: rows.slice(0, 40) };
      },
    },
    'owner:esp': {
      perm: 'ownerMenu', cost: 2,
      fn: async () => {
        const r = room(); owner();
        const ids = [...r.players.keys()];
        const res = await q(`SELECT target_id AS id, count(*) FILTER (WHERE category = 'esp')::int AS esp, count(*) FILTER (WHERE category = 'invisibility')::int AS invis
                               FROM reports WHERE target_id = ANY($1::int[]) AND category IN ('esp','invisibility') GROUP BY target_id`, [ids]);
        const counts = Object.fromEntries(res.rows.map((x) => [x.id, { esp: x.esp, invis: x.invis }]));
        return { players: ids.map((id) => ({ id, esp: counts[id]?.esp || 0, invis: counts[id]?.invis || 0 })) };
      },
    },
    'owner:hideName': {
      perm: 'ownerMenu', cost: 2,
      fn: (a) => { const p = owner(); p.hideName = !!a.on; manager.playerChanged(o.id); return { hideName: p.hideName }; },
    },
    'owner:unlockAll': {
      perm: 'ownerMenu', cost: 5,
      fn: async () => {
        owner();
        let n = 0;
        for (const it of ITEMS) if (await store.grantItem(o.id, it.id, 'owner')) n++;
        await store.logStaff(o.id, 'owner_unlock_all', null, { granted: n });
        await store.pushProfile(o.id);
        return { granted: n, message: n ? `Unlocked ${n} cosmetics.` : 'You already own every cosmetic.' };
      },
    },
    'owner:monster': {
      perm: 'ownerMenu', cost: 1,
      fn: (a) => {
        const p = owner();
        return room().ownerMonster(p, { monster: str(a.monster, 10), action: str(a.action, 10), on: !!a.on, targetId: a.targetId == null ? null : int(a.targetId, 0, 2 ** 31 - 1, 'player id') });
      },
    },
    'owner:weapon:save': {
      perm: 'ownerMenu', cost: 3,
      fn: async (a) => {
        owner();
        const spec = cleanWeapon(a.spec);
        if (!spec) throw new UserError('That weapon is missing parts.');
        const n = await q('SELECT count(*)::int AS n FROM owner_weapons WHERE player_id = $1', [o.id]);
        if (n.rows[0].n >= 8) throw new UserError('Your armory is full (8). Delete one first.');
        const r = await q('INSERT INTO owner_weapons (player_id, name, spec) VALUES ($1,$2,$3) RETURNING id', [o.id, spec.name, { kind: spec.kind, size: spec.size, color: spec.color, glow: spec.glow }]);
        return { id: 'saved:' + r.rows[0].id, weapon: spec };
      },
    },
    'owner:weapon:delete': {
      perm: 'ownerMenu', cost: 2,
      fn: async (a) => {
        owner();
        const id = Number(String(a.id || '').replace('saved:', ''));
        if (!Number.isInteger(id)) throw new UserError('Unknown weapon.');
        await q('DELETE FROM owner_weapons WHERE id = $1 AND player_id = $2', [id, o.id]);
        return {};
      },
    },
    'owner:weapon:equip': {
      perm: 'ownerMenu', cost: 1,
      fn: async (a) => {
        const p = owner();
        let spec = null;
        const id = str(a.id, 40);
        if (!id) spec = null;
        else if (id.startsWith('preset:')) spec = cleanWeapon(WEAPON_PRESETS.find((w) => w.id === id));
        else if (id.startsWith('saved:')) {
          const r = await q('SELECT name, spec FROM owner_weapons WHERE id = $1 AND player_id = $2', [Number(id.slice(6)) || 0, o.id]);
          if (r.rows[0]) spec = cleanWeapon({ ...r.rows[0].spec, name: r.rows[0].name });
        } else if (id === 'custom') spec = cleanWeapon(a.spec);
        if (id && !spec) throw new UserError('Unknown weapon.');
        p.ownerWeapon = spec;
        room().emit('player:update', room().publicPlayer(p));
        return { weapon: spec };
      },
    },
    'owner:weapon:effect': {
      perm: 'ownerMenu', cost: 1,
      fn: (a) => { const p = owner(); const e = str(a.effect, 12); if (!WEAPON_EFFECTS[e]) throw new UserError('Unknown effect.'); p.weaponEffect = e; return { effect: e }; },
    },
    'owner:hit': {
      perm: 'ownerMenu', cost: 0.25,
      fn: (a) => {
        const p = owner();
        return room().ownerHit(p, { targetId: a.targetId ?? null, monster: str(a.monster, 10) || null, to: Array.isArray(a.to) ? a.to.slice(0, 3).map(Number) : null });
      },
    },
    'owner:shape': {
      perm: 'ownerMenu', cost: 2,
      fn: (a) => {
        const p = owner();
        const shape = a.shape ? str(a.shape, 10) : null;
        room().ownerShape(p, shape);
        if (shape) store.logStaff(o.id, 'owner_shapeshift', null, { room: room().code, shape });
        return { shape: p.shape };
      },
    },
    'owner:claw': { perm: 'ownerMenu', cost: 0.25, fn: (a) => room().ownerClaw(owner(), a.targetId) },
    'owner:grab': { perm: 'ownerMenu', cost: 0.5, fn: (a) => room().ownerGrab(owner(), a.targetId) },
    'owner:drop': { perm: 'ownerMenu', cost: 0.5, fn: (a) => room().ownerDrop(owner(), str(a.mode, 8)) },
    'owner:explode': { perm: 'ownerMenu', cost: 0.5, fn: () => room().ownerExplode(owner()) },
    'owner:tp': { perm: 'ownerMenu', cost: 0.5, fn: (a) => room().ownerTp(owner(), Number(a.x), Number(a.z)) },
  };

  socket.on('rpc', async (method, args, ack) => {
    if (typeof ack !== 'function') return;
    const def = typeof method === 'string' ? R[method] : null;
    if (!def) return ack({ ok: false, error: 'Unknown action.' });
    if (!bucket.take(def.cost ?? 1)) { markMod(o, 'spam'); return ack({ ok: false, error: 'Slow down a little.' }); }
    if (def.perm && !can(o.role, def.perm)) {
      markMod(o, 'denied');
      store.logActivity('denied', o.id, o.roomCode, { method });
      return ack({ ok: false, error: 'Not authorized.' });
    }
    try {
      const res = await def.fn(args && typeof args === 'object' ? args : {});
      if (res && res.ok === false) return ack(res);
      ack({ ok: true, ...(res || {}) });
    } catch (err) {
      if (err.userMessage) return ack({ ok: false, error: err.userMessage });
      console.error(`[rpc ${method}]`, err);
      ack({ ok: false, error: 'Server error. Please try again.' });
    }
  });

  // High-frequency pose updates (fire-and-forget, separately rate limited).
  const poseBucket = new Bucket(40, 30);
  socket.on('pose', (d) => {
    if (!poseBucket.take()) { markMod(o, 'spam'); return; }
    const p = me();
    if (p) room().handlePose(p, d);
  });

  // WebRTC voice signalling, relayed only between players in the same room.
  const voiceBucket = new Bucket(60, 20);
  socket.on('voice', (msg) => {
    if (!voiceBucket.take() || !msg || typeof msg !== 'object') return;
    if (isMuted(o)) return;
    const r = room();
    const to = Number(msg.to);
    if (!r || !r.players.has(to) || to === o.id) return;
    const payload = { from: o.id, type: str(msg.type, 12), data: msg.data };
    if (JSON.stringify(payload).length > 20000) return;
    hub.toPlayer(to, 'voice', payload);
  });
}
