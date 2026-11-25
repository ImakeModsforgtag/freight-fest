// THE WATCHER. Rare, synchronized appearances outside windows, behind trees, by the fence
// and at the end of dark hallways. Never chases. Vanishes when approached.
import { WATCHER_SPOTS, zoneAt } from '../../shared/world.js';

const rand = (a, b) => a + Math.random() * (b - a);

function areaOf(p) {
  if (p.lv === 'basement') return 'basement';
  if (p.lv === 'bunker') return 'bunker';
  const z = zoneAt('surface', p.x, p.z);
  return z && z.id === 'backyard' ? 'yard' : 'house';
}

export class Watcher {
  constructor(room) {
    this.room = room;
    this.reset();
  }

  reset() {
    this.visible = false;
    this.timer = 0;
    this.spot = null;
    this.x = 0; this.z = 0; this.lv = 'surface'; this.ry = 0;
    this.nextAmbient = rand(200, 420);
    this.witnessed = new Set();
  }

  state() {
    return this.visible ? { v: 1, lv: this.lv, x: this.x, z: this.z, ry: +this.ry.toFixed(2), id: this.spot.id } : { v: 0 };
  }

  appear(spotId = null) {
    const players = this.room.activePlayers();
    if (!players.length) return false;
    let candidates;
    if (spotId) candidates = WATCHER_SPOTS.filter((s) => s.id === spotId);
    else {
      const areas = new Set(players.map(areaOf));
      candidates = WATCHER_SPOTS.filter((s) => {
        if (!areas.has(s.near)) return false;
        const near = players.filter((p) => p.lv === s.lv).map((p) => Math.hypot(p.x - s.x, p.z - s.z));
        const closest = Math.min(...near);
        return closest > 8 && closest < 45;
      });
    }
    if (!candidates.length) return false;
    const s = candidates[Math.floor(Math.random() * candidates.length)];
    this.spot = s;
    this.lv = s.lv; this.x = s.x; this.z = s.z;
    this.visible = true;
    this.timer = s.brief ? rand(2.5, 4) : rand(11, 19);
    this.witnessed = new Set();
    this.faceNearest();
    this.room.emit('fx', { type: 'watcher_appear', lv: s.lv, x: s.x, z: s.z, spot: s.id });
    return true;
  }

  // Footsteps behind a random player that stop the moment they turn around (client side).
  footsteps() {
    const players = this.room.activePlayers();
    if (!players.length) return;
    const p = players[Math.floor(Math.random() * players.length)];
    this.room.emit('fx', { type: 'watcher_steps', id: p.id });
  }

  vanish() {
    if (!this.visible) return;
    this.visible = false;
    this.room.emit('fx', { type: 'watcher_vanish', lv: this.lv, x: this.x, z: this.z });
  }

  faceNearest() {
    const n = this.room.nearestPlayer(this.lv, this.x, this.z, 80, () => true);
    if (n) this.ry = Math.atan2(-(n.x - this.x), -(n.z - this.z));
  }

  update(dt, ambientEnabled) {
    if (this.visible) {
      this.timer -= dt;
      this.faceNearest();
      for (const p of this.room.activePlayers()) {
        if (p.lv !== this.lv) continue;
        const d = Math.hypot(p.x - this.x, p.z - this.z);
        if (d < 7) { this.vanish(); return; }
        if (!this.witnessed.has(p.id) && this.room.isLooking(p, this.x, 1.8, this.z, 24, 50, { opaque: true })) {
          this.witnessed.add(p.id);
          this.room.award(p, 'witness_watcher');
          this.room.daily(p, 'watcher');
        }
      }
      if (this.timer <= 0) this.vanish();
      return;
    }
    if (!ambientEnabled) return;
    this.nextAmbient -= dt;
    if (this.nextAmbient <= 0) {
      this.nextAmbient = rand(220, 480);
      if (Math.random() < 0.55) this.appear();
      else this.footsteps();
    }
  }
}
