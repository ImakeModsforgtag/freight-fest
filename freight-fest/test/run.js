// Integration test: real HTTP accounts + real Socket.IO clients against a running server
// and a real PostgreSQL database. Usage:
//   BASE=http://localhost:3100 PHASE=1 node test/run.js   (fresh database)
//   BASE=http://localhost:3100 PHASE=2 node test/run.js   (after a server restart: persistence)
import { io as ioc } from 'socket.io-client';
import { SPAWNS } from '../shared/world.js';

const BASE = process.env.BASE || 'http://localhost:3100';
const PHASE = Number(process.env.PHASE || 1);
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

async function api(path, body, cookie) {
  const res = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json, cookie: setCookie ? setCookie.split(';')[0] : cookie };
}

async function account(username, password, register) {
  const r = await api(register ? '/api/register' : '/api/login', { username, password, displayName: username });
  return r;
}

class Client {
  constructor(name, cookie) {
    this.name = name;
    this.cookie = cookie;
    this.events = [];
    this.snap = null;
    this.seq = 1;
    this.pos = { lv: 'surface', x: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.doors = {};
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.s = ioc(BASE, { transports: ['websocket'], extraHeaders: { cookie: this.cookie }, reconnection: false });
      const t = setTimeout(() => reject(new Error('connect timeout ' + this.name)), 8000);
      this.s.onAny((ev, data) => {
        if (ev === 'snap') { this.snap = data; return; }
        this.events.push({ ev, data, t: Date.now() });
        if (ev === 'teleport' || ev === 'correct') { this.seq = data.seq; this.pos = { lv: data.lv, x: data.x, z: data.z }; }
        if (ev === 'room:state') this.applyState(data);
        if (ev === 'door') this.doors[data.id] = data.open;
      });
      this.s.on('hello', (h) => { clearTimeout(t); this.hello = h; this.profile = h.profile; resolve(h); });
      this.s.on('profile', (p) => { this.profile = p; });
      this.s.on('connect_error', (e) => { clearTimeout(t); reject(e); });
    });
  }
  applyState(st) {
    if (!st || !st.you) return;
    this.room = st;
    this.doors = { ...st.doors };
    this.seq = st.you.seq;
    this.pos = { lv: st.you.lv, x: st.you.x, z: st.you.z };
  }
  async rpc(method, args = {}) {
    const res = await this.s.timeout(8000).emitWithAck('rpc', method, args);
    if (res && res.state) this.applyState(res.state);
    return res;
  }
  pose(extra = {}) {
    this.s.emit('pose', { x: this.pos.x, z: this.pos.z, yaw: this.yaw, pitch: this.pitch, hh: 1.6, s: this.seq, ...extra });
  }
  async walk(points, speed = 3.5) {
    for (const [tx, tz] of points) {
      for (let guard = 0; guard < 400; guard++) {
        if (guard === 399) console.log(`  (walk gave up: ${this.name} stuck at ${this.pos.x.toFixed(2)},${this.pos.z.toFixed(2)} heading to ${tx},${tz})`);
        const dx = tx - this.pos.x, dz = tz - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05) break;
        const step = Math.min(d, speed * 0.07);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        this.yaw = Math.atan2(-dx, -dz);
        this.pose();
        await sleep(70);
      }
    }
    await sleep(150);
  }
  lookAt(x, z) {
    this.yaw = Math.atan2(-(x - this.pos.x), -(z - this.pos.z));
    this.pitch = 0;
    this.pose();
  }
  waitFor(ev, pred = () => true, timeout = 6000) {
    const since = Date.now() - 50;
    return new Promise((resolve) => {
      const start = Date.now();
      const iv = setInterval(() => {
        const hit = this.events.find((e) => e.ev === ev && e.t >= since && pred(e.data));
        if (hit) { clearInterval(iv); resolve(hit.data); }
        else if (Date.now() - start > timeout) { clearInterval(iv); resolve(null); }
      }, 40);
    });
  }
  close() { this.s.close(); }
}

async function phase1() {
  // ---------- accounts / ID 0 ----------
  const a = await account('alice', 'alicepass1', true);
  check('First registered account gets player ID 0', a.json?.player?.id === 0, JSON.stringify(a.json?.player));
  check('ID 0 automatically has OWNER role', a.json?.player?.role === 'OWNER');
  const b = await account('bob', 'bobpass11', true);
  check('Second account gets ID 1 with PLAYER role', b.json?.player?.id === 1 && b.json?.player?.role === 'PLAYER');
  const c = await account('carol', 'carolpass1', true);
  check('Third account gets ID 2', c.json?.player?.id === 2);
  const dup = await account('Bob', 'whatever1', true);
  check('Duplicate username (case-insensitive) rejected', dup.status === 400, dup.json?.error);
  const badLogin = await account('bob', 'wrongpass', false);
  check('Wrong password rejected', badLogin.status === 401);
  const fake = await api('/api/register', { username: 'mallory', password: 'malpass1', id: 0, role: 'OWNER' });
  check('Client cannot choose its own ID or role at registration', fake.json?.player?.id === 3 && fake.json?.player?.role === 'PLAYER', JSON.stringify(fake.json?.player));

  // ---------- connect ----------
  const A = new Client('alice', a.cookie), B = new Client('bob', b.cookie), C = new Client('carol', c.cookie);
  await A.connect(); await B.connect(); await C.connect();
  check('Sockets authenticate with the session cookie', A.profile?.id === 0 && B.profile?.id === 1 && C.profile?.id === 2);
  check('Starter gold blaster in inventory', B.profile.inventory.includes('gold_blaster'));
  check('Owner automatically receives the Staff Kick Hammer', A.profile.inventory.includes('staff_kick_hammer'));
  const anon = ioc(BASE, { transports: ['websocket'], reconnection: false });
  const anonFatal = await new Promise((r) => { anon.on('fatal', (d) => r(d)); setTimeout(() => r(null), 3000); });
  check('Socket without login is rejected', anonFatal?.error === 'not_logged_in');
  anon.close();

  // ---------- rooms ----------
  const created = await A.rpc('room:create', { name: 'Test Private', isPublic: false, maxPlayers: 4 });
  const code = created.state?.code;
  check('Owner creates a private room with a 6 char code', created.ok && /^[A-Z0-9]{6}$/.test(code), code);
  const list = await B.rpc('room:list');
  check('Private room is hidden from the public browser', !list.rooms.some((r) => r.code === code));
  const joined = await B.rpc('room:join', { code: code.toLowerCase() });
  check('Second player joins by room code', joined.ok && joined.state.code === code);
  check('Both players listed in room state', joined.state.players.length === 2);
  const pub = await C.rpc('room:quick');
  check('Quick play puts carol in a separate public room', pub.ok && pub.state.code !== code && pub.state.isPublic);
  const list2 = await A.rpc('room:list');
  check('Public room appears in the browser', list2.rooms.some((r) => r.code === pub.state.code));
  const bad = await B.rpc('room:join', { code: 'ZZZZZZ' });
  check('Invalid room code rejected', !bad.ok, bad.error);

  // ---------- movement sync ----------
  await B.walk([[B.pos.x + 1.5, B.pos.z]]);
  await sleep(300);
  const bInA = A.snap?.p?.find((p) => p[0] === 1);
  check('Alice sees Bob\'s movement in snapshots', bInA && Math.abs(bInA[2] - B.pos.x) < 0.2, JSON.stringify(bInA));
  check('Carol (other room) does not see Bob', !C.snap?.p?.some((p) => p[0] === 1));

  // Server-authoritative movement: try to walk through the main room north wall.
  const before = { ...B.pos };
  B.pos = { ...B.pos, z: -13.5 };
  B.pose();
  const corr = await B.waitFor('correct');
  check('Moving through a wall is rejected with a correction', corr && Math.abs(corr.z - before.z) < 0.5, JSON.stringify(corr));
  // Try a speed hack (10 m in one update).
  await sleep(500);
  B.pos = { ...B.pos, x: B.pos.x - 10 };
  B.pose();
  const corr2 = await B.waitFor('correct', (d) => Math.abs(d.x - before.x) < 0.5);
  check('Speed hack rejected', !!corr2);
  if (corr2) B.pos = { lv: corr2.lv, x: corr2.x, z: corr2.z };

  // ---------- permissions ----------
  const s1 = await B.rpc('staff:coins', { id: 1, mode: 'give', amount: 99999 });
  check('Player cannot give themselves coins via staff RPC', !s1.ok && /authorized/i.test(s1.error), s1.error);
  const s2 = await B.rpc('staff:setRole', { id: 1, role: 'ADMIN' });
  check('Player cannot give themselves a staff role', !s2.ok);
  const s3 = await B.rpc('staff:monster', { monster: 'fredrick', action: 'spawn' });
  check('Player cannot spawn monsters', !s3.ok);
  const s4 = await B.rpc('staff:kick', { id: 0 });
  check('Player cannot kick other players', !s4.ok);
  const s5 = await B.rpc('shop:buy', { itemId: 'staff_suit' });
  check('Player cannot buy staff-only items', !s5.ok, s5.error);
  const s6 = await B.rpc('inv:equip', { itemId: 'staff_kick_hammer' });
  check('Player cannot equip the kick hammer', !s6.ok, s6.error);
  const s7 = await A.rpc('staff:setRole', { id: 0, role: 'PLAYER' });
  check('Owner role on ID 0 cannot be removed', !s7.ok, s7.error);

  // Walk Bob to the staff door and try it.
  await B.walk([[0, -1], [0, 4], [-6.6, 7.6]]);
  const door = await B.rpc('interact', { id: 'staff_keypad' });
  check('Staff door denies a normal player (ACCESS DENIED)', !door.ok && /DENIED/.test(door.error), door.error);

  // ---------- gold blaster + coins ----------
  const bobCoins0 = B.profile.coins;
  await A.walk([[0, -1], [0, 4], [-3.5, 7.6]]);
  A.lookAt(B.pos.x, B.pos.z);
  await sleep(250);
  const shot = await A.rpc('tool', { tool: 'gold_blaster', target: 1 });
  await sleep(400);
  check('Gold Blaster gives the target exactly 100 coins', shot.ok && B.profile.coins === bobCoins0 + 100, `${bobCoins0} -> ${B.profile.coins} ${shot.message || shot.error || ''}`);
  const shot2 = await A.rpc('tool', { tool: 'gold_blaster', target: 1 });
  await sleep(1000);
  const shot3 = await A.rpc('tool', { tool: 'gold_blaster', target: 1 });
  await sleep(300);
  check('Gold Blaster reward has a server-side cooldown', B.profile.coins === bobCoins0 + 100, `${shot2.message || shot2.error} / ${shot3.message || shot3.error}`);
  const aliceCoins0 = A.profile.coins;
  await sleep(1000);
  const self = await A.rpc('tool', { tool: 'gold_blaster', target: 0 });
  await sleep(300);
  check('Gold Blaster cannot pay yourself', self.ok && A.profile.coins === aliceCoins0, `${aliceCoins0} -> ${A.profile.coins}`);

  // ---------- staff roles + kick hammer ----------
  const promote = await A.rpc('staff:setRole', { id: 1, role: 'STAFF' });
  await sleep(300);
  check('Owner promotes Bob to STAFF', promote.ok && B.profile.role === 'STAFF');
  check('New staff member receives the kick hammer', B.profile.inventory.includes('staff_kick_hammer'));
  const door2 = await B.rpc('interact', { id: 'staff_keypad' });
  check('Staff door opens for staff', door2.ok);
  const eqH = await B.rpc('inv:equip', { itemId: 'staff_kick_hammer' });
  check('Staff can equip the kick hammer', eqH.ok);
  B.lookAt(A.pos.x, A.pos.z);
  const hitOwner = await B.rpc('tool', { tool: 'staff_kick_hammer', target: 0 });
  check('Kick hammer cannot kick a higher rank (Owner)', !hitOwner.ok, hitOwner.error);
  await sleep(800);
  const hitSelf = await B.rpc('tool', { tool: 'staff_kick_hammer', target: 1 });
  check('Kick hammer never kicks its owner', !hitSelf.ok, hitSelf.error);

  // Carol joins this room, Bob hammers her.
  const cj = await C.rpc('room:join', { code });
  check('Carol joins the private room', cj.ok);
  await C.walk([[0, -1], [0, 4], [-4.5, 7.2]]);
  await sleep(800);
  B.lookAt(C.pos.x, C.pos.z);
  const hit = await B.rpc('tool', { tool: 'staff_kick_hammer', target: 2 });
  const kicked = await C.waitFor('kicked');
  check('Staff Kick Hammer kicks the target from the lobby', hit.ok && !!kicked, hit.message || hit.error);
  const rejoin = await C.rpc('room:join', { code });
  check('Kicked player cannot immediately rejoin', !rejoin.ok, rejoin.error);
  await C.rpc('room:quick');

  // ---------- shop / inventory ----------
  const buy = await B.rpc('shop:buy', { itemId: 'bunny_ears' });
  await sleep(300);
  check('Purchase deducts coins and adds the item', buy.ok && B.profile.coins === bobCoins0 + 100 - 200 && B.profile.inventory.includes('bunny_ears'), `${B.profile.coins}`);
  const buyAgain = await B.rpc('shop:buy', { itemId: 'bunny_ears' });
  check('Cannot buy the same item twice', !buyAgain.ok);
  const broke = await B.rpc('shop:buy', { itemId: 'dragon_wings' });
  check('Cannot buy without enough coins', !broke.ok, broke.error);
  const eq = await B.rpc('inv:equip', { itemId: 'bunny_ears' });
  const upd = await A.waitFor('player:update', (d) => d.id === 1 && d.equipped.head === 'bunny_ears');
  check('Equipped cosmetic is broadcast to other players', eq.ok && !!upd);
  const staffClaim = await B.rpc('shop:buy', { itemId: 'staff_cape' });
  check('Staff can claim staff-exclusive items', staffClaim.ok);
  const vaultBuy = await A.rpc('shop:buy', { itemId: 'shadow_armor' });
  check('Vault armor is not available from the shop', !vaultBuy.ok);

  // ---------- staff currency ----------
  const carol0 = C.profile.coins;
  const give = await A.rpc('staff:coins', { id: 2, mode: 'give', amount: 500, reason: 'test' });
  check('Owner can give coins', give.ok && give.balance === carol0 + 500, `${carol0} -> ${give.balance}`);
  const take = await A.rpc('staff:coins', { id: 2, mode: 'take', amount: 100 });
  const setc = await A.rpc('staff:coins', { id: 2, mode: 'set', amount: 1234 });
  check('Owner can take and set coins', take.ok && take.balance === carol0 + 400 && setc.ok && setc.balance === 1234);
  const tx = await A.rpc('staff:transactions', { id: 2 });
  check('Transaction history is recorded', tx.ok && tx.rows.length >= 4);
  const logs = await A.rpc('staff:logs');
  check('Staff actions are written to staff logs', logs.ok && logs.logs.some((l) => l.action === 'kick_hammer') && logs.logs.some((l) => l.action === 'set_role'));
  const bobStaffCoins = await B.rpc('staff:coins', { id: 1, mode: 'give', amount: 5 });
  check('STAFF rank cannot use currency tools', !bobStaffCoins.ok);

  // ---------- reports + friends + leaderboard ----------
  const rep = await B.rpc('report:submit', { targetId: 2, category: 'mean', explanation: 'test report' });
  const rep2 = await B.rpc('report:submit', { targetId: 2, category: 'harassment' });
  check('Reports are stored, duplicates in one day rejected', rep.ok && !rep2.ok, rep2.error);
  const reps = await A.rpc('staff:reports');
  check('Owner sees open reports', reps.ok && reps.reports.length === 1);
  const rev = await A.rpc('staff:reviewReport', { id: reps.reports[0].id, action: 'warned' });
  check('Report can be marked reviewed', rev.ok);
  const fr = await B.rpc('friends:request', { id: 2 });
  const fa = await C.rpc('friends:accept', { id: 1 });
  const fl = await B.rpc('friends:list');
  check('Friend request + accept works', fr.ok && fa.ok && fl.friends.some((f) => f.id === 2 && f.online));
  const lb = await A.rpc('leaderboard:get');
  check('Leaderboard returns players with IDs and roles', lb.ok && lb.rows.some((r) => r.id === 0 && r.role === 'OWNER'));

  // ---------- bookshelf room ----------
  await A.walk([[0, 0], [-6, -7], [-12, -7], [-16.1, -3.4]]);
  const book = await A.rpc('interact', { id: 'red_book' });
  const doorEv = await A.waitFor('door', (d) => d.id === 'bookshelf' && d.open);
  check('Pulling the red book opens the bookshelf', book.ok && !!doorEv, book.message || book.error);
  await A.walk([[-16.5, -2.9], [-16.5, 0.5]]);
  await sleep(500);
  check('Owner enters the secret room (achievement)', A.profile.achievements.includes('discover_bookshelf'));

  // ---------- staff vault + armor ----------
  await A.walk([[-16.5, -2.9], [-11, -6], [-6, -7], [0, -1], [0, 4], [-6.5, 7]]);
  const sd = await A.rpc('interact', { id: 'staff_keypad' });
  await sleep(200);
  await A.walk([[-10.5, 7], [-12.3, 9.3]]);
  const vd = await A.rpc('interact', { id: 'vault_keypad' });
  await sleep(200);
  await A.walk([[-15, 8], [-18.4, 4.6]]);
  const armor = await A.rpc('interact', { id: 'armor_shadow' });
  await sleep(300);
  check('Owner opens the vault and claims Shadow Armor', sd.ok && vd.ok && armor.ok && A.profile.equipped.armor === 'shadow_armor', armor.error || '');
  const ab = await A.rpc('ability');
  const ab2 = await A.rpc('ability');
  check('Armor ability works and has a cooldown', ab.ok && !ab2.ok, ab2.error);

  // ---------- basement / bunker ----------
  await A.walk([[-14.3, 8]]);
  if (!A.doors.vault) await A.rpc('interact', { id: 'door:vault' });
  await sleep(200);
  await A.walk([[-10.5, 7.5], [-9.4, 7]]);
  await A.rpc('interact', { id: 'door:staff' });
  await sleep(200);
  await A.walk([[-6.5, 7], [-4, 8.6]]);
  const gDes = await A.rpc('staff:monster', { monster: 'gary', action: 'despawn' });
  check('Owner can despawn Gary', gDes.ok && gDes.gary.spawned === false);
  const hatch = await A.rpc('interact', { id: 'hatch' });
  await A.waitFor('teleport');
  check('Hatch takes you to the basement', hatch.ok && A.pos.lv === 'basement');
  await A.walk([[3, 0], [8, -3], [14.5, -4.4]]);
  const portal0 = await A.rpc('interact', { id: 'bunker_door' });
  check('Bunker door is sealed before the code', !portal0.ok, portal0.error);
  const wrong = await A.rpc('keypad', { id: 'bunker_panel', code: '123456' });
  check('Wrong bunker code rejected', !wrong.ok);
  const right = await A.rpc('keypad', { id: 'bunker_panel', code: '041379' });
  check('Correct bunker code (from the clues) unlocks the door', right.ok, right.message || right.error);
  const portal = await A.rpc('interact', { id: 'bunker_door' });
  await A.waitFor('teleport', (d) => d.lv === 'bunker');
  await sleep(400);
  check('Underground bunker is accessible', portal.ok && A.pos.lv === 'bunker' && A.profile.achievements.includes('find_bunker'));
  await A.walk([[0, 12.4], [1.6, 12.4]]);
  const vk = await A.rpc('keypad', { id: 'bunker_vault_keypad', code: '2187' });
  await sleep(200);
  await A.walk([[3.5, 11], [11.5, 12.2]]);
  const chest = await A.rpc('interact', { id: 'vault_chest' });
  await sleep(400);
  check('Bunker specimen vault opens and rewards the goat skull mask', vk.ok && chest.ok && A.profile.inventory.includes('goat_skull_mask'), chest.error || '');

  // ---------- Gary's movement rule ----------
  const gRes = await A.rpc('staff:monster', { monster: 'gary', action: 'reset' });
  check('Owner can reset Gary to his shelf', gRes.ok && gRes.gary.spawned === true);
  await B.walk([[0, 4], [-3.5, 7.6]]);
  const bh = await B.rpc('interact', { id: 'hatch' });
  await B.waitFor('teleport');
  await sleep(300);
  // Bob stands at the ladder and stares at Gary on his shelf.
  const g0 = B.snap.g;
  B.lookAt(g0.x, g0.z);
  await sleep(2500);
  const g1 = B.snap.g;
  check('Gary stays frozen while a player is looking at him', bh.ok && g1.w === 1 && Math.hypot(g1.x - g0.x, g1.z - g0.z) < 0.05, `watched=${g1.w} moved=${Math.hypot(g1.x - g0.x, g1.z - g0.z).toFixed(2)}`);
  // Turn around.
  B.yaw += Math.PI;
  B.pose();
  await sleep(2500);
  const g2 = B.snap.g;
  check('Gary moves when nobody is looking', g2.w === 0 && Math.hypot(g2.x - g1.x, g2.z - g1.z) > 0.5, `moved=${Math.hypot(g2.x - g1.x, g2.z - g1.z).toFixed(2)}`);
  // Look back: he freezes again immediately.
  B.lookAt(g2.x, g2.z);
  await sleep(600);
  const g3 = B.snap.g;
  await sleep(1500);
  const g4 = B.snap.g;
  check('Gary freezes again the moment he is seen', g4.w === 1 && Math.hypot(g4.x - g3.x, g4.z - g3.z) < 0.05);
  // Keep back turned until caught.
  B.yaw += Math.PI;
  B.pose();
  const caught = await B.waitFor('caught', (d) => d.id === 1 && d.monster === 'gary', 15000);
  const back = await B.waitFor('teleport', (d) => d.lv === 'surface', 5000);
  check('Gary catches a player who never looks, jumpscare + lobby respawn', !!caught && !!back);

  // ---------- Fredrick staff controls ----------
  const spawnF = await A.rpc('staff:monster', { monster: 'fredrick', action: 'spawn', location: 'center' });
  check('Owner can spawn Fredrick at a chosen location', spawnF.ok && spawnF.fredrick.override === 'spawned', JSON.stringify(spawnF.fredrick));
  await sleep(500);
  check('Fredrick state is synced in snapshots', B.snap.f && B.snap.f.st !== 'sleeping', JSON.stringify(B.snap.f));
  const desF = await A.rpc('staff:monster', { monster: 'fredrick', action: 'despawn' });
  await sleep(400);
  check('Owner can despawn Fredrick', desF.ok && B.snap.f.st === 'sleeping');
  await A.rpc('staff:monster', { monster: 'fredrick', action: 'reset' });

  // ---------- events ----------
  const ev = await A.rpc('staff:triggerEvent', { type: 'power_outage' });
  const evB = await B.waitFor('event', (d) => d.type === 'power_outage' && d.phase === 'start');
  const evC = await C.waitFor('event', (d) => d.type === 'power_outage', 800);
  check('Events are synchronized in the room and isolated from other rooms', ev.ok && !!evB && !evC);
  const rev1 = await A.rpc('staff:triggerEvent', { type: 'gary_revenge' });
  const revB = await B.waitFor('event', (d) => d.type === 'gary_revenge' && d.phase === 'start');
  await sleep(4500);
  const gr = B.snap.g;
  check('Gary\'s Revenge moves Gary to an unexpected surface location', rev1.ok && !!revB && gr.mode === 'revenge' && gr.lv === 'surface', JSON.stringify(gr));
  const wt = await A.rpc('staff:triggerEvent', { type: 'watcher' });
  await sleep(300);
  check('The Watcher appears for everyone in the room', wt.ok && B.snap.w.v === 1 && A.snap.w.v === 1, wt.error || JSON.stringify(B.snap.w));

  // ---------- reconnect ----------
  const roomBefore = B.room.code;
  const posBefore = { ...B.pos };
  B.close();
  await sleep(1500);
  const B2 = new Client('bob2', b.cookie);
  const h2 = await B2.connect();
  check('Reconnecting player is put back in the same room', h2.resumed && h2.resumed.code === roomBefore, h2.resumed?.code);
  check('Reconnect keeps position', h2.resumed && Math.hypot(h2.resumed.you.x - posBefore.x, h2.resumed.you.z - posBefore.z) < 1.0);

  // ---------- profile name ----------
  const nm = await C.rpc('profile:setName', { name: 'Carol The Brave' });
  check('Display name can be changed', nm.ok && nm.name === 'Carol The Brave');
  const nmBad = await C.rpc('profile:setName', { name: '<script>' });
  check('Invalid display name rejected', !nmBad.ok);

  await ownerTests(A, B2, C);

  // ---------- rate limit ----------
  let limited = false;
  for (let i = 0; i < 60; i++) {
    const r = await C.rpc('room:list');
    if (!r.ok && /slow/i.test(r.error)) { limited = true; break; }
  }
  check('RPC rate limiting kicks in under spam', limited);

  const fs = await import('node:fs');
  fs.writeFileSync('/tmp/ff-phase1.json', JSON.stringify({ bobCoins: B2.profile.coins, aliceXp: A.profile.xp, bobXp: B2.profile.xp }));
  A.close(); B2.close(); C.close();
}


// ---------- Owner annex, face scanner and OWNER mod menu ----------
const meIn = (cl, id) => cl.snap?.p.find((x) => x[0] === id);
async function openStaffDoor(cl) {
  if (!cl.doors.staff) { await cl.rpc('interact', { id: 'staff_keypad' }); await sleep(250); }
}
async function ownerTests(A, B, C) {
  const lv = await A.rpc('room:leave');
  const code = A.room.code;
  const bj = await B.rpc('room:join', { code });
  const cj = await C.rpc('room:join', { code });
  check('Owner test room: Bob (STAFF) and Carol (PLAYER) join the Owner', lv.ok && bj.ok && cj.ok);
  await sleep(300);

  // Non-owners are refused by the server no matter what they send.
  const denied = [];
  for (const [cl, m, a] of [[C, 'owner:state', {}], [B, 'owner:shape', { shape: 'fredrick' }], [C, 'owner:monster', { monster: 'gary', action: 'freeze', on: true }],
    [B, 'owner:unlockAll', {}], [C, 'owner:claw', { targetId: 0 }], [B, 'owner:tp', { x: 0, z: 0 }], [C, 'owner:weapon:equip', { id: 'preset:neon_katana' }], [B, 'owner:modcheck', {}]]) {
    const r = await cl.rpc(m, a);
    denied.push(!r.ok && /not authorized/i.test(r.error));
  }
  check('Every owner:* action is refused for STAFF and PLAYER accounts', denied.every(Boolean), denied.join(','));

  // Walk Owner and Bob into the staff room, next to the face scanner.
  await A.walk([[0, -1], [0, 4], [-6.5, 7]]);
  await openStaffDoor(A);
  await A.walk([[-9.5, 7], [-10.5, 8.5]]);
  await B.walk([[0, -1], [0, 4], [-6.5, 7]]);
  await openStaffDoor(B);
  await B.walk([[-9.5, 7], [-11.3, 10.9]]);
  check('The Owner panel has no click-to-open door interactable', !(await B.rpc('interact', { id: 'door:owner' })).ok);
  const bs = await B.rpc('interact', { id: 'owner_scanner' });
  const bfx = await B.waitFor('fx', (d) => d.type === 'face_scan');
  await sleep(3000);
  check('Face scanner identifies Bob (ID 1) and denies him', bs.ok && bfx && bfx.id === 1 && bfx.ok === false && !B.doors.owner, JSON.stringify(bfx));
  const bnote = B.events.find((e) => e.ev === 'notify' && /ACCESS DENIED/.test(e.data.text));
  check('Denied scan tells the player ACCESS DENIED', !!bnote);
  await B.walk([[-9.6, 10.4]]);
  await A.walk([[-11.3, 10.9]]);
  const as = await A.rpc('interact', { id: 'owner_scanner' });
  const afx = await A.waitFor('fx', (d) => d.type === 'face_scan' && d.id === 0);
  const opened = await A.waitFor('door', (d) => d.id === 'owner' && d.open, 4000);
  check('Face scanner finds ID 0 and opens the secret panel', as.ok && afx?.ok === true && afx.role === 'OWNER' && !!opened, JSON.stringify(afx));

  // Bob tries to follow the Owner through the open panel: thrown back out.
  B.events = [];
  const t0 = Date.now();
  let ej = null;
  for (let i = 0; i < 40 && !ej; i++) {
    B.pos.x = -10; B.pos.z += 0.2; B.pose();
    await sleep(70);
    ej = B.events.find((e) => e.ev === 'teleport' && e.t >= t0)?.data || null;
  }
  await sleep(200);
  check('Non-owner who slips through the open panel is ejected', !!ej && ej.z < 12, JSON.stringify(ej));
  await A.walk([[-10, 11.6], [-10, 13.4], [-10.5, 14.9]]);
  const inside = meIn(B, 0);
  check('Owner stands inside the secret room', inside && inside[4] > 12.5, inside && inside[4]);
  const con = await A.rpc('interact', { id: 'owner_console' });
  check('Owner console opens the OWNER mod menu', con.ok && con.ui === 'ownermenu');
  const st = await A.rpc('owner:state');
  check('owner:state returns monsters, players and weapon presets', st.ok && st.gary && st.fredrick && st.presets.length === 4 && st.players.length === 3);

  // PLAYER tab
  const g1 = await A.rpc('owner:gorilla', { on: true });
  A.pose({ fy: 1.4 });
  await sleep(300);
  const gs = meIn(B, 0);
  check('Gorilla Movement lets the Owner leave the floor (fy synced)', g1.ok && gs && gs[10] === 1.4 && (gs[7] & 512), JSON.stringify(gs));
  await A.rpc('owner:gorilla', { on: false });
  A.pose({ fy: 1.4 });
  await sleep(300);
  check('Without Gorilla Movement height is ignored', meIn(B, 0)?.[10] === 0);
  const rep1 = await C.rpc('report:submit', { targetId: 1, category: 'esp', explanation: 'sees through walls' });
  const rep2 = await A.rpc('report:submit', { targetId: 1, category: 'invisibility', explanation: '' });
  const esp = await A.rpc('owner:esp');
  const bob = esp.players?.find((x) => x.id === 1);
  check('New ESP and Invisibility report categories are accepted', rep1.ok && rep2.ok, rep1.error || rep2.error);
  check('ESP counts ESP and Invisibility reports per player', bob && bob.esp === 1 && bob.invis === 1, JSON.stringify(bob));
  const mc = await A.rpc('owner:modcheck');
  const carol = mc.rows?.find((x) => x.id === 2), bobRow = mc.rows?.find((x) => x.id === 1);
  check('Mod Checker counts denied owner actions', carol && carol.counts.denied >= 4 && bobRow.counts.denied >= 4, JSON.stringify(carol));
  check('Mod Checker counts walking into a forbidden room', bobRow && bobRow.counts.restricted >= 1, JSON.stringify(bobRow?.counts));

  // SETTINGS tab
  const hn = await A.rpc('owner:hideName', { on: true });
  const upd = await B.waitFor('player:update', (d) => d.id === 0 && d.name === '???', 2000);
  check('Hide Name shows "???" to everyone else', hn.ok && !!upd);
  await A.rpc('owner:hideName', { on: false });
  const ua = await A.rpc('owner:unlockAll');
  await sleep(500);
  const { ITEMS } = await import('../shared/catalog.js');
  check('Unlock All Cosmetics grants every item', ua.ok && ITEMS.every((it) => A.profile.inventory.includes(it.id)), `${ua.granted} granted`);

  // CUSTOM WEAPONS tab
  const bad = await A.rpc('owner:weapon:save', { spec: { kind: 'nuke' } });
  const sv = await A.rpc('owner:weapon:save', { spec: { kind: 'katana', size: 'L', color: 0x1a1a1e, glow: 0x30ff70, name: 'Goat Buster' } });
  const eq = await A.rpc('owner:weapon:equip', { id: sv.id });
  const wupd = await B.waitFor('player:update', (d) => d.id === 0 && d.weapon?.name === 'Goat Buster', 2000);
  check('Build Weapons: invalid parts rejected, a custom katana is saved and equipped', !bad.ok && sv.ok && eq.ok && eq.weapon.kind === 'katana', bad.error);
  check('Other players see the Owner holding the custom weapon', !!wupd);
  const listed = await A.rpc('owner:state');
  check('Choose Weapon lists the saved weapon', listed.weapons.some((w) => w.id === sv.id && w.name === 'Goat Buster'));
  await A.rpc('owner:weapon:effect', { effect: 'freeze' });
  // step out to the staff room and hit Bob
  await A.rpc('interact', { id: 'owner_exit' });
  await sleep(300);
  await A.walk([[-10, 13.4], [-10, 11.4], [-10.2, 9.6]]);
  await B.walk([[-10.2, 8.2]]);
  A.lookAt(B.pos.x, B.pos.z);
  await sleep(250);
  const h1 = await A.rpc('owner:hit', { targetId: 1 });
  const hfx = await B.waitFor('fx', (d) => d.type === 'weapon_hit' && d.target === 1, 1500);
  check('Weapon hit with FREEZE effect lands on Bob', h1.ok && h1.hit && hfx?.effect === 'freeze', JSON.stringify(h1));
  B.events = [];
  const bx = B.pos.x;
  B.pos.x += 0.4; B.pose();
  const corr = await B.waitFor('correct', () => true, 1500);
  check('A frozen player cannot move', !!corr && Math.abs(corr.x - bx) < 0.05, JSON.stringify(corr));
  if (corr) B.pos.x = corr.x;
  await sleep(2600);
  await A.rpc('owner:weapon:effect', { effect: 'knockback' });
  const bBefore = { ...B.pos };
  A.lookAt(B.pos.x, B.pos.z);
  await sleep(300);
  const h2 = await A.rpc('owner:hit', { targetId: 1 });
  const kb = await B.waitFor('teleport', (d) => d.reason === 'knockback', 1500);
  check('KNOCKBACK effect shoves Bob away from the Owner', h2.ok && h2.hit && !!kb && Math.hypot(kb.x - A.pos.x, kb.z - A.pos.z) > Math.hypot(bBefore.x - A.pos.x, bBefore.z - A.pos.z) + 1, JSON.stringify(kb));
  const far = await A.rpc('owner:hit', { targetId: 2 });
  check('Weapons cannot hit someone out of range', far.ok && !far.hit);
  await A.rpc('owner:weapon:equip', { id: null });

  // MONSTER CONTROL tab
  const fz = await A.rpc('owner:monster', { monster: 'gary', action: 'freeze', on: true });
  await sleep(250);
  check('Freeze Gary', fz.ok && fz.gary.ctl.freeze && B.snap.g.fz === 1);
  await A.rpc('owner:monster', { monster: 'gary', action: 'freeze', on: false });
  const run = await A.rpc('owner:monster', { monster: 'fredrick', action: 'run', on: true });
  const tg = await A.rpc('owner:monster', { monster: 'fredrick', action: 'target', on: true, targetId: 2 });
  await sleep(400);
  check('Target (Player): Fredrick wakes up and hunts Carol', run.ok && tg.ok && tg.fredrick.ctl.target === 2 && B.snap.f.st !== 'sleeping', JSON.stringify(tg.fredrick));
  const cl = await A.rpc('owner:monster', { monster: 'fredrick', action: 'target', on: true, targetId: null });
  await A.rpc('owner:monster', { monster: 'fredrick', action: 'run', on: false });
  check('Target can be cleared', cl.ok && cl.fredrick.ctl.target === null);
  C.events = [];
  const sw = await A.rpc('owner:monster', { monster: 'gary', action: 'switch', on: true, targetId: 2 });
  const ctp = await C.waitFor('teleport', (d) => d.reason === 'switch', 2000);
  check('Switch: Carol trades places with Gary', sw.ok && !!ctp && ctp.lv === 'basement' && sw.gary.level === 'surface', JSON.stringify(ctp));
  await A.rpc('staff:monster', { monster: 'gary', action: 'reset' });

  // SHAPESHIFTER tab
  const sf = await A.rpc('owner:shape', { shape: 'fredrick' });
  A.pose({ hh: 2.25 });
  await sleep(350);
  const sA = meIn(B, 0);
  check('Shapeshift into Fredrick: flag synced and the real Fredrick steps aside', sf.ok && sA && (sA[7] & 128) && B.snap.f.st === 'possessed', JSON.stringify(sA));
  check('Fredrick shape is taller', sA && sA[3] > 2.1, sA && sA[3]);
  B.events = [];
  A.lookAt(B.pos.x, B.pos.z);
  await B.walk([[A.pos.x + 1.2, A.pos.z]]);
  const claw = await A.rpc('owner:claw', { targetId: 1 });
  const bc = await B.waitFor('caught', (d) => d.id === 1, 1500);
  const sc = B.events.find((e) => e.ev === 'teleport' && e.data.reason === 'scratch');
  check('Fredrick claws only scratch and shove (no catch, no jumpscare)', claw.ok && claw.hit && !bc && !!sc && !B.events.some((e) => e.ev === 'caught'), JSON.stringify(sc?.data));
  const sg = await A.rpc('owner:shape', { shape: 'gary' });
  await sleep(300);
  const sG = meIn(C, 0) || meIn(B, 0);
  check('Shapeshift into Gary: flag synced and the real Gary is hidden', sg.ok && sG && (sG[7] & 256) && !(sG[7] & 128) && B.snap.g.s === 0 && B.snap.f.st !== 'possessed', JSON.stringify(sG));
  A.events = [];
  const want = { x: A.pos.x, z: A.pos.z - 3 };
  const tp = await A.rpc('owner:tp', want);
  const atp = await A.waitFor('teleport', (d) => d.reason === 'tp_gun', 1500);
  check('Gary TP gun teleports the Owner to a visible spot', tp.ok && !!atp && Math.abs(atp.z - want.z) < 0.01 && Math.abs(atp.x - want.x) < 0.01, JSON.stringify(atp));
  await sleep(1000);
  const tpWall = await A.rpc('owner:tp', { x: -16, z: A.pos.z - 2 });
  check('TP gun cannot shoot through walls', !tpWall.ok, tpWall.error);
  const sb = await A.rpc('owner:shape', { shape: null });
  await sleep(300);
  check('Change back restores normal Owner and monsters', sb.ok && !(meIn(B, 0)[7] & 384) && B.snap.g.s === 1);

  // Fredrick picks people up, carries them anywhere, throws them, and makes them explode
  const ng = await A.rpc('owner:grab', { targetId: 1 });
  const cg = await C.rpc('owner:grab', { targetId: 1 });
  const ce = await C.rpc('owner:explode');
  check('Only the Owner as Fredrick can pick people up or explode them', !ng.ok && /only fredrick/i.test(ng.error) && !cg.ok && !ce.ok, ng.error);
  await A.walk([[-9.5, 7]]);
  await openStaffDoor(A);
  await A.walk([[-6.5, 7], [-4.5, 6.6]]);
  // Bob is still in the staff room (claws only shoved him), so he walks out the same door
  await B.walk([[-9.5, 7]]);
  await openStaffDoor(B);
  await B.walk([[-6.5, 7], [-3.4, 5.6]]);
  await A.rpc('owner:shape', { shape: 'fredrick' });
  A.lookAt(B.pos.x, B.pos.z);
  await sleep(300);
  B.events = [];
  const gr = await A.rpc('owner:grab', { targetId: 1 });
  const cev = await B.waitFor('carry', (d) => d.id === 1 && d.by === 0, 1500);
  await sleep(250);
  check('Fredrick picks Bob up', gr.ok && gr.grabbed && !!cev && (meIn(B, 1)?.[7] & 2048) && (meIn(B, 0)?.[7] & 4096), JSON.stringify(gr));
  const held = meIn(C, 1);
  check('Bob is held off the ground in front of Fredrick', held && held[10] > 0.5 && Math.hypot(held[2] - A.pos.x, held[4] - A.pos.z) < 1.0, JSON.stringify(held));
  B.events = [];
  B.pos.x += 3; B.pose();
  await sleep(300);
  const stillHeld = meIn(C, 1);
  const bi = await B.rpc('interact', { id: 'hatch' });
  check('A carried player cannot walk away or use anything', Math.hypot(stillHeld[2] - A.pos.x, stillHeld[4] - A.pos.z) < 1.0 && !B.events.some((e) => e.ev === 'correct') && !bi.ok && /holding you/i.test(bi.error), bi.error);
  B.events = [];
  const hatch = await A.rpc('interact', { id: 'hatch' });
  const btp = await B.waitFor('teleport', (d) => d.reason === 'carry', 2000);
  await sleep(300);
  check('Carrying someone down the basement hatch brings them along', hatch.ok && !!btp && btp.lv === 'basement' && meIn(C, 1)?.[1] === 1 && (meIn(C, 1)?.[7] & 2048), JSON.stringify(btp));
  await A.walk([[A.pos.x + 1.5, A.pos.z - 1.5]]);
  await sleep(300);
  const moved = meIn(C, 1);
  check('The carried player moves with Fredrick', moved && Math.hypot(moved[2] - A.pos.x, moved[4] - A.pos.z) < 1.0, JSON.stringify(moved));
  B.events = [];
  const th = await A.rpc('owner:drop', { mode: 'throw' });
  const thr = await B.waitFor('teleport', (d) => d.reason === 'throw', 1500);
  await sleep(300);
  check('Throw: Bob lands a few meters away and is free again', th.ok && th.dropped && !!thr && Math.hypot(thr.x - A.pos.x, thr.z - A.pos.z) > 1.5 && !(meIn(C, 1)?.[7] & 2048), JSON.stringify(thr));
  await B.walk([[A.pos.x + 0.9, A.pos.z]]);
  A.lookAt(B.pos.x, B.pos.z);
  await sleep(700);
  const gr2 = await A.rpc('owner:grab', { targetId: 1 });
  B.events = [];
  await sleep(300);
  const ex = await A.rpc('owner:explode');
  const boom = await B.waitFor('fx', (d) => d.type === 'explosion' && d.id === 1, 1500);
  const died = await B.waitFor('caught', (d) => d.id === 1, 1500);
  await sleep(300);
  check('Grip + trigger: Bob explodes (boom for everyone, then he respawns)', gr2.grabbed && ex.ok && ex.exploded && !!boom && died?.monster === 'owner_explode' && !(meIn(C, 0)?.[7] & 4096), JSON.stringify(ex));
  const ex2 = await A.rpc('owner:explode');
  check('Nothing explodes when you are not holding anyone', ex2.ok && !ex2.exploded);
  await A.rpc('owner:shape', { shape: null });
  await sleep(3000);
}

async function phase2() {
  const a = await account('alice', 'alicepass1', false);
  const b = await account('bob', 'bobpass11', false);
  check('Accounts persist across a server restart', a.status === 200 && b.status === 200);
  check('ID 0 retains OWNER after restart', a.json.player.id === 0 && a.json.player.role === 'OWNER');
  check('Staff role persists after restart', b.json.player.role === 'STAFF');
  const A = new Client('alice', a.cookie), B = new Client('bob', b.cookie);
  await A.connect(); await B.connect();
  const fs = await import('node:fs');
  const p1 = JSON.parse(fs.readFileSync('/tmp/ff-phase1.json', 'utf8'));
  check('Coins persisted exactly across restart', B.profile.coins === p1.bobCoins, `${p1.bobCoins} -> ${B.profile.coins}`);
  check('XP persisted exactly across restart', A.profile.xp === p1.aliceXp && B.profile.xp === p1.bobXp);
  check('Purchases persisted', B.profile.inventory.includes('bunny_ears') && B.profile.equipped.head === 'bunny_ears');
  check('XP persisted', A.profile.xp > 0 && B.profile.xp > 0, `alice=${A.profile.xp} bob=${B.profile.xp}`);
  check('Achievements persisted', A.profile.achievements.includes('find_bunker') && A.profile.achievements.includes('discover_bookshelf'));
  check('Vault armor persisted', A.profile.inventory.includes('shadow_armor'));
  const sess = new Client('alice-cookie', a.cookie);
  await sess.connect();
  const replaced = await A.waitFor('fatal', (d) => d.error === 'session_replaced', 2000);
  check('Second login for the same account replaces the old connection', !!replaced);
  sess.close(); A.close(); B.close();
}

try {
  if (PHASE === 1) await phase1();
  else await phase2();
} catch (err) {
  console.error('TEST CRASH', err);
  results.push({ name: 'crash', ok: false });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed (phase ${PHASE})`);
process.exit(failed.length ? 1 : 0);
