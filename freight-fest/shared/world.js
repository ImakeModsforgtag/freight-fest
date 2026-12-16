// FREIGHT FEST world layout. Shared by the server (collision, line of sight, zones,
// interaction range checks, monster navigation) and the client (3D construction).
// Units are meters. y is up. Camera yaw 0 faces -Z (north). yaw +PI/2 faces -X.
import { ITEM_MAP } from './catalog.js';

export const LEVELS = {
  surface: { floor: 0, ceil: 4.0 },
  basement: { floor: -6, ceil: -2.3 },
  bunker: { floor: -16, ceil: -12.4 },
};
export const WALL_T = 0.25;
export const PLAYER_R = 0.3;
export const DOOR_H = 2.35;

const W = (lv, a, b, sides, open = [], h) => ({ lv, a, b, sides, open, h });
const door = (at, w, id) => ({ at, w, kind: 'door', door: id });
const arch = (at, w) => ({ at, w, kind: 'arch' });
const win = (at, w) => ({ at, w, kind: 'window' });

// sides = [material on the negative side, material on the positive side]
// Horizontal wall (constant z): neg = -z face, pos = +z face.
// Vertical wall (constant x):   neg = -x face, pos = +x face.
export const WALLS = [
  // ---------- HOUSE (surface) ----------
  W('surface', [-20, -12], [-8, -12], ['siding', 'wp_red'], [win(-14, 1.6)]),
  W('surface', [-8, -12], [8, -12], ['siding', 'wp_green'], [door(0, 1.4, 'front'), win(5.5, 1.6)]),
  W('surface', [8, -12], [20, -12], ['siding', 'shop_brick'], [win(14, 1.6)]),
  W('surface', [-20, 12], [-13, 12], ['metal', 'siding']),
  W('surface', [-13, 12], [-8, 12], ['metal', 'owner_wall'], [door(-10.0, 1.2, 'owner')]),
  // the Owner's secret annex behind the staff room (looks like a concrete utility box from outside)
  W('surface', [-13, 16.5], [-8, 16.5], ['owner_wall', 'concrete']),
  W('surface', [-13, 12], [-13, 16.5], ['concrete', 'owner_wall']),
  W('surface', [-8, 12], [-8, 16.5], ['owner_wall', 'concrete']),
  W('surface', [-8, 12], [8, 12], ['wp_green', 'siding'], [win(-5, 1.4), door(0, 1.4, 'backyard'), win(5, 1.4)]),
  W('surface', [8, 12], [20, 12], ['wp_kids', 'siding'], [win(14, 1.6)]),
  W('surface', [-20, -12], [-20, -2], ['siding', 'wp_red'], [win(-7, 1.6)]),
  W('surface', [-20, -2], [-20, 3], ['siding', 'wp_red']),
  W('surface', [-20, 3], [-20, 12], ['siding', 'metal']),
  W('surface', [20, -12], [20, 0], ['shop_brick', 'siding'], [win(-6, 1.6)]),
  W('surface', [20, 0], [20, 12], ['wp_kids', 'siding'], [win(6, 1.6)]),
  // interior
  W('surface', [-8, -12], [-8, -2], ['wp_red', 'wp_green'], [arch(-7, 1.8)]),
  W('surface', [-8, -2], [-8, 12], ['metal', 'wp_green'], [door(7, 1.6, 'staff')]),
  W('surface', [8, -12], [8, 0], ['wp_green', 'shop_brick'], [arch(-6, 2.2)]),
  W('surface', [8, 0], [8, 12], ['wp_green', 'wp_kids'], [door(7, 1.4, 'playroom')]),
  W('surface', [-8, 2], [8, 2], ['wp_green', 'wp_green'], [arch(0, 3.0)]),
  W('surface', [-20, -2], [-13, -2], ['wp_red', 'wp_red'], [door(-16.5, 1.4, 'bookshelf')]),
  W('surface', [-13, -2], [-8, -2], ['wp_red', 'metal']),
  W('surface', [-13, -2], [-13, 3], ['wp_red', 'metal']),
  W('surface', [-13, 3], [-13, 12], ['metal', 'metal'], [door(8, 2.4, 'vault')]),
  W('surface', [-20, 3], [-13, 3], ['wp_red', 'metal']),
  W('surface', [8, 0], [20, 0], ['shop_brick', 'wp_kids']),
  // shed
  W('surface', [16, 52], [24, 52], ['planks', 'planks'], [], 3.0),
  W('surface', [16, 60], [24, 60], ['planks', 'planks'], [], 3.0),
  W('surface', [16, 52], [16, 60], ['planks', 'planks'], [door(56, 1.2, 'shed')], 3.0),
  W('surface', [24, 52], [24, 60], ['planks', 'planks'], [win(56, 1.0)], 3.0),
  // backyard fence
  W('surface', [-40, 12], [-20, 12], ['fence', 'fence'], [], 1.8),
  W('surface', [20, 12], [40, 12], ['fence', 'fence'], [], 1.8),
  W('surface', [-40, 12], [-40, 80], ['fence', 'fence'], [], 1.8),
  W('surface', [40, 12], [40, 80], ['fence', 'fence'], [], 1.8),
  W('surface', [-40, 80], [40, 80], ['fence', 'fence'], [], 1.8),

  // ---------- BASEMENT ----------
  W('basement', [-16, -10], [16, -10], ['concrete', 'concrete'], [], 3.7),
  W('basement', [-16, 12], [16, 12], ['concrete', 'concrete'], [], 3.7),
  W('basement', [-16, -10], [-16, 12], ['concrete', 'concrete'], [], 3.7),
  W('basement', [16, -10], [16, 12], ['concrete', 'concrete'], [door(-6, 1.4, 'bunker')], 3.7),
  W('basement', [-6, -10], [-6, 12], ['concrete', 'concrete'], [arch(5, 1.6)], 3.7),
  W('basement', [8, -10], [8, 12], ['concrete', 'brick'], [arch(-3, 1.8)], 3.7),

  // ---------- BUNKER ----------
  W('bunker', [-4, 22], [4, 22], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [-4, 16], [-4, 22], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [4, 16], [4, 22], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [-16, 16], [16, 16], ['bunker', 'bunker'], [arch(0, 2.6)], 3.6),
  W('bunker', [-16, -22], [16, -22], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [-16, -22], [-16, 16], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [16, -22], [16, 16], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [-2.5, -22], [-2.5, 16], ['bunker', 'bunker'], [arch(-16, 1.6), arch(-4, 1.6), arch(9, 1.6)], 3.6),
  W('bunker', [2.5, -22], [2.5, 16], ['bunker', 'bunker'], [arch(-14, 1.6), arch(0, 1.6), door(11, 1.6, 'bunkerVault')], 3.6),
  W('bunker', [-16, -10], [-2.5, -10], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [-16, 2], [-2.5, 2], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [2.5, -6], [16, -6], ['bunker', 'bunker'], [], 3.6),
  W('bunker', [2.5, 6], [16, 6], ['bunker', 'bunker'], [], 3.6),
];

export const DOOR_META = {
  front: { type: 'locked', label: 'Front Door', style: 'wood' },
  backyard: { type: 'normal', label: 'Backyard Door', style: 'glass' },
  staff: { type: 'role', role: 'STAFF', autoClose: 6, label: 'Staff Room Door', style: 'metal' },
  playroom: { type: 'normal', label: 'Playroom Door', style: 'wood' },
  bookshelf: { type: 'secret', autoClose: 45, label: 'Bookshelf', style: 'bookshelf' },
  vault: { type: 'role', role: 'ADMIN', autoClose: 25, label: 'Staff Vault', style: 'vault' },
  shed: { type: 'normal', label: 'Shed Door', style: 'planks' },
  bunker: { type: 'portal', label: 'Heavy Metal Door', style: 'bunker', to: 'bunker_arrive' },
  bunkerVault: { type: 'code', label: 'Specimen Vault Door', style: 'bunker' },
  // only opens after the face scanner verifies player ID 0
  owner: { type: 'scan', role: 'OWNER', autoClose: 8, label: 'Wall Panel', style: 'owner' },
};

export function wallLength(w) {
  return Math.abs(w.a[0] - w.b[0]) + Math.abs(w.a[1] - w.b[1]);
}
export function isHorizontal(w) {
  return w.a[1] === w.b[1];
}

// Doors derived from wall openings.
export const DOORS = [];
for (const w of WALLS) {
  for (const o of w.open) {
    if (o.kind !== 'door') continue;
    const horiz = isHorizontal(w);
    DOORS.push({
      id: o.door,
      lv: w.lv,
      x: horiz ? o.at : w.a[0],
      z: horiz ? w.a[1] : o.at,
      axis: horiz ? 'x' : 'z',
      w: o.w,
      ...DOOR_META[o.door],
    });
  }
}
export const DOOR_MAP = Object.fromEntries(DOORS.map((d) => [d.id, d]));

// ---------- Collision / line-of-sight boxes ----------
// Each box: { minX, maxX, minZ, maxZ }
function wallBoxes(w, gapKinds) {
  const horiz = isHorizontal(w);
  const lo = horiz ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]);
  const hi = horiz ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
  const fixed = horiz ? w.a[1] : w.a[0];
  const gaps = w.open
    .filter((o) => gapKinds.includes(o.kind))
    .map((o) => [o.at - o.w / 2, o.at + o.w / 2])
    .sort((p, q) => p[0] - q[0]);
  const out = [];
  let cur = lo;
  const push = (s, e) => {
    if (e - s < 0.01) return;
    if (horiz) out.push({ minX: s, maxX: e, minZ: fixed - WALL_T / 2, maxZ: fixed + WALL_T / 2 });
    else out.push({ minX: fixed - WALL_T / 2, maxX: fixed + WALL_T / 2, minZ: s, maxZ: e });
  };
  for (const [g0, g1] of gaps) {
    if (g0 > cur) push(cur, g0);
    cur = Math.max(cur, g1);
  }
  if (cur < hi) push(cur, hi);
  return out;
}

export const SOLID = { surface: [], basement: [], bunker: [] }; // collision (windows solid)
export const OPAQUE = { surface: [], basement: [], bunker: [] }; // line of sight (windows see-through)
for (const w of WALLS) {
  SOLID[w.lv].push(...wallBoxes(w, ['door', 'arch']));
  OPAQUE[w.lv].push(...wallBoxes(w, ['door', 'arch', 'window']));
}

export function doorBox(d) {
  if (d.axis === 'x') return { minX: d.x - d.w / 2, maxX: d.x + d.w / 2, minZ: d.z - WALL_T / 2, maxZ: d.z + WALL_T / 2 };
  return { minX: d.x - WALL_T / 2, maxX: d.x + WALL_T / 2, minZ: d.z - d.w / 2, maxZ: d.z + d.w / 2 };
}

// 2D segment vs AABB (slab test). pad expands the box.
export function segmentHitsBox(ax, az, bx, bz, b, pad = 0) {
  const minX = b.minX - pad, maxX = b.maxX + pad, minZ = b.minZ - pad, maxZ = b.maxZ + pad;
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!clip(-dx, ax - minX)) return false;
  if (!clip(dx, maxX - ax)) return false;
  if (!clip(-dz, az - minZ)) return false;
  if (!clip(dz, maxZ - az)) return false;
  return t0 <= t1;
}

// Like segmentHitsBox, but returns the fraction (0..1) along the segment where it first enters the
// box, or null when it misses or starts inside the box.
export function segmentEntry(ax, az, bx, bz, b, pad = 0) {
  const minX = b.minX - pad, maxX = b.maxX + pad, minZ = b.minZ - pad, maxZ = b.maxZ + pad;
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!clip(-dx, ax - minX) || !clip(dx, maxX - ax) || !clip(-dz, az - minZ) || !clip(dz, maxZ - az)) return null;
  if (t0 > t1 || t0 <= 0) return null;
  return t0;
}

// How far (0..1) a reach from a to b can go before touching a wall, window or closed door.
// Used to stop VR hands (and anything held in them) from passing through walls.
export function reachFraction(lv, ax, az, bx, bz, doorsOpen, pad = 0) {
  let t = 1;
  for (const b of SOLID[lv] || []) {
    const e = segmentEntry(ax, az, bx, bz, b, pad);
    if (e !== null && e < t) t = e;
  }
  for (const d of DOORS) {
    if (d.lv !== lv) continue;
    const open = d.type === 'portal' ? false : doorsOpen && doorsOpen[d.id];
    if (open) continue;
    const e = segmentEntry(ax, az, bx, bz, doorBox(d), pad);
    if (e !== null && e < t) t = e;
  }
  return t;
}

// Returns true if a straight line between two points on a level crosses any wall or closed door.
export function blocked(lv, ax, az, bx, bz, doorsOpen, { opaque = false, pad = 0 } = {}) {
  const list = (opaque ? OPAQUE : SOLID)[lv] || [];
  for (const b of list) if (segmentHitsBox(ax, az, bx, bz, b, pad)) return true;
  for (const d of DOORS) {
    if (d.lv !== lv) continue;
    const open = d.type === 'portal' ? false : doorsOpen && doorsOpen[d.id];
    if (!open && segmentHitsBox(ax, az, bx, bz, doorBox(d), pad)) return true;
  }
  return false;
}

// ---------- Zones ----------
export const ZONES = [
  { id: 'main_room', lv: 'surface', name: 'Main Room', x0: -8, x1: 8, z0: -12, z1: 2 },
  { id: 'rear_hall', lv: 'surface', name: 'Rear Hall', x0: -8, x1: 8, z0: 2, z1: 12 },
  { id: 'library', lv: 'surface', name: 'Library', x0: -20, x1: -8, z0: -12, z1: -2 },
  { id: 'secret_room', lv: 'surface', name: 'Secret Room', x0: -20, x1: -13, z0: -2, z1: 3 },
  { id: 'vault_room', lv: 'surface', name: 'Staff Vault', x0: -20, x1: -13, z0: 3, z1: 12, restrict: 'ADMIN' },
  { id: 'staff_room', lv: 'surface', name: 'Staff Room', x0: -13, x1: -8, z0: -2, z1: 12, restrict: 'STAFF' },
  { id: 'shop', lv: 'surface', name: 'Shop', x0: 8, x1: 20, z0: -12, z1: 0 },
  { id: 'playroom', lv: 'surface', name: 'Playroom', x0: 8, x1: 20, z0: 0, z1: 12 },
  { id: 'shed', lv: 'surface', name: 'Old Shed', x0: 16, x1: 24, z0: 52, z1: 60 },
  { id: 'owner_room', lv: 'surface', name: '???', x0: -13, x1: -8, z0: 12, z1: 16.5, restrict: 'OWNER' },
  { id: 'backyard', lv: 'surface', name: 'Backyard', x0: -40, x1: 40, z0: 12, z1: 80, outdoor: true },
  { id: 'basement_main', lv: 'basement', name: 'Basement Storage', x0: -6, x1: 8, z0: -10, z1: 12 },
  { id: 'drawing_storage', lv: 'basement', name: 'Drawing Storage', x0: -16, x1: -6, z0: -10, z1: 12 },
  { id: 'boiler_room', lv: 'basement', name: 'Boiler Room', x0: 8, x1: 16, z0: -10, z1: 12 },
  { id: 'bunker_entrance', lv: 'bunker', name: 'Bunker Entrance', x0: -4, x1: 4, z0: 16, z1: 22 },
  { id: 'bunker_hall', lv: 'bunker', name: 'Bunker Hallway', x0: -2.5, x1: 2.5, z0: -22, z1: 16 },
  { id: 'bunker_lab_a', lv: 'bunker', name: 'Laboratory A', x0: -16, x1: -2.5, z0: -22, z1: -10 },
  { id: 'bunker_storage', lv: 'bunker', name: 'Bunker Storage', x0: -16, x1: -2.5, z0: -10, z1: 2 },
  { id: 'bunker_research', lv: 'bunker', name: 'Research Rooms', x0: -16, x1: -2.5, z0: 2, z1: 16 },
  { id: 'bunker_control', lv: 'bunker', name: 'Control Room', x0: 2.5, x1: 16, z0: -22, z1: -6 },
  { id: 'bunker_lab_b', lv: 'bunker', name: 'Laboratory B', x0: 2.5, x1: 16, z0: -6, z1: 6 },
  { id: 'bunker_vault', lv: 'bunker', name: 'Specimen Vault', x0: 2.5, x1: 16, z0: 6, z1: 16 },
];

export function zoneAt(lv, x, z, pad = 0) {
  for (const zn of ZONES) {
    if (zn.lv !== lv) continue;
    if (x >= zn.x0 - pad && x <= zn.x1 + pad && z >= zn.z0 - pad && z <= zn.z1 + pad) return zn;
  }
  return null;
}

export const SPAWNS = [
  [0, -6], [1.4, -6], [-1.4, -6], [0, -4.6], [1.4, -4.6], [-1.4, -4.6], [0, -7.4], [2.6, -5.3], [-2.4, -7.2], [2.4, -7.4],
];
export const SPAWN_YAW = Math.PI / 2; // facing the fireplace

export const TELEPORTS = {
  basement_arrive: { lv: 'basement', x: -4, z: 9.4, yaw: 0 },
  basement_leave: { lv: 'surface', x: -4, z: 9.5, yaw: 0 },
  bunker_arrive: { lv: 'bunker', x: 0, z: 19.4, yaw: 0 },
  bunker_leave: { lv: 'basement', x: 14.4, z: -6, yaw: Math.PI / 2 },
  staff_eject: { lv: 'surface', x: -6.3, z: 7, yaw: -Math.PI / 2 },
  vault_eject: { lv: 'surface', x: -10.5, z: 8, yaw: -Math.PI / 2 },
  owner_eject: { lv: 'surface', x: -10.0, z: 10.6, yaw: 0 },
};

// ---------- Collectibles (one-time per player) ----------
export const COLLECTIBLES = [
  { id: 'old_coin', name: 'Old Silver Coin', lv: 'surface', x: -3.3, y: 0.04, z: -1.15 },
  { id: 'music_box', name: 'Broken Music Box', lv: 'surface', x: 18.6, y: 0.62, z: 10.3 },
  { id: 'doll_head', name: 'Porcelain Doll Head', lv: 'surface', x: -19.2, y: 0.08, z: -8.9 },
  { id: 'rusty_key', name: 'Rusty Key', lv: 'surface', x: 19.0, y: 0.84, z: 59.0 },
  { id: 'gary_button', name: 'Gary\'s Lost Button Eye', lv: 'basement', x: -15.2, y: 0.04, z: 11.2 },
  { id: 'goat_bell', name: 'Tarnished Goat Bell', lv: 'surface', x: -5.5, y: 0.05, z: 44.5 },
  { id: 'film_reel', name: 'Unlabeled Film Reel', lv: 'surface', x: -19.3, y: 0.06, z: -1.3 },
  { id: 'lab_badge', name: 'Lab Access Badge', lv: 'bunker', x: -14.6, y: 0.9, z: -20.8 },
  { id: 'cassette', name: 'Warped Cassette', lv: 'basement', x: 15.2, y: 0.05, z: 11.2 },
  { id: 'birthday_candle', name: 'Birthday Candle', lv: 'surface', x: 7.2, y: 0.05, z: 11.3 },
  { id: 'watcher_photo', name: 'Blurry Photograph', lv: 'bunker', x: -15.2, y: 0.05, z: 15.2 },
  { id: 'brass_compass', name: 'Brass Compass', lv: 'surface', x: -30, y: 0.05, z: 70 },
];

// ---------- Daily trinkets (8 chosen per day from these spots) ----------
export const TRINKET_SPOTS = [
  ['surface', -6.9, -11.2], ['surface', 1.1, 1.5], ['surface', 6.5, 2.7], ['surface', -6.9, 11.2],
  ['surface', -19.3, -4.6], ['surface', -9.1, -2.8], ['surface', 11.0, -10.3], ['surface', 19.2, 11.3],
  ['surface', 9.0, 3.6], ['surface', -30, 20], ['surface', 25, 40], ['surface', 5, 62],
  ['surface', -20, 72], ['surface', 30, 76], ['basement', -15.2, -9.2], ['basement', 7.3, -8.8],
  ['basement', 15.2, 10.9], ['basement', -2.2, 11.3], ['basement', -7.0, -0.2], ['basement', 11, -9.3],
];
export const TRINKETS_PER_DAY = 8;

// ---------- Synced grabbable objects ----------
export const GRABBABLES = [
  { id: 'teddy', type: 'teddy', lv: 'surface', x: 14.5, y: 0.62, z: 4.5 },
  { id: 'ball', type: 'ball', lv: 'surface', x: 4, y: 0.14, z: 20 },
  { id: 'duck', type: 'duck', lv: 'surface', x: 6, y: 0.06, z: 4.2 },
  { id: 'toy_car', type: 'toy_car', lv: 'surface', x: -1.6, y: 0.05, z: -1.0 },
  { id: 'doll', type: 'doll', lv: 'surface', x: -10.5, y: 0.1, z: -10.6 },
  { id: 'bucket', type: 'bucket', lv: 'surface', x: 21, y: 0.0, z: 57.4 },
  { id: 'skull', type: 'skull', lv: 'bunker', x: 9, y: 0.95, z: 0 },
];

// ---------- The shop: "Provisions (for the night shift)" ----------
// Every display can be walked up to and inspected; it opens the shop on that item.
const HP = Math.PI / 2;
const SD = (type, x, z, rot, items, extra = {}) => ({ type, x, z, rot, items: [].concat(items), ...extra });
export const SHOP_DISPLAYS = [
  // glass cases along the north wall
  SD('glass_case', 11.7, -11.3, 0, 'vhs_head'), SD('glass_case', 12.8, -11.3, 0, 'plague_mask'), SD('glass_case', 13.9, -11.3, 0, 'flickering_halo'),
  SD('glass_case', 15.0, -11.3, 0, 'haunted_lantern'), SD('glass_case', 16.1, -11.3, 0, 'broken_doll'), SD('glass_case', 17.2, -11.3, 0, 'goat_mask'),
  // free standing cases
  SD('glass_case', 11.8, -8.9, 0, 'astronaut_helmet'), SD('glass_case', 13.1, -8.9, 0, 'pumpkin_head'), SD('glass_case', 14.4, -8.9, 0, 'glowing_crown'),
  // outfit mannequins along the south wall (complete looks)
  SD('outfit_mannequin', 9.0, -0.7, Math.PI, ['freight_uniform', 'miner_helmet']), SD('outfit_mannequin', 10.1, -0.7, Math.PI, ['conductor_uniform', 'conductor_cap']),
  SD('outfit_mannequin', 11.2, -0.7, Math.PI, ['night_janitor', 'beanie']), SD('outfit_mannequin', 12.3, -0.7, Math.PI, ['yellow_raincoat']),
  SD('outfit_mannequin', 13.4, -0.7, Math.PI, ['cowboy_outfit', 'cowboy_hat']), SD('outfit_mannequin', 14.5, -0.7, Math.PI, ['firefighter']),
  SD('outfit_mannequin', 15.6, -0.7, Math.PI, ['tuxedo', 'top_hat', 'cool_shades']), SD('outfit_mannequin', 16.7, -0.7, Math.PI, ['creepy_clown', 'clown_nose', 'party_hat']),
  SD('outfit_mannequin', 17.8, -0.7, Math.PI, ['pajamas', 'teddy_backpack']), SD('outfit_mannequin', 18.9, -0.7, Math.PI, ['letterman_jacket', 'fake_mustache']),
  // double sided row in the middle of the room
  SD('outfit_mannequin', 13.8, -3.55, Math.PI, ['hazmat_suit', 'gas_mask']), SD('outfit_mannequin', 14.8, -3.55, Math.PI, ['frozen_explorer', 'beanie']),
  SD('outfit_mannequin', 15.8, -3.55, Math.PI, ['scarecrow']), SD('outfit_mannequin', 16.8, -3.55, Math.PI, ['mascot_costume']),
  SD('outfit_mannequin', 17.8, -3.55, Math.PI, ['ninja_suit', 'bandit_mask']),
  SD('outfit_mannequin', 13.8, -2.85, 0, ['monster_costume', 'devil_horns', 'dragon_wings']), SD('outfit_mannequin', 14.8, -2.85, 0, ['halloween_costume', 'ghost_hood']),
  SD('outfit_mannequin', 15.8, -2.85, 0, ['survivor_outfit', 'eye_patch']), SD('outfit_mannequin', 16.8, -2.85, 0, ['neon_outfit', 'cat_ears', 'angel_wings']),
  SD('outfit_mannequin', 17.8, -2.85, 0, ['explorer_outfit', 'oversized_glasses']),
  // by the east wall
  SD('outfit_mannequin', 19.35, -2.9, -HP, ['flannel_outfit', 'antlers']), SD('outfit_mannequin', 19.35, -1.9, -HP, ['sweater_vest', 'chef_hat']),
  // featured stage
  SD('display_stage', 11.6, -5.4, 0, ['ghost_hunter', 'plague_doctor', 'astronaut_suit'], { looks: [['ghost_hunter', 'glowstick_pack', 'miner_helmet'], ['plague_doctor', 'plague_mask', 'shadow_cloak'], ['astronaut_suit', 'astronaut_helmet', 'jetpack']] }),
  // shelves and racks
  SD('shop_shelf', 19.6, -10.1, -HP, ['miner_helmet', 'conductor_cap', 'cowboy_hat', 'wizard_hat', 'top_hat', 'viking_helmet', 'party_hat', 'traffic_cone']),
  SD('pet_shelf', 8.35, -3.7, HP, ['ghost_buddy', 'crow_companion', 'bat_companion', 'pumpkin_spirit', 'glow_wisp', 'rubber_duck', 'mini_ufo', 'haunted_lantern']),
  SD('tool_rack', 8.15, -1.7, HP, ['flashlight', 'lantern', 'camera', 'ghost_detector', 'monster_radar', 'noise_maker', 'toy_hammer', 'glow_stick']),
];
// interaction points for each display (shelves get one point per item)
function shopPoints() {
  const out = [];
  SHOP_DISPLAYS.forEach((d, i) => {
    if (d.type === 'shop_shelf' || d.type === 'pet_shelf' || d.type === 'tool_rack') {
      const n = d.items.length;
      d.items.forEach((item, k) => {
        const col = k % 4, row = Math.floor(k / 4);
        const lx = -0.7 + col * 0.47, ly = d.type === 'tool_rack' ? 1.7 - row * 0.5 : 1.1 + row * 0.6;
        const fx = Math.sin(d.rot), fz = Math.cos(d.rot), rx = Math.cos(d.rot), rz = -Math.sin(d.rot);
        out.push({ id: `shopitem:${i}:${k}`, x: d.x + rx * lx + fx * 0.3, y: ly, z: d.z + rz * lx + fz * 0.3, item, r: 1.3 + n * 0 });
      });
    } else if (d.type === 'display_stage') {
      d.looks.forEach((look, k) => {
        const a = (k / 3) * Math.PI * 2 + Math.PI;
        out.push({ id: `shopitem:${i}:${k}`, x: d.x + Math.sin(a) * 0.65, y: 1.2, z: d.z + Math.cos(a) * 0.65, item: look[0], r: 1.9 });
      });
    } else out.push({ id: `shopitem:${i}`, x: d.x, y: d.type === 'glass_case' ? 1.2 : 1.3, z: d.z, item: d.items[0], r: 1.7 });
  });
  return out;
}
export const SHOP_POINTS = shopPoints();

// ---------- Interactables ----------
const it = (id, kind, lv, x, y, z, r, label, extra = {}) => ({ id, kind, lv, x, y, z, r, label, ...extra });
export const INTERACTABLES = [
  ...DOORS.filter((d) => d.type !== 'portal' && d.type !== 'scan').map((d) =>
    it('door:' + d.id, 'door', d.lv, d.x, 1.3, d.z, 2.4, d.label, { door: d.id })),
  it('staff_keypad', 'door', 'surface', -7.75, 1.35, 8.3, 2.2, 'Staff Keypad', { door: 'staff' }),
  it('vault_keypad', 'door', 'surface', -12.8, 1.35, 9.85, 2.2, 'Vault Keypad', { door: 'vault' }),
  it('red_book', 'redbook', 'surface', -16.1, 1.55, -2.42, 2.2, 'Odd red book'),
  it('secret_lever', 'lever', 'surface', -15.4, 1.2, -1.8, 2.2, 'Rusty lever'),
  it('hatch', 'hatch', 'surface', -4, 0.3, 8, 2.0, 'Basement Hatch', { to: 'basement_arrive' }),
  it('ladder_up', 'ladder', 'basement', -4, 1.2, 7.8, 2.0, 'Ladder Up', { to: 'basement_leave' }),
  it('computer', 'computer', 'surface', 7.25, 1.15, -0.5, 2.4, 'Old Computer'),
  it('leaderboard', 'leaderboard', 'surface', -5, 1.8, -11.75, 4.5, 'Leaderboard'),
  it('bulletin', 'note', 'surface', 2.6, 1.6, -11.8, 2.4, 'Bulletin Board', { note: 'bulletin' }),
  it('shop_counter', 'shop', 'surface', 17.6, 1.15, -6.0, 2.6, 'Shop Counter'),
  it('fitting_room_a', 'wardrobe', 'surface', 8.8, 1.3, -11.1, 1.8, 'Fitting Room Mirror'),
  it('fitting_room_b', 'wardrobe', 'surface', 10.15, 1.3, -11.1, 1.8, 'Fitting Room Mirror'),
  ...SHOP_POINTS.map((sp) => it(sp.id, 'shop', 'surface', sp.x, sp.y, sp.z, sp.r, (ITEM_MAP[sp.item]?.name || 'Display') + ' (' + (ITEM_MAP[sp.item]?.price || 0) + ' gold)', { item: sp.item })),
  it('staff_terminal', 'staffpanel', 'surface', -10.5, 1.2, -1.2, 2.2, 'Staff Panel'),
  it('staff_costume', 'staffcostume', 'surface', -9.1, 1.2, 9.9, 2.0, 'Staff Costume Display'),
  it('owner_scanner', 'scanner', 'surface', -11.55, 1.55, 11.55, 1.6, 'Face Scanner'),
  it('owner_exit', 'ownerexit', 'surface', -11.25, 1.2, 12.45, 1.5, 'Open Panel'),
  it('owner_console', 'ownerconsole', 'surface', -10.5, 1.3, 15.5, 2.0, 'OWNER'),
  it('clock', 'clock', 'surface', 7.5, 1.6, -9.5, 2.2, 'Grandfather Clock'),
  it('tv', 'tv', 'surface', 4, 1.0, 1.3, 2.2, 'Broken TV'),
  it('fireplace', 'note', 'surface', -7.0, 0.7, -2.5, 2.2, 'Fireplace', { note: 'fireplace' }),
  it('armor_shadow', 'armor', 'surface', -19.0, 1.2, 4.6, 1.8, 'Shadow Armor', { item: 'shadow_armor' }),
  it('armor_phantom', 'armor', 'surface', -19.0, 1.2, 6.3, 1.8, 'Phantom Armor', { item: 'phantom_armor' }),
  it('armor_overlord', 'armor', 'surface', -19.0, 1.2, 8.0, 1.8, 'Overlord Armor', { item: 'overlord_armor' }),
  it('armor_void', 'armor', 'surface', -19.0, 1.2, 9.7, 1.8, 'Void Armor', { item: 'void_armor' }),
  it('armor_guardian', 'armor', 'surface', -19.0, 1.2, 11.3, 1.8, 'Guardian Armor', { item: 'guardian_armor' }),
  it('secret_cabinet', 'cabinet', 'surface', -19.4, 1.0, 1.2, 1.8, 'Locked Cabinet'),
  it('secret_computer', 'note', 'surface', -17, 1.1, 2.2, 2.0, 'Strange Old Computer', { note: 'secret_computer' }),
  it('secret_note', 'note', 'surface', -14.6, 0.95, 2.4, 1.8, 'Dusty Note', { note: 'history' }),
  it('library_note', 'note', 'surface', -11, 0.85, -7, 1.8, 'Open Journal', { note: 'library' }),
  it('playroom_note', 'note', 'surface', 19.2, 0.7, 2, 1.8, 'Note in the Toy Chest', { note: 'playroom' }),
  it('trampoline', 'trampoline', 'surface', 0, 0.7, 40, 3.4, 'Trampoline'),
  it('swing', 'swing', 'surface', -16, 1.0, 30, 2.8, 'Rusty Swing'),
  it('shed_flashlight', 'pickup', 'surface', 23.2, 1.0, 53.4, 1.8, 'Flashlight', { item: 'flashlight' }),
  it('shed_note', 'note', 'surface', 23.2, 1.0, 58.6, 1.8, 'Crumpled Note', { note: 'shed' }),
  it('shed_drawing', 'note', 'surface', 16.2, 1.6, 58.3, 1.8, 'Pinned Drawing', { note: 'shed_drawing' }),
  it('drawings_1', 'drawings', 'basement', -14, 0.5, -8, 1.8, 'Box of Drawings'),
  it('drawings_2', 'drawings', 'basement', -14, 0.5, 0, 1.8, 'Box of Drawings'),
  it('drawings_3', 'drawings', 'basement', -10, 0.5, 10.4, 1.8, 'Box of Drawings'),
  it('drawings_4', 'drawings', 'basement', -8.4, 0.5, -4, 1.8, 'Box of Drawings'),
  it('drawing_note', 'note', 'basement', -11, 0.9, 6, 1.8, 'Note on the Table', { note: 'drawings' }),
  it('gary_tag', 'note', 'basement', 3.3, 1.0, -9.2, 1.8, 'Shelf Tag', { note: 'gary_tag' }),
  it('boiler', 'boiler', 'basement', 12.5, 1.4, 2.6, 2.6, 'Old Boiler'),
  it('bunker_panel', 'keypad', 'basement', 15.75, 1.35, -4.4, 2.0, 'Rusty Panel Keypad', { target: 'bunker', digits: 6 }),
  it('bunker_door', 'portal', 'basement', 15.7, 1.2, -6, 2.0, 'Heavy Metal Door', { door: 'bunker', to: 'bunker_arrive' }),
  it('bunker_ladder', 'ladder', 'bunker', 0, 1.2, 21.6, 2.0, 'Ladder Up', { to: 'bunker_leave' }),
  it('monitors', 'monitors', 'bunker', 9, 1.4, -20.9, 2.8, 'Security Monitors'),
  it('property_map', 'map', 'bunker', 15.75, 1.8, -14, 2.8, 'Property Map'),
  it('control_files', 'note', 'bunker', 5, 0.95, -20.8, 1.8, 'Control Room Files', { note: 'control' }),
  it('research_fredrick', 'note', 'bunker', -9, 0.95, 8, 1.8, 'Research File: F-87', { note: 'research_fredrick' }),
  it('research_gary', 'note', 'bunker', -13, 0.95, 14, 1.8, 'Research File: G-21', { note: 'research_gary' }),
  it('research_owners', 'note', 'bunker', -6, 0.95, 3.6, 1.8, 'Family Records', { note: 'research_owners' }),
  it('lab_log', 'note', 'bunker', -9, 1.0, -16, 1.8, 'Lab Log', { note: 'lab_log' }),
  it('experiment_log', 'note', 'bunker', 12, 1.0, 0, 1.8, 'Experiment Record', { note: 'experiment' }),
  it('tank', 'note', 'bunker', -13.2, 1.2, -12.2, 2.2, 'Cracked Containment Tank', { note: 'tank' }),
  it('bunker_vault_keypad', 'keypad', 'bunker', 2.2, 1.35, 12.4, 2.0, 'Vault Keypad', { target: 'bunkerVault', digits: 4 }),
  it('vault_chest', 'vaultchest', 'bunker', 12, 0.6, 13, 2.0, 'Specimen Vault Chest'),
  ...COLLECTIBLES.map((c) => it('col:' + c.id, 'collectible', c.lv, c.x, c.y, c.z, 1.6, c.name, { col: c.id })),
];
export const INTERACT_MAP = Object.fromEntries(INTERACTABLES.map((i) => [i.id, i]));

// ---------- Props (client builds them; colliders are derived) ----------
const P = (type, lv, x, z, rot = 0, extra = {}) => ({ type, lv, x, z, rot, ...extra });
const H = Math.PI / 2;
export const PROPS = [
  // main room
  P('fireplace', 'surface', -7.55, -2.5, H), P('rug', 'surface', -4.6, -2.5, H),
  P('couch', 'surface', -3.6, -2.5, -H), P('couch', 'surface', -5.2, 0.9, Math.PI),
  P('armchair', 'surface', -5.4, -5.8, 0), P('coffee_table', 'surface', -5.4, -2.5, H),
  P('tv_stand', 'surface', 4, 1.45, Math.PI), P('clock', 'surface', 7.6, -9.5, -H),
  P('desk', 'surface', 7.2, -0.5, -H, { computer: true }), P('chair', 'surface', 6.2, -0.5, H),
  P('leaderboard', 'surface', -5, -11.86, 0), P('bulletin', 'surface', 2.6, -11.86, 0),
  P('painting', 'surface', 7.86, -4, -H, { y: 2.2, art: 0 }), P('painting', 'surface', -7.86, -10.2, H, { y: 2.3, art: 1 }),
  P('painting', 'surface', -5, 1.86, Math.PI, { y: 2.4, art: 2 }),
  P('side_table', 'surface', -7.35, -9, 0, { lamp: true }), P('boxes', 'surface', 7.3, -11.3, 0),
  P('toy_blocks', 'surface', 1.6, -3.2, 0), P('toy_train', 'surface', 3, -8.4, 0.4),
  P('chandelier', 'surface', 0, -5, 0), P('chandelier', 'surface', 0, 7, 0),
  // rear hall
  P('hatch', 'surface', -4, 8, 0), P('coat_rack', 'surface', 7.3, 3, 0), P('boxes', 'surface', 6.8, 11, 0),
  P('boxes', 'surface', 5.7, 11.2, 0.3, { small: true }), P('side_table', 'surface', -7.35, 3.6, 0),
  P('boots', 'surface', 1.8, 11.6, 0), P('broken_chair', 'surface', -6.4, 10.8, 0.7),
  P('painting', 'surface', -7.86, 4.2, H, { y: 2.2, art: 3 }), P('porch', 'surface', 0, 13.3, 0),
  // library
  P('bookshelf', 'surface', -17.6, -11.75, 0), P('bookshelf', 'surface', -11, -11.75, 0),
  P('bookshelf', 'surface', -19.75, -10.4, H), P('bookshelf', 'surface', -19.75, -3.8, H),
  P('bookshelf', 'surface', -13.4, -2.25, Math.PI), P('bookshelf', 'surface', -10.7, -2.25, Math.PI),
  P('reading_chair', 'surface', -14, -6, 0.8), P('desk', 'surface', -11, -7, 0), P('globe', 'surface', -17, -5.5, 0),
  P('books_pile', 'surface', -15, -9.2, 0), P('books_pile', 'surface', -12.2, -4.6, 1),
  // secret room
  P('old_desk', 'surface', -17, 2.55, Math.PI), P('cabinet', 'surface', -19.6, 1.2, H), P('small_table', 'surface', -14.6, 2.45, 0),
  P('painting', 'surface', -19.86, 0, H, { y: 2.2, art: 4 }), P('painting', 'surface', -13.14, 0.5, -H, { y: 2.2, art: 5 }),
  P('painting', 'surface', -15.2, 2.86, Math.PI, { y: 2.3, art: 6 }), P('lever', 'surface', -15.4, -1.86, 0),
  // staff room
  P('staff_terminal', 'surface', -10.5, -1.55, 0), P('display_case', 'surface', -12.45, 1.5, H, { item: 'golden_staff_crown' }),
  P('display_case', 'surface', -12.45, 4, H, { item: 'staff_kick_hammer' }), P('display_case', 'surface', -12.45, 11, H, { item: 'staff_gloves' }),
  P('staff_mannequin', 'surface', -8.65, 9.9, -H), P('staff_sign', 'surface', -7.85, 7, -H),
  P('face_scanner', 'surface', -11.55, 11.845, Math.PI),
  // owner room
  P('owner_console', 'surface', -10.5, 16.0, Math.PI), P('owner_exit_panel', 'surface', -11.25, 12.13, 0),
  P('matrix_wall', 'surface', -12.86, 14.25, H), P('matrix_wall', 'surface', -8.14, 14.25, -H),
  P('server_rack', 'surface', -12.45, 15.95, Math.PI), P('server_rack', 'surface', -8.55, 15.95, Math.PI),
  P('specimen_tube', 'surface', -12.25, 13.1, H, { monster: 'fredrick' }), P('specimen_tube', 'surface', -8.75, 13.1, -H, { monster: 'gary' }),
  P('neon_sign', 'surface', -10.5, 16.37, Math.PI, { text: 'OWNER', y: 3.2, color: '#3a8cff' }),
  P('annex_roof', 'surface', -10.5, 14.25, 0),
  P('keypad', 'surface', -7.86, 8.3, -H, { y: 1.35 }), P('keypad', 'surface', -12.86, 9.85, -H, { y: 1.35, scanner: true }),
  P('crate', 'surface', -8.7, 4, 0), P('crate', 'surface', -8.7, 4.9, 0.2, { small: true }),
  // vault room
  P('armor_stand', 'surface', -19.3, 4.6, H, { item: 'shadow_armor' }), P('armor_stand', 'surface', -19.3, 6.3, H, { item: 'phantom_armor' }),
  P('armor_stand', 'surface', -19.3, 8.0, H, { item: 'overlord_armor' }), P('armor_stand', 'surface', -19.3, 9.7, H, { item: 'void_armor' }),
  P('armor_stand', 'surface', -19.3, 11.3, H, { item: 'guardian_armor' }), P('gold_pile', 'surface', -15, 11, 0),
  // shop ("Provisions")
  P('counter', 'surface', 18.0, -6.0, -H), P('shopkeeper', 'surface', 19.15, -6.0, -H), P('shop_sign', 'surface', 7.86, -6, H),
  P('neon_sign', 'surface', 19.87, -6.0, -H, { text: 'PROVISIONS', sub: 'for the night shift', y: 3.15 }),
  P('neon_sign', 'surface', 8.13, -6.0, H, { text: 'EXIT', sub: 'back to the house', y: 3.25, small: true }),
  P('fitting_room', 'surface', 8.8, -11.3, 0), P('fitting_room', 'surface', 10.15, -11.3, 0),
  P('ceiling_beams', 'surface', 14, -6, 0), P('shop_rug', 'surface', 14.6, -6.4, 0),
  ...SHOP_DISPLAYS.map((d) => P(d.type, 'surface', d.x, d.z, d.rot, { items: d.items, item: d.items[0], looks: d.looks })),
  // playroom
  P('toy_chest', 'surface', 19.3, 2, -H), P('rocking_horse', 'surface', 12, 9.2, 0.5), P('small_bed', 'surface', 18.6, 10.4, H),
  P('dollhouse', 'surface', 10.2, 1.1, 0), P('kids_table', 'surface', 14.5, 4.5, 0), P('toy_blocks', 'surface', 11.5, 5.5, 0),
  P('crayon_drawing', 'surface', 8.14, 3, H, { y: 1.4, art: 0 }), P('crayon_drawing', 'surface', 8.14, 10, H, { y: 1.5, art: 1 }),
  P('crayon_drawing', 'surface', 12, 11.86, Math.PI, { y: 1.3, art: 2 }), P('chandelier', 'surface', 14, 6, 0, { small: true }),
  // backyard
  P('trampoline', 'surface', 0, 40, 0), P('swing_set', 'surface', -16, 30, 0), P('shed_roof', 'surface', 20, 56, 0),
  P('workbench', 'surface', 23.3, 53.4, -H), P('shed_shelf', 'surface', 16.45, 53.6, H), P('crate', 'surface', 19, 59.2, 0),
  P('broken_chair', 'surface', 21.6, 58.6, 2.2), P('tools_wall', 'surface', 20, 52.14, 0),
  P('tree', 'surface', -30, 22, 0), P('tree', 'surface', -22, 50, 1), P('tree', 'surface', -34, 66, 2), P('tree', 'surface', 28, 26, 3),
  P('tree', 'surface', 32, 44, 4), P('tree', 'surface', 12, 70, 5), P('tree', 'surface', -8, 62, 6), P('tree', 'surface', 34, 74, 7),
  P('tree', 'surface', -26, 36, 8), P('tree', 'surface', 27, 66, 9),
  P('gnome', 'surface', -4, 16, 0.3), P('pinwheel', 'surface', 6, 18, 0), P('old_bike', 'surface', -10, 18, 0.2),
  P('birdbath', 'surface', 10, 34, 0), P('wheelbarrow', 'surface', 12, 50, 0.6), P('toy_truck', 'surface', -6, 26, 1.1),
  P('mud_path', 'surface', 0, 0, 0), P('house_roof', 'surface', 0, 0, 0), P('front_yard', 'surface', 0, 0, 0),
  // basement
  P('metal_shelf', 'basement', -2.5, -9.6, 0), P('metal_shelf', 'basement', 2, -9.6, 0), P('metal_shelf', 'basement', 5.6, -9.6, 0),
  P('box_stack', 'basement', 7.2, 5.6, 0), P('box_stack', 'basement', -5.0, -2.5, 0.2), P('covered_sofa', 'basement', -2.6, 2.6, 0),
  P('wardrobe', 'basement', -5.55, -8.4, H), P('workbench', 'basement', 0.5, 11.55, Math.PI), P('washer', 'basement', 6.9, 11.2, 0),
  P('toys_pile', 'basement', -1.8, -3.5, 0), P('ladder', 'basement', -4, 7.75, 0),
  P('drawing_box', 'basement', -14, -8, 0), P('drawing_box', 'basement', -14, 0, 0.3), P('drawing_box', 'basement', -10, 10.5, 0),
  P('drawing_box', 'basement', -8.4, -4, 0.5), P('small_table', 'basement', -11, 6, 0), P('box_stack', 'basement', -14.6, 5, 0),
  P('wall_drawings', 'basement', -15.86, 0, H), P('wall_drawings', 'basement', -6.14, -6, -H),
  P('boiler', 'basement', 12.5, 4, 0), P('pipes', 'basement', 12, 0, 0), P('bunker_panel', 'basement', 15.86, -4.4, -H),
  P('warning_sign', 'basement', 15.86, -7.4, -H), P('wires', 'basement', 0, 0, 0),
  // bunker
  P('ladder', 'bunker', 0, 21.75, 0), P('warning_sign', 'bunker', -3.86, 19, H), P('warning_sign', 'bunker', 3.86, 19, -H),
  P('warning_sign', 'bunker', -1.6, 16.14, 0, { y: 2.2 }), P('lab_table', 'bunker', -9, -16, 0), P('lab_table', 'bunker', -9, -20, 0),
  P('tank', 'bunker', -13.6, -12.6, 0), P('crate', 'bunker', -12, -7, 0.1), P('crate', 'bunker', -14.6, -1, 0),
  P('crate', 'bunker', -5.2, -8.4, 0.4, { small: true }), P('metal_shelf', 'bunker', -15.6, -4.5, H),
  P('desk', 'bunker', -9, 8, 0), P('desk', 'bunker', -13, 14, Math.PI), P('desk', 'bunker', -6, 3.6, 0),
  P('filing_cabinet', 'bunker', -15.6, 4, H), P('filing_cabinet', 'bunker', -15.6, 5, H), P('filing_cabinet', 'bunker', -3.0, 15.5, 0),
  P('console', 'bunker', 9, -21.3, 0), P('map_board', 'bunker', 15.86, -14, -H), P('chair', 'bunker', 8, -19.8, Math.PI),
  P('desk', 'bunker', 5, -20.8, 0), P('operating_table', 'bunker', 9, 0, H), P('broken_computer', 'bunker', 14.8, -4.6, -H),
  P('broken_computer', 'bunker', 14.8, 4.4, -H), P('chest', 'bunker', 12, 13.3, 0), P('metal_shelf', 'bunker', 15.6, 10, -H),
  P('security_camera', 'bunker', -2.3, 14, 0), P('security_camera', 'bunker', 2.3, -2, 0), P('security_camera', 'bunker', -2.3, -18, 0),
  P('lab_table', 'bunker', 12, -3, H),
];

// Collider footprints [width along local X, depth along local Z] for props that block movement.
export const PROP_COLLIDERS = {
  fireplace: [2.6, 0.9], couch: [2.2, 0.95], armchair: [1.0, 1.0], coffee_table: [1.2, 0.7], tv_stand: [1.4, 0.55],
  clock: [0.6, 0.5], desk: [1.6, 0.8], side_table: [0.6, 0.6], boxes: [0.9, 0.9], coat_rack: [0.5, 0.5],
  bookshelf: [2.2, 0.45], reading_chair: [1.0, 1.0], globe: [0.6, 0.6], old_desk: [1.6, 0.7], cabinet: [1.0, 0.6],
  owner_console: [1.9, 0.75], server_rack: [0.7, 0.7], specimen_tube: [0.9, 0.9],
  small_table: [1.0, 0.7], staff_terminal: [1.4, 0.7], display_case: [1.0, 0.8], staff_mannequin: [0.7, 0.7],
  crate: [0.9, 0.9], armor_stand: [0.8, 0.8], counter: [4.0, 0.9], shop_shelf: [2.2, 0.5], mannequin: [0.6, 0.6],
  pedestal: [0.6, 0.6], toy_chest: [1.2, 0.6], rocking_horse: [1.0, 0.5], small_bed: [2.0, 1.0], dollhouse: [1.2, 0.6],
  kids_table: [1.0, 1.0], trampoline: [3.8, 3.8], workbench: [1.4, 0.7], shed_shelf: [1.6, 0.45], tree: [0.8, 0.8],
  old_bike: [1.6, 0.5], birdbath: [0.7, 0.7], wheelbarrow: [1.4, 0.7], metal_shelf: [2.6, 0.6], box_stack: [1.1, 1.3],
  covered_sofa: [2.2, 0.9], wardrobe: [1.2, 0.6], washer: [0.7, 0.7], drawing_box: [0.8, 0.6], boiler: [3.0, 2.4],
  lab_table: [2.6, 1.0], tank: [1.5, 1.5], filing_cabinet: [0.6, 0.6], console: [6.0, 0.9], operating_table: [2.2, 1.0],
  broken_computer: [0.8, 0.6], chest: [1.2, 0.8], gold_pile: [1.2, 1.0],
  glass_case: [0.72, 0.72], outfit_mannequin: [0.6, 0.6], display_stage: [2.1, 2.1], pet_shelf: [2.0, 0.45], tool_rack: [1.9, 0.3],
  shopkeeper: [0.6, 0.6],
  // several boxes: [width, depth, offsetX, offsetZ] in prop space
  fitting_room: [[0.06, 1.4, -0.65, 0], [0.06, 1.4, 0.65, 0]],
};

export function propColliders() {
  const out = { surface: [], basement: [], bunker: [] };
  for (const p of PROPS) {
    const c = PROP_COLLIDERS[p.type];
    if (!c) continue;
    if (Array.isArray(c[0])) {
      // multi-box collider, rotated by the prop's (axis aligned) rotation
      const cs = Math.round(Math.cos(p.rot)), sn = Math.round(Math.sin(p.rot));
      for (const [bw, bd, ox, oz] of c) {
        const wx = p.x + ox * cs + oz * sn, wz = p.z - ox * sn + oz * cs;
        const [w2, d2] = Math.abs(sn) ? [bd, bw] : [bw, bd];
        out[p.lv].push({ minX: wx - w2 / 2, maxX: wx + w2 / 2, minZ: wz - d2 / 2, maxZ: wz + d2 / 2, prop: p.type });
      }
      continue;
    }
    let [w, d] = c;
    if (p.small) { w *= 0.75; d *= 0.75; }
    const r = Math.abs(Math.round(p.rot / H)) % 2 === 1;
    if (r) [w, d] = [d, w];
    if (Math.abs(p.rot % H) > 0.05 && Math.abs(Math.abs(p.rot % H) - H) > 0.05) {
      const m = Math.max(w, d) * 0.85; w = m; d = m; // non-axis rotation -> conservative square
    }
    out[p.lv].push({ minX: p.x - w / 2, maxX: p.x + w / 2, minZ: p.z - d / 2, maxZ: p.z + d / 2, prop: p.type });
  }
  return out;
}

// ---------- Light fixtures (client keeps a small pool of real lights and moves them to the nearest fixtures) ----------
const L = (lv, x, y, z, color, intensity, range, flicker) => ({ lv, x, y, z, color, intensity, range, flicker });
export const LIGHTS = [
  L('surface', -10.5, 3.6, 14.0, 0x30ff80, 4.5, 7, 0.08), L('surface', -10.5, 2.8, 15.9, 0x3a7aff, 3.2, 5, 0.04),
  L('surface', 0, 2.9, -5, 0xffc98a, 8, 11, 0.25), L('surface', -7.0, 0.7, -2.5, 0xff7a2a, 7, 8, 0.6),
  L('surface', -5, 3.6, -9.5, 0xffd8a0, 4, 7, 0.7), L('surface', 0, 2.9, 7, 0xffc080, 6, 9, 0.85),
  L('surface', -14, 3.5, -7, 0xffb070, 6, 9, 0.4), L('surface', -16.5, 1.3, 2.4, 0xff8a3a, 3.5, 5, 0.6),
  L('surface', -10.5, 3.5, 1.5, 0xb8ffd8, 7, 8, 0.05), L('surface', -10.5, 3.5, 9, 0xb8ffd8, 7, 8, 0.05),
  L('surface', -7.4, 2.9, 7, 0x40ff80, 2.5, 4, 0.0), L('surface', -16.5, 3.5, 7.5, 0xfff0d0, 8, 9, 0.0),
  L('surface', 12.2, 3.55, -8.6, 0xa77cff, 6.5, 9, 0.12), L('surface', 15.8, 3.55, -2.6, 0x58d8c8, 5.5, 8, 0.08),
  L('surface', 17.6, 2.7, -6.0, 0xffd6a0, 3.2, 5, 0.04), L('surface', 14, 3.4, 6, 0xffa0c0, 5, 9, 0.7),
  L('surface', 0, 3.1, 12.7, 0xffb060, 6, 10, 0.75), L('surface', 20, 2.6, 56, 0xffb060, 4, 7, 0.6),
  L('surface', 16.0, 2.6, 55, 0xffa050, 3, 6, 0.5),
  L('basement', -1, -2.65, 0, 0xffd090, 6, 9, 0.7), L('basement', -1, -2.65, 8, 0xffd090, 5, 8, 0.5),
  L('basement', -11, -2.65, 0, 0xffc080, 5, 9, 0.6), L('basement', 12, -2.65, -4, 0xffe0b0, 5, 8, 0.3),
  L('basement', 12.5, -3.4, 1.8, 0xff2a1a, 4, 7, 0.9), L('basement', -11, -2.65, 9, 0xffc080, 4, 7, 0.8), L('basement', 3.6, -2.65, -7.6, 0xffd8a0, 4, 7, 0.65),
  L('bunker', 0, -12.8, 19, 0xff2020, 6, 9, 0.6), L('bunker', 0, -12.8, 6, 0xd0e8ff, 6, 9, 0.4),
  L('bunker', 0, -12.8, -10, 0xd0e8ff, 6, 9, 0.5), L('bunker', 9, -12.8, -14, 0x7ab8ff, 7, 10, 0.2),
  L('bunker', -9, -12.8, -16, 0xd0ffe8, 6, 9, 0.5), L('bunker', 9, -12.8, 0, 0xd0ffe8, 6, 9, 0.6),
  L('bunker', -9, -12.8, 9, 0xffe0b0, 6, 9, 0.4), L('bunker', -9, -12.8, -4, 0xffe0b0, 5, 8, 0.7),
  L('bunker', 9, -12.8, 11, 0xffc040, 6, 8, 0.2), L('bunker', 0, -12.8, -20, 0xff2020, 4, 7, 0.8),
];

// ---------- Monsters ----------
// Gary roams the basement on this waypoint graph (y is height above the level floor).
export const GARY_NODES = [
  [2, 1.32, -9.6], [2, 0, -6.2], [-3, 0, -6.2], [-3, 0, 0], [3, 0, 0], [6.5, 0, 4], [-4.6, 0, 4.4],
  [1.5, 0, 9.8], [-6, 0, 5], [-11, 0, 4.6], [-14, 0, -5.6], [-12.6, 0, 10.8], [8, 0, -3], [12, 0, -7],
  [14.2, 0, 8.6], [5.6, 1.32, -9.6],
];
export const GARY_EDGES = [
  [0, 1], [15, 1], [1, 2], [1, 4], [2, 3], [3, 4], [3, 6], [4, 5], [5, 7], [6, 7], [6, 8], [8, 9],
  [9, 10], [9, 11], [4, 12], [1, 12], [12, 13], [13, 14],
];
export const GARY_HOME = 0;
export const GARY_REVENGE_SPOTS = [
  { id: 'couch', lv: 'surface', x: -3.6, y: 0.5, z: -2.5 },
  { id: 'computer', lv: 'surface', x: 7.4, y: 0, z: 0.75 },
  { id: 'hatch', lv: 'surface', x: -2.8, y: 0, z: 8.3 },
  { id: 'bookshelf_room', lv: 'surface', x: -16.2, y: 0.78, z: 2.6 },
  { id: 'backyard', lv: 'surface', x: 1.6, y: 0, z: 16.5 },
  { id: 'shop_counter', lv: 'surface', x: 17.9, y: 1.06, z: -7.3 },
  { id: 'playroom_bed', lv: 'surface', x: 18.6, y: 0.52, z: 10.4 },
  { id: 'leaderboard', lv: 'surface', x: -5, y: 0, z: -11.2 },
];

export const FREDRICK_BOUNDS = { x0: -38.5, x1: 38.5, z0: 14.6, z1: 78.5 };
export const FREDRICK_LAIR = { x: 0, z: 40 };
export const FREDRICK_SPOTS = {
  trampoline: { x: 0, z: 43 }, shed: { x: 13.8, z: 56 }, swing: { x: -16, z: 33 }, door: { x: 0, z: 15.2 },
  center: { x: 0, z: 30 }, far_corner: { x: -30, z: 72 },
};
export const BACKYARD_OBSTACLES = [
  { x: -10.5, z: 14.3, r: 3.0 }, // the owner annex
  { x: 0, z: 40, r: 2.3 }, { x: -16, z: 30, r: 2.2 }, { x: 10, z: 34, r: 0.6 }, { x: 12, z: 50, r: 0.9 }, { x: -10, z: 18, r: 1.0 },
  { x: -30, z: 22, r: 0.7 }, { x: -22, z: 50, r: 0.7 }, { x: -34, z: 66, r: 0.7 }, { x: 28, z: 26, r: 0.7 }, { x: 32, z: 44, r: 0.7 },
  { x: 12, z: 70, r: 0.7 }, { x: -8, z: 62, r: 0.7 }, { x: 34, z: 74, r: 0.7 }, { x: -26, z: 36, r: 0.7 }, { x: 27, z: 66, r: 0.7 },
];
export const SHED_RECT = { x0: 15.4, x1: 24.6, z0: 51.4, z1: 60.6 };

export const WATCHER_SPOTS = [
  { id: 'window_main', lv: 'surface', x: 5.5, z: -14.3, near: 'house' },
  { id: 'window_library', lv: 'surface', x: -14, z: -14.3, near: 'house' },
  { id: 'window_west', lv: 'surface', x: -22.3, z: -7, near: 'house' },
  { id: 'window_shop', lv: 'surface', x: 22.3, z: -6, near: 'house' },
  { id: 'window_playroom', lv: 'surface', x: 22.3, z: 6, near: 'house' },
  { id: 'window_rear', lv: 'surface', x: 5, z: 14.4, near: 'house' },
  { id: 'tree_west', lv: 'surface', x: -22.6, z: 51.2, near: 'yard' },
  { id: 'tree_east', lv: 'surface', x: 32.8, z: 45, near: 'yard' },
  { id: 'tree_back', lv: 'surface', x: 12.6, z: 71.2, near: 'yard' },
  { id: 'fence_back', lv: 'surface', x: 6, z: 79.2, near: 'yard' },
  { id: 'fence_west', lv: 'surface', x: -39.2, z: 40, near: 'yard' },
  { id: 'fence_east', lv: 'surface', x: 39.2, z: 58, near: 'yard' },
  { id: 'hallway_rear', lv: 'surface', x: 7.2, z: 11.2, near: 'house', brief: true },
  { id: 'basement_corner', lv: 'basement', x: -15.2, z: -9.2, near: 'basement', brief: true },
  { id: 'bunker_hall', lv: 'bunker', x: 0, z: -21.2, near: 'bunker', brief: true },
];
