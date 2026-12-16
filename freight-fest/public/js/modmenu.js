// The OWNER mod menu: a thin rounded rectangle with green binary rain falling behind the buttons.
// Desktop: a DOM overlay on the right side of the screen (mouse). VR: held above the left hand,
// pointed at with the right controller ray (trigger to click).
import * as THREE from 'three';
import { MatrixRain } from './matrix.js';
import { WEAPON_KINDS, WEAPON_SIZES, WEAPON_COLORS, GLOW_COLORS, WEAPON_EFFECTS } from '/shared/weapons.js';

export const MENU_W = 440;
export const MENU_H = 1080;
const PAD = 28;
const BLUE = '#3a8cff';
const GREEN = '#30ff70';
const RED = '#ff4a3a';
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

export class ModMenu {
  constructor(owner) {
    this.owner = owner;
    this.canvas = document.createElement('canvas');
    this.canvas.width = MENU_W;
    this.canvas.height = MENU_H;
    this.canvas.id = 'owner-menu';
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.rain = new MatrixRain(MENU_W, MENU_H, { size: 18, fade: 0.06 });
    this.page = 'home';
    this.stack = [];
    this.regions = [];
    this.hover = null;
    this.monster = 'gary';
    this.pickMode = 'target';
    this.listPage = 0;
    this.msg = '';
    this.msgBad = false;
    this.msgUntil = 0;
    this.acc = 1;
    this.build = { kind: 'sword', size: 'M', color: 0, glow: 0, name: '' };
    // VR panel (thin, rounded: the texture's corners are transparent)
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2 * (MENU_H / MENU_W)), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthTest: true }));
    this.mesh.renderOrder = 820;
    this.mesh.visible = false;
    this.bindDom();
  }

  bindDom() {
    const c = this.canvas;
    const map = (e) => {
      const r = c.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * MENU_W, ((e.clientY - r.top) / r.height) * MENU_H];
    };
    c.addEventListener('mousemove', (e) => { const [x, y] = map(e); this.pointer(x, y); });
    c.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); const [x, y] = map(e); this.click(x, y); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.scroll(e.deltaY > 0 ? 1 : -1); }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  go(page) {
    this.stack.push(this.page);
    this.page = page;
    this.listPage = 0;
    this.hover = null;
    this.acc = 1;
    this.owner.onPage(page);
  }

  back() {
    this.page = this.stack.pop() || 'home';
    this.listPage = 0;
    this.acc = 1;
    this.owner.onPage(this.page);
  }

  toast(text, bad = false) {
    this.msg = text;
    this.msgBad = bad;
    this.msgUntil = performance.now() + 3500;
    this.acc = 1;
  }

  scroll(dir) {
    this.listPage = Math.max(0, this.listPage + dir);
    this.acc = 1;
  }

  pointer(x, y) {
    const r = this.hit(x, y);
    const id = r ? r.id : null;
    if (id !== this.hover) { this.hover = id; this.acc = 1; }
  }

  hit(x, y) {
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
    }
    return null;
  }

  click(x, y) {
    const r = this.hit(x, y);
    if (!r || r.disabled) return;
    this.owner.game.audio.play('click', { volume: 0.3, subtitle: false });
    r.fn();
    this.acc = 1;
  }

  update(dt) {
    this.rain.update(dt);
    this.acc += dt;
    if (this.acc < 1 / 30) return;
    this.acc = 0;
    this.render();
  }

  // ------------------------------------------------------------ drawing helpers
  rr(x, y, w, h, r) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  text(str, x, y, { size = 22, color = GREEN, align = 'left', bold = true, glow = 0 } = {}) {
    const c = this.ctx;
    c.font = `${bold ? 'bold ' : ''}${size}px "Courier New", monospace`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = color;
    if (glow) { c.shadowColor = color; c.shadowBlur = glow; }
    c.fillText(str, x, y);
    c.shadowBlur = 0;
  }

  // full-width thin button; `value` is shown on the right (ON/OFF etc.)
  btn(id, label, y, fn, { value = null, valueColor = GREEN, h = 62, x = PAD, w = MENU_W - PAD * 2, accent = GREEN, disabled = false, size = 22, active = false } = {}) {
    const c = this.ctx;
    const hov = this.hover === id && !disabled;
    this.rr(x, y, w, h, 14);
    c.fillStyle = active ? 'rgba(20,70,40,0.88)' : hov ? 'rgba(10,40,24,0.88)' : 'rgba(0,0,0,0.66)';
    c.fill();
    c.lineWidth = hov || active ? 2.5 : 1.5;
    c.strokeStyle = disabled ? 'rgba(80,120,90,0.5)' : accent;
    c.shadowColor = accent;
    c.shadowBlur = hov ? 14 : 6;
    c.stroke();
    c.shadowBlur = 0;
    this.text(label, x + 18, y + h / 2 + 1, { size, color: disabled ? 'rgba(140,180,150,0.6)' : '#d8ffe4' });
    if (value != null) this.text(value, x + w - 18, y + h / 2 + 1, { size: size - 2, color: valueColor, align: 'right' });
    this.regions.push({ id, x, y, w, h, fn, disabled });
    return y + h + 12;
  }

  toggle(id, label, y, on, fn) {
    return this.btn(id, label, y, fn, { value: on ? 'ON' : 'OFF', valueColor: on ? GREEN : RED });
  }

  section(label, y) {
    const c = this.ctx;
    this.rr(PAD, y - 16, MENU_W - PAD * 2, 32, 10);
    c.fillStyle = 'rgba(0,0,0,0.72)';
    c.fill();
    this.text(label, MENU_W / 2, y, { size: 20, color: BLUE, align: 'center', glow: 10 });
    c.fillStyle = 'rgba(58,140,255,0.55)';
    c.fillRect(PAD, y + 18, MENU_W - PAD * 2, 2);
    return y + 40;
  }

  note(str, y, color = 'rgba(160,255,190,0.85)', size = 15) {
    // simple word wrap inside a dark strip so it stays readable over the rain
    const c = this.ctx;
    c.font = `${size}px "Courier New", monospace`;
    const words = str.split(' ');
    const lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (c.measureText(t).width > MENU_W - PAD * 2 - 20 && line) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    const lh = size + 5;
    this.rr(PAD, y - 4, MENU_W - PAD * 2, lines.length * lh + 10, 10);
    c.fillStyle = 'rgba(0,0,0,0.62)';
    c.fill();
    lines.forEach((l, i) => this.text(l, PAD + 10, y + 6 + i * lh, { size, color, bold: false }));
    return y + lines.length * lh + 18;
  }

  // < value > selector row
  stepper(id, label, y, value, onPrev, onNext, swatch = null) {
    const c = this.ctx;
    const x = PAD, w = MENU_W - PAD * 2, h = 56;
    this.rr(x, y, w, h, 14);
    c.fillStyle = 'rgba(0,0,0,0.78)';
    c.fill();
    c.strokeStyle = 'rgba(48,255,112,0.6)';
    c.lineWidth = 1.5;
    c.stroke();
    this.text(label, x + 16, y + h / 2, { size: 17, color: 'rgba(160,255,190,0.85)' });
    const bw = 44;
    for (const [dx, sym, fn, key] of [[w - bw * 2 - 150, '<', onPrev, 'p'], [w - bw - 4, '>', onNext, 'n']]) {
      const bx = x + dx;
      const hov = this.hover === id + key;
      this.rr(bx, y + 8, bw, h - 16, 10);
      c.fillStyle = hov ? 'rgba(20,80,45,0.95)' : 'rgba(10,30,18,0.95)';
      c.fill();
      c.strokeStyle = GREEN;
      c.stroke();
      this.text(sym, bx + bw / 2, y + h / 2, { size: 22, align: 'center' });
      this.regions.push({ id: id + key, x: bx, y: y + 8, w: bw, h: h - 16, fn });
    }
    const vx = x + w - bw - 4 - 75 - 4;
    if (swatch != null) {
      c.fillStyle = hex(swatch);
      this.rr(vx - 30, y + 14, 60, h - 28, 8);
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 1;
      c.stroke();
    } else this.text(value, vx, y + h / 2, { size: 17, color: '#d8ffe4', align: 'center' });
    return y + h + 10;
  }

  // ------------------------------------------------------------ frame
  render() {
    const c = this.ctx;
    this.regions = [];
    c.clearRect(0, 0, MENU_W, MENU_H);
    c.save();
    this.rr(2, 2, MENU_W - 4, MENU_H - 4, 46);
    c.clip();
    c.drawImage(this.rain.canvas, 0, 0);
    // darken the top for the title
    const g = c.createLinearGradient(0, 0, 0, 150);
    g.addColorStop(0, 'rgba(0,0,0,0.7)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, MENU_W, 150);
    // title: a blue OWNER where a name would be
    this.rr(PAD + 20, 106, MENU_W - PAD * 2 - 40, 34, 10);
    c.fillStyle = 'rgba(0,0,0,0.72)';
    c.fill();
    this.text('OWNER', MENU_W / 2, 74, { size: 66, color: BLUE, align: 'center', glow: 26 });
    this.text('OWNER', MENU_W / 2, 74, { size: 66, color: '#cfe2ff', align: 'center', glow: 4 });
    this.text(`ID 0  ·  ROOT ACCESS`, MENU_W / 2, 124, { size: 16, color: GREEN, align: 'center', bold: false });
    let y = 160;
    const fn = this['page_' + this.page] || this.page_home;
    fn.call(this, y);
    // toast
    if (this.msg && performance.now() < this.msgUntil) {
      this.rr(PAD, MENU_H - 118, MENU_W - PAD * 2, 54, 12);
      c.fillStyle = this.msgBad ? 'rgba(60,0,0,0.92)' : 'rgba(0,40,20,0.92)';
      c.fill();
      c.strokeStyle = this.msgBad ? RED : GREEN;
      c.stroke();
      const t = this.msg.length > 30 ? this.msg.slice(0, 29) + '…' : this.msg;
      this.text(t, MENU_W / 2, MENU_H - 91, { size: 16, color: this.msgBad ? '#ffb0a8' : '#c8ffd8', align: 'center', bold: false });
    }
    c.restore();
    // glowing rounded border
    this.rr(3, 3, MENU_W - 6, MENU_H - 6, 45);
    c.lineWidth = 4;
    c.strokeStyle = BLUE;
    c.shadowColor = BLUE;
    c.shadowBlur = 18;
    c.stroke();
    c.shadowBlur = 0;
    this.rr(10, 10, MENU_W - 20, MENU_H - 20, 40);
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(48,255,112,0.6)';
    c.stroke();
    this.texture.needsUpdate = true;
  }

  footer() {
    const y = MENU_H - 56 - PAD;
    if (this.page === 'home') this.btn('close', 'CLOSE', y, () => this.owner.closeMenu(), { accent: BLUE });
    else this.btn('back', '< BACK', y, () => this.back(), { accent: BLUE });
  }

  // ------------------------------------------------------------ pages
  page_home(y) {
    const o = this.owner;
    y = this.section('MOD MENU', y);
    y = this.btn('p', 'PLAYER', y, () => this.go('player'), { h: 74, size: 26 });
    y = this.btn('s', 'SETTINGS', y, () => this.go('settings'), { h: 74, size: 26 });
    y = this.btn('m', 'MONSTER CONTROL', y, () => this.go('monster'), { h: 74, size: 26 });
    y = this.btn('w', 'CUSTOM WEAPONS', y, () => this.go('weapons'), { h: 74, size: 26 });
    y = this.btn('sh', 'SHAPESHIFTER', y, () => this.go('shape'), { h: 74, size: 26 });
    y += 10;
    const st = o.state;
    const bits = [st.gorilla && 'GORILLA', o.esp && 'ESP', st.shape && st.shape.toUpperCase(), st.weapon && st.weapon.name.toUpperCase()].filter(Boolean);
    this.note(bits.length ? 'ACTIVE: ' + bits.join(' · ') : 'Nothing active. Pick a tab.', y);
    this.footer();
  }

  page_player(y) {
    const o = this.owner;
    y = this.section('PLAYER', y);
    y = this.toggle('gor', 'Gorilla Movement', y, o.state.gorilla, () => o.setGorilla(!o.state.gorilla));
    y = this.note(o.game.controls.vr ? 'Push the floor and walls with your hands to run, climb and launch, just like Gorilla Tag.' : o.game.controls.mobile ? 'Tap JUMP to jump (tap again in the air to double jump). Faster running and momentum.' : 'SPACE to jump (press again in the air to double jump). Faster running and momentum.', y);
    y = this.btn('mc', 'Mod Checker', y, () => { this.go('modcheck'); o.refreshModCheck(); }, { value: '>' });
    y = this.toggle('esp', 'ESP', y, o.esp, () => o.toggleEsp());
    // legend: white to red by ESP + Invisibility reports
    const c = this.ctx;
    const gx = PAD, gw = MENU_W - PAD * 2;
    const g = c.createLinearGradient(gx, 0, gx + gw, 0);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#ff1010');
    this.rr(gx, y, gw, 16, 8);
    c.fillStyle = g;
    c.fill();
    this.text('0 reports', gx, y + 32, { size: 14, color: '#fff', bold: false });
    this.text('5+ reports', gx + gw, y + 32, { size: 14, color: '#ff6a5a', align: 'right', bold: false });
    y += 56;
    this.note('ESP shows every player through walls (even invisible ones). The more ESP and Invisibility reports they have, the redder they glow.', y);
    this.footer();
  }

  page_modcheck(y) {
    const o = this.owner;
    y = this.section('MOD CHECKER', y);
    const rows = o.modRows || [];
    if (!o.modRows) y = this.note('Scanning players...', y);
    else if (!rows.length) y = this.note('Nobody else is online.', y);
    const per = 7;
    const start = Math.min(this.listPage, Math.max(0, Math.ceil(rows.length / per) - 1)) * per;
    const c = this.ctx;
    for (const r of rows.slice(start, start + per)) {
      const col = r.verdict === 'CLEAN' ? GREEN : r.verdict === 'SUSPICIOUS' ? '#ffd040' : RED;
      this.rr(PAD, y, MENU_W - PAD * 2, 78, 12);
      c.fillStyle = 'rgba(0,0,0,0.8)';
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 1.5;
      c.stroke();
      this.text(`${r.name.slice(0, 16)}`, PAD + 12, y + 20, { size: 17, color: '#e8fff0' });
      this.text(`#${r.id}`, MENU_W - PAD - 12, y + 20, { size: 14, color: 'rgba(160,255,190,0.7)', align: 'right', bold: false });
      this.text(r.verdict, PAD + 12, y + 44, { size: 15, color: col });
      this.text(`score ${r.score}`, MENU_W - PAD - 12, y + 44, { size: 14, color: col, align: 'right', bold: false });
      const k = r.counts;
      this.text(`spd ${k.speed} wall ${k.walls} tp ${k.teleport} zone ${k.restricted} deny ${k.denied}`, PAD + 12, y + 65, { size: 12, color: 'rgba(160,255,190,0.75)', bold: false });
      y += 88;
    }
    const pages = Math.max(1, Math.ceil(rows.length / per));
    if (pages > 1) {
      const half = (MENU_W - PAD * 2 - 12) / 2;
      this.btn('mprev', '< PREV', y, () => this.scroll(-1), { w: half, h: 50, size: 18 });
      y = this.btn('mnext', 'NEXT >', y, () => this.scroll(1), { x: PAD + half + 12, w: half, h: 50, size: 18 });
    }
    this.btn('mref', 'REFRESH', MENU_H - 56 - PAD - 72, () => o.refreshModCheck(), { h: 56, accent: GREEN });
    this.footer();
  }

  page_settings(y) {
    const o = this.owner, s = o.settings;
    y = this.section('SETTINGS', y);
    y = this.btn('aud', 'Audio', y, () => this.go('audio'), { value: `${Math.round(s.master * 100)}%` });
    y = this.btn('mut', 'Mute', y, () => this.go('mute'), { value: '>' });
    y = this.btn('nam', 'Name', y, () => this.go('name'), { value: '>' });
    y = this.btn('cos', 'Cosmetics', y, () => this.go('cosmetics'), { value: '>' });
    y = this.toggle('js', 'Jumpscare', y, s.jumpscare !== false, () => o.setSetting('jumpscare', s.jumpscare === false));
    this.footer();
  }

  page_audio(y) {
    const o = this.owner, s = o.settings;
    y = this.section('AUDIO', y);
    const row = (key, label) => {
      const v = Math.round((s[key] ?? 1) * 100);
      return this.stepper('a_' + key, label, y, v + '%', () => o.setSetting(key, Math.max(0, Math.round((s[key] - 0.1) * 10) / 10)), () => o.setSetting(key, Math.min(1, Math.round((s[key] + 0.1) * 10) / 10)));
    };
    y = row('master', 'Master');
    y = row('music', 'Music');
    y = row('sfx', 'Effects');
    y = row('voice', 'Voices');
    this.footer();
  }

  page_mute(y) {
    const o = this.owner, s = o.settings;
    y = this.section('MUTE', y);
    y = this.toggle('m_mic', 'My Microphone', y, !!o.game.voice.muted, () => o.toggleMic());
    y = this.toggle('m_voi', 'Other Voices', y, !!s.muteVoices, () => o.setSetting('muteVoices', !s.muteVoices));
    y = this.toggle('m_game', 'Game Sound', y, !!s.muteGame, () => o.setSetting('muteGame', !s.muteGame));
    this.note('ON means muted. Muting game sound keeps voice chat.', y);
    this.footer();
  }

  page_name(y) {
    const o = this.owner;
    y = this.section('NAME', y);
    y = this.note(`Current name: ${o.game.profile.displayName}`, y);
    y = this.btn('cn', 'Change Name', y, () => o.changeName(), { value: '>' });
    y = this.toggle('hn', 'Hide My Name', y, o.state.hideName, () => o.setHideName(!o.state.hideName));
    this.note('Hide My Name shows other players "???" instead of your name, role and level.', y);
    this.footer();
  }

  page_cosmetics(y) {
    const o = this.owner;
    y = this.section('COSMETICS', y);
    y = this.btn('ua', 'Unlock All Cosmetics', y, () => o.unlockAll());
    y = this.btn('ow', 'Open Wardrobe', y, () => o.openWardrobe(), { value: '>' });
    this.footer();
  }

  page_monster(y) {
    const o = this.owner;
    y = this.section('MONSTER CONTROL', y);
    const half = (MENU_W - PAD * 2 - 12) / 2;
    this.btn('mg', 'GARY', y, () => { this.monster = 'gary'; }, { w: half, h: 56, active: this.monster === 'gary' });
    y = this.btn('mf', 'FREDRICK', y, () => { this.monster = 'fredrick'; }, { x: PAD + half + 12, w: half, h: 56, active: this.monster === 'fredrick' });
    const m = o.monsters?.[this.monster];
    const ctl = m?.ctl || {};
    const targetName = ctl.target != null ? o.playerName(ctl.target) : 'NONE';
    if (m?.possessed || m?.state === 'possessed') {
      y = this.note(`You are ${this.monster === 'gary' ? 'Gary' : 'Fredrick'} right now. Change back in SHAPESHIFTER to control him.`, y, '#ffd040');
    }
    y = this.btn('tg', 'Target (Player)', y, () => { this.pickMode = 'target'; this.go('pick'); }, { value: targetName.slice(0, 10), valueColor: ctl.target != null ? RED : GREEN });
    y = this.toggle('fz', 'Freeze', y, !!ctl.freeze, () => o.monsterCtl(this.monster, 'freeze', !ctl.freeze));
    y = this.toggle('bl', 'Blind', y, !!ctl.blind, () => o.monsterCtl(this.monster, 'blind', !ctl.blind));
    y = this.toggle('rn', 'RUN', y, !!ctl.run, () => o.monsterCtl(this.monster, 'run', !ctl.run));
    y = this.btn('sw', 'Switch', y, () => { this.pickMode = 'switch'; this.go('pick'); }, { value: '>' });
    const where = m ? (this.monster === 'gary' ? `${m.spawned ? m.mode : 'not spawned'} · ${m.level}` : `${m.state} · ${m.lv || 'surface'}`) : '...';
    this.note(`Status: ${where}. Blind: cannot see players. RUN: faster and opens doors.`, y);
    this.footer();
  }

  page_pick(y) {
    const o = this.owner;
    const name = this.monster === 'gary' ? 'GARY' : 'FREDRICK';
    y = this.section(this.pickMode === 'target' ? `${name}: TARGET` : `${name}: SWITCH WITH`, y);
    if (this.pickMode === 'target') y = this.btn('clr', 'Clear Target', y, () => { o.monsterCtl(this.monster, 'target', true, null); this.back(); }, { accent: BLUE });
    const players = o.roomPlayers();
    const per = 8;
    const start = Math.min(this.listPage, Math.max(0, Math.ceil(players.length / per) - 1)) * per;
    for (const p of players.slice(start, start + per)) {
      y = this.btn('pp' + p.id, p.me ? `${p.name.slice(0, 14)} (YOU)` : p.name.slice(0, 18), y, () => {
        o.monsterCtl(this.monster, this.pickMode, true, p.id);
        this.back();
      }, { value: `#${p.id}`, h: 56, size: 19 });
    }
    if (players.length > per) {
      const half = (MENU_W - PAD * 2 - 12) / 2;
      this.btn('pprev', '< PREV', y, () => this.scroll(-1), { w: half, h: 50, size: 18 });
      this.btn('pnext', 'NEXT >', y, () => this.scroll(1), { x: PAD + half + 12, w: half, h: 50, size: 18 });
    }
    this.footer();
  }

  page_weapons(y) {
    const o = this.owner;
    y = this.section('CUSTOM WEAPONS', y);
    y = this.btn('bw', 'Build Weapons', y, () => this.go('build'), { value: '>' });
    y = this.btn('cw', 'Choose Weapon', y, () => this.go('choose'), { value: '>' });
    const eff = o.state.effect || 'knockback';
    y = this.btn('we', 'Weapon Effect', y, () => this.go('effect'), { value: eff.toUpperCase().slice(0, 9) });
    if (o.state.weapon) y = this.btn('uq', 'Put Weapon Away', y, () => o.equipWeapon(null), { accent: RED });
    y = this.note(o.state.weapon ? `Equipped: ${o.state.weapon.name}` : 'No weapon equipped.', y, o.state.weapon ? '#c8ffd8' : 'rgba(160,255,190,0.7)');
    this.note(o.game.controls.vr ? 'Swing blades with your right hand. Guns fire with the right trigger.' : 'Left click to swing or shoot.', y);
    this.footer();
  }

  page_build(y) {
    const o = this.owner, b = this.build;
    y = this.section('BUILD WEAPON', y);
    const kinds = Object.keys(WEAPON_KINDS), sizes = Object.keys(WEAPON_SIZES);
    const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
    y = this.stepper('bk', 'Type', y, WEAPON_KINDS[b.kind].name.slice(0, 9), () => (b.kind = cyc(kinds, b.kind, -1)), () => (b.kind = cyc(kinds, b.kind, 1)));
    y = this.stepper('bs', 'Size', y, b.size, () => (b.size = cyc(sizes, b.size, -1)), () => (b.size = cyc(sizes, b.size, 1)));
    y = this.stepper('bc', 'Color', y, '', () => (b.color = (b.color + WEAPON_COLORS.length - 1) % WEAPON_COLORS.length), () => (b.color = (b.color + 1) % WEAPON_COLORS.length), WEAPON_COLORS[b.color]);
    y = this.stepper('bg', 'Glow', y, '', () => (b.glow = (b.glow + GLOW_COLORS.length - 1) % GLOW_COLORS.length), () => (b.glow = (b.glow + 1) % GLOW_COLORS.length), GLOW_COLORS[b.glow]);
    y = this.btn('bn', 'Name', y, () => o.nameWeapon(), { value: (b.name || WEAPON_KINDS[b.kind].name).slice(0, 12), h: 56, size: 19 });
    y = this.preview(y);
    const half = (MENU_W - PAD * 2 - 12) / 2;
    this.btn('bsave', 'SAVE', y, () => o.saveWeapon(), { w: half, h: 56, accent: BLUE });
    y = this.btn('beq', 'EQUIP', y, () => o.equipCustom(), { x: PAD + half + 12, w: half, h: 56 });
    this.footer();
  }

  // 2D silhouette of the weapon being built
  preview(y) {
    const c = this.ctx, b = this.build;
    const h = 150;
    this.rr(PAD, y, MENU_W - PAD * 2, h, 14);
    c.fillStyle = 'rgba(0,0,0,0.85)';
    c.fill();
    c.strokeStyle = 'rgba(58,140,255,0.6)';
    c.stroke();
    const col = hex(WEAPON_COLORS[b.color]), glow = hex(GLOW_COLORS[b.glow]);
    const s = WEAPON_SIZES[b.size];
    const melee = WEAPON_KINDS[b.kind].melee;
    c.save();
    this.rr(PAD, y, MENU_W - PAD * 2, h, 14);
    c.clip();
    c.translate(MENU_W / 2, y + h / 2);
    c.shadowColor = glow;
    c.shadowBlur = 16;
    c.fillStyle = col;
    c.strokeStyle = glow;
    c.lineWidth = 3;
    if (melee) {
      const L = Math.min(250, 190 * s);
      c.rotate(-0.3);
      c.fillStyle = '#222';
      c.fillRect(-L / 2 - 40, -6, 40, 12);
      c.fillStyle = col;
      if (b.kind === 'hammer') { c.fillRect(-L / 2, -4, L * 0.8, 8); c.fillRect(L * 0.25, -26, 40, 52); c.strokeRect(L * 0.25, -26, 40, 52); }
      else if (b.kind === 'axe') { c.fillRect(-L / 2, -4, L * 0.85, 8); c.beginPath(); c.moveTo(L * 0.2, 0); c.quadraticCurveTo(L * 0.35, -40, L * 0.45, -38); c.lineTo(L * 0.45, 4); c.closePath(); c.fill(); c.stroke(); }
      else if (b.kind === 'scythe') { c.fillRect(-L / 2, -3, L, 6); c.beginPath(); c.moveTo(L / 2, 0); c.quadraticCurveTo(L / 2 - 10, 50, L / 2 - 70, 60); c.quadraticCurveTo(L / 2 - 20, 30, L / 2 - 6, 0); c.fill(); c.stroke(); }
      else { c.fillRect(-L / 2 - 4, -16, 8, 32); c.beginPath(); c.moveTo(-L / 2 + 4, -9); c.lineTo(L / 2, b.kind === 'katana' ? -12 : 0); c.lineTo(-L / 2 + 4, 9); c.closePath(); c.fill(); c.stroke(); }
    } else {
      const L = b.kind === 'rifle' ? 190 : b.kind === 'blaster' ? 130 : 100;
      c.fillStyle = '#222';
      c.fillRect(-L / 2 + 6, 8, 18, 36);
      c.fillStyle = col;
      c.fillRect(-L / 2, -12, L, 22);
      c.strokeRect(-L / 2, -12, L, 22);
      c.fillStyle = glow;
      c.fillRect(L / 2, -5, 8, 8);
    }
    c.restore();
    return y + h + 12;
  }

  page_choose(y) {
    const o = this.owner;
    y = this.section('CHOOSE WEAPON', y);
    const all = [...(o.presets || []), ...(o.weapons || [])];
    const per = 9;
    const start = Math.min(this.listPage, Math.max(0, Math.ceil(all.length / per) - 1)) * per;
    const eqName = o.state.weapon?.name;
    for (const w of all.slice(start, start + per)) {
      const saved = String(w.id).startsWith('saved:');
      const bw = saved ? MENU_W - PAD * 2 - 62 : MENU_W - PAD * 2;
      this.btn('ch' + w.id, w.name.slice(0, 16), y, () => o.equipWeapon(w.id), { w: bw, h: 56, size: 19, value: saved ? 'MINE' : 'PRESET', valueColor: saved ? BLUE : 'rgba(160,255,190,0.7)', active: eqName === w.name, accent: hex(w.glow) });
      if (saved) this.btn('del' + w.id, 'X', y, () => o.deleteWeapon(w.id), { x: MENU_W - PAD - 52, w: 52, h: 56, accent: RED, size: 20 });
      y += 68;
    }
    if (all.length > per) {
      const half = (MENU_W - PAD * 2 - 12) / 2;
      this.btn('cprev', '< PREV', y, () => this.scroll(-1), { w: half, h: 50, size: 18 });
      this.btn('cnext', 'NEXT >', y, () => this.scroll(1), { x: PAD + half + 12, w: half, h: 50, size: 18 });
    }
    this.footer();
  }

  page_effect(y) {
    const o = this.owner;
    y = this.section('WEAPON EFFECT', y);
    for (const [id, label] of Object.entries(WEAPON_EFFECTS)) {
      const [name, desc] = label.split(' (');
      y = this.btn('ef' + id, name, y, () => o.setEffect(id), { active: o.state.effect === id, value: o.state.effect === id ? 'ON' : '', h: 58 });
      y = this.note((desc || '').replace(')', ''), y - 6, 'rgba(160,255,190,0.75)', 13) - 4;
    }
    this.note('Hitting Gary or Fredrick with any weapon stuns them.', y);
    this.footer();
  }

  page_shape(y) {
    const o = this.owner, sh = o.state.shape;
    y = this.section('SHAPESHIFTER', y);
    y = this.btn('sf', 'Fredrick', y, () => o.shapeshift(sh === 'fredrick' ? null : 'fredrick'), { value: sh === 'fredrick' ? 'ACTIVE' : 'BECOME', valueColor: sh === 'fredrick' ? RED : GREEN, h: 74, size: 26, active: sh === 'fredrick' });
    y = this.note(o.game.controls.vr ? 'Taller, deep voice (everyone else sounds tiny). Claws scratch and shove (no jumpscare). Grip someone to pick them up and carry them anywhere; trigger while holding makes them EXPLODE.' : o.game.controls.mobile ? 'Taller, deep voice (everyone else sounds tiny). USE scratches and shoves (no jumpscare). GRAB picks someone up (carry them anywhere, THROW tosses them); BOOM while holding makes them EXPLODE.' : 'Taller, deep voice (everyone else sounds tiny). Claws scratch and shove (no jumpscare). Right click picks someone up (carry them anywhere, T throws); click while holding makes them EXPLODE.', y);
    y = this.btn('sg', 'Gary', y, () => o.shapeshift(sh === 'gary' ? null : 'gary'), { value: sh === 'gary' ? 'ACTIVE' : 'BECOME', valueColor: sh === 'gary' ? RED : GREEN, h: 74, size: 26, active: sh === 'gary' });
    y = this.note('Normal size and voice. Claws, plus a TP gun that teleports you to where you aim.', y);
    if (sh) y = this.btn('sb', 'Change Back', y, () => o.shapeshift(null), { accent: BLUE });
    const vr = o.game.controls.vr;
    this.note(vr ? 'Claws: swing a hand at someone. Gary TP gun: right trigger.' : o.game.controls.mobile ? 'Claws: USE button. Fredrick: GRAB button. Gary: TP button fires the TP gun.' : 'Claws: left click. Right click: Fredrick grabs, Gary fires the TP gun.', y);
    this.footer();
  }
}
