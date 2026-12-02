// Procedural furniture and set dressing. Each builder receives a PB (prop builder) whose
// origin is the prop's floor position, rotated so local +Z is the prop's "front".
import * as THREE from 'three';
import { canvasTexture, crayonDrawing, colorMat, glowMat, mat } from '../textures.js';
import { buildItemModel } from '../cosmetics.js';
import { ITEM_MAP } from '/shared/catalog.js';

// ---------- shared plaque atlas: every price tag in the shop shares one texture and one draw call ----------
const PLAQUE = { canvas: null, tex: null, mat: null, n: 0, cols: 8, rows: 16, cw: 128, ch: 48 };
function plaqueMat() {
  if (PLAQUE.mat) return PLAQUE.mat;
  const c = document.createElement('canvas');
  c.width = PLAQUE.cols * PLAQUE.cw;
  c.height = PLAQUE.rows * PLAQUE.ch;
  PLAQUE.canvas = c;
  PLAQUE.tex = new THREE.CanvasTexture(c);
  PLAQUE.tex.colorSpace = THREE.SRGBColorSpace;
  PLAQUE.tex.anisotropy = 4;
  PLAQUE.mat = new THREE.MeshStandardMaterial({ map: PLAQUE.tex, emissiveMap: PLAQUE.tex, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.5, metalness: 0.2 });
  return PLAQUE.mat;
}
function plaque(b, itemId, x, y, z, ry = 0, rx = 0, scale = 1) {
  const it = ITEM_MAP[itemId];
  if (!it) return;
  const m = plaqueMat();
  const i = PLAQUE.n++ % (PLAQUE.cols * PLAQUE.rows);
  const col = i % PLAQUE.cols, row = Math.floor(i / PLAQUE.cols);
  const ctx = PLAQUE.canvas.getContext('2d');
  const px = col * PLAQUE.cw, py = row * PLAQUE.ch, w = PLAQUE.cw, h = PLAQUE.ch;
  const g = ctx.createLinearGradient(px, py, px, py + h);
  g.addColorStop(0, '#2a2218'); g.addColorStop(1, '#14100c');
  ctx.fillStyle = g;
  ctx.fillRect(px, py, w, h);
  ctx.strokeStyle = '#a8803a'; ctx.lineWidth = 3;
  ctx.strokeRect(px + 2, py + 2, w - 4, h - 4);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f0e6d0';
  let size = 17;
  ctx.font = `bold ${size}px "Courier New", monospace`;
  while (ctx.measureText(it.name).width > w - 12 && size > 9) { size--; ctx.font = `bold ${size}px "Courier New", monospace`; }
  ctx.fillText(it.name, px + w / 2, py + 21);
  ctx.fillStyle = '#ffd060';
  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.fillText(it.price ? `${it.price} GOLD` : 'NOT SOLD', px + w / 2, py + 40);
  PLAQUE.tex.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(0.22 * scale, 0.0825 * scale);
  const uv = geo.attributes.uv;
  const u0 = col / PLAQUE.cols, u1 = (col + 1) / PLAQUE.cols, v0 = 1 - (row + 1) / PLAQUE.rows, v1 = 1 - row / PLAQUE.rows;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), v0 + uv.getY(k) * (v1 - v0));
  b.geo(geo, m, x, y, z, rx, ry, 0);
}

function neonTexture(text, sub, color = '#c890ff', w = 1024, h = 320) {
  return canvasTexture(w, h, (ctx) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const main = sub ? h * 0.38 : h * 0.5;
    for (const [blur, alpha] of [[38, 0.55], [18, 0.8], [4, 1]]) {
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
      ctx.fillStyle = alpha < 1 ? color : '#fff4ff';
      ctx.globalAlpha = alpha;
      ctx.font = `bold ${Math.round(h * 0.42)}px "Courier New", monospace`;
      ctx.fillText(text, w / 2, main);
      if (sub) {
        ctx.font = `italic ${Math.round(h * 0.15)}px Georgia, serif`;
        ctx.fillText(sub, w / 2, h * 0.8);
      }
    }
    ctx.globalAlpha = 1;
  });
}
const signCache = new Map();
function neonMat(text, sub, color) {
  const key = text + '|' + sub + '|' + color;
  if (!signCache.has(key)) {
    const m = new THREE.MeshBasicMaterial({ map: neonTexture(text, sub, color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    m.toneMapped = false;
    signCache.set(key, m);
  }
  return signCache.get(key);
}
function wavyCurtain(w, h, folds = 7, depth = 0.05) {
  const g = new THREE.PlaneGeometry(w, h, folds * 4, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * Math.PI * 2 * folds) * depth);
  g.computeVertexNormals();
  return g;
}

const r = (s) => { let x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };

function picture(seed, kind) {
  return canvasTexture(192, 240, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const tones = [['#2a2418', '#4a3a28'], ['#1a1c22', '#3a3020'], ['#30201a', '#151010']][kind % 3];
    g.addColorStop(0, tones[0]);
    g.addColorStop(1, tones[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(200,180,140,0.25)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.42, w * 0.22, h * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,14,10,0.85)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 0.85, w * 0.42, h * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = kind >= 4 ? 'rgba(255,220,60,0.9)' : 'rgba(10,8,6,0.9)';
    ctx.beginPath();
    ctx.arc(w * 0.43, h * 0.4, 4, 0, 7);
    ctx.arc(w * 0.57, h * 0.4, 4, 0, 7);
    ctx.fill();
    if (kind === 4 || kind === 6) {
      ctx.strokeStyle = 'rgba(80,60,40,0.9)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(w * 0.38, h * 0.25); ctx.quadraticCurveTo(w * 0.2, h * 0.05, w * 0.32, h * 0.0);
      ctx.moveTo(w * 0.62, h * 0.25); ctx.quadraticCurveTo(w * 0.8, h * 0.05, w * 0.68, h * 0.0);
      ctx.stroke();
    }
    if (kind === 5) {
      ctx.fillStyle = 'rgba(120,120,120,0.8)';
      ctx.beginPath(); ctx.arc(w * 0.3, h * 0.25, 22, 0, 7); ctx.arc(w * 0.7, h * 0.25, 22, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

function sign(text, fg, bg, w = 512, h = 128, font = 'bold 72px Georgia') {
  return canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
  });
}

function texturedPlane(tex, w, h, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, ...opts });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

export const PROP_BUILDERS = {
  fireplace(b, p, ctx) {
    b.box('brick', 2.6, 1.3, 0.9, 0, 0.65, 0, 0, 0, 0, 1.2);
    b.box('brick', 1.9, 2.7, 0.6, 0, 2.65, -0.15, 0, 0, 0, 1.2);
    b.box('wood_dark', 2.9, 0.12, 1.05, 0, 1.36, 0.05);
    b.box('black', 1.3, 0.85, 0.3, 0, 0.5, 0.32);
    b.box('ash', 1.1, 0.06, 0.5, 0, 0.12, 0.25);
    for (let i = 0; i < 3; i++) b.cyl('wood_dark', 0.06, 0.06, 0.8, -0.2 + i * 0.2, 0.2 + (i % 2) * 0.08, 0.26, 6, 0, 0.3 * i, Math.PI / 2);
    b.sphere('ember', 0.12, 0, 0.18, 0.28, 2.5, 0.4, 1);
    b.box('brass', 0.08, 0.5, 0.08, 0.9, 1.65, 0.3);
    b.box('gold', 0.3, 0.38, 0.06, -0.6, 1.62, 0.25);
    ctx.ember(0, 0.4, 0.3);
  },
  rug(b) {
    b.box('fabric_red', 3.6, 0.015, 2.4, 0, 0.008, 0);
    b.box('fabric_green', 3.0, 0.017, 1.8, 0, 0.009, 0);
  },
  couch(b) {
    b.shadow = true;
    b.box('fabric_red', 2.2, 0.45, 0.95, 0, 0.32, 0, 0, 0, 0, 1);
    b.box('fabric_red', 2.2, 0.7, 0.25, 0, 0.75, -0.36, -0.12, 0, 0, 1);
    b.box('fabric_red', 0.25, 0.65, 0.95, -1.0, 0.5, 0);
    b.box('fabric_red', 0.25, 0.65, 0.95, 1.0, 0.5, 0);
    b.box('fabric_red', 0.95, 0.14, 0.75, -0.48, 0.6, 0.06, 0.05, 0, 0.03);
    b.box('fabric_red', 0.95, 0.14, 0.75, 0.48, 0.6, 0.06, 0, 0, -0.04);
    b.box('fabric_sheet', 0.5, 0.04, 0.3, 0.3, 0.68, 0.1, 0, 0.4, 0);
    for (const [x, z] of [[-1, 0.4], [1, 0.4], [-1, -0.4], [1, -0.4]]) b.cyl('wood_dark', 0.04, 0.03, 0.1, x, 0.05, z, 6);
  },
  armchair(b) {
    b.shadow = true;
    b.box('fabric_green', 0.9, 0.42, 0.85, 0, 0.3, 0);
    b.box('fabric_green', 0.9, 0.75, 0.2, 0, 0.75, -0.35, -0.1);
    b.box('fabric_green', 0.18, 0.55, 0.85, -0.42, 0.5, 0);
    b.box('fabric_green', 0.18, 0.55, 0.85, 0.42, 0.5, 0);
  },
  coffee_table(b) {
    b.shadow = true;
    b.box('wood_mid', 1.2, 0.06, 0.7, 0, 0.45, 0);
    for (const [x, z] of [[-0.5, 0.28], [0.5, 0.28], [-0.5, -0.28], [0.5, -0.28]]) b.box('wood_dark', 0.06, 0.42, 0.06, x, 0.21, z);
    b.cyl('white', 0.05, 0.04, 0.1, 0.2, 0.53, 0.1, 8);
    b.box('paper', 0.3, 0.02, 0.22, -0.25, 0.49, -0.05, 0, 0.3, 0);
    b.cyl('wax', 0.025, 0.025, 0.12, 0.42, 0.54, -0.2, 6);
  },
  tv_stand(b, p, ctx) {
    b.shadow = true;
    b.box('wood_dark', 1.4, 0.55, 0.5, 0, 0.275, 0);
    b.box('black', 0.9, 0.7, 0.55, 0, 0.92, 0);
    b.box('wood_mid', 0.95, 0.75, 0.5, 0, 0.92, -0.05);
    b.cyl('iron', 0.01, 0.01, 0.5, -0.15, 1.5, 0, 4, 0, 0, 0.4);
    b.cyl('iron', 0.01, 0.01, 0.5, 0.15, 1.5, 0, 4, 0, 0, -0.4);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.48), new THREE.MeshBasicMaterial({ color: 0x223322 }));
    b.mesh(screen, -0.03, 0.94, 0.282);
    ctx.tvScreen(screen);
  },
  clock(b, p, ctx) {
    b.shadow = true;
    b.box('wood_dark', 0.55, 2.1, 0.42, 0, 1.05, 0);
    b.box('wood_mid', 0.62, 0.12, 0.48, 0, 2.15, 0);
    b.box('glass', 0.35, 0.9, 0.02, 0, 0.95, 0.215);
    b.cyl('paper', 0.2, 0.2, 0.02, 0, 1.75, 0.215, 20, Math.PI / 2);
    const pend = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 0.01), mat('brass'));
    rod.position.y = -0.3;
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), mat('brass'));
    bob.rotation.x = Math.PI / 2;
    bob.position.y = -0.62;
    pend.add(rod, bob);
    b.mesh(pend, 0, 1.4, 0.18);
    const hands = new THREE.Group();
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.14, 0.005), mat('black'));
    h1.position.y = 0.06;
    const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.18, 0.005), mat('black'));
    h2.position.y = 0.08;
    hands.add(h1, h2);
    b.mesh(hands, 0, 1.75, 0.23);
    ctx.clock(pend, h1, h2);
  },
  desk(b, p) {
    b.shadow = true;
    b.box('wood_mid', 1.6, 0.06, 0.8, 0, 0.76, 0);
    b.box('wood_dark', 0.5, 0.72, 0.75, -0.52, 0.37, 0);
    for (const [x, z] of [[0.74, 0.34], [0.74, -0.34]]) b.box('wood_dark', 0.06, 0.73, 0.06, x, 0.365, z);
    b.box('brass', 0.1, 0.02, 0.02, -0.52, 0.55, 0.385);
    if (p.computer) {
      b.box('white', 0.5, 0.42, 0.45, 0.05, 1.0, -0.08);
      b.box('black', 0.42, 0.32, 0.02, 0.05, 1.02, 0.15);
      b.box('white', 0.45, 0.03, 0.18, 0.05, 0.8, 0.22);
      b.box('white', 0.42, 0.08, 0.32, 0.05, 0.83, -0.1);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.28), glowMat(0x2aff70, 0.9));
      scr.material = new THREE.MeshBasicMaterial({ map: sign('ROOMS > _', '#4aff8a', '#062010', 256, 192, 'bold 34px monospace') });
      b.mesh(scr, 0.05, 1.02, 0.162);
    } else {
      b.box('paper', 0.3, 0.01, 0.22, 0.2, 0.795, 0.05, 0, 0.3, 0);
      b.box('books', 0.35, 0.08, 0.25, -0.3, 0.83, -0.1);
      b.cyl('brass', 0.04, 0.06, 0.35, 0.55, 0.96, -0.2, 8);
    }
  },
  chair(b) {
    b.shadow = true;
    b.box('wood_mid', 0.45, 0.05, 0.45, 0, 0.46, 0);
    b.box('wood_mid', 0.45, 0.55, 0.05, 0, 0.75, -0.2);
    for (const [x, z] of [[-0.19, 0.19], [0.19, 0.19], [-0.19, -0.19], [0.19, -0.19]]) b.box('wood_dark', 0.04, 0.46, 0.04, x, 0.23, z);
  },
  leaderboard(b, p, ctx) {
    b.box('wood_dark', 5.2, 3.2, 0.08, 0, 2.0, 0.04);
    b.box('brass', 5.3, 0.1, 0.12, 0, 3.62, 0.06);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.9), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    b.mesh(board, 0, 2.0, 0.09);
    ctx.leaderboard(board);
  },
  bulletin(b) {
    b.box('wood_dark', 1.7, 1.2, 0.05, 0, 1.6, 0.03);
    b.box('cardboard', 1.55, 1.05, 0.02, 0, 1.6, 0.06);
    const flyer = texturedPlane(sign('1st ANNUAL FREIGHT FEST!', '#7a1a10', '#e8dcc0', 512, 360, 'bold 40px Georgia'), 0.55, 0.4);
    b.mesh(flyer, -0.3, 1.7, 0.075, 0, 0, 0.05);
    for (let i = 0; i < 5; i++) b.box('paper', 0.25, 0.3, 0.005, 0.25 + (i % 3) * 0.22, 1.3 + (i % 2) * 0.45, 0.075, 0, 0, (r(i) - 0.5) * 0.4);
  },
  painting(b, p) {
    b.box('gold', 0.95, 1.18, 0.06, 0, p.y || 2.2, 0.03);
    const pic = texturedPlane(picture(p.art + 3, p.art), 0.8, 1.02);
    b.mesh(pic, 0, p.y || 2.2, 0.065, 0, 0, (r(p.art) - 0.5) * 0.06);
  },
  side_table(b, p) {
    b.shadow = true;
    b.cyl('wood_dark', 0.3, 0.3, 0.04, 0, 0.7, 0, 14);
    b.cyl('wood_dark', 0.04, 0.06, 0.7, 0, 0.35, 0, 8);
    if (p.lamp) {
      b.cyl('brass', 0.08, 0.1, 0.06, 0, 0.75, 0, 10);
      b.cyl('brass', 0.015, 0.015, 0.35, 0, 0.95, 0, 6);
      b.cyl('fabric_sheet', 0.12, 0.2, 0.22, 0, 1.18, 0, 12, 0, 0, 0, true);
    }
  },
  boxes(b, p) {
    b.shadow = true;
    const s = p.small ? 0.75 : 1;
    b.box('cardboard', 0.8 * s, 0.55 * s, 0.75 * s, 0, 0.275 * s, 0);
    b.box('cardboard', 0.6 * s, 0.45 * s, 0.55 * s, 0.05, 0.55 * s + 0.225 * s, 0.03, 0, 0.3, 0);
    b.box('paper', 0.5 * s, 0.01, 0.12, 0, 0.56 * s, 0.2 * s);
  },
  toy_blocks(b) {
    const cols = ['red', 'blue', 'yellow', 'green'];
    for (let i = 0; i < 7; i++) b.box(cols[i % 4], 0.12, 0.12, 0.12, (r(i) - 0.5) * 0.7, 0.06 + (i > 4 ? 0.12 : 0), (r(i + 9) - 0.5) * 0.6, 0, r(i) * 2, 0);
  },
  toy_train(b) {
    for (let i = 0; i < 3; i++) {
      b.box(['red', 'blue', 'green'][i], 0.25, 0.14, 0.12, i * 0.3, 0.09, 0);
      for (const dx of [-0.08, 0.08]) b.cyl('black', 0.035, 0.035, 0.13, i * 0.3 + dx, 0.035, 0, 8, Math.PI / 2);
    }
    b.cyl('red', 0.04, 0.04, 0.1, 0.05, 0.2, 0, 8);
  },
  chandelier(b, p) {
    const s = p.small ? 0.7 : 1;
    b.cyl('iron', 0.01, 0.01, 0.6, 0, 3.7, 0, 4);
    b.torus('brass', 0.45 * s, 0.025, 0, 3.35, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.cyl('brass', 0.03, 0.03, 0.08, Math.cos(a) * 0.45 * s, 3.38, Math.sin(a) * 0.45 * s, 6);
      if (i % 3 !== 1) b.sphere('bulb', 0.045, Math.cos(a) * 0.45 * s, 3.46, Math.sin(a) * 0.45 * s);
    }
    b.cone('brass', 0.15, 0.3, 0, 3.5, 0, 8, Math.PI);
  },
  hatch(b, p, ctx) {
    b.box('trim', 1.4, 0.03, 1.4, 0, 0.012, 0);
    const lid = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 1.2), mat('planks'));
    panel.position.set(0, 0, 0.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 12), mat('iron'));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.03, 1.0);
    lid.add(panel, ring);
    b.mesh(lid, 0, 0.03, -0.6);
    ctx.hatch(lid);
  },
  coat_rack(b) {
    b.cyl('wood_dark', 0.03, 0.03, 1.8, 0, 0.9, 0, 6);
    b.cyl('wood_dark', 0.2, 0.25, 0.05, 0, 0.03, 0, 8);
    for (let i = 0; i < 4; i++) b.cyl('wood_dark', 0.015, 0.015, 0.25, Math.cos(i * 1.57) * 0.1, 1.72, Math.sin(i * 1.57) * 0.1, 4, 0, i * 1.57, 0.7);
    b.box('fabric_green', 0.4, 0.8, 0.12, 0.05, 1.3, 0.12, 0.1, 0, 0.05);
  },
  boots(b) {
    for (let i = 0; i < 4; i++) {
      b.box('rubber', 0.12, 0.25, 0.28, i * 0.18, 0.125, (r(i) - 0.5) * 0.2, 0, r(i) - 0.5, i === 3 ? Math.PI / 2 : 0);
    }
  },
  broken_chair(b) {
    b.box('wood_mid', 0.45, 0.05, 0.45, 0, 0.12, 0, 0.3, 0, 0.5);
    b.box('wood_mid', 0.45, 0.55, 0.05, 0.2, 0.2, -0.3, -1.3, 0, 0);
    b.box('wood_dark', 0.04, 0.46, 0.04, -0.3, 0.02, 0.2, 0, 0, Math.PI / 2);
    b.box('wood_dark', 0.04, 0.3, 0.04, 0.2, 0.15, 0.2);
  },
  porch(b) {
    b.box('planks', 6, 0.04, 2.4, 0, 0.0, 0);
    for (const x of [-2.9, 2.9]) b.cyl('wood_light', 0.07, 0.07, 3.2, x, 1.6, 1.1, 8);
    b.box('wood_dark', 6.2, 0.1, 2.6, 0, 3.25, 0.1);
    b.sphere('bulb', 0.06, 0, 3.12, -0.6);
  },
  bookshelf(b) {
    b.shadow = true;
    b.box('wood_dark', 2.2, 2.6, 0.45, 0, 1.3, 0);
    for (let i = 0; i < 5; i++) {
      b.box('wood_mid', 2.1, 0.04, 0.4, 0, 0.15 + i * 0.52, 0.03);
      b.box('books', 2.0, 0.4, 0.3, 0, 0.37 + i * 0.52, 0.05);
    }
    b.box('books', 0.25, 0.1, 0.3, 0.5, 2.73, 0.05, 0, 0, 0.2);
  },
  reading_chair(b) {
    PROP_BUILDERS.armchair(b);
    b.box('fabric_sheet', 0.6, 0.02, 0.5, 0.05, 0.53, 0.05, 0, 0.3, 0);
  },
  globe(b) {
    b.cyl('wood_dark', 0.2, 0.25, 0.05, 0, 0.02, 0, 10);
    b.cyl('wood_dark', 0.02, 0.02, 0.8, 0, 0.4, 0, 6);
    b.sphere('brass', 0.22, 0, 0.98, 0, 1, 1, 1, 14);
    b.torus('wood_dark', 0.25, 0.015, 0, 0.98, 0, 0, 0, 0.4);
  },
  books_pile(b) {
    for (let i = 0; i < 6; i++) b.box('books', 0.32, 0.06, 0.24, (r(i) - 0.5) * 0.2, 0.03 + i * 0.06, (r(i + 3) - 0.5) * 0.15, 0, r(i) * 3, 0);
    b.box('books', 0.32, 0.06, 0.24, 0.5, 0.03, 0.2, 0, 1, 0);
  },
  old_desk(b) {
    b.shadow = true;
    b.box('wood_dark', 1.6, 0.06, 0.7, 0, 0.76, 0);
    b.box('wood_dark', 0.06, 0.73, 0.65, -0.75, 0.37, 0);
    b.box('wood_dark', 0.06, 0.73, 0.65, 0.75, 0.37, 0);
    b.box('metal_dark', 0.5, 0.42, 0.45, 0, 1.0, -0.05);
    b.box('black', 0.42, 0.32, 0.02, 0, 1.02, 0.18);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.28), new THREE.MeshBasicMaterial({ map: sign('F.E.S.T.', '#ff5030', '#140404', 256, 192, 'bold 50px monospace') }));
    b.mesh(scr, 0, 1.02, 0.192);
    b.box('paper', 0.25, 0.01, 0.3, 0.55, 0.795, 0.1, 0, 0.3, 0);
    for (let i = 0; i < 3; i++) b.cyl('white', 0.02, 0.02, 0.15 + i * 0.05, -0.6 + i * 0.08, 0.86 + i * 0.02, 0.15, 6);
  },
  cabinet(b) {
    b.shadow = true;
    b.box('wood_dark', 1.0, 1.9, 0.6, 0, 0.95, 0);
    b.box('wood_mid', 0.46, 1.6, 0.02, -0.24, 1.0, 0.31);
    b.box('wood_mid', 0.46, 1.6, 0.02, 0.24, 1.0, 0.31);
    b.box('iron', 0.12, 0.16, 0.03, 0, 1.0, 0.33);
    b.cyl('brass', 0.02, 0.02, 0.04, 0, 1.0, 0.34, 6, Math.PI / 2);
  },
  small_table(b) {
    b.shadow = true;
    b.box('wood_mid', 1.0, 0.05, 0.7, 0, 0.7, 0);
    for (const [x, z] of [[-0.45, 0.3], [0.45, 0.3], [-0.45, -0.3], [0.45, -0.3]]) b.box('wood_dark', 0.05, 0.68, 0.05, x, 0.34, z);
    b.box('paper', 0.22, 0.005, 0.3, 0, 0.728, 0, 0, 0.2, 0);
    b.cyl('white', 0.025, 0.025, 0.14, 0.35, 0.8, -0.2, 6);
  },
  lever(b) {
    b.box('iron', 0.18, 0.3, 0.05, 0, 1.2, 0.03);
    b.cyl('iron', 0.015, 0.015, 0.25, 0, 1.28, 0.1, 6, 0.6);
    b.sphere('red', 0.035, 0, 1.38, 0.17);
  },
  staff_terminal(b) {
    b.shadow = true;
    b.box('metal_dark', 1.4, 1.0, 0.7, 0, 0.5, 0);
    b.box('metal_dark', 1.3, 0.8, 0.12, 0, 1.45, -0.25, -0.2);
    b.box('staff_glow', 1.4, 0.03, 0.72, 0, 1.0, 0);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.62), new THREE.MeshBasicMaterial({ map: sign('STAFF PANEL', '#40ff80', '#03140a', 512, 280, 'bold 64px monospace') }));
    b.mesh(scr, 0, 1.46, -0.18, -0.2);
  },
  display_case(b, p, ctx) {
    b.shadow = true;
    b.box('metal_dark', 1.0, 0.9, 0.8, 0, 0.45, 0);
    b.box('glass', 0.95, 0.8, 0.75, 0, 1.3, 0);
    b.box('staff_glow', 1.0, 0.02, 0.8, 0, 0.91, 0);
    b.box('metal_dark', 1.0, 0.05, 0.8, 0, 1.72, 0);
    if (p.item) ctx.itemDisplay(p.item, 0, 1.25, 0, 0.9);
  },
  staff_mannequin(b, p, ctx) {
    b.cyl('metal_dark', 0.3, 0.35, 0.08, 0, 0.04, 0, 12);
    b.cyl('staff_glow', 0.31, 0.31, 0.01, 0, 0.085, 0, 16);
    ctx.mannequin('staff_suit', 0, 0.08, 0, true);
  },
  staff_sign(b) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: sign('STAFF', '#4aff8a', '#021006', 512, 128, 'bold 96px Arial') }));
    s.material.toneMapped = false;
    b.mesh(s, 0, 2.9, 0.02);
    b.box('staff_glow', 1.5, 0.03, 0.04, 0, 3.1, 0.02);
    b.box('staff_glow', 1.5, 0.03, 0.04, 0, 2.7, 0.02);
  },
  keypad(b, p) {
    const y = p.y || 1.35;
    b.box('metal_dark', 0.22, 0.32, 0.05, 0, y, 0.03);
    for (let i = 0; i < 12; i++) b.box('steel', 0.045, 0.035, 0.01, -0.06 + (i % 3) * 0.06, y + 0.07 - Math.floor(i / 3) * 0.05, 0.06);
    b.box('bulb_red', 0.15, 0.03, 0.01, 0, y + 0.12, 0.06);
    if (p.scanner) {
      b.box('metal_dark', 0.25, 0.25, 0.05, 0, y + 0.45, 0.03);
      b.box('bulb_green', 0.18, 0.18, 0.01, 0, y + 0.45, 0.06);
    }
  },
  crate(b, p) {
    b.shadow = true;
    const s = p.small ? 0.75 : 1;
    b.box('planks', 0.9 * s, 0.9 * s, 0.9 * s, 0, 0.45 * s, 0);
    for (const y of [0.1, 0.8]) b.box('wood_dark', 0.92 * s, 0.08 * s, 0.92 * s, 0, y * s, 0);
  },
  armor_stand(b, p, ctx) {
    b.cyl('metal_dark', 0.32, 0.38, 0.1, 0, 0.05, 0, 12);
    b.cyl('gold', 0.33, 0.33, 0.012, 0, 0.105, 0, 16);
    ctx.mannequin(p.item, 0, 0.1, 0, false);
    ctx.armorLight(p.item);
  },
  gold_pile(b) {
    for (let i = 0; i < 30; i++) b.cyl('gold', 0.05, 0.05, 0.012, (r(i) - 0.5) * 1.0, 0.01 + r(i + 1) * 0.25 * (1 - Math.abs(r(i) - 0.5) * 2), (r(i + 2) - 0.5) * 0.8, 10, (r(i) - 0.5) * 0.5);
    b.box('wood_dark', 0.6, 0.35, 0.4, 0.3, 0.17, 0.2, 0, 0.4, 0);
    b.box('gold', 0.5, 0.04, 0.3, 0.3, 0.37, 0.2, 0, 0.4, 0);
  },
  counter(b, p, ctx) {
    b.shadow = true;
    b.box('wood_dark', 4.0, 1.0, 0.9, 0, 0.5, 0);
    b.box('wood_mid', 4.1, 0.06, 1.0, 0, 1.03, 0);
    b.box('glass', 3.6, 0.5, 0.02, 0, 0.6, 0.46);
    b.box('shop_glow', 3.9, 0.02, 0.02, 0, 0.08, 0.46);
    // brass register, bell, ledger and a little lamp
    b.box('brass', 0.5, 0.25, 0.35, -1.3, 1.18, -0.1);
    b.box('black', 0.3, 0.1, 0.02, -1.3, 1.24, 0.08);
    b.sphere('brass', 0.05, -0.6, 1.08, 0.25, 1, 0.55, 1);
    b.box('paper', 0.32, 0.01, 0.22, 0.4, 1.065, 0.1, 0, 0.3, 0);
    b.box('wood_dark', 0.33, 0.012, 0.23, 0.4, 1.06, 0.1, 0, 0.3, 0);
    b.cyl('brass', 0.07, 0.09, 0.03, 1.5, 1.075, -0.15);
    b.cyl('brass', 0.008, 0.008, 0.38, 1.5, 1.27, -0.15);
    b.cone('velvet', 0.11, 0.12, 1.5, 1.48, -0.15, 12);
    b.sphere('bulb', 0.03, 1.5, 1.43, -0.15);
    // gloves on little stands under the glass
    ['glowing_gloves', 'robot_hands', 'gold_gloves', 'claw_gloves'].forEach((id, i) => {
      ctx.itemBake(id, -1.2 + i * 0.8, 0.62, 0.2, 0.2);
      plaque(b, id, -1.2 + i * 0.8, 0.22, 0.475, 0, 0, 0.9);
    });
  },
  shop_shelf(b, p, ctx) {
    b.shadow = true;
    b.box('wood_dark', 2.2, 2.4, 0.08, 0, 1.2, -0.21);
    for (const x of [-1.07, 1.07]) b.box('wood_dark', 0.06, 2.4, 0.5, x, 1.2, 0);
    for (let i = 0; i < 4; i++) b.box('wood_mid', 2.1, 0.04, 0.45, 0, 0.5 + i * 0.6, 0.03);
    b.box('shop_glow', 2.1, 0.015, 0.015, 0, 2.36, 0.23);
    const items = p.items || ['top_hat', 'cat_ears', 'lantern', 'mini_backpack', 'flashlight', 'devil_horns', 'oversized_glasses', 'glow_stick'];
    items.forEach((id, i) => {
      const x = -0.7 + (i % 4) * 0.47, y = 1.1 + Math.floor(i / 4) * 0.6;
      b.cyl('velvet', 0.06, 0.07, 0.05, x, y - 0.06 + 0.025, 0.02);
      ctx.itemBake(id, x, y + 0.14, 0.02, 0.3);
      plaque(b, id, x, y - 0.035, 0.256, 0, 0, 0.85);
    });
  },
  mannequin(b, p, ctx) {
    b.cyl('wood_dark', 0.25, 0.3, 0.06, 0, 0.03, 0, 10);
    ctx.mannequin(p.items || p.item, 0, 0.06, 0, false);
  },
  outfit_mannequin(b, p, ctx) {
    b.shadow = true;
    b.cyl('wood_dark', 0.27, 0.31, 0.08, 0, 0.04, 0, 16);
    b.torus('brass', 0.29, 0.012, 0, 0.081, 0, Math.PI / 2);
    b.cyl('brass', 0.02, 0.02, 0.06, 0, 0.1, 0, 6);
    ctx.mannequin(p.items, 0, 0.08, 0, false);
    plaque(b, p.items[0], 0, 0.06, 0.305, 0, -0.5, 0.85);
  },
  display_stage(b, p, ctx) {
    b.shadow = true;
    b.cyl('wood_dark', 1.05, 1.1, 0.16, 0, 0.08, 0, 32);
    b.torus('brass', 1.06, 0.015, 0, 0.16, 0, Math.PI / 2);
    b.cyl('velvet', 1.0, 1.0, 0.012, 0, 0.166, 0, 32);
    b.torus('shop_glow', 1.11, 0.01, 0, 0.02, 0, Math.PI / 2);
    (p.looks || []).forEach((look, k) => {
      const a = (k / 3) * Math.PI * 2 + Math.PI;
      const x = Math.sin(a) * 0.62, z = Math.cos(a) * 0.62;
      ctx.mannequin(look, x, 0.17, z, false, a + Math.PI);
      plaque(b, look[0], Math.sin(a) * 1.11, 0.09, Math.cos(a) * 1.11, a, 0, 0.9);
    });
    // soft spotlight cone from the ceiling
    const beam = new THREE.MeshBasicMaterial({ color: 0xb898ff, transparent: true, opacity: 0.028, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    b.geo(new THREE.ConeGeometry(1.15, 3.6, 24, 1, true), beam, 0, 2.0, 0);
    b.cyl('metal_dark', 0.12, 0.16, 0.18, 0, 3.86, 0, 12);
    b.sphere('fluoro', 0.07, 0, 3.77, 0);
  },
  glass_case(b, p, ctx) {
    b.shadow = true;
    b.box('wood_dark', 0.7, 0.84, 0.7, 0, 0.44, 0);
    b.box('trim', 0.74, 0.06, 0.74, 0, 0.03, 0);
    b.box('brass', 0.72, 0.025, 0.72, 0, 0.87, 0);
    b.box('velvet', 0.6, 0.012, 0.6, 0, 0.888, 0);
    b.shadow = false;
    for (const x of [-0.335, 0.335]) for (const z of [-0.335, 0.335]) b.box('brass', 0.018, 0.62, 0.018, x, 1.2, z);
    b.box('brass', 0.72, 0.025, 0.72, 0, 1.52, 0);
    b.box('shop_glow', 0.6, 0.012, 0.012, 0, 1.495, 0.31);
    b.box('glass', 0.66, 0.6, 0.66, 0, 1.2, 0);
    b.cyl('velvet', 0.07, 0.09, 0.07, 0, 0.93, 0, 12);
    ctx.itemBake(p.item, 0, 1.2, 0, 0.4);
    plaque(b, p.item, 0, 0.7, 0.352);
  },
  pet_shelf(b, p, ctx) {
    b.shadow = true;
    b.box('wood_dark', 2.0, 2.2, 0.06, 0, 1.1, -0.2);
    for (const x of [-0.98, 0.98]) b.box('wood_dark', 0.05, 2.2, 0.42, x, 1.1, 0);
    for (let i = 0; i < 3; i++) b.box('wood_mid', 1.95, 0.04, 0.4, 0, 0.5 + i * 0.6, 0);
    b.box('teal_glow', 1.9, 0.015, 0.015, 0, 2.16, 0.2);
    (p.items || []).forEach((id, i) => {
      const x = -0.7 + (i % 4) * 0.47, y = 0.52 + Math.floor(i / 4) * 0.6;
      // each pet lives in a glass jar
      b.cyl('glass', 0.14, 0.14, 0.34, x, y + 0.19, 0.02, 14);
      b.cyl('brass', 0.145, 0.145, 0.025, x, y + 0.37, 0.02, 14);
      ctx.itemBake(id, x, y + 0.2, 0.02, 0.2);
      plaque(b, id, x, y + 0.04, 0.215, 0, 0, 0.8);
    });
  },
  tool_rack(b, p, ctx) {
    b.shadow = true;
    b.box('pegboard', 1.9, 1.3, 0.04, 0, 1.55, -0.1);
    b.box('wood_dark', 1.96, 0.06, 0.08, 0, 2.22, -0.08);
    b.box('wood_dark', 1.96, 0.06, 0.08, 0, 0.88, -0.08);
    (p.items || []).forEach((id, i) => {
      const x = -0.7 + (i % 4) * 0.47, y = 1.7 - Math.floor(i / 4) * 0.5;
      b.cyl('steel', 0.006, 0.006, 0.08, x, y + 0.14, -0.04, 6, Math.PI / 2);
      ctx.itemBake(id, x, y, -0.02, 0.28);
      plaque(b, id, x, y - 0.19, -0.075, 0, 0, 0.8);
    });
  },
  fitting_room(b, p, ctx) {
    b.shadow = true;
    for (const x of [-0.65, 0.65]) b.box('wood_dark', 0.06, 2.35, 1.4, x, 1.175, 0);
    b.box('wood_dark', 1.36, 0.14, 0.1, 0, 2.3, 0.66);
    b.cyl('brass', 0.012, 0.012, 1.3, 0, 2.2, 0.64, 8, 0, 0, Math.PI / 2);
    b.geo(wavyCurtain(0.55, 2.05, 6, 0.045), 'curtain', -0.36, 1.16, 0.64);
    // mirror with a brass frame, stool and a coat hook
    b.box('brass', 0.66, 1.58, 0.03, 0, 1.25, -0.67);
    b.box('mirror', 0.6, 1.5, 0.02, 0, 1.25, -0.655);
    b.cyl('velvet', 0.16, 0.16, 0.06, 0.38, 0.46, -0.35, 14);
    for (const [dx, dz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) b.cyl('brass', 0.01, 0.01, 0.43, 0.38 + dx, 0.215, -0.35 + dz, 5);
    b.cyl('brass', 0.008, 0.008, 0.08, 0.55, 1.75, -0.6, 5, Math.PI / 2);
    b.sphere('bulb', 0.035, 0, 2.18, -0.55);
    b.geo(new THREE.PlaneGeometry(0.6, 0.15), neonMat('FITTING', null, '#ffb0e0'), 0, 2.48, 0.72);
  },
  neon_sign(b, p) {
    const w = p.small ? 1.1 : 2.6, h = w * 0.3125;
    b.box('wood_dark', w + 0.14, h + 0.1, 0.04, 0, p.y || 3.1, 0.03);
    b.geo(new THREE.PlaneGeometry(w, h), neonMat(p.text, p.sub, p.color || (p.small ? '#80fff0' : '#c890ff')), 0, p.y || 3.1, 0.06);
  },
  ceiling_beams(b) {
    // exposed beams with buzzing fluorescent tubes, like the old station lobby
    for (let i = 0; i < 5; i++) {
      const z = -4.8 + i * 2.4;
      b.box('wood_dark', 12, 0.2, 0.16, 0, 3.88, z);
    }
    for (const x of [-3, 3]) b.box('wood_dark', 0.16, 0.16, 12, x, 3.76, 0);
    for (const [x, z] of [[-3, -3.6], [3, -3.6], [-3, 1.2], [3, 1.2], [0, 3.6]]) {
      b.box('metal_dark', 1.3, 0.05, 0.16, x, 3.66, z);
      b.cyl('fluoro', 0.022, 0.022, 1.2, x, 3.62, z, 8, 0, 0, Math.PI / 2);
    }
  },
  shop_rug(b) {
    b.box('velvet', 4.6, 0.012, 1.3, 0, 0.007, -0.8);
    b.box('brass', 4.6, 0.014, 0.03, 0, 0.008, -1.45);
    b.box('brass', 4.6, 0.014, 0.03, 0, 0.008, -0.15);
  },
  shopkeeper(b, p, ctx) {
    // the shopkeeper never moves while you look at it
    b.cyl('wood_dark', 0.27, 0.31, 0.08, 0, 0.04, 0, 14);
    ctx.mannequin(['tuxedo', 'cool_shades'], 0, 0.08, 0, { noHead: true });
    ctx.shopkeeperHead(0, 1.68, 0);
  },
  shop_sign(b) {
    b.box('wood_dark', 1.74, 0.5, 0.04, 0, 3.05, 0.02);
    b.geo(new THREE.PlaneGeometry(1.6, 0.5), neonMat('SHOP', null, '#c890ff'), 0, 3.05, 0.05);
  },
  pedestal(b, p, ctx) {
    b.cyl('metal_dark', 0.25, 0.3, 1.0, 0, 0.5, 0, 10);
    b.cyl('gold', 0.27, 0.27, 0.02, 0, 1.0, 0, 14);
    ctx.itemDisplay(p.item, 0, 1.25, 0, 0.7, false, true);
  },
  toy_chest(b) {
    b.shadow = true;
    b.box('wood_light', 1.2, 0.55, 0.6, 0, 0.275, 0);
    b.box('wood_mid', 1.22, 0.06, 0.62, 0, 0.6, -0.05, -0.4);
    b.box('red', 0.15, 0.15, 0.15, 0.3, 0.6, 0.15);
    b.sphere('yellow', 0.09, -0.2, 0.6, 0.1);
  },
  rocking_horse(b) {
    b.torus('wood_mid', 0.5, 0.03, 0, 0.05, 0, 0, 0, Math.PI, Math.PI);
    b.box('wood_light', 0.75, 0.25, 0.22, 0, 0.55, 0);
    b.box('wood_light', 0.14, 0.4, 0.16, 0.38, 0.75, 0, 0, 0, -0.4);
    b.box('wood_light', 0.3, 0.16, 0.14, 0.5, 0.95, 0, 0, 0, -0.2);
    b.box('red', 0.04, 0.3, 0.18, 0.3, 0.85, 0);
    for (const x of [-0.25, 0.25]) for (const z of [-0.08, 0.08]) b.box('wood_light', 0.06, 0.4, 0.06, x, 0.3, z, 0, 0, x * 0.4);
  },
  small_bed(b) {
    b.shadow = true;
    b.box('wood_light', 2.0, 0.35, 1.0, 0, 0.175, 0);
    b.box('fabric_sheet', 1.9, 0.15, 0.95, 0, 0.42, 0);
    b.box('white', 0.45, 0.12, 0.7, -0.7, 0.55, 0);
    b.box('pink', 1.1, 0.06, 0.98, 0.3, 0.52, 0, 0, 0, 0.03);
    b.box('wood_light', 0.06, 0.9, 1.0, -0.98, 0.45, 0);
  },
  dollhouse(b) {
    b.shadow = true;
    b.box('pink', 1.2, 0.9, 0.55, 0, 0.45, 0);
    b.box('red', 1.3, 0.05, 0.4, 0, 1.05, 0.1, 0.6);
    b.box('red', 1.3, 0.05, 0.4, 0, 1.05, -0.1, -0.6);
    for (let i = 0; i < 4; i++) b.box('black', 0.18, 0.18, 0.01, -0.35 + (i % 2) * 0.7, 0.3 + Math.floor(i / 2) * 0.35, 0.28);
  },
  kids_table(b) {
    b.shadow = true;
    b.box('yellow', 1.0, 0.05, 1.0, 0, 0.58, 0);
    for (const [x, z] of [[-0.45, 0.45], [0.45, 0.45], [-0.45, -0.45], [0.45, -0.45]]) b.box('blue', 0.06, 0.56, 0.06, x, 0.28, z);
    for (const [x, z] of [[0, 0.75], [0.75, 0]]) { b.box('red', 0.35, 0.04, 0.35, x, 0.32, z); b.box('red', 0.35, 0.35, 0.04, x, 0.5, z + (z ? 0.15 : 0)); }
    b.cyl('white', 0.06, 0.06, 0.03, -0.2, 0.62, 0.2, 10);
  },
  crayon_drawing(b, p) {
    const pic = texturedPlane(crayonDrawing(p.art + 40, p.art), 0.5, 0.4);
    b.mesh(pic, 0, p.y || 1.4, 0.005, 0, 0, (r(p.art) - 0.5) * 0.3);
  },
  trampoline(b, p, ctx) {
    b.shadow = true;
    b.torus('iron', 1.9, 0.05, 0, 0.75, 0, Math.PI / 2);
    b.cyl('rubber', 1.8, 1.8, 0.02, 0, 0.72, 0, 24);
    b.cyl('fabric_red', 1.95, 1.95, 0.12, 0, 0.78, 0, 24, 0, 0, 0, true);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.cyl('rust', 0.03, 0.03, 0.8, Math.cos(a) * 1.85, 0.38, Math.sin(a) * 1.85, 6, 0, 0, i % 2 ? 0.12 : -0.1);
    }
    b.box('rubber', 1.0, 0.02, 0.8, 0.4, 0.73, 0.3, 0.2, 0.4, 0.1);
    b.box('dirt', 3.2, 0.01, 3.2, 0, 0.005, 0);
    ctx.lairEyes(0, 0.25, 0);
  },
  swing_set(b, p, ctx) {
    b.shadow = true;
    for (const x of [-2.2, 2.2]) {
      b.cyl('rust', 0.06, 0.06, 2.9, x, 1.4, -0.7, 8, 0.45);
      b.cyl('rust', 0.06, 0.06, 2.9, x, 1.4, 0.7, 8, -0.45);
    }
    b.cyl('rust', 0.07, 0.07, 4.6, 0, 2.62, 0, 8, 0, 0, Math.PI / 2);
    for (const x of [-1.0, 1.0]) {
      const sw = new THREE.Group();
      for (const dx of [-0.25, 0.25]) {
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.0, 4), mat('iron'));
        ch.position.set(dx, -1.0, 0);
        sw.add(ch);
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.22), mat('rubber'));
      seat.position.y = -2.0;
      sw.add(seat);
      b.mesh(sw, x, 2.6, 0);
      ctx.swing(sw, x);
    }
  },
  shed_roof(b) {
    b.shadow = true;
    b.box('wood_dark', 9.2, 0.1, 4.8, 0, 3.75, -2.1, -0.35);
    b.box('wood_dark', 9.2, 0.1, 4.8, 0, 3.75, 2.1, 0.35);
    b.box('planks', 8.2, 0.06, 8.2, 0, 0.01, 0);
    b.box('wood_dark', 0.2, 1.4, 8, -4.0, 3.7, 0);
    b.box('wood_dark', 0.2, 1.4, 8, 4.0, 3.7, 0);
    b.sphere('bulb', 0.06, -4.2, 2.6, -1.0);
  },
  workbench(b) {
    b.shadow = true;
    b.box('wood_mid', 1.4, 0.08, 0.7, 0, 0.9, 0);
    for (const [x, z] of [[-0.62, 0.28], [0.62, 0.28], [-0.62, -0.28], [0.62, -0.28]]) b.box('wood_dark', 0.08, 0.9, 0.08, x, 0.45, z);
    b.box('wood_dark', 1.3, 0.04, 0.6, 0, 0.3, 0);
    b.box('rust', 0.3, 0.12, 0.12, -0.3, 1.0, 0.1);
    b.cyl('iron', 0.015, 0.015, 0.3, 0.4, 0.95, 0.05, 6, 0, 0, Math.PI / 2);
  },
  shed_shelf(b) {
    b.box('wood_dark', 1.6, 1.8, 0.45, 0, 0.9, 0);
    for (let i = 0; i < 4; i++) b.box('wood_mid', 1.5, 0.03, 0.4, 0, 0.2 + i * 0.5, 0.02);
    b.cyl('rust', 0.12, 0.12, 0.25, -0.4, 0.86, 0.02, 10);
    b.box('cardboard', 0.4, 0.3, 0.3, 0.35, 0.37, 0.02);
    b.cyl('red', 0.08, 0.08, 0.3, 0.2, 1.37, 0.02, 8);
  },
  tools_wall(b) {
    b.box('planks', 3.0, 1.0, 0.03, 0, 1.6, 0.03);
    b.cyl('wood_mid', 0.02, 0.02, 1.0, -1, 1.5, 0.07, 6);
    b.box('rust', 0.25, 0.08, 0.02, -1, 2.0, 0.07);
    b.cyl('wood_mid', 0.02, 0.02, 0.9, 0, 1.55, 0.07, 6, 0, 0, 0.3);
    b.box('iron', 0.3, 0.2, 0.02, 0.12, 1.95, 0.07, 0, 0, 0.3);
    b.torus('rubber', 0.2, 0.03, 1.0, 1.6, 0.07);
  },
  tree(b, p) {
    b.shadow = true;
    const s = 0.85 + r(p.x) * 0.5;
    b.geo(new THREE.CylinderGeometry(0.18 * s, 0.38 * s, 6 * s, 8), 'bark', 0, 3 * s, 0);
    const branches = 7;
    for (let i = 0; i < branches; i++) {
      const a = r(p.x + i) * Math.PI * 2, h = (2.5 + r(p.z + i) * 3) * s, len = (1.5 + r(i * 3 + p.x) * 2) * s;
      b.geo(new THREE.CylinderGeometry(0.03 * s, 0.11 * s, len, 5), 'bark', Math.cos(a) * len * 0.4, h + len * 0.3, Math.sin(a) * len * 0.4, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      b.geo(new THREE.CylinderGeometry(0.01, 0.04 * s, len * 0.6, 4), 'bark', Math.cos(a) * len * 0.85, h + len * 0.75, Math.sin(a) * len * 0.85, Math.sin(a + 0.5) * 0.4, 0, -Math.cos(a + 0.5) * 0.4);
    }
    for (let i = 0; i < 4; i++) b.cyl('bark', 0.08, 0.14, 1.2, Math.cos(i * 1.6) * 0.45, 0.15, Math.sin(i * 1.6) * 0.45, 5, Math.sin(i * 1.6) * 1.2, 0, -Math.cos(i * 1.6) * 1.2);
  },
  gnome(b) {
    b.cone('red', 0.12, 0.3, 0, 0.62, 0, 8);
    b.sphere('pink', 0.1, 0, 0.42, 0);
    b.sphere('white', 0.08, 0, 0.36, 0.05, 1, 1.3, 0.8);
    b.cyl('blue', 0.13, 0.16, 0.3, 0, 0.15, 0, 8);
    b.box('dirt', 0.4, 0.02, 0.4, 0, 0.01, 0, 0, 0.3, 0);
  },
  pinwheel(b, p, ctx) {
    b.cyl('rust', 0.012, 0.012, 1.0, 0, 0.5, 0, 4);
    const w = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.12), colorMat([0xb03030, 0x3060b0, 0xc0a030, 0x30a050][i], { side: THREE.DoubleSide }));
      blade.position.set(Math.cos(i * 1.57) * 0.09, Math.sin(i * 1.57) * 0.09, 0);
      blade.rotation.z = i * 1.57;
      blade.rotation.y = 0.4;
      w.add(blade);
    }
    b.mesh(w, 0, 1.0, 0.03);
    ctx.spin(w, 2);
  },
  old_bike(b) {
    b.shadow = true;
    for (const x of [-0.55, 0.55]) b.torus('rubber', 0.32, 0.03, x, 0.12, 0, Math.PI / 2 - 0.05, 0, 0);
    b.cyl('rust', 0.02, 0.02, 1.1, 0, 0.2, 0, 6, 0, 0, Math.PI / 2 - 0.3);
    b.cyl('rust', 0.02, 0.02, 0.6, 0.1, 0.25, 0.05, 6, 0, 0, 0.8);
    b.box('rubber', 0.2, 0.05, 0.1, -0.2, 0.42, 0.05);
  },
  birdbath(b) {
    b.cyl('concrete', 0.1, 0.18, 0.8, 0, 0.4, 0, 8);
    b.cyl('concrete', 0.4, 0.3, 0.1, 0, 0.85, 0, 12);
    b.cyl('dirt', 0.33, 0.33, 0.01, 0, 0.9, 0, 12);
  },
  wheelbarrow(b) {
    b.shadow = true;
    b.box('rust', 0.9, 0.35, 0.6, 0, 0.5, 0, 0, 0, 0.1);
    b.torus('rubber', 0.18, 0.04, 0.6, 0.18, 0, 0, 0, 0);
    for (const z of [-0.25, 0.25]) b.cyl('wood_mid', 0.02, 0.02, 1.2, -0.3, 0.45, z, 6, 0, 0, Math.PI / 2 + 0.25);
  },
  toy_truck(b) {
    b.box('yellow', 0.4, 0.15, 0.22, 0, 0.12, 0, 0, 0, 0.2);
    b.box('yellow', 0.15, 0.12, 0.2, 0.15, 0.24, 0, 0, 0, 0.2);
    for (const x of [-0.12, 0.12]) b.cyl('black', 0.05, 0.05, 0.25, x, 0.05, 0, 8, Math.PI / 2);
  },
  metal_shelf(b) {
    b.shadow = true;
    for (const x of [-1.25, 1.25]) for (const z of [-0.27, 0.27]) b.box('iron', 0.04, 2.1, 0.04, x, 1.05, z);
    for (let i = 0; i < 5; i++) b.box('iron', 2.6, 0.03, 0.6, 0, 0.1 + i * 0.45, 0);
    const things = ['cardboard', 'rust', 'paper', 'cardboard', 'books'];
    for (let i = 0; i < 10; i++) {
      const lv = i % 5;
      if (r(i + b.base.elements[12]) < 0.35) continue;
      b.box(things[i % 5], 0.35 + r(i) * 0.3, 0.25 + r(i + 1) * 0.15, 0.4, -0.9 + (i % 4) * 0.6 + r(i) * 0.1, 0.1 + lv * 0.45 + 0.15, 0);
    }
  },
  box_stack(b) {
    b.shadow = true;
    b.box('cardboard', 1.0, 0.6, 0.8, 0, 0.3, 0.1);
    b.box('cardboard', 0.9, 0.55, 0.7, 0.05, 0.875, 0.05, 0, 0.15, 0);
    b.box('cardboard', 0.7, 0.45, 0.6, -0.05, 1.375, 0.1, 0, -0.2, 0);
    b.box('cardboard', 0.6, 0.4, 0.5, 0.1, 0.2, -0.45, 0, 0.5, 0);
  },
  covered_sofa(b) {
    b.shadow = true;
    b.box('fabric_sheet', 2.2, 0.55, 0.9, 0, 0.32, 0);
    b.box('fabric_sheet', 2.2, 0.6, 0.3, 0, 0.8, -0.3, -0.15);
    b.box('fabric_sheet', 2.3, 0.4, 1.0, 0, 0.2, 0.02, 0, 0, 0.02);
  },
  wardrobe(b) {
    b.shadow = true;
    b.box('wood_dark', 1.2, 2.2, 0.6, 0, 1.1, 0);
    b.box('wood_mid', 0.56, 1.9, 0.02, -0.29, 1.15, 0.31, 0, -0.25, 0);
    b.box('wood_mid', 0.56, 1.9, 0.02, 0.29, 1.15, 0.31);
  },
  washer(b) {
    b.shadow = true;
    b.box('white', 0.7, 0.9, 0.7, 0, 0.45, 0);
    b.cyl('glass', 0.22, 0.22, 0.02, 0, 0.5, 0.36, 16, Math.PI / 2);
    b.box('rust', 0.7, 0.1, 0.02, 0, 0.82, 0.36);
  },
  toys_pile(b) {
    PROP_BUILDERS.toy_blocks(b);
    b.sphere('red', 0.12, 0.3, 0.12, 0.2);
    b.box('pink', 0.1, 0.3, 0.06, -0.3, 0.05, 0.1, Math.PI / 2, 0, 0.4);
  },
  ladder(b) {
    for (const x of [-0.25, 0.25]) b.box('wood_mid', 0.06, 4.2, 0.06, x, 2.0, 0, -0.08);
    for (let i = 0; i < 12; i++) b.box('wood_mid', 0.5, 0.04, 0.05, 0, 0.25 + i * 0.33, 0.02 - i * 0.027);
  },
  drawing_box(b, p) {
    b.shadow = true;
    b.box('cardboard', 0.8, 0.45, 0.6, 0, 0.225, 0);
    for (let i = 0; i < 6; i++) b.box('paper', 0.35, 0.005, 0.28, (r(i + p.x) - 0.5) * 0.5, 0.46 + i * 0.004, (r(i + p.z) - 0.5) * 0.3, 0, r(i) * 2, 0);
  },
  wall_drawings(b, p) {
    for (let i = 0; i < 4; i++) {
      const pic = texturedPlane(crayonDrawing(i + 70 + Math.round(p.x), i + Math.round(Math.abs(p.z))), 0.45, 0.35);
      b.mesh(pic, -1.5 + i, 1.3 + (i % 2) * 0.4, 0.005, 0, 0, (r(i) - 0.5) * 0.3);
    }
  },
  boiler(b, p, ctx) {
    b.shadow = true;
    b.cyl('rust', 1.1, 1.1, 2.6, 0, 1.4, 0, 16);
    b.cyl('iron', 1.15, 1.15, 0.12, 0, 0.1, 0, 16);
    b.cyl('iron', 1.15, 1.15, 0.12, 0, 2.7, 0, 16);
    b.sphere('rust', 1.1, 0, 2.7, 0, 1, 0.3, 1, 16);
    b.box('iron', 0.6, 0.5, 0.2, 0, 0.8, 1.1);
    b.box('ember', 0.4, 0.2, 0.02, 0, 0.75, 1.21);
    b.cyl('brass', 0.12, 0.12, 0.05, 0.5, 1.8, 1.05, 12, Math.PI / 2);
    b.cyl('iron', 0.18, 0.18, 1.2, 0, 3.3, 0, 8);
    ctx.steam(0.6, 2.6, 0.9);
    ctx.boilerLight();
  },
  pipes(b) {
    for (let i = 0; i < 4; i++) b.cyl(i % 2 ? 'rust' : 'iron', 0.06, 0.06, 7.8, 0, 3.2 - i * 0.18, -9 + i * 0.25, 8, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) b.cyl('iron', 0.07, 0.07, 3.4, -3.6 + i * 1.6, 1.7, -9.7, 8);
    b.cyl('rust', 0.05, 0.05, 20, -4, 3.45, 0, 6, Math.PI / 2);
  },
  bunker_panel(b) {
    b.box('rust', 0.5, 0.8, 0.04, 0, 1.3, 0.02);
    b.box('metal_dark', 0.22, 0.32, 0.05, 0, 1.35, 0.06);
    for (let i = 0; i < 12; i++) b.box('steel', 0.045, 0.035, 0.01, -0.06 + (i % 3) * 0.06, 1.42 - Math.floor(i / 3) * 0.05, 0.09);
    b.box('bulb_red', 0.15, 0.03, 0.01, 0, 1.47, 0.09);
  },
  warning_sign(b, p) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), new THREE.MeshStandardMaterial({ map: sign('DANGER', '#111', '#d8b020', 256, 180, 'bold 54px Arial'), roughness: 0.8 }));
    b.mesh(s, 0, p.y || 1.8, 0.01);
  },
  wires(b) {
    b.cyl('rubber', 0.008, 0.008, 0.6, 3.6, 3.4, -7.6, 4);
    b.sphere('bulb', 0.05, 3.6, 3.08, -7.6);
    for (let i = 0; i < 10; i++) {
      const x = -14 + r(i) * 28, z = -8 + r(i + 7) * 18, len = 0.4 + r(i + 3) * 0.9;
      b.cyl('rubber', 0.008, 0.008, len, x, 3.7 - len / 2, z, 4, (r(i) - 0.5) * 0.2, 0, (r(i + 1) - 0.5) * 0.2);
      if (i % 3 === 0) b.sphere('bulb', 0.04, x, 3.7 - len, z);
    }
  },
  lab_table(b) {
    b.shadow = true;
    b.box('steel', 2.6, 0.06, 1.0, 0, 0.9, 0);
    for (const [x, z] of [[-1.2, 0.42], [1.2, 0.42], [-1.2, -0.42], [1.2, -0.42]]) b.box('iron', 0.06, 0.88, 0.06, x, 0.44, z);
    for (let i = 0; i < 4; i++) b.cyl('glass', 0.05, 0.05, 0.2, -0.9 + i * 0.4, 1.03, 0.1, 8);
    b.box('paper', 0.3, 0.005, 0.4, 0.8, 0.935, -0.1, 0, 0.4, 0);
    b.box('metal_dark', 0.4, 0.3, 0.3, 0.2, 1.08, -0.25);
  },
  tank(b) {
    b.shadow = true;
    b.cyl('metal_dark', 0.75, 0.75, 0.25, 0, 0.12, 0, 16);
    b.cyl('glass', 0.65, 0.65, 2.2, 0, 1.35, 0, 16, 0, 0, 0, true);
    b.cyl('metal_dark', 0.75, 0.75, 0.25, 0, 2.55, 0, 16);
    b.cyl('screen_glow', 0.6, 0.6, 0.6, 0, 0.55, 0, 12);
    for (let i = 0; i < 5; i++) b.box('glass', 0.3, 0.4, 0.02, (r(i) - 0.5) * 1.4, 0.02, 0.8 + r(i) * 0.4, Math.PI / 2, r(i) * 3, 0);
  },
  filing_cabinet(b) {
    b.shadow = true;
    b.box('metal', 0.55, 1.3, 0.6, 0, 0.65, 0);
    for (let i = 0; i < 4; i++) b.box('steel', 0.2, 0.03, 0.02, 0, 0.25 + i * 0.3, 0.31);
    b.box('metal', 0.5, 0.25, 0.3, 0, 0.9, 0.42);
  },
  console(b, p, ctx) {
    b.shadow = true;
    b.box('metal_dark', 6.0, 0.9, 0.9, 0, 0.45, 0);
    b.box('metal_dark', 6.0, 0.1, 1.0, 0, 0.95, 0.05, 0.2);
    for (let i = 0; i < 6; i++) {
      b.box('metal_dark', 0.85, 0.65, 0.4, -2.5 + i, 1.4, -0.2);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.52), new THREE.MeshBasicMaterial({ color: 0x113311 }));
      b.mesh(scr, -2.5 + i, 1.4, 0.005);
      ctx.monitor(scr, i);
    }
    for (let i = 0; i < 30; i++) b.box(i % 3 ? 'bulb_green' : 'bulb_red', 0.03, 0.01, 0.03, -2.8 + i * 0.19, 1.0, 0.35);
  },
  map_board(b, p, ctx) {
    b.box('wood_dark', 2.6, 1.8, 0.05, 0, 1.8, 0.03);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    b.mesh(m, 0, 1.8, 0.06);
    ctx.propertyMap(m);
  },
  operating_table(b) {
    b.shadow = true;
    b.box('steel', 2.2, 0.08, 0.9, 0, 0.9, 0);
    b.cyl('iron', 0.08, 0.15, 0.85, 0, 0.43, 0, 8);
    for (const x of [-0.8, 0.8]) for (const z of [-0.35, 0.35]) b.box('rubber', 0.15, 0.04, 0.06, x, 0.96, z);
    b.box('fabric_sheet', 1.0, 0.06, 0.8, 0.5, 0.97, 0, 0, 0, 0.05);
  },
  broken_computer(b) {
    b.box('white', 0.6, 0.5, 0.5, 0, 0.25, 0);
    b.box('black', 0.5, 0.38, 0.02, 0, 0.28, 0.26);
    b.box('glass', 0.3, 0.2, 0.02, 0.1, 0.02, 0.5, Math.PI / 2, 0.5, 0);
  },
  chest(b) {
    b.shadow = true;
    b.box('wood_dark', 1.2, 0.6, 0.8, 0, 0.3, 0);
    b.cyl('wood_dark', 0.4, 0.4, 1.2, 0, 0.6, 0, 12, 0, 0, Math.PI / 2, false);
    b.box('gold', 1.22, 0.06, 0.82, 0, 0.4, 0);
    b.box('gold', 0.15, 0.2, 0.05, 0, 0.55, 0.42);
  },
  security_camera(b) {
    b.box('metal_dark', 0.08, 0.08, 0.12, 0, 3.2, 0);
    b.box('white', 0.15, 0.12, 0.3, 0, 3.1, 0.15, 0.4);
    b.sphere('bulb_red', 0.015, 0.05, 3.15, 0.3);
  },
  mud_path(b) {
    // muddy path from the backyard door to the shed, plus puddles
    const pts = [[0, 13.5], [0.5, 18], [-1, 24], [1, 30], [4, 36], [8, 42], [11, 48], [14, 53], [15.5, 56]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const g = new THREE.PlaneGeometry(1.8, len + 0.6);
      b.geo(g, 'mud', (x0 + x1) / 2, 0.012 + i * 0.0005, (z0 + z1) / 2, -Math.PI / 2, 0, Math.atan2(x1 - x0, z1 - z0));
    }
    for (let i = 0; i < 6; i++) b.geo(new THREE.CircleGeometry(0.6 + r(i) * 0.8, 10), 'glass', -20 + r(i + 4) * 40, 0.02, 20 + r(i + 8) * 50, -Math.PI / 2);
    // overgrown weeds
    for (let i = 0; i < 90; i++) {
      const x = -38 + r(i * 1.7) * 76, z = 14 + r(i * 2.3) * 64;
      if (Math.abs(x) < 2.5 && z < 40) continue;
      const h = 0.4 + r(i) * 0.9;
      b.cone(i % 3 ? 'fabric_green' : 'grass', 0.15 + r(i) * 0.2, h, x, h / 2, z, 4, 0, r(i) * 3, (r(i + 1) - 0.5) * 0.3);
    }
  },
  house_roof(b) {
    b.shadow = true;
    const L = 41.5, run = 12.8, rise = 4.2, slope = Math.atan2(rise, run), len = Math.hypot(rise, run);
    b.box('wood_dark', L, 0.18, len, 0, 4.15 + rise / 2, -run / 2, -slope, 0, 0, 3);
    b.box('wood_dark', L, 0.18, len, 0, 4.15 + rise / 2, run / 2, slope, 0, 0, 3);
    for (const x of [-20.1, 20.1]) {
      const sh = new THREE.Shape();
      sh.moveTo(-12.5, 0); sh.lineTo(12.5, 0); sh.lineTo(0, rise); sh.lineTo(-12.5, 0);
      b.geo(new THREE.ShapeGeometry(sh), 'siding', x, 4.0, 0, 0, x > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    }
    b.box('brick', 1.2, 3.5, 1.2, -14, 6.8, -4, 0, 0, 0, 1.2);
    b.box('siding', 40.6, 0.3, 0.1, 0, 4.0, -12.2);
    b.box('siding', 40.6, 0.3, 0.1, 0, 4.0, 12.2);
  },
  front_yard(b) {
    // dark silhouettes outside the front windows, seen through the fog
    for (let i = 0; i < 9; i++) PROP_BUILDERS.tree(new (b.constructor)(b.batch, -36 + i * 9 + r(i) * 3, 0, -26 - r(i + 2) * 10, r(i) * 3, b.dyn), { x: i * 3.3, z: i });
    for (let i = 0; i < 12; i++) b.box('fence', 0.12, 1.2, 0.08, -11 + i * 2, 0.6, -18, 0, 0, (r(i) - 0.5) * 0.3);
    b.box('fence', 24, 0.1, 0.06, 1, 1.0, -18);
    b.box('mud', 1.6, 0.01, 6, 0, 0.0, -15);
  },
};
