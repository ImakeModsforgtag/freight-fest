// Persistent player data: accounts, coins, XP, inventory, achievements, discoveries,
// daily challenges and logs. Every mutation of important data goes through here.
import { q, tx } from './db.js';
import { config } from './config.js';
import * as hub from './hub.js';
import { ITEMS, ITEM_MAP, STARTER_ITEMS, STAFF_GRANTS, SLOTS } from '../shared/catalog.js';
import { ACH_MAP, CHALLENGE_MAP, CHALLENGE_REWARD, dailyChallengeIds } from '../shared/achievements.js';
import { levelForXp, xpForLevel, titleForLevel, LEVEL_REWARDS, levelUpCoins } from '../shared/levels.js';
import { rank } from '../shared/roles.js';

export class UserError extends Error {
  constructor(msg) {
    super(msg);
    this.userMessage = msg;
  }
}

export async function seedItems() {
  for (const it of ITEMS) {
    await q(
      `INSERT INTO items (id, name, slot, price, shop, min_role, rarity, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, slot=EXCLUDED.slot, price=EXCLUDED.price,
         shop=EXCLUDED.shop, min_role=EXCLUDED.min_role, rarity=EXCLUDED.rarity, description=EXCLUDED.description`,
      [it.id, it.name, it.slot, it.price, !!it.shop, it.minRole || null, it.rarity, it.desc],
    );
  }
}

export async function createPlayer(username, displayName, passwordHash) {
  return tx(async (c) => {
    // Serialize registrations so IDs are gapless and the first account is always ID 0.
    await c.query('SELECT pg_advisory_xact_lock(724002)');
    const taken = await c.query('SELECT 1 FROM players WHERE username_lower = $1', [username.toLowerCase()]);
    if (taken.rowCount) throw new UserError('That username is already taken.');
    const next = await c.query('SELECT COALESCE(MAX(id) + 1, 0) AS id FROM players');
    const id = Number(next.rows[0].id);
    await c.query(
      `INSERT INTO players (id, username, username_lower, display_name, password_hash, coins, equipped)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, username, username.toLowerCase(), displayName, passwordHash, config.startingCoins, { tool: 'gold_blaster' }],
    );
    for (const item of STARTER_ITEMS) {
      await c.query(`INSERT INTO inventory (player_id, item_id, source) VALUES ($1,$2,'starter') ON CONFLICT DO NOTHING`, [id, item]);
    }
    await c.query(
      `INSERT INTO coin_transactions (player_id, delta, balance_after, reason) VALUES ($1,$2,$2,'starting_balance')`,
      [id, config.startingCoins],
    );
    return id;
  });
}

export async function findByUsername(username) {
  const r = await q('SELECT * FROM players WHERE username_lower = $1', [String(username).toLowerCase()]);
  return r.rows[0] || null;
}

export async function getRow(id) {
  const r = await q('SELECT * FROM players WHERE id = $1', [id]);
  return r.rows[0] || null;
}

export async function getRole(id) {
  const r = await q('SELECT role FROM staff_roles WHERE player_id = $1', [id]);
  return r.rows[0]?.role || 'PLAYER';
}

export async function inventory(id) {
  const r = await q('SELECT item_id FROM inventory WHERE player_id = $1 ORDER BY acquired_at', [id]);
  return r.rows.map((x) => x.item_id);
}

export async function hasItem(id, itemId) {
  const r = await q('SELECT 1 FROM inventory WHERE player_id = $1 AND item_id = $2', [id, itemId]);
  return r.rowCount > 0;
}

export async function grantItem(id, itemId, source) {
  if (!ITEM_MAP[itemId]) return false;
  const r = await q(
    `INSERT INTO inventory (player_id, item_id, source) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING item_id`,
    [id, itemId, source],
  );
  if (r.rowCount) {
    hub.toPlayer(id, 'itemGranted', { itemId, source });
    return true;
  }
  return false;
}

// Make sure the equipped map only references owned items the player's role allows.
export async function sanitizeEquipped(id, role) {
  const row = await getRow(id);
  if (!row) return {};
  const owned = new Set(await inventory(id));
  const eq = row.equipped || {};
  const clean = {};
  for (const slot of SLOTS) {
    const itemId = eq[slot];
    const item = itemId && ITEM_MAP[itemId];
    if (!item || item.slot !== slot || !owned.has(itemId)) continue;
    if (item.minRole && rank(role) < rank(item.minRole)) continue;
    clean[slot] = itemId;
  }
  if (JSON.stringify(clean) !== JSON.stringify(eq)) await q('UPDATE players SET equipped = $2 WHERE id = $1', [id, clean]);
  return clean;
}

export async function ensureStaffGrants(id, role) {
  if (rank(role) >= rank('STAFF')) for (const item of STAFF_GRANTS) await grantItem(id, item, 'staff');
}

export async function addCoins(id, delta, reason, actorId = null) {
  delta = Math.trunc(delta);
  const r = await q(
    `WITH u AS (UPDATE players SET coins = coins + $2 WHERE id = $1 AND coins + $2 >= 0 RETURNING coins)
     INSERT INTO coin_transactions (player_id, delta, balance_after, reason, actor_id)
     SELECT $1, $2, coins, $3, $4 FROM u RETURNING balance_after`,
    [id, delta, reason, actorId],
  );
  if (!r.rowCount) throw new UserError('Not enough coins.');
  return Number(r.rows[0].balance_after);
}

export async function setCoins(id, value, reason, actorId) {
  const r = await q(
    `WITH old AS (SELECT coins FROM players WHERE id = $1),
          u AS (UPDATE players SET coins = $2 WHERE id = $1 RETURNING coins)
     INSERT INTO coin_transactions (player_id, delta, balance_after, reason, actor_id)
     SELECT $1, u.coins - old.coins, u.coins, $3, $4 FROM u, old RETURNING balance_after, delta`,
    [id, value, reason, actorId],
  );
  if (!r.rowCount) throw new UserError('Player not found.');
  return Number(r.rows[0].balance_after);
}

export async function addXp(id, amount, reason) {
  amount = Math.trunc(amount);
  if (amount <= 0) return null;
  const r = await q('UPDATE players SET xp = xp + $2 WHERE id = $1 RETURNING xp, level', [id, amount]);
  if (!r.rowCount) return null;
  const xp = Number(r.rows[0].xp);
  const oldLevel = r.rows[0].level;
  const newLevel = levelForXp(xp);
  hub.toPlayer(id, 'xp', { amount, reason });
  if (newLevel > oldLevel) {
    const up = await q('UPDATE players SET level = $2, title = $3 WHERE id = $1 AND level < $2 RETURNING level', [
      id, newLevel, titleForLevel(newLevel),
    ]);
    if (up.rowCount) {
      let coins = 0;
      for (let L = oldLevel + 1; L <= newLevel; L++) {
        coins += levelUpCoins(L);
        if (LEVEL_REWARDS[L]) await grantItem(id, LEVEL_REWARDS[L], 'level');
      }
      await addCoins(id, coins, `level_up:${newLevel}`);
      const o = hub.online.get(id);
      if (o) { o.level = newLevel; o.title = titleForLevel(newLevel); }
      hub.toPlayer(id, 'levelUp', { level: newLevel, coins, title: titleForLevel(newLevel), reward: LEVEL_REWARDS[newLevel] || null });
      if (newLevel >= 5) await unlockAchievement(id, 'level_5');
      if (newLevel >= 10) await unlockAchievement(id, 'level_10');
      hub.hooks.playerChanged(id);
    }
  }
  return { xp, level: newLevel };
}

export async function unlockAchievement(id, achId) {
  const a = ACH_MAP[achId];
  if (!a) return null;
  const r = await q(
    `INSERT INTO player_achievements (player_id, achievement_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING achievement_id`,
    [id, achId],
  );
  if (!r.rowCount) return null;
  if (a.coins) await addCoins(id, a.coins, 'achievement:' + achId);
  if (a.reward) await grantItem(id, a.reward, 'achievement');
  hub.toPlayer(id, 'achievement', { id: a.id, name: a.name, desc: a.desc, xp: a.xp, coins: a.coins, reward: a.reward || null });
  if (a.xp) await addXp(id, a.xp, 'achievement');
  return a;
}

export async function achievements(id) {
  const r = await q('SELECT achievement_id FROM player_achievements WHERE player_id = $1', [id]);
  return r.rows.map((x) => x.achievement_id);
}

export async function discover(id, kind, key) {
  const r = await q(
    `INSERT INTO player_discoveries (player_id, kind, key) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING key`,
    [id, kind, String(key)],
  );
  return r.rowCount > 0;
}

export async function discoveries(id, kind) {
  const r = await q('SELECT key FROM player_discoveries WHERE player_id = $1 AND kind = $2', [id, kind]);
  return r.rows.map((x) => x.key);
}

export async function incStat(id, key, by = 1) {
  await q(
    `INSERT INTO player_stats (player_id, key, value) VALUES ($1,$2,$3)
     ON CONFLICT (player_id, key) DO UPDATE SET value = player_stats.value + EXCLUDED.value`,
    [id, key, by],
  );
}

export async function stats(id) {
  const r = await q('SELECT key, value FROM player_stats WHERE player_id = $1', [id]);
  return Object.fromEntries(r.rows.map((x) => [x.key, Number(x.value)]));
}

export function dayKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export async function progressDaily(id, challengeId, by = 1) {
  const day = dayKey();
  if (!dailyChallengeIds(day).includes(challengeId)) return;
  const ch = CHALLENGE_MAP[challengeId];
  const r = await q(
    `INSERT INTO daily_progress (player_id, day, challenge_id, progress) VALUES ($1,$2,$3,LEAST($4::int,$5::int))
     ON CONFLICT (player_id, day, challenge_id)
       DO UPDATE SET progress = LEAST(daily_progress.progress + $4::int, $5::int) WHERE daily_progress.completed = false
     RETURNING progress`,
    [id, day, challengeId, by, ch.goal],
  );
  if (!r.rowCount) return;
  if (r.rows[0].progress >= ch.goal) {
    const done = await q(
      `UPDATE daily_progress SET completed = true WHERE player_id=$1 AND day=$2 AND challenge_id=$3 AND completed = false RETURNING 1`,
      [id, day, challengeId],
    );
    if (done.rowCount) {
      await addCoins(id, CHALLENGE_REWARD.coins, 'daily:' + challengeId);
      hub.toPlayer(id, 'dailyComplete', { id: challengeId, name: ch.name, ...CHALLENGE_REWARD });
      await addXp(id, CHALLENGE_REWARD.xp, 'daily');
    }
  }
  await pushProfile(id);
}

export async function daily(id) {
  const day = dayKey();
  const ids = dailyChallengeIds(day);
  const r = await q('SELECT challenge_id, progress, completed FROM daily_progress WHERE player_id = $1 AND day = $2', [id, day]);
  const map = Object.fromEntries(r.rows.map((x) => [x.challenge_id, x]));
  return ids.map((cid) => ({
    id: cid, name: CHALLENGE_MAP[cid].name, goal: CHALLENGE_MAP[cid].goal,
    progress: map[cid]?.progress || 0, completed: !!map[cid]?.completed,
  }));
}

export async function profile(id) {
  const row = await getRow(id);
  if (!row) return null;
  const role = await getRole(id);
  const [inv, ach, cols, notes, dl] = await Promise.all([
    inventory(id), achievements(id), discoveries(id, 'collectible'), discoveries(id, 'note'), daily(id),
  ]);
  const day = dayKey();
  const trinkets = (await discoveries(id, 'trinket')).filter((k) => k.startsWith(day + ':')).map((k) => Number(k.split(':')[1]));
  const level = row.level;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role,
    level,
    xp: Number(row.xp),
    coins: Number(row.coins),
    title: row.title,
    equipped: row.equipped || {},
    inventory: inv,
    achievements: ach,
    collectibles: cols,
    notesRead: notes,
    trinkets,
    daily: dl,
    levelXp: xpForLevel(level),
    nextLevelXp: xpForLevel(level + 1),
    mutedUntil: row.muted_until,
  };
}

export async function pushProfile(id) {
  if (!hub.online.has(id)) return;
  const p = await profile(id);
  if (p) hub.toPlayer(id, 'profile', p);
}

export async function logStaff(actorId, action, targetId = null, details = {}) {
  await q('INSERT INTO staff_logs (actor_id, action, target_id, details) VALUES ($1,$2,$3,$4)', [actorId, action, targetId, details]);
}

export function logActivity(kind, playerId = null, roomCode = null, details = {}) {
  q('INSERT INTO activity_logs (kind, player_id, room_code, details) VALUES ($1,$2,$3,$4)', [kind, playerId, roomCode, details])
    .catch((e) => console.error('[activity log]', e.message));
}

export async function getSetting(key, fallback) {
  const r = await q('SELECT value FROM game_settings WHERE key = $1', [key]);
  return r.rowCount ? r.rows[0].value : fallback;
}

export async function setSetting(key, value, actorId) {
  await q(
    `INSERT INTO game_settings (key, value, updated_by) VALUES ($1,$2,$3)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [key, JSON.stringify(value), actorId],
  );
}
