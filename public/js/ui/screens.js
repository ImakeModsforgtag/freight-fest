// Every menu in the game. All actions go to the server through game.net.rpc(); nothing here
// changes coins, roles, items or rooms locally.
import { C, UI_W, UI_H } from './canvasui.js';
import { ITEMS, ITEM_MAP, RARITY_COLORS, SLOT_NAMES } from '/shared/catalog.js';
import { ACHIEVEMENTS } from '/shared/achievements.js';
import { NOTES, DRAWINGS } from '/shared/lore.js';
import { ROLE_COLORS, can, rank, ASSIGNABLE_ROLES } from '/shared/roles.js';
import { ZONES, FREDRICK_SPOTS, GARY_REVENGE_SPOTS } from '/shared/world.js';
import { settings, saveSettings } from '../settings.js';
import { crayonDrawing } from '../textures.js';
import { VOICE_FX } from '../voicefx.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const ago = (t) => {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000);
  if (s < 60) return `${s | 0}s ago`;
  if (s < 3600) return `${(s / 60) | 0}m ago`;
  if (s < 86400) return `${(s / 3600) | 0}h ago`;
  return `${(s / 86400) | 0}d ago`;
};
const REPORT_CATS = [['glitches', 'Abusing Glitches'], ['mean', 'Being Mean'], ['harassment', 'Harassment'], ['inappropriate', 'Inappropriate Behavior'], ['esp', 'ESP / Seeing Through Walls'], ['invisibility', 'Invisibility Hacks']];

function header(ui, title, sub) {
  ui.text(title, 40, 58, { size: 38, bold: true, color: '#f0d9b0' });
  if (sub) ui.text(sub, 42, 90, { size: 18, color: C.dim });
}

function tabs(ui, list, active, onPick, y = 108) {
  let x = 40;
  for (const [id, label] of list) {
    const w = Math.max(84, label.length * 10.5 + 26);
    ui.button('tab:' + id, label, x, y, w, 40, () => onPick(id), { active: id === active, size: 16 });
    x += w + 8;
  }
}

function message(ui, scr) {
  if (!scr.msg) return;
  const good = scr.msgKind !== 'bad';
  ui.rect(40, UI_H - 56, UI_W - 80, 40, good ? '#16301e' : '#3a1410');
  ui.text(scr.msg, 56, UI_H - 29, { size: 18, color: good ? C.good : C.bad, maxW: UI_W - 120 });
}

async function act(scr, promise, okMsg) {
  scr.busy = true;
  scr.ui?.refresh();
  const r = await promise;
  scr.busy = false;
  if (r.ok) { scr.msg = r.message || okMsg || 'Done.'; scr.msgKind = 'good'; }
  else { scr.msg = r.error || 'Something went wrong.'; scr.msgKind = 'bad'; }
  scr.ui?.refresh();
  return r;
}

function slider(ui, id, label, x, y, value, min, max, step, onChange, fmtV = (v) => Math.round(v * 100) + '%') {
  ui.text(label, x, y + 26, { size: 20 });
  ui.button(id + ':-', '−', x + 250, y, 44, 38, () => onChange(Math.max(min, +(value - step).toFixed(2))), { size: 22 });
  ui.rect(x + 302, y + 13, 200, 12, '#0e0b08', 6);
  ui.rect(x + 302, y + 13, 200 * ((value - min) / (max - min)), 12, C.accent2, 6);
  ui.button(id + ':+', '+', x + 510, y, 44, 38, () => onChange(Math.min(max, +(value + step).toFixed(2))), { size: 22 });
  ui.text(fmtV(value), x + 570, y + 26, { size: 18, color: C.dim });
}

function choice(ui, id, label, x, y, options, value, onPick) {
  ui.text(label, x, y + 26, { size: 20 });
  let bx = x + 250;
  for (const [v, l] of options) {
    const w = Math.max(80, l.length * 11 + 24);
    ui.button(id + ':' + v, l, bx, y, w, 38, () => onPick(v), { active: v === value, size: 16 });
    bx += w + 6;
  }
}

// =====================================================================
export class MenuScreen {
  constructor(game, tab = 'play', title = 'MENU') {
    this.game = game;
    this.tab = tab;
    this.title = title;
    this.data = {};
    this.shopCat = 'body';
    this.invCat = 'all';
    this.selected = null;
  }

  onOpen() {
    this.load(this.tab);
    // the Voice tab has a live microphone meter
    clearInterval(this.timer);
    this.timer = setInterval(() => { if (this.tab === 'voice') this.ui?.refresh(); }, 100);
  }

  onClose() {
    clearInterval(this.timer);
    this.game.voice?.setMonitor(false);
  }

  async load(tab) {
    const net = this.game.net;
    if (tab === 'play') this.data.rooms = (await net.rpc('room:list')).rooms || [];
    if (tab === 'friends') this.data.friends = await net.rpc('friends:list');
    if (tab === 'leaderboard') this.data.lb = (await net.rpc('leaderboard:get')).rows || [];
    if (tab === 'profile') { const r = await net.rpc('profile:get'); this.data.stats = r.stats || {}; }
    this.ui?.refresh();
  }

  setTab(t) {
    if (t !== 'voice') this.game.voice?.setMonitor(false);
    this.tab = t;
    this.msg = '';
    this.load(t);
    this.ui.refresh();
  }

  draw(ui) {
    const p = this.game.profile;
    header(ui, this.title, p ? `${p.displayName}  ·  ID ${p.id}  ·  Level ${p.level}  ·  ${fmt(p.coins)} gold` : '');
    tabs(ui, [['play', 'Rooms'], ['friends', 'Friends'], ['profile', 'Profile'], ['inventory', 'Inventory'], ['shop', 'Shop'],
      ['achievements', 'Achievements'], ['leaderboard', 'Leaderboard'], ['players', 'Report'], ['voice', 'Voice'], ['settings', 'Settings']], this.tab, (t) => this.setTab(t));
    const fn = this['draw_' + this.tab];
    if (fn) fn.call(this, ui, p);
    message(ui, this);
  }

  // ---------- ROOMS ----------
  draw_play(ui) {
    const g = this.game, room = g.room;
    ui.rect(40, 165, 560, 200, C.panel);
    ui.text('CURRENT ROOM', 60, 198, { size: 16, color: C.dim, bold: true });
    if (room) {
      ui.text(room.name, 60, 236, { size: 28, bold: true, maxW: 520 });
      ui.text('ROOM CODE', 60, 274, { size: 16, color: C.dim });
      ui.text(room.code, 60, 318, { size: 44, bold: true, color: C.accent2, font: 'monospace' });
      ui.text(`${room.isPublic ? 'Public' : 'Private'}  ·  ${g.players.size + 1}/${room.maxPlayers} players`, 300, 312, { size: 20, color: C.dim });
      ui.button('leave', 'Leave room', 420, 190, 160, 40, () => act(this, g.net.rpc('room:leave').then((r) => { if (r.ok) g.applyRoomState(r.state); return r; }), 'You are now in your own private house.'), { size: 17 });
    } else ui.text('Not in a room', 60, 240, { size: 24 });

    ui.rect(40, 380, 560, 220, C.panel);
    ui.text('CREATE A ROOM', 60, 412, { size: 16, color: C.dim, bold: true });
    ui.input('roomName', 60, 428, 340, 46, { placeholder: 'Room name', max: 24 });
    const pub = this.newPublic ?? true;
    ui.button('pub', 'Public', 412, 428, 80, 46, () => (this.newPublic = true), { active: pub, size: 16 });
    ui.button('priv', 'Private', 498, 428, 84, 46, () => (this.newPublic = false), { active: !pub, size: 16 });
    const max = this.newMax ?? 8;
    ui.text(`Max players: ${max}`, 60, 520, { size: 20 });
    ui.button('max-', '−', 240, 492, 44, 40, () => (this.newMax = Math.max(2, max - 1)), { size: 22 });
    ui.button('max+', '+', 292, 492, 44, 40, () => (this.newMax = Math.min(12, max + 1)), { size: 22 });
    ui.button('create', 'CREATE ROOM', 360, 488, 222, 48, () => act(this, g.net.rpc('room:create', { name: ui.values.roomName || '', isPublic: pub, maxPlayers: max }).then((r) => { if (r.ok) g.applyRoomState(r.state); return r; }), 'Room created! Share the code with your friends.'), { color: C.accent, size: 18 });
    ui.text('Tip: share the room code so friends can join a private room.', 60, 580, { size: 16, color: C.faint });

    ui.rect(40, 615, 560, 110, C.panel);
    ui.text('JOIN WITH A CODE', 60, 646, { size: 16, color: C.dim, bold: true });
    ui.input('joinCode', 60, 660, 250, 48, { placeholder: 'ABC123', max: 6 });
    ui.button('join', 'JOIN', 322, 660, 120, 48, () => act(this, g.net.rpc('room:join', { code: (ui.values.joinCode || '').toUpperCase() }).then((r) => { if (r.ok) g.applyRoomState(r.state); return r; }), 'Joined!'), { color: C.accent, size: 18 });
    ui.button('quick', 'QUICK PLAY', 452, 660, 130, 48, () => act(this, g.net.rpc('room:quick').then((r) => { if (r.ok) g.applyRoomState(r.state); return r; }), 'Joined a public room.'), { size: 16 });

    ui.rect(620, 165, 620, 560, C.panel);
    ui.text('PUBLIC ROOMS', 640, 198, { size: 16, color: C.dim, bold: true });
    ui.button('refresh', 'Refresh', 1100, 176, 120, 34, () => this.load('play'), { size: 15 });
    const rooms = this.data.rooms || [];
    if (!rooms.length) ui.text('No public rooms yet. Create one!', 640, 250, { size: 20, color: C.faint });
    ui.list('rooms', rooms, 640, 260, 590, 450, 64, (r, x, y, w) => {
      ui.rect(x, y + 4, w, 56, C.panel2);
      ui.text(r.name, x + 16, y + 30, { size: 20, bold: true, maxW: 280 });
      ui.text(`${r.code}  ·  ${r.players}/${r.max} players`, x + 16, y + 52, { size: 15, color: C.dim });
      const here = this.game.room?.code === r.code;
      ui.button('jr:' + r.code, here ? 'HERE' : 'JOIN', x + w - 120, y + 12, 104, 40, here ? null : () => act(this, this.game.net.rpc('room:join', { code: r.code }).then((res) => { if (res.ok) this.game.applyRoomState(res.state); return res; }), 'Joined!'), { disabled: here || r.players >= r.max, size: 16 });
    });
  }

  // ---------- FRIENDS ----------
  draw_friends(ui) {
    const g = this.game, f = this.data.friends || { friends: [], incoming: [], outgoing: [] };
    ui.rect(40, 165, 560, 300, C.panel);
    ui.text('FIND PLAYERS BY USERNAME', 60, 198, { size: 16, color: C.dim, bold: true });
    ui.input('friendSearch', 60, 212, 360, 46, { placeholder: 'username', max: 16 });
    ui.button('fsearch', 'SEARCH', 432, 212, 150, 46, async () => { const r = await g.net.rpc('friends:search', { query: ui.values.friendSearch || '' }); this.data.search = r.results || []; ui.refresh(); }, { size: 17 });
    ui.list('fres', this.data.search || [], 60, 272, 530, 180, 50, (p, x, y, w) => {
      ui.text(`${p.name}  (@${p.username})  ·  Lv ${p.level}  ·  ID ${p.id}`, x + 6, y + 30, { size: 18, maxW: w - 140 });
      ui.button('fadd:' + p.id, 'Add', x + w - 110, y + 6, 100, 38, () => act(this, g.net.rpc('friends:request', { id: p.id }).then((r) => { this.load('friends'); return r; }), 'Friend request sent.'), { size: 16 });
    });
    ui.rect(40, 480, 560, 245, C.panel);
    ui.text('REQUESTS', 60, 512, { size: 16, color: C.dim, bold: true });
    const reqs = [...f.incoming.map((x) => ({ ...x, dir: 'in' })), ...f.outgoing.map((x) => ({ ...x, dir: 'out' }))];
    if (!reqs.length) ui.text('No pending requests.', 60, 552, { size: 18, color: C.faint });
    ui.list('freq', reqs, 60, 524, 530, 190, 50, (p, x, y, w) => {
      ui.text(`${p.dir === 'in' ? 'From' : 'To'} ${p.name}  ·  Lv ${p.level}`, x + 6, y + 30, { size: 18, maxW: 260 });
      if (p.dir === 'in') {
        ui.button('facc:' + p.id, 'Accept', x + w - 220, y + 6, 100, 38, () => act(this, g.net.rpc('friends:accept', { id: p.id }).then((r) => { this.load('friends'); return r; }), 'Friend added.'), { size: 15, color: '#1e3a26' });
        ui.button('fdec:' + p.id, 'Decline', x + w - 110, y + 6, 100, 38, () => act(this, g.net.rpc('friends:decline', { id: p.id }).then((r) => { this.load('friends'); return r; }), 'Declined.'), { size: 15 });
      } else ui.text('pending', x + w - 100, y + 30, { size: 16, color: C.faint });
    });
    ui.rect(620, 165, 620, 560, C.panel);
    ui.text(`FRIENDS (${f.friends.length})`, 640, 198, { size: 16, color: C.dim, bold: true });
    ui.button('frefresh', 'Refresh', 1100, 176, 120, 34, () => this.load('friends'), { size: 15 });
    if (!f.friends.length) ui.text('No friends yet. Search for a username to add one.', 640, 250, { size: 18, color: C.faint });
    ui.list('flist', f.friends, 640, 220, 590, 490, 70, (p, x, y, w) => {
      ui.rect(x, y + 4, w, 62, C.panel2);
      ui.rect(x + 12, y + 24, 14, 14, p.online ? C.good : C.faint, 7);
      ui.text(p.name, x + 36, y + 32, { size: 20, bold: true, maxW: 200 });
      ui.text(p.online ? (p.room ? `In ${p.room.name}` : 'Online') : 'Offline', x + 36, y + 56, { size: 15, color: C.dim, maxW: 200 });
      ui.button('finv:' + p.id, 'Invite', x + w - 330, y + 14, 100, 40, () => act(this, g.net.rpc('friends:invite', { id: p.id }), 'Invite sent!'), { size: 15, disabled: !p.online });
      ui.button('fjoin:' + p.id, 'Join', x + w - 222, y + 14, 100, 40, () => act(this, g.net.rpc('friends:join', { id: p.id }).then((r) => { if (r.ok) g.applyRoomState(r.state); return r; }), 'Joined your friend!'), { size: 15, disabled: !p.room });
      ui.button('frem:' + p.id, 'Remove', x + w - 114, y + 14, 104, 40, () => act(this, g.net.rpc('friends:remove', { id: p.id }).then((r) => { this.load('friends'); return r; }), 'Friend removed.'), { size: 15 });
    });
  }

  // ---------- PROFILE ----------
  draw_profile(ui, p) {
    if (!p) return;
    ui.rect(40, 165, 560, 560, C.panel);
    ui.text('PLAYER ID', 60, 200, { size: 16, color: C.dim, bold: true });
    ui.text(String(p.id), 60, 250, { size: 48, bold: true, color: C.accent2, font: 'monospace' });
    ui.text(`@${p.username}`, 220, 240, { size: 20, color: C.dim });
    ui.text(p.role, 220, 268, { size: 22, bold: true, color: ROLE_COLORS[p.role] });
    ui.text('DISPLAY NAME', 60, 310, { size: 16, color: C.dim, bold: true });
    if (ui.values.displayName == null) ui.values.displayName = p.displayName;
    ui.input('displayName', 60, 324, 360, 46, { max: 20 });
    ui.button('saveName', 'SAVE', 432, 324, 150, 46, () => act(this, this.game.net.rpc('profile:setName', { name: ui.values.displayName }), 'Display name saved.'), { color: C.accent, size: 17 });
    ui.text(`Level ${p.level}  ·  ${p.title}`, 60, 420, { size: 26, bold: true });
    const span = Math.max(1, p.nextLevelXp - p.levelXp), into = p.xp - p.levelXp;
    ui.rect(60, 436, 520, 26, '#0e0b08', 13);
    ui.rect(60, 436, 520 * Math.min(1, into / span), 26, C.accent2, 13);
    ui.text(`${fmt(into)} / ${fmt(span)} XP to level ${p.level + 1}`, 320, 456, { size: 16, align: 'center', color: '#1a120a', bold: true });
    ui.text(`Gold coins: ${fmt(p.coins)}`, 60, 510, { size: 24, color: '#ffd060', bold: true });
    ui.text(`Collectibles: ${p.collectibles.length}/12   ·   Notes read: ${p.notesRead.length}   ·   Items: ${p.inventory.length}`, 60, 550, { size: 18, color: C.dim });
    ui.text('EQUIPPED', 60, 600, { size: 16, color: C.dim, bold: true });
    const eq = Object.entries(p.equipped);
    eq.forEach(([slot, id], i) => ui.text(`${slot}: ${ITEM_MAP[id]?.name || id}`, 60 + (i % 2) * 260, 632 + Math.floor(i / 2) * 28, { size: 17, maxW: 250 }));
    if (!eq.length) ui.text('Nothing equipped', 60, 632, { size: 17, color: C.faint });
    ui.rect(620, 165, 620, 560, C.panel);
    ui.text('STATISTICS', 640, 200, { size: 16, color: C.dim, bold: true });
    const st = this.data.stats || {};
    const rows = [['Caught by Fredrick', st.caught_fredrick || 0], ['Caught by Gary', st.caught_gary || 0], ['Collectibles found', st.collectibles || 0], ['Achievements', p.achievements.length + ' / ' + ACHIEVEMENTS.length]];
    rows.forEach(([k, v], i) => { ui.text(k, 640, 240 + i * 34, { size: 19 }); ui.text(String(v), 1200, 240 + i * 34, { size: 19, align: 'right', color: C.accent2 }); });
    ui.text('DAILY CHALLENGES', 640, 420, { size: 16, color: C.dim, bold: true });
    p.daily.forEach((d, i) => {
      const y = 450 + i * 80;
      ui.rect(640, y, 580, 68, C.panel2);
      ui.text(d.name, 656, y + 28, { size: 19, bold: true, color: d.completed ? C.good : C.text });
      ui.rect(656, y + 40, 420, 14, '#0e0b08', 7);
      ui.rect(656, y + 40, 420 * Math.min(1, d.progress / d.goal), 14, d.completed ? C.good : C.accent2, 7);
      ui.text(d.completed ? 'DONE +150 gold' : `${d.progress}/${d.goal}`, 1206, y + 52, { size: 16, align: 'right', color: C.dim });
    });
  }

  // ---------- INVENTORY ----------
  draw_inventory(ui, p) {
    if (!p) return;
    const cats = [['all', 'All'], ['body', 'Outfits'], ['head', 'Hats'], ['face', 'Masks'], ['back', 'Back'], ['hands', 'Gloves'], ['aura', 'Auras'], ['companion', 'Pets'], ['trail', 'Trails'], ['armor', 'Armor'], ['tool', 'Tools']];
    cats.forEach(([id, l], i) => ui.button('ic:' + id, l, 40 + i * 109, 165, 104, 36, () => (this.invCat = id), { active: this.invCat === id, size: 14 }));
    const owned = p.inventory.map((id) => ITEM_MAP[id]).filter((it) => it && (this.invCat === 'all' || it.slot === this.invCat));
    ui.list('inv', owned, 40, 216, 760, 510, 66, (it, x, y, w) => {
      const eq = p.equipped[it.slot] === it.id;
      ui.rect(x, y + 3, w, 60, eq ? '#26301c' : C.panel2);
      ui.rect(x, y + 3, 6, 60, RARITY_COLORS[it.rarity] || C.dim, 2);
      ui.text(it.name, x + 20, y + 30, { size: 20, bold: true, maxW: 360 });
      ui.text(`${(SLOT_NAMES[it.slot] || it.slot).toUpperCase()}  ·  ${it.rarity}`, x + 20, y + 54, { size: 14, color: RARITY_COLORS[it.rarity] });
      ui.button('ipv:' + it.id, 'Preview', x + w - 330, y + 12, 100, 40, () => { this.selected = it.id; this.game.previewItem(it.id); }, { size: 15 });
      if (eq) ui.button('iun:' + it.id, 'Unequip', x + w - 220, y + 12, 210, 40, () => act(this, this.game.net.rpc('inv:unequip', { slot: it.slot }), 'Unequipped.'), { size: 15 });
      else ui.button('ieq:' + it.id, 'EQUIP', x + w - 220, y + 12, 210, 40, () => act(this, this.game.net.rpc('inv:equip', { itemId: it.id }), `${it.name} equipped.`), { size: 15, color: C.accent });
    });
    if (!owned.length) ui.text('Nothing here yet. Visit the Shop or explore for secrets.', 60, 270, { size: 20, color: C.faint });
    this.itemCard(ui, this.selected || owned[0]?.id, 820, 216);
  }

  itemCard(ui, id, x, y) {
    const it = ITEM_MAP[id];
    ui.rect(x, y, 420, 510, C.panel);
    if (!it) return;
    ui.text(it.name, x + 20, y + 44, { size: 26, bold: true, maxW: 380 });
    ui.text(`${(SLOT_NAMES[it.slot] || it.slot).toUpperCase()}  ·  ${it.rarity.toUpperCase()}${it.minRole ? '  ·  ' + it.minRole + '+' : ''}`, x + 20, y + 74, { size: 15, color: RARITY_COLORS[it.rarity] });
    ui.wrap(it.desc, x + 20, y + 112, 380, { size: 18, lineH: 26 });
    ui.text(it.price > 0 ? `${fmt(it.price)} gold` : it.minRole ? 'Free for staff' : it.shop ? 'Free' : 'Not sold', x + 20, y + 300, { size: 24, bold: true, color: '#ffd060' });
    ui.button('preview:' + it.id, 'PREVIEW IN 3D', x + 20, y + 440, 380, 50, () => this.game.previewItem(it.id), { size: 18 });
  }

  // ---------- SHOP ----------
  draw_shop(ui, p) {
    if (!p) return;
    const cats = [['body', 'Outfits'], ['head', 'Hats'], ['face', 'Masks'], ['back', 'Back'], ['hands', 'Gloves'], ['aura', 'Auras'], ['companion', 'Pets'], ['trail', 'Trails'], ['tool', 'Tools'], ['staff', 'Staff']];
    cats.forEach(([id, l], i) => ui.button('sc:' + id, l, 40 + i * 120, 165, 115, 36, () => { this.shopCat = id; ui.scroll.shop = 0; }, { active: this.shopCat === id, size: 15 }));
    const list = ITEMS.filter((it) => (this.shopCat === 'staff' ? it.minRole && it.source !== 'vault' : it.shop && !it.minRole && it.slot === this.shopCat));
    if (this.focusItem) {
      // opened from a display in the shop: jump to that item
      const i = list.findIndex((it) => it.id === this.focusItem);
      if (i >= 0) ui.scroll.shop = Math.max(0, i * 66 - 132);
      this.focusItem = null;
    }
    ui.list('shop', list, 40, 216, 760, 510, 66, (it, x, y, w) => {
      const owned = p.inventory.includes(it.id);
      const staffOk = !it.minRole || rank(p.role) >= rank(it.minRole);
      const afford = p.coins >= it.price;
      ui.rect(x, y + 3, w, 60, this.selected === it.id ? '#2e2418' : C.panel2);
      ui.rect(x, y + 3, 6, 60, RARITY_COLORS[it.rarity] || C.dim, 2);
      ui.region('ssel:' + it.id, x, y + 3, w - 340, 60, () => (this.selected = it.id));
      ui.text(it.name, x + 20, y + 30, { size: 20, bold: true, maxW: 320 });
      ui.text(it.price > 0 ? `${fmt(it.price)} gold` : 'FREE', x + 20, y + 54, { size: 15, color: '#ffd060' });
      ui.button('spv:' + it.id, 'Preview', x + w - 330, y + 12, 100, 40, () => { this.selected = it.id; this.game.previewItem(it.id); }, { size: 15 });
      if (owned) {
        const eq = p.equipped[it.slot] === it.id;
        ui.button('seq:' + it.id, eq ? 'EQUIPPED' : 'EQUIP', x + w - 220, y + 12, 210, 40, eq ? null : () => act(this, this.game.net.rpc('inv:equip', { itemId: it.id }), `${it.name} equipped.`), { size: 15, disabled: eq });
      } else {
        ui.button('sbuy:' + it.id, !staffOk ? 'STAFF ONLY' : afford ? (it.price ? 'BUY' : 'CLAIM') : 'NEED GOLD', x + w - 220, y + 12, 210, 40,
          () => act(this, this.game.net.rpc('shop:buy', { itemId: it.id }), `Bought ${it.name}! Equip it any time.`), { size: 15, color: C.accent, disabled: !staffOk || !afford || this.busy });
      }
    });
    this.itemCard(ui, this.selected || list[0]?.id, 820, 216);
  }

  // ---------- ACHIEVEMENTS ----------
  draw_achievements(ui, p) {
    if (!p) return;
    const have = new Set(p.achievements);
    ui.text(`${have.size} / ${ACHIEVEMENTS.length} unlocked`, 40, 190, { size: 20, color: C.dim });
    ui.list('ach', ACHIEVEMENTS, 40, 210, 1200, 515, 60, (a, x, y, w) => {
      const got = have.has(a.id);
      const hidden = a.secret && !got;
      ui.rect(x, y + 3, w, 54, got ? '#1e2c1c' : C.panel2);
      ui.text(got ? '★' : '☆', x + 18, y + 38, { size: 26, color: got ? '#ffd060' : C.faint });
      ui.text(hidden ? '??? (secret)' : a.name, x + 56, y + 28, { size: 20, bold: true, color: got ? C.text : C.dim });
      ui.text(hidden ? 'Keep exploring the house...' : a.desc, x + 56, y + 50, { size: 15, color: C.dim, maxW: 700 });
      ui.text(`${a.xp ? '+' + a.xp + ' XP ' : ''}${a.coins ? '+' + a.coins + ' gold' : ''}${a.reward ? '  +' + (ITEM_MAP[a.reward]?.name || '') : ''}`, x + w - 16, y + 36, { size: 16, align: 'right', color: '#ffd060' });
    });
  }

  // ---------- LEADERBOARD ----------
  draw_leaderboard(ui, p) {
    const rows = this.data.lb || [];
    ui.button('lbref', 'Refresh', 1100, 165, 120, 34, () => this.load('leaderboard'), { size: 15 });
    ui.text('RANK     PLAYER', 60, 230, { size: 16, color: C.dim, bold: true });
    ui.text('LEVEL', 640, 230, { size: 16, color: C.dim, bold: true });
    ui.text('PLAYER ID', 760, 230, { size: 16, color: C.dim, bold: true });
    ui.text('ROLE', 900, 230, { size: 16, color: C.dim, bold: true });
    ui.list('lb', rows, 40, 244, 1200, 480, 52, (r, x, y, w) => {
      ui.rect(x, y + 3, w, 46, r.id === p?.id ? '#2e2418' : C.panel2);
      ui.text('#' + r.rank, x + 20, y + 34, { size: 20, bold: true, color: r.rank <= 3 ? '#ffd060' : C.dim });
      ui.text(r.name, x + 110, y + 34, { size: 20, bold: true, color: r.role !== 'PLAYER' ? ROLE_COLORS[r.role] : C.text, maxW: 460 });
      ui.text(String(r.level), x + 600, y + 34, { size: 20 });
      ui.text(String(r.id), x + 720, y + 34, { size: 20, font: 'monospace' });
      ui.text(r.role, x + 860, y + 34, { size: 18, bold: true, color: ROLE_COLORS[r.role] });
      if (r.id !== p?.id) ui.button('rep:' + r.id, 'REPORT', x + w - 130, y + 7, 116, 38, () => this.ui.open(new ReportScreen(this.game, r), { replace: false }), { size: 15, color: '#3a1410' });
    });
  }

  // ---------- PLAYERS IN ROOM ----------
  draw_players(ui, p) {
    const list = [...this.game.players.values()].map((a) => a.info);
    ui.text('Players in this room. Reports are private: players never see who reported them.', 40, 190, { size: 18, color: C.dim });
    if (!list.length) ui.text('Nobody else is here... or so it seems.', 60, 260, { size: 20, color: C.faint });
    const staff = can(p?.role, 'kick');
    ui.list('rplayers', list, 40, 210, 1200, 515, 64, (o, x, y, w) => {
      ui.rect(x, y + 3, w, 58, C.panel2);
      ui.text(o.name, x + 20, y + 32, { size: 21, bold: true, color: o.role !== 'PLAYER' ? ROLE_COLORS[o.role] : C.text, maxW: 360 });
      ui.text(`ID ${o.id}  ·  Lv ${o.level}  ·  ${o.role}${o.muted ? '  ·  MUTED' : ''}`, x + 20, y + 54, { size: 15, color: C.dim });
      let bx = x + w - 130;
      ui.button('prep:' + o.id, 'REPORT', bx, y + 11, 116, 40, () => this.ui.open(new ReportScreen(this.game, o), { replace: false }), { size: 15, color: '#3a1410' });
      bx -= 126;
      ui.button('pfr:' + o.id, 'Add friend', bx, y + 11, 116, 40, () => act(this, this.game.net.rpc('friends:request', { id: o.id }), 'Friend request sent.'), { size: 15 });
      bx -= 126;
      ui.button('pmute:' + o.id, this.game.voice?.isLocallyMuted(o.id) ? 'Unblock voice' : 'Block voice', bx, y + 11, 116, 40, () => this.game.voice?.toggleLocalMute(o.id), { size: 14 });
      if (staff) {
        bx -= 126;
        ui.button('pkick:' + o.id, 'Kick', bx, y + 11, 116, 40, () => act(this, this.game.net.rpc('staff:kick', { id: o.id, reason: 'Kicked by staff' }), 'Player kicked.'), { size: 15, color: '#3a2a10' });
        bx -= 126;
        ui.button('pmute2:' + o.id, 'Mute 10m', bx, y + 11, 116, 40, () => act(this, this.game.net.rpc('staff:mute', { id: o.id, minutes: 10 }), 'Player muted.'), { size: 15, color: '#3a2a10' });
      }
    });
  }

  // ---------- VOICE CHAT + VOICE CHANGER ----------
  draw_voice(ui) {
    const g = this.game, v = g.voice, s = settings;
    const on = !!v?.enabled;
    // left: voice chat
    ui.rect(40, 165, 620, 560, C.panel);
    ui.text('VOICE CHAT', 60, 198, { size: 16, color: C.dim, bold: true });
    ui.text(on ? (v.serverMuted ? 'ON  ·  muted by staff' : v.muted ? 'ON  ·  your mic is muted' : 'ON  ·  others can hear you') : 'OFF', 60, 238, { size: 26, bold: true, color: on && !v.muted && !v.serverMuted ? C.good : on ? C.accent2 : C.dim });
    ui.button('vc:toggle', on ? 'TURN OFF' : 'TURN ON VOICE CHAT', 60, 256, on ? 170 : 300, 50, async () => {
      s.voiceChat = !on;
      saveSettings();
      await v.setEnabled(!on);
      ui.refresh();
    }, { color: on ? '#3a1410' : C.accent, size: 18 });
    if (on) ui.button('vc:mute', v.muted ? 'UNMUTE MIC' : 'MUTE MIC', 240, 256, 170, 50, () => { g.toggleMic(); ui.refresh(); }, { active: v.muted, size: 18 });
    // live level meter (what everyone else hears)
    ui.text('Your microphone', 60, 346, { size: 18, color: C.dim });
    ui.rect(60, 358, 540, 22, '#0e0b08', 8);
    const lv = on ? v.myLevel : 0;
    if (lv > 0.01) ui.rect(60, 358, 540 * lv, 22, lv > 0.85 ? '#ff6040' : lv > 0.6 ? '#ffc040' : '#60d080', 8);
    if (!on) ui.text('Turn voice chat on to test your mic.', 70, 375, { size: 15, color: C.faint });
    // hear myself
    const mon = !!v?.monitoring;
    ui.text('Hear myself', 60, 428, { size: 20 });
    ui.button('vc:mon', mon ? 'ON' : 'OFF', 310, 402, 90, 38, () => { v.setMonitor(!mon); ui.refresh(); }, { active: mon, size: 16, disabled: !on });
    ui.text('Wear headphones to avoid echo.', 410, 428, { size: 14, color: C.faint, maxW: 200 });
    // fine tuning
    slider(ui, 'vpitch', 'Pitch', 50, 456, s.voicePitch, -8, 8, 1, (val) => { v.setVoiceFx(v.fx, val, s.voiceMix); ui.refresh(); }, (val) => (val > 0 ? '+' : '') + val);
    slider(ui, 'vmix', 'Effect strength', 50, 504, s.voiceMix, 0, 1, 0.1, (val) => { v.setVoiceFx(v.fx, s.voicePitch, val); ui.refresh(); });
    ui.wrap('Everyone in your room hears your changed voice. Voices are positional, so players sound louder when they are close. A speaker icon shows over whoever is talking.', 60, 578, 540, { size: 16, color: C.dim, lineH: 22 });
    ui.text(g.controls?.vr ? 'Click the left stick to mute.' : 'Press M to mute, V to open this page.', 60, 700, { size: 16, color: C.faint });
    // right: voice changer
    ui.rect(676, 165, 564, 560, C.panel);
    ui.text('VOICE CHANGER', 696, 198, { size: 16, color: C.dim, bold: true });
    const cur = v?.fx || 'normal';
    VOICE_FX.forEach((fx, i) => {
      const x = 690 + (i % 3) * 180, y = 214 + Math.floor(i / 3) * 124;
      const act = cur === fx.id;
      ui.button('fx:' + fx.id, '', x, y, 172, 112, () => {
        v.setVoiceFx(fx.id);
        this.msg = on ? `Voice: ${fx.name}` : `${fx.name} is ready. Turn on voice chat to use it.`;
        this.msgKind = 'good';
        ui.refresh();
      }, { active: act });
      ui.text(fx.name, x + 86, y + 46, { size: 21, bold: true, align: 'center', maxW: 160, color: act ? '#1a120a' : C.text });
      ui.text(fx.desc, x + 86, y + 76, { size: 14, align: 'center', maxW: 160, color: act ? '#2a1e12' : C.dim });
    });
  }

  // ---------- SETTINGS ----------
  draw_settings(ui) {
    const s = settings;
    const set = (k, v) => { s[k] = v; saveSettings(); this.game.onSettingsChanged(k); ui.refresh(); };
    let y = 160;
    slider(ui, 'master', 'Master volume', 40, y, s.master, 0, 1, 0.1, (v) => set('master', v)); y += 48;
    slider(ui, 'music', 'Music volume', 40, y, s.music, 0, 1, 0.1, (v) => set('music', v)); y += 48;
    slider(ui, 'sfx', 'Sound effects', 40, y, s.sfx, 0, 1, 0.1, (v) => set('sfx', v)); y += 48;
    slider(ui, 'voice', 'Voice chat volume', 40, y, s.voice, 0, 1.5, 0.1, (v) => set('voice', v)); y += 48;
    slider(ui, 'bright', 'Brightness', 40, y, s.brightness, 0.6, 1.8, 0.1, (v) => set('brightness', v)); y += 48;
    choice(ui, 'quality', 'Graphics quality', 40, y, [['low', 'Low (Quest)'], ['medium', 'Medium'], ['high', 'High (PC)']], s.quality, (v) => { set('quality', v); this.msg = 'Graphics quality changes apply after reloading the page.'; this.msgKind = 'good'; }); y += 48;
    choice(ui, 'loco', 'Locomotion (VR)', 40, y, [['smooth', 'Smooth'], ['teleport', 'Teleport']], s.locomotion, (v) => set('locomotion', v)); y += 48;
    choice(ui, 'turn', 'Turning (VR)', 40, y, [['snap', 'Snap'], ['smooth', 'Smooth']], s.turning, (v) => set('turning', v)); y += 48;
    choice(ui, 'snap', 'Snap angle', 40, y, [[15, '15°'], [30, '30°'], [45, '45°']], s.snapAngle, (v) => set('snapAngle', v)); y += 48;
    slider(ui, 'tspeed', 'Smooth turn speed', 40, y, s.turnSpeed, 45, 240, 15, (v) => set('turnSpeed', v), (v) => `${v}°/s`); y += 48;
    slider(ui, 'mspeed', 'Movement speed', 40, y, s.moveSpeed, 1.5, 4.5, 0.25, (v) => set('moveSpeed', v), (v) => `${v.toFixed(2)} m/s`); y += 48;
    slider(ui, 'mouse', 'Mouse sensitivity', 40, y, s.mouseSens, 0.3, 2.5, 0.1, (v) => set('mouseSens', v), (v) => v.toFixed(1)); y += 48;
    choice(ui, 'subs', 'Subtitles', 700, 160, [[true, 'On'], [false, 'Off']], s.subtitles, (v) => set('subtitles', v));
    choice(ui, 'vig', 'Comfort vignette', 700, 208, [[true, 'On'], [false, 'Off']], s.vignette, (v) => set('vignette', v));
    choice(ui, 'vc', 'Voice chat (mic)', 700, 256, [[true, 'On'], [false, 'Off']], !!this.game.voice?.enabled, (v) => { set('voiceChat', v); this.game.voice?.setEnabled(v).then(() => ui.refresh()); });
    ui.button('vcfx', 'VOICE CHANGER', 950, 300, 200, 40, () => this.setTab('voice'), { size: 16 });
    ui.text('Voice chat is positional: players sound louder when close.', 700, 362, { size: 16, color: C.faint });
    ui.text('VR: left stick move, right stick turn, grip grab, trigger interact/use,', 700, 380, { size: 16, color: C.dim });
    ui.text('A = switch tool, B = armor ability, X or Y = menu.', 700, 404, { size: 16, color: C.dim });
    ui.text('Desktop: WASD, mouse, E interact, click use, Q/1-9 tools, F ability, M mute.', 700, 436, { size: 16, color: C.dim });
    ui.button('logout', 'LOG OUT', 1040, 640, 200, 50, () => this.game.logout(), { color: '#3a1410', size: 18 });
  }
}

// =====================================================================
export class ReportScreen {
  constructor(game, target) {
    this.game = game;
    this.target = target;
    this.cat = null;
  }

  draw(ui) {
    header(ui, 'REPORT PLAYER', `${this.target.name}  ·  ID ${this.target.id}`);
    ui.text('What happened?', 60, 160, { size: 22, bold: true });
    REPORT_CATS.forEach(([id, label], i) => ui.button('cat:' + id, label, 60 + (i % 2) * 400, 176 + Math.floor(i / 2) * 58, 380, 50, () => (this.cat = id), { active: this.cat === id, size: 19 }));
    ui.text('Optional explanation (300 characters max)', 60, 372, { size: 18, color: C.dim });
    ui.input('reportText', 60, 386, 1000, 52, { placeholder: 'Describe what happened...', max: 300 });
    ui.text('Your report is private. The player will never see who reported them.', 60, 470, { size: 17, color: C.faint });
    ui.button('submit', this.busy ? 'SENDING...' : 'SUBMIT REPORT', 60, 500, 300, 56, () => act(this, this.game.net.rpc('report:submit', { targetId: this.target.id, category: this.cat, explanation: ui.values.reportText || '' }).then((r) => { if (r.ok) { ui.values.reportText = ''; this.cat = null; } return r; })),
      { color: C.accent, size: 20, disabled: !this.cat || this.busy });
    ui.button('back', 'Back', 380, 500, 160, 56, () => ui.back(), { size: 20 });
    message(ui, this);
  }
}

// =====================================================================
export class KeypadScreen {
  constructor(game, id, digits, title) {
    this.game = game;
    this.id = id;
    this.digits = digits;
    this.title = title;
    this.code = '';
  }

  draw(ui) {
    header(ui, this.title || 'KEYPAD', `Enter the ${this.digits}-digit code`);
    ui.rect(440, 140, 400, 90, '#050403');
    ui.text(this.code.padEnd(this.digits, '_').split('').join(' '), 640, 205, { size: 54, align: 'center', font: 'monospace', color: this.state === 'bad' ? C.bad : this.state === 'ok' ? C.good : '#ff9a40' });
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'];
    keys.forEach((k, i) => {
      const x = 470 + (i % 3) * 120, y = 250 + Math.floor(i / 3) * 105;
      ui.button('k' + k, k, x, y, 108, 92, () => this.press(k), { size: 36, color: k === 'OK' ? '#1e3a26' : k === 'C' ? '#3a1410' : C.panel2 });
    });
    message(ui, this);
  }

  async press(k) {
    this.game.audio?.play('beep', { volume: 0.4, subtitle: false });
    if (k === 'C') { this.code = ''; this.state = null; return; }
    if (k === 'OK') {
      const r = await act(this, this.game.net.rpc('keypad', { id: this.id, code: this.code }));
      this.state = r.ok ? 'ok' : 'bad';
      this.code = '';
      if (r.ok) setTimeout(() => this.ui?.close(), 1200);
      this.ui?.refresh();
      return;
    }
    if (this.code.length < this.digits) this.code += k;
    this.state = null;
  }
}

// =====================================================================
export class TextScreen {
  constructor(title, body, { drawing = null } = {}) {
    this.title = title;
    this.body = body;
    this.drawing = drawing;
  }

  draw(ui) {
    ui.rect(60, 110, UI_W - 120, UI_H - 170, '#d8cfb0', 4);
    ui.text(this.title, 100, 170, { size: 34, bold: true, color: '#3a2010' });
    if (this.drawing) {
      if (!this.img) this.img = crayonDrawing(this.drawing.seed, this.drawing.kind).image;
      ui.ctx.drawImage(this.img, 100, 200, 480, 375);
      ui.wrap(this.body, 620, 230, 540, { size: 22, color: '#2a1a10', lineH: 32 });
    } else ui.wrap(this.body, 100, 220, UI_W - 200, { size: 23, color: '#2a1a10', lineH: 34 });
  }
}

export function noteScreen(id) {
  const n = NOTES[id];
  return new TextScreen(n?.title || 'Note', n?.body || '...');
}

export function drawingScreen(id) {
  const d = DRAWINGS.find((x) => x.id === id) || DRAWINGS[0];
  const idx = DRAWINGS.indexOf(d);
  return new TextScreen(d.title, d.desc + (d.secret ? '\n\n(This one feels important.)' : ''), { drawing: { seed: 300 + idx, kind: [0, 1, 2, 3, 3, 0, 1, 1][idx] } });
}

// =====================================================================
export class ClockScreen {
  constructor(game) { this.game = game; }
  onOpen() { this.timer = setInterval(() => this.ui?.refresh(), 1000); }
  onClose() { clearInterval(this.timer); }
  draw(ui) {
    const g = this.game;
    const now = new Date(g.serverNow());
    const time = new Intl.DateTimeFormat('en-US', { timeZone: g.timezone, hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(now);
    header(ui, 'GRANDFATHER CLOCK', `House time (${g.timezone})`);
    ui.text(time, 640, 330, { size: 110, align: 'center', bold: true, color: '#f0d9b0' });
    const f = g.snapshot?.f;
    const awake = f && !['sleeping', 'hiding'].includes(f.st);
    ui.text(awake ? 'Fredrick is AWAKE in the backyard.' : 'Fredrick is asleep under the trampoline.', 640, 430, { size: 30, align: 'center', color: awake ? C.bad : C.good });
    ui.text('He crawls out at 7:30 PM and goes back under at 8:00 AM.', 640, 480, { size: 22, align: 'center', color: C.dim });
  }
}

// =====================================================================
export class MonitorScreen {
  constructor(game, title = 'SECURITY MONITORS') { this.game = game; this.title = title; }
  onOpen() { this.timer = setInterval(() => this.ui?.refresh(), 250); }
  onClose() { clearInterval(this.timer); }
  draw(ui) {
    header(ui, this.title, 'Live feed. Some things do not show up on camera.');
    const s = this.game.snapshot;
    const panels = [['surface', 'HOUSE + BACKYARD', -42, 42, -14, 82], ['basement', 'BASEMENT', -17, 17, -11, 13], ['bunker', 'BUNKER', -17, 17, -23, 23]];
    panels.forEach(([lv, label, x0, x1, z0, z1], i) => {
      const px = 40 + i * 410, py = 140, pw = 395, ph = 580;
      ui.rect(px, py, pw, ph, '#061008');
      const sx = (x) => px + 10 + ((x - x0) / (x1 - x0)) * (pw - 20);
      const sz = (z) => py + 40 + ((z - z0) / (z1 - z0)) * (ph - 60);
      ui.text(`CAM ${i + 1}  ${label}`, px + 12, py + 26, { size: 16, color: '#40ff80', font: 'monospace' });
      const c = ui.ctx;
      c.strokeStyle = '#1f6a34';
      c.lineWidth = 1.5;
      for (const z of ZONES) if (z.lv === lv) c.strokeRect(sx(z.x0), sz(z.z0), sx(z.x1) - sx(z.x0), sz(z.z1) - sz(z.z0));
      const lvIdx = { surface: 0, basement: 1, bunker: 2 }[lv];
      for (const p of s?.p || []) if (p[1] === lvIdx) { c.fillStyle = '#8affb0'; c.beginPath(); c.arc(sx(p[2]), sz(p[4]), 5, 0, 7); c.fill(); }
      if (s?.g?.s && s.g.lv === lv) { c.fillStyle = '#ffb040'; c.fillRect(sx(s.g.x) - 4, sz(s.g.z) - 4, 8, 8); ui.text('G-21', sx(s.g.x) + 8, sz(s.g.z) + 4, { size: 13, color: '#ffb040', font: 'monospace' }); }
      if (lv === 'surface' && s?.f && s.f.st !== 'sleeping') { c.fillStyle = '#ff4030'; c.fillRect(sx(s.f.x) - 5, sz(s.f.z) - 5, 10, 10); ui.text('F-87', sx(s.f.x) + 8, sz(s.f.z) + 4, { size: 13, color: '#ff4030', font: 'monospace' }); }
      for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(120,255,160,${Math.random() * 0.12})`; c.fillRect(px + Math.random() * pw, py + Math.random() * ph, 3, 1); }
    });
    ui.dirty = true;
  }
}

// =====================================================================
export class StaffScreen {
  constructor(game) {
    this.game = game;
    this.tab = 'players';
    this.data = {};
    this.target = null;
  }

  onOpen() {
    this.game.net.rpc('staff:me').then((r) => { this.perms = r.perms || {}; this.load(this.tab); });
  }

  async load(t) {
    const net = this.game.net;
    if (t === 'server' && this.perms?.server) Object.assign(this.data, await net.rpc('staff:server'));
    if (t === 'reports' && this.perms?.reports) this.data.reports = (await net.rpc('staff:reports', { status: this.reportStatus || 'open' })).reports || [];
    if (t === 'logs' && this.perms?.logs) { this.data.logs = (await net.rpc('staff:logs')).logs || []; this.data.activity = (await net.rpc('staff:activity')).activity || []; }
    if (t === 'monsters' && this.perms?.monsters) this.data.monsters = await net.rpc('staff:monster', { monster: 'gary', action: 'status' });
    if (t === 'settings' && this.perms?.settings) this.data.settings = (await net.rpc('staff:settings', {})).settings;
    if (t === 'currency' && this.target && this.perms?.currency) this.data.tx = await net.rpc('staff:transactions', { id: this.target.id });
    this.ui?.refresh();
  }

  setTab(t) { this.tab = t; this.msg = ''; this.load(t); }

  draw(ui) {
    const p = this.game.profile;
    header(ui, 'STAFF PANEL', `${p?.displayName}  ·  ${p?.role}  ·  every action here is logged`);
    if (!this.perms) { ui.text('Checking permissions with the server...', 60, 200, { size: 22 }); return; }
    const all = [['players', 'Players', 'investigate'], ['currency', 'Currency', 'currency'], ['monsters', 'Monsters & Events', 'monsters'], ['server', 'Server', 'server'], ['reports', 'Reports', 'reports'], ['logs', 'Logs', 'logs'], ['settings', 'Game Settings', 'settings']];
    const visible = all.filter(([, , perm]) => this.perms[perm]);
    if (!visible.length) {
      ui.text('STAFF rank: you have the Staff Kick Hammer, staff cosmetics and staff room access.', 60, 200, { size: 22 });
      ui.text('Moderator and higher ranks unlock more panel tools.', 60, 240, { size: 20, color: C.dim });
      return;
    }
    if (!visible.some(([id]) => id === this.tab)) this.tab = visible[0][0];
    tabs(ui, visible.map(([id, l]) => [id, l]), this.tab, (t) => this.setTab(t));
    this['draw_' + this.tab]?.(ui);
    message(ui, this);
  }

  targetPicker(ui, y = 165) {
    ui.input('sq', 40, y, 300, 44, { placeholder: 'name or player ID', max: 20 });
    ui.button('ssearch', 'SEARCH', 350, y, 130, 44, async () => { this.data.found = (await this.game.net.rpc('staff:searchPlayers', { query: ui.values.sq || '' })).players || []; ui.refresh(); }, { size: 16 });
    ui.list('sfound', this.data.found || [], 40, y + 56, 440, 470, 58, (o, x, y2, w) => {
      ui.rect(x, y2 + 3, w, 52, this.target?.id === o.id ? '#2e2418' : C.panel2);
      ui.region('spick:' + o.id, x, y2 + 3, w, 52, () => { this.target = o; this.load(this.tab); });
      ui.text(`${o.name}`, x + 12, y2 + 26, { size: 18, bold: true, color: o.role !== 'PLAYER' ? ROLE_COLORS[o.role] : C.text, maxW: 230 });
      ui.text(`ID ${o.id} · Lv ${o.level} · ${o.online ? 'online' + (o.room ? ' ' + o.room : '') : 'offline'}${o.banned ? ' · BANNED' : ''}${o.muted ? ' · MUTED' : ''}`, x + 12, y2 + 47, { size: 13, color: C.dim, maxW: w - 20 });
    });
  }

  draw_players(ui) {
    this.targetPicker(ui);
    const t = this.target;
    ui.rect(500, 165, 740, 560, C.panel);
    if (!t) { ui.text('Search for a player and select them.', 520, 210, { size: 20, color: C.faint }); return; }
    const net = this.game.net;
    ui.text(t.name, 520, 205, { size: 28, bold: true, color: ROLE_COLORS[t.role] });
    ui.text(`ID ${t.id}  ·  @${t.username}  ·  Level ${t.level}  ·  ${fmt(t.coins)} gold  ·  ${t.role}`, 520, 236, { size: 17, color: C.dim });
    let y = 262;
    if (this.perms.roles) {
      ui.text('ROLE (Owner only)', 520, y + 22, { size: 15, color: C.dim, bold: true });
      ASSIGNABLE_ROLES.forEach((r, i) => ui.button('role:' + r, r, 700 + i * 130, y, 122, 38, () => act(this, net.rpc('staff:setRole', { id: t.id, role: r }).then((res) => { if (res.ok) t.role = r; return res; }), `Role set to ${r}.`), { active: t.role === r, size: 14, disabled: t.id === 0 }));
      y += 54;
    }
    ui.text('MODERATION', 520, y + 22, { size: 15, color: C.dim, bold: true });
    const row = [];
    if (this.perms.kick) row.push(['Kick', () => act(this, net.rpc('staff:kick', { id: t.id, reason: 'Kicked by staff' }), 'Player kicked from their lobby.')]);
    if (this.perms.mute) row.push(['Mute 10m', () => act(this, net.rpc('staff:mute', { id: t.id, minutes: 10 }), 'Muted 10 minutes.')], ['Mute 1h', () => act(this, net.rpc('staff:mute', { id: t.id, minutes: 60 }), 'Muted 1 hour.')], ['Unmute', () => act(this, net.rpc('staff:mute', { id: t.id, minutes: 0 }), 'Unmuted.')]);
    row.forEach(([l, fn], i) => ui.button('mod:' + l, l, 700 + i * 130, y, 122, 38, fn, { size: 14, color: '#3a2a10' }));
    y += 54;
    if (this.perms.ban) {
      ui.input('banReason', 520, y, 300, 40, { placeholder: 'ban reason', max: 120 });
      [['Ban 24h', 24], ['Ban 7d', 168], ['Ban perm', 876000]].forEach(([l, h], i) => ui.button('ban:' + h, l, 830 + i * 120, y, 112, 40, () => act(this, net.rpc('staff:ban', { id: t.id, hours: h, reason: ui.values.banReason || '' }), 'Player banned.'), { size: 14, color: '#3a1410' }));
      y += 50;
      ui.button('unban', 'Unban', 520, y, 140, 38, () => act(this, net.rpc('staff:unban', { id: t.id }), 'Player unbanned.'), { size: 14 });
      y += 50;
    }
    ui.button('info', 'Investigate (reports, logs, stats)', 520, y, 360, 40, async () => { this.data.info = await net.rpc('staff:playerInfo', { id: t.id }); ui.refresh(); }, { size: 15 });
    y += 56;
    const info = this.data.info;
    if (info?.ok && info.player.id === t.id) {
      ui.text(`Joined ${ago(info.player.created)}  ·  last seen ${ago(info.player.lastSeen)}  ·  XP ${fmt(info.player.xp)}`, 520, y, { size: 15, color: C.dim });
      ui.text(`Reports against: ${info.reports.length}`, 520, y + 26, { size: 16, bold: true });
      info.reports.slice(0, 4).forEach((r, i) => ui.text(`• ${r.category}: ${r.explanation || '(no text)'} (${r.status}, ${ago(r.created_at)})`, 530, y + 52 + i * 24, { size: 14, maxW: 690 }));
      ui.text(`Staff actions: ${info.logs.map((l) => l.action).slice(0, 6).join(', ') || 'none'}`, 520, y + 160, { size: 14, color: C.dim, maxW: 700 });
    }
  }

  draw_currency(ui) {
    this.targetPicker(ui);
    const t = this.target;
    ui.rect(500, 165, 740, 560, C.panel);
    if (!t) { ui.text('Search for a player and select them.', 520, 210, { size: 20, color: C.faint }); return; }
    ui.text(`${t.name}  ·  ID ${t.id}`, 520, 205, { size: 24, bold: true });
    ui.input('amount', 520, 225, 180, 46, { placeholder: 'amount', max: 8, numeric: true });
    ui.input('reason', 710, 225, 300, 46, { placeholder: 'reason', max: 80 });
    const go = (mode) => act(this, this.game.net.rpc('staff:coins', { id: t.id, mode, amount: Number(ui.values.amount || 0), reason: ui.values.reason || '' }).then((r) => { if (r.ok) { t.coins = r.balance; this.load('currency'); } return r; }), `Done. New balance updated.`);
    ui.button('give', 'GIVE', 520, 284, 150, 44, () => go('give'), { color: '#1e3a26', size: 16 });
    ui.button('take', 'TAKE', 680, 284, 150, 44, () => go('take'), { color: '#3a1410', size: 16 });
    ui.button('setc', 'SET BALANCE', 840, 284, 170, 44, () => go('set'), { size: 16 });
    ui.text(`Balance: ${fmt(t.coins)} gold`, 1030, 312, { size: 18, color: '#ffd060' });
    ui.text('TRANSACTION HISTORY', 520, 360, { size: 15, color: C.dim, bold: true });
    const rows = this.data.tx?.rows || [];
    ui.list('tx', rows, 520, 372, 700, 340, 34, (r, x, y) => {
      ui.text(`${r.delta >= 0 ? '+' : ''}${fmt(r.delta)}`, x + 6, y + 24, { size: 16, color: r.delta >= 0 ? C.good : C.bad });
      ui.text(r.reason, x + 110, y + 24, { size: 15, maxW: 380 });
      ui.text(`= ${fmt(r.balance_after)}`, x + 500, y + 24, { size: 15, color: C.dim });
      ui.text(ago(r.created_at), x + 600, y + 24, { size: 14, color: C.faint });
    });
  }

  draw_monsters(ui) {
    const net = this.game.net, m = this.data.monsters;
    const run = (monster, action, location) => act(this, net.rpc('staff:monster', { monster, action, location }).then((r) => { if (r.ok) this.data.monsters = r; return r; }), `${monster} ${action}.`);
    ui.rect(40, 165, 590, 330, C.panel);
    ui.text('FREDRICK (this room)', 60, 198, { size: 18, bold: true, color: C.bad });
    if (m?.fredrick) ui.text(`State: ${m.fredrick.state}${m.fredrick.override ? ' (staff override: ' + m.fredrick.override + ')' : ' (following schedule)'}  ·  schedule says ${m.fredrick.scheduleAwake ? 'awake' : 'asleep'}`, 60, 226, { size: 15, color: C.dim, maxW: 560 });
    ui.text('Spawn at:', 60, 262, { size: 16 });
    Object.keys(FREDRICK_SPOTS).forEach((s, i) => ui.button('fs:' + s, s.replace('_', ' '), 60 + (i % 3) * 186, 276 + Math.floor(i / 3) * 50, 178, 42, () => run('fredrick', 'spawn', s), { size: 14 }));
    ui.button('fdes', 'Despawn', 60, 390, 178, 42, () => run('fredrick', 'despawn'), { color: '#3a1410', size: 15 });
    ui.button('freset', 'Reset to schedule', 246, 390, 236, 42, () => run('fredrick', 'reset'), { size: 15 });
    ui.button('fstat', 'Status', 490, 390, 120, 42, () => run('fredrick', 'status'), { size: 15 });
    ui.rect(650, 165, 590, 330, C.panel);
    ui.text('GARY (this room)', 670, 198, { size: 18, bold: true, color: '#ffb040' });
    if (m?.gary) ui.text(`${m.gary.spawned ? 'Spawned' : 'Despawned'}  ·  ${m.gary.level} (${m.gary.x.toFixed(1)}, ${m.gary.z.toFixed(1)})  ·  ${m.gary.mode}  ·  ${m.gary.watched ? 'being watched' : 'unwatched'}`, 670, 226, { size: 15, color: C.dim, maxW: 560 });
    ui.text('Spawn at:', 670, 262, { size: 16 });
    ['home', ...GARY_REVENGE_SPOTS.map((s) => s.id)].forEach((s, i) => ui.button('gs:' + s, s.replace('_', ' '), 670 + (i % 3) * 186, 276 + Math.floor(i / 3) * 40, 178, 34, () => run('gary', 'spawn', s === 'home' ? null : s), { size: 13 }));
    ui.button('gdes', 'Despawn', 670, 440, 178, 42, () => run('gary', 'despawn'), { color: '#3a1410', size: 15 });
    ui.button('greset', 'Reset position', 856, 440, 200, 42, () => run('gary', 'reset'), { size: 15 });
    ui.rect(40, 510, 1200, 215, C.panel);
    ui.text('TRIGGER AN EVENT IN THIS ROOM', 60, 544, { size: 16, color: C.dim, bold: true });
    const evs = [['power_outage', 'Power Outage'], ['gary_disappearance', 'Gary Disappearance'], ['fredrick_visit', "Fredrick's Visit"], ['boiler_failure', 'Boiler Failure'], ['knocking', 'The Knocking'], ['watcher', 'The Watcher'], ['gary_revenge', "Gary's Revenge"]];
    if (this.perms.events) evs.forEach(([id, l], i) => ui.button('ev:' + id, l, 60 + (i % 4) * 292, 560 + Math.floor(i / 4) * 64, 280, 52, () => act(this, net.rpc('staff:triggerEvent', { type: id }), `${l} started.`), { size: 16, color: id === 'gary_revenge' ? '#3a2a10' : C.panel2 }));
  }

  draw_server(ui) {
    const net = this.game.net, d = this.data;
    ui.button('sref', 'Refresh', 1100, 165, 120, 34, () => this.load('server'), { size: 15 });
    ui.text(`Connected players: ${(d.connected || []).length}   ·   Active rooms: ${(d.rooms || []).length}`, 40, 190, { size: 18 });
    ui.list('srooms', d.rooms || [], 40, 210, 640, 330, 62, (r, x, y, w) => {
      ui.rect(x, y + 3, w, 56, C.panel2);
      ui.text(`${r.code}  ${r.name}`, x + 12, y + 28, { size: 18, bold: true, maxW: 380 });
      ui.text(`${r.isPublic ? 'public' : 'private'} · ${r.players.length}/${r.max} · ${r.players.map((p) => p.name).join(', ')}`, x + 12, y + 50, { size: 13, color: C.dim, maxW: 440 });
      ui.button('rr:' + r.code, 'Restart', x + w - 120, y + 10, 110, 40, () => act(this, net.rpc('staff:restartRoom', { code: r.code }), 'Room restarted.'), { size: 15, color: '#3a2a10' });
    });
    ui.rect(700, 210, 540, 330, C.panel);
    ui.text('ENABLE / DISABLE EVENTS (all rooms)', 716, 240, { size: 15, color: C.dim, bold: true });
    const en = d.settings?.eventsEnabled || {};
    Object.entries(d.eventTypes || {}).forEach(([k, name], i) => ui.button('et:' + k, `${en[k] !== false ? 'ON' : 'OFF'}  ${name}`, 716 + (i % 2) * 262, 256 + Math.floor(i / 2) * 50, 254, 42,
      () => act(this, net.rpc('staff:events', { enabled: { [k]: en[k] === false } }).then((r) => { if (r.ok) d.settings = r.settings; return r; }), 'Event settings saved.'), { size: 14, color: en[k] !== false ? '#1e3a26' : '#3a1410' }));
    const fq = d.settings?.eventFrequency ?? 1;
    ui.text(`Event frequency: ${fq.toFixed(2)}x`, 716, 486, { size: 17 });
    ui.button('fq-', '−', 950, 460, 44, 38, () => act(this, net.rpc('staff:events', { frequency: fq - 0.25 }).then((r) => { if (r.ok) d.settings = r.settings; return r; })), { size: 20 });
    ui.button('fq+', '+', 1002, 460, 44, 38, () => act(this, net.rpc('staff:events', { frequency: fq + 0.25 }).then((r) => { if (r.ok) d.settings = r.settings; return r; })), { size: 20 });
    ui.rect(40, 560, 1200, 165, C.panel);
    ui.text('SEND ANNOUNCEMENT', 60, 592, { size: 15, color: C.dim, bold: true });
    ui.input('ann', 60, 606, 760, 48, { placeholder: 'Announcement text...', max: 160 });
    ui.button('annAll', 'SEND TO ALL', 830, 606, 190, 48, () => act(this, net.rpc('staff:announce', { text: ui.values.ann || '' }), 'Announcement sent.'), { color: C.accent, size: 16 });
    ui.button('annRoom', 'THIS ROOM', 1030, 606, 190, 48, () => act(this, net.rpc('staff:announce', { text: ui.values.ann || '', code: this.game.room?.code }), 'Announcement sent to this room.'), { size: 16 });
  }

  draw_reports(ui) {
    const net = this.game.net;
    ui.button('ropen', 'Open', 40, 165, 120, 36, () => { this.reportStatus = 'open'; this.load('reports'); }, { active: (this.reportStatus || 'open') === 'open', size: 15 });
    ui.button('rrev', 'Reviewed', 168, 165, 140, 36, () => { this.reportStatus = 'reviewed'; this.load('reports'); }, { active: this.reportStatus === 'reviewed', size: 15 });
    ui.input('actionNote', 330, 160, 460, 44, { placeholder: 'action taken (note)', max: 80 });
    const rows = this.data.reports || [];
    if (!rows.length) ui.text('No reports here.', 60, 260, { size: 20, color: C.faint });
    ui.list('reps', rows, 40, 220, 1200, 505, 96, (r, x, y, w) => {
      ui.rect(x, y + 3, w, 90, C.panel2);
      ui.text(`${r.target_name} (ID ${r.target_id})  ·  ${REPORT_CATS.find((c) => c[0] === r.category)?.[1] || r.category}`, x + 14, y + 30, { size: 19, bold: true, maxW: 760 });
      ui.text(`Reported by ${r.reporter_name} (ID ${r.reporter_id}) · room ${r.room_code || '-'} · ${ago(r.created_at)}${r.action_taken ? ' · action: ' + r.action_taken : ''}`, x + 14, y + 54, { size: 14, color: C.dim, maxW: 760 });
      ui.text(r.explanation || '(no explanation)', x + 14, y + 78, { size: 15, maxW: 760 });
      if (r.status === 'open') {
        ui.button('rv:' + r.id, 'Mark reviewed', x + w - 400, y + 12, 180, 34, () => act(this, net.rpc('staff:reviewReport', { id: r.id, action: ui.values.actionNote || 'reviewed' }).then((res) => { this.load('reports'); return res; }), 'Marked reviewed.'), { size: 14, color: '#1e3a26' });
        if (this.perms.kick) ui.button('rk:' + r.id, 'Kick', x + w - 210, y + 12, 96, 34, () => act(this, net.rpc('staff:kick', { id: r.target_id, reason: 'Reported: ' + r.category }), 'Kicked.'), { size: 14, color: '#3a2a10' });
        if (this.perms.mute) ui.button('rm:' + r.id, 'Mute 30m', x + w - 108, y + 12, 96, 34, () => act(this, net.rpc('staff:mute', { id: r.target_id, minutes: 30 }), 'Muted.'), { size: 13, color: '#3a2a10' });
        if (this.perms.ban) ui.button('rb:' + r.id, 'Ban 24h', x + w - 210, y + 50, 96, 34, () => act(this, net.rpc('staff:ban', { id: r.target_id, hours: 24, reason: 'Report: ' + r.category }), 'Banned 24h.'), { size: 13, color: '#3a1410' });
      }
    });
  }

  draw_logs(ui) {
    ui.button('lref', 'Refresh', 1100, 165, 120, 34, () => this.load('logs'), { size: 15 });
    ui.text('STAFF ACTIONS', 40, 195, { size: 15, color: C.dim, bold: true });
    ui.list('slog', this.data.logs || [], 40, 210, 590, 515, 44, (l, x, y, w) => {
      ui.text(`${l.actor || '?'} → ${l.action}${l.target ? ' → ' + l.target : ''}`, x + 6, y + 22, { size: 15, bold: true, maxW: w - 10 });
      ui.text(`${ago(l.created_at)}  ${JSON.stringify(l.details).slice(0, 70)}`, x + 6, y + 40, { size: 12, color: C.faint, maxW: w - 10 });
    });
    ui.text('ACTIVITY', 650, 195, { size: 15, color: C.dim, bold: true });
    ui.list('alog', this.data.activity || [], 650, 210, 590, 515, 44, (l, x, y, w) => {
      ui.text(`${l.kind}  ${l.player || ''}  ${l.room_code || ''}`, x + 6, y + 22, { size: 15, bold: true, maxW: w - 10 });
      ui.text(`${ago(l.created_at)}  ${JSON.stringify(l.details).slice(0, 70)}`, x + 6, y + 40, { size: 12, color: C.faint, maxW: w - 10 });
    });
  }

  draw_settings(ui) {
    const s = this.data.settings || {};
    const net = this.game.net;
    ui.text('OWNER GAME SETTINGS', 40, 200, { size: 18, bold: true, color: ROLE_COLORS.OWNER });
    ui.button('gb', `Gold Blaster: ${s.goldBlasterEnabled !== false ? 'ENABLED' : 'DISABLED'}`, 40, 220, 360, 50, () => act(this, net.rpc('staff:settings', { goldBlasterEnabled: s.goldBlasterEnabled === false }).then((r) => { if (r.ok) this.data.settings = r.settings; return r; }), 'Saved.'), { size: 17, color: s.goldBlasterEnabled !== false ? '#1e3a26' : '#3a1410' });
    ui.text('Message of the day (shown when players join)', 40, 316, { size: 16, color: C.dim });
    if (ui.values.motd == null) ui.values.motd = s.motd || '';
    ui.input('motd', 40, 330, 900, 48, { max: 140 });
    ui.button('motdSave', 'SAVE', 950, 330, 150, 48, () => act(this, net.rpc('staff:settings', { motd: ui.values.motd }).then((r) => { if (r.ok) this.data.settings = r.settings; return r; }), 'Saved.'), { color: C.accent, size: 17 });
  }
}
