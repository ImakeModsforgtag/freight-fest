// Heads-up display. Drawn on a canvas: shown full-screen on desktop, and as a small panel
// fixed in front of the eyes in VR.
import * as THREE from 'three';
import { VOICE_FX_MAP } from './voicefx.js';
import { ITEM_MAP } from '/shared/catalog.js';
import { ROLE_COLORS } from '/shared/roles.js';

export class HUD {
  constructor(game) {
    this.game = game;
    this.desk = document.createElement('canvas');
    this.desk.id = 'hud-canvas';
    document.body.appendChild(this.desk);
    this.vrCanvas = document.createElement('canvas');
    this.vrCanvas.width = 1024;
    this.vrCanvas.height = 576;
    this.texture = new THREE.CanvasTexture(this.vrCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.vrMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.54), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, toneMapped: false }));
    this.vrMesh.position.set(0, -0.05, -0.85);
    this.vrMesh.renderOrder = 900;
    this.vrMesh.visible = false;
    this.notes = [];
    this.subs = [];
    this.big = null;
    this.prompt = '';
    this.timer = 0;
  }

  notify(text, kind = 'info') {
    this.notes.push({ text, kind, t: performance.now() });
    if (this.notes.length > 5) this.notes.shift();
  }

  subtitle(text) {
    if (this.subs.some((s) => s.text === text && performance.now() - s.t < 1500)) return;
    this.subs.push({ text, t: performance.now() });
    if (this.subs.length > 3) this.subs.shift();
  }

  bigText(text, color = '#ffd040', ms = 1800) {
    this.big = { text, color, until: performance.now() + ms };
  }

  update(dt, vr) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = vr ? 0.1 : 0.05;
    this.vrMesh.visible = vr;
    this.desk.style.display = vr ? 'none' : 'block';
    if (vr) {
      this.draw(this.vrCanvas.getContext('2d'), 1024, 576, true);
      this.texture.needsUpdate = true;
    } else {
      const w = window.innerWidth, h = window.innerHeight;
      // phones have tiny, very sharp screens: draw at the screen's real pixel density
      const dpr = this.game.controls.mobile ? Math.min(2, window.devicePixelRatio || 1) : 1;
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (this.desk.width !== cw || this.desk.height !== ch) { this.desk.width = cw; this.desk.height = ch; }
      const ctx = this.desk.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.draw(ctx, w, h, false);
    }
  }

  draw(ctx, w, h, vr) {
    const g = this.game, p = g.profile, now = performance.now();
    ctx.clearRect(0, 0, w, h);
    const mob = !vr && this.game.controls.mobile;
    // (phones size the HUD by the short side so it looks the same sideways or upright)
    const s = vr ? 1.2 : mob ? Math.max(0.55, Math.min(1.1, Math.min(w, h) / 900)) : Math.max(0.75, Math.min(1.3, h / 900));
    ctx.save();
    ctx.scale(s, s);
    const W = w / s, H = h / s;
    const txt = (t, x, y, size, color = '#efe6d2', align = 'left', bold = false) => {
      ctx.font = `${bold ? 'bold ' : ''}${size}px "Courier New", monospace`;
      ctx.textAlign = align;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillText(t, x + 2, y + 2);
      ctx.fillStyle = color;
      ctx.fillText(t, x, y);
    };
    if (p && !g.ui.isOpen) {
      // top-left: coins, level, xp
      const x0 = vr ? 150 : 20, y0 = vr ? 70 : 20;
      ctx.fillStyle = 'rgba(12,9,7,0.6)';
      ctx.beginPath(); ctx.roundRect(x0, y0, 270, 84, 10); ctx.fill();
      ctx.fillStyle = '#ffd040';
      ctx.beginPath(); ctx.arc(x0 + 26, y0 + 28, 13, 0, 7); ctx.fill();
      txt(Number(p.coins).toLocaleString('en-US'), x0 + 48, y0 + 37, 24, '#ffe08a', 'left', true);
      txt(`Lv ${p.level}`, x0 + 260, y0 + 37, 22, '#f0d9b0', 'right', true);
      const span = Math.max(1, p.nextLevelXp - p.levelXp), into = p.xp - p.levelXp;
      ctx.fillStyle = '#0e0b08'; ctx.fillRect(x0 + 14, y0 + 52, 242, 10);
      ctx.fillStyle = '#e0a040'; ctx.fillRect(x0 + 14, y0 + 52, 242 * Math.min(1, into / span), 10);
      txt(`${into}/${span} XP`, x0 + 14, y0 + 78, 13, '#a8977a');
      if (p.role !== 'PLAYER') txt(p.role, x0 + 256, y0 + 78, 13, ROLE_COLORS[p.role], 'right', true);
      // voice chat: mic state, voice changer name and a live level bar
      const v = g.voice;
      if (v?.enabled) {
        const my = y0 + 92;
        ctx.fillStyle = 'rgba(12,9,7,0.6)';
        ctx.beginPath(); ctx.roundRect(x0, my, 270, 34, 8); ctx.fill();
        const off = v.muted || v.serverMuted;
        const tag = v.fx !== 'normal' ? VOICE_FX_MAP[v.fx]?.tag : '';
        txt(off ? 'MIC OFF' : 'MIC', x0 + 12, my + 23, 15, off ? '#ff7a5c' : '#80e0a0', 'left', true);
        if (tag) txt(tag, x0 + 258, my + 23, 13, '#c080ff', 'right', true);
        if (!off) {
          const bx = x0 + 52, bw = tag ? 110 : 200;
          ctx.fillStyle = '#0e0b08'; ctx.fillRect(bx, my + 12, bw, 10);
          ctx.fillStyle = v.myLevel > 0.85 ? '#ff6040' : '#60d080';
          ctx.fillRect(bx, my + 12, bw * Math.min(1, v.myLevel), 10);
        }
      }
      // top-right: room
      // phones: the touch buttons sit along the top right and bottom right, so text moves around them
      const top = mob ? 70 / s : 0;
      if (g.room && !vr) {
        txt(`${g.room.name}`, W - 20, top + 36, 20, '#efe6d2', 'right', true);
        txt(`Code ${g.room.code}  ·  ${g.players.size + 1}/${g.room.maxPlayers}`, W - 20, top + 60, 16, '#a8977a', 'right');
      }
      // events
      let ey = vr ? 170 : top + (mob ? 150 : 90);
      for (const ev of g.activeEvents.values()) { txt(ev.name.toUpperCase(), vr ? W / 2 : W - 20, ey, 17, '#ff7a5c', vr ? 'center' : 'right', true); ey += 24; }
      // tool + ability
      const ownerTool = g.owner?.hudTool();
      const tool = ownerTool || (p.equipped.tool && ITEM_MAP[p.equipped.tool]);
      if (tool) {
        const tx = vr ? W - 150 : W - 20, ty = vr ? H - 90 : mob ? top + 96 : H - 60;
        txt(tool.name, tx, ty, 20, '#f0d9b0', 'right', true);
        txt(ownerTool ? ownerTool.hint : g.toolHint(), tx, ty + 24, 14, '#a8977a', 'right');
      }
      if (p.equipped.armor) {
        const cd = g.abilityCooldownLeft();
        if (!mob) txt(cd > 0 ? `Ability ${Math.ceil(cd)}s` : (vr ? 'B: ARMOR ABILITY' : 'F: ARMOR ABILITY'), vr ? 150 : 20, vr ? H - 90 : H - 40, 16, cd > 0 ? '#8f7f64' : '#c080ff', 'left', true);
      }
      // radar / detector
      // (phones: the left thumb's joystick lives bottom-left, so these sit under the coins panel)
      if (tool?.id === 'monster_radar') this.drawRadar(ctx, vr ? 160 : 90, vr ? H - 160 : mob ? y0 + 220 : H - 150, 70);
      if (tool?.id === 'ghost_detector') {
        const lvl = g.ghostLevel();
        const gy = vr ? H - 150 : mob ? y0 + 140 : H - 120;
        ctx.fillStyle = 'rgba(10,20,10,0.7)';
        ctx.fillRect(vr ? 150 : 20, gy, 180, 30);
        ctx.fillStyle = lvl > 0.66 ? '#ff4030' : lvl > 0.33 ? '#ffb040' : '#40ff80';
        ctx.fillRect(vr ? 154 : 24, gy + 4, 172 * lvl, 22);
        txt('EMF', vr ? 340 : 210, gy + 22, 16, '#40ff80');
      }
      // crosshair + prompt
      if (!vr) {
        ctx.strokeStyle = g.target ? 'rgba(255,210,120,0.95)' : 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(W / 2, H / 2, g.target ? 7 : 3, 0, 7); ctx.stroke();
      }
      if (this.prompt) {
        const py = vr ? H / 2 + 70 : H / 2 + 60;
        ctx.font = 'bold 19px "Courier New", monospace';
        const tw = ctx.measureText(this.prompt).width + 36;
        ctx.fillStyle = 'rgba(12,9,7,0.7)';
        ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, py - 26, tw, 38, 8); ctx.fill();
        txt(this.prompt, W / 2, py, 20, '#ffd070', 'center', true);
      }
    }
    // notifications
    let ny = vr ? 120 : 110;
    this.notes = this.notes.filter((n) => now - n.t < 5000);
    for (const n of this.notes) {
      const a = Math.min(1, (5000 - (now - n.t)) / 600);
      ctx.globalAlpha = a;
      const color = { achievement: '#ffd040', coins: '#ffe08a', danger: '#ff6a4a', staff: '#38e070', friend: '#7fc8ff', level: '#c080ff', announce: '#ff9a40' }[n.kind] || '#efe6d2';
      ctx.font = 'bold 18px "Courier New", monospace';
      const tw = Math.min(W - 60, ctx.measureText(n.text).width + 40);
      ctx.fillStyle = 'rgba(12,9,7,0.72)';
      ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, ny - 24, tw, 34, 8); ctx.fill();
      txt(n.text, W / 2, ny, 19, color, 'center', true);
      ny += 40;
      ctx.globalAlpha = 1;
    }
    // big center text
    if (this.big && now < this.big.until) {
      const a = Math.min(1, (this.big.until - now) / 400);
      ctx.globalAlpha = a;
      txt(this.big.text, W / 2, H / 2 - 60, vr ? 46 : 54, this.big.color, 'center', true);
      ctx.globalAlpha = 1;
    }
    // subtitles
    this.subs = this.subs.filter((x) => now - x.t < 3500);
    let sy = vr ? H - 40 : H - 110;
    for (const x of [...this.subs].reverse()) { txt(`[${x.text}]`, W / 2, sy, 18, '#d8d0c0', 'center'); sy -= 26; }
    ctx.restore();
  }

  drawRadar(ctx, cx, cy, r) {
    const g = this.game;
    ctx.fillStyle = 'rgba(5,20,10,0.75)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(60,255,120,0.6)';
    ctx.lineWidth = 1.5;
    for (const rr of [r * 0.33, r * 0.66, r]) { ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 7); ctx.stroke(); }
    const sweep = (performance.now() / 700) % (Math.PI * 2);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(sweep) * r, cy + Math.sin(sweep) * r); ctx.stroke();
    for (const m of g.radarBlips()) {
      const d = Math.min(1, m.dist / 30);
      const x = cx + Math.sin(m.angle) * d * r, y = cy - Math.cos(m.angle) * d * r;
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    }
  }
}
