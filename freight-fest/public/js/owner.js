// Everything on the client that only the Owner (player ID 0) uses: the secret menu, Gorilla
// Movement, ESP, Mod Checker, monster controls, custom weapons and the shapeshifter.
// The server re-checks every one of these (shared/roles.js isOwner + server/rpc.js owner:*),
// so this file only draws things and sends requests.
import * as THREE from 'three';
import { LEVELS, zoneAt, reachFraction } from '/shared/world.js';
import { WEAPON_KINDS, WEAPON_COLORS, GLOW_COLORS } from '/shared/weapons.js';
import { settings, saveSettings } from './settings.js';
import { ModMenu, MENU_W, MENU_H } from './modmenu.js';
import { buildWeaponModel, buildTpGun, weaponTip } from './weapons3d.js';
import { animateFredrick } from './fredrick.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;

export class OwnerSystem {
  constructor(game) {
    this.game = game;
    this.state = { gorilla: false, hideName: false, shape: null, weapon: null, effect: 'knockback' };
    this.esp = false;
    this.espCounts = new Map();
    this.espObjs = new Map();
    this.espTimer = 0;
    this.menu = null;
    this.menuOpen = false;
    this.monsters = null;
    this.players = [];
    this.weapons = [];
    this.presets = [];
    this.modRows = null;
    this.pollT = 0;
    this.unlocked = false;
    try { this.unlocked = sessionStorage.getItem('ff.owner') === '1'; } catch {}
    // gorilla movement
    this.vel = new THREE.Vector3();
    this.hist = [];
    this.handsDown = [null, null];
    this.wasTouching = false;
    this.jumps = 0;
    // effects
    this.lines = [];
    this.clawCd = 0;
    this.hitCd = 0;
    this.tpCd = 0;
    this.fredShape = null; // id of whoever is shapeshifted into Fredrick (for voice pitch)
    this.carrying = null; // player id Fredrick (you) is holding
    this.carryHand = null; // 'left' | 'right' in VR
    this.grabBusy = 0;
    this.blasts = [];
    this.shapeAnim = { walk: 0, px: 0, pz: 0 };
    const marker = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.34, 32), new THREE.MeshBasicMaterial({ color: 0xc050ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2;
    marker.visible = false;
    marker.renderOrder = 700;
    this.tpMarker = marker;
    game.engine.scene.add(marker);
  }

  get isOwner() {
    const p = this.game.profile;
    return !!p && p.id === 0 && p.role === 'OWNER';
  }

  get settings() {
    return settings;
  }

  rpc(method, args = {}) {
    return this.game.net.rpc(method, args);
  }

  // ------------------------------------------------------------------ menu
  ensureMenu() {
    if (this.menu) return this.menu;
    this.menu = new ModMenu(this);
    const c = this.menu.canvas;
    if (this.game.controls.mobile) {
      // Phones: the menu is tall and the screen is short, so it sits in a strip on the right
      // that you scroll with your finger. Text stays big enough to read.
      const wrap = document.createElement('div');
      wrap.id = 'owner-menu-wrap';
      wrap.style.cssText = 'position:fixed;right:0;top:0;bottom:0;width:min(72vw,340px);overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;z-index:45;';
      c.style.cssText = 'display:block;width:100%;height:auto;cursor:pointer;filter:drop-shadow(0 0 14px rgba(58,140,255,.55));';
      wrap.appendChild(c);
      this.menuEl = wrap;
    } else {
      c.style.cssText = 'position:fixed;right:16px;top:50%;transform:translateY(-50%);height:min(94vh,1080px);width:auto;z-index:45;cursor:pointer;filter:drop-shadow(0 0 18px rgba(58,140,255,.55));';
      this.menuEl = c;
    }
    return this.menu;
  }

  openFromConsole() {
    if (!this.isOwner) return;
    const first = !this.unlocked;
    this.unlocked = true;
    try { sessionStorage.setItem('ff.owner', '1'); } catch {}
    this.openMenu();
    if (first) {
      this.game.hud.bigText('OWNER MENU UNLOCKED', '#3a8cff', 2600);
      this.game.hud.notify(this.game.controls.vr ? 'Click the RIGHT thumbstick anywhere to open the OWNER menu.' : this.game.controls.mobile ? 'Tap the blue OWNER button anywhere to open the OWNER menu.' : 'Press O anywhere to open the OWNER menu.', 'staff');
    }
  }

  toggleMenu() {
    if (!this.isOwner) return;
    if (!this.unlocked) return this.game.hud.notify('The OWNER menu is locked. Use the console in your secret room first.', 'info');
    if (this.menuOpen) this.closeMenu();
    else this.openMenu();
  }

  openMenu() {
    const m = this.ensureMenu();
    const g = this.game;
    if (g.ui.isOpen) g.ui.close();
    this.menuOpen = true;
    m.page = 'home';
    m.stack = [];
    m.acc = 1;
    if (g.controls.vr) {
      const left = g.controls.leftCtrl();
      const holder = left ? left.anchor : g.engine.camera;
      holder.add(m.mesh);
      if (left) { m.mesh.position.set(0, 0.29, -0.04); m.mesh.rotation.set(-0.45, 0, 0); }
      else { m.mesh.position.set(0.25, 0, -0.7); m.mesh.rotation.set(0, 0, 0); }
      m.mesh.visible = true;
    } else {
      document.body.appendChild(this.menuEl);
      if (this.menuEl !== m.canvas) this.menuEl.scrollTop = 0;
      g.touch?.reset();
      g.controls.unlock();
    }
    g.audio.play('unlock', { volume: 0.5, subtitle: false });
    this.refreshState();
  }

  closeMenu() {
    if (!this.menu) return;
    this.menuOpen = false;
    this.menu.mesh.visible = false;
    this.menu.mesh.removeFromParent();
    this.menu.canvas.remove();
    this.menuEl?.remove();
    const g = this.game;
    for (const c of g.controls.ctrl) c.line.scale.z = 3;
    if (g.started && !g.controls.vr && !g.ui.isOpen) g.controls.lock();
  }

  menuRayHit(ray) {
    if (!this.menuOpen || !this.menu?.mesh.visible) return null;
    this.rc = this.rc || new THREE.Raycaster();
    const o = ray.getWorldPosition(new THREE.Vector3());
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(ray.getWorldQuaternion(new THREE.Quaternion()));
    this.rc.set(o, d);
    return this.rc.intersectObject(this.menu.mesh, false)[0] || null;
  }

  vrPointer(ctrl, clicked) {
    const hit = this.menuRayHit(ctrl.ray);
    if (!hit) return false;
    const x = hit.uv.x * MENU_W, y = (1 - hit.uv.y) * MENU_H;
    this.menu.pointer(x, y);
    ctrl.line.scale.z = hit.distance;
    if (clicked) this.menu.click(x, y);
    return true;
  }

  onPage(page) {
    if (['monster', 'pick', 'choose', 'home'].includes(page)) this.refreshState();
  }

  async refreshState() {
    if (!this.isOwner) return;
    const r = await this.rpc('owner:state');
    if (!r.ok) return this.menu?.toast(r.error || 'Could not load', true);
    this.state = { ...this.state, ...r.me };
    this.monsters = { gary: r.gary, fredrick: r.fredrick };
    this.players = r.players || [];
    this.weapons = r.weapons || [];
    this.presets = r.presets || [];
    this.applyShapeLocal();
    if (this.menu) this.menu.acc = 1;
  }

  roomPlayers() {
    const me = this.game.profile;
    const list = this.players.length ? this.players : [...this.game.avatars.values()].map((a) => ({ id: a.id, name: a.info.name }));
    const out = list.map((p) => ({ id: p.id, name: p.id === me.id ? me.displayName : p.name, me: p.id === me.id }));
    if (!out.some((p) => p.me)) out.unshift({ id: me.id, name: me.displayName, me: true });
    return out;
  }

  playerName(id) {
    if (id === this.game.profile.id) return 'YOU';
    return this.game.avatars.get(id)?.info.name || this.players.find((p) => p.id === id)?.name || '#' + id;
  }

  async act(promise, okMsg) {
    const r = await promise;
    if (!r.ok) this.menu?.toast(r.error || 'Failed', true);
    else if (okMsg) this.menu?.toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
    if (this.menu) this.menu.acc = 1;
    return r;
  }

  // ------------------------------------------------------------------ PLAYER tab
  async setGorilla(on) {
    const r = await this.act(this.rpc('owner:gorilla', { on }), on ? 'Gorilla Movement ON' : 'Gorilla Movement OFF');
    if (r.ok) {
      this.state.gorilla = r.gorilla;
      if (!r.gorilla) this.resetGorilla();
    }
  }

  resetGorilla() {
    this.vel.set(0, 0, 0);
    this.hist = [];
    this.handsDown = [null, null];
    this.jumps = 0;
    this.game.controls.fy = 0;
  }

  toggleEsp() {
    this.esp = !this.esp;
    this.menu?.toast(this.esp ? 'ESP ON' : 'ESP OFF');
    if (this.esp) this.refreshEsp();
    else for (const o of this.espObjs.values()) o.group.visible = false;
  }

  async refreshEsp() {
    const r = await this.rpc('owner:esp');
    if (!r.ok) return;
    for (const p of r.players) this.espCounts.set(p.id, p);
  }

  async refreshModCheck() {
    const r = await this.rpc('owner:modcheck');
    if (r.ok) this.modRows = r.rows.filter((x) => x.id !== this.game.profile.id);
    else this.menu?.toast(r.error, true);
    if (this.menu) this.menu.acc = 1;
  }

  // ------------------------------------------------------------------ SETTINGS tab
  setSetting(k, v) {
    settings[k] = v;
    saveSettings();
    this.game.onSettingsChanged(k);
    if (k === 'muteGame') this.game.audio.applyVolumes();
    if (k === 'muteVoices') this.game.voice.applyVolumes();
    if (this.menu) this.menu.acc = 1;
  }

  toggleMic() {
    const v = this.game.voice;
    if (!v.enabled) return this.menu?.toast('Voice chat is off (Menu > Settings).', true);
    v.setMicMuted(!v.muted);
    this.menu?.toast(v.muted ? 'Microphone muted' : 'Microphone on');
  }

  changeName() {
    this.closeMenu();
    this.game.openMenu('profile', 'PROFILE');
  }

  async setHideName(on) {
    const r = await this.act(this.rpc('owner:hideName', { on }), on ? 'Name hidden' : 'Name visible');
    if (r.ok) this.state.hideName = r.hideName;
  }

  unlockAll() {
    this.act(this.rpc('owner:unlockAll'), (r) => r.message);
  }

  openWardrobe() {
    this.closeMenu();
    this.game.openMenu('inventory', 'WARDROBE');
  }

  // ------------------------------------------------------------------ MONSTER CONTROL tab
  async monsterCtl(monster, action, on, targetId = undefined) {
    const args = { monster, action, on };
    if (targetId !== undefined) args.targetId = targetId;
    const names = { freeze: 'Freeze', blind: 'Blind', run: 'RUN', target: 'Target', switch: 'Switch' };
    const label = action === 'target' ? (targetId == null ? 'Target cleared' : `Hunting ${this.playerName(targetId)}`)
      : action === 'switch' ? 'Switched places' : `${names[action]} ${on ? 'ON' : 'OFF'}`;
    const r = await this.act(this.rpc('owner:monster', args), label);
    if (r.ok) this.monsters = { gary: r.gary, fredrick: r.fredrick };
  }

  // ------------------------------------------------------------------ CUSTOM WEAPONS tab
  buildSpec() {
    const b = this.menu.build;
    return { kind: b.kind, size: b.size, color: WEAPON_COLORS[b.color], glow: GLOW_COLORS[b.glow], name: b.name || WEAPON_KINDS[b.kind].name };
  }

  nameWeapon() {
    const b = this.menu.build;
    if (this.game.controls.vr) {
      // VR: no keyboard here, so cycle through some names
      const names = ['Night Shift', 'Doom Bringer', 'Gary Swatter', 'Goat Buster', 'Owner Special', 'The Ban Hammer', ''];
      b.name = names[(names.indexOf(b.name) + 1) % names.length];
      return;
    }
    const n = window.prompt('Weapon name (24 characters max):', b.name || '');
    if (n != null) b.name = n.replace(/[^\w '!-]/g, '').trim().slice(0, 24);
  }

  async saveWeapon() {
    const r = await this.act(this.rpc('owner:weapon:save', { spec: this.buildSpec() }), 'Saved to your armory');
    if (r.ok) { await this.equipWeapon(r.id); this.refreshState(); }
  }

  async equipCustom() {
    const r = await this.act(this.rpc('owner:weapon:equip', { id: 'custom', spec: this.buildSpec() }), (x) => `Equipped ${x.weapon.name}`);
    if (r.ok) { this.state.weapon = r.weapon; this.game.refreshLocalTool(); }
  }

  async equipWeapon(id) {
    const r = await this.act(this.rpc('owner:weapon:equip', { id }), (x) => (x.weapon ? `Equipped ${x.weapon.name}` : 'Weapon put away'));
    if (r.ok) { this.state.weapon = r.weapon; this.game.refreshLocalTool(); }
  }

  async deleteWeapon(id) {
    const r = await this.act(this.rpc('owner:weapon:delete', { id }), 'Deleted');
    if (r.ok) this.refreshState();
  }

  async setEffect(effect) {
    const r = await this.act(this.rpc('owner:weapon:effect', { effect }), `Effect: ${effect.toUpperCase()}`);
    if (r.ok) this.state.effect = r.effect;
  }

  // ------------------------------------------------------------------ SHAPESHIFTER tab
  async shapeshift(shape) {
    const r = await this.act(this.rpc('owner:shape', { shape }), shape ? `You are ${shape === 'gary' ? 'Gary' : 'Fredrick'}` : 'Back to normal');
    if (r.ok) {
      this.state.shape = r.shape;
      this.applyShapeLocal();
      this.refreshState();
    }
  }

  applyShapeLocal() {
    const g = this.game, c = g.controls;
    const shape = this.state.shape;
    c.lift = shape === 'fredrick' ? 0.65 : 0;
    if (this.appliedShape !== shape || this.appliedWeapon !== this.state.weapon) {
      this.appliedShape = shape;
      this.appliedWeapon = this.state.weapon;
      g.refreshLocalTool();
    }
    const claws = !!shape;
    for (const ctrl of c.ctrl) if (ctrl.hand) ctrl.hand.userData.setClaws?.(claws && !(shape === 'gary' && ctrl.side === 'right'));
    g.viewHand?.userData.setClaws?.(claws && shape !== 'gary');
  }

  // What the local right hand holds instead of the equipped tool (null = normal tool).
  toolOverride() {
    if (!this.isOwner) return null;
    if (this.state.shape === 'gary') return () => buildTpGun();
    if (this.state.shape === 'fredrick') return () => { const g = new THREE.Group(); g.userData.openHand = true; return g; };
    if (this.state.weapon) return () => buildWeaponModel(this.state.weapon);
    return null;
  }

  // Name + hint shown in the HUD corner while an Owner power replaces the normal tool.
  hudTool() {
    if (!this.isOwner) return null;
    const vr = this.game.controls.vr, mob = !vr && this.game.controls.mobile, s = this.state;
    if (s.shape === 'fredrick' && this.carrying != null) {
      return { name: `HOLDING ${this.playerName(this.carrying).toUpperCase()}`, hint: vr ? 'Let go of grip: drop (swing to throw) · Trigger: EXPLODE' : mob ? 'DROP · THROW · BOOM: explode' : 'Right click: drop · T: throw · Click: EXPLODE' };
    }
    if (s.shape === 'fredrick') return { name: 'FREDRICK', hint: vr ? 'Grip near someone: pick them up · Swing: claws' : mob ? 'USE: claws · GRAB: pick up' : 'Click: claws · Right click: pick up' };
    if (s.shape === 'gary') return { name: 'GARY: CLAWS + TP GUN', hint: vr ? 'Swing to claw · Right trigger: teleport' : mob ? 'USE: claw · TP: teleport' : 'Click: claw · Right click: teleport' };
    if (s.weapon) {
      const melee = WEAPON_KINDS[s.weapon.kind].melee;
      return { name: s.weapon.name, hint: `${vr ? (melee ? 'Swing it' : 'Right trigger') : mob ? 'USE' : 'Click'}: ${melee ? 'strike' : 'fire'} · ${(s.effect || 'knockback').toUpperCase()}` };
    }
    return null;
  }

  // ------------------------------------------------------------------ input
  // Left click (desktop) / right trigger (VR). Returns true when the Owner system used it.
  onPrimary(ctrl = null) {
    if (!this.isOwner) return false;
    const s = this.state;
    if (s.shape === 'gary' && (!ctrl || ctrl.side === 'right')) {
      if (ctrl) { this.fireTp(ctrl); return true; }
      this.clawSwipe(null);
      return true;
    }
    if (s.shape === 'fredrick' && !ctrl && this.carrying != null) { this.explode(); return true; }
    if (s.shape) { if (!ctrl) this.clawSwipe(null); return true; }
    if (s.weapon) {
      const k = WEAPON_KINDS[s.weapon.kind];
      if (!k.melee) { this.fireGun(ctrl); return true; }
      if (!ctrl) { this.meleeSwing(null); return true; }
      return true; // VR melee: swing the hand instead
    }
    return false;
  }

  // Right click (desktop): Gary's TP gun, or Fredrick picking up / putting down a player.
  onSecondary() {
    if (!this.isOwner) return false;
    if (this.state.shape === 'fredrick') {
      if (this.carrying != null) this.drop('drop');
      else this.grabInFront();
      return true;
    }
    if (this.state.shape !== 'gary') return false;
    this.fireTp(null);
    return true;
  }

  // ------------------------------------------------------------------ Fredrick: carry + explode
  get isFredrick() {
    return this.isOwner && this.state.shape === 'fredrick';
  }

  // The player whose body is closest to a VR hand (within reach), or null.
  playerNearHand(c, reach = 0.8) {
    const g = this.game;
    const hand = g.controls.handPos(c);
    let best = null, bd = reach;
    for (const [id, av] of g.avatars) {
      if (av.lv !== g.lv || !av.root.visible) continue;
      const body = new THREE.Vector3(av.cur.x, av.cur.y + av.cur.hh * 0.55, av.cur.z);
      const d = Math.min(hand.distanceTo(body), hand.distanceTo(body.clone().setY(av.cur.y + av.cur.hh - 0.1)));
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  async grab(id, hand = null) {
    if (performance.now() < this.grabBusy) return null;
    this.grabBusy = performance.now() + 600;
    this.carryHand = hand;
    const r = await this.rpc('owner:grab', { targetId: id });
    if (!r.ok) { this.game.hud.notify(r.error, 'danger'); return null; }
    if (!r.grabbed && r.carrying == null) return null;
    this.carrying = r.carrying;
    return r;
  }

  grabInFront() {
    const g = this.game;
    const { origin, dir } = this.aim(null);
    const t = g.controls.findTarget(origin, dir, { players: true, maxAngle: 40, range: 2.4 });
    if (!t) return g.hud.notify('Nobody close enough to grab.', 'info');
    this.grab(t.id);
  }

  drop(mode = 'drop') {
    if (this.carrying == null) return;
    this.rpc('owner:drop', { mode });
  }

  throwCarried() {
    if (this.isFredrick && this.carrying != null) this.drop('throw');
  }

  async explode() {
    const r = await this.rpc('owner:explode');
    if (!r.ok) this.game.hud.notify(r.error, 'danger');
  }

  // VR grip near a player: pick them up (returns true so the grip doesn't also grab an object).
  vrGrip(c) {
    if (!this.isFredrick || this.carrying != null) return false;
    if (performance.now() < this.grabBusy) return true;
    const id = this.playerNearHand(c);
    if (id == null) return false;
    this.grab(id, c.side);
    return true;
  }

  // Letting go of the grip that holds someone: drop them, or throw them if you were swinging.
  vrGripRelease(c) {
    if (!this.isFredrick || this.carrying == null || this.carryHand !== c.side) return false;
    this.drop(this.game.controls.handVel[c.i] > 2.2 ? 'throw' : 'drop');
    return true;
  }

  // Trigger while that hand's grip is held: EXPLODE whoever you're holding (or whoever you grab).
  vrTrigger(c) {
    if (!this.isFredrick) return false;
    const grip = !!c.source?.gamepad?.buttons[1]?.pressed;
    if (!grip) return false;
    if (this.carrying != null) { this.explode(); return true; }
    const id = this.playerNearHand(c);
    if (id == null) return false;
    this.grab(id, c.side).then((r) => { if (r) this.explode(); });
    return true;
  }

  // Server said someone was picked up or let go.
  onCarry(id, by) {
    const me = this.game.profile.id;
    if (by === me) {
      this.carrying = id;
      const c = this.carryHand && this.game.controls.ctrl.find((x) => x.side === this.carryHand);
      // you already let go of the grip before the server answered: put them straight back down
      if (c && this.game.controls.vr && !c.source?.gamepad?.buttons[1]?.pressed) this.drop('drop');
    } else if (by == null && this.carrying === id) {
      this.carrying = null;
      this.carryHand = null;
      const av = this.game.avatars.get(id);
      if (av?.tag) av.tag.visible = true;
    }
  }

  // Big fireball, smoke, a scorch mark on the floor and a boom that shakes everyone nearby.
  explosionFx(fx) {
    const g = this.game;
    if (fx.lv !== g.lv) return;
    const fl = LEVELS[fx.lv].floor;
    const at = new THREE.Vector3(fx.x, fl + (fx.y || 1), fx.z);
    const grp = new THREE.Group();
    grp.position.copy(at);
    // double sided so it still fills your view when it goes off right in front of you
    const ball = (color, opacity, add) => new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
    const core = ball(0xfff0b0, 1, true), fire = ball(0xff6a10, 0.9, true), smoke = ball(0x221a16, 0.75, false);
    core.material.toneMapped = fire.material.toneMapped = false;
    grp.add(smoke, fire, core);
    g.engine.scene.add(grp);
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(1.1, 28), new THREE.MeshBasicMaterial({ color: 0x0a0806, transparent: true, opacity: 0.75, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(fx.x, fl + 0.012, fx.z);
    g.engine.scene.add(scorch);
    this.blasts.push({ grp, core, fire, smoke, scorch, t: 0 });
    for (const k of ['gold', 'red', 'white', 'coins']) g.burstAt(k, at);
    setTimeout(() => { g.burstAt('gold', at); g.burstAt('red', at.clone().add(new THREE.Vector3(0, 0.5, 0))); }, 120);
    g.audio.play('explosion', { pos: at, volume: 1, refDistance: 7 });
    const head = g.controls.getHead(new THREE.Vector3());
    const d = head.distanceTo(at);
    if (d < 16) g.effects.shake = Math.max(g.effects.shake, 1.3 * (1 - d / 16));
  }

  updateBlasts(dt) {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.t += dt;
      const t = b.t;
      const e = 1 - Math.exp(-t * 7);
      b.core.scale.setScalar(0.4 + e * 2.4);
      b.fire.scale.setScalar(0.6 + e * 4.4);
      b.smoke.scale.setScalar(0.8 + (1 - Math.exp(-t * 2.2)) * 6);
      b.smoke.position.y = t * 0.6;
      b.core.material.opacity = Math.max(0, 1 - t / 0.5);
      b.fire.material.opacity = Math.max(0, 0.9 * (1 - t / 1.1));
      b.smoke.material.opacity = Math.max(0, 0.75 * (1 - t / 2.4));
      b.scorch.material.opacity = Math.max(0, 0.75 * Math.min(1, (10 - t) / 3));
      if (t > 2.5 && b.grp.parent) { b.grp.removeFromParent(); b.grp.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } }); }
      if (t > 10) { b.scorch.removeFromParent(); b.scorch.geometry.dispose(); b.scorch.material.dispose(); this.blasts.splice(i, 1); }
    }
  }

  // On your own screen the person you carry stays glued to your hand (VR) or held down to the right
  // (desktop, so they don't block your view). Everyone else sees the server's position.
  holdCarriedLocally() {
    const g = this.game, C = g.controls;
    const av = this.carrying != null ? g.avatars.get(this.carrying) : null;
    if (!av) return;
    let x, y, z;
    const hc = C.vr && this.carryHand ? C.ctrl.find((c) => c.side === this.carryHand && c.source) : null;
    if (hc) {
      const h = C.handPos(hc);
      x = h.x; z = h.z; y = h.y - Math.max(1.0, av.cur.hh - 0.15);
    } else {
      const head = C.getHead(new THREE.Vector3()), yaw = C.cameraYaw();
      x = head.x - Math.sin(yaw) * 1.15 + Math.cos(yaw) * 0.6;
      z = head.z - Math.cos(yaw) * 1.15 - Math.sin(yaw) * 0.6;
      y = LEVELS[g.lv].floor + 0.2;
    }
    if (av.tag) av.tag.visible = false; // their name tag would cover your whole view
    av.state.x = av.cur.x = x;
    av.state.z = av.cur.z = z;
    av.state.y = av.cur.y = y;
    av.root.position.set(x, y, z);
  }

  // A fast VR hand swing.
  onSwing(c) {
    if (!this.isOwner || !c) return;
    const s = this.state;
    if (s.shape) this.clawSwipe(c);
    else if (s.weapon && WEAPON_KINDS[s.weapon.kind].melee && c.side === 'right') this.meleeSwing(c);
  }

  aim(ctrl) {
    const C = this.game.controls;
    if (ctrl) return { origin: ctrl.ray.getWorldPosition(new THREE.Vector3()), dir: new THREE.Vector3(0, 0, -1).applyQuaternion(ctrl.ray.getWorldQuaternion(new THREE.Quaternion())) };
    return { origin: C.getHead(new THREE.Vector3()), dir: C.viewDir(new THREE.Vector3()) };
  }

  // Monster in front of the aim (for weapons): returns 'gary' | 'fredrick' | null
  monsterInSights(origin, dir, maxAngle, range) {
    const s = this.game.snapshot, g = this.game;
    if (!s) return null;
    let best = null, bestA = maxAngle;
    const test = (name, x, y, z) => {
      _v.set(x - origin.x, y - origin.y, z - origin.z);
      const d = _v.length();
      if (d > range) return;
      const a = (_v.angleTo(dir) * 180) / Math.PI;
      if (a < bestA && reachFraction(g.lv, origin.x, origin.z, x, z, g.doors, 0) >= 0.99) { bestA = a; best = name; }
    };
    const floor = LEVELS[g.lv].floor;
    if (s.g?.s && s.g.lv === g.lv) test('gary', s.g.x, floor + 0.35, s.g.z);
    if (s.f && !['sleeping', 'possessed', 'hiding'].includes(s.f.st) && (s.f.lv || 'surface') === g.lv) test('fredrick', s.f.x, floor + 1.7, s.f.z);
    return best;
  }

  async meleeSwing(ctrl) {
    const now = performance.now();
    const w = this.state.weapon, k = WEAPON_KINDS[w.kind];
    if (now < this.hitCd) return;
    this.hitCd = now + k.cooldown;
    this.swingAnim = 0.35;
    const g = this.game;
    let targetId = null, monster = null;
    if (ctrl) {
      // VR: whatever the blade (or hand) actually passes through
      const hand = g.controls.handPos(ctrl);
      const slot = ctrl.toolSlot;
      const tip = slot ? slot.localToWorld(weaponTip(w)) : hand;
      let bd = 1.0;
      for (const [id, av] of g.avatars) {
        if (av.lv !== g.lv) continue;
        const body = new THREE.Vector3(av.cur.x, av.cur.y + av.cur.hh * 0.6, av.cur.z);
        const d = Math.min(tip.distanceTo(body), hand.distanceTo(body));
        if (d < bd) { bd = d; targetId = id; }
      }
      if (targetId == null) monster = this.monsterInSights(hand, tip.clone().sub(hand).normalize(), 70, 2.8);
    } else {
      const { origin, dir } = this.aim(null);
      const range = k.range * ({ S: 0.8, M: 1, L: 1.3 }[w.size] || 1);
      const t = g.controls.findTarget(origin, dir, { players: true, maxAngle: 35, range });
      targetId = t?.id ?? null;
      if (targetId == null) monster = this.monsterInSights(origin, dir, 40, range + 0.4);
    }
    const r = await this.rpc('owner:hit', { targetId, monster });
    if (r.ok && r.hit) g.audio.play('hammer_hit', { volume: 0.5, subtitle: false });
  }

  async fireGun(ctrl) {
    const now = performance.now();
    const w = this.state.weapon, k = WEAPON_KINDS[w.kind];
    if (now < this.hitCd) return;
    this.hitCd = now + k.cooldown;
    this.recoil = 0.2;
    const g = this.game;
    const { origin, dir } = this.aim(ctrl);
    const t = g.controls.findTarget(origin, dir, { players: true, maxAngle: 5, range: k.range });
    const targetId = t?.id ?? null;
    const monster = targetId == null ? this.monsterInSights(origin, dir, 6, k.range) : null;
    const to = this.rayPoint(origin, dir, k.range);
    const r = await this.rpc('owner:hit', { targetId, monster, to: [to.x, to.y, to.z] });
    if (r.ok && r.hit) g.audio.play('hammer_hit', { volume: 0.45, subtitle: false });
  }

  // Where an aim ray stops: the floor, a wall, or max range.
  rayPoint(origin, dir, range) {
    const g = this.game;
    const floor = LEVELS[g.lv].floor;
    let dist = range;
    if (dir.y < -0.01) dist = Math.min(dist, (origin.y - floor) / -dir.y);
    const end = origin.clone().addScaledVector(dir, dist);
    const f = reachFraction(g.lv, origin.x, origin.z, end.x, end.z, g.doors, 0);
    return origin.clone().addScaledVector(dir, dist * Math.max(0, Math.min(1, f)));
  }

  // Claws: swipe at whoever is right in front of you.
  async clawSwipe(ctrl) {
    const now = performance.now();
    if (now < this.clawCd) return;
    const g = this.game;
    let targetId = null;
    if (ctrl) {
      // VR: only a real, fast swipe that actually touches someone counts, so walking up to
      // people or talking with your hands never scratches them by accident
      if (g.controls.handVel[ctrl.i] < 3.0) return;
      const hand = g.controls.handPos(ctrl);
      let bd = 0.5;
      for (const [id, av] of g.avatars) {
        if (av.lv !== g.lv) continue;
        const body = new THREE.Vector3(av.cur.x, av.cur.y + av.cur.hh * 0.6, av.cur.z);
        const d = hand.distanceTo(body);
        if (d < bd) { bd = d; targetId = id; }
      }
      if (targetId == null) return; // just waving your hands around
    } else {
      const { origin, dir } = this.aim(null);
      targetId = g.controls.findTarget(origin, dir, { players: true, maxAngle: 40, range: 2.3 })?.id ?? null;
    }
    this.clawCd = now + 650;
    this.swingAnim = 0.35;
    const r = await this.rpc('owner:claw', { targetId: targetId ?? -1 });
    if (r.ok && r.hit) g.audio.play('growl', { volume: 0.8, rate: this.state.shape === 'gary' ? 1.6 : 0.8, subtitle: false });
  }

  tpTarget(ctrl) {
    const g = this.game;
    const { origin, dir } = this.aim(ctrl);
    const p = this.rayPoint(origin, dir, 35);
    const head = g.controls.getHead(new THREE.Vector3());
    // step back from walls a little so you don't land inside one
    const dx = p.x - head.x, dz = p.z - head.z, d = Math.hypot(dx, dz);
    if (d > 0.5) { p.x -= (dx / d) * 0.45; p.z -= (dz / d) * 0.45; }
    const ok = d > 1 && !!zoneAt(g.lv, p.x, p.z, 0.35);
    return { x: p.x, z: p.z, ok };
  }

  async fireTp(ctrl) {
    const now = performance.now();
    if (now < this.tpCd) return;
    const t = this.tpTarget(ctrl);
    if (!t.ok) { this.game.audio.play('denied', { volume: 0.4, subtitle: false }); return; }
    this.tpCd = now + 900;
    this.recoil = 0.25;
    const r = await this.rpc('owner:tp', { x: t.x, z: t.z });
    if (!r.ok) this.game.hud.notify(r.error, 'danger');
  }

  // Desktop: SPACE with Gorilla Movement on.
  jump() {
    if (!this.isOwner || !this.state.gorilla || this.game.controls.vr) return;
    const c = this.game.controls;
    if (c.fy <= 0.001) { this.vel.y = 5.4; this.jumps = 0; }
    else if (this.jumps < 1) { this.vel.y = 4.8; this.jumps++; }
    else return;
    this.game.audio.play('whoosh', { volume: 0.4, subtitle: false });
  }

  // ------------------------------------------------------------------ Gorilla Movement
  maxFy() {
    const L = LEVELS[this.game.lv];
    return Math.max(0, L.ceil - L.floor - 1.75 - this.game.controls.lift);
  }

  // Desktop: momentum, gravity and double jumps. (wx, wz) = this frame's walking velocity.
  gorillaDesktop(dt, wx, wz) {
    const c = this.game.controls;
    const air = c.fy > 0.001 || this.vel.y > 0;
    if (air) {
      // keep flying in the direction you jumped, steer a little
      this.vel.x = lerp(this.vel.x, wx || this.vel.x, 1 - Math.exp(-dt * (wx || wz ? 2.5 : 0.2)));
      this.vel.z = lerp(this.vel.z, wz || this.vel.z, 1 - Math.exp(-dt * (wx || wz ? 2.5 : 0.2)));
      if (!wx && !wz) c.moveBy(this.vel.x * dt, this.vel.z * dt);
      this.vel.y -= 13 * dt;
      c.fy = Math.min(this.maxFy(), c.fy + this.vel.y * dt);
      if (c.fy >= this.maxFy() && this.vel.y > 0) this.vel.y = 0;
      if (c.fy <= 0) { c.fy = 0; this.vel.y = 0; this.jumps = 0; this.game.footstep(); }
    } else { this.vel.x = wx; this.vel.z = wz; }
  }

  // VR: Gorilla Tag style. A hand touching the floor or a wall sticks; moving it pushes your body
  // the other way. Let go and you keep the momentum (with a little boost), then gravity pulls you down.
  gorillaVR(dt, ctrls) {
    const g = this.game, C = g.controls, rig = C.engine.rig;
    const L = LEVELS[g.lv];
    const head = C.getHead(new THREE.Vector3());
    const move = new THREE.Vector3();
    let touching = 0;
    ctrls.forEach((c, i) => {
      if (!c?.source) { this.handsDown[i] = null; return; }
      const local = c.grip.position.clone();
      const world = local.clone().applyAxisAngle(UP, rig.rotation.y).add(rig.position);
      const onFloor = world.y <= L.floor + 0.06;
      const wallF = reachFraction(g.lv, head.x, head.z, world.x, world.z, g.doors, 0.05);
      const onCeil = world.y >= L.ceil - 0.05;
      if (onFloor || wallF < 1 || onCeil) {
        touching++;
        const prev = this.handsDown[i];
        if (prev) move.add(prev.sub(local).applyAxisAngle(UP, rig.rotation.y));
        this.handsDown[i] = local;
      } else this.handsDown[i] = null;
    });
    if (touching) {
      if (touching > 1) move.multiplyScalar(0.5);
      const v = move.clone().divideScalar(Math.max(dt, 1e-3));
      this.hist.push(v);
      if (this.hist.length > 5) this.hist.shift();
      C.moveBy(move.x, move.z);
      C.fy = Math.max(0, Math.min(this.maxFy(), C.fy + move.y));
      this.vel.set(0, 0, 0);
    } else {
      if (this.wasTouching && this.hist.length) {
        // launch!
        const avg = this.hist.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(this.hist.length);
        this.vel.copy(avg).multiplyScalar(1.15);
        const hs = Math.hypot(this.vel.x, this.vel.z);
        if (hs > 9) { this.vel.x *= 9 / hs; this.vel.z *= 9 / hs; }
        this.vel.y = Math.min(7, this.vel.y);
      }
      this.hist = [];
      if (C.fy > 0 || this.vel.y > 0) {
        this.vel.y -= 9.8 * dt;
        this.vel.x *= Math.exp(-dt * 0.3);
        this.vel.z *= Math.exp(-dt * 0.3);
      } else {
        this.vel.x *= Math.exp(-dt * 7);
        this.vel.z *= Math.exp(-dt * 7);
      }
      if (Math.abs(this.vel.x) + Math.abs(this.vel.z) > 0.01) C.moveBy(this.vel.x * dt, this.vel.z * dt);
      C.fy += this.vel.y * dt;
      if (C.fy >= this.maxFy() && this.vel.y > 0) this.vel.y = 0;
      C.fy = Math.min(this.maxFy(), C.fy);
      if (C.fy <= 0) { C.fy = 0; this.vel.y = 0; }
    }
    this.wasTouching = touching > 0;
  }

  // ------------------------------------------------------------------ network effects
  onFx(fx) {
    const g = this.game;
    const me = g.profile.id;
    const who = fx.id != null ? g.avatarOrMe(fx.id) : null;
    const pos = who?.pos;
    const sameLevel = !who || who.me || who.av?.lv === g.lv;
    switch (fx.type) {
      case 'face_scan': {
        const sc = g.levels.surface?.refs.owner.scanner;
        if (sc) sc.screen.start(fx);
        if (g.lv === 'surface') {
          const at = new THREE.Vector3(-11.55, 1.7, 11.7);
          g.audio.play('beep', { pos: at, volume: 0.6, refDistance: 3, subtitle: false });
          setTimeout(() => g.audio.play('beep', { pos: at, volume: 0.5, rate: 1.3, refDistance: 3, subtitle: false }), 700);
          setTimeout(() => g.audio.play(fx.ok ? 'unlock' : 'denied', { pos: at, volume: 0.9, refDistance: 3 }), 2350);
        }
        if (fx.id === me) setTimeout(() => g.hud.bigText(fx.ok ? 'ACCESS GRANTED' : 'ACCESS DENIED', fx.ok ? '#3a8cff' : '#ff4030', 1800), 2350);
        return true;
      }
      case 'shapeshift':
        if (pos && sameLevel) {
          g.burstAt(fx.shape === 'gary' ? 'purple' : fx.shape ? 'dark' : 'blue', pos);
          g.audio.play(fx.shape ? 'growl' : 'whoosh', { pos, volume: 0.9, rate: fx.shape === 'gary' ? 1.7 : 0.9, refDistance: 4 });
        }
        if (fx.id === me) g.hud.bigText(fx.shape === 'fredrick' ? 'YOU ARE FREDRICK' : fx.shape === 'gary' ? 'YOU ARE GARY' : 'BACK TO NORMAL', '#3a8cff', 2000);
        return true;
      case 'claw_swipe':
        if (pos && sameLevel) g.audio.play('whoosh', { pos, volume: 0.7, rate: 0.8, subtitle: false });
        return true;
      case 'claw_hit': {
        if (fx.lv !== g.lv) return true;
        const at = new THREE.Vector3(fx.x, LEVELS[g.lv].floor + 1.3, fx.z);
        g.burstAt('red', at);
        g.effects.floatText('SCRATCH!', at.clone().add(new THREE.Vector3(0, 0.5, 0)), '#ff4030');
        g.audio.play('growl', { pos: at, volume: 0.8, rate: fx.shape === 'gary' ? 1.6 : 0.85, refDistance: 4 });
        if (fx.target === me) { g.hud.bigText('SCRATCHED!', '#ff3030', 900); g.effects.shake = Math.max(g.effects.shake, 0.5); }
        return true;
      }
      case 'tp_beam': {
        if (fx.lv !== g.lv) return true;
        const fl = LEVELS[fx.lv].floor;
        const a = new THREE.Vector3(fx.from[0], fl + 1.2, fx.from[1]), b = new THREE.Vector3(fx.to[0], fl + 0.1, fx.to[1]);
        this.addLine(a, b, 0xc050ff, 0.45);
        g.burstAt('purple', a);
        g.burstAt('purple', b.clone().setY(fl + 0.6));
        g.audio.play('zap', { pos: a, volume: 0.8, rate: 0.7, subtitle: false });
        return true;
      }
      case 'weapon_swing':
        if (pos && sameLevel) g.audio.play('whoosh', { pos, volume: 0.7, subtitle: false });
        return true;
      case 'weapon_shot': {
        if (fx.lv !== g.lv || !pos) return true;
        const from = pos.clone().add(new THREE.Vector3(0, -0.3, 0));
        let to = fx.to ? new THREE.Vector3(fx.to[0], fx.to[1], fx.to[2]) : null;
        if (!to) {
          const yaw = who.me ? g.controls.cameraYaw() : who.av.cur.yaw;
          to = from.clone().add(new THREE.Vector3(-Math.sin(yaw) * 20, 0, -Math.cos(yaw) * 20));
        }
        this.addLine(from, to, fx.glow ?? 0x30ff70, 0.18);
        g.audio.play('zap', { pos: from, volume: 0.7, rate: fx.kind === 'rifle' ? 0.7 : 1.1, subtitle: false });
        return true;
      }
      case 'weapon_hit': {
        const fl = LEVELS[g.lv].floor;
        const at = new THREE.Vector3(fx.x, fl + (fx.y || 1.2), fx.z);
        const kinds = { knockback: 'white', freeze: 'blue', banish: 'dark', confetti: 'gold', stun: 'green' };
        g.burstAt(kinds[fx.effect] || 'white', at);
        if (fx.effect === 'confetti') { setTimeout(() => g.burstAt('purple', at), 120); setTimeout(() => g.burstAt('green', at), 240); g.audio.play('fanfare', { pos: at, volume: 0.6, subtitle: false }); }
        g.effects.floatText({ knockback: 'KNOCKBACK!', freeze: 'FROZEN!', banish: 'BANISHED!', confetti: 'PARTY!', stun: 'STUNNED!' }[fx.effect] || 'HIT!', at.clone().add(new THREE.Vector3(0, 0.5, 0)), '#' + (fx.glow ?? 0xffffff).toString(16).padStart(6, '0'));
        if (fx.target === me) {
          if (fx.effect === 'freeze') g.hud.bigText('FROZEN', '#80d0ff', 1500);
          if (fx.effect === 'banish') g.hud.notify('You were banished back to the start.', 'danger');
          g.effects.shake = Math.max(g.effects.shake, 0.4);
        }
        return true;
      }
      case 'explosion':
        this.explosionFx(fx);
        return true;
      case 'grabbed': {
        if (fx.lv !== g.lv) return true;
        const at = new THREE.Vector3(fx.x, LEVELS[g.lv].floor + 1.4, fx.z);
        g.burstAt('dark', at);
        g.audio.play('growl', { pos: at, volume: 0.9, rate: 0.85, refDistance: 4 });
        return true;
      }
      case 'dropped':
      case 'thrown': {
        if (fx.lv !== g.lv) return true;
        const at = new THREE.Vector3(fx.to[0], LEVELS[g.lv].floor + 0.3, fx.to[1]);
        if (fx.type === 'thrown') {
          this.addLine(new THREE.Vector3(fx.from[0], LEVELS[g.lv].floor + 1.3, fx.from[1]), at.clone().setY(at.y + 0.5), 0xffffff, 0.3);
          g.audio.play('whoosh', { pos: at, volume: 0.9, rate: 0.7 });
        }
        g.audio.play('step_wood', { pos: at, volume: 1, rate: 0.6, subtitle: false });
        g.burstAt('white', at);
        return true;
      }
      case 'monster_switch':
        if (fx.id === me) { g.hud.bigText('SWITCHED!', '#ff4030', 1600); g.audio.play('growl', { volume: 0.9 }); }
        return true;
      case 'door_bash': {
        const d = g.level?.doors.get(fx.door);
        if (d) { d.rattle = 0.5; g.audio.play('door_rattle', { pos: d.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)), volume: 1, refDistance: 4 }); }
        return true;
      }
    }
    return false;
  }

  addLine(a, b, color, life) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false }));
    line.frustumCulled = false;
    // a second, fatter glow made of a thin cylinder
    const len = a.distanceTo(b);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 6, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    cyl.position.copy(a).lerp(b, 0.5);
    cyl.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    const grp = new THREE.Group();
    grp.add(line, cyl);
    this.game.engine.scene.add(grp);
    this.lines.push({ obj: grp, life, max: life });
  }

  // ------------------------------------------------------------------ per frame
  onRoomState() {
    this.carrying = null;
    this.carryHand = null;
    this.state = { ...this.state, gorilla: false, hideName: false, shape: null, weapon: null };
    this.resetGorilla();
    this.applyShapeLocal();
    this.espCounts.clear();
  }

  update(dt, t) {
    const g = this.game;
    // short-lived beams
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      l.life -= dt;
      const k = Math.max(0, l.life / l.max);
      l.obj.children.forEach((m) => (m.material.opacity = k * (m.isLine ? 1 : 0.6)));
      if (l.life <= 0) { l.obj.removeFromParent(); l.obj.children.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); this.lines.splice(i, 1); }
    }
    // face scanner laser fan
    const sc = g.levels.surface?.refs.owner.scanner;
    if (sc && g.lv === 'surface') {
      sc.screen.update(dt);
      sc.fan.visible = sc.screen.scanning;
      if (sc.fan.visible) sc.fan.rotation.x = 0.22 + Math.sin(t * 5) * 0.3;
    }
    this.renderShapes(dt, t);
    this.updateBlasts(dt);
    if (this.carrying != null && this.isOwner) this.holdCarriedLocally();
    this.updateVoicePitch();
    if (!this.isOwner) return;
    if (this.menuOpen && this.menu) {
      this.menu.update(dt);
      this.pollT -= dt;
      if (this.pollT <= 0 && ['monster', 'pick'].includes(this.menu.page)) { this.pollT = 2; this.refreshState(); }
    }
    if (this.esp) this.updateEsp(dt, t);
    // first-person weapon / claw swing animation
    const vt = g.viewTool;
    if (vt && !g.controls.vr) {
      this.swingAnim = Math.max(0, (this.swingAnim || 0) - dt);
      this.recoil = Math.max(0, (this.recoil || 0) - dt);
      const s = this.swingAnim / 0.35;
      vt.rotation.set(-Math.sin(s * Math.PI) * 1.1 + this.recoil * 0.8, Math.sin(s * Math.PI) * 0.5, -Math.sin(s * Math.PI) * 0.4);
    }
    // TP gun aim marker
    if (this.state.shape === 'gary' && g.started && !this.menuOpen) {
      const rc = g.controls.vr ? g.controls.rightCtrl() : null;
      const tg = this.tpTarget(rc);
      this.tpMarker.visible = true;
      this.tpMarker.position.set(tg.x, LEVELS[g.lv].floor + 0.03, tg.z);
      this.tpMarker.material.color.set(tg.ok && performance.now() > this.tpCd ? 0xc050ff : 0x803030);
      this.tpMarker.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
    } else this.tpMarker.visible = false;
  }

  // Shapeshifted players are drawn with the real monster models (the real monster is put away
  // on the server while someone wears its shape, so the model is free).
  renderShapes(dt, t) {
    const g = this.game;
    const G = g.gary, F = g.fred;
    let garyUsed = false, fredUsed = false;
    for (const [id, av] of g.avatars) {
      const fl = av.state.flags || 0;
      const shape = fl & 128 ? 'fredrick' : fl & 256 ? 'gary' : null;
      if (!shape) continue;
      av.root.visible = false;
      if (av.lv !== g.lv) continue;
      const c = av.cur;
      const sa = this.shapeAnim;
      const speed = Math.hypot(c.x - sa.px, c.z - sa.pz) / Math.max(dt, 1e-3);
      sa.px = c.x; sa.pz = c.z;
      sa.speed = lerp(sa.speed || 0, Math.min(speed, 8), 1 - Math.exp(-dt * 6));
      if (shape === 'fredrick') {
        fredUsed = true;
        F.root.visible = true;
        F.root.position.set(c.x, c.y, c.z);
        F.root.rotation.y = c.yaw;
        const look = new THREE.Vector3(c.x - Math.sin(c.yaw) * 4, c.y + 2.1 + Math.sin(c.pitch) * 4, c.z - Math.cos(c.yaw) * 4);
        animateFredrick(F, sa.speed > 2.6 ? 'chase' : sa.speed > 0.3 ? 'wander' : 'stare', sa.speed, dt, t, look);
      } else {
        garyUsed = true;
        G.root.visible = true;
        G.root.scale.setScalar(Math.max(1.5, (c.hh + 0.12) / 0.55));
        G.root.position.set(c.x, c.y, c.z);
        G.root.rotation.y = c.yaw;
        G.glow.forEach((e) => (e.visible = true));
        if (sa.speed > 0.3) { G.body.position.y = Math.abs(Math.sin(t * 9)) * 0.04; G.head.rotation.z = Math.sin(t * 7) * 0.2; }
        G.head.rotation.x = -c.pitch * 0.6;
      }
    }
    if (!garyUsed && G.root.scale.x !== 1) G.root.scale.setScalar(1);
    // never show your own disguise to yourself
    const mine = this.isOwner ? this.state.shape : null;
    if (mine === 'gary' && !garyUsed) G.root.visible = false;
    if (mine === 'fredrick' && !fredUsed) F.root.visible = false;
  }

  updateVoicePitch() {
    const g = this.game;
    let fred = null;
    if ((g.myFlags || 0) & 128) fred = g.profile.id;
    for (const [id, av] of g.avatars) if ((av.state.flags || 0) & 128) fred = id;
    if (fred !== this.fredShape) {
      this.fredShape = fred;
      g.voice.setShapeshifter(fred);
    }
  }

  // ESP: a glowing outline + name for every player, drawn through walls. Redder = more ESP and
  // Invisibility reports.
  updateEsp(dt, t) {
    const g = this.game;
    this.espTimer -= dt;
    if (this.espTimer <= 0) { this.espTimer = 10; this.refreshEsp(); }
    const seen = new Set();
    for (const [id, av] of g.avatars) {
      seen.add(id);
      let o = this.espObjs.get(id);
      const counts = this.espCounts.get(id) || { esp: 0, invis: 0 };
      const n = counts.esp + counts.invis;
      const key = `${av.info.name}|${counts.esp}|${counts.invis}`;
      if (!o) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.0, 4, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthTest: false, depthWrite: false }));
        body.position.y = 0.85;
        const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CapsuleGeometry(0.31, 1.0, 2, 8)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }));
        edge.position.y = 0.85;
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
        label.scale.set(1.2, 0.3, 1);
        group.add(body, edge, label);
        group.traverse((m) => (m.renderOrder = 960));
        g.engine.scene.add(group);
        o = { group, body, edge, label, key: '' };
        this.espObjs.set(id, o);
      }
      if (o.key !== key) {
        o.key = key;
        const k = Math.min(1, n / 5);
        const col = new THREE.Color(1, 1 - k, 1 - k);
        o.body.material.color.copy(col);
        o.edge.material.color.copy(col);
        const c = document.createElement('canvas');
        c.width = 512; c.height = 128;
        const x = c.getContext('2d');
        x.fillStyle = 'rgba(0,0,0,0.6)';
        x.fillRect(0, 0, 512, 128);
        x.font = 'bold 44px "Courier New", monospace';
        x.textAlign = 'center';
        x.fillStyle = '#' + col.getHexString();
        x.fillText(av.info.name.slice(0, 18), 256, 52);
        x.font = '30px "Courier New", monospace';
        x.fillStyle = n ? '#ff8070' : '#c8ffd8';
        x.fillText(`ESP x${counts.esp}  INVIS x${counts.invis}`, 256, 104);
        o.label.material.map?.dispose();
        o.label.material.map = new THREE.CanvasTexture(c);
        o.label.material.map.colorSpace = THREE.SRGBColorSpace;
        o.label.material.needsUpdate = true;
      }
      const vis = av.lv === g.lv;
      o.group.visible = vis;
      if (!vis) continue;
      const c = av.cur;
      o.group.position.set(c.x, c.y, c.z);
      const s = Math.max(0.6, Math.min(1.4, c.hh / 1.6));
      o.body.scale.set(1, s, 1);
      o.edge.scale.set(1, s, 1);
      o.label.position.y = c.hh + 0.75;
      // invisible players flicker so you notice them
      o.body.material.opacity = (av.state.flags & 4) ? 0.15 + Math.abs(Math.sin(t * 6)) * 0.25 : 0.28;
    }
    for (const [id, o] of this.espObjs) if (!seen.has(id)) { o.group.removeFromParent(); this.espObjs.delete(id); }
  }
}
