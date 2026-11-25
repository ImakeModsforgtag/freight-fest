// Synchronized random horror events. Every player in the same room experiences the same
// event at the same moment; different rooms are completely independent.
const rand = (a, b) => a + Math.random() * (b - a);

export const EVENT_TYPES = {
  power_outage: { name: 'Power Outage', weight: 20, duration: 22 },
  gary_disappearance: { name: 'Gary Disappearance', weight: 14, duration: 3 },
  fredrick_visit: { name: 'Fredrick\'s Visit', weight: 12, duration: 32 },
  boiler_failure: { name: 'Boiler Failure', weight: 15, duration: 20 },
  knocking: { name: 'The Knocking', weight: 15, duration: 9 },
  watcher: { name: 'The Watcher', weight: 15, duration: 3 },
  gary_revenge: { name: 'Gary\'s Revenge', weight: 5, duration: 90 },
};

export class Events {
  constructor(room, settings) {
    this.room = room;
    this.settings = settings; // shared global settings object (enabled flags, frequency)
    this.active = new Map(); // type -> seconds left
    this.next = this.interval();
  }

  interval() {
    const f = Math.max(0.25, Number(this.settings.eventFrequency) || 1);
    return rand(this.settings.eventMin, this.settings.eventMax) / f;
  }

  enabled(type) {
    return this.settings.eventsEnabled?.[type] !== false;
  }

  list() {
    return [...this.active.entries()].map(([type, left]) => ({ type, left: Math.round(left) }));
  }

  update(dt) {
    for (const [type, left] of this.active) {
      const l = left - dt;
      if (l <= 0) this.end(type);
      else this.active.set(type, l);
    }
    if (this.room.activePlayers().length === 0) return;
    this.next -= dt;
    if (this.next <= 0) {
      this.next = this.interval();
      this.startRandom();
    }
  }

  startRandom() {
    const pool = Object.entries(EVENT_TYPES).filter(([t]) => this.enabled(t) && !this.active.has(t));
    if (!pool.length) return null;
    const total = pool.reduce((s, [, e]) => s + e.weight, 0);
    let r = Math.random() * total;
    for (const [t, e] of pool) {
      r -= e.weight;
      if (r <= 0) return this.start(t) ? t : null;
    }
    return null;
  }

  start(type, { byStaff = false } = {}) {
    const def = EVENT_TYPES[type];
    if (!def || this.active.has(type)) return false;
    if (!byStaff && !this.enabled(type)) return false;
    const room = this.room;
    const data = {};
    switch (type) {
      case 'power_outage':
        for (const p of room.activePlayers()) room.award(p, 'blackout');
        break;
      case 'gary_disappearance':
        room.gary.relocate();
        break;
      case 'fredrick_visit':
        room.fredrick.startVisit();
        break;
      case 'knocking':
        data.pattern = [0, 0.45, 0.9, 2.6, 3.0, 3.4];
        break;
      case 'watcher':
        if (!room.watcher.appear()) return false;
        break;
      case 'gary_revenge':
        if (room.gary.mode === 'revenge') return false;
        room.gary.spawned = true;
        room.gary.startRevenge(def.duration);
        room.revengeParticipants = new Set(room.activePlayers().map((p) => p.id));
        break;
    }
    this.active.set(type, def.duration);
    room.emit('event', { type, phase: 'start', duration: def.duration, data, name: def.name });
    return true;
  }

  end(type) {
    if (!this.active.has(type)) return;
    this.active.delete(type);
    const room = this.room;
    if (type === 'gary_revenge') {
      const victims = room.gary.endRevenge();
      for (const p of room.activePlayers()) {
        if (room.revengeParticipants?.has(p.id) && !victims.has(p.id)) room.award(p, 'gary_revenge_survivor');
      }
      room.revengeParticipants = null;
    }
    room.emit('event', { type, phase: 'end' });
  }

  stopAll() {
    for (const t of [...this.active.keys()]) this.end(t);
  }
}
