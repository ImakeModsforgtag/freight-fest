// Creates, lists and isolates rooms; runs the authoritative simulation loop.
import { Room, isMuted } from './room.js';
import * as hub from '../hub.js';
import * as store from '../store.js';
import { q } from '../db.js';
import { config } from '../config.js';
import { ITEM_MAP } from '../../shared/catalog.js';
import { rank } from '../../shared/roles.js';
import { EVENT_TYPES } from './events.js';

const UserError = store.UserError;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TICK_HZ = 12;

export function defaultSettings() {
  return {
    eventsEnabled: Object.fromEntries(Object.keys(EVENT_TYPES).map((k) => [k, true])),
    eventFrequency: 1,
    eventMin: config.eventMinSeconds,
    eventMax: config.eventMaxSeconds,
    goldBlasterEnabled: true,
    motd: 'Welcome to Freight Fest. Something is wrong with this house.',
  };
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.settings = defaultSettings();
    this.timer = null;
    hub.hooks.playerChanged = (id) => this.playerChanged(id);
  }

  async loadSettings() {
    const saved = await store.getSetting('game', null);
    if (saved && typeof saved === 'object') {
      Object.assign(this.settings, saved, {
        eventsEnabled: { ...this.settings.eventsEnabled, ...(saved.eventsEnabled || {}) },
        eventMin: config.eventMinSeconds,
        eventMax: config.eventMaxSeconds,
      });
    }
  }

  async saveSettings(actorId) {
    const { eventMin, eventMax, ...persist } = this.settings;
    await store.setSetting('game', persist, actorId);
  }

  start() {
    let last = Date.now();
    this.timer = setInterval(() => {
      const t = Date.now();
      const dt = Math.min(0.25, (t - last) / 1000);
      last = t;
      for (const r of this.rooms.values()) {
        try {
          r.tick(dt);
        } catch (err) {
          console.error(`[room ${r.code}] tick error`, err);
        }
      }
      this.cleanup();
    }, 1000 / TICK_HZ);
  }

  stop() {
    clearInterval(this.timer);
  }

  genCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 6; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  roomOf(o) {
    return o && o.roomCode ? this.rooms.get(o.roomCode) || null : null;
  }

  create(o, { name, isPublic, maxPlayers }) {
    if (this.rooms.size >= config.maxRooms) throw new UserError('The server has too many rooms right now. Join an existing one.');
    const cleanName = String(name || '').replace(/[^A-Za-z0-9 '_.!?-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || `${o.displayName}'s House`;
    const max = Math.max(2, Math.min(12, Math.trunc(Number(maxPlayers) || 8)));
    const room = new Room(this, { code: this.genCode(), name: cleanName, isPublic: !!isPublic, maxPlayers: max, createdBy: o.id });
    this.rooms.set(room.code, room);
    store.logActivity('room_create', o.id, room.code, { name: cleanName, isPublic: !!isPublic, max });
    return room;
  }

  listPublic() {
    return [...this.rooms.values()]
      .filter((r) => r.isPublic)
      .map((r) => ({ code: r.code, name: r.name, players: r.activePlayers().length, max: r.maxPlayers }))
      .sort((a, b) => b.players - a.players);
  }

  join(o, rawCode) {
    const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const room = this.rooms.get(code);
    if (!room) throw new UserError('No room exists with that code.');
    const kickedUntil = room.kicked.get(o.id);
    if (kickedUntil && kickedUntil > Date.now()) throw new UserError('You were kicked from that room. Try again in a few minutes.');
    if (room.players.has(o.id)) {
      if (o.roomCode !== code) { this.leave(o, 'switch'); o.roomCode = code; }
      room.resume(o);
      return room.state(o.id);
    }
    if (room.activePlayers().length >= room.maxPlayers) throw new UserError('That room is full.');
    this.leave(o, 'switch');
    room.addPlayer(o);
    o.roomCode = code;
    return room.state(o.id);
  }

  quick(o, excludeCode = null) {
    const candidates = [...this.rooms.values()].filter((r) =>
      r.isPublic && r.code !== excludeCode && r.activePlayers().length < r.maxPlayers && !((r.kicked.get(o.id) || 0) > Date.now()));
    candidates.sort((a, b) => b.activePlayers().length - a.activePlayers().length);
    const room = candidates[0] || this.create(o, { name: 'Public House', isPublic: true, maxPlayers: 8 });
    return this.join(o, room.code);
  }

  leave(o, reason = 'left') {
    const room = this.roomOf(o);
    if (room) room.removePlayer(o.id, reason);
    o.roomCode = null;
  }

  onDisconnect(o) {
    const room = this.roomOf(o);
    if (room) room.setAway(o.id);
  }

  resume(o) {
    const room = this.roomOf(o);
    if (room && room.players.has(o.id)) {
      room.resume(o);
      return room.state(o.id);
    }
    o.roomCode = null;
    return null;
  }

  dropAwayPlayer(room, id) {
    room.removePlayer(id, 'timeout');
    const o = hub.online.get(id);
    if (o && o.roomCode === room.code && (!o.socket || !o.socket.connected)) {
      o.roomCode = null;
      hub.online.delete(id);
    }
  }

  kickFromRoom(targetId, byId, reason) {
    const o = hub.online.get(targetId);
    const room = this.roomOf(o);
    if (!room) return false;
    room.kicked.set(targetId, Date.now() + 5 * 60 * 1000);
    const by = hub.online.get(byId)?.displayName || 'Staff';
    this.leave(o, 'kicked');
    hub.toPlayer(targetId, 'kicked', { reason, by, room: room.code });
    store.logActivity('kick', targetId, room.code, { by: byId, reason });
    return true;
  }

  restart(code) {
    const room = this.rooms.get(code);
    if (!room) throw new UserError('Room not found.');
    room.resetWorld();
    for (const p of room.activePlayers()) room.respawn(p);
    for (const p of room.activePlayers()) hub.toPlayer(p.id, 'room:state', room.state(p.id));
    room.emit('notify', { text: 'This room was restarted by staff.', kind: 'info' });
    return true;
  }

  async equip(o, itemId) {
    const item = ITEM_MAP[itemId];
    if (!item) throw new UserError('Unknown item.');
    if (item.minRole && rank(o.role) < rank(item.minRole)) throw new UserError('That item is staff-only.');
    if (!(await store.hasItem(o.id, itemId))) throw new UserError('You do not own that item.');
    const eq = { ...(o.equipped || {}), [item.slot]: itemId };
    await q('UPDATE players SET equipped = $2 WHERE id = $1', [o.id, eq]);
    o.equipped = eq;
    this.playerChanged(o.id);
    await store.pushProfile(o.id);
    return eq;
  }

  async unequip(o, slot) {
    const eq = { ...(o.equipped || {}) };
    delete eq[slot];
    await q('UPDATE players SET equipped = $2 WHERE id = $1', [o.id, eq]);
    o.equipped = eq;
    this.playerChanged(o.id);
    await store.pushProfile(o.id);
    return eq;
  }

  playerChanged(id) {
    const o = hub.online.get(id);
    const room = this.roomOf(o);
    if (!room) return;
    const p = room.players.get(id);
    if (p) room.emit('player:update', room.publicPlayer(p));
  }

  cleanup() {
    const t = Date.now();
    for (const [code, r] of this.rooms) {
      if (r.players.size === 0 && t - r.emptySince > 60000) {
        r.events.stopAll();
        this.rooms.delete(code);
      }
    }
  }

  totals() {
    let players = 0;
    for (const r of this.rooms.values()) players += r.activePlayers().length;
    return { rooms: this.rooms.size, players };
  }

  serverOverview() {
    return [...this.rooms.values()].map((r) => ({
      code: r.code, name: r.name, isPublic: r.isPublic, max: r.maxPlayers,
      players: [...r.players.values()].map((p) => ({ id: p.id, name: p.name, role: p.role, away: p.away, zone: p.zone, muted: isMuted(p.o) })),
      events: r.events.list(), fredrick: r.fredrick.state, gary: r.gary.mode, createdAt: r.createdAt,
    }));
  }
}
