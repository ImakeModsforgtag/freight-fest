// FREDRICK the half-goat demon. Server-authoritative AI on the synchronized server clock:
// wakes at 7:30 PM, active in the backyard until 8:00 AM, sleeps under the trampoline.
import { FREDRICK_BOUNDS, FREDRICK_LAIR, FREDRICK_SPOTS, BACKYARD_OBSTACLES, SHED_RECT, zoneAt } from '../../shared/world.js';
import { config } from '../config.js';

const rand = (a, b) => a + Math.random() * (b - a);
const SPEED = { wander: 1.3, investigate: 2.3, chase: 3.9, retreat: 2.6, return: 1.7, visit: 2.0 };
const CATCH_DIST = 1.3;

export function localMinutes(date = new Date(), tz = config.timezone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour').value);
  const m = Number(parts.find((p) => p.type === 'minute').value);
  return h * 60 + m;
}

export function isFredrickAwakeAt(minutes) {
  return minutes >= 19 * 60 + 30 || minutes < 8 * 60;
}

function inYard(p) {
  if (p.lv !== 'surface') return false;
  const z = zoneAt('surface', p.x, p.z);
  return z && z.id === 'backyard';
}

export class Fredrick {
  constructor(room) {
    this.room = room;
    this.override = null; // null = follow schedule | 'spawned' | 'despawned'
    this.clock = () => localMinutes();
    this.reset();
  }

  reset() {
    this.x = FREDRICK_LAIR.x; this.z = FREDRICK_LAIR.z; this.ry = Math.PI;
    this.state = 'sleeping';
    this.timer = 0;
    this.goal = null;
    this.target = null;
    this.chaseTime = 0;
    this.flinchCd = 0;
    this.visit = false;
    this.lookAt = null;
    this.noise = null;
    this.chaseStart = new Map();
  }

  awakeBySchedule() {
    return isFredrickAwakeAt(this.clock());
  }

  shouldBeActive() {
    if (this.override === 'spawned') return true;
    if (this.override === 'despawned') return false;
    return this.visit || this.awakeBySchedule();
  }

  get active() {
    return !['sleeping', 'hiding'].includes(this.state);
  }

  state_() {
    return {
      x: +this.x.toFixed(2), z: +this.z.toFixed(2), ry: +this.ry.toFixed(2), st: this.state,
      t: this.target ? this.target.id : null, la: this.lookAt,
    };
  }

  status() {
    return { state: this.state, x: this.x, z: this.z, override: this.override, scheduleAwake: this.awakeBySchedule(), target: this.target?.id ?? null };
  }

  // ---- staff controls ----
  spawnAt(spotId) {
    const s = FREDRICK_SPOTS[spotId] || FREDRICK_SPOTS.trampoline;
    this.override = 'spawned';
    this.x = s.x; this.z = s.z;
    this.state = 'wander';
    this.goal = null;
    this.room.emit('fx', { type: 'fredrick_spawn', x: s.x, z: s.z });
  }
  despawn() {
    this.override = 'despawned';
    this.endChase(false);
    this.x = FREDRICK_LAIR.x; this.z = FREDRICK_LAIR.z;
    this.state = 'sleeping';
  }
  resetToSchedule() {
    this.override = null;
    this.reset();
  }

  startVisit() {
    this.visit = true;
    if (this.state === 'sleeping' || this.state === 'hiding') { this.state = 'emerging'; this.timer = 4; }
    else { this.state = 'visit'; this.goal = FREDRICK_SPOTS.door; }
  }

  hear(x, z, loudness = 1) {
    if (!this.active || this.state === 'chase' || this.state === 'emerging') return;
    const cx = Math.min(Math.max(x, FREDRICK_BOUNDS.x0), FREDRICK_BOUNDS.x1);
    const cz = Math.min(Math.max(z, FREDRICK_BOUNDS.z0), FREDRICK_BOUNDS.z1);
    if (Math.hypot(cx - this.x, cz - this.z) > 40 * loudness) return;
    this.noise = { x: cx, z: cz };
    this.state = 'investigate';
    this.goal = { x: cx, z: cz };
    this.room.emit('fx', { type: 'fredrick_growl', x: this.x, z: this.z });
  }

  flinch(byPlayer) {
    if (this.flinchCd > 0 || !this.active || this.state === 'emerging') return false;
    this.flinchCd = 8;
    this.state = 'flinch';
    this.timer = 2.2;
    this.target = byPlayer || this.target;
    this.room.emit('fx', { type: 'fredrick_flinch', x: this.x, z: this.z });
    return true;
  }

  update(dt) {
    this.flinchCd = Math.max(0, this.flinchCd - dt);
    const shouldBe = this.shouldBeActive();
    this.lookAt = null;

    switch (this.state) {
      case 'sleeping':
        if (shouldBe) {
          this.state = 'emerging';
          this.timer = 5;
          this.x = FREDRICK_LAIR.x; this.z = FREDRICK_LAIR.z;
          this.room.emit('fx', { type: 'fredrick_wake', x: this.x, z: this.z });
        }
        return;
      case 'emerging':
        // Crawls out from underneath the trampoline.
        this.timer -= dt;
        this.z = Math.min(FREDRICK_LAIR.z + 3.4, this.z + dt * 0.7);
        this.ry = Math.PI;
        if (this.timer <= 0) {
          this.state = this.visit ? 'visit' : 'wander';
          this.goal = this.visit ? FREDRICK_SPOTS.door : null;
        }
        return;
      case 'returning':
        if (this.moveTo(FREDRICK_LAIR.x, FREDRICK_LAIR.z + 3.2, SPEED.return, dt, true)) {
          this.state = 'hiding';
          this.timer = 4;
        }
        return;
      case 'hiding':
        this.timer -= dt;
        this.z = Math.max(FREDRICK_LAIR.z, this.z - dt * 0.8);
        if (this.timer <= 0) { this.state = 'sleeping'; this.x = FREDRICK_LAIR.x; this.z = FREDRICK_LAIR.z; }
        return;
    }

    if (!shouldBe) {
      this.endChase(true);
      this.state = 'returning';
      return;
    }

    this.checkFlashlights();
    const yardPlayers = this.room.activePlayers().filter((p) => inYard(p) && !p.invisible && !p.caught);

    switch (this.state) {
      case 'wander': {
        const seen = this.spot(yardPlayers, 17);
        if (seen) { this.state = 'stare'; this.timer = rand(1.6, 2.8); this.target = seen; return; }
        if (!this.goal) this.goal = this.pickWanderGoal();
        if (this.moveTo(this.goal.x, this.goal.z, SPEED.wander, dt)) {
          this.state = 'search';
          this.timer = rand(2, 5);
          this.goal = null;
        }
        return;
      }
      case 'search': {
        this.timer -= dt;
        this.ry += Math.sin(Date.now() / 600) * dt * 1.5;
        const seen = this.spot(yardPlayers, 15);
        if (seen) { this.state = 'stare'; this.timer = rand(1.2, 2.2); this.target = seen; return; }
        if (this.timer <= 0) this.state = 'wander';
        return;
      }
      case 'investigate': {
        const seen = this.spot(yardPlayers, 14);
        if (seen) { this.state = 'stare'; this.timer = 1.2; this.target = seen; return; }
        if (!this.goal || this.moveTo(this.goal.x, this.goal.z, SPEED.investigate, dt)) {
          this.state = 'search';
          this.timer = 4;
          this.goal = null;
        }
        return;
      }
      case 'stare': {
        const t = this.target;
        if (!t || !inYard(t) || t.invisible) { this.state = 'wander'; this.target = null; return; }
        this.face(t.x, t.z);
        this.lookAt = t.id;
        this.timer -= dt;
        if (this.timer <= 0) {
          const d = Math.hypot(t.x - this.x, t.z - this.z);
          if (d < 12) this.beginChase(t);
          else { this.state = 'wander'; this.target = null; }
        }
        return;
      }
      case 'chase': {
        const t = this.target;
        this.chaseTime += dt;
        if (!t || t.caught || t.invisible || !inYard(t) || this.chaseTime > 11 || Math.hypot(t.x - this.x, t.z - this.z) > 24) {
          this.endChase(true);
          this.state = 'search';
          this.timer = 4;
          return;
        }
        this.lookAt = t.id;
        this.moveTo(t.x, t.z, SPEED.chase, dt);
        if (Math.hypot(t.x - this.x, t.z - this.z) < CATCH_DIST) {
          const caught = this.room.catchPlayer(t, 'fredrick');
          this.chaseStart.delete(t.id);
          this.target = null;
          this.state = 'search';
          this.timer = caught ? 5 : 2;
          if (!caught) this.retreatFrom(t);
        }
        return;
      }
      case 'flinch': {
        this.timer -= dt;
        if (this.timer <= 0) {
          if (this.target && Math.random() < 0.45 && inYard(this.target)) this.beginChase(this.target);
          else { this.retreatFrom(this.target); }
        }
        return;
      }
      case 'retreat': {
        if (!this.goal || this.moveTo(this.goal.x, this.goal.z, SPEED.retreat, dt)) { this.state = 'search'; this.timer = 3; this.goal = null; }
        return;
      }
      case 'visit': {
        const g = FREDRICK_SPOTS.door;
        if (this.moveTo(g.x, g.z, SPEED.visit, dt)) { this.state = 'door_stare'; this.timer = 14; }
        return;
      }
      case 'door_stare': {
        this.face(0, 8); // staring into the house through the backyard door
        this.timer -= dt;
        if (this.timer <= 0) {
          this.visit = false;
          this.state = this.awakeBySchedule() || this.override === 'spawned' ? 'wander' : 'returning';
        }
        return;
      }
      default:
        this.state = 'wander';
    }
  }

  beginChase(t) {
    this.state = 'chase';
    this.target = t;
    this.chaseTime = 0;
    if (!this.chaseStart.has(t.id)) this.chaseStart.set(t.id, Date.now());
    this.room.emit('fx', { type: 'fredrick_chase', id: t.id, x: this.x, z: this.z });
  }

  // When a chase ends without a catch after at least 3 seconds, the player survived.
  endChase(survived) {
    if (this.target && survived) {
      const started = this.chaseStart.get(this.target.id);
      if (started && Date.now() - started > 3000 && !this.target.caught) {
        this.room.award(this.target, 'survive_fredrick');
        this.room.daily(this.target, 'survive_fredrick');
      }
    }
    if (this.target) this.chaseStart.delete(this.target.id);
    this.target = null;
  }

  retreatFrom(t) {
    const ax = t ? this.x - t.x : Math.random() - 0.5;
    const az = t ? this.z - t.z : Math.random() - 0.5;
    const d = Math.hypot(ax, az) || 1;
    this.goal = this.clampGoal(this.x + (ax / d) * 7, this.z + (az / d) * 7);
    this.state = 'retreat';
    this.target = null;
  }

  spot(players, range) {
    let best = null, bd = range;
    for (const p of players) {
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  checkFlashlights() {
    for (const p of this.room.activePlayers()) {
      if (p.lv !== 'surface' || !p.fl || p.equipped.tool !== 'flashlight') continue;
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d > 14) continue;
      if (this.room.isLooking(p, this.x, 1.9, this.z, 13, 14)) {
        if (this.flinch(p)) return;
      }
    }
  }

  pickWanderGoal() {
    const r = Math.random();
    if (r < 0.2) return { ...FREDRICK_SPOTS.shed, x: FREDRICK_SPOTS.shed.x + rand(-1, 1) };
    if (r < 0.3) return FREDRICK_SPOTS.trampoline;
    if (r < 0.38) return FREDRICK_SPOTS.swing;
    return this.clampGoal(rand(FREDRICK_BOUNDS.x0 + 2, FREDRICK_BOUNDS.x1 - 2), rand(FREDRICK_BOUNDS.z0 + 3, FREDRICK_BOUNDS.z1 - 2));
  }

  clampGoal(x, z) {
    return {
      x: Math.min(Math.max(x, FREDRICK_BOUNDS.x0), FREDRICK_BOUNDS.x1),
      z: Math.min(Math.max(z, FREDRICK_BOUNDS.z0), FREDRICK_BOUNDS.z1),
    };
  }

  face(x, z) {
    this.ry = Math.atan2(-(x - this.x), -(z - this.z));
  }

  moveTo(tx, tz, speed, dt, ignoreTrampoline = false) {
    const dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.15) return true;
    const step = Math.min(d, speed * dt);
    let nx = this.x + (dx / d) * step;
    let nz = this.z + (dz / d) * step;
    for (const o of BACKYARD_OBSTACLES) {
      if (ignoreTrampoline && o.x === FREDRICK_LAIR.x && o.z === FREDRICK_LAIR.z) continue;
      const ox = nx - o.x, oz = nz - o.z;
      const od = Math.hypot(ox, oz);
      const rr = o.r + 0.55;
      if (od < rr && od > 1e-6) {
        // slide around the obstacle
        nx = o.x + (ox / od) * rr;
        nz = o.z + (oz / od) * rr;
      }
    }
    const s = SHED_RECT;
    if (nx > s.x0 && nx < s.x1 && nz > s.z0 && nz < s.z1) {
      const opts = [[s.x0 - nx, 0], [s.x1 - nx, 0], [0, s.z0 - nz], [0, s.z1 - nz]];
      opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
      nx += opts[0][0]; nz += opts[0][1];
    }
    const b = FREDRICK_BOUNDS;
    nx = Math.min(Math.max(nx, b.x0), b.x1);
    nz = Math.min(Math.max(nz, b.z0), b.z1);
    this.face(nx, nz);
    this.x = nx; this.z = nz;
    return Math.hypot(tx - nx, tz - nz) < 0.3;
  }
}
