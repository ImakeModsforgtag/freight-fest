// Touch controls for phones and tablets.
//   Left half of the screen: a joystick appears under your thumb (push it all the way to run).
//   Right half: drag to look around. A quick tap on something you can use (the [E] prompt) uses it.
//   Buttons: USE (your tool / weapon / claws), E (interact), and extra buttons that only show up
//   when they do something (drop, jump, ability, Fredrick grab/throw, Gary's TP gun...).
//   Top right: menu, switch tool, mic, voice, and the OWNER menu once it is unlocked.
import { settings } from './settings.js';

const JOY_R = 58; // joystick radius in CSS pixels

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.c = game.controls;
    this.joy = null; // { id, ox, oy }
    this.look = null; // { id, x, y, sx, sy, t0, moved }
    this.uiT = 0;
    document.body.classList.add('mobile');

    const root = document.createElement('div');
    root.id = 'touch-ui';
    root.className = 'hidden';
    root.innerHTML = `
      <div id="tc-joy" class="hidden"><div id="tc-knob"></div></div>
      <div class="tc-top">
        <button data-a="owner" class="tc-small tc-owner hidden">OWNER</button>
        <button data-a="voice" class="tc-small">VOICE</button>
        <button data-a="mic" class="tc-small hidden">MIC</button>
        <button data-a="tool" class="tc-small">TOOL</button>
        <button data-a="menu" class="tc-small tc-menu">MENU</button>
      </div>
      <div class="tc-pad">
        <button data-a="use" class="tc-btn tc-use">USE</button>
        <button data-a="act" class="tc-btn tc-act">E</button>
        <button data-a="alt" class="tc-btn tc-alt hidden">DROP</button>
        <button data-a="jump" class="tc-btn tc-jump hidden">JUMP</button>
        <button data-a="throw" class="tc-btn tc-throw hidden">THROW</button>
        <button data-a="ability" class="tc-btn tc-ability hidden">POWER</button>
      </div>
      <div id="tc-rotate" class="hidden"><div>Turn your phone sideways<br><small>Freight Fest plays best in landscape.</small><br><button data-a="portrait" class="tc-small">PLAY IN PORTRAIT</button></div></div>`;
    document.body.appendChild(root);
    this.root = root;
    this.joyEl = root.querySelector('#tc-joy');
    this.knob = root.querySelector('#tc-knob');
    this.btn = {};
    root.querySelectorAll('button[data-a]').forEach((b) => {
      this.btn[b.dataset.a] = b;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); this.press(b.dataset.a); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('down'); }, { passive: false });
      b.addEventListener('touchcancel', () => b.classList.remove('down'));
      // a mouse click (tablet with a mouse, or desktop testing with ?touch=1)
      b.addEventListener('click', (e) => { e.stopPropagation(); this.press(b.dataset.a); });
    });
    root.addEventListener('touchstart', (e) => this.start(e), { passive: false });
    root.addEventListener('touchmove', (e) => this.moveT(e), { passive: false });
    root.addEventListener('touchend', (e) => this.end(e), { passive: false });
    root.addEventListener('touchcancel', (e) => this.end(e), { passive: false });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.portraitOk = false;
    window.addEventListener('resize', () => this.checkOrientation());
  }

  show(on) {
    this.root.classList.toggle('hidden', !on);
    if (!on) this.reset();
    this.checkOrientation();
  }

  reset() {
    this.joy = null;
    this.look = null;
    this.c.touchMove = null;
    this.joyEl.classList.add('hidden');
  }

  checkOrientation() {
    const portrait = window.innerHeight > window.innerWidth * 1.05;
    const show = portrait && !this.portraitOk && !this.root.classList.contains('hidden');
    this.root.querySelector('#tc-rotate').classList.toggle('hidden', !show);
  }

  // ---------------------------------------------------------------- buttons
  press(a) {
    const g = this.game;
    if (!g.started) return;
    if (a === 'portrait') { this.portraitOk = true; this.checkOrientation(); return; }
    if (g.ui.isOpen && a !== 'menu') return;
    switch (a) {
      case 'use': return g.useTool();
      case 'act': return g.interact();
      case 'alt': if (!g.owner?.onSecondary()) g.dropHeld(); return;
      case 'jump': return g.owner?.jump();
      case 'throw': return g.owner?.throwCarried();
      case 'ability': return g.useAbility();
      case 'tool': return g.cycleTool(1);
      case 'mic': return g.toggleMic();
      case 'voice': return g.openMenu('voice', 'VOICE');
      case 'owner': return g.owner?.toggleMenu();
      case 'menu': return g.ui.isOpen ? g.ui.close() : g.openMenu();
    }
  }

  // ---------------------------------------------------------------- joystick + look
  start(e) {
    e.preventDefault();
    if (e.target.closest?.('#tc-rotate')) return;
    const g = this.game;
    if (!g.started || g.ui.isOpen) return;
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth * 0.42 && !this.joy) {
        this.joy = { id: t.identifier, ox: t.clientX, oy: t.clientY };
        this.joyEl.style.left = `${t.clientX - JOY_R}px`;
        this.joyEl.style.top = `${t.clientY - JOY_R}px`;
        this.knob.style.transform = 'translate(0px, 0px)';
        this.joyEl.classList.remove('hidden');
        this.c.touchMove = { x: 0, y: 0, run: false };
      } else if (!this.look) {
        this.look = { id: t.identifier, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t0: performance.now(), moved: 0 };
      }
    }
  }

  moveT(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (this.joy && t.identifier === this.joy.id) {
        let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
        const d = Math.hypot(dx, dy);
        if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const m = Math.min(1, d / JOY_R);
        const dead = 0.12;
        const k = m < dead ? 0 : (m - dead) / (1 - dead) / Math.max(m, 1e-3);
        this.c.touchMove = { x: (dx / JOY_R) * k, y: (dy / JOY_R) * k, run: d > JOY_R * 1.15 || m > 0.97 };
      } else if (this.look && t.identifier === this.look.id) {
        const dx = t.clientX - this.look.x, dy = t.clientY - this.look.y;
        this.look.x = t.clientX;
        this.look.y = t.clientY;
        this.look.moved += Math.abs(dx) + Math.abs(dy);
        const s = 0.0055 * settings.mouseSens;
        this.c.yaw -= dx * s;
        this.c.pitch = Math.max(-1.45, Math.min(1.45, this.c.pitch - dy * s));
      }
    }
  }

  end(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (this.joy && t.identifier === this.joy.id) {
        this.joy = null;
        this.c.touchMove = null;
        this.joyEl.classList.add('hidden');
      } else if (this.look && t.identifier === this.look.id) {
        // a quick tap on something with a prompt uses it, like pressing E
        const quick = performance.now() - this.look.t0 < 260 && this.look.moved < 14;
        if (quick && this.game.target && !this.game.ui.isOpen) this.game.interact();
        this.look = null;
      }
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    this.uiT -= dt;
    if (this.uiT > 0) return;
    this.uiT = 0.2;
    const g = this.game, o = g.owner, B = this.btn;
    const shape = o?.isOwner ? o.state.shape : null;
    const vis = (b, on) => b.classList.toggle('hidden', !on);
    // secondary button: drop what you hold, Fredrick grab / put down, Gary's TP gun
    let alt = null;
    if (shape === 'fredrick') alt = o.carrying != null ? 'DROP' : 'GRAB';
    else if (shape === 'gary') alt = 'TP';
    else if (g.held) alt = 'DROP';
    vis(B.alt, !!alt);
    if (alt) B.alt.textContent = alt;
    vis(B.throw, shape === 'fredrick' && o.carrying != null);
    vis(B.jump, !!(o?.isOwner && o.state.gorilla));
    vis(B.ability, !!g.profile?.equipped?.armor);
    if (g.profile?.equipped?.armor) {
      const cd = g.abilityCooldownLeft();
      B.ability.textContent = cd > 0 ? `${Math.ceil(cd)}s` : 'POWER';
    }
    vis(B.mic, !!g.voice?.enabled);
    if (g.voice?.enabled) {
      const off = g.voice.muted || g.voice.serverMuted;
      B.mic.textContent = off ? 'MIC OFF' : 'MIC ON';
      B.mic.classList.toggle('off', off);
    }
    vis(B.owner, !!(o?.isOwner && o.unlocked));
    // E lights up when there is something to use or drop
    B.act.classList.toggle('ready', !!(g.target || g.held));
    B.use.textContent = shape === 'fredrick' && o.carrying != null ? 'BOOM' : 'USE';
    B.use.classList.toggle('boom', shape === 'fredrick' && o.carrying != null);
  }
}
