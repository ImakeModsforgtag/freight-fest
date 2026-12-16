// Immediate-mode UI drawn on a canvas. The same canvas is shown as a DOM overlay on desktop
// and as a textured panel in VR (controller ray -> UV -> pointer events), so every menu,
// shop, computer and staff panel works identically in both modes.
import * as THREE from 'three';

export const UI_W = 1280;
export const UI_H = 800;
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export const C = {
  bg: '#14100c', panel: '#1f1813', panel2: '#2a2019', line: '#4a3828', text: '#efe6d2', dim: '#a8977a', faint: '#6f604c',
  accent: '#c9502e', accent2: '#e0a040', good: '#5cc98a', bad: '#ff6a4a', staff: '#38e070', blue: '#4a8dff',
};

export class CanvasUI {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = UI_W;
    this.canvas.height = UI_H;
    this.canvas.id = 'panel-canvas';
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.regions = [];
    this.values = {};
    this.focus = null;
    this.hover = null;
    this.pointer = { x: -1, y: -1, down: false };
    this.screen = null;
    this.stack = [];
    this.dirty = true;
    this.scroll = {};
    this.keyboard = false; // show on-screen keyboard (always in VR)
    this.vr = false;
    this.touch = false; // phones: type with the on-screen keyboard too
    this.onClose = () => {};
    this.sound = () => {};
    this.caret = 0;
  }

  get isOpen() {
    return !!this.screen;
  }

  open(screen, { replace = true } = {}) {
    if (this.screen && !replace) this.stack.push(this.screen);
    this.screen = screen;
    this.focus = null;
    this.dirty = true;
    screen.ui = this;
    screen.onOpen?.();
  }

  back() {
    if (this.stack.length) {
      this.screen = this.stack.pop();
      this.focus = null;
      this.dirty = true;
      this.screen.onOpen?.();
    } else this.close();
  }

  close() {
    const s = this.screen;
    this.screen = null;
    this.stack = [];
    this.focus = null;
    s?.onClose?.();
    this.onClose();
  }

  refresh() {
    this.dirty = true;
  }

  // ---------- drawing primitives ----------
  rect(x, y, w, h, color, r = 6) {
    const c = this.ctx;
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }

  stroke(x, y, w, h, color, r = 6, lw = 2) {
    const c = this.ctx;
    c.strokeStyle = color;
    c.lineWidth = lw;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.stroke();
  }

  text(str, x, y, { size = 22, color = C.text, align = 'left', bold = false, maxW = 0, font = 'Georgia', base = 'alphabetic' } = {}) {
    const c = this.ctx;
    c.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = base;
    let s = String(str ?? '');
    if (maxW > 0 && c.measureText(s).width > maxW) {
      while (s.length > 1 && c.measureText(s + '…').width > maxW) s = s.slice(0, -1);
      s += '…';
    }
    c.fillText(s, x, y);
    return c.measureText(s).width;
  }

  wrap(str, x, y, maxW, { size = 20, color = C.text, lineH = 28, maxLines = 30 } = {}) {
    const c = this.ctx;
    c.font = `${size}px Georgia`;
    c.fillStyle = color;
    c.textAlign = 'left';
    let lines = 0;
    for (const para of String(str).split('\n')) {
      const words = para.split(' ');
      let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (c.measureText(test).width > maxW && line) {
          c.fillText(line, x, y + lines * lineH);
          lines++;
          line = w;
        } else line = test;
        if (lines >= maxLines) return lines;
      }
      c.fillText(line, x, y + lines * lineH);
      lines++;
    }
    return lines;
  }

  region(id, x, y, w, h, handler, opts = {}) {
    this.regions.push({ id, x, y, w, h, handler, ...opts });
    return this.pointer.x >= x && this.pointer.x <= x + w && this.pointer.y >= y && this.pointer.y <= y + h;
  }

  button(id, label, x, y, w, h, onClick, { color = C.panel2, textColor = C.text, active = false, disabled = false, size = 22, border = C.line } = {}) {
    const hover = !disabled && this.region(id, x, y, w, h, disabled ? null : onClick, { kind: 'button' });
    this.rect(x, y, w, h, active ? C.accent : hover ? '#3a2c20' : color);
    this.stroke(x, y, w, h, active ? C.accent2 : hover ? C.accent2 : border);
    this.text(label, x + w / 2, y + h / 2 + size * 0.36, { size, color: disabled ? C.faint : textColor, align: 'center', bold: true, maxW: w - 12 });
    return hover;
  }

  input(id, x, y, w, h, { placeholder = '', max = 24, password = false, numeric = false } = {}) {
    const v = this.values[id] ?? '';
    const focused = this.focus === id;
    this.region(id, x, y, w, h, () => { this.focus = id; this.inputOpts = { max, numeric }; if (this.vr || this.touch) this.keyboard = true; }, { kind: 'input' });
    this.rect(x, y, w, h, '#0e0b08');
    this.stroke(x, y, w, h, focused ? C.accent2 : C.line);
    const shown = password ? '•'.repeat(v.length) : v;
    if (shown) this.text(shown + (focused && Math.floor(performance.now() / 500) % 2 ? '|' : ''), x + 12, y + h / 2 + 8, { size: 22, maxW: w - 20 });
    else this.text(focused ? '|' : placeholder, x + 12, y + h / 2 + 8, { size: 20, color: C.faint, maxW: w - 20 });
    return v;
  }

  // Scrollable list. drawRow(item, x, y, w, rowH, index)
  list(id, items, x, y, w, h, rowH, drawRow) {
    const off = this.scroll[id] || 0;
    const maxOff = Math.max(0, items.length * rowH - h);
    const o = Math.min(off, maxOff);
    this.scroll[id] = o;
    const c = this.ctx;
    const barW = maxOff > 0 ? 46 : 0;
    c.save();
    c.beginPath();
    c.rect(x, y, w - barW, h);
    c.clip();
    const first = Math.floor(o / rowH);
    for (let i = first; i < items.length && i * rowH - o < h; i++) drawRow(items[i], x, y + i * rowH - o, w - barW - 6, rowH, i);
    c.restore();
    this.regions.push({ id: id + ':scroll', x, y, w, h, scroll: id, maxOff, kind: 'scroll' });
    if (maxOff > 0) {
      const bx = x + w - barW + 4, bw = barW - 4;
      this.button(id + ':up', '▲', bx, y, bw, 40, () => this.scrollBy(id, -rowH * 3), { size: 16 });
      this.button(id + ':dn', '▼', bx, y + h - 40, bw, 40, () => this.scrollBy(id, rowH * 3), { size: 16 });
      const trackY = y + 46, trackH = h - 92;
      this.rect(bx + bw / 2 - 5, trackY, 10, trackH, '#0e0b08', 4);
      const th = Math.max(26, (trackH * h) / (items.length * rowH));
      this.rect(bx + bw / 2 - 5, trackY + (o / maxOff) * (trackH - th), 10, th, C.line, 4);
    }
  }

  scrollBy(id, d) {
    this.scroll[id] = Math.max(0, (this.scroll[id] || 0) + d);
    this.dirty = true;
  }

  // ---------- frame ----------
  render() {
    if (!this.screen) return;
    if (!this.dirty && !this.focus) return;
    const c = this.ctx;
    this.regions = [];
    c.clearRect(0, 0, UI_W, UI_H);
    this.rect(0, 0, UI_W, UI_H, C.bg, 14);
    this.stroke(2, 2, UI_W - 4, UI_H - 4, '#5a4230', 14, 3);
    try {
      this.screen.draw(this);
    } catch (err) {
      console.error(err);
      this.text('UI error: ' + err.message, 40, 60, { color: C.bad });
    }
    this.button('ui:close', '✕', UI_W - 64, 14, 48, 44, () => this.close(), { size: 24 });
    if (this.focus && (this.keyboard || this.vr)) this.drawKeyboard();
    this.texture.needsUpdate = true;
    this.dirty = false;
  }

  drawKeyboard() {
    const kx = 140, ky = UI_H - 250, kw = 1000;
    this.rect(kx - 16, ky - 16, kw + 32, 246, '#0a0806ee', 12);
    const numeric = this.inputOpts?.numeric;
    const rows = numeric ? ['123', '456', '789', '0'] : KEY_ROWS;
    rows.forEach((row, r) => {
      const keyW = numeric ? 110 : 88;
      const startX = kx + (kw - row.length * (keyW + 8)) / 2;
      [...row].forEach((ch, i) => this.button('kb:' + ch, ch, startX + i * (keyW + 8), ky + r * 52, keyW, 46, () => this.typeChar(ch), { size: 22 }));
    });
    if (!numeric) {
      this.button('kb:shift', 'SHIFT', kx + 100, ky + 4 * 52 - 8, 190, 44, () => { this.shift = !this.shift; }, { size: 18, active: !!this.shift });
      this.button('kb:space', 'SPACE', kx + 300, ky + 4 * 52 - 8, 300, 44, () => this.typeChar(' '), { size: 18 });
    }
    this.button('kb:_', '_', kx + 610, ky + 4 * 52 - 8, 70, 44, () => this.typeChar('_'), { size: 18 });
    this.button('kb:back', '⌫', kx + 690, ky + 4 * 52 - 8, 110, 44, () => this.backspace(), { size: 22 });
    this.button('kb:done', 'DONE', kx + 810, ky + 4 * 52 - 8, 190, 44, () => { this.focus = null; this.keyboard = false; this.dirty = true; }, { size: 18, color: C.accent });
  }

  typeChar(ch) {
    if (!this.focus) return;
    const v = this.values[this.focus] ?? '';
    const max = this.inputOpts?.max ?? 24;
    if (v.length >= max) return;
    if (this.inputOpts?.numeric && !/\d/.test(ch)) return;
    const c = /[A-Z]/.test(ch) ? (this.shift ? ch : ch.toLowerCase()) : ch;
    this.values[this.focus] = v + c;
    this.shift = false;
    this.dirty = true;
    this.screen?.onInput?.(this.focus, this.values[this.focus]);
  }

  backspace() {
    if (!this.focus) return;
    this.values[this.focus] = (this.values[this.focus] ?? '').slice(0, -1);
    this.dirty = true;
  }

  // ---------- input ----------
  pointerMove(x, y) {
    this.pointer.x = x;
    this.pointer.y = y;
    const hit = this.hitTest(x, y);
    const id = hit?.id || null;
    if (id !== this.hover) { this.hover = id; this.dirty = true; }
  }

  hitTest(x, y) {
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && (r.handler || r.kind === 'input')) return r;
    }
    return null;
  }

  click(x, y) {
    this.pointerMove(x, y);
    const hit = this.hitTest(x, y);
    if (!hit) { if (this.focus) { this.focus = null; this.dirty = true; } return false; }
    if (hit.kind !== 'input' && !hit.id.startsWith('kb:')) this.focus = null;
    this.sound();
    hit.handler?.();
    this.dirty = true;
    return true;
  }

  wheel(x, y, dy) {
    for (const r of this.regions) {
      if (r.kind === 'scroll' && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this.scroll[r.scroll] = Math.max(0, Math.min(r.maxOff, (this.scroll[r.scroll] || 0) + dy));
        this.dirty = true;
        return;
      }
    }
  }

  key(e) {
    if (!this.focus) return false;
    if (e.key === 'Backspace') { this.backspace(); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') {
      this.screen?.onSubmit?.(this.focus);
      this.focus = null;
      this.dirty = true;
      return true;
    }
    if (e.key.length === 1) {
      const v = this.values[this.focus] ?? '';
      const max = this.inputOpts?.max ?? 24;
      if (v.length < max && (!this.inputOpts?.numeric || /\d/.test(e.key))) {
        this.values[this.focus] = v + e.key;
        this.screen?.onInput?.(this.focus, this.values[this.focus]);
      }
      this.dirty = true;
      return true;
    }
    return false;
  }
}
