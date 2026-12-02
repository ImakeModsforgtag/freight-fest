// GARY the stuffed koala. Server-authoritative. Gary ONLY moves when no player in the room
// is looking at him (view cone + line of sight computed here from each player's pose).
import { GARY_NODES, GARY_EDGES, GARY_HOME, GARY_REVENGE_SPOTS, blocked } from '../../shared/world.js';
import { navStep, pointNear } from '../../shared/nav.js';

const ADJ = GARY_NODES.map(() => []);
for (const [a, b] of GARY_EDGES) {
  ADJ[a].push(b);
  ADJ[b].push(a);
}
const HUNT_SPEED = 2.7;
const WANDER_SPEED = 1.1;
const CATCH_DIST = 0.85;
const rand = (a, b) => a + Math.random() * (b - a);

function bfs(from, to) {
  if (from === to) return [to];
  const prev = new Array(GARY_NODES.length).fill(-1);
  const queue = [from];
  prev[from] = from;
  while (queue.length) {
    const n = queue.shift();
    for (const m of ADJ[n]) {
      if (prev[m] !== -1) continue;
      prev[m] = n;
      if (m === to) {
        const path = [to];
        let c = to;
        while (prev[c] !== from) { c = prev[c]; path.unshift(c); }
        return path;
      }
      queue.push(m);
    }
  }
  return [];
}

export class Gary {
  constructor(room) {
    this.room = room;
    // Owner mod menu controls (MONSTER CONTROL tab). target = a player id.
    this.ctl = { freeze: false, blind: false, run: false, target: null };
    this.possessed = false; // the Owner is shapeshifted into Gary
    this.reset();
  }

  reset() {
    const n = GARY_NODES[GARY_HOME];
    this.lv = 'basement';
    this.x = n[0]; this.y = n[1]; this.z = n[2];
    this.ry = 0;
    this.node = GARY_HOME;
    this.path = [];
    this.mode = 'idle'; // idle | hunt | wander | revenge
    this.watched = false;
    this.cooldown = 4;
    this.wanderTimer = rand(6, 12);
    this.spawned = true;
    this.pending = null; // relocation that waits until nobody is looking
    this.revengeLeft = 0;
    this.jumpTimer = 0;
    this.lastSpot = null;
    this.revengeVictims = new Set();
    this.moving = false;
  }

  state() {
    return {
      lv: this.lv, x: +this.x.toFixed(2), y: +this.y.toFixed(2), z: +this.z.toFixed(2), ry: +this.ry.toFixed(2),
      w: this.watched ? 1 : 0, m: this.moving ? 1 : 0, s: this.spawned && !this.possessed ? 1 : 0, mode: this.mode,
      fz: this.ctl.freeze ? 1 : 0,
    };
  }

  status() {
    return { spawned: this.spawned, level: this.lv, x: this.x, z: this.z, mode: this.mode, watched: this.watched, possessed: this.possessed, ctl: { ...this.ctl } };
  }

  possess(on) {
    this.possessed = on;
    if (!on) this.reset();
  }

  // Owner "Switch": Gary and a player trade places.
  switchWith(p) {
    const old = { lv: this.lv, x: this.x, z: this.z };
    this.spawned = true;
    this.lv = p.lv; this.x = p.x; this.y = 0; this.z = p.z; this.node = null; this.path = []; this.pending = null;
    this.nav = null;
    this.room.teleport(p, { lv: old.lv, x: old.x, z: old.z }, 'switch');
  }

  // Staff tools
  spawnAt(loc) {
    this.spawned = true;
    this.mode = 'idle';
    this.path = [];
    if (loc && loc.startsWith('node:')) {
      const i = Number(loc.slice(5));
      if (GARY_NODES[i]) { const n = GARY_NODES[i]; this.lv = 'basement'; this.x = n[0]; this.y = n[1]; this.z = n[2]; this.node = i; }
    } else if (loc) {
      const s = GARY_REVENGE_SPOTS.find((r) => r.id === loc);
      if (s) { this.lv = s.lv; this.x = s.x; this.y = s.y; this.z = s.z; this.node = null; }
    } else {
      this.reset();
    }
  }

  despawn() {
    this.spawned = false;
    this.mode = 'idle';
  }

  relocate() {
    // "Gary disappearance": move to a random hiding node as soon as nobody is looking.
    const choices = GARY_NODES.map((_, i) => i).filter((i) => i !== this.node);
    const i = choices[Math.floor(Math.random() * choices.length)];
    this.pending = { lv: 'basement', x: GARY_NODES[i][0], y: GARY_NODES[i][1], z: GARY_NODES[i][2], node: i };
  }

  startRevenge(seconds) {
    this.mode = 'revenge';
    this.revengeLeft = seconds;
    this.jumpTimer = 1.5;
    this.revengeVictims = new Set();
    this.lastSpot = null;
  }

  endRevenge() {
    this.mode = 'idle';
    const n = GARY_NODES[GARY_HOME];
    this.pending = { lv: 'basement', x: n[0], y: n[1], z: n[2], node: GARY_HOME };
    return this.revengeVictims;
  }

  look() {
    return this.room.isAnyoneLooking(this.lv, this.x, this.y + 0.25, this.z, { cone: 62, maxDist: 34 });
  }

  update(dt) {
    this.moving = false;
    if (!this.spawned || this.possessed) { this.watched = false; return; }
    this.watched = this.look();
    const c = this.ctl;
    if (c.freeze) return; // frozen solid by the Owner

    if (this.watched) {
      // FROZEN. During Gary's Revenge, reward players who spot him up close.
      if (this.mode === 'revenge') {
        for (const p of this.room.activePlayers()) {
          if (p.lv !== this.lv) continue;
          if (Math.hypot(p.x - this.x, p.z - this.z) < 4.5 && this.room.isLooking(p, this.x, this.y + 0.25, this.z, 40, 6)) {
            this.room.award(p, 'gary_spotter');
          }
        }
      }
      return;
    }

    if (this.pending) {
      Object.assign(this, { lv: this.pending.lv, x: this.pending.x, y: this.pending.y, z: this.pending.z, node: this.pending.node ?? null });
      this.pending = null;
      this.path = [];
      this.moving = true;
      return;
    }

    // Owner forced target: hunt that one player anywhere in the house
    const forced = c.target != null && !c.blind ? this.room.players.get(c.target) : null;
    if (c.target != null && !this.room.players.has(c.target)) c.target = null;
    if (forced && !forced.away && !forced.caught) {
      if (this.cooldown > 0) { this.cooldown -= dt; return; }
      return this.hunt(forced, dt, true);
    }
    if (this.mode === 'revenge') return this.updateRevenge(dt);
    if (this.cooldown > 0) { this.cooldown -= dt; return; }

    const target = c.blind ? null : this.room.nearestPlayer(this.lv, this.x, this.z, c.run ? 32 : 24, (p) => !p.invisible && !p.caught);
    if (target && (c.run || this.lv !== 'basement')) return this.hunt(target, dt, false);
    if (target) {
      this.mode = 'hunt';
      const d = Math.hypot(target.x - this.x, target.z - this.z);
      const clear = !blocked(this.lv, this.x, this.z, target.x, target.z, this.room.doors, { pad: 0.15 });
      if (d < 7 && clear) {
        this.node = null;
        this.path = [];
        this.stepToward(target.x, 0, target.z, HUNT_SPEED * dt);
        if (Math.hypot(target.x - this.x, target.z - this.z) < CATCH_DIST) {
          if (this.room.catchPlayer(target, 'gary')) this.afterCatch();
        }
        return;
      }
      this.followGraph(this.nearestNodeTo(target.x, target.z), HUNT_SPEED, dt);
      return;
    }

    // Off his home level with nothing to do: slip back home while nobody is looking.
    if (this.lv !== 'basement') {
      this.offHome = (this.offHome || 0) + dt;
      if (this.offHome > 15) {
        this.offHome = 0;
        const n = GARY_NODES[GARY_HOME];
        this.pending = { lv: 'basement', x: n[0], y: n[1], z: n[2], node: GARY_HOME };
      }
      return;
    }
    // Nobody nearby: wander between hiding spots, sometimes going home.
    this.mode = 'wander';
    this.wanderTimer -= dt;
    if (this.path.length === 0 && this.wanderTimer <= 0) {
      this.wanderTimer = rand(8, 18);
      const goal = Math.random() < 0.3 ? GARY_HOME : Math.floor(Math.random() * GARY_NODES.length);
      const from = this.node ?? this.nearestNodeTo(this.x, this.z);
      this.path = bfs(from, goal);
    }
    if (this.path.length) this.followGraph(null, WANDER_SPEED, dt);
  }

  // Grid-pathing hunt used by Owner controls (RUN can open doors) and off the basement graph.
  hunt(target, dt, forced) {
    this.mode = 'hunt';
    if (target.lv !== this.lv) {
      // appear on their level, somewhere nobody is looking
      if (!this.pending) {
        const spot = pointNear(target.lv, target.x, target.z, 4, 9, (x, z) => !this.room.isAnyoneLooking(target.lv, x, 0.25, z, { cone: 62, maxDist: 34 }));
        if (spot) this.pending = { lv: target.lv, x: spot.x, y: 0, z: spot.z, node: null };
      }
      return;
    }
    this.node = null;
    this.path = [];
    this.y = Math.max(0, this.y - dt * 3);
    const speed = HUNT_SPEED * (this.ctl.run ? 2.2 : 1) * (forced ? 1.15 : 1);
    const ox = this.x, oz = this.z;
    navStep(this, target.x, target.z, speed, dt, { lv: this.lv, doors: this.room.doors, canOpen: this.ctl.run, onDoor: (id) => this.room.monsterOpenDoor(id, 'gary') });
    this.moving = Math.hypot(this.x - ox, this.z - oz) > 1e-4;
    if (!this.ctl.blind && Math.hypot(target.x - this.x, target.z - this.z) < CATCH_DIST) {
      if (this.room.catchPlayer(target, 'gary')) {
        if (forced) this.cooldown = 5; // keep hunting from where he is
        else this.afterCatch();
      }
    }
  }

  afterCatch() {
    const n = GARY_NODES[GARY_HOME];
    this.x = n[0]; this.y = n[1]; this.z = n[2]; this.node = GARY_HOME; this.lv = 'basement';
    this.path = [];
    this.cooldown = 25;
    this.mode = 'idle';
  }

  nearestNodeTo(x, z) {
    let best = 0, bd = Infinity;
    GARY_NODES.forEach((n, i) => {
      const d = Math.hypot(n[0] - x, n[2] - z);
      const penalty = blocked('basement', n[0], n[2], x, z, this.room.doors, { pad: 0.1 }) ? 20 : 0;
      if (d + penalty < bd) { bd = d + penalty; best = i; }
    });
    return best;
  }

  followGraph(goal, speed, dt) {
    if (this.lv !== 'basement') return;
    if (this.node == null && this.path.length === 0) {
      this.path = [this.nearestNodeTo(this.x, this.z)];
    }
    if (goal != null) {
      const from = this.node ?? this.path[0];
      const p = bfs(from, goal);
      if (this.node == null) this.path = [this.path[0], ...p.filter((n) => n !== this.path[0])];
      else this.path = p;
    }
    let budget = speed * dt;
    while (budget > 0 && this.path.length) {
      const n = GARY_NODES[this.path[0]];
      const used = this.stepToward(n[0], n[1], n[2], budget);
      budget -= used;
      if (Math.hypot(n[0] - this.x, n[2] - this.z) < 0.05 && Math.abs(n[1] - this.y) < 0.05) {
        this.node = this.path.shift();
      } else break;
    }
  }

  stepToward(tx, ty, tz, maxStep) {
    const dx = tx - this.x, dy = ty - this.y, dz = tz - this.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-4) return 0;
    const s = Math.min(d, maxStep);
    this.x += (dx / d) * s; this.y += (dy / d) * s; this.z += (dz / d) * s;
    if (Math.hypot(dx, dz) > 0.01) this.ry = Math.atan2(-dx, -dz);
    this.moving = true;
    return s;
  }

  updateRevenge(dt) {
    this.revengeLeft -= dt;
    this.jumpTimer -= dt;
    // Anyone who wanders right up to an unwatched Gary gets caught.
    for (const p of this.room.activePlayers()) {
      if (this.ctl.blind) break;
      if (p.lv === this.lv && !p.caught && Math.hypot(p.x - this.x, p.z - this.z) < 1.0) {
        if (this.room.catchPlayer(p, 'gary')) this.revengeVictims.add(p.id);
      }
    }
    if (this.jumpTimer > 0) return;
    const players = this.room.activePlayers();
    const anchor = players[Math.floor(Math.random() * players.length)];
    const spots = GARY_REVENGE_SPOTS.filter((s) =>
      s.id !== this.lastSpot && !this.room.isAnyoneLooking(s.lv, s.x, s.y + 0.25, s.z, { cone: 62, maxDist: 34 }));
    if (!spots.length) { this.jumpTimer = 1; return; }
    spots.sort((a, b) => (anchor ? Math.hypot(a.x - anchor.x, a.z - anchor.z) - Math.hypot(b.x - anchor.x, b.z - anchor.z) : 0));
    const pick = spots[Math.min(spots.length - 1, Math.floor(Math.random() * Math.min(3, spots.length)))];
    this.lv = pick.lv; this.x = pick.x; this.y = pick.y; this.z = pick.z; this.node = null; this.lastSpot = pick.id;
    if (anchor) this.ry = Math.atan2(-(anchor.x - this.x), -(anchor.z - this.z));
    this.moving = true;
    this.jumpTimer = rand(7, 13);
  }
}
