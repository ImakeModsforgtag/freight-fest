// Procedural textures and the shared material library. Everything is generated on canvas at
// load time, so the game ships with zero image assets and still avoids flat-colored cubes.
import * as THREE from 'three';

let SIZE = 512;
let LOW = false;
export function configureTextures(quality) {
  SIZE = quality === 'low' ? 256 : 512;
  LOW = quality === 'low';
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function rgb(c, a = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

function grain(ctx, w, h, amount, rnd) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, w, h, rnd, count, color, maxR, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, r = maxR * (0.3 + rnd() * 0.7);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgb(color, alpha * (0.4 + rnd() * 0.6)));
    g.addColorStop(1, rgb(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function cracks(ctx, w, h, rnd, count, color, alpha) {
  ctx.strokeStyle = rgb(color, alpha);
  for (let i = 0; i < count; i++) {
    let x = rnd() * w, y = rnd() * h;
    ctx.lineWidth = 0.6 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 6 + rnd() * 18;
    let ang = rnd() * Math.PI * 2;
    for (let s = 0; s < steps; s++) {
      ang += (rnd() - 0.5) * 1.2;
      x += Math.cos(ang) * (4 + rnd() * 10);
      y += Math.sin(ang) * (4 + rnd() * 10);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function toTexture(c, { repeat = true, color = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = LOW ? 1 : 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ---------------- generators ----------------
const GEN = {
  wood_floor(seed = 1, col = [86, 58, 36]) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    const planks = 6, ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const tone = 0.75 + r() * 0.4;
      const base = [col[0] * tone, col[1] * tone, col[2] * tone];
      let x = -r() * w * 0.5;
      while (x < w) {
        const len = w * (0.45 + r() * 0.6);
        const t2 = 0.9 + r() * 0.2;
        ctx.fillStyle = rgb([base[0] * t2, base[1] * t2, base[2] * t2]);
        ctx.fillRect(x, i * ph, len, ph);
        for (let g = 0; g < 14; g++) {
          ctx.strokeStyle = rgb([40, 25, 14], 0.08 + r() * 0.12);
          ctx.lineWidth = 0.6 + r();
          ctx.beginPath();
          const y0 = i * ph + r() * ph;
          ctx.moveTo(x, y0);
          for (let k = 0; k <= 8; k++) ctx.lineTo(x + (len * k) / 8, y0 + Math.sin(k * 0.9 + g) * ph * 0.06);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(15,9,5,0.85)';
        ctx.fillRect(x + len - 1.5, i * ph, 2, ph);
        x += len;
      }
      ctx.fillStyle = 'rgba(12,7,4,0.9)';
      ctx.fillRect(0, i * ph, w, 2);
    }
    ctx.strokeStyle = 'rgba(210,180,140,0.12)';
    for (let i = 0; i < 40; i++) {
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      const x = r() * w, y = r() * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 10);
      ctx.stroke();
    }
    blotches(ctx, w, h, r, 14, [20, 14, 8], w * 0.18, 0.35);
    blotches(ctx, w, h, r, 10, [120, 110, 95], w * 0.12, 0.12);
    grain(ctx, w, h, 18, r);
    return c;
  },

  wallpaper(seed, bg, fg, stripe) {
    const w = SIZE, h = SIZE * 2, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb(bg);
    ctx.fillRect(0, 0, w, h);
    if (stripe) {
      for (let x = 0; x < w; x += w / 8) {
        ctx.fillStyle = rgb(stripe, 0.35);
        ctx.fillRect(x, 0, w / 32, h);
      }
    }
    // damask motif
    const cols = 4, rows = 8, cw = w / cols, chh = h / rows;
    ctx.fillStyle = rgb(fg, 0.7);
    ctx.strokeStyle = rgb(fg, 0.75);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const cx = (i + (j % 2) * 0.5) * cw, cy = j * chh + chh / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw * 0.12, chh * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx, cy - chh * 0.25);
          ctx.bezierCurveTo(cx + s * cw * 0.35, cy - chh * 0.35, cx + s * cw * 0.3, cy + chh * 0.15, cx + s * cw * 0.08, cy + chh * 0.3);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx + s * cw * 0.22, cy - chh * 0.05, cw * 0.04, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // age: yellowing, grime at the bottom, water stains at the top, drips
    blotches(ctx, w, h, r, 10, [120, 95, 40], w * 0.4, 0.18);
    const g = ctx.createLinearGradient(0, h * 0.7, 0, h);
    g.addColorStop(0, 'rgba(30,20,10,0)');
    g.addColorStop(1, 'rgba(30,20,10,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = r() * w, y = r() * h * 0.25, rr = 40 + r() * 90;
      ctx.strokeStyle = 'rgba(90,60,25,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(110,80,35,0.18)';
      ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      const x = r() * w, len = h * (0.1 + r() * 0.4);
      const dg = ctx.createLinearGradient(0, 0, 0, len);
      dg.addColorStop(0, 'rgba(60,40,15,0.35)');
      dg.addColorStop(1, 'rgba(60,40,15,0)');
      ctx.fillStyle = dg;
      ctx.fillRect(x, 0, 2 + r() * 3, len);
    }
    // torn patches showing plaster underneath
    for (let i = 0; i < 1; i++) {
      const x = w * (0.2 + r() * 0.6), y = h * (0.3 + r() * 0.5), s = 18 + r() * 30;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        ctx.lineTo(x + Math.cos(a) * s * (0.5 + r() * 0.7), y + Math.sin(a) * s * (0.4 + r() * 0.9));
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(118,106,88,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,22,14,0.7)';
      ctx.lineWidth = 3;
      ctx.stroke();
      cracks(ctx, w, h, () => r(), 0, [0, 0, 0], 0);
    }
    grain(ctx, w, h, 14, r);
    return c;
  },

  plaster(seed = 3) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(118,110,96)';
    ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, r, 18, [95, 80, 50], w * 0.3, 0.3);
    blotches(ctx, w, h, r, 8, [60, 50, 35], w * 0.2, 0.3);
    cracks(ctx, w, h, r, 3, [60, 50, 40], 0.25);
    grain(ctx, w, h, 16, r);
    return c;
  },

  siding(seed = 4) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    const boards = 8, bh = h / boards;
    for (let i = 0; i < boards; i++) {
      const t = 0.8 + r() * 0.3;
      ctx.fillStyle = rgb([92 * t, 96 * t, 98 * t]);
      ctx.fillRect(0, i * bh, w, bh);
      const g = ctx.createLinearGradient(0, i * bh, 0, (i + 1) * bh);
      g.addColorStop(0, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = g;
      ctx.fillRect(0, i * bh, w, bh);
    }
    blotches(ctx, w, h, r, 16, [40, 50, 35], w * 0.2, 0.3);
    blotches(ctx, w, h, r, 10, [20, 18, 15], w * 0.25, 0.35);
    grain(ctx, w, h, 20, r);
    return c;
  },

  concrete(seed = 5, tone = 1) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb([92 * tone, 90 * tone, 86 * tone]);
    ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, r, 30, [60, 58, 52], w * 0.2, 0.35);
    blotches(ctx, w, h, r, 12, [120, 116, 108], w * 0.15, 0.25);
    blotches(ctx, w, h, r, 6, [55, 40, 25], w * 0.12, 0.35);
    cracks(ctx, w, h, r, 9, [30, 30, 28], 0.6);
    grain(ctx, w, h, 26, r);
    return c;
  },

  brick(seed = 6, mortar = [70, 62, 55], tone = [118, 52, 38]) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb(mortar);
    ctx.fillRect(0, 0, w, h);
    const rows = 12, bw = w / 4, bh = h / rows;
    for (let j = 0; j < rows; j++) {
      for (let i = -1; i < 5; i++) {
        const x = i * bw + (j % 2) * bw * 0.5, t = 0.7 + r() * 0.45;
        ctx.fillStyle = rgb([tone[0] * t, tone[1] * t, tone[2] * t]);
        ctx.fillRect(x + 3, j * bh + 3, bw - 6, bh - 6);
      }
    }
    blotches(ctx, w, h, r, 20, [20, 15, 12], w * 0.2, 0.4);
    grain(ctx, w, h, 22, r);
    return c;
  },

  metal(seed = 7, base = [58, 62, 66]) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb(base);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`;
      ctx.beginPath();
      const y = r() * h;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (r() - 0.5) * 4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = 'rgba(20,20,20,0.6)';
    for (const [x, y] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14], [w / 2, 14], [w / 2, h - 14]]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    blotches(ctx, w, h, r, 8, [90, 50, 20], w * 0.12, 0.3);
    grain(ctx, w, h, 12, r);
    return c;
  },

  // Owner annex: black glass tiles with faint green circuit traces.
  circuit(seed = 50, line = [40, 255, 120], base = [8, 12, 10]) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb(base);
    ctx.fillRect(0, 0, w, h);
    const cell = w / 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, h); ctx.moveTo(0, i * cell); ctx.lineTo(w, i * cell); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * cell + 2, 0); ctx.lineTo(i * cell + 2, h); ctx.moveTo(0, i * cell + 2); ctx.lineTo(w, i * cell + 2); ctx.stroke(); }
    for (let k = 0; k < 26; k++) {
      let x = Math.round(r() * 16) * (w / 16), y = Math.round(r() * 16) * (h / 16);
      ctx.strokeStyle = rgb(line, 0.25 + r() * 0.35);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s2 = 0; s2 < 4; s2++) {
        if (r() < 0.5) x += (r() < 0.5 ? -1 : 1) * (w / 16) * (1 + Math.floor(r() * 3));
        else y += (r() < 0.5 ? -1 : 1) * (h / 16) * (1 + Math.floor(r() * 3));
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = rgb(line, 0.7);
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    }
    grain(ctx, w, h, 6, r);
    return c;
  },

  bunker(seed = 8) {
    const c = GEN.concrete(seed, 0.95), ctx = c.getContext('2d'), w = c.width, h = c.height, r = rng(seed + 1);
    ctx.fillStyle = 'rgba(52,72,58,0.75)';
    ctx.fillRect(0, h * 0.55, w, h * 0.45);
    ctx.fillStyle = 'rgba(170,140,40,0.55)';
    ctx.fillRect(0, h * 0.53, w, h * 0.03);
    ctx.strokeStyle = 'rgba(20,20,20,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    blotches(ctx, w, h, r, 10, [40, 30, 20], w * 0.15, 0.3);
    return c;
  },

  planks(seed = 9, base = [92, 70, 50]) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    const n = 6, pw = w / n;
    for (let i = 0; i < n; i++) {
      const t = 0.7 + r() * 0.35;
      ctx.fillStyle = rgb([base[0] * t, base[1] * t, base[2] * t]);
      ctx.fillRect(i * pw, 0, pw, h);
      for (let g = 0; g < 10; g++) {
        ctx.strokeStyle = `rgba(30,20,10,${0.1 + r() * 0.15})`;
        ctx.beginPath();
        const x0 = i * pw + r() * pw;
        ctx.moveTo(x0, 0);
        ctx.bezierCurveTo(x0 + 6, h * 0.3, x0 - 6, h * 0.6, x0 + 3, h);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10,6,3,0.9)';
      ctx.fillRect(i * pw, 0, 3, h);
      ctx.beginPath();
      ctx.arc(i * pw + pw / 2, h * 0.1, 3, 0, 7);
      ctx.arc(i * pw + pw / 2, h * 0.9, 3, 0, 7);
      ctx.fill();
    }
    blotches(ctx, w, h, r, 12, [30, 30, 20], w * 0.2, 0.35);
    grain(ctx, w, h, 20, r);
    return c;
  },

  grass(seed = 10) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(62,54,34)';
    ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, r, 25, [40, 32, 20], w * 0.15, 0.6);
    blotches(ctx, w, h, r, 15, [80, 76, 40], w * 0.12, 0.35);
    const n = LOW ? 2500 : 7000;
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, l = 3 + r() * 9;
      const pick = r();
      ctx.strokeStyle = pick < 0.45 ? `rgba(120,104,58,${0.4 + r() * 0.4})` : pick < 0.8 ? `rgba(84,78,42,${0.4 + r() * 0.4})` : `rgba(150,130,80,${0.3 + r() * 0.4})`;
      ctx.lineWidth = 0.8 + r() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 4, y - l);
      ctx.stroke();
    }
    grain(ctx, w, h, 12, r);
    return c;
  },

  mud(seed = 11) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(58,42,28)';
    ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, r, 30, [30, 22, 14], w * 0.15, 0.7);
    blotches(ctx, w, h, r, 10, [80, 62, 42], w * 0.1, 0.4);
    for (let i = 0; i < 6; i++) blotches(ctx, w, h, r, 1, [20, 24, 28], w * 0.12, 0.6);
    grain(ctx, w, h, 22, r);
    return c;
  },

  bark(seed = 12) {
    const w = SIZE / 2, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(46,38,32)';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(${r() < 0.5 ? '20,15,12' : '80,70,60'},${0.3 + r() * 0.5})`;
      ctx.lineWidth = 1 + r() * 3;
      ctx.beginPath();
      const x = r() * w;
      ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 20) ctx.lineTo(x + Math.sin(y * 0.03 + i) * 4 + (r() - 0.5) * 3, y);
      ctx.stroke();
    }
    grain(ctx, w, h, 20, r);
    return c;
  },

  fabric(seed = 13, base = [96, 32, 30]) {
    const w = SIZE / 2, h = SIZE / 2, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb(base);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 3) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(i, 0, 1, h);
      ctx.fillRect(0, i, w, 1);
    }
    blotches(ctx, w, h, r, 10, [base[0] * 1.6, base[1] * 1.6, base[2] * 1.5], w * 0.25, 0.25);
    blotches(ctx, w, h, r, 8, [20, 15, 10], w * 0.25, 0.3);
    grain(ctx, w, h, 16, r);
    return c;
  },

  fur(seed = 14, base = [112, 110, 106]) {
    const w = SIZE / 2, h = SIZE / 2, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = rgb(base);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      const x = r() * w, y = r() * h;
      ctx.strokeStyle = r() < 0.5 ? `rgba(60,58,55,${0.3 + r() * 0.4})` : `rgba(170,168,160,${0.2 + r() * 0.3})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 5, y + 3 + r() * 4);
      ctx.stroke();
    }
    blotches(ctx, w, h, r, 10, [60, 50, 40], w * 0.2, 0.4);
    return c;
  },

  tile(seed = 15) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(40,42,40)';
    ctx.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const t = 0.8 + r() * 0.25;
      ctx.fillStyle = rgb([120 * t, 124 * t, 118 * t]);
      ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
    blotches(ctx, w, h, r, 20, [40, 35, 25], w * 0.18, 0.45);
    cracks(ctx, w, h, r, 6, [20, 20, 20], 0.6);
    grain(ctx, w, h, 16, r);
    return c;
  },

  carpet(seed = 16) {
    const w = SIZE, h = SIZE, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(88,60,70)';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      ctx.fillStyle = (i + j) % 2 ? 'rgba(70,90,110,0.5)' : 'rgba(140,110,70,0.35)';
      ctx.beginPath();
      ctx.arc(i * w / 8 + w / 16, j * h / 8 + h / 16, w / 30, 0, 7);
      ctx.fill();
    }
    blotches(ctx, w, h, r, 16, [30, 20, 15], w * 0.2, 0.5);
    grain(ctx, w, h, 22, r);
    return c;
  },

  rust(seed = 17) {
    const w = SIZE / 2, h = SIZE / 2, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(90,52,30)';
    ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, r, 30, [130, 70, 30], w * 0.2, 0.5);
    blotches(ctx, w, h, r, 20, [50, 30, 20], w * 0.2, 0.5);
    grain(ctx, w, h, 30, r);
    return c;
  },

  books(seed = 18) {
    const w = SIZE, h = SIZE / 2, c = makeCanvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
    ctx.fillStyle = 'rgb(20,14,10)';
    ctx.fillRect(0, 0, w, h);
    let x = 0;
    const palette = [[90, 30, 25], [40, 55, 40], [50, 45, 80], [110, 90, 50], [60, 40, 30], [30, 30, 30], [120, 110, 90]];
    while (x < w) {
      const bw = 8 + r() * 18, bh = h * (0.7 + r() * 0.28), col = palette[Math.floor(r() * palette.length)];
      ctx.fillStyle = rgb(col.map((v) => v * (0.7 + r() * 0.4)));
      ctx.fillRect(x, h - bh, bw - 1, bh);
      ctx.fillStyle = 'rgba(220,190,120,0.35)';
      ctx.fillRect(x + 1, h - bh + bh * 0.15, bw - 3, 2);
      ctx.fillRect(x + 1, h - bh + bh * 0.8, bw - 3, 2);
      x += bw;
    }
    grain(ctx, w, h, 18, r);
    return c;
  },
};

const texCache = new Map();
export function texture(key, gen, ...args) {
  if (texCache.has(key)) return texCache.get(key);
  const t = toTexture((GEN[gen] || GEN.concrete)(...args));
  texCache.set(key, t);
  return t;
}

// Material library. `world` UV mapping in builder.js assumes these meters-per-texture sizes.
const DEFS = {
  wood_floor: { tex: ['wood_floor', 'wood_floor', 1], size: 2.4, rough: 0.8 },
  shop_floor: { tex: ['shop_floor', 'wood_floor', 41, [52, 36, 30]], size: 2.0, rough: 0.55 },
  shop_brick: { tex: ['shop_brick', 'brick', 42, [36, 30, 36], [86, 58, 74]], size: 1.4, wall: true, rough: 0.9 },
  shop_ceiling: { tex: ['shop_ceiling', 'plaster', 43], color: 0x4a4256, size: 3, rough: 0.95 },
  velvet: { tex: ['velvet', 'fabric', 44, [62, 26, 84]], size: 1, rough: 1 },
  curtain: { tex: ['curtain', 'fabric', 45, [70, 22, 70]], size: 1.2, rough: 1 },
  shop_glow: { color: 0xc8a0ff, emissive: 0xa070ff, emissiveIntensity: 2.4 },
  teal_glow: { color: 0x80fff0, emissive: 0x40e0d0, emissiveIntensity: 2.2 },
  fluoro: { color: 0xeaf4ff, emissive: 0xdcecff, emissiveIntensity: 2.6 },
  mirror: { color: 0xb8c4cc, rough: 0.04, metal: 1.0 },
  pegboard: { tex: ['pegboard', 'planks', 46, [120, 100, 72]], size: 1.0, rough: 0.9 },
  wp_green: { tex: ['wp_green', 'wallpaper', 21, [62, 78, 62], [92, 112, 84], [50, 60, 48]], size: 2.0, wall: true, rough: 0.92 },
  wp_red: { tex: ['wp_red', 'wallpaper', 22, [88, 40, 36], [128, 74, 52], null], size: 2.0, wall: true, rough: 0.92 },
  wp_cream: { tex: ['wp_cream', 'wallpaper', 23, [130, 118, 92], [150, 120, 80], [110, 98, 76]], size: 2.0, wall: true, rough: 0.92 },
  wp_kids: { tex: ['wp_kids', 'wallpaper', 24, [86, 98, 120], [150, 130, 150], [100, 80, 110]], size: 2.0, wall: true, rough: 0.92 },
  plaster: { tex: ['plaster', 'plaster', 3], size: 3, rough: 0.95 },
  siding: { tex: ['siding', 'siding', 4], size: 2.5, rough: 0.9 },
  concrete: { tex: ['concrete', 'concrete', 5, 1], size: 3, rough: 0.95 },
  concrete_dark: { tex: ['concrete_dark', 'concrete', 25, 0.7], size: 3, rough: 0.95 },
  brick: { tex: ['brick', 'brick', 6], size: 2, rough: 0.9 },
  metal: { tex: ['metal', 'metal', 7], size: 2, rough: 0.55, metal: 0.5 },
  metal_dark: { tex: ['metal_dark', 'metal', 26, [30, 32, 34]], size: 2, rough: 0.5, metal: 0.6 },
  bunker: { tex: ['bunker', 'bunker', 8], size: 3.6, wall: true, rough: 0.92 },
  planks: { tex: ['planks', 'planks', 9], size: 2, rough: 0.9 },
  fence: { tex: ['fence', 'planks', 27, [80, 72, 60]], size: 1.8, wall: true, rough: 0.92 },
  grass: { tex: ['grass', 'grass', 10], size: 5, rough: 1 },
  mud: { tex: ['mud', 'mud', 11], size: 3, rough: 0.7 },
  bark: { tex: ['bark', 'bark', 12], size: 1.5, rough: 1 },
  fabric_red: { tex: ['fabric_red', 'fabric', 13, [96, 32, 30]], size: 1, rough: 1 },
  fabric_green: { tex: ['fabric_green', 'fabric', 28, [40, 60, 44]], size: 1, rough: 1 },
  fabric_sheet: { tex: ['fabric_sheet', 'fabric', 29, [150, 146, 130]], size: 1.5, rough: 1 },
  fur: { tex: ['fur', 'fur', 14], size: 0.4, rough: 1 },
  fur_dark: { tex: ['fur_dark', 'fur', 30, [58, 48, 40]], size: 0.6, rough: 1 },
  tile: { tex: ['tile', 'tile', 15], size: 2, rough: 0.7 },
  carpet: { tex: ['carpet', 'carpet', 16], size: 3, rough: 1 },
  rust: { tex: ['rust', 'rust', 17], size: 1, rough: 0.8, metal: 0.3 },
  books: { tex: ['books', 'books', 18], size: 1, rough: 0.9 },
  wood_dark: { color: 0x3a2618, rough: 0.75 },
  wood_mid: { color: 0x5c3d24, rough: 0.8 },
  wood_light: { color: 0x8a6a48, rough: 0.85 },
  trim: { color: 0x2a1a10, rough: 0.7 },
  black: { color: 0x0c0c0c, rough: 0.6 },
  iron: { color: 0x2a2a2c, rough: 0.5, metal: 0.7 },
  steel: { color: 0x8a9096, rough: 0.35, metal: 0.8 },
  gold: { color: 0xd4a537, rough: 0.3, metal: 0.9 },
  brass: { color: 0xa8803a, rough: 0.4, metal: 0.8 },
  glass: { color: 0x9fb8c0, rough: 0.05, transparent: true, opacity: 0.25 },
  white: { color: 0xd8d2c4, rough: 0.8 },
  paper: { color: 0xd8cfb0, rough: 0.9 },
  cardboard: { color: 0x8a6a44, rough: 0.95 },
  red: { color: 0x8a1e16, rough: 0.7 },
  green: { color: 0x2c5a30, rough: 0.7 },
  blue: { color: 0x2a3e6a, rough: 0.7 },
  yellow: { color: 0xc8a030, rough: 0.7 },
  pink: { color: 0xc07890, rough: 0.8 },
  rubber: { color: 0x1a1a1a, rough: 0.95 },
  dirt: { color: 0x3a2a1a, rough: 1 },
  ash: { color: 0x2a2624, rough: 1 },
  bulb: { color: 0xffe0a0, emissive: 0xffc070, emissiveIntensity: 2.2 },
  bulb_red: { color: 0xff4030, emissive: 0xff2010, emissiveIntensity: 2.5 },
  bulb_green: { color: 0x60ff90, emissive: 0x30ff70, emissiveIntensity: 2.5 },
  bulb_cold: { color: 0xd8eeff, emissive: 0xb8dcff, emissiveIntensity: 2.0 },
  screen_glow: { color: 0x0a2a14, emissive: 0x30ff80, emissiveIntensity: 0.6 },
  staff_glow: { color: 0x10ff60, emissive: 0x10ff60, emissiveIntensity: 2.5 },
  owner_wall: { tex: ['owner_wall', 'circuit', 50], size: 2, rough: 0.25, metal: 0.4 },
  owner_floor: { tex: ['owner_floor', 'circuit', 51, [60, 140, 255], [6, 8, 12]], size: 2, rough: 0.2, metal: 0.5 },
  owner_glow: { color: 0x3a8cff, emissive: 0x3a8cff, emissiveIntensity: 2.6 },
  matrix_glow: { color: 0x30ff70, emissive: 0x30ff70, emissiveIntensity: 2.2 },
  black_glass: { color: 0x050807, rough: 0.08, metal: 0.6 },
  ember: { color: 0xff6a20, emissive: 0xff4a10, emissiveIntensity: 2.5 },
};

let materialMode = 'standard';
export function setMaterialMode(mode) {
  materialMode = mode;
}

const matCache = new Map();
export function mat(name) {
  if (matCache.has(name)) return matCache.get(name);
  const d = DEFS[name] || DEFS.white;
  const params = {};
  if (d.tex) params.map = texture(...d.tex);
  if (d.color != null) params.color = d.color;
  if (d.emissive != null) { params.emissive = d.emissive; params.emissiveIntensity = d.emissiveIntensity ?? 1; }
  if (d.transparent) { params.transparent = true; params.opacity = d.opacity; params.depthWrite = false; }
  let m;
  if (materialMode === 'lambert') m = new THREE.MeshLambertMaterial(params);
  else m = new THREE.MeshStandardMaterial({ ...params, roughness: d.rough ?? 0.85, metalness: d.metal ?? 0 });
  if (d.transparent) m.side = THREE.DoubleSide;
  m.userData.size = d.size || 1;
  m.userData.wall = !!d.wall;
  matCache.set(name, m);
  return m;
}

export function colorMat(color, opts = {}) {
  const key = 'c:' + color + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const params = { color, ...opts };
  const m = materialMode === 'lambert' && !opts.emissive ? new THREE.MeshLambertMaterial(params)
    : materialMode === 'lambert' ? new THREE.MeshLambertMaterial(params)
      : new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, ...params });
  matCache.set(key, m);
  return m;
}

export function glowMat(color, intensity = 2) {
  const key = 'g:' + color + ':' + intensity;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(Math.min(1.6, intensity * 0.6)) });
  m.toneMapped = false;
  matCache.set(key, m);
  return m;
}

// Text / picture on a canvas -> texture (signs, notes, drawings, screens)
export function canvasTexture(w, h, draw) {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d'), w, h);
  const t = toTexture(c, { repeat: false });
  return t;
}

// Crayon-style children's drawing generator used on walls and in boxes.
export function crayonDrawing(seed, kind) {
  return canvasTexture(256, 200, (ctx, w, h) => {
    const r = rng(seed);
    ctx.fillStyle = '#e6dcc0';
    ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, r, 4, [160, 130, 80], 60, 0.25);
    const stroke = (col, wdt, pts) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = wdt;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + (r() - 0.5) * 3, y + (r() - 0.5) * 3) : ctx.moveTo(x, y)));
      ctx.stroke();
    };
    ctx.globalAlpha = 0.85;
    stroke('#3a7a2a', 5, [[0, 170], [256, 168]]);
    if (kind % 4 === 0) { // house
      stroke('#6a3a20', 4, [[60, 160], [60, 90], [128, 40], [196, 90], [196, 160], [60, 160]]);
      ctx.fillStyle = '#111';
      ctx.fillRect(85, 100, 25, 25); ctx.fillRect(150, 100, 25, 25);
      ctx.fillStyle = '#ffe060'; ctx.fillRect(150, 100, 25, 25);
    } else if (kind % 4 === 1) { // koala
      ctx.fillStyle = '#888';
      ctx.beginPath(); ctx.arc(128, 110, 38, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(92, 82, 18, 0, 7); ctx.arc(164, 82, 18, 0, 7); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(114, 105, 7, 0, 7); ctx.arc(142, 105, 7, 0, 7); ctx.fill();
      stroke('#b01010', 3, [[110, 130], [128, 138], [146, 130]]);
    } else if (kind % 4 === 2) { // goat man
      stroke('#222', 6, [[128, 60], [128, 140]]);
      stroke('#222', 5, [[128, 140], [110, 168]]); stroke('#222', 5, [[128, 140], [146, 168]]);
      stroke('#222', 4, [[128, 80], [90, 130]]); stroke('#222', 4, [[128, 80], [166, 130]]);
      stroke('#5a3a20', 4, [[118, 45], [100, 20], [112, 30]]); stroke('#5a3a20', 4, [[138, 45], [156, 20], [144, 30]]);
      ctx.fillStyle = '#ffd020'; ctx.beginPath(); ctx.arc(122, 52, 3, 0, 7); ctx.arc(134, 52, 3, 0, 7); ctx.fill();
    } else { // tall watcher behind fence
      for (let x = 10; x < 250; x += 22) stroke('#7a5a3a', 4, [[x, 170], [x, 120]]);
      stroke('#7a5a3a', 3, [[0, 135], [256, 135]]);
      stroke('#050505', 9, [[200, 168], [200, 30]]);
      stroke('#050505', 4, [[200, 60], [180, 130]]); stroke('#050505', 4, [[200, 60], [220, 130]]);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(196, 36, 3, 0, 7); ctx.arc(205, 36, 3, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#c02020';
    ctx.font = 'bold 18px Comic Sans MS, cursive';
    ctx.fillText(['MY HOUSE', 'GARY', 'MR HALE', 'HE WATCHES'][kind % 4], 12, 24);
  });
}

export function registerMaterial(name, material, size = 1) {
  material.userData.size = size;
  matCache.set(name, material);
  return material;
}

export function cobwebTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(220,220,210,0.55)';
    ctx.lineWidth = 1;
    const spokes = 9;
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * w, Math.sin(a) * h);
      ctx.stroke();
    }
    for (let r = 20; r < w; r += 18 + Math.random() * 10) {
      ctx.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * Math.PI / 2;
        const rr = r * (0.92 + Math.random() * 0.1);
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        i ? ctx.quadraticCurveTo(Math.cos(a - 0.08) * rr * 0.93, Math.sin(a - 0.08) * rr * 0.93, x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  });
}
