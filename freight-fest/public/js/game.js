// FREIGHT FEST client orchestrator. The server is authoritative: this file renders what the
// server says, sends input, and asks the server to perform every important action.
import * as THREE from 'three';
import { LEVELS, INTERACTABLES, TRINKET_SPOTS, COLLECTIBLES, zoneAt, ZONES, SPAWN_YAW } from '/shared/world.js';
import { ITEM_MAP } from '/shared/catalog.js';
import { ROLE_COLORS, can, rank } from '/shared/roles.js';
import { settings, saveSettings, IS_MOBILE } from './settings.js';
import { configureTextures, setMaterialMode, canvasTexture, colorMat, glowMat, mat } from './textures.js';
import { Engine } from './engine.js';
import { Level } from './world/builder.js';
import { AudioSystem } from './audio.js';
import { Effects, Jumpscare } from './effects.js';
import { HUD } from './hud.js';
import { CanvasUI, C } from './ui/canvasui.js';
import { MenuScreen, StaffScreen, KeypadScreen, ClockScreen, MonitorScreen, noteScreen, drawingScreen } from './ui/screens.js';
import { Controls } from './controls.js';
import { Voice } from './voice.js';
import { Avatar, buildGary, buildWatcher } from './characters.js';
import { buildFredrick, animateFredrick as animateFredrickModel } from './fredrick.js';
import { buildItemModel, buildDisplayModel } from './cosmetics.js';
import { loadHands, makeHand } from './hands.js';
import { OwnerSystem } from './owner.js';
import { TouchControls } from './touch.js';

const LV_NAMES = ['surface', 'basement', 'bunker'];
const lerp = (a, b, t) => a + (b - a) * t;
const angLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const VERB = { door: 'Open / close', note: 'Read', collectible: 'Pick up', trinket: 'Pick up', pickup: 'Pick up', hatch: 'Climb down', ladder: 'Climb', portal: 'Enter',
  keypad: 'Use', computer: 'Use', shop: 'Browse', leaderboard: 'View', staffpanel: 'Open', armor: 'Equip', staffcostume: 'Wear', cabinet: 'Open', drawings: 'Look through',
  redbook: 'Pull', lever: 'Pull', clock: 'Check', tv: 'Hit', boiler: 'Inspect', monitors: 'Watch', map: 'Study', trampoline: 'Peek under', swing: 'Push', vaultchest: 'Open',
  scanner: 'Use', ownerexit: 'Press', ownerconsole: 'Open' };
// Fredrick is out (and drawn) unless he is asleep, hiding, or someone is wearing his shape.
const fredOut = (f) => !!f && !['sleeping', 'possessed'].includes(f.st);

class InviteScreen {
  constructor(game, inv) { this.game = game; this.inv = inv; }
  draw(ui) {
    ui.text('FRIEND INVITE', 60, 80, { size: 38, bold: true, color: '#f0d9b0' });
    ui.wrap(`${this.inv.from} invited you to "${this.inv.roomName}" (code ${this.inv.code}).`, 60, 160, 1100, { size: 26 });
    ui.button('acc', 'JOIN THEM', 60, 260, 320, 70, async () => {
      const r = await this.game.net.rpc('room:join', { code: this.inv.code });
      if (r.ok) { this.game.applyRoomState(r.state); ui.close(); } else this.game.hud.notify(r.error, 'danger');
    }, { color: C.accent, size: 24 });
    ui.button('ign', 'Ignore', 400, 260, 200, 70, () => ui.close(), { size: 22 });
  }
}

export class Game {
  constructor(net, hello) {
    loadHands();
    this.net = net;
    this.profile = hello.profile;
    this.timezone = hello.timezone;
    this.timeOffset = hello.serverTime - Date.now();
    this.motd = hello.motd;
    this.started = false;
    this.frozen = false;
    this.avatars = new Map();
    this.players = this.avatars;
    this.doors = {};
    this.unlocked = {};
    this.props = {};
    this.propModels = new Map();
    this.activeEvents = new Map();
    this.trinkets = [];
    this.lv = 'surface';
    this.levels = {};
    this.level = null;
    this.snapshot = null;
    this.seq = 1;
    this.held = null;
    this.lightOn = false;
    this.abilityReadyAt = 0;
    this.target = null;
    this.poseTimer = 0;
    this.tick = { tv: 0, board: 0, monitors: 0, ambient: 8, area: 0, ghost: 0, steps: 0 };
    this.outageTarget = 0;
    this.lastEquipped = '';
  }

  serverNow() {
    return Date.now() + this.timeOffset;
  }

  gameHour() {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: this.timezone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(this.serverNow()));
    return Number(parts.find((p) => p.type === 'hour').value) + Number(parts.find((p) => p.type === 'minute').value) / 60;
  }

  async init(container, onProgress = () => {}) {
    configureTextures(settings.quality);
    setMaterialMode(settings.quality === 'low' ? 'lambert' : 'standard');
    onProgress('Starting renderer');
    this.engine = new Engine(container);
    this.audio = new AudioSystem(this.engine.camera, this.engine.scene);
    this.effects = new Effects(this.engine, settings.quality);
    this.jumpscare = new Jumpscare(this.engine.camera);
    this.hud = new HUD(this);
    this.engine.camera.add(this.hud.vrMesh);
    this.audio.onSubtitle = (t) => this.hud.subtitle(t);
    this.ui = new CanvasUI();
    this.ui.sound = () => this.audio.play('click', { volume: 0.3, subtitle: false });
    this.ui.onClose = () => this.onUiClosed();
    this.ui.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.8), new THREE.MeshBasicMaterial({ map: this.ui.texture, toneMapped: false, side: THREE.DoubleSide }));
    this.ui.mesh.visible = false;
    this.ui.mesh.renderOrder = 800;
    this.engine.scene.add(this.ui.mesh);
    this.bindPanelDom();
    this.controls = new Controls(this);
    this.controls.mobile = IS_MOBILE;
    this.touch = IS_MOBILE ? new TouchControls(this) : null;
    this.voice = new Voice(this);
    this.owner = new OwnerSystem(this);
    onProgress('Building the house');
    await new Promise((r) => setTimeout(r, 30));
    this.setLevel('surface');
    this.buildMonsters();
    this.viewTool = new THREE.Group();
    this.viewTool.position.set(0.3, -0.27, -0.55);
    this.viewTool.scale.setScalar(0.62);
    this.engine.camera.add(this.viewTool);
    this.pickups = new THREE.Group();
    this.engine.scene.add(this.pickups);
    this.preview = null;
    this.bindNet();
    this.refreshLocalTool();
    this.engine.renderer.xr.addEventListener('sessionstart', () => this.onXR(true));
    this.engine.renderer.xr.addEventListener('sessionend', () => this.onXR(false));
    this.clock = new THREE.Clock();
    this.engine.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------------ levels
  getLevel(lv) {
    if (!this.levels[lv]) {
      const L = new Level(lv, {
        windStrength: () => 1 + (this.activeEvents.has('power_outage') ? 0.5 : 0),
        viewer: () => ({ pos: this.controls.getHead(new THREE.Vector3()), dir: this.controls.viewDir(new THREE.Vector3()) }),
      });
      this.levels[lv] = L;
      this.engine.scene.add(L.group);
      this.setupLevelRefs(L);
    }
    return this.levels[lv];
  }

  setLevel(lv) {
    this.lv = lv;
    this.level = this.getLevel(lv);
    for (const [k, l] of Object.entries(this.levels)) l.group.visible = k === lv;
    for (const [id, open] of Object.entries(this.doors)) { const d = this.level.doors.get(id); if (d) { d.set(open); d.t = open ? 1 : 0; d.update(0); } }
    this.effects.setEmitters(this.level.refs.emitters);
    this.rebuildPickups();
    this.updateAmbience(true);
  }

  setupLevelRefs(L) {
    for (const tv of L.refs.tv) {
      const c = document.createElement('canvas');
      c.width = 96; c.height = 72;
      const t = new THREE.CanvasTexture(c);
      tv.material = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
      tv.userData.canvas = c;
      tv.userData.tex = t;
    }
    for (const b of L.refs.leaderboards) {
      const c = document.createElement('canvas');
      c.width = 1024; c.height = 600;
      b.userData.canvas = c;
      b.userData.tex = new THREE.CanvasTexture(c);
      b.userData.tex.colorSpace = THREE.SRGBColorSpace;
      b.material = new THREE.MeshBasicMaterial({ map: b.userData.tex, toneMapped: false });
      this.drawLeaderboard([]);
      this.refreshLeaderboard();
    }
    for (const m of L.refs.monitors) {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 96;
      m.mesh.userData.canvas = c;
      m.mesh.userData.tex = new THREE.CanvasTexture(c);
      m.mesh.material = new THREE.MeshBasicMaterial({ map: m.mesh.userData.tex, toneMapped: false });
    }
    for (const m of L.refs.maps) m.material = new THREE.MeshBasicMaterial({ map: this.propertyMapTexture() });
    for (const c of L.refs.clocks) L.anims.push((dt, t) => (c.pend.rotation.z = Math.sin(t * Math.PI) * 0.22));
  }

  propertyMapTexture() {
    return canvasTexture(1024, 680, (ctx, w, h) => {
      ctx.fillStyle = '#d8cca8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#3a2a1a';
      ctx.lineWidth = 3;
      ctx.font = 'bold 34px Georgia';
      ctx.fillStyle = '#3a2a1a';
      ctx.fillText('FREIGHT PROPERTY  —  SURVEY 1978', 30, 46);
      const sx = (x) => 60 + ((x + 42) / 84) * 520, sz = (z) => 80 + ((z + 14) / 96) * 580;
      ctx.font = '16px Georgia';
      for (const z of ZONES) {
        if (z.lv !== 'surface') continue;
        ctx.strokeRect(sx(z.x0), sz(z.z0), sx(z.x1) - sx(z.x0), sz(z.z1) - sz(z.z0));
        if (z.id !== 'backyard') ctx.fillText(z.name, sx(z.x0) + 4, sz(z.z0) + 18);
      }
      ctx.fillStyle = '#8a1010';
      ctx.beginPath(); ctx.arc(sx(0), sz(40), 10, 0, 7); ctx.fill();
      ctx.fillText('F-87 lair', sx(0) + 14, sz(40) + 5);
      const bx = 640, by = 120;
      ctx.fillStyle = '#3a2a1a';
      ctx.font = 'bold 22px Georgia';
      ctx.fillText('BELOW GROUND', bx, by);
      ctx.strokeRect(bx, by + 20, 320, 200);
      ctx.font = '16px Georgia';
      ctx.fillText('Basement storage / drawings / boiler', bx + 10, by + 50);
      ctx.strokeRect(bx, by + 260, 320, 280);
      ctx.fillText('Bunker: labs, research, control, VAULT', bx + 10, by + 290);
      ctx.fillStyle = '#8a1010';
      ctx.fillText('Entrance: behind the boiler room panel', bx + 10, by + 240);
      ctx.fillText('Vault code: specimen numbers, koala first', bx + 10, by + 520);
    });
  }

  // ------------------------------------------------------------------ monsters
  buildMonsters() {
    const s = this.engine.scene;
    this.gary = buildGary();
    this.gary.cur = null;
    s.add(this.gary.root);
    this.fred = buildFredrick();
    this.fred.cur = null;
    this.fred.walk = 0;
    s.add(this.fred.root);
    this.watcherM = buildWatcher();
    this.watcherM.root.visible = false;
    s.add(this.watcherM.root);
    this.sfxTimers = { gary: 0, giggle: 4, hoof: 0, breath: 0, wjit: 0 };
  }

  updateMonsters(dt, t) {
    const s = this.snapshot;
    if (!s) return;
    const head = this.controls.getHead(new THREE.Vector3());
    // ---- Gary ----
    const g = s.g, G = this.gary;
    const gFloor = LEVELS[g.lv].floor;
    G.root.visible = !!g.s && g.lv === this.lv;
    if (!G.cur || Math.hypot(G.cur.x - g.x, G.cur.z - g.z) > 2.5 || G.cur.lv !== g.lv) G.cur = { x: g.x, y: gFloor + g.y, z: g.z, ry: g.ry, lv: g.lv };
    const k = 1 - Math.exp(-dt * 10);
    G.cur.x = lerp(G.cur.x, g.x, k); G.cur.y = lerp(G.cur.y, gFloor + g.y, k); G.cur.z = lerp(G.cur.z, g.z, k); G.cur.ry = angLerp(G.cur.ry, g.ry, k);
    G.root.position.set(G.cur.x, G.cur.y, G.cur.z);
    G.root.rotation.y = G.cur.ry;
    const gd = Math.hypot(head.x - G.cur.x, head.z - G.cur.z);
    if (!g.w) {
      // Animations only play while nobody is looking.
      if (g.m) { G.body.position.y = Math.abs(Math.sin(t * 14)) * 0.05; G.head.rotation.z = Math.sin(t * 9) * 0.25; }
      else { G.head.rotation.z = Math.sin(t * 0.7) * 0.15; G.head.rotation.y = Math.sin(t * 0.4) * 0.3; }
    }
    G.glow.forEach((e) => (e.visible = !g.w && gd < 5 && G.root.visible));
    if (G.root.visible && !g.w) {
      this.sfxTimers.gary -= dt;
      this.sfxTimers.giggle -= dt;
      if (g.m && gd < 10 && this.sfxTimers.gary <= 0) { this.sfxTimers.gary = 0.7; this.audio.play('gary_shuffle', { pos: G.root.position, volume: 0.6, refDistance: 1.5 }); }
      if (gd < 4.5 && this.sfxTimers.giggle <= 0) { this.sfxTimers.giggle = 3 + Math.random() * 3; this.audio.play('gary_giggle', { pos: G.root.position, volume: 0.7, refDistance: 1.5 }); }
    }
    // ---- Fredrick ----
    const f = s.f, F = this.fred;
    const active = fredOut(f);
    const fLv = f.lv || 'surface';
    F.root.visible = active && this.lv === fLv;
    if (!F.cur || Math.hypot(F.cur.x - f.x, F.cur.z - f.z) > 4 || F.cur.lv !== fLv) F.cur = { x: f.x, z: f.z, ry: f.ry, lv: fLv };
    const pk = 1 - Math.exp(-dt * 8);
    const ox = F.cur.x, oz = F.cur.z;
    F.cur.x = lerp(F.cur.x, f.x, pk); F.cur.z = lerp(F.cur.z, f.z, pk); F.cur.ry = angLerp(F.cur.ry, f.ry, pk);
    const fSpeed = Math.hypot(F.cur.x - ox, F.cur.z - oz) / Math.max(dt, 1e-3);
    F.root.position.set(F.cur.x, LEVELS[fLv].floor, F.cur.z);
    F.root.rotation.y = F.cur.ry;
    if (active) this.animateFredrick(f, f.fz ? 0 : fSpeed, dt, t, head);
    if (this.level?.refs.lair) this.level.refs.lair.visible = f.st === 'sleeping' && Math.sin(t * 0.6) > -0.2 && Math.sin(t * 3.1) < 0.97;
    if (F.root.visible) {
      const fd = Math.hypot(head.x - F.cur.x, head.z - F.cur.z);
      if (!this.audio.loops.fredBreath && fd < 30) this.audio.loop('fredBreath', 'breath', { follow: F.head, volume: 0.9, refDistance: 2.5 });
      if (fSpeed > 0.4) {
        this.sfxTimers.hoof -= dt * fSpeed;
        if (this.sfxTimers.hoof <= 0) { this.sfxTimers.hoof = 1.1; this.audio.play('hoof', { pos: F.root.position, volume: 0.9, refDistance: 3, subtitle: fd < 15 }); }
      }
    } else if (this.audio.loops.fredBreath) this.audio.stopLoop('fredBreath');
    // ---- Watcher ----
    const w = s.w, W = this.watcherM;
    W.root.visible = !!w.v && w.lv === this.lv;
    if (W.root.visible) {
      W.root.position.set(w.x, LEVELS[w.lv].floor, w.z);
      W.root.rotation.y = w.ry;
      this.sfxTimers.wjit -= dt;
      if (this.sfxTimers.wjit <= 0) {
        this.sfxTimers.wjit = 0.15 + Math.random() * 0.7;
        W.head.rotation.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.9);
        W.limbs.forEach((l, i) => (l.rotation.x = (Math.random() - 0.5) * 0.3 + (i ? 0.05 : -0.05)));
        W.root.scale.set(1 + (Math.random() - 0.5) * 0.06, 1, 1);
      }
    }
  }

  animateFredrick(f, speed, dt, t, head) {
    // head target: the player he is focused on (or us)
    const me = this.profile?.id;
    let look = null;
    if (f.la === me) look = head;
    else if (f.la != null) { const av = this.avatars.get(f.la); if (av) look = new THREE.Vector3(av.cur.x, av.cur.y + av.cur.hh, av.cur.z); }
    animateFredrickModel(this.fred, f.st, speed, dt, t, look);
  }

  // ------------------------------------------------------------------ network
  bindNet() {
    const n = this.net;
    n.on('snap', (s) => this.onSnap(s));
    n.on('player:join', (p) => this.addAvatar(p));
    n.on('player:leave', ({ id }) => this.removeAvatar(id));
    n.on('player:away', ({ id }) => this.removeAvatar(id));
    n.on('player:update', (p) => {
      if (p.id === this.profile.id) return;
      const av = this.avatars.get(p.id);
      if (av) av.setInfo(p);
      else this.addAvatar(p);
    });
    n.on('room:state', (st) => this.applyRoomState(st));
    n.on('door', ({ id, open }) => this.onDoor(id, open));
    n.on('prop', (pr) => { this.props[pr.id] = pr; if (pr.holder !== this.profile.id && this.held === pr.id) this.held = null; });
    n.on('event', (e) => this.onEvent(e));
    n.on('fx', (fx) => this.onFx(fx));
    n.on('caught', (c) => this.onCaught(c));
    n.on('carry', (c) => this.onCarry(c));
    n.on('teleport', (d) => this.onTeleport(d));
    n.on('correct', (d) => { this.seq = d.seq; this.controls.setPosition(d.lv, d.x, d.z); });
    n.on('notify', ({ text, kind }) => this.hud.notify(text, kind));
    n.on('achievement', (a) => { this.hud.notify(`Achievement unlocked: ${a.name}!${a.reward ? '  New item: ' + (ITEM_MAP[a.reward]?.name || '') : ''}`, 'achievement'); this.audio.play('chime', { volume: 0.6, subtitle: false }); });
    n.on('xp', ({ amount }) => { if (amount >= 15) this.hud.notify(`+${amount} XP`, 'level'); });
    n.on('levelUp', (l) => { this.hud.bigText(`LEVEL ${l.level}!`, '#c080ff', 2500); this.hud.notify(`You are now "${l.title}". +${l.coins} gold${l.reward ? '  New item: ' + ITEM_MAP[l.reward]?.name : ''}`, 'level'); this.audio.play('fanfare', { volume: 0.7, subtitle: false }); });
    n.on('dailyComplete', (d) => this.hud.notify(`Daily challenge complete: ${d.name}  +${d.coins} gold  +${d.xp} XP`, 'achievement'));
    n.on('itemGranted', ({ itemId, source }) => { if (source !== 'owner') this.hud.notify(`New item: ${ITEM_MAP[itemId]?.name || itemId}`, 'achievement'); });
    n.on('profile', (p) => this.onProfile(p));
    n.on('kicked', (k) => this.onKicked(k));
    n.on('invite', (inv) => { this.audio.play('chime', { volume: 0.5, subtitle: false }); if (!this.ui.isOpen) this.openUI(new InviteScreen(this, inv)); else this.hud.notify(`${inv.from} invited you to ${inv.roomName} (code ${inv.code})`, 'friend'); });
    n.on('friendRequest', (r) => this.hud.notify(`${r.name} sent you a friend request (Menu → Friends).`, 'friend'));
    n.on('announce', (a) => { this.hud.notify(`[${a.role}] ${a.from}: ${a.text}`, 'announce'); this.hud.bigText(a.text, ROLE_COLORS[a.role] || '#ff9a40', 4000); this.audio.play('chime', { volume: 0.5, subtitle: false }); });
    n.on('trinkets', ({ trinkets }) => { this.trinkets = trinkets; this.rebuildPickups(); });
    n.on('voice', (m) => this.voice.onSignal(m));
  }

  async onHello(h) {
    // Sent again after every reconnect.
    this.profile = h.profile;
    this.timeOffset = h.serverTime - Date.now();
    if (h.resumed) return this.applyRoomState(h.resumed);
    const code = sessionStorage.getItem('ff.room');
    let r = code ? await this.net.rpc('room:join', { code }) : { ok: false };
    if (!r.ok) r = await this.net.rpc('room:quick');
    if (r.ok) this.applyRoomState(r.state);
    else this.hud.notify(r.error || 'Could not join a room', 'danger');
  }

  applyRoomState(st) {
    if (!st) return;
    this.room = { code: st.code, name: st.name, isPublic: st.isPublic, maxPlayers: st.maxPlayers };
    try { sessionStorage.setItem('ff.room', st.code); } catch {}
    for (const id of [...this.avatars.keys()]) this.removeAvatar(id);
    for (const p of st.players) if (p.id !== this.profile.id) this.addAvatar(p);
    this.doors = { ...st.doors };
    this.unlocked = { ...st.unlocked };
    this.props = {};
    for (const pr of st.props) this.props[pr.id] = pr;
    this.held = null;
    this.owner.onRoomState();
    for (const type of [...this.activeEvents.keys()]) this.onEvent({ type, phase: 'end', silent: true });
    for (const ev of st.events) this.onEvent({ type: ev.type, phase: 'start', name: ev.type.replace('_', ' '), silent: true });
    this.trinkets = st.trinkets;
    this.snapshot = { t: Date.now(), p: [], g: st.gary, f: st.fredrick, w: st.watcher };
    this.gary.cur = null;
    this.fred.cur = null;
    if (st.you) {
      this.seq = st.you.seq;
      this.setLevel(st.you.lv);
      this.controls.setPosition(st.you.lv, st.you.x, st.you.z, st.you.yaw);
    }
    for (const L of Object.values(this.levels)) for (const [id, d] of L.doors) { d.set(!!this.doors[id]); d.t = this.doors[id] ? 1 : 0; d.update(0); }
    this.hud.notify(`You are in "${st.name}"  ·  room code ${st.code}`, 'info');
    this.ui.refresh();
  }

  addAvatar(p) {
    if (p.id === this.profile.id || p.away) return;
    let av = this.avatars.get(p.id);
    if (av) { av.setInfo(p); return; }
    av = new Avatar(p);
    av.lv = p.lv || 'surface';
    av.setTarget({ x: p.x, y: LEVELS[av.lv].floor, z: p.z, hh: p.hh || 1.6, yaw: p.yaw || 0, pitch: 0, flags: 0, lh: null, rh: null });
    this.engine.scene.add(av.root);
    this.avatars.set(p.id, av);
    this.voice.onPlayerJoin(p.id);
  }

  removeAvatar(id) {
    const av = this.avatars.get(id);
    if (!av) return;
    av.dispose();
    this.avatars.delete(id);
    this.voice.onPlayerLeave(id);
  }

  onSnap(s) {
    this.snapshot = s;
    const me = this.profile.id;
    for (const p of s.p) {
      if (p[0] === me) {
        this.myFlags = p[7];
        // Fredrick (the Owner) is carrying you: the server decides where you are
        if (p[7] & 2048) this.controls.carried = { x: p[2], z: p[4], fy: p[10] || 0 };
        else if (this.controls.carried) this.controls.carried = null;
        continue;
      }
      let av = this.avatars.get(p[0]);
      if (!av) continue;
      const lv = LV_NAMES[p[1]];
      av.lv = lv;
      av.setTarget({ x: p[2], y: LEVELS[lv].floor + (p[10] || 0), z: p[4], hh: p[3], yaw: p[5], pitch: p[6], flags: p[7], lh: p[8] || null, rh: p[9] || null });
      av.root.visible = lv === this.lv && av.root.visible;
    }
  }

  onProfile(p) {
    const prev = this.profile;
    this.profile = p;
    const eq = JSON.stringify(p.equipped);
    if (eq !== this.lastEquipped) {
      this.lastEquipped = eq;
      this.refreshLocalTool();
      this.refreshLocalGloves();
    }
    if (!prev || prev.collectibles.length !== p.collectibles.length || prev.trinkets.length !== p.trinkets.length) this.rebuildPickups();
    if (prev && prev.role !== p.role) this.hud.notify(`Your role is now ${p.role}.`, 'staff');
    this.voice.setServerMuted(!!(p.mutedUntil && new Date(p.mutedUntil) > new Date()));
    this.ui.refresh();
  }

  onDoor(id, open) {
    const was = this.doors[id];
    this.doors[id] = open;
    for (const L of Object.values(this.levels)) { const d = L.doors.get(id); if (d) d.set(open); }
    const d = this.level?.doors.get(id);
    if (d && was !== open) {
      const pos = d.root.position.clone().add(new THREE.Vector3(0, 1.2, 0));
      const style = d.d.style;
      const name = style === 'vault' ? 'vault' : style === 'metal' || style === 'bunker' || style === 'owner' ? 'metal_door' : style === 'bookshelf' ? 'creak' : open ? 'door_open' : 'door_close';
      this.audio.play(name, { pos, volume: 0.9, subtitle: false });
    }
  }

  onTeleport(d) {
    this.seq = d.seq;
    this.fade(0.3);
    setTimeout(() => {
      if (d.lv !== this.lv) this.setLevel(d.lv);
      this.controls.setPosition(d.lv, d.x, d.z, d.yaw);
      if (d.reason === 'hatch' || d.reason === 'ladder') this.audio.play('hatch', { volume: 0.6, subtitle: false });
      if (d.reason === 'denied') this.hud.bigText('ACCESS DENIED', '#ff4030');
    }, d.reason === 'blink' ? 0 : 160);
  }

  // Fredrick (the Owner's shapeshift) picked someone up or let go.
  onCarry({ id, by }) {
    this.owner.onCarry(id, by);
    if (id !== this.profile.id) return;
    if (by != null) {
      this.held = null;
      this.hud.bigText('FREDRICK GRABBED YOU!', '#ff4030', 1800);
      this.audio.play('growl', { volume: 0.9 });
      this.effects.shake = Math.max(this.effects.shake, 0.5);
    } else this.controls.carried = null;
  }

  onCaught({ id, monster }) {
    const exploded = monster === 'owner_explode';
    monster = String(monster || '').includes('gary') ? 'gary' : 'fredrick';
    if (id === this.profile.id && exploded) {
      // blown up by Fredrick: the one Owner power that jumpscares you, then the boom
      this.controls.carried = null;
      if (settings.jumpscare !== false) {
        this.jumpscare.play('fredrick');
        this.audio.play('scream', { volume: 1.0 });
      }
      setTimeout(() => this.hud.bigText('YOU EXPLODED!', '#ff7a30', 1600), 900);
      this.effects.shake = 1.4;
      this.frozen = true;
      if (this.ui.isOpen) this.ui.close();
      setTimeout(() => this.fade(0.6), 1900);
      setTimeout(() => { this.frozen = false; }, 2700);
      return;
    }
    if (exploded) return; // everyone else gets the explosion effect from the 'fx' event
    if (id === this.profile.id) {
      if (settings.jumpscare !== false) {
        this.jumpscare.play(monster);
        this.audio.play('scream', { volume: 1.0 });
      }
      this.frozen = true;
      this.effects.shake = 1;
      if (this.ui.isOpen) this.ui.close();
      setTimeout(() => this.fade(0.6), 1700);
      setTimeout(() => { this.frozen = false; }, 2700);
    } else {
      const av = this.avatars.get(id);
      if (av && av.lv === this.lv) this.audio.play('scream', { pos: av.root.position, volume: 0.6, refDistance: 4 });
    }
  }

  async onKicked(k) {
    this.hud.bigText('KICKED', '#40ff80', 2600);
    this.hud.notify(`You were kicked from the lobby by ${k.by}. Reason: ${k.reason}`, 'danger');
    this.audio.play('hammer_hit', { volume: 0.8 });
    this.burstAt('green', this.controls.getHead(new THREE.Vector3()));
    await new Promise((r) => setTimeout(r, 1500));
    const r = await this.net.rpc('room:quick');
    if (r.ok) this.applyRoomState(r.state);
  }

  // ------------------------------------------------------------------ events + fx
  onEvent(e) {
    const def = { power_outage: 'Power Outage', boiler_failure: 'Boiler Failure', knocking: 'The Knocking', gary_revenge: "Gary's Revenge", fredrick_visit: "Fredrick's Visit", watcher: 'The Watcher', gary_disappearance: 'Gary Disappearance' };
    if (e.phase === 'start') {
      this.activeEvents.set(e.type, { name: def[e.type] || e.name });
      if (e.silent) { if (e.type === 'power_outage') this.outageTarget = 1; if (e.type === 'gary_revenge') this.engine.flicker = 0.5; return; }
      switch (e.type) {
        case 'power_outage':
          this.outageTarget = 1;
          this.audio.play('power_down', { volume: 0.9 });
          this.hud.notify('The power just went out...', 'danger');
          break;
        case 'boiler_failure':
          for (const em of this.effects.emitters) if (em.type === 'steam') em.boost = 2;
          this.hud.notify('Something groans deep beneath the house.', 'danger');
          this.boilerBangs = 6;
          break;
        case 'knocking':
          for (const at of e.data?.pattern || [0, 0.4, 0.8]) setTimeout(() => this.lv === 'surface' && this.audio.play('knock', { pos: new THREE.Vector3(0, 1.4, -11.7), volume: 1.0, refDistance: 4 }), at * 1000);
          break;
        case 'gary_revenge':
          this.engine.flicker = 0.5;
          this.audio.loop('revenge', 'music_box', { cat: 'music', volume: 0.8 });
          this.hud.bigText("GARY'S REVENGE", '#ff6a4a', 3000);
          this.hud.notify('Gary is somewhere he should not be. Do not look away...', 'danger');
          break;
        case 'gary_disappearance':
          this.hud.notify('Did something just move in the basement?', 'info');
          break;
        case 'fredrick_visit':
          this.hud.notify('Heavy hoofsteps outside the backyard door...', 'danger');
          break;
      }
    } else {
      this.activeEvents.delete(e.type);
      if (e.type === 'power_outage') { this.outageTarget = 0; this.engine.flicker = 0.8; setTimeout(() => (this.engine.flicker = this.activeEvents.has('gary_revenge') ? 0.5 : 0), 1500); }
      if (e.type === 'gary_revenge') { this.audio.stopLoop('revenge'); this.engine.flicker = 0; if (!e.silent) this.hud.notify("Gary's Revenge is over. For now.", 'info'); }
    }
  }

  avatarOrMe(id) {
    if (id === this.profile.id) {
      const h = this.controls.getHead(new THREE.Vector3());
      return { pos: h, me: true };
    }
    const av = this.avatars.get(id);
    return av ? { pos: new THREE.Vector3(av.cur.x, av.cur.y + av.cur.hh, av.cur.z), me: false, av } : null;
  }

  burstAt(kind, pos) {
    this.effects.burst(kind, pos);
  }

  onFx(fx) {
    if (this.owner.onFx(fx)) return;
    const who = fx.id != null ? this.avatarOrMe(fx.id) : null;
    const pos = who?.pos;
    const sameLevel = !who || who.me || who.av?.lv === this.lv;
    switch (fx.type) {
      case 'blaster':
        if (pos && sameLevel) { this.audio.play('zap', { pos, volume: 0.8, subtitle: false }); this.burstAt('gold', pos.clone().add(new THREE.Vector3(0, -0.3, 0))); }
        break;
      case 'coins':
        if (pos) {
          this.burstAt('coins', pos);
          this.effects.floatText('+100 COINS', pos.clone().add(new THREE.Vector3(0, 0.4, 0)));
          this.audio.play('coins', { pos, volume: 1.0, subtitle: false });
          if (who.me) this.hud.bigText('+100 COINS', '#ffd040');
        }
        break;
      case 'hammer_swing':
        if (pos && sameLevel) this.audio.play('whoosh', { pos, volume: 0.6, subtitle: false });
        break;
      case 'hammer_hit':
        if (pos) {
          this.burstAt('green', pos);
          this.audio.play('hammer_hit', { pos, volume: 1.0, subtitle: false });
          this.effects.floatText('KICKED!', pos.clone().add(new THREE.Vector3(0, 0.4, 0)), '#40ff80');
        }
        break;
      case 'bonk':
      case 'squeak':
        if (pos && sameLevel) { this.audio.play('squeak', { pos, volume: 0.8, subtitle: false }); if (fx.type === 'bonk') this.burstAt('white', pos); }
        break;
      case 'noise':
        if (fx.lv === this.lv) this.audio.play('horn', { pos: new THREE.Vector3(fx.x, LEVELS[fx.lv].floor + 1.4, fx.z), volume: 1, refDistance: 6 });
        break;
      case 'flash':
        if (pos && sameLevel) { this.burstAt('white', pos); this.audio.play('camera', { pos, volume: 0.8, subtitle: false }); this.flashTime = 0.12; }
        break;
      case 'ability': {
        if (!pos) break;
        const kinds = { invisible: 'purple', phantom: 'blue', victory: 'gold', blink: 'dark', shield: 'green' };
        this.burstAt(kinds[fx.ability] || 'white', pos);
        this.audio.play(fx.ability === 'victory' ? 'fanfare' : 'whoosh', { pos, volume: 0.8, subtitle: false });
        if (fx.ability === 'victory') { this.effects.floatText('VICTORY!', pos.clone().add(new THREE.Vector3(0, 0.6, 0)), '#ffd040'); setTimeout(() => this.burstAt('gold', pos), 400); }
        if (fx.ability === 'blink' && fx.from) this.burstAt('dark', new THREE.Vector3(fx.from[0], pos.y, fx.from[1]));
        if (who.me) this.hud.notify({ invisible: 'You are invisible for 8 seconds.', phantom: 'Phantom form for 10 seconds.', shield: 'Shield up for 10 seconds. Monsters cannot catch you.', blink: 'Blink!', victory: 'Victory!' }[fx.ability], 'level');
        break;
      }
      case 'shield_block':
        if (pos) { this.burstAt('green', pos); this.audio.play('hammer_hit', { pos, volume: 0.5, subtitle: false }); }
        break;
      case 'access_denied':
        if (pos && sameLevel) this.audio.play('denied', { pos, volume: 0.9 });
        if (who?.me) this.hud.bigText('ACCESS DENIED', '#ff4030');
        break;
      case 'keypad_ok':
        this.audio.play('unlock', { volume: 0.7, subtitle: false });
        break;
      case 'keypad_denied':
        this.audio.play('denied', { volume: 0.7 });
        break;
      case 'bookshelf':
        if (this.lv === 'surface') this.audio.play('creak', { pos: new THREE.Vector3(-16.5, 1.5, -2), volume: 1, refDistance: 4 });
        break;
      case 'vault_open':
        if (this.lv === 'surface') this.audio.play('vault', { pos: new THREE.Vector3(-13, 1.5, 8), volume: 1 });
        break;
      case 'hatch':
        if (this.lv === 'surface') this.audio.play('hatch', { pos: new THREE.Vector3(-4, 0.3, 8), volume: 0.8, subtitle: false });
        break;
      case 'door_rattle':
        if (this.lv === 'surface') { this.audio.play('door_rattle', { pos: new THREE.Vector3(0, 1.2, -11.8), volume: 0.9 }); const d = this.level.doors.get(fx.id); if (d) d.rattle = 0.6; }
        break;
      case 'swing':
        if (this.lv === 'surface') this.audio.play('swing_creak', { pos: new THREE.Vector3(-16, 1.5, 30), volume: 0.9 });
        break;
      case 'tv':
        if (this.lv === 'surface') this.audio.play('tv_static', { pos: new THREE.Vector3(4, 1, 1.4), volume: 0.6, subtitle: false });
        this.tvBurst = 2;
        break;
      case 'boiler_bang':
        if (this.lv === 'basement') this.audio.play('boiler_bang', { pos: new THREE.Vector3(12.5, -4.5, 4), volume: 1, refDistance: 5 });
        break;
      case 'fredrick_wake':
        if (this.lv === 'surface') { this.audio.play('growl', { pos: new THREE.Vector3(fx.x, 0.5, fx.z), volume: 1, refDistance: 6 }); this.hud.notify('Something crawls out from under the trampoline...', 'danger'); }
        break;
      case 'fredrick_growl':
      case 'fredrick_chase':
      case 'fredrick_spawn':
        if (this.lv === 'surface') this.audio.play('growl', { pos: new THREE.Vector3(fx.x, 1.8, fx.z), volume: 1, refDistance: 6 });
        if (fx.type === 'fredrick_chase' && fx.id === this.profile.id) this.hud.bigText('RUN!', '#ff4030', 1500);
        break;
      case 'fredrick_flinch':
        if (this.lv === 'surface') this.audio.play('growl', { pos: new THREE.Vector3(fx.x, 1.8, fx.z), volume: 0.9, rate: 1.4, refDistance: 6 });
        break;
      case 'watcher_appear':
        if (fx.lv === this.lv) this.audio.play('watcher_drone', { pos: new THREE.Vector3(fx.x, LEVELS[fx.lv].floor + 2.5, fx.z), volume: 0.5, refDistance: 8 });
        break;
      case 'watcher_vanish':
        break;
      case 'watcher_steps':
        if (fx.id === this.profile.id) this.startWatcherSteps();
        break;
    }
  }

  // Footsteps behind you that stop the moment you turn around.
  startWatcherSteps() {
    const yaw0 = this.controls.cameraYaw();
    const head = this.controls.getHead(new THREE.Vector3());
    const back = new THREE.Vector3(Math.sin(yaw0) * 3, 0, Math.cos(yaw0) * 3);
    const snd = this.audio.play('watcher_steps', { pos: head.clone().add(back), volume: 0.9, refDistance: 2 });
    if (!snd) return;
    const check = setInterval(() => {
      let d = this.controls.cameraYaw() - yaw0;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 1.6) { try { snd.stop(); } catch {} clearInterval(check); }
    }, 100);
    setTimeout(() => clearInterval(check), 3500);
  }

  // ------------------------------------------------------------------ interaction
  interactables() {
    const out = [];
    const found = new Set(this.profile?.collectibles || []);
    for (const it of INTERACTABLES) {
      if (it.lv !== this.lv) continue;
      if (it.kind === 'collectible' && found.has(it.col)) continue;
      out.push(it);
    }
    const mine = new Set(this.profile?.trinkets || []);
    for (const i of this.trinkets) {
      const [lv, x, z] = TRINKET_SPOTS[i];
      if (lv !== this.lv || mine.has(i)) continue;
      out.push({ id: 'trinket:' + i, kind: 'trinket', lv, x, y: 0.12, z, r: 1.6, label: 'Shiny trinket' });
    }
    return out;
  }

  updateTarget() {
    if (this.ui.isOpen || !this.started) { this.target = null; this.hud.prompt = ''; return; }
    let origin, dir;
    const vr = this.controls.vr;
    const rc = vr ? this.controls.rightCtrl() : null;
    if (rc) {
      origin = rc.ray.getWorldPosition(new THREE.Vector3());
      dir = new THREE.Vector3(0, 0, -1).applyQuaternion(rc.ray.getWorldQuaternion(new THREE.Quaternion()));
    } else {
      origin = this.controls.getHead(new THREE.Vector3());
      dir = this.controls.viewDir(new THREE.Vector3());
    }
    this.target = this.controls.findTarget(origin, dir, { maxAngle: vr ? 14 : 22 });
    const t = this.target;
    if (this.held) this.hud.prompt = vr ? 'Release grip to drop' : this.controls.mobile ? 'Tap E or DROP to drop' : '[E] / [G] Drop';
    else if (t) {
      const verb = t.type === 'grab' ? '' : (VERB[t.it.kind] || 'Use') + ' ';
      this.hud.prompt = `${vr ? '[Trigger]' : this.controls.mobile ? 'Tap E:' : '[E]'} ${verb}${t.label}`;
    } else this.hud.prompt = '';
  }

  async interact() {
    if (this.held) return this.dropHeld();
    const t = this.target;
    if (!t) return;
    if (t.type === 'grab') return this.grab(t.id);
    const res = await this.net.rpc('interact', { id: t.it.id });
    this.handleInteract(t.it, res);
  }

  handleInteract(it, res) {
    if (!res.ok) {
      if (res.error === 'ACCESS DENIED') this.hud.bigText('ACCESS DENIED', '#ff4030');
      else this.hud.notify(res.error, 'danger');
      return;
    }
    if (res.message) this.hud.notify(res.message, res.collected || res.trinket != null ? 'coins' : 'info');
    if (res.collected || res.trinket != null) { this.audio.play('coin', { volume: 0.8, subtitle: false }); this.burstAt('coins', new THREE.Vector3(it.x, LEVELS[it.lv].floor + (it.y || 0.2) + 0.2, it.z)); }
    switch (res.ui) {
      case 'computer': return this.openMenu('play', 'OLD COMPUTER');
      case 'shop': return this.openShop(res.item);
      case 'wardrobe': return this.openMenu('inventory', 'FITTING ROOM');
      case 'leaderboard': return this.openMenu('leaderboard', 'LEADERBOARD');
      case 'staff': return this.openUI(new StaffScreen(this));
      case 'keypad': return this.openUI(new KeypadScreen(this, res.id, res.digits, it.label));
      case 'note': return this.openUI(noteScreen(res.note));
      case 'drawing': return this.openUI(drawingScreen(res.drawing));
      case 'clock': return this.openUI(new ClockScreen(this));
      case 'monitors': return this.openUI(new MonitorScreen(this));
      case 'map': return this.openUI(new MonitorScreen(this, 'PROPERTY MAP'));
      case 'ownermenu': return this.owner.openFromConsole();
    }
  }

  async grab(id) {
    const r = await this.net.rpc('grab', { id });
    if (r.ok) { this.held = id; this.audio.play('click', { volume: 0.4, subtitle: false }); }
    else this.hud.notify(r.error, 'danger');
  }

  async dropHeld(at = null) {
    if (!this.held) return;
    const id = this.held;
    this.held = null;
    let p = at;
    if (!p) {
      const head = this.controls.getHead(new THREE.Vector3());
      const d = this.controls.viewDir(new THREE.Vector3());
      d.y = 0; d.normalize();
      p = head.addScaledVector(d, 0.9);
      const [cx, cz] = this.controls.collide(p.x, p.z, 0.1);
      p.x = cx; p.z = cz;
    }
    await this.net.rpc('drop', { id, x: p.x, z: p.z });
  }

  vrTrigger(c) {
    if (this.ui.isOpen) return;
    if (this.owner.vrTrigger(c)) return; // Fredrick: grip + trigger = explode
    const origin = c.ray.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.ray.getWorldQuaternion(new THREE.Quaternion()));
    const t = this.controls.findTarget(origin, dir, { maxAngle: 14 });
    if (t && t.type === 'interact') {
      this.net.rpc('interact', { id: t.it.id }).then((res) => this.handleInteract(t.it, res));
      return;
    }
    if (c.side === 'right') this.useTool(c);
  }

  vrGrab(c) {
    if (this.owner.vrGrip(c)) return; // Fredrick: grab a player instead of an object
    const hand = this.controls.handPos(c);
    let best = null, bd = 0.45;
    for (const pr of Object.values(this.props)) {
      if (pr.lv !== this.lv || pr.holder != null) continue;
      const d = hand.distanceTo(new THREE.Vector3(pr.x, LEVELS[pr.lv].floor + pr.y + 0.1, pr.z));
      if (d < bd) { bd = d; best = pr; }
    }
    if (!best) {
      const origin = c.ray.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.ray.getWorldQuaternion(new THREE.Quaternion()));
      const t = this.controls.findTarget(origin, dir, { maxAngle: 10 });
      if (t?.type === 'grab') best = this.props[t.id];
      else if (t?.type === 'interact' && ['door', 'redbook', 'lever', 'cabinet', 'hatch'].includes(t.it.kind)) {
        // physical hand interaction: grabbing handles, books and levers
        if (hand.distanceTo(new THREE.Vector3(t.it.x, LEVELS[this.lv].floor + t.it.y, t.it.z)) < 0.8) {
          this.net.rpc('interact', { id: t.it.id }).then((res) => this.handleInteract(t.it, res));
          return;
        }
      }
    }
    if (best) { c.holding = best.id; this.grab(best.id); }
  }

  vrRelease(c) {
    if (this.owner.vrGripRelease(c)) return;
    if (!c.holding) return;
    const p = this.controls.handPos(c);
    const [cx, cz] = this.controls.collide(p.x, p.z, 0.1);
    c.holding = null;
    this.dropHeld(new THREE.Vector3(cx, p.y, cz));
  }

  vrSwing(c) {
    const tool = this.profile.equipped.tool;
    if (!['staff_kick_hammer', 'staff_hammer_skin', 'toy_hammer'].includes(tool)) return;
    if ((this.swingCd || 0) > performance.now()) return;
    if (c.blockedT > 0.5) return; // no hitting people through a wall
    const hand = this.controls.handPos(c);
    for (const [id, av] of this.avatars) {
      if (av.lv !== this.lv) continue;
      const body = new THREE.Vector3(av.cur.x, av.cur.y + av.cur.hh * 0.7, av.cur.z);
      if (hand.distanceTo(body) < 0.75) {
        this.swingCd = performance.now() + 900;
        this.net.rpc('tool', { tool, target: id }).then((r) => { if (r.message) this.hud.notify(r.message); if (!r.ok) this.hud.notify(r.error, 'danger'); });
        return;
      }
    }
  }

  ownedTools() {
    const p = this.profile;
    return p.inventory.filter((id) => ITEM_MAP[id]?.slot === 'tool' && (!ITEM_MAP[id].minRole || rank(p.role) >= rank(ITEM_MAP[id].minRole)));
  }

  cycleTool(dir) {
    const tools = this.ownedTools();
    if (!tools.length) return;
    const i = tools.indexOf(this.profile.equipped.tool);
    const next = tools[(i + dir + tools.length) % tools.length];
    this.net.rpc('inv:equip', { itemId: next }).then((r) => { if (r.ok) this.hud.notify(`Equipped: ${ITEM_MAP[next].name}`); });
    this.lightOn = false;
  }

  selectToolIndex(i) {
    const tools = this.ownedTools();
    if (tools[i]) this.net.rpc('inv:equip', { itemId: tools[i] }).then((r) => { if (r.ok) this.hud.notify(`Equipped: ${ITEM_MAP[tools[i]].name}`); });
    this.lightOn = false;
  }

  toolHint() {
    const t = this.profile.equipped.tool;
    const vr = this.controls.vr;
    const click = vr ? 'Trigger' : this.controls.mobile ? 'USE' : 'Click';
    return {
      flashlight: `${click}: toggle light (blinds Fredrick)`, lantern: `${click}: toggle lantern`, glow_stick: `${click}: toggle glow`,
      gold_blaster: `${click}: shoot a player (+100 coins for them)`, staff_kick_hammer: vr ? 'Swing at a player to kick' : `${click} on a player to kick`, staff_hammer_skin: vr ? 'Swing at a player to kick' : `${click} on a player to kick`,
      toy_hammer: `${click}: bonk!`, noise_maker: `${click}: honk (lures Fredrick)`, camera: `${click}: take a photo`, ghost_detector: 'Beeps near Gary and the Watcher', monster_radar: 'Shows monsters on your floor',
    }[t] || '';
  }

  async useTool(ctrl = null) {
    if (this.owner.onPrimary(ctrl)) return;
    const tool = this.profile.equipped.tool;
    if (!tool) return this.hud.notify('No tool equipped. Open the menu → Inventory.', 'info');
    if (['flashlight', 'lantern', 'glow_stick'].includes(tool)) {
      this.lightOn = !this.lightOn;
      this.audio.play('click', { volume: 0.5, subtitle: false });
      this.sendPose();
      return;
    }
    if (['ghost_detector', 'monster_radar'].includes(tool)) return;
    let target = null;
    if (['gold_blaster', 'staff_kick_hammer', 'staff_hammer_skin', 'toy_hammer'].includes(tool)) {
      let origin, dir;
      if (ctrl) {
        origin = ctrl.ray.getWorldPosition(new THREE.Vector3());
        dir = new THREE.Vector3(0, 0, -1).applyQuaternion(ctrl.ray.getWorldQuaternion(new THREE.Quaternion()));
      } else {
        origin = this.controls.getHead(new THREE.Vector3());
        dir = this.controls.viewDir(new THREE.Vector3());
      }
      const blaster = tool === 'gold_blaster';
      const t = this.controls.findTarget(origin, dir, { players: true, maxAngle: blaster ? 8 : 35, range: blaster ? 26 : 3.4 });
      target = t?.id ?? null;
    }
    const r = await this.net.rpc('tool', { tool, target });
    if (!r.ok) this.hud.notify(r.error, 'danger');
    else if (r.message) this.hud.notify(r.message, 'coins');
  }

  async useAbility() {
    if (!this.profile.equipped.armor) return this.hud.notify('Equip a vault armor set to use abilities.', 'info');
    const r = await this.net.rpc('ability');
    if (r.ok) this.abilityReadyAt = Date.now() + r.cooldown * 1000;
    else this.hud.notify(r.error, 'danger');
  }

  abilityCooldownLeft() {
    return Math.max(0, (this.abilityReadyAt - Date.now()) / 1000);
  }

  // Turn voice chat back on when you start playing, if you had it on last time.
  autoVoice() {
    if (settings.voiceChat && !this.voice.enabled) this.voice.setEnabled(true);
    else if (!settings.voiceChat && !this.voiceHinted) {
      this.voiceHinted = true;
      setTimeout(() => this.hud.notify(this.controls.vr ? 'Voice chat and the voice changer: Menu (X or Y) → Voice.' : this.controls.mobile ? 'Tap VOICE for voice chat and the voice changer.' : 'Press V for voice chat and the voice changer.', 'info'), 4000);
    }
  }

  toggleMic() {
    if (!this.voice.enabled) return this.hud.notify(this.controls.vr ? 'Voice chat is off. Turn it on in Menu → Voice.' : this.controls.mobile ? 'Voice chat is off. Tap VOICE to turn it on.' : 'Voice chat is off. Press V to turn it on.', 'info');
    this.voice.setMicMuted(!this.voice.muted);
    this.hud.notify(this.voice.muted ? 'Microphone muted' : 'Microphone on', 'info');
  }

  refreshLocalTool() {
    const id = this.profile?.equipped?.tool;
    this.viewTool.clear();
    const rc = this.controls?.ctrl.find((c) => c.toolSlot);
    rc?.toolSlot.clear();
    // the Owner's weapon, TP gun or claws replace the normal tool while they are active
    const override = this.owner?.toolOverride();
    if (!id && !override) return;
    const make = override || (() => buildItemModel(id));
    const m = make();
    if (m && !m.gloves) {
      // desktop: your own right hand holds the tool, mounted exactly like the VR hand mount
      if (!this.viewHand) {
        this.viewHand = makeHand('right');
        this.viewSlot = new THREE.Group();
        this.viewSlot.rotation.x = -0.6;
        this.viewSlot.position.set(0, 0, -0.02);
        this.viewHand.add(this.viewSlot);
        this.refreshLocalGloves();
      }
      this.viewSlot.clear();
      this.viewSlot.add(m);
      if (m.userData.openHand) {
        // shapeshifter claw hand: raised with the fingers spread so you can see the claws
        this.viewHand.rotation.set(1.3, 0.35, -0.25);
        this.viewHand.userData.setCurl(0.3, 0.2);
      } else {
        this.viewHand.rotation.set(0.6 + 0.15, 0.1, 0);
        this.viewHand.userData.setCurl(0.95, 0.65);
      }
      this.viewTool.add(this.viewHand);
      if (rc) rc.toolSlot.add(make());
      this.owner?.applyShapeLocal();
    }
  }

  refreshLocalGloves() {
    const id = this.profile?.equipped?.hands;
    const hands = (this.controls?.ctrl || []).map((c) => c.hand).filter(Boolean);
    if (this.viewHand) hands.push(this.viewHand);
    for (const hand of hands) {
      hand.userData.setGlove(null);
      const m = id && buildItemModel(id);
      if (m?.gloves) m.gloves(hand);
    }
  }

  previewItem(id) {
    if (this.preview) this.preview.removeFromParent();
    const m = buildDisplayModel(id, 0.35);
    if (!m) return;
    this.preview = m;
    this.previewUntil = performance.now() + 5000;
    if (this.controls.vr) {
      const head = this.controls.getHead(new THREE.Vector3());
      const d = this.controls.viewDir(new THREE.Vector3()); d.y = 0; d.normalize();
      m.position.copy(head).addScaledVector(d, 0.55).add(new THREE.Vector3(0.35, -0.15, 0));
      this.engine.scene.add(m);
    } else {
      this.ui.close();
      m.position.set(0, -0.02, -0.7);
      this.engine.camera.add(m);
    }
    this.hud.notify(`Previewing ${ITEM_MAP[id]?.name}`, 'info');
  }

  // ------------------------------------------------------------------ UI
  bindPanelDom() {
    const c = this.ui.canvas;
    const map = (e) => {
      const r = c.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
    };
    c.addEventListener('mousemove', (e) => { const [x, y] = map(e); this.ui.pointerMove(x, y); });
    c.addEventListener('mousedown', (e) => { e.stopPropagation(); const [x, y] = map(e); this.ui.click(x, y); });
    c.addEventListener('wheel', (e) => { const [x, y] = map(e); this.ui.wheel(x, y, e.deltaY * 0.6); e.preventDefault(); }, { passive: false });
    // touch: tap to press, drag up and down to scroll lists
    let tt = null;
    c.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      tt = { id: t.identifier, x: t.clientX, y: t.clientY, ly: t.clientY };
      const [x, y] = map(t);
      this.ui.pointerMove(x, y);
      e.preventDefault();
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      const t = [...e.changedTouches].find((x) => x.identifier === tt?.id);
      if (!t) return;
      const dy = t.clientY - tt.ly;
      tt.ly = t.clientY;
      if (Math.abs(t.clientY - tt.y) > 10) {
        const [x, y] = map({ clientX: tt.x, clientY: tt.y });
        this.ui.wheel(x, y, -dy * (c.height / c.getBoundingClientRect().height));
        this.ui.refresh();
      }
      e.preventDefault();
    }, { passive: false });
    c.addEventListener('touchend', (e) => {
      const t = [...e.changedTouches].find((x) => x.identifier === tt?.id);
      if (t && Math.hypot(t.clientX - tt.x, t.clientY - tt.y) < 12) { const [x, y] = map(t); this.ui.click(x, y); }
      tt = null;
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('resize', () => { if (this.ui.isOpen && !this.controls.vr) this.fitPanel(); });
  }

  openUI(screen) {
    const vr = this.controls.vr;
    this.ui.vr = vr;
    this.ui.touch = this.controls.mobile && !vr;
    this.ui.keyboard = vr;
    this.touch?.reset();
    this.ui.open(screen);
    if (vr) {
      const head = this.controls.getHead(new THREE.Vector3());
      const d = this.controls.viewDir(new THREE.Vector3()); d.y = 0; d.normalize();
      this.ui.mesh.position.copy(head).addScaledVector(d, 1.05);
      this.ui.mesh.position.y = head.y - 0.1;
      this.ui.mesh.lookAt(head.x, this.ui.mesh.position.y, head.z);
      this.ui.mesh.visible = true;
    } else {
      document.body.appendChild(this.ui.canvas);
      this.fitPanel();
      this.controls.unlock();
    }
  }

  fitPanel() {
    // phones use every pixel of the screen for menus
    const m = this.controls.mobile ? 1 : 0.96, mh = this.controls.mobile ? 1 : 0.94;
    const s = Math.min(window.innerWidth * m / 1280, window.innerHeight * mh / 800, 1.2);
    this.ui.canvas.style.width = `${1280 * s}px`;
    this.ui.canvas.style.height = `${800 * s}px`;
  }

  openMenu(tab = 'play', title = 'MENU') {
    this.openUI(new MenuScreen(this, tab, title));
  }

  // The shop menu, optionally jumping straight to one item (from a display in the shop).
  openShop(itemId = null) {
    const s = new MenuScreen(this, 'shop', 'PROVISIONS  ·  for the night shift');
    const it = itemId && ITEM_MAP[itemId];
    if (it) {
      s.shopCat = it.minRole ? 'staff' : it.slot;
      s.selected = it.id;
      s.focusItem = it.id;
    }
    this.openUI(s);
    if (it && this.controls.vr) this.previewItem(it.id);
  }

  onUiClosed() {
    this.ui.mesh.visible = false;
    this.ui.canvas.remove();
    if (this.started && !this.controls.vr && !this.owner?.menuOpen) this.controls.lock();
  }

  uiRayHit(ray) {
    if (!this.ui.mesh.visible) return null;
    this.raycaster = this.raycaster || new THREE.Raycaster();
    const o = ray.getWorldPosition(new THREE.Vector3());
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(ray.getWorldQuaternion(new THREE.Quaternion()));
    this.raycaster.set(o, d);
    const hit = this.raycaster.intersectObject(this.ui.mesh, false)[0];
    return hit || null;
  }

  onSettingsChanged(k) {
    if (['master', 'music', 'sfx'].includes(k)) this.audio.applyVolumes();
    if (k === 'voice') this.voice.applyVolumes();
    if (k === 'brightness') this.engine.setBrightness(settings.brightness);
  }

  async logout() {
    await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
    try { sessionStorage.removeItem('ff.room'); } catch {}
    location.reload();
  }

  onXR(on) {
    this.ui.close();
    this.owner?.closeMenu();
    this.touch?.show(false);
    this.hud.vrMesh.visible = on;
    this.viewTool.visible = !on;
    if (on) {
      this.engine.camera.position.set(0, 0, 0);
      this.engine.camera.rotation.set(0, 0, 0);
      this.engine.rig.rotation.y = this.controls.yaw;
      this.started = true;
      document.getElementById('start')?.classList.add('hidden');
      this.audio.resume();
    } else {
      this.engine.rig.rotation.y = 0;
      this.controls.yaw = this.controls.cameraYaw();
      this.engine.resize();
      document.getElementById('start')?.classList.remove('hidden');
      this.started = false;
    }
  }

  fade(sec = 0.3) {
    const el = document.getElementById('fade');
    if (el) { el.style.opacity = '1'; setTimeout(() => (el.style.opacity = '0'), sec * 1000); }
    this.vrFade = sec;
  }

  // ------------------------------------------------------------------ visuals helpers
  rebuildPickups() {
    if (!this.pickups) return;
    this.pickups.clear();
    const found = new Set(this.profile?.collectibles || []);
    const floor = LEVELS[this.lv].floor;
    const relic = (color) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), colorMat(color, { metalness: 0.7, roughness: 0.3 }));
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.add(m, glow);
      g.userData.spin = true;
      return g;
    };
    for (const c of COLLECTIBLES) {
      if (c.lv !== this.lv || found.has(c.id)) continue;
      const g = relic(0xffc040);
      g.position.set(c.x, floor + c.y + 0.08, c.z);
      this.pickups.add(g);
    }
    const mine = new Set(this.profile?.trinkets || []);
    for (const i of this.trinkets) {
      const [lv, x, z] = TRINKET_SPOTS[i];
      if (lv !== this.lv || mine.has(i)) continue;
      const g = relic(0x80d0ff);
      g.scale.setScalar(0.7);
      g.position.set(x, floor + 0.12, z);
      this.pickups.add(g);
    }
  }

  propModel(type) {
    const g = new THREE.Group();
    const add = (geo, c, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, colorMat(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    switch (type) {
      case 'teddy': add(new THREE.SphereGeometry(0.11, 10, 8), 0x7a5232, 0, 0.11); add(new THREE.SphereGeometry(0.08, 10, 8), 0x7a5232, 0, 0.27); add(new THREE.SphereGeometry(0.03, 6, 5), 0x7a5232, -0.06, 0.34); add(new THREE.SphereGeometry(0.03, 6, 5), 0x7a5232, 0.06, 0.34); break;
      case 'ball': add(new THREE.SphereGeometry(0.14, 14, 10), 0xb02a20, 0, 0); break;
      case 'duck': add(new THREE.SphereGeometry(0.06, 10, 8), 0xe8c020, 0, 0.05); add(new THREE.SphereGeometry(0.04, 10, 8), 0xe8c020, 0.04, 0.11); add(new THREE.ConeGeometry(0.015, 0.04, 6), 0xe06010, 0.08, 0.11).rotation.z = -Math.PI / 2; break;
      case 'toy_car': add(new THREE.BoxGeometry(0.22, 0.07, 0.11), 0x2050a0, 0, 0.05); add(new THREE.BoxGeometry(0.11, 0.05, 0.1), 0x2050a0, -0.02, 0.1); break;
      case 'doll': add(new THREE.CylinderGeometry(0.05, 0.08, 0.22, 8), 0x8a3050, 0, 0.11); add(new THREE.SphereGeometry(0.06, 10, 8), 0xe8d8c8, 0, 0.28); break;
      case 'bucket': add(new THREE.CylinderGeometry(0.15, 0.12, 0.28, 12, 1, true), 0x6a6a6a, 0, 0.14).material.side = THREE.DoubleSide; break;
      case 'skull': add(new THREE.SphereGeometry(0.1, 10, 8), 0xd8d0b8, 0, 0.1); add(new THREE.ConeGeometry(0.025, 0.14, 6), 0x4a3a2a, -0.07, 0.2).rotation.z = 0.6; add(new THREE.ConeGeometry(0.025, 0.14, 6), 0x4a3a2a, 0.07, 0.2).rotation.z = -0.6; break;
      default: add(new THREE.BoxGeometry(0.1, 0.1, 0.1), 0x888888, 0, 0.05);
    }
    return g;
  }

  updateProps(dt) {
    const me = this.profile.id;
    for (const pr of Object.values(this.props)) {
      let m = this.propModels.get(pr.id);
      if (!m) { m = this.propModel(pr.type); this.propModels.set(pr.id, m); this.engine.scene.add(m); }
      if (pr.holder === me) {
        m.visible = true;
        const rc = this.controls.vr ? this.controls.ctrl.find((c) => c.holding === pr.id) || this.controls.rightCtrl() : null;
        if (rc) { this.controls.handPos(rc, m.position); m.position.y -= 0.08; }
        else {
          const head = this.controls.getHead(new THREE.Vector3());
          const d = this.controls.viewDir(new THREE.Vector3());
          m.position.copy(head).addScaledVector(d, 0.55).add(new THREE.Vector3(0, -0.25, 0));
        }
      } else if (pr.holder != null) {
        const av = this.avatars.get(pr.holder);
        m.visible = !!av && av.lv === this.lv;
        if (av) av.handR.getWorldPosition(m.position);
      } else {
        m.visible = pr.lv === this.lv;
        m.position.lerp(new THREE.Vector3(pr.x, LEVELS[pr.lv].floor + pr.y, pr.z), 1 - Math.exp(-dt * 12));
      }
    }
  }

  drawLeaderboard(rows) {
    for (const L of Object.values(this.levels)) for (const b of L.refs.leaderboards) {
      const c = b.userData.canvas, ctx = c.getContext('2d');
      ctx.fillStyle = '#1a120c';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#e8d8b0';
      ctx.font = 'bold 54px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('LEADERBOARD', c.width / 2, 66);
      ctx.font = 'bold 22px Georgia';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#a8977a';
      ctx.fillText('RANK   PLAYER', 50, 112); ctx.fillText('LEVEL', 620, 112); ctx.fillText('ID', 740, 112); ctx.fillText('ROLE', 850, 112);
      rows.slice(0, 12).forEach((r, i) => {
        const y = 150 + i * 36;
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)';
        ctx.fillRect(40, y - 26, 944, 34);
        ctx.font = 'bold 24px Georgia';
        ctx.fillStyle = r.rank <= 3 ? '#ffd060' : '#c9bea6';
        ctx.fillText('#' + r.rank, 50, y);
        ctx.fillStyle = r.role !== 'PLAYER' ? ROLE_COLORS[r.role] : '#efe6d2';
        ctx.fillText(r.name.slice(0, 22), 140, y);
        ctx.fillStyle = '#efe6d2';
        ctx.fillText(String(r.level), 630, y);
        ctx.fillText(String(r.id), 740, y);
        ctx.fillStyle = ROLE_COLORS[r.role];
        ctx.font = 'bold 20px Arial';
        ctx.fillText(r.role, 850, y);
      });
      ctx.fillStyle = '#8f7f64';
      ctx.font = 'italic 22px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('Interact with the board to see every player and REPORT anyone breaking the rules.', c.width / 2, 585);
      b.userData.tex.needsUpdate = true;
    }
  }

  async refreshLeaderboard() {
    const r = await this.net.rpc('leaderboard:get');
    if (r.ok) this.drawLeaderboard(r.rows);
  }

  ghostLevel() {
    const head = this.controls.getHead(new THREE.Vector3());
    let best = 0;
    const g = this.snapshot?.g;
    if (g?.s && g.lv === this.lv) best = Math.max(best, 1 - Math.min(20, Math.hypot(g.x - head.x, g.z - head.z)) / 20);
    const w = this.snapshot?.w;
    if (w?.v && w.lv === this.lv) best = Math.max(best, 1 - Math.min(30, Math.hypot(w.x - head.x, w.z - head.z)) / 30);
    return best;
  }

  radarBlips() {
    const s = this.snapshot;
    if (!s) return [];
    const head = this.controls.getHead(new THREE.Vector3());
    const yaw = this.controls.cameraYaw();
    const out = [];
    const add = (x, z, color) => {
      const dx = x - head.x, dz = z - head.z;
      const fwd = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
      const right = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
      out.push({ angle: Math.atan2(right, fwd), dist: Math.hypot(dx, dz), color });
    };
    if (s.g?.s && s.g.lv === this.lv) add(s.g.x, s.g.z, '#ffb040');
    if (fredOut(s.f) && (s.f.lv || 'surface') === this.lv) add(s.f.x, s.f.z, '#ff4030');
    if (s.w?.v && s.w.lv === this.lv) add(s.w.x, s.w.z, '#ffffff');
    return out;
  }

  footstep() {
    const head = this.controls.getHead(new THREE.Vector3());
    const z = zoneAt(this.lv, head.x, head.z);
    const name = z?.outdoor ? 'step_grass' : this.lv === 'surface' && z?.id !== 'staff_room' && z?.id !== 'vault_room' ? 'step_wood' : 'step_concrete';
    this.audio.play(name, { volume: 0.35, rate: 0.9 + Math.random() * 0.2, subtitle: false });
    if (name === 'step_wood' && Math.random() < 0.06) this.audio.play('creak', { pos: head.clone().add(new THREE.Vector3(0, -1.4, 0)), volume: 0.4, refDistance: 2 });
  }

  updateAmbience(force = false) {
    if (!this.audio || this.audio.ctx.state !== 'running') return;
    const head = this.controls?.getHead(new THREE.Vector3()) || new THREE.Vector3();
    const z = zoneAt(this.lv, head.x, head.z);
    const outdoor = !!z?.outdoor;
    this.audio.loop('drone', 'drone', { volume: 0.28 });
    this.audio.loop('music', 'music', { cat: 'music', volume: 0.32 });
    this.audio.loop('wind', 'wind', { volume: 0.2 });
    this.audio.setLoopVolume('wind', this.lv === 'surface' ? (outdoor ? 0.75 : 0.2) : 0.04);
    this.audio.setLoopVolume('drone', this.lv === 'surface' ? 0.22 : 0.38);
    if (this.lv === 'basement') {
      if (!this.boilerAnchor) { this.boilerAnchor = new THREE.Object3D(); this.boilerAnchor.position.set(12.5, -4.5, 4); this.engine.scene.add(this.boilerAnchor); }
      this.audio.loop('boiler', 'boiler_loop', { follow: this.boilerAnchor, volume: 0.9, refDistance: 3 });
    } else this.audio.stopLoop('boiler');
  }

  randomAmbient() {
    const head = this.controls.getHead(new THREE.Vector3());
    const a = Math.random() * Math.PI * 2, d = 3 + Math.random() * 6;
    const pos = head.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
    const z = zoneAt(this.lv, head.x, head.z);
    if (this.lv === 'surface' && !z?.outdoor) this.audio.play(Math.random() < 0.7 ? 'creak' : 'distant', { pos, volume: 0.6, refDistance: 2 });
    else if (z?.outdoor) this.audio.play('distant', { pos: pos.multiplyScalar(1), volume: 0.5, refDistance: 4 });
    else this.audio.play(Math.random() < 0.5 ? 'creak' : 'distant', { pos, volume: 0.5, refDistance: 2 });
  }

  // ------------------------------------------------------------------ main loop
  // Fitting room "mirrors": a double of you stands in the booth wearing whatever you have
  // equipped, so you can see your outfit. It mostly copies you. Mostly.
  updateMirrors(dt, t) {
    const booths = [[8.8, -11.6], [10.15, -11.6]];
    if (!this.mirrors) this.mirrors = booths.map(([x, z]) => ({ x, z, av: null, key: '' }));
    const head = this.controls.getHead(new THREE.Vector3());
    const floor = LEVELS[this.lv].floor;
    const eq = this.profile?.equipped || {};
    const key = JSON.stringify(eq);
    for (const m of this.mirrors) {
      const d = Math.hypot(head.x - m.x, head.z - m.z);
      const want = this.lv === 'surface' && d < 3.4 && head.z > m.z + 0.3 && this.level?.shopGroup?.visible;
      if (!want) { if (m.av) m.av.root.visible = false; continue; }
      if (!m.av) {
        m.av = new Avatar({ id: this.profile.id, name: '', level: 1, equipped: { ...eq } });
        m.av.root.remove(m.av.tag);
        this.engine.scene.add(m.av.root);
        m.key = key;
      }
      if (m.key !== key) { m.av.setEquipped({ ...eq }); m.key = key; }
      m.av.root.visible = true;
      let yaw = Math.atan2(-(head.x - m.x), -(head.z - m.z));
      if (Math.sin(t * 0.21) > 0.993) yaw += 0.7; // every so often it looks somewhere else
      m.av.setTarget({ x: m.x + Math.max(-0.25, Math.min(0.25, (head.x - m.x) * 0.5)), z: m.z, y: floor, hh: Math.max(0.6, Math.min(1.9, head.y - floor)), yaw, pitch: -this.controls.cameraPitch() * 0.6, flags: 0, lh: null, rh: null });
      m.av.update(dt, t);
    }
  }

  sendPose(tp = false) {
    const c = this.controls;
    const head = c.getHead(new THREE.Vector3());
    const floor = LEVELS[this.lv].floor;
    const pose = { x: head.x, z: head.z, hh: Math.max(0.5, head.y - floor - c.fy), yaw: c.cameraYaw(), pitch: c.cameraPitch(), vr: c.vr, fl: this.lightOn, s: this.seq, tp };
    if (c.fy > 0) pose.fy = c.fy;
    if (c.vr) {
      const hand = (ctrl) => {
        if (!ctrl) return null;
        const p = c.handPos(ctrl);
        const q = ctrl.anchor.getWorldQuaternion(new THREE.Quaternion());
        const curl = ctrl.curl || [0, 0];
        return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, curl[0], curl[1]];
      };
      pose.lh = hand(c.leftCtrl());
      pose.rh = hand(c.rightCtrl());
    }
    this.net.pose(pose);
  }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const eng = this.engine;
    this.controls.update(dt);
    this.updateTarget();
    this.poseTimer -= dt;
    if (this.poseTimer <= 0 && this.room) { this.poseTimer = 1 / 15; this.sendPose(); }
    const head = this.controls.getHead(new THREE.Vector3());
    for (const av of this.avatars.values()) {
      av.update(dt, t);
      if (av.lv !== this.lv) av.root.visible = false;
    }
    this.updateMonsters(dt, t);
    this.owner.update(dt, t);
    this.voice.update(dt);
    this.touch?.update(dt);
    this.updateProps(dt);
    this.level?.update(dt, t);
    { const hp = this.controls.getHead(new THREE.Vector3()); this.level?.cull(hp.x, hp.z); }
    if (this.started) this.updateMirrors(dt, t);
    this.effects.update(dt, head);
    this.jumpscare.update(dt);
    // lighting
    eng.outage = lerp(eng.outage, this.outageTarget, dt * (this.outageTarget > eng.outage ? 6 : 1.5));
    eng.updateLights(dt, t, this.lv, head);
    const tool = this.profile?.equipped?.tool;
    const lightTool = this.lightOn && ['flashlight', 'lantern', 'glow_stick'].includes(tool) ? tool : null;
    const rc = this.controls.vr ? this.controls.rightCtrl() : null;
    const lightPos = rc ? this.controls.handPos(rc) : head.clone().add(new THREE.Vector3(0, -0.15, 0));
    const lightDir = rc ? new THREE.Vector3(0, 0, -1).applyQuaternion(rc.ray.getWorldQuaternion(new THREE.Quaternion())) : this.controls.viewDir(new THREE.Vector3());
    eng.flash.position.copy(lightPos);
    eng.flash.target.position.copy(lightPos).addScaledVector(lightDir, 6);
    eng.flash.intensity = lightTool === 'flashlight' ? 60 : this.flashTime > 0 ? 200 : 0;
    eng.handLight.position.copy(lightPos);
    eng.handLight.intensity = lightTool === 'lantern' ? 14 : lightTool === 'glow_stick' ? 5 : 0;
    eng.handLight.color.set(lightTool === 'glow_stick' ? 0x50ff60 : 0xffb050);
    this.flashTime = Math.max(0, (this.flashTime || 0) - dt);
    // periodic work
    const tk = this.tick;
    tk.area -= dt;
    if (tk.area <= 0) {
      tk.area = 1;
      const z = zoneAt(this.lv, head.x, head.z);
      eng.setArea(this.lv, !!z?.outdoor, this.gameHour());
      this.updateAmbience();
      this.updateClocks();
    }
    tk.tv -= dt;
    if (tk.tv <= 0 && this.lv === 'surface') { tk.tv = 0.08; this.drawTV(); }
    tk.board -= dt;
    if (tk.board <= 0) { tk.board = 30; if (this.levels.surface) this.refreshLeaderboard(); }
    tk.monitors -= dt;
    if (tk.monitors <= 0 && this.lv === 'bunker') { tk.monitors = 0.4; this.drawMonitors(); }
    tk.ambient -= dt;
    if (tk.ambient <= 0 && this.started) { tk.ambient = 9 + Math.random() * 14; this.randomAmbient(); }
    if (this.boilerBangs > 0) { tk.boil = (tk.boil || 0) - dt; if (tk.boil <= 0) { tk.boil = 2 + Math.random() * 2; this.boilerBangs--; if (this.lv === 'basement') this.audio.play('boiler_bang', { pos: new THREE.Vector3(12.5, -4.5, 4), volume: 1, refDistance: 5 }); else this.audio.play('distant', { volume: 0.3 }); } }
    if (tool === 'ghost_detector') {
      const lvl = this.ghostLevel();
      tk.ghost -= dt;
      if (lvl > 0.05 && tk.ghost <= 0) { tk.ghost = 1.2 - lvl; this.audio.play('beep', { volume: 0.25 + lvl * 0.4, rate: 0.8 + lvl * 0.6, subtitle: false }); }
    }
    for (const p of this.pickups.children) { p.rotation.y += dt * 1.5; p.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.15); }
    if (this.preview) {
      this.preview.rotation.y += dt * 1.2;
      if (performance.now() > this.previewUntil) { this.preview.removeFromParent(); this.preview = null; }
    }
    if (this.effects.shake > 0 && !this.controls.vr) eng.camera.position.x = (Math.random() - 0.5) * this.effects.shake * 0.08;
    this.hud.update(dt, this.controls.vr);
    if (this.ui.isOpen) this.ui.render();
    eng.render();
  }

  drawTV() {
    for (const tv of this.level.refs.tv) {
      const c = tv.userData.canvas;
      if (!c) continue;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(c.width, c.height);
      const burst = (this.tvBurst = Math.max(0, (this.tvBurst || 0) - 0.08));
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * (this.engine.outage > 0.5 ? 20 : 120 + burst * 60);
        img.data[i] = v * 0.8; img.data[i + 1] = v; img.data[i + 2] = v * 0.85; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      if (burst > 0.5) { ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(c.width * 0.62, c.height * 0.2, 6, c.height * 0.6); }
      tv.userData.tex.needsUpdate = true;
    }
  }

  drawMonitors() {
    const s = this.snapshot;
    for (const { mesh, i } of this.level.refs.monitors) {
      const c = mesh.userData.canvas;
      if (!c) continue;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#051208';
      ctx.fillRect(0, 0, c.width, c.height);
      for (let k = 0; k < 120; k++) { ctx.fillStyle = `rgba(120,255,160,${Math.random() * 0.2})`; ctx.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 1); }
      ctx.fillStyle = '#40ff80';
      ctx.font = '12px monospace';
      const labels = ['CAM 1 YARD', 'CAM 2 SHED', 'CAM 3 BASEMENT', 'CAM 4 HALL', 'CAM 5 VAULT', 'CAM 6 ???'];
      ctx.fillText(labels[i], 4, 12);
      if (i === 0 && fredOut(s?.f) && (s.f.lv || 'surface') === 'surface') { ctx.fillStyle = '#ff4030'; ctx.fillRect(64 + s.f.x * 1.2, 30 + (s.f.z - 14) * 0.9, 5, 5); }
      if (i === 2 && s?.g?.lv === 'basement') { ctx.fillStyle = '#ffb040'; ctx.fillRect(64 + s.g.x * 3, 48 + s.g.z * 3, 4, 4); }
      if (i === 5) { ctx.fillStyle = Math.random() < 0.1 ? '#ffffff' : '#000'; ctx.fillRect(60, 30, 3, 50); ctx.fillText('NO SIGNAL', 34, 60); }
      mesh.userData.tex.needsUpdate = true;
    }
  }

  updateClocks() {
    if (!this.levels.surface) return;
    const h = this.gameHour();
    for (const c of this.levels.surface.refs.clocks) {
      c.h1.parent.rotation.z = 0;
      c.h1.rotation.z = -((h % 12) / 12) * Math.PI * 2;
      c.h2.rotation.z = -((h % 1)) * Math.PI * 2;
      c.h1.position.set(Math.sin(-c.h1.rotation.z) * 0.06, Math.cos(c.h1.rotation.z) * 0.06, 0);
      c.h2.position.set(Math.sin(-c.h2.rotation.z) * 0.08, Math.cos(c.h2.rotation.z) * 0.08, 0.002);
    }
  }
}
