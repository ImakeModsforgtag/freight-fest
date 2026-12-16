// One isolated game room (one instance of the Freight house). Everything that matters is
// decided here on the server: positions are validated, doors/monsters/events are owned by
// the room, and rewards are only granted after range / line-of-sight / permission checks.
import * as hub from '../hub.js';
import * as store from '../store.js';
import { UserError } from '../store.js';
import { config } from '../config.js';
import {
  DOORS, DOOR_MAP, INTERACT_MAP, zoneAt, blocked, LEVELS, SPAWNS, SPAWN_YAW, TELEPORTS,
  COLLECTIBLES, TRINKET_SPOTS, TRINKETS_PER_DAY, GRABBABLES, SOLID, doorBox, segmentHitsBox, reachFraction,
} from '../../shared/world.js';
import { ITEM_MAP } from '../../shared/catalog.js';
import { DRAWINGS } from '../../shared/lore.js';
import { can, canActOn, rank, isOwner } from '../../shared/roles.js';
import { hashString, seededRandom } from '../../shared/achievements.js';
import { Gary } from './gary.js';
import { Fredrick } from './fredrick.js';
import { Watcher } from './watcher.js';
import { Events } from './events.js';
import { WEAPON_KINDS, WEAPON_SIZES, WEAPON_EFFECTS } from '../../shared/weapons.js';

const MAX_SPEED = 6.2;
const AWAY_GRACE_MS = 30000;
const now = () => Date.now();
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });
const LV_INDEX = { surface: 0, basement: 1, bunker: 2 };
const SHAPE_FLAG = { fredrick: 128, gary: 256 };

// Mod Checker: count unusual behaviour per player session (speeding, walking through walls...).
export function markMod(o, key) {
  const m = o.mod || (o.mod = { since: Date.now() });
  m[key] = (m[key] || 0) + 1;
}
const PROP_REST = { teddy: 0.0, ball: 0.14, duck: 0.0, toy_car: 0.0, doll: 0.0, bucket: 0.0, skull: 0.0 };

export function trinketIndices(day) {
  const rnd = seededRandom(hashString('trinkets:' + day));
  const pool = TRINKET_SPOTS.map((_, i) => i);
  const out = [];
  while (out.length < TRINKETS_PER_DAY && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out.sort((a, b) => a - b);
}

export function isMuted(o) {
  return !!(o.mutedUntil && new Date(o.mutedUntil).getTime() > now());
}

export class Room {
  constructor(manager, opts) {
    this.manager = manager;
    this.code = opts.code;
    this.name = opts.name;
    this.isPublic = opts.isPublic;
    this.maxPlayers = opts.maxPlayers;
    this.createdBy = opts.createdBy;
    this.createdAt = now();
    this.players = new Map();
    this.kicked = new Map();
    this.emptySince = now();
    this.secondTimer = 0;
    this.revengeParticipants = null;
    this.resetWorld();
  }

  resetWorld() {
    for (const t of Object.values(this.doorTimers || {})) clearTimeout(t);
    this.doorTimers = {};
    this.doors = Object.fromEntries(DOORS.map((d) => [d.id, false]));
    this.unlocked = { bunker: false, bunkerVault: false };
    this.props = Object.fromEntries(GRABBABLES.map((g) => [g.id, { ...g, holder: null }]));
    if (this.events) this.events.stopAll();
    this.gary = new Gary(this);
    this.fredrick = new Fredrick(this);
    this.watcher = new Watcher(this);
    this.events = new Events(this, this.manager.settings);
    this.day = store.dayKey();
    this.trinkets = trinketIndices(this.day);
  }

  get channel() {
    return 'room:' + this.code;
  }

  emit(event, data) {
    const io = hub.io();
    if (io) io.to(this.channel).emit(event, data);
  }

  activePlayers() {
    const out = [];
    for (const p of this.players.values()) if (!p.away) out.push(p);
    return out;
  }

  // ---------- membership ----------
  addPlayer(o) {
    const [sx, sz] = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
    const p = {
      id: o.id, o, lv: 'surface', x: sx, z: sz, hh: 1.6, yaw: SPAWN_YAW, pitch: 0, lh: null, rh: null,
      vr: false, fl: false, speed: 0, lastPoseAt: now(), tpSeq: 1, zone: null, away: false, awaySince: 0,
      caught: false, caughtUntil: 0, invisible: false, invisibleUntil: 0, phantomUntil: 0, shieldUntil: 0,
      cd: {}, rejects: 0, lastCorrect: 0, noiseAt: 0, keypadTries: [], joinedAt: now(),
      // owner powers (only ever set for the Owner, checked on the server)
      shape: null, gorilla: false, fy: 0, hideName: false, ownerWeapon: null, weaponEffect: 'knockback', frozenUntil: 0,
      carrying: null, carriedBy: null, // Fredrick shapeshift: picking players up
    };
    Object.defineProperties(p, {
      role: { get: () => o.role },
      equipped: { get: () => o.equipped || {} },
      name: { get: () => o.displayName },
      level: { get: () => o.level },
      title: { get: () => o.title },
    });
    this.players.set(o.id, p);
    o.socket?.join(this.channel);
    this.emit('player:join', this.publicPlayer(p));
    store.logActivity('room_join', o.id, this.code);
    this.award(p, 'welcome_home');
    return p;
  }

  removePlayer(id, reason = 'left') {
    const p = this.players.get(id);
    if (!p) return;
    this.releaseProps(p);
    this.releaseShape(p);
    if (p.carriedBy != null) { const c = this.players.get(p.carriedBy); if (c) this.releaseCarry(c, 'drop'); }
    for (const m of [this.gary, this.fredrick]) if (m.ctl.target === id) m.ctl.target = null;
    this.players.delete(id);
    p.o.socket?.leave(this.channel);
    this.emit('player:leave', { id, reason });
    store.logActivity('room_leave', id, this.code, { reason });
    if (this.players.size === 0) this.emptySince = now();
  }

  setAway(id) {
    const p = this.players.get(id);
    if (!p) return;
    p.away = true;
    p.awaySince = now();
    this.releaseProps(p);
    this.releaseShape(p);
    if (p.carriedBy != null) { const c = this.players.get(p.carriedBy); if (c) this.releaseCarry(c, 'drop'); }
    this.emit('player:away', { id });
  }

  resume(o) {
    const p = this.players.get(o.id);
    if (!p) return null;
    p.o = o;
    p.away = false;
    p.tpSeq++;
    p.lastPoseAt = now();
    o.socket?.join(this.channel);
    this.emit('player:join', this.publicPlayer(p));
    return p;
  }

  publicPlayer(p) {
    return {
      id: p.id, name: p.hideName ? '???' : p.name, role: p.hideName ? 'PLAYER' : p.role, level: p.hideName ? 0 : p.level, title: p.hideName ? '' : p.title,
      equipped: p.equipped, lv: p.lv, x: r2(p.x), z: r2(p.z), hh: r2(p.hh), yaw: r2(p.yaw), muted: isMuted(p.o), away: p.away,
      weapon: p.ownerWeapon, shape: p.shape, hidden: p.hideName,
    };
  }

  // ---------- owner powers ----------
  releaseShape(p) {
    if (p.carrying != null) this.releaseCarry(p, 'drop');
    if (p.shape === 'fredrick') this.fredrick.possess(false);
    if (p.shape === 'gary') this.gary.possess(false);
    p.shape = null;
  }

  // Shapeshifter: become Fredrick or Gary. The real monster steps aside until you change back.
  ownerShape(p, shape) {
    if (shape && !['fredrick', 'gary'].includes(shape)) throw new UserError('Unknown shape.');
    if (p.caught) throw new UserError('You are being respawned.');
    if (p.shape === shape) return;
    this.releaseShape(p);
    if (shape === 'fredrick') this.fredrick.possess(true);
    if (shape === 'gary') this.gary.possess(true);
    p.shape = shape || null;
    if (p.shape !== 'fredrick') p.hh = Math.min(p.hh, 2.2);
    this.emit('player:update', this.publicPlayer(p));
    this.emit('fx', { type: 'shapeshift', id: p.id, shape: p.shape, x: p.x, z: p.z, lv: p.lv });
  }

  // ---------- Fredrick shapeshift: pick a player up and carry them anywhere ----------
  // While carried, the server moves them with Fredrick every tick (their own movement is ignored),
  // they follow him up ladders and through hatches, and restricted rooms don't throw them out
  // until they are put down.
  ownerGrab(p, targetId) {
    if (p.shape !== 'fredrick') throw new UserError('Only Fredrick can pick people up.');
    if (p.carrying != null) return { carrying: p.carrying };
    const t = now();
    if ((p.cd.grab || 0) > t) return { grabbed: false };
    p.cd.grab = t + 500;
    const v = this.players.get(Number(targetId));
    if (!v || v === p || v.lv !== p.lv || v.away || v.caught || v.shape || v.carriedBy != null) return { grabbed: false };
    if (Math.hypot(v.x - p.x, v.z - p.z) > 2.6) return { grabbed: false };
    if (this.moveBlocked(p.lv, p.x, p.z, v.x, v.z)) return { grabbed: false };
    this.releaseProps(v);
    p.carrying = v.id;
    v.carriedBy = p.id;
    v.frozenUntil = 0;
    this.placeCarried(p, v);
    this.emit('carry', { id: v.id, by: p.id });
    this.emit('fx', { type: 'grabbed', id: v.id, by: p.id, lv: p.lv, x: r2(v.x), z: r2(v.z) });
    store.logStaff(p.id, 'owner_carry', v.id, { room: this.code }).catch(() => {});
    return { grabbed: true, carrying: v.id };
  }

  ownerDrop(p, mode) {
    if (p.carrying == null) return { dropped: false };
    this.releaseCarry(p, mode === 'throw' ? 'throw' : 'drop');
    return { dropped: true };
  }

  // Grip + trigger while holding someone: they explode (a big boom, then they respawn like any catch).
  ownerExplode(p) {
    if (p.shape !== 'fredrick') throw new UserError('Only Fredrick can do that.');
    if (p.carrying == null) return { exploded: false };
    const t = now();
    if ((p.cd.boom || 0) > t) return { exploded: false };
    p.cd.boom = t + 1200;
    const v = this.players.get(p.carrying);
    p.carrying = null;
    if (!v) return { exploded: false };
    const at = { lv: v.lv, x: v.x, z: v.z, y: (v.fy || 0) + v.hh * 0.6 };
    v.carriedBy = null;
    v.fy = 0;
    this.emit('carry', { id: v.id, by: null });
    this.emit('fx', { type: 'explosion', id: v.id, by: p.id, lv: at.lv, x: r2(at.x), y: r2(at.y), z: r2(at.z) });
    const hit = this.catchPlayer(v, 'owner_explode');
    store.logStaff(p.id, 'owner_explode', v.id, { room: this.code }).catch(() => {});
    return { exploded: hit, id: v.id };
  }

  // Held up in front of Fredrick at chest height, never pushed through a wall.
  placeCarried(c, v) {
    const nx = -Math.sin(c.yaw), nz = -Math.cos(c.yaw), d = 0.65;
    const f = reachFraction(c.lv, c.x, c.z, c.x + nx * d, c.z + nz * d, this.doors, 0.25);
    const k = Math.max(0, Math.min(1, f) - 0.05);
    v.lv = c.lv;
    v.x = c.x + nx * d * k;
    v.z = c.z + nz * d * k;
    v.fy = 0.75;
    v.speed = c.speed;
  }

  releaseCarry(c, mode = 'drop') {
    const v = this.players.get(c.carrying);
    c.carrying = null;
    if (!v) return;
    v.carriedBy = null;
    v.fy = 0;
    v.droppedAt = now();
    this.emit('carry', { id: v.id, by: null });
    if (v.away) return;
    const from = { x: v.x, z: v.z };
    let dest = { lv: v.lv, x: v.x, z: v.z };
    if (mode === 'throw') {
      const nx = -Math.sin(c.yaw), nz = -Math.cos(c.yaw), d = 5;
      const f = reachFraction(v.lv, v.x, v.z, v.x + nx * d, v.z + nz * d, this.doors, 0.35);
      const k = Math.max(0, Math.min(1, f) - 0.04);
      dest = { lv: v.lv, x: v.x + nx * d * k, z: v.z + nz * d * k };
    }
    if (!zoneAt(dest.lv, dest.x, dest.z, 0.35)) dest = { lv: c.lv, x: c.x, z: c.z };
    this.emit('fx', { type: mode === 'throw' ? 'thrown' : 'dropped', id: v.id, by: c.id, lv: dest.lv, from: [r2(from.x), r2(from.z)], to: [r2(dest.x), r2(dest.z)] });
    this.teleport(v, dest, mode);
  }

  // Claws while shapeshifted: a swipe that catches whoever is right in front of you.
  ownerClaw(p, targetId) {
    if (!p.shape) throw new UserError('Shapeshift first.');
    const t = now();
    if ((p.cd.claw || 0) > t) return { hit: false };
    p.cd.claw = t + 650;
    this.emit('fx', { type: 'claw_swipe', id: p.id, shape: p.shape });
    const v = this.players.get(Number(targetId));
    if (!v || v === p || v.lv !== p.lv || v.away || v.caught) return { hit: false };
    if (Math.hypot(v.x - p.x, v.z - p.z) > 2.4) return { hit: false };
    if (v.carriedBy == null && this.moveBlocked(p.lv, p.x, p.z, v.x, v.z)) return { hit: false };
    if (v.carriedBy != null) return { hit: false }; // hold them to explode them instead
    // A scratch, not a kill: no catch and no jumpscare (only exploding someone does that).
    // They get shoved a step back from the claws.
    const d = Math.hypot(v.x - p.x, v.z - p.z) || 1;
    const nx = (v.x - p.x) / d, nz = (v.z - p.z) / d;
    const f = reachFraction(v.lv, v.x, v.z, v.x + nx * 1.5, v.z + nz * 1.5, this.doors, 0.35);
    const dest = { lv: v.lv, x: v.x + nx * 1.5 * Math.max(0, f - 0.05), z: v.z + nz * 1.5 * Math.max(0, f - 0.05), yaw: v.yaw };
    this.emit('fx', { type: 'claw_hit', id: p.id, target: v.id, shape: p.shape, lv: v.lv, x: r2(v.x), z: r2(v.z) });
    if (zoneAt(dest.lv, dest.x, dest.z, 0.35)) this.teleport(v, dest, 'scratch');
    store.logStaff(p.id, 'owner_claw', v.id, { room: this.code, shape: p.shape }).catch(() => {});
    return { hit: true };
  }

  // Gary's TP gun: teleport to a spot you can see on the same floor.
  ownerTp(p, x, z) {
    if (p.shape !== 'gary') throw new UserError('The TP gun only works as Gary.');
    const t = now();
    if ((p.cd.tp || 0) > t) throw new UserError('TP gun is recharging.');
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new UserError('Bad target.');
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > 35) throw new UserError('Too far for the TP gun.');
    const zn = zoneAt(p.lv, x, z, 0.35);
    if (!zn) throw new UserError('You cannot teleport there.');
    if (zn.restrict && rank(p.role) < rank(zn.restrict)) throw new UserError('You cannot teleport there.');
    if (reachFraction(p.lv, p.x, p.z, x, z, this.doors, 0.2) < 0.995) throw new UserError('Something is in the way.');
    p.cd.tp = t + 900;
    this.emit('fx', { type: 'tp_beam', id: p.id, lv: p.lv, from: [r2(p.x), r2(p.z)], to: [r2(x), r2(z)] });
    this.teleport(p, { lv: p.lv, x, z, yaw: p.yaw }, 'tp_gun');
    return { x, z };
  }

  // Custom weapons: the server checks range, line of sight and cooldown before anything happens.
  ownerHit(p, a) {
    const w = p.ownerWeapon;
    if (!w) throw new UserError('Equip a weapon first.');
    const k = WEAPON_KINDS[w.kind];
    const t = now();
    if ((p.cd.weapon || 0) > t) return { hit: false };
    p.cd.weapon = t + k.cooldown;
    const range = k.range * (k.melee ? WEAPON_SIZES[w.size] : 1) + (k.melee ? 0.4 : 0);
    const effect = WEAPON_EFFECTS[p.weaponEffect] ? p.weaponEffect : 'knockback';
    let target = null, tx = null, tz = null, ty = 1.2, monster = null;
    if (a.monster === 'gary' && this.gary.spawned && !this.gary.possessed && this.gary.lv === p.lv) { monster = this.gary; tx = monster.x; tz = monster.z; ty = 0.5; }
    else if (a.monster === 'fredrick' && this.fredrick.active && this.fredrick.lv === p.lv) { monster = this.fredrick; tx = monster.x; tz = monster.z; ty = 1.8; }
    else if (a.targetId != null) {
      target = this.players.get(Number(a.targetId));
      if (!target || target === p || target.lv !== p.lv || target.away || target.caught) target = null;
      else { tx = target.x; tz = target.z; ty = Math.max(0.6, target.hh - 0.4); }
    }
    let valid = tx != null && Math.hypot(tx - p.x, tz - p.z) <= range;
    if (valid && reachFraction(p.lv, p.x, p.z, tx, tz, this.doors, 0) < 0.995) valid = false;
    if (valid && !k.melee && !this.isLooking(p, tx, ty, tz, 30, range)) valid = false;
    if (!k.melee) {
      // tracer: to the target when it counts, otherwise to the (range checked) point the gun was aimed at
      let to = valid ? [tx, LEVELS[p.lv].floor + ty, tz] : null;
      if (!to && Array.isArray(a.to) && a.to.length === 3 && a.to.every(Number.isFinite)) {
        const d = Math.hypot(a.to[0] - p.x, a.to[2] - p.z);
        if (d <= k.range) to = a.to;
      }
      this.emit('fx', { type: 'weapon_shot', id: p.id, lv: p.lv, to: to ? to.map(r2) : null, glow: w.glow, kind: w.kind });
    } else this.emit('fx', { type: 'weapon_swing', id: p.id, kind: w.kind, glow: w.glow });
    if (!valid) return { hit: false };

    if (monster) {
      if (monster === this.gary) { this.gary.cooldown = Math.max(this.gary.cooldown, 5); this.gary.nav = null; }
      else { this.fredrick.flinchCd = 0; this.fredrick.flinch(p); }
      this.emit('fx', { type: 'weapon_hit', id: p.id, monster: a.monster, x: r2(tx), y: ty, z: r2(tz), effect: 'stun', glow: w.glow });
      return { hit: true, monster: a.monster };
    }
    this.emit('fx', { type: 'weapon_hit', id: p.id, target: target.id, x: r2(tx), y: ty, z: r2(tz), effect, glow: w.glow });
    if (effect === 'knockback') {
      const d = Math.hypot(tx - p.x, tz - p.z) || 1;
      const nx = (tx - p.x) / d, nz = (tz - p.z) / d;
      const f = reachFraction(p.lv, tx, tz, tx + nx * 3, tz + nz * 3, this.doors, 0.35);
      const dest = { lv: target.lv, x: tx + nx * 3 * Math.max(0, f - 0.05), z: tz + nz * 3 * Math.max(0, f - 0.05) };
      if (zoneAt(dest.lv, dest.x, dest.z, 0.35)) this.teleport(target, dest, 'knockback');
    } else if (effect === 'freeze') target.frozenUntil = t + 2500;
    else if (effect === 'banish') this.respawn(target);
    store.logStaff(p.id, 'owner_weapon', target.id, { room: this.code, kind: w.kind, effect }).catch(() => {});
    return { hit: true, target: target.id, effect };
  }

  // MONSTER CONTROL tab.
  ownerMonster(p, a) {
    const name = a.monster === 'gary' ? 'gary' : a.monster === 'fredrick' ? 'fredrick' : null;
    if (!name) throw new UserError('Pick Gary or Fredrick.');
    const m = this[name];
    if (m.possessed) throw new UserError(`You are ${name === 'gary' ? 'Gary' : 'Fredrick'} right now. Change back first.`);
    const on = !!a.on;
    switch (a.action) {
      case 'freeze': m.ctl.freeze = on; break;
      case 'blind': m.ctl.blind = on; break;
      case 'run': m.ctl.run = on; break;
      case 'target': {
        if (a.targetId == null) { m.ctl.target = null; break; }
        const v = this.players.get(Number(a.targetId));
        if (!v || v.away) throw new UserError('That player is not here.');
        m.ctl.target = v.id;
        if (name === 'gary' && !m.spawned) m.spawnAt(null);
        if (name === 'fredrick') m.wakeForOwner();
        break;
      }
      case 'switch': {
        const v = this.players.get(Number(a.targetId));
        if (!v || v.away || v.caught) throw new UserError('That player is not here.');
        if (v.shape) throw new UserError('They are shapeshifted.');
        if (name === 'gary' && !m.spawned) m.spawnAt(null);
        m.switchWith(v);
        this.emit('fx', { type: 'monster_switch', monster: name, id: v.id });
        break;
      }
      default: throw new UserError('Unknown control.');
    }
    store.logStaff(p.id, `owner_${name}_${a.action}`, a.targetId ?? null, { room: this.code, on }).catch(() => {});
    return { gary: this.gary.status(), fredrick: this.fredrick.status() };
  }

  // A monster with RUN (or one leaving the house) shoves a door open.
  monsterOpenDoor(id, who) {
    const d = DOOR_MAP[id];
    if (!d || this.doors[id] || d.type === 'locked' || d.type === 'scan' || d.type === 'portal') return;
    this.setDoor(id, true, 6);
    this.emit('fx', { type: 'door_bash', door: id, monster: who });
  }

  publicProp(pr) {
    return { id: pr.id, type: pr.type, lv: pr.lv, x: r2(pr.x), y: r2(pr.y), z: r2(pr.z), holder: pr.holder };
  }

  state(forId) {
    const me = this.players.get(forId);
    return {
      code: this.code, name: this.name, isPublic: this.isPublic, maxPlayers: this.maxPlayers,
      players: [...this.players.values()].filter((p) => !p.away).map((p) => this.publicPlayer(p)),
      you: me ? { id: me.id, lv: me.lv, x: me.x, z: me.z, yaw: me.yaw, seq: me.tpSeq } : null,
      doors: this.doors, unlocked: this.unlocked,
      props: Object.values(this.props).map((pr) => this.publicProp(pr)),
      events: this.events.list(), day: this.day, trinkets: this.trinkets,
      gary: this.gary.state(), fredrick: this.fredrick.state_(), watcher: this.watcher.state(),
      serverTime: now(),
    };
  }

  // ---------- helpers used by monsters ----------
  isLooking(p, tx, ty, tz, coneDeg, maxDist, { opaque = true } = {}) {
    if (p.away) return false;
    const floor = LEVELS[p.lv].floor;
    const ex = p.x, ey = floor + p.hh + (p.fy || 0), ez = p.z;
    const dx = tx - ex, dy = floor + ty - ey, dz = tz - ez;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxDist) return false;
    if (dist < 0.35) return true;
    const cp = Math.cos(p.pitch);
    const fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp;
    const dot = (fx * dx + fy * dy + fz * dz) / dist;
    if (dot < Math.cos((coneDeg * Math.PI) / 180)) return false;
    return !blocked(p.lv, ex, ez, tx, tz, this.doors, { opaque, pad: -0.03 });
  }

  isAnyoneLooking(lv, x, y, z, { cone = 60, maxDist = 30 } = {}) {
    for (const p of this.players.values()) {
      if (p.away || p.caught || p.lv !== lv) continue;
      if (this.isLooking(p, x, y, z, cone, maxDist)) return true;
    }
    return false;
  }

  nearestPlayer(lv, x, z, maxDist, filter) {
    let best = null, bd = maxDist;
    for (const p of this.players.values()) {
      if (p.away || p.lv !== lv || !filter(p)) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  award(p, achId) {
    const set = p.o.achSet || (p.o.achSet = new Set());
    if (set.has(achId)) return Promise.resolve(null);
    set.add(achId);
    return store.unlockAchievement(p.id, achId)
      .then((a) => { if (a) store.pushProfile(p.id); return a; })
      .catch((e) => { set.delete(achId); console.error('[award]', e.message); return null; });
  }

  daily(p, challengeId, by = 1) {
    store.progressDaily(p.id, challengeId, by).catch((e) => console.error('[daily]', e.message));
  }

  catchPlayer(p, monster) {
    const t = now();
    if (p.caught || p.away || p.caughtUntil > t) return false;
    if (p.shape && !monster.startsWith('owner')) return false; // monsters leave their own kind alone
    if (p.carriedBy != null && !monster.startsWith('owner')) return false; // already in Fredrick's hands
    if (p.shieldUntil > t) {
      this.emit('fx', { type: 'shield_block', id: p.id, monster });
      return false;
    }
    p.caughtUntil = t + 3300;
    p.caught = true;
    this.releaseProps(p);
    this.emit('caught', { id: p.id, monster });
    if (!monster.startsWith('owner')) this.award(p, monster === 'gary' ? 'caught_gary' : 'caught_fredrick');
    store.incStat(p.id, 'caught_' + (monster.includes('gary') ? 'gary' : 'fredrick')).catch(() => {});
    setTimeout(() => {
      if (this.players.get(p.id) === p) this.respawn(p);
    }, 2600);
    return true;
  }

  respawn(p) {
    const [sx, sz] = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
    this.teleport(p, { lv: 'surface', x: sx, z: sz, yaw: SPAWN_YAW }, 'respawn');
  }

  teleport(p, dest, reason = 'teleport') {
    if (p.carriedBy != null && reason !== 'carry') {
      const c = this.players.get(p.carriedBy);
      p.carriedBy = null;
      p.fy = 0;
      if (c) c.carrying = null;
      this.emit('carry', { id: p.id, by: null });
    }
    this.releaseProps(p);
    p.lv = dest.lv;
    p.x = dest.x;
    p.z = dest.z;
    if (dest.yaw != null) p.yaw = dest.yaw;
    p.tpSeq++;
    p.lastPoseAt = now();
    p.speed = 0;
    p.zone = null;
    hub.toPlayer(p.id, 'teleport', { lv: p.lv, x: p.x, z: p.z, yaw: dest.yaw ?? null, seq: p.tpSeq, reason });
    // Fredrick going up a ladder or through a hatch brings whoever he is holding
    if (p.carrying != null && reason !== 'carry') {
      const v = this.players.get(p.carrying);
      if (v && !v.away) { this.placeCarried(p, v); this.teleport(v, { lv: v.lv, x: v.x, z: v.z }, 'carry'); v.fy = 0.75; }
      else p.carrying = null;
    }
  }

  // ---------- movement ----------
  moveBlocked(lv, ax, az, bx, bz) {
    const inside = (b) => ax > b.minX && ax < b.maxX && az > b.minZ && az < b.maxZ;
    for (const b of SOLID[lv]) if (!inside(b) && segmentHitsBox(ax, az, bx, bz, b, -0.05)) return true;
    for (const d of DOORS) {
      if (d.lv !== lv) continue;
      if (d.type !== 'portal' && this.doors[d.id]) continue;
      const b = doorBox(d);
      if (!inside(b) && segmentHitsBox(ax, az, bx, bz, b, -0.05)) return true;
    }
    return false;
  }

  handlePose(p, d) {
    if (!d || typeof d !== 'object' || p.away) return;
    if (d.s !== p.tpSeq) return; // stale pose from before a teleport
    const x = num(d.x), z = num(d.z), yaw = num(d.yaw), pitch = num(d.pitch), hh = num(d.hh);
    if ([x, z, yaw, pitch, hh].some(Number.isNaN)) return;
    const t = now();
    const dt = Math.min(1.0, Math.max(0.02, (t - p.lastPoseAt) / 1000));
    p.lastPoseAt = t;
    p.yaw = yaw % (Math.PI * 2);
    p.pitch = Math.max(-1.55, Math.min(1.55, pitch));
    // Fredrick shapeshift makes the Owner taller; Gorilla Movement lets the Owner leave the floor.
    p.hh = Math.max(0.4, Math.min(p.shape === 'fredrick' ? 2.95 : 2.2, hh));
    const L = LEVELS[p.lv];
    const fy = num(d.fy);
    const carried = p.carriedBy != null;
    if (!carried) p.fy = p.gorilla && !Number.isNaN(fy) ? Math.max(0, Math.min(L.ceil - L.floor - 0.8, fy)) : 0;
    p.vr = !!d.vr;
    p.fl = !!d.fl;
    if (p.caught) return;
    if (!carried && p.frozenUntil > t) { // frozen by the Owner's weapon
      if (Math.hypot(x - p.x, z - p.z) > 0.05) { p.needsCorrect = true; if (t - p.lastCorrect > 150) this.sendCorrection(p); }
      return;
    }

    if (!carried) {
    const dist = Math.hypot(x - p.x, z - p.z);
    const maxSpeed = p.gorilla ? 15 : MAX_SPEED;
    let valid = true;
    if (d.tp) {
      valid = dist <= 9.5 && t - (p.lastTp || 0) > 250;
      if (valid) p.lastTp = t;
      else markMod(p.o, 'teleport');
    } else {
      valid = dist <= maxSpeed * dt * 1.4 + 0.4;
      if (!valid) markMod(p.o, 'speed');
    }
    if (valid && dist > 0.0005 && this.moveBlocked(p.lv, p.x, p.z, x, z)) { valid = false; markMod(p.o, 'walls'); }
    if (valid && !zoneAt(p.lv, x, z, 0.35)) { valid = false; markMod(p.o, 'bounds'); }

    if (valid) {
      p.speed = p.speed * 0.6 + (dist / dt) * 0.4;
      p.x = x;
      p.z = z;
      p.rejects = 0;
    } else {
      p.rejects++;
      p.needsCorrect = true;
      if (t - p.lastCorrect > 150) this.sendCorrection(p);
    }
    } // (carried players skip all of the movement above)

    const hand = (h) => {
      // [x, y, z, qx, qy, qz, qw] plus optional [grip, trigger] finger curl (0..1)
      if (!Array.isArray(h) || (h.length !== 7 && h.length !== 9) || !h.every((v) => Number.isFinite(v))) return null;
      const L = LEVELS[p.lv];
      const hy = L.floor + (p.fy || 0) + p.hh;
      if (Math.hypot(h[0] - p.x, h[1] - hy, h[2] - p.z) > 1.8) return null;
      const out = h.slice(0, 7);
      // hands can't reach through walls, windows or closed doors, or below the floor / above the ceiling
      const f = reachFraction(p.lv, p.x, p.z, h[0], h[2], this.doors, 0);
      if (f < 0.5) markMod(p.o, 'hands');
      if (f < 1) {
        const k = Math.max(0, f - 0.02);
        out[0] = p.x + (h[0] - p.x) * k;
        out[1] = hy + (h[1] - hy) * k;
        out[2] = p.z + (h[2] - p.z) * k;
      }
      out[1] = Math.max(L.floor + 0.02, Math.min(L.ceil - 0.02, out[1]));
      if (h.length === 9) out.push(Math.max(0, Math.min(1, h[7])), Math.max(0, Math.min(1, h[8])));
      return out;
    };
    p.lh = p.vr ? hand(d.lh) : null;
    p.rh = p.vr ? hand(d.rh) : null;
  }

  sendCorrection(p) {
    p.lastCorrect = now();
    p.needsCorrect = false;
    p.tpSeq++; // poses sent before the client applies this correction are ignored
    hub.toPlayer(p.id, 'correct', { lv: p.lv, x: p.x, z: p.z, seq: p.tpSeq });
  }

  updateZone(p) {
    const z = zoneAt(p.lv, p.x, p.z, 0.3);
    if (z && z.restrict && (rank(p.role) < rank(z.restrict) || (z.id === 'owner_room' && !isOwner(p.id, p.role)))) {
      // (not their fault if Fredrick just put them down in there)
      if (!(p.droppedAt && now() - p.droppedAt < 3000)) markMod(p.o, 'restricted');
      const dest = z.id === 'owner_room' ? TELEPORTS.owner_eject : z.id === 'vault_room' && rank(p.role) >= rank('STAFF') ? TELEPORTS.vault_eject : TELEPORTS.staff_eject;
      this.teleport(p, dest, 'denied');
      this.emit('fx', { type: 'access_denied', id: p.id });
      hub.notify(p.id, 'ACCESS DENIED', 'danger');
      return;
    }
    const id = z ? z.id : null;
    if (id === p.zone) return;
    const prev = p.zone;
    p.zone = id;
    if (!z) return;
    if (z.id === 'backyard') {
      this.award(p, 'explore_backyard');
      if (prev === 'rear_hall') this.daily(p, 'backyard_trips');
    }
    if (z.id === 'shed') { this.award(p, 'visit_shed'); this.daily(p, 'shed'); }
    if (z.lv === 'basement' && !['drawing_storage', 'boiler_room', 'basement_main'].includes(prev)) {
      this.award(p, 'explore_basement');
      this.daily(p, 'basement');
    }
    if (z.id === 'secret_room') { this.award(p, 'discover_bookshelf'); this.daily(p, 'bookshelf'); }
    if (z.lv === 'bunker' && !(prev || '').startsWith('bunker')) { this.award(p, 'find_bunker'); this.daily(p, 'bunker'); }
  }

  // ---------- doors ----------
  setDoor(id, open, autoClose = 0) {
    this.doors[id] = open;
    clearTimeout(this.doorTimers[id]);
    if (open && autoClose > 0) this.doorTimers[id] = setTimeout(() => this.tryAutoClose(id), autoClose * 1000);
    this.emit('door', { id, open });
  }

  tryAutoClose(id) {
    const d = DOOR_MAP[id];
    const b = doorBox(d);
    const someoneInDoorway = this.activePlayers().some((p) =>
      p.lv === d.lv && p.x > b.minX - 0.45 && p.x < b.maxX + 0.45 && p.z > b.minZ - 0.45 && p.z < b.maxZ + 0.45);
    if (someoneInDoorway) { this.doorTimers[id] = setTimeout(() => this.tryAutoClose(id), 1500); return; }
    this.setDoor(id, false);
  }

  useDoor(p, doorId) {
    const d = DOOR_MAP[doorId];
    if (!d) return fail('No door.');
    switch (d.type) {
      case 'locked':
        this.emit('fx', { type: 'door_rattle', id: doorId });
        return fail('It will not open. The handle feels cold.');
      case 'normal':
        this.setDoor(doorId, !this.doors[doorId]);
        return ok();
      case 'role': {
        const perm = doorId === 'staff' ? 'staffRoom' : 'vault';
        if (!can(p.role, perm)) {
          this.emit('fx', { type: 'access_denied', id: p.id, door: doorId });
          store.logActivity('access_denied', p.id, this.code, { door: doorId });
          return fail('ACCESS DENIED');
        }
        const open = !this.doors[doorId];
        this.setDoor(doorId, open, open ? d.autoClose : 0);
        if (doorId === 'vault' && open) {
          this.emit('fx', { type: 'vault_open' });
          this.award(p, 'staff_vault');
        }
        return ok();
      }
      case 'secret':
        return fail('Just an old bookshelf... one of the books looks out of place.');
      case 'scan':
        // the Owner's panel only answers to the face scanner (or the release button inside)
        return fail('A smooth metal panel. There is a scanner on the wall next to it.');
      case 'code':
        if (!this.unlocked[doorId]) return fail('Locked tight. A keypad glows beside it.');
        this.setDoor(doorId, !this.doors[doorId]);
        return ok();
      default:
        return fail('Nothing happens.');
    }
  }

  // ---------- interactions ----------
  resolveInteractable(id) {
    if (typeof id !== 'string' || id.length > 40) return null;
    const it = INTERACT_MAP[id];
    if (it) return it;
    if (id.startsWith('trinket:')) {
      const idx = Number(id.slice(8));
      if (this.trinkets.includes(idx)) {
        const s = TRINKET_SPOTS[idx];
        return { id, kind: 'trinket', lv: s[0], x: s[1], z: s[2], r: 1.6, idx };
      }
    }
    return null;
  }

  async interact(p, id) {
    const it = this.resolveInteractable(id);
    if (!it) return fail('Nothing to interact with.');
    if (p.caught) return fail('...');
    if (p.carriedBy != null) return fail('Fredrick is holding you! You can\'t reach anything.');
    if (it.lv !== p.lv || Math.hypot(p.x - it.x, p.z - it.z) > it.r + 0.75) return fail('You are too far away.');

    switch (it.kind) {
      case 'door':
        return this.useDoor(p, it.door);
      case 'redbook':
      case 'lever':
        this.setDoor('bookshelf', true, DOOR_MAP.bookshelf.autoClose);
        this.emit('fx', { type: 'bookshelf' });
        return ok({ message: it.kind === 'redbook' ? 'Click. The whole bookshelf grinds sideways...' : 'The lever creaks. The bookshelf slides open.' });
      case 'hatch':
        this.emit('fx', { type: 'hatch', lv: 'surface' });
        this.teleport(p, TELEPORTS[it.to], 'hatch');
        return ok();
      case 'ladder':
        this.teleport(p, TELEPORTS[it.to], 'ladder');
        return ok();
      case 'portal':
        if (!this.unlocked.bunker) return fail('Sealed tight. The rusty keypad beside it blinks red.');
        this.teleport(p, TELEPORTS.bunker_arrive, 'bunker');
        return ok({ message: 'You descend a long, freezing ladder...' });
      case 'note': {
        const isNew = await store.discover(p.id, 'note', it.note);
        if (isNew) {
          await store.addXp(p.id, 15, 'note');
          this.daily(p, 'notes');
          const n = (await store.discoveries(p.id, 'note')).length;
          if (n >= 8) this.award(p, 'lore_hunter');
          store.pushProfile(p.id);
        }
        return ok({ ui: 'note', note: it.note });
      }
      case 'collectible': {
        const isNew = await store.discover(p.id, 'collectible', it.col);
        if (!isNew) return ok({ message: 'You already found this one.' });
        await store.addCoins(p.id, 40, 'collectible:' + it.col);
        await store.addXp(p.id, 50, 'collectible');
        await store.incStat(p.id, 'collectibles');
        const n = (await store.discoveries(p.id, 'collectible')).length;
        if (n >= 5) this.award(p, 'collector_5');
        if (n >= COLLECTIBLES.length) this.award(p, 'collector_all');
        await store.pushProfile(p.id);
        return ok({ message: `Found: ${it.label}! +40 coins, +50 XP (${n}/${COLLECTIBLES.length})`, collected: it.col });
      }
      case 'trinket': {
        const isNew = await store.discover(p.id, 'trinket', `${this.day}:${it.idx}`);
        if (!isNew) return ok({ message: 'You already found this trinket today.' });
        await store.addCoins(p.id, 15, 'trinket');
        await store.addXp(p.id, 10, 'trinket');
        this.daily(p, 'trinkets');
        await store.pushProfile(p.id);
        return ok({ message: 'Hidden trinket found! +15 coins', trinket: it.idx });
      }
      case 'pickup': {
        if (await store.hasItem(p.id, it.item)) return ok({ message: 'You already have one of these.' });
        await store.grantItem(p.id, it.item, 'found');
        await store.pushProfile(p.id);
        return ok({ message: `You picked up a ${ITEM_MAP[it.item].name}! Equip it from your inventory.` });
      }
      case 'armor': {
        if (!can(p.role, 'vault')) return fail('ACCESS DENIED');
        if (p.zone !== 'vault_room') return fail('You need to be inside the vault.');
        await store.grantItem(p.id, it.item, 'vault');
        await this.manager.equip(p.o, it.item);
        await store.logStaff(p.id, 'vault_claim', p.id, { item: it.item });
        return ok({ message: `${ITEM_MAP[it.item].name} equipped. Use its ability with F (desktop) or B (VR).` });
      }
      case 'staffcostume': {
        if (!can(p.role, 'staffItems')) return fail('ACCESS DENIED');
        await store.grantItem(p.id, 'staff_suit', 'staff');
        await this.manager.equip(p.o, 'staff_suit');
        return ok({ message: 'Staff Uniform equipped. Your floating label shows your real role.' });
      }
      case 'cabinet': {
        const found = await store.discoveries(p.id, 'collectible');
        if (!found.includes('rusty_key')) return fail('Locked. There is a small, rusty keyhole.');
        const a = await this.award(p, 'open_cabinet');
        if (!a) return ok({ message: 'The cabinet is empty now. Just dust and a smell of old paper.' });
        return ok({ message: 'The rusty key turns! Inside: a pair of round glasses and a pile of coins.' });
      }
      case 'drawings': {
        if ((p.cd.drawings || 0) > now()) return fail('You are still looking through the last pile.');
        p.cd.drawings = now() + 2500;
        const d = DRAWINGS[Math.floor(Math.random() * DRAWINGS.length)];
        await store.discover(p.id, 'drawing', d.id);
        if (d.secret) { this.award(p, 'secret_drawing'); this.daily(p, 'secret_drawing'); }
        return ok({ ui: 'drawing', drawing: d.id });
      }
      case 'vaultchest': {
        if (p.zone !== 'bunker_vault') return fail('You need to be inside the vault.');
        const a = await this.award(p, 'bunker_vault');
        await store.grantItem(p.id, 'lab_coat', 'secret');
        await store.pushProfile(p.id);
        return ok({ message: a ? 'Inside: a goat skull mask, a lab coat and 400 coins!' : 'The chest is empty except for dust and a single gray hair.' });
      }
      case 'trampoline':
        return ok({ message: this.fredrick.state === 'sleeping' ? 'You hear slow, heavy breathing coming from underneath...' : 'The torn trampoline sags. Something big was lying under it.' });
      case 'swing':
        this.emit('fx', { type: 'swing' });
        return ok();
      case 'tv':
        this.emit('fx', { type: 'tv' });
        return ok({ message: 'Static... for a second you see the backyard on the screen. Something is standing by the fence.' });
      case 'boiler':
        this.emit('fx', { type: 'boiler_bang' });
        return ok({ message: 'The boiler groans. On the far wall, a rusty panel with a keypad.' });
      case 'scanner': {
        // Face scanner: runs a "biometric lookup" of who is standing in front of it. Only player
        // ID 0 (the Owner, enforced by the database) gets in. The result comes from the server.
        if ((p.cd.scan || 0) > now()) return fail('Scanner is busy...');
        p.cd.scan = now() + 3200;
        const granted = isOwner(p.id, p.role);
        this.emit('fx', { type: 'face_scan', id: p.id, pid: p.id, role: granted ? 'OWNER' : p.role, ok: granted });
        if (!granted) {
          store.logActivity('access_denied', p.id, this.code, { door: 'owner' });
          setTimeout(() => hub.notify(p.id, 'FACE NOT RECOGNISED. ACCESS DENIED', 'danger'), 2300);
          return ok({ scanning: true });
        }
        setTimeout(() => { if (this.players.get(p.id) === p) this.setDoor('owner', true, DOOR_MAP.owner.autoClose); }, 2400);
        return ok({ scanning: true });
      }
      case 'ownerexit':
        if (!isOwner(p.id, p.role)) return fail('ACCESS DENIED');
        this.setDoor('owner', !this.doors.owner, this.doors.owner ? 0 : DOOR_MAP.owner.autoClose);
        return ok();
      case 'ownerconsole':
        if (!isOwner(p.id, p.role)) return fail('ACCESS DENIED');
        return ok({ ui: 'ownermenu' });
      case 'staffpanel':
        if (!can(p.role, 'staffPanel')) {
          this.emit('fx', { type: 'access_denied', id: p.id });
          return fail('ACCESS DENIED');
        }
        return ok({ ui: 'staff' });
      case 'keypad':
        return ok({ ui: 'keypad', target: it.target, digits: it.digits, id: it.id });
      case 'shop':
        return ok({ ui: 'shop', item: it.item || null });
      case 'wardrobe':
        return ok({ ui: 'wardrobe' });
      case 'clock':
      case 'computer':
      case 'leaderboard':
      case 'monitors':
      case 'map':
        return ok({ ui: it.kind });
      default:
        return fail('Nothing happens.');
    }
  }

  keypad(p, id, code) {
    const it = INTERACT_MAP[id];
    if (!it || it.kind !== 'keypad') return fail('No keypad.');
    if (it.lv !== p.lv || Math.hypot(p.x - it.x, p.z - it.z) > it.r + 0.75) return fail('You are too far away.');
    const t = now();
    p.keypadTries = p.keypadTries.filter((x) => t - x < 60000);
    if (p.keypadTries.length >= 6) return fail('The keypad buzzes and locks up. Wait a minute.');
    p.keypadTries.push(t);
    const entered = String(code ?? '').replace(/\D/g, '').slice(0, 8);
    const expected = it.target === 'bunker' ? config.bunkerCode : config.bunkerVaultCode;
    if (entered !== expected) {
      this.emit('fx', { type: 'keypad_denied', id });
      return fail('ACCESS DENIED');
    }
    this.unlocked[it.target] = true;
    this.setDoor(it.target, true);
    this.emit('fx', { type: 'keypad_ok', id });
    store.logActivity('unlock', p.id, this.code, { target: it.target });
    return ok({ message: it.target === 'bunker' ? 'The heavy door unlocks with a hiss of stale air...' : 'The specimen vault door clunks open.' });
  }

  // ---------- tools ----------
  async tool(p, d) {
    const toolId = p.equipped.tool;
    if (!toolId || d.tool !== toolId) return fail('Equip that tool first.');
    const item = ITEM_MAP[toolId];
    if (item.minRole && rank(p.role) < rank(item.minRole)) return fail('Not authorized.');
    if (p.caught) return fail('...');
    const t = now();
    const cool = (key, ms) => {
      if ((p.cd[key] || 0) > t) return false;
      p.cd[key] = t + ms;
      return true;
    };
    const target = d.target != null ? this.players.get(Number(d.target)) : null;
    const validTarget = target && !target.away && target.id !== p.id && target.lv === p.lv;

    switch (toolId) {
      case 'gold_blaster': {
        if (!this.manager.settings.goldBlasterEnabled) return fail('The Gold Blaster is disabled right now.');
        if (!cool('blaster', 900)) return fail('Recharging...');
        this.emit('fx', { type: 'blaster', id: p.id });
        if (!validTarget) return ok();
        if (!this.isLooking(p, target.x, Math.max(0.8, target.hh - 0.5), target.z, 14, 26)) return ok({ message: 'Missed!' });
        if ((p.cd.blasterReward || 0) > t) return ok({ message: `Coins recharge in ${Math.ceil((p.cd.blasterReward - t) / 1000)}s.` });
        const day = store.dayKey();
        if (!p.o.blasterDay || p.o.blasterDay.day !== day) p.o.blasterDay = { day, n: 0 };
        if (p.o.blasterDay.n >= 30) return ok({ message: 'Daily Gold Blaster coin limit reached.' });
        p.cd.blasterReward = t + 15000;
        p.o.blasterDay.n++;
        await store.addCoins(target.id, 100, 'gold_blaster', p.id);
        this.emit('fx', { type: 'coins', id: target.id, amount: 100 });
        hub.notify(target.id, `${p.name} hit you with the Gold Blaster! +100 COINS`, 'coins');
        this.award(p, 'generous');
        store.pushProfile(target.id);
        return ok({ message: `+100 coins for ${target.name}!` });
      }
      case 'staff_kick_hammer':
      case 'staff_hammer_skin': {
        if (!can(p.role, 'kickHammer')) return fail('Only staff can use the kick hammer.');
        if (!cool('hammer', 700)) return fail('...');
        this.emit('fx', { type: 'hammer_swing', id: p.id });
        if (d.target == null) return ok();
        if (Number(d.target) === p.id) return fail('The hammer will never kick its owner.');
        if (!validTarget) return ok();
        if (Math.hypot(target.x - p.x, target.z - p.z) > 3.4) return ok({ message: 'Too far away to hit.' });
        if (!canActOn(p.role, target.role)) return fail('You cannot kick someone of equal or higher rank.');
        this.emit('fx', { type: 'hammer_hit', id: target.id, by: p.id });
        await store.logStaff(p.id, 'kick_hammer', target.id, { room: this.code });
        const tid = target.id;
        setTimeout(() => this.manager.kickFromRoom(tid, p.id, 'Hit by the Staff Kick Hammer'), 450);
        return ok({ message: `${target.name} was kicked from the lobby.` });
      }
      case 'toy_hammer':
        if (!cool('toy', 450)) return ok();
        if (validTarget && Math.hypot(target.x - p.x, target.z - p.z) < 3) this.emit('fx', { type: 'bonk', id: target.id, by: p.id });
        else this.emit('fx', { type: 'squeak', id: p.id });
        return ok();
      case 'noise_maker':
        if (!cool('noise', 6000)) return fail('Catch your breath first.');
        this.emit('fx', { type: 'noise', id: p.id, lv: p.lv, x: p.x, z: p.z });
        if (p.lv === 'surface') this.fredrick.hear(p.x, p.z, 1);
        return ok();
      case 'camera': {
        if (!cool('camera', 2500)) return fail('The flash is recharging.');
        this.emit('fx', { type: 'flash', id: p.id });
        let shot = false;
        const g = this.gary;
        if (g.spawned && g.lv === p.lv && this.isLooking(p, g.x, g.y + 0.25, g.z, 22, 22)) shot = true;
        const f = this.fredrick;
        if (f.active && p.lv === 'surface' && this.isLooking(p, f.x, 1.9, f.z, 22, 30)) {
          shot = true;
          if (Math.hypot(f.x - p.x, f.z - p.z) < 12) f.flinch(p);
        }
        const w = this.watcher;
        if (w.visible && w.lv === p.lv && this.isLooking(p, w.x, 1.8, w.z, 22, 55)) shot = true;
        if (shot) this.award(p, 'photographer');
        return ok({ message: shot ? 'Got it on film!' : null });
      }
      default:
        return ok();
    }
  }

  async ability(p) {
    const armorId = p.equipped.armor;
    const item = armorId && ITEM_MAP[armorId];
    if (!item || !item.ability) return fail('Equip a vault armor set first.');
    if (rank(p.role) < rank(item.minRole)) return fail('Not authorized.');
    const t = now();
    const key = 'ab_' + armorId;
    if ((p.cd[key] || 0) > t) return fail(`Ability recharging (${Math.ceil((p.cd[key] - t) / 1000)}s).`);
    const ab = item.ability;
    const dur = ab.duration * 1000;
    if (ab.id === 'blink') {
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      let dest = null;
      for (let dist = 6; dist >= 1; dist -= 0.5) {
        const x = p.x + fx * dist, z = p.z + fz * dist;
        if (zoneAt(p.lv, x, z, 0) && !this.moveBlocked(p.lv, p.x, p.z, x, z)) { dest = { x, z }; break; }
      }
      if (!dest) return fail('No room to blink there.');
      p.cd[key] = t + ab.cooldown * 1000;
      this.emit('fx', { type: 'ability', id: p.id, ability: ab.id, armor: armorId, duration: ab.duration, from: [p.x, p.z] });
      this.teleport(p, { lv: p.lv, x: dest.x, z: dest.z, yaw: p.yaw }, 'blink');
      return ok({ cooldown: ab.cooldown });
    }
    p.cd[key] = t + ab.cooldown * 1000;
    if (ab.id === 'invisible') p.invisibleUntil = t + dur;
    if (ab.id === 'phantom') p.phantomUntil = t + dur;
    if (ab.id === 'shield') p.shieldUntil = t + dur;
    this.emit('fx', { type: 'ability', id: p.id, ability: ab.id, armor: armorId, duration: ab.duration });
    return ok({ cooldown: ab.cooldown });
  }

  // ---------- synced grabbable objects ----------
  grab(p, id) {
    const pr = this.props[id];
    if (!pr) return fail('Nothing to grab.');
    if (pr.holder != null && pr.holder !== p.id) return fail('Someone else is holding that.');
    if (pr.lv !== p.lv || Math.hypot(pr.x - p.x, pr.z - p.z) > 2.6) return fail('Too far away.');
    this.releaseProps(p);
    pr.holder = p.id;
    this.emit('prop', this.publicProp(pr));
    return ok();
  }

  drop(p, id, d = {}) {
    const pr = this.props[id];
    if (!pr || pr.holder !== p.id) return fail('You are not holding that.');
    let x = num(d.x), z = num(d.z);
    if (Number.isNaN(x) || Number.isNaN(z) || Math.hypot(x - p.x, z - p.z) > 2.2 || !zoneAt(p.lv, x, z, 0)) { x = p.x; z = p.z; }
    this.placeProp(pr, p.lv, x, z);
    return ok();
  }

  placeProp(pr, lv, x, z) {
    pr.holder = null;
    pr.lv = lv;
    pr.x = x;
    pr.z = z;
    pr.y = PROP_REST[pr.type] ?? 0;
    this.emit('prop', this.publicProp(pr));
  }

  releaseProps(p) {
    for (const pr of Object.values(this.props)) if (pr.holder === p.id) this.placeProp(pr, p.lv, p.x, p.z);
  }

  // ---------- simulation ----------
  snapshot() {
    const t = now();
    const ps = [];
    for (const p of this.players.values()) {
      if (p.away) continue;
      let flags = 0;
      if (p.vr) flags |= 1;
      if (p.fl) flags |= 2;
      if (p.invisibleUntil > t) flags |= 4;
      if (p.phantomUntil > t) flags |= 8;
      if (p.shieldUntil > t) flags |= 16;
      if (p.caught) flags |= 32;
      if (isMuted(p.o)) flags |= 64;
      if (p.shape) flags |= SHAPE_FLAG[p.shape];
      if (p.gorilla) flags |= 512;
      if (p.frozenUntil > t) flags |= 1024;
      if (p.carriedBy != null) flags |= 2048;
      if (p.carrying != null) flags |= 4096;
      ps.push([p.id, LV_INDEX[p.lv], r2(p.x), r2(p.hh), r2(p.z), r2(p.yaw), r2(p.pitch), flags,
        p.lh ? p.lh.map(r3) : 0, p.rh ? p.rh.map(r3) : 0, r2(p.fy)]);
    }
    return { t, p: ps, g: this.gary.state(), f: this.fredrick.state_(), w: this.watcher.state() };
  }

  tick(dt) {
    const t = now();
    for (const p of [...this.players.values()]) {
      if (p.away && t - p.awaySince > AWAY_GRACE_MS) this.manager.dropAwayPlayer(this, p.id);
    }
    const day = store.dayKey();
    if (day !== this.day) {
      this.day = day;
      this.trinkets = trinketIndices(day);
      this.emit('trinkets', { day, trinkets: this.trinkets });
    }
    for (const p of this.players.values()) {
      if (p.away) continue;
      p.invisible = p.invisibleUntil > t;
      p.caught = p.caughtUntil > t;
      if (p.carrying != null) {
        const v = this.players.get(p.carrying);
        if (!v || v.away || v.carriedBy !== p.id) { p.carrying = null; if (v) { v.carriedBy = null; v.fy = 0; } }
        else this.placeCarried(p, v);
      }
      if (p.carriedBy != null) { p.needsCorrect = false; continue; } // Fredrick is holding them
      if (p.needsCorrect && t - p.lastCorrect > 150) this.sendCorrection(p);
      this.updateZone(p);
    }
    this.gary.update(dt);
    this.fredrick.update(dt);
    this.watcher.update(dt, this.events.enabled('watcher'));
    this.events.update(dt);

    this.secondTimer += dt;
    if (this.secondTimer >= 1) {
      this.secondTimer = 0;
      for (const p of this.activePlayers()) {
        if (p.zone !== 'backyard') continue;
        if (this.fredrick.active) this.award(p, 'night_owl');
        if (p.speed > 4.2 && t - p.noiseAt > 1500) {
          p.noiseAt = t;
          this.fredrick.hear(p.x, p.z, 0.45);
        }
      }
    }
    if (this.players.size) {
      const io = hub.io();
      if (io) io.to(this.channel).volatile.emit('snap', this.snapshot());
    }
  }
}
