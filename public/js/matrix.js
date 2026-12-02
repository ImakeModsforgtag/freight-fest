// "Hacker movie" binary rain: columns of green 1s and 0s falling down a black screen.
// Used behind the OWNER mod menu, on the annex wall screens and on the face scanner.
import * as THREE from 'three';

export class MatrixRain {
  constructor(w, h, { size = 18, color = [48, 255, 112], fade = 0.12, speed = 1, bg = '#000' } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.size = size;
    this.color = color;
    this.fade = fade;
    this.speed = speed;
    this.ctx.fillStyle = bg;
    this.ctx.fillRect(0, 0, w, h);
    const cols = Math.ceil(w / size);
    // each column has its own drop position and speed, so the rain never looks like a grid
    this.drops = Array.from({ length: cols }, () => ({ y: Math.random() * h - h * 0.5, v: 0.6 + Math.random() * 0.9, last: '' }));
    this.acc = 0;
    this._tex = null;
    // pre-run it so the screen is already full of falling digits the first time you see it
    for (let i = 0; i < 90; i++) this.step();
  }

  get texture() {
    if (!this._tex) {
      this._tex = new THREE.CanvasTexture(this.canvas);
      this._tex.colorSpace = THREE.SRGBColorSpace;
    }
    return this._tex;
  }

  // Advance the rain. Steps are fixed (about 30 per second) so it looks the same on every device.
  update(dt) {
    this.acc += dt;
    const step = 1 / 30;
    if (this.acc < step) return false;
    const n = Math.min(3, Math.floor(this.acc / step));
    this.acc -= n * step;
    for (let i = 0; i < n; i++) this.step();
    if (this._tex) this._tex.needsUpdate = true;
    return true;
  }

  step() {
    const { ctx, size } = this;
    const w = this.canvas.width, h = this.canvas.height;
    const [r, g, b] = this.color;
    // fade the old frame a little: that leaves the glowing trail behind every falling digit
    ctx.fillStyle = `rgba(0,0,0,${this.fade})`;
    ctx.fillRect(0, 0, w, h);
    ctx.font = `bold ${size}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    this.drops.forEach((d, i) => {
      const x = i * size + size / 2;
      // repaint the previous head in normal green, then draw a bright new head below it
      if (d.last) {
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillText(d.last, x, d.y - size);
      }
      const ch = Math.random() < 0.5 ? '0' : '1';
      ctx.fillStyle = `rgb(${Math.min(255, r + 170)},255,${Math.min(255, b + 150)})`;
      ctx.fillText(ch, x, d.y);
      d.last = ch;
      d.y += size * d.v * this.speed;
      if (d.y > h + size * 2 && Math.random() > 0.9) { d.y = -size * (1 + Math.random() * 8); d.v = 0.6 + Math.random() * 0.9; d.last = ''; }
    });
  }
}

// One shared rain for all the wall screens in the annex (cheap: one canvas, one texture).
let shared = null;
export function sharedRain() {
  if (!shared) shared = new MatrixRain(384, 320, { size: 16, fade: 0.1 });
  return shared;
}
