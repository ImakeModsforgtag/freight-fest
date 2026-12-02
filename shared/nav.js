// Grid navigation for the monsters (server side). Each level is rasterised once into 0.5 m
// cells from the walls; doorway cells remember which door they belong to, so a path can either
// treat closed doors as walls or (for a monster that "can open doors") walk through them.
import { ZONES, SOLID, DOORS, doorBox, zoneAt } from './world.js';

const CELL = 0.5;
const PAD = 0.3;
const grids = {};

function build(lv) {
  const zs = ZONES.filter((z) => z.lv === lv);
  const x0 = Math.min(...zs.map((z) => z.x0)), x1 = Math.max(...zs.map((z) => z.x1));
  const z0 = Math.min(...zs.map((z) => z.z0)), z1 = Math.max(...zs.map((z) => z.z1));
  const W = Math.ceil((x1 - x0) / CELL), H = Math.ceil((z1 - z0) / CELL);
  const walk = new Uint8Array(W * H);
  const door = new Int16Array(W * H).fill(-1);
  const boxes = SOLID[lv];
  const doorList = DOORS.map((d, i) => ({ d, i, b: doorBox(d) })).filter((e) => e.d.lv === lv);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const cx = x0 + (i + 0.5) * CELL, cz = z0 + (j + 0.5) * CELL;
      if (!zoneAt(lv, cx, cz, 0)) continue;
      let ok = true;
      for (const b of boxes) {
        if (cx > b.minX - PAD && cx < b.maxX + PAD && cz > b.minZ - PAD && cz < b.maxZ + PAD) { ok = false; break; }
      }
      if (!ok) continue;
      const k = j * W + i;
      walk[k] = 1;
      for (const e of doorList) {
        const b = e.b;
        if (cx > b.minX - PAD && cx < b.maxX + PAD && cz > b.minZ - PAD && cz < b.maxZ + PAD) { door[k] = e.i; break; }
      }
    }
  }
  return { lv, x0, z0, W, H, walk, door };
}

function grid(lv) {
  if (!grids[lv]) grids[lv] = build(lv);
  return grids[lv];
}

// passable(k): walkable, and any door on that cell is open (or may be opened)
function passFn(g, doorsOpen, canOpen) {
  return (k) => {
    if (!g.walk[k]) return false;
    const di = g.door[k];
    if (di < 0) return true;
    const d = DOORS[di];
    if (d.type === 'portal') return false;
    if (doorsOpen?.[d.id]) return true;
    return canOpen && d.type !== 'locked' && d.type !== 'scan'; // nothing opens the Owner's panel
  };
}

function nearestPassable(g, x, z, pass) {
  const ci = Math.floor((x - g.x0) / CELL), cj = Math.floor((z - g.z0) / CELL);
  for (let r = 0; r <= 4; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= g.W || j >= g.H) continue;
        const k = j * g.W + i;
        if (pass(k)) return k;
      }
    }
  }
  return -1;
}

// Is the straight segment a -> b walkable on the grid?
function clear(g, ax, az, bx, bz, pass) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / (CELL * 0.5)));
  for (let s = 0; s <= n; s++) {
    const x = ax + ((bx - ax) * s) / n, z = az + ((bz - az) * s) / n;
    const i = Math.floor((x - g.x0) / CELL), j = Math.floor((z - g.z0) / CELL);
    if (i < 0 || j < 0 || i >= g.W || j >= g.H || !pass(j * g.W + i)) return false;
  }
  return true;
}

// A* from (ax, az) to (bx, bz). Returns { points: [{x, z}], doors: [doorId] } or null.
export function findPath(lv, ax, az, bx, bz, doorsOpen = {}, canOpen = false, maxNodes = 24000) {
  const g = grid(lv);
  const pass = passFn(g, doorsOpen, canOpen);
  const s = nearestPassable(g, ax, az, pass), t = nearestPassable(g, bx, bz, pass);
  if (s < 0 || t < 0) return null;
  const N = g.W * g.H;
  const gs = new Float32Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = [];
  const tx = t % g.W, tz = Math.floor(t / g.W);
  const h = (k) => { const dx = Math.abs((k % g.W) - tx), dz = Math.abs(Math.floor(k / g.W) - tz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  const push = (k, f) => {
    heap.push([f, k]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  gs[s] = 0;
  push(s, h(s));
  let found = false, expanded = 0;
  while (heap.length) {
    const [, k] = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === t) { found = true; break; }
    if (++expanded > maxNodes) break;
    const i = k % g.W, j = Math.floor(k / g.W);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= g.W || nj >= g.H) continue;
        const nk = nj * g.W + ni;
        if (closed[nk] || !pass(nk)) continue;
        if (di && dj && (!pass(j * g.W + ni) || !pass(nj * g.W + i))) continue; // no corner cutting
        const cost = gs[k] + (di && dj ? 1.414 : 1);
        if (cost < gs[nk]) { gs[nk] = cost; prev[nk] = k; push(nk, cost + h(nk)); }
      }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let k = t; k >= 0; k = prev[k]) { cells.unshift(k); if (k === s) break; }
  const pts = cells.map((k) => ({ x: g.x0 + ((k % g.W) + 0.5) * CELL, z: g.z0 + (Math.floor(k / g.W) + 0.5) * CELL }));
  pts[pts.length - 1] = { x: bx, z: bz };
  // doors crossed, in order
  const doors = [];
  for (const k of cells) { const di = g.door[k]; if (di >= 0 && !doors.includes(DOORS[di].id)) doors.push(DOORS[di].id); }
  // string pulling: keep only the corners we can't see past
  const out = [{ x: ax, z: az }];
  let cur = out[0], i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !clear(g, cur.x, cur.z, pts[j].x, pts[j].z, pass)) j--;
    cur = pts[j];
    out.push(cur);
    i = j;
  }
  return { points: out.slice(1), doors };
}

// Walk an agent ({ x, z, nav }) toward a goal along a cached path. Returns true when arrived.
// opts: { lv, doors, canOpen, onDoor(id) } ; onDoor is called when the agent reaches a closed door.
export function navStep(agent, tx, tz, speed, dt, opts) {
  const now = Date.now();
  const n = agent.nav || (agent.nav = {});
  const goalMoved = !n.goal || Math.hypot(n.goal.x - tx, n.goal.z - tz) > 1.0;
  if (goalMoved || !n.path || now - n.at > 900) {
    const r = findPath(opts.lv, agent.x, agent.z, tx, tz, opts.doors, opts.canOpen);
    n.path = r ? r.points : null;
    n.doors = r ? r.doors : [];
    n.goal = { x: tx, z: tz };
    n.at = now;
  }
  if (!n.path || !n.path.length) return false;
  // open doors that are right in front of us
  if (opts.canOpen && opts.onDoor) {
    for (const id of n.doors) {
      const d = DOORS.find((e) => e.id === id);
      if (d && !opts.doors[id] && Math.hypot(d.x - agent.x, d.z - agent.z) < 1.6) opts.onDoor(id);
    }
  }
  let budget = speed * dt;
  while (budget > 0 && n.path.length) {
    const p = n.path[0];
    const dx = p.x - agent.x, dz = p.z - agent.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) { n.path.shift(); continue; }
    const st = Math.min(d, budget);
    agent.x += (dx / d) * st;
    agent.z += (dz / d) * st;
    agent.ry = Math.atan2(-dx, -dz);
    budget -= st;
    if (st >= d - 1e-4) n.path.shift();
  }
  return Math.hypot(tx - agent.x, tz - agent.z) < 0.4;
}

// A random walkable point on a level near (x, z) between minD and maxD away.
export function pointNear(lv, x, z, minD, maxD, accept = () => true) {
  const g = grid(lv);
  for (let k = 0; k < 60; k++) {
    const a = Math.random() * Math.PI * 2, r = minD + Math.random() * (maxD - minD);
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    const i = Math.floor((px - g.x0) / CELL), j = Math.floor((pz - g.z0) / CELL);
    if (i < 0 || j < 0 || i >= g.W || j >= g.H || !g.walk[j * g.W + i] || g.door[j * g.W + i] >= 0) continue;
    if (accept(px, pz)) return { x: px, z: pz };
  }
  return null;
}
