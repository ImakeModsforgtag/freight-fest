// Shop, wardrobe and VR-hand checks against a running server (run after test/run.js phase 1).
//   BASE=http://localhost:3100 node test/shop.js
import { io as ioc } from 'socket.io-client';
import { ITEMS, ITEM_MAP, SLOTS } from '../shared/catalog.js';
import { SHOP_DISPLAYS, SHOP_POINTS, INTERACT_MAP } from '../shared/world.js';

const BASE = process.env.BASE || 'http://localhost:3100';
let pass = 0, fail = 0;
const check = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  (' + d + ')' : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- static catalog / layout checks ----
const shopItems = ITEMS.filter((i) => i.shop && !i.minRole);
check('Shop sells 100+ items', shopItems.length >= 100, String(shopItems.length));
check('Shop has 25 outfits', shopItems.filter((i) => i.slot === 'body').length >= 25, String(shopItems.filter((i) => i.slot === 'body').length));
check('Every item uses a known slot', ITEMS.every((i) => SLOTS.includes(i.slot)));
const shown = new Set(SHOP_DISPLAYS.flatMap((d) => d.items.concat((d.looks || []).flat())));
check('Every displayed item exists in the catalog', [...shown].every((id) => ITEM_MAP[id]), [...shown].filter((id) => !ITEM_MAP[id]).join(','));
check('Every shop outfit is on a mannequin', shopItems.filter((i) => i.slot === 'body').every((i) => shown.has(i.id)), shopItems.filter((i) => i.slot === 'body' && !shown.has(i.id)).map((i) => i.id).join(','));
check('Each display has an inspect point', SHOP_POINTS.length >= SHOP_DISPLAYS.length && SHOP_POINTS.every((p) => INTERACT_MAP[p.id]?.kind === 'shop'));

// ---- live server ----
async function api(path, body, cookie) {
  const res = await fetch(BASE + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, json, cookie: sc ? sc.split(';')[0] : cookie };
}
const name = 'shopper' + Math.floor(Math.random() * 1e6);
let r = await api('/api/register', { username: name, password: 'shoppass1', displayName: 'Shopper' });
check('Shopper account created', r.status === 200 || r.status === 201, String(r.status));
const cookie = r.cookie;
const s = ioc(BASE, { transports: ['websocket'], extraHeaders: { cookie }, reconnection: false });
let profile = null, snap = null, seq = 1, pos = null;
s.on('profile', (p) => (profile = p));
s.on('snap', (d) => (snap = d));
s.on('teleport', (d) => { seq = d.seq; pos = { x: d.x, z: d.z }; });
s.on('correct', (d) => { seq = d.seq; pos = { x: d.x, z: d.z }; });
const hello = await new Promise((res, rej) => { s.on('hello', res); s.on('connect_error', rej); setTimeout(() => rej(new Error('timeout')), 8000); });
profile = hello.profile;
const rpc = async (m, a = {}) => { const x = await s.timeout(8000).emitWithAck('rpc', m, a); if (x?.state?.you) { seq = x.state.you.seq; pos = { x: x.state.you.x, z: x.state.you.z }; } return x; };
const join = await rpc('room:create', { name: 'Shop test', isPublic: false });
check('Shopper joined a private room', join.ok, join.error || '');
const me = join.state?.you;
pos = { x: me.x, z: me.z };
seq = me.seq;

// buy + equip one item in each new slot
await sleep(500); // joining a room can pay out the "Welcome Home" bonus first
const coins0 = profile.coins;
for (const id of ['clown_nose', 'rubber_duck']) {
  const b = await rpc('shop:buy', { itemId: id });
  check(`Bought ${ITEM_MAP[id].name} (${ITEM_MAP[id].slot})`, b.ok, b.error || '');
  const e = await rpc('inv:equip', { itemId: id });
  check(`Equipped ${ITEM_MAP[id].name} in the ${ITEM_MAP[id].slot} slot`, e.ok && e.equipped?.[ITEM_MAP[id].slot] === id, JSON.stringify(e.equipped || e.error));
}
await sleep(300);
check('Coins were charged by the server', profile.coins === coins0 - 60 - 150, `${coins0} -> ${profile.coins}`);
const tr = await rpc('inv:equip', { itemId: 'star_trail' });
check('Cannot equip a trail you do not own', !tr.ok);
const tooMuch = await rpc('shop:buy', { itemId: 'flickering_halo' });
check('Cannot buy the 1500 gold halo without the gold', !tooMuch.ok);

// walk into the shop and inspect displays
async function walkTo(tx, tz) {
  for (let i = 0; i < 300; i++) {
    const dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.05) break;
    const st = Math.min(d, 0.22);
    pos = { x: pos.x + (dx / d) * st, z: pos.z + (dz / d) * st };
    s.emit('pose', { x: pos.x, z: pos.z, yaw: 0, pitch: 0, hh: 1.6, s: seq });
    await sleep(70);
  }
}
for (const [x, z] of [[4, -6], [9.4, -6], [10.0, -7.6], [10.0, -9.6]]) await walkTo(x, z);
const fit = await rpc('interact', { id: 'fitting_room_b' });
check('Fitting room mirror opens the wardrobe', fit.ok && fit.ui === 'wardrobe', JSON.stringify(fit));
for (const [x, z] of [[10.0, -7.6], [9.6, -3.0], [9.8, -1.8]]) await walkTo(x, z);
const pt = SHOP_POINTS.find((p) => p.item === 'freight_uniform');
const insp = await rpc('interact', { id: pt.id });
check('Inspecting a mannequin opens the shop on that outfit', insp.ok && insp.ui === 'shop' && insp.item === 'freight_uniform', JSON.stringify(insp));
const far = SHOP_POINTS.find((p) => p.item === 'goat_mask');
const tooFar = await rpc('interact', { id: far.id });
check('Displays across the room are out of reach', !tooFar.ok);

// VR hands: the server clamps a hand pushed through the shop's south wall (z = 0)
await walkTo(10.6, -0.55);
s.emit('pose', { x: pos.x, z: pos.z, yaw: Math.PI, pitch: 0, hh: 1.6, s: seq, vr: true, lh: [pos.x, 1.2, 0.5, 0, 0, 0, 1, 0.5, 0.2], rh: [pos.x + 0.2, 1.2, -1.4, 0, 0, 0, 1] });
await sleep(400);
const mine = snap?.p?.find((e) => e[0] === profile.id);
const lh = mine?.[8], rh = mine?.[9];
check('Hand pushed through a wall is stopped at the wall', Array.isArray(lh) && lh[2] < -0.1, JSON.stringify(lh));
check('Finger curl is relayed with the hand', Array.isArray(lh) && lh.length === 9 && Math.abs(lh[7] - 0.5) < 0.01, JSON.stringify(lh));
check('Hand in open space is not moved', Array.isArray(rh) && Math.abs(rh[2] + 1.4) < 0.01, JSON.stringify(rh));

s.close();
console.log(`\n${pass}/${pass + fail} shop checks passed`);
process.exit(fail ? 1 : 0);
