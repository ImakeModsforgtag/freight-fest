// Outfits (body slot), staff uniforms and vault armor. An outfit recolors the shared human body
// (top, sleeves, pants, shoes) and adds details that follow the torso and legs.
import * as THREE from 'three';
import { clothMat as CM, torsoShellGeo, skirtGeo, torsoRadius, DEPTH } from './body.js';
import { glowMat } from './textures.js';

const G = (c, i = 2.2) => glowMat(c, i);
function mesh(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}
const add = (g, geo, m, ...p) => { const o = mesh(geo, m, ...p); g.add(o); return o; };
const mat = (c, kind) => (typeof c === 'object' ? c : CM(c, kind));

// ---------- patterned fabrics ----------
const patCache = new Map();
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
export function patternMat(kind, a, b, c2 = 0xffffff, repeat = 2) {
  const key = [kind, a, b, c2, repeat].join('|');
  if (patCache.has(key)) return patCache.get(key);
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const x = cv.getContext('2d');
  x.fillStyle = hex(a);
  x.fillRect(0, 0, N, N);
  if (kind === 'plaid') {
    x.globalAlpha = 0.55; x.fillStyle = hex(b);
    for (let i = 0; i < N; i += 32) { x.fillRect(i, 0, 12, N); x.fillRect(0, i, N, 12); }
    x.globalAlpha = 0.35; x.fillStyle = hex(c2);
    for (let i = 20; i < N; i += 32) { x.fillRect(i, 0, 2, N); x.fillRect(0, i, N, 2); }
  } else if (kind === 'stripes') {
    x.fillStyle = hex(b);
    for (let i = 0; i < N; i += 16) x.fillRect(i, 0, 6, N);
  } else if (kind === 'dots') {
    let k = 0;
    for (let yy = 10; yy < N; yy += 32) {
      for (let xx = ((yy - 10) / 32) % 2 ? 26 : 10; xx < N; xx += 32) {
        x.fillStyle = hex(k++ % 2 ? c2 : b);
        x.beginPath(); x.arc(xx, yy, 7, 0, 7); x.fill();
      }
    }
  } else if (kind === 'argyle') {
    x.fillStyle = hex(b);
    for (let yy = 0; yy < N; yy += 64) for (let xx = 0; xx < N; xx += 64) {
      x.beginPath(); x.moveTo(xx + 32, yy); x.lineTo(xx + 64, yy + 32); x.lineTo(xx + 32, yy + 64); x.lineTo(xx, yy + 32); x.fill();
    }
    x.strokeStyle = hex(c2); x.lineWidth = 1.5;
    for (let i = -N; i < N * 2; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + N, N); x.moveTo(i + N, 0); x.lineTo(i, N); x.stroke(); }
  } else if (kind === 'burlap') {
    for (let i = 0; i < N; i += 3) {
      x.fillStyle = `rgba(0,0,0,${0.06 + (i % 7) * 0.014})`;
      x.fillRect(0, i, N, 1); x.fillRect(i, 0, 1, N);
    }
  } else if (kind === 'camo') {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) {
      x.fillStyle = hex([b, c2][i % 2]);
      x.beginPath(); x.ellipse(rnd() * N, rnd() * N, 8 + rnd() * 14, 5 + rnd() * 8, rnd() * 3, 0, 7); x.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  patCache.set(key, m);
  return m;
}

// ---------- placement helpers (avatar space, front = -Z) ----------
const frontAt = (x, y, off = 0) => { const r = torsoRadius(y) + off; return -DEPTH * Math.sqrt(Math.max(0, r * r - x * x)); };
const backAt = (x, y, off = 0) => -frontAt(x, y, off);

function outfit(clothes, build, opts = {}) {
  const g = new THREE.Group();
  g.userData.clothes = clothes;
  if (build) build(g);
  if (opts.legs) g.userData.legs = opts.legs;
  if (opts.shell) g.userData.bodyShell = true;
  if (opts.staff) g.userData.staffLabel = true;
  return g;
}
function shell(g, c, kind, y0, y1, off = 0.014, gap = 0, flare = 0) {
  return add(g, torsoShellGeo(y0, y1, off, gap, flare), mat(c, kind));
}
function coatTail(g, c, kind, bottom = 0.5, widen = 0.06, gap = 0) {
  return add(g, skirtGeo(0.99, bottom, widen, gap), mat(c, kind));
}
function band(g, y, m, off = 0.016, t = 0.012) {
  const o = add(g, new THREE.TorusGeometry(torsoRadius(y) + off, t, 6, 30), m, 0, y, 0, Math.PI / 2);
  o.scale.y = DEPTH;
  return o;
}
function patch(g, w, h, m, x, y, off = 0.016, d = 0.012) {
  return add(g, new THREE.BoxGeometry(w, h, d), m, x, y, frontAt(x, y, off));
}
function backPatch(g, w, h, d, m, x, y, off = 0.016) {
  return add(g, new THREE.BoxGeometry(w, h, d), m, x, y, backAt(x, y, off) + d / 2);
}
function buttons(g, m, x, y0, y1, n, off = 0.018, r = 0.011) {
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * i) / Math.max(1, n - 1);
    add(g, new THREE.SphereGeometry(r, 8, 6), m, x, y, frontAt(x, y, off));
  }
}
function strap(g, m, x0, y0, x1, y1, w = 0.045, off = 0.02, back = false) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const z = back ? backAt(cx, cy, off) : frontAt(cx, cy, off);
  return add(g, new THREE.BoxGeometry(w, len, 0.012), m, cx, cy, z, 0, 0, Math.atan2(x0 - x1, y1 - y0));
}
function collar(g, m, tube = 0.024, r = 0.072, y = 1.475) {
  const o = add(g, new THREE.TorusGeometry(r, tube, 6, 18), m, 0, y, 0.004, Math.PI / 2 + 0.18);
  o.scale.y = 0.9;
  return o;
}
function belt(g, m, buckle = null, y = 0.93) {
  band(g, y, m, 0.012, 0.022);
  if (buckle) patch(g, 0.06, 0.045, buckle, 0, y, 0.035, 0.014);
}
function pocket(g, m, x, y, w = 0.08, h = 0.08) {
  patch(g, w, h, m, x, y, 0.018, 0.016);
  patch(g, w + 0.006, 0.02, m, x, y + h / 2, 0.026, 0.01);
}
// legs: L = { thigh, shin, foot } groups, s = side (-1 left, +1 right)
function legRing(seg, y, r, m, t = 0.012) {
  const o = mesh(new THREE.TorusGeometry(r, t, 6, 16), m, 0, y, 0, Math.PI / 2);
  seg.add(o);
  return o;
}
function bootsOn(L, m, h = 0.2, r = 0.069) {
  L.shin.add(mesh(new THREE.CylinderGeometry(r, r - 0.004, h, 14), m, 0, -0.385 + h / 2, 0.003));
  legRing(L.shin, -0.385 + h, r + 0.002, m, 0.01);
}
const legsAll = (...fns) => (L, s) => fns.forEach((f) => f(L, s));

// ---------- outfits ----------
export const OUTFITS = {
  flannel_outfit: () => outfit({ topMat: patternMat('plaid', 0x8a1c1a, 0x1a0e0c, 0xe0c0a0), pants: 0x2a3a5c, shoes: 0x4a3020 }, (g) => {
    collar(g, CM(0x7a1816));
    buttons(g, CM(0xe8e0d0, 'shiny'), 0, 1.0, 1.42, 6);
    pocket(g, CM(0x7a1816), -0.08, 1.3);
    pocket(g, CM(0x7a1816), 0.08, 1.3);
  }),
  explorer_outfit: () => outfit({ top: 0x8a7a50, pants: 0x6a5a3a, shoes: 0x4a3220 }, (g) => {
    const k = CM(0x7a6a42);
    collar(g, k, 0.03);
    for (const x of [-0.09, 0.09]) { pocket(g, k, x, 1.28); pocket(g, k, x, 1.05, 0.09, 0.09); }
    buttons(g, CM(0x3a2a1a, 'leather'), 0, 1.0, 1.42, 5);
    belt(g, CM(0x3a2414, 'leather'), CM(0xb09040, 'metal'));
  }, { legs: legsAll((L) => bootsOn(L, CM(0x4a3220, 'leather'), 0.2), (L, s) => L.thigh.add(mesh(new THREE.BoxGeometry(0.03, 0.09, 0.08), CM(0x5a4a2e), s * 0.075, -0.22, 0))) }),
  monster_costume: () => outfit({ top: 0x3a7a30, topKind: 'fur', pants: 0x3a7a30, pantsKind: 'fur', shoes: 0x1e3a18, shoesKind: 'leather' }, (g) => {
    const belly = add(g, new THREE.SphereGeometry(0.15, 14, 10), CM(0x8ab060, 'fur'), 0, 1.1, frontAt(0, 1.1, -0.05));
    belly.scale.set(1, 1.3, 0.35);
    for (let i = 0; i < 6; i++) add(g, new THREE.ConeGeometry(0.03, 0.09, 6), CM(0x2a5a20, 'leather'), 0, 1.45 - i * 0.1, backAt(0, 1.45 - i * 0.1, 0.02), Math.PI / 2, 0, 0);
    const tail = add(g, new THREE.ConeGeometry(0.06, 0.4, 8), CM(0x3a7a30, 'fur'), 0, 0.85, 0.25, -1.1, 0, 0);
    tail.scale.z = 0.8;
  }, { legs: (L) => { for (let i = -1; i <= 1; i++) L.foot.add(mesh(new THREE.ConeGeometry(0.012, 0.05, 5), CM(0xe8e0c0, 'shiny'), i * 0.03, -0.02, -0.18, -Math.PI / 2, 0, 0)); } }),
  halloween_costume: () => outfit({ top: 0x111111, pants: 0x111111, shoes: 0x111111 }, (g) => {
    const bone = G(0xe8f0e0, 1.3);
    for (let i = 0; i < 4; i++) {
      const y = 1.32 - i * 0.075;
      for (const s of [-1, 1]) strap(g, bone, s * 0.03, y, s * 0.15, y - 0.03, 0.022, 0.016);
    }
    patch(g, 0.03, 0.42, bone, 0, 1.15, 0.016, 0.01);
    patch(g, 0.18, 0.05, bone, 0, 0.9, 0.02, 0.01);
    add(g, new THREE.SphereGeometry(0.035, 8, 6), bone, 0, 1.42, frontAt(0, 1.42, 0.012));
  }, { legs: (L) => { L.thigh.add(mesh(new THREE.BoxGeometry(0.03, 0.36, 0.01), G(0xe8f0e0, 1.3), 0, -0.2, -0.08)); L.shin.add(mesh(new THREE.BoxGeometry(0.025, 0.32, 0.01), G(0xe8f0e0, 1.3), 0, -0.18, -0.066)); } }),
  survivor_outfit: () => outfit({ top: 0x4a4a38, pants: 0x3a3a2e, shoes: 0x2a2018 }, (g) => {
    const leather = CM(0x2a1a10, 'leather');
    strap(g, leather, -0.13, 1.42, 0.12, 0.98, 0.05);
    belt(g, leather, CM(0x8a8a80, 'metal'));
    add(g, new THREE.BoxGeometry(0.1, 0.09, 0.07), CM(0x3a2a1a, 'leather'), 0.16, 0.9, -0.08);
    add(g, new THREE.BoxGeometry(0.08, 0.08, 0.06), CM(0x3a2a1a, 'leather'), -0.17, 0.9, -0.04);
    patch(g, 0.07, 0.05, CM(0x6a3020), -0.09, 1.3);
    patch(g, 0.05, 0.06, CM(0x5a6a3a), 0.1, 1.12);
    collar(g, CM(0x3a3a2a), 0.028);
  }, { legs: legsAll((L) => bootsOn(L, CM(0x2a2018, 'leather'), 0.17), (L, s) => L.thigh.add(mesh(new THREE.BoxGeometry(0.05, 0.1, 0.1), CM(0x3a3a2a), s * 0.075, -0.2, 0))) }),
  neon_outfit: () => outfit({ top: 0x141428, pants: 0x141428, shoes: 0x0a0a14 }, (g) => {
    const cols = [0xff30a0, 0x30ffe0, 0xfff030];
    cols.forEach((c, i) => band(g, 1.0 + i * 0.16, G(c, 2.4), 0.008, 0.01));
  }, { legs: (L, s) => { legRing(L.thigh, -0.2, 0.077, G(s < 0 ? 0xff30a0 : 0x30ffe0, 2.4), 0.009); legRing(L.shin, -0.2, 0.063, G(0xfff030, 2.4), 0.009); } }),

  freight_uniform: () => outfit({ top: 0x6a6e72, pants: 0x2a3240, shoes: 0x2a2018 }, (g) => {
    const vest = CM(0xff6a10, 'shiny');
    shell(g, vest, null, 0.96, 1.46, 0.02, 0.32);
    const refl = CM(0xd8e0e0, 'shiny');
    for (const y of [1.06, 1.18]) for (const s of [-1, 1]) patch(g, 0.09, 0.025, refl, s * 0.12, y, 0.03, 0.006);
    for (const y of [1.06, 1.18]) backPatch(g, 0.3, 0.025, 0.006, refl, 0, y, 0.03);
    collar(g, CM(0x5a5e62));
    patch(g, 0.07, 0.04, CM(0xf0f0e8), 0.11, 1.32, 0.032, 0.006);
  }, { legs: legsAll((L) => bootsOn(L, CM(0x2a2018, 'leather'), 0.16), (L) => legRing(L.shin, -0.12, 0.064, CM(0xd8e0e0, 'shiny'), 0.008)) }),
  ghost_hunter: () => outfit({ top: 0xb8a070, pants: 0xb8a070, shoes: 0x1a1a1a }, (g) => {
    const black = CM(0x1a1a1a, 'leather');
    strap(g, black, -0.12, 1.43, -0.1, 0.96, 0.04);
    strap(g, black, 0.12, 1.43, 0.1, 0.96, 0.04);
    belt(g, black, CM(0x9a9a9a, 'metal'));
    add(g, new THREE.BoxGeometry(0.06, 0.1, 0.05), CM(0x2a2a2a), 0.16, 0.88, -0.06);
    add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6), G(0xff3020, 2.5), 0.16, 0.95, -0.06);
    // proton-style pack
    const pack = backPatch(g, 0.3, 0.42, 0.14, CM(0x3a3a3a, 'metal'), 0, 1.18, 0.0);
    pack.position.z += 0.02;
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.4, 10), CM(0x8a8a8a, 'metal'), 0.12, 1.18, 0.26);
    add(g, new THREE.BoxGeometry(0.08, 0.08, 0.02), G(0x40ff80, 1.6), -0.07, 1.3, 0.28);
    add(g, new THREE.TorusGeometry(0.03, 0.01, 6, 12), G(0xff4030, 2), 0.04, 1.06, 0.28);
    patch(g, 0.07, 0.035, CM(0xf0f0e8), -0.1, 1.33, 0.016, 0.006);
  }, { legs: (L) => bootsOn(L, CM(0x1a1a1a, 'leather'), 0.15) }),
  hazmat_suit: () => outfit({ top: 0xe8c820, topKind: 'rubber', pants: 0xe8c820, pantsKind: 'rubber', shoes: 0x111111, shoesKind: 'rubber' }, (g) => {
    const tape = CM(0x141414, 'rubber');
    band(g, 0.95, tape, 0.01, 0.02);
    patch(g, 0.035, 0.45, CM(0x8a7a20, 'rubber'), 0, 1.18, 0.012, 0.01);
    const hood = add(g, new THREE.SphereGeometry(0.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), CM(0xe8c820, 'rubber'), 0, 1.58, 0.06, -0.5, 0, 0);
    hood.scale.set(1.05, 0.8, 0.9);
    patch(g, 0.12, 0.08, CM(0x111111), 0, 1.3, 0.018, 0.008);
    add(g, new THREE.CircleGeometry(0.03, 3), CM(0xe8c820, 'shiny'), 0, 1.3, frontAt(0, 1.3, 0.024), 0, Math.PI, 0);
  }, { legs: legsAll((L) => bootsOn(L, CM(0x111111, 'rubber'), 0.26, 0.071), (L) => legRing(L.thigh, -0.36, 0.078, CM(0x141414, 'rubber'), 0.016)) }),
  mascot_costume: () => outfit({ top: 0x7a3ab0, topKind: 'fur', pants: 0x7a3ab0, pantsKind: 'fur', shoes: 0x7a3ab0, shoesKind: 'fur' }, (g) => {
    const fur = CM(0x7a3ab0, 'fur');
    const bodyM = add(g, new THREE.SphereGeometry(0.29, 18, 14), fur, 0, 1.12, 0.0);
    bodyM.scale.set(1, 1.25, 0.95);
    const belly = add(g, new THREE.SphereGeometry(0.21, 16, 12), CM(0xd0a8e8, 'fur'), 0, 1.06, -0.12);
    belly.scale.set(1, 1.2, 0.6);
    for (const s of [-1, 1]) {
      const arm = add(g, new THREE.CapsuleGeometry(0.075, 0.3, 4, 10), fur, s * 0.31, 1.18, 0, 0, 0, s * 0.35);
      arm.castShadow = true;
    }
    add(g, new THREE.SphereGeometry(0.07, 10, 8), CM(0xd0a8e8, 'fur'), 0, 0.82, 0.28);
    patch(g, 0.1, 0.1, CM(0xffd040, 'shiny'), 0.12, 1.32, 0.12, 0.01);
  }, { shell: true, legs: (L) => { const f = mesh(new THREE.SphereGeometry(0.1, 12, 9), CM(0x7a3ab0, 'fur'), 0, -0.02, -0.08); f.scale.set(1.0, 0.55, 1.7); L.foot.add(f); } }),
  frozen_explorer: () => outfit({ top: 0x9cbccc, pants: 0x34506a, shoes: 0xe0e4e8 }, (g) => {
    const parka = CM(0xa8c8d8);
    shell(g, parka, null, 0.9, 1.46, 0.04, 0, 0.03);
    coatTail(g, parka, null, 0.68, 0.06);
    const fur = CM(0xf0ece4, 'fur');
    band(g, 0.9, fur, 0.05, 0.03);
    patch(g, 0.04, 0.52, fur, 0, 1.14, 0.045, 0.03);
    const hood = add(g, new THREE.TorusGeometry(0.15, 0.045, 8, 18), fur, 0, 1.6, 0.06, -0.35, 0, 0);
    hood.scale.set(1, 1.15, 1);
    add(g, new THREE.SphereGeometry(0.17, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), parka, 0, 1.6, 0.1, -1.1, 0, 0);
    const ice = G(0xcff0ff, 1.2);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add(g, new THREE.ConeGeometry(0.012, 0.07 + i * 0.02, 5), ice, s * (0.18 + i * 0.03), 1.33, -0.02, Math.PI, 0, 0);
  }, { legs: (L) => bootsOn(L, CM(0xe0e4e8, 'rubber'), 0.2, 0.075) }),
  conductor_uniform: () => outfit({ top: 0x1a2448, pants: 0x1a2448, shoes: 0x0e0e10, shoesKind: 'shiny' }, (g) => {
    const navy = CM(0x1a2448);
    coatTail(g, navy, null, 0.62, 0.05, 0.25);
    const brass = CM(0xc8a040, 'metal');
    buttons(g, brass, -0.06, 1.0, 1.36, 5, 0.016, 0.012);
    buttons(g, brass, 0.06, 1.0, 1.36, 5, 0.016, 0.012);
    collar(g, CM(0x0e1430), 0.026);
    const chain = add(g, new THREE.TorusGeometry(0.06, 0.004, 4, 16, Math.PI), brass, 0.06, 1.0, frontAt(0.06, 1.0, 0.02), 0, 0, Math.PI);
    chain.scale.y = 0.6;
    patch(g, 0.05, 0.03, brass, -0.1, 1.33, 0.02, 0.006);
  }),
  night_janitor: () => outfit({ top: 0x5a6066, pants: 0x5a6066, shoes: 0x2a2620 }, (g) => {
    collar(g, CM(0x4a5056), 0.028);
    patch(g, 0.035, 0.42, CM(0x3a4046), 0, 1.15, 0.012, 0.008);
    patch(g, 0.08, 0.035, CM(0xf0f0e8), -0.1, 1.32, 0.018, 0.006);
    patch(g, 0.05, 0.008, CM(0x2040a0), -0.1, 1.32, 0.026, 0.004);
    belt(g, CM(0x2a2018, 'leather'), CM(0x8a8a80, 'metal'));
    const keys = add(g, new THREE.TorusGeometry(0.03, 0.005, 5, 14), CM(0xc8a040, 'metal'), 0.15, 0.86, -0.1, 0, 0.5, 0);
    for (let i = 0; i < 4; i++) add(g, new THREE.BoxGeometry(0.008, 0.035, 0.003), CM(0xb8b8b0, 'metal'), 0.135 + i * 0.012, 0.83, -0.1);
    keys.castShadow = true;
    pocket(g, CM(0x4a5056), 0.09, 1.28);
  }),
  scarecrow: () => outfit({ topMat: patternMat('burlap', 0x9a7a4a, 0, 0, 3), pantsMat: patternMat('burlap', 0x4a5a6a, 0, 0, 3), shoes: 0x3a2a1a }, (g) => {
    const straw = CM(0xd8b048);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      add(g, new THREE.ConeGeometry(0.01, 0.09, 4), straw, Math.cos(a) * 0.075, 1.47, Math.sin(a) * 0.06, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      add(g, new THREE.ConeGeometry(0.01, 0.08, 4), straw, Math.cos(a) * 0.16, 0.9, Math.sin(a) * 0.12, Math.PI + Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    }
    patch(g, 0.08, 0.07, CM(0x8a2a20), -0.08, 1.12, 0.016);
    patch(g, 0.06, 0.06, CM(0x3a6a3a), 0.1, 1.3, 0.016);
    band(g, 0.94, CM(0xb8984a), 0.012, 0.014);
  }, { legs: (L) => { for (let i = 0; i < 5; i++) L.shin.add(mesh(new THREE.ConeGeometry(0.01, 0.07, 4), CM(0xd8b048), Math.cos(i) * 0.05, -0.36, Math.sin(i) * 0.05, Math.PI + Math.cos(i) * 0.4, 0, Math.sin(i) * 0.4)); L.thigh.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.01), CM(0x7a5a3a), 0, -0.25, -0.078)); } }),
  yellow_raincoat: () => outfit({ top: 0xf0c820, topKind: 'shiny', pants: 0x2a2e36, shoes: 0xf0c820, shoesKind: 'rubber' }, (g) => {
    const coat = CM(0xf0c820, 'shiny');
    shell(g, coat, null, 0.92, 1.46, 0.022);
    coatTail(g, coat, null, 0.52, 0.08);
    const tog = CM(0x2a2a2a, 'rubber');
    for (let i = 0; i < 4; i++) patch(g, 0.05, 0.014, tog, 0, 1.0 + i * 0.12, 0.03, 0.012);
    add(g, new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), coat, 0, 1.56, 0.12, -1.2, 0, 0);
  }, { legs: (L) => bootsOn(L, CM(0xf0c820, 'rubber'), 0.26, 0.072) }),
  plague_doctor: () => outfit({ top: 0x141210, topKind: 'leather', pants: 0x141210, shoes: 0x0a0a0a }, (g) => {
    const robe = CM(0x141210, 'leather');
    shell(g, robe, null, 0.92, 1.47, 0.03);
    coatTail(g, robe, null, 0.08, 0.14);
    belt(g, CM(0x4a3018, 'leather'), CM(0x9a8040, 'metal'), 0.96);
    for (const x of [-0.14, 0.14]) add(g, new THREE.BoxGeometry(0.07, 0.08, 0.05), CM(0x4a3018, 'leather'), x, 0.92, -0.12);
    const capeM = CM(0x141210, 'leather').clone();
    capeM.side = THREE.DoubleSide;
    const cape = add(g, new THREE.CylinderGeometry(0.17, 0.27, 0.22, 18, 1, true), capeM, 0, 1.38, 0.0);
    cape.scale.z = 0.85;
  }),
  astronaut_suit: () => outfit({ top: 0xe8e8e4, pants: 0xe8e8e4, shoes: 0x9a9a9a, shoesKind: 'rubber' }, (g) => {
    const panel = patch(g, 0.16, 0.12, CM(0xb0b4b8, 'metal'), 0, 1.18, 0.03, 0.04);
    panel.castShadow = true;
    [0xff3020, 0x30ff60, 0x3080ff, 0xffd020].forEach((c, i) => add(g, new THREE.BoxGeometry(0.022, 0.022, 0.01), G(c, 2), -0.05 + i * 0.033, 1.18, frontAt(-0.05 + i * 0.033, 1.18, 0.07)));
    patch(g, 0.06, 0.04, CM(0x2040a0), -0.12, 1.34, 0.016, 0.006);
    patch(g, 0.05, 0.05, CM(0xc02020), 0.12, 1.34, 0.016, 0.006);
    backPatch(g, 0.34, 0.46, 0.18, CM(0xd8d8d4), 0, 1.16, 0.0);
    for (const s of [-1, 1]) {
      const hose = add(g, new THREE.TorusGeometry(0.11, 0.014, 6, 14, Math.PI), CM(0x8a8a8a, 'rubber'), s * 0.15, 1.2, -0.05, 0, s * 1.4, 0);
      hose.castShadow = true;
    }
    collar(g, CM(0xb0b4b8, 'metal'), 0.03, 0.09, 1.49);
  }, { legs: legsAll((L) => bootsOn(L, CM(0xb8b8b8, 'rubber'), 0.18, 0.074), (L) => legRing(L.shin, 0.0, 0.07, CM(0xb0b4b8, 'metal'), 0.016)) }),
  pajamas: () => outfit({ topMat: patternMat('stripes', 0xb8d0f0, 0x6a90c8), pantsMat: patternMat('stripes', 0xb8d0f0, 0x6a90c8), shoes: 0xa080c0, shoesKind: 'fur' }, (g) => {
    collar(g, CM(0x6a90c8), 0.02);
    buttons(g, CM(0xf0f0f0, 'shiny'), 0, 1.02, 1.4, 5);
    pocket(g, CM(0x6a90c8), -0.09, 1.3);
  }),
  tuxedo: () => outfit({ top: 0x111114, pants: 0x111114, shoes: 0x0a0a0a, shoesKind: 'shiny' }, (g) => {
    const shirt = CM(0xf4f2ee);
    add(g, torsoShellGeo(1.08, 1.47, 0.006, 0, 0, 0.9), shirt);
    const lapel = CM(0x050506, 'shiny');
    strap(g, lapel, -0.03, 1.08, -0.1, 1.44, 0.05, 0.016);
    strap(g, lapel, 0.03, 1.08, 0.1, 1.44, 0.05, 0.016);
    const bow = CM(0x0a0a0a, 'shiny');
    for (const s of [-1, 1]) add(g, new THREE.ConeGeometry(0.025, 0.05, 4), bow, s * 0.025, 1.45, frontAt(s * 0.025, 1.45, 0.025), 0, 0, s * Math.PI / 2);
    buttons(g, CM(0x111111, 'shiny'), 0, 1.0, 1.06, 2, 0.016, 0.01);
    patch(g, 0.05, 0.02, CM(0xf4f2ee), -0.11, 1.33, 0.018, 0.006);
  }),
  firefighter: () => outfit({ top: 0x8a7444, pants: 0x8a7444, shoes: 0x111111, shoesKind: 'rubber' }, (g) => {
    const coat = CM(0x8a7444);
    shell(g, coat, null, 0.94, 1.46, 0.026);
    coatTail(g, coat, null, 0.6, 0.06);
    const lime = G(0xd8ff40, 1.1), silver = CM(0xe0e0e0, 'shiny');
    for (const y of [1.0, 1.3]) { band(g, y, lime, 0.03, 0.016); band(g, y, silver, 0.034, 0.007); }
    collar(g, CM(0x6a5634), 0.03);
    for (let i = 0; i < 4; i++) patch(g, 0.04, 0.03, CM(0x1a1a1a, 'metal'), 0, 1.05 + i * 0.1, 0.034, 0.01);
  }, { legs: legsAll((L) => bootsOn(L, CM(0x111111, 'rubber'), 0.3, 0.072), (L) => legRing(L.thigh, -0.32, 0.078, G(0xd8ff40, 1.1), 0.014)) }),
  creepy_clown: () => outfit({ topMat: patternMat('dots', 0xf0ece4, 0xc02020, 0x2040c0), pantsMat: patternMat('dots', 0xf0ece4, 0xc02020, 0x2040c0), shoes: 0xc01818, shoesKind: 'shiny' }, (g) => {
    const ruff = CM(0xf4f0e8);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const p = add(g, new THREE.SphereGeometry(0.05, 8, 6), ruff, Math.cos(a) * 0.11, 1.47, Math.sin(a) * 0.09);
      p.scale.set(1, 0.45, 1);
    }
    [0xc02020, 0x2040c0, 0xf0c020].forEach((c, i) => add(g, new THREE.SphereGeometry(0.025, 10, 8), CM(c, 'fur'), 0, 1.3 - i * 0.13, frontAt(0, 1.3 - i * 0.13, 0.02)));
  }, { legs: (L) => { const f = mesh(new THREE.SphereGeometry(0.08, 12, 9), CM(0xc01818, 'shiny'), 0, -0.01, -0.12); f.scale.set(1.0, 0.6, 1.9); L.foot.add(f); legRing(L.shin, -0.33, 0.07, CM(0xf4f0e8), 0.02); } }),
  cowboy_outfit: () => outfit({ top: 0x7a4a3a, pants: 0x2e4468, shoes: 0x5a3018 }, (g) => {
    const vest = CM(0x5a3820, 'leather');
    shell(g, vest, null, 0.98, 1.44, 0.02, 0.5);
    belt(g, CM(0x3a2414, 'leather'), CM(0xd4a537, 'metal'));
    patch(g, 0.09, 0.065, CM(0xd4a537, 'metal'), 0, 0.93, 0.04, 0.012);
    const bandana = add(g, new THREE.ConeGeometry(0.1, 0.14, 3), CM(0xb01818), 0, 1.41, frontAt(0, 1.41, 0.02), Math.PI, 0, 0);
    bandana.scale.z = 0.25;
    collar(g, CM(0xb01818), 0.02);
  }, { legs: legsAll((L) => bootsOn(L, CM(0x5a3018, 'leather'), 0.24, 0.07), (L) => L.foot.add(mesh(new THREE.BoxGeometry(0.06, 0.035, 0.05), CM(0x3a2010, 'leather'), 0, -0.04, 0.07))) }),
  ninja_suit: () => outfit({ top: 0x101012, pants: 0x101012, shoes: 0x0a0a0c }, (g) => {
    belt(g, CM(0xb01818), null, 0.94);
    const knot = add(g, new THREE.BoxGeometry(0.05, 0.12, 0.02), CM(0xb01818), 0.11, 0.86, frontAt(0.11, 0.9, 0.03), 0, 0, 0.3);
    knot.castShadow = true;
    strap(g, CM(0x1c1c20), -0.14, 1.4, 0.12, 1.0, 0.07, 0.014);
    const hood = add(g, new THREE.SphereGeometry(0.17, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), CM(0x101012), 0, 1.6, 0.03, -0.4, 0, 0);
    hood.scale.set(1.0, 0.95, 1.0);
  }, { legs: (L) => { for (let i = 0; i < 4; i++) legRing(L.shin, -0.32 + i * 0.07, 0.064, CM(0x2a2a30), 0.01); } }),
  letterman_jacket: () => outfit({ top: 0x8a1a1a, sleeves: 0xf0ece4, sleevesKind: 'leather', pants: 0x2a3446, shoes: 0xf0f0f0 }, (g) => {
    const rib = CM(0xf0ece4);
    band(g, 0.94, rib, 0.012, 0.02);
    collar(g, rib, 0.022);
    buttons(g, CM(0xf0ece4, 'shiny'), 0, 1.0, 1.4, 5);
    const gold = CM(0xf0c020);
    patch(g, 0.025, 0.12, gold, -0.13, 1.3, 0.016, 0.008);
    patch(g, 0.07, 0.025, gold, -0.105, 1.35, 0.018, 0.008);
    patch(g, 0.05, 0.022, gold, -0.115, 1.3, 0.018, 0.008);
  }),
  sweater_vest: () => outfit({ top: 0xe8e4dc, pants: 0x8a7a5a, shoes: 0x5a3a24 }, (g) => {
    const vest = add(g, torsoShellGeo(0.92, 1.43, 0.012, 0), patternMat('argyle', 0x1e2a4a, 0x5a1a2a, 0xe0d8c0));
    vest.castShadow = true;
    const col = add(g, new THREE.TorusGeometry(0.07, 0.016, 6, 16), CM(0xf0ece4), 0, 1.47, -0.01, Math.PI / 2 + 0.3);
    col.castShadow = true;
  }),

  // ---------- staff ----------
  staff_suit: () => outfit({ top: 0x0a0a0a, sleeves: 0x161616, sleevesKind: 'metal', pants: 0x0a0a0a, shoes: 0x101010 }, (g) => {
    const glow = G(0x30ff70, 2);
    patch(g, 0.03, 0.42, glow, 0, 1.16, 0.012, 0.008);
    band(g, 0.93, glow, 0.012, 0.012);
    for (const s of [-1, 1]) {
      add(g, new THREE.BoxGeometry(0.14, 0.07, 0.18), CM(0x1a1a1a, 'metal'), s * 0.22, 1.45, 0);
      add(g, new THREE.BoxGeometry(0.145, 0.012, 0.185), glow, s * 0.22, 1.41, 0);
    }
    const c = staffCape(0x050505, 0x30ff70);
    c.position.set(0, 1.42, 0.16);
    g.add(c);
  }, { staff: true, legs: legsAll((L) => bootsOn(L, CM(0x101010, 'metal'), 0.18), (L) => legRing(L.shin, -0.2, 0.066, G(0x30ff70, 2), 0.008)) }),
  moderator_outfit: () => outfit({ top: 0x14284a, pants: 0x1a2030, shoes: 0x0e0e10 }, (g) => {
    shell(g, CM(0x0e1c34), null, 0.98, 1.44, 0.024);
    patch(g, 0.12, 0.12, G(0x4a8dff, 2), 0.1, 1.3, 0.04, 0.01);
    band(g, 0.95, G(0x4a8dff, 2), 0.03, 0.01);
    for (const x of [-0.1, 0]) pocket(g, CM(0x0e1c34), x, 1.12, 0.07, 0.08);
  }, { staff: true, legs: (L) => bootsOn(L, CM(0x0e0e10, 'leather'), 0.18) }),
  lab_coat: () => outfit({ top: 0x9ab0c8, pants: 0x4a4e56, shoes: 0x2a2018 }, (g) => {
    const coat = CM(0xeeeee8);
    shell(g, coat, null, 0.94, 1.47, 0.026, 0.22);
    coatTail(g, coat, null, 0.46, 0.07, 0.3);
    collar(g, coat, 0.03, 0.08);
    pocket(g, coat, -0.12, 1.3, 0.07, 0.07);
    for (let i = 0; i < 3; i++) add(g, new THREE.CylinderGeometry(0.005, 0.005, 0.1, 5), CM([0x2040a0, 0xc02020, 0x111111][i], 'shiny'), -0.14 + i * 0.015, 1.34, frontAt(-0.12, 1.3, 0.05));
    patch(g, 0.07, 0.03, CM(0x9a2020), 0.12, 1.33, 0.032, 0.005);
  }),
};

export function staffCape(color, glow) {
  const geo = new THREE.PlaneGeometry(0.5, 1.0, 1, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.pow((0.5 - pos.getY(i)) * 0.5, 2) * 0.6);
  geo.computeVertexNormals();
  const c = mesh(geo, CM(color, 'cloth'), 0, -0.55, 0.0);
  c.material = c.material.clone();
  c.material.side = THREE.DoubleSide;
  const g = new THREE.Group();
  g.add(c);
  if (glow) g.add(mesh(new THREE.PlaneGeometry(0.51, 0.03), G(glow, 2.4), 0, -1.04, 0.15));
  g.children[g.children.length - 1].material.side = THREE.DoubleSide;
  return g;
}

// ---------- vault armor ----------
export function armorSet(main, trim, glow, opts = {}) {
  const metal = CM(main, 'metal'), trimM = CM(trim, 'metal'), glowM = G(glow, 2.4);
  const g = outfit({ top: main, topKind: 'metal', sleeves: trim, sleevesKind: 'metal', pants: main, pantsKind: 'metal', shoes: trim, shoesKind: 'metal' }, (gg) => {
    shell(gg, metal, null, 0.95, 1.46, 0.03);
    patch(gg, 0.04, 0.46, glowM, 0, 1.18, 0.034, 0.01);
    band(gg, 0.95, glowM, 0.035, 0.014);
    band(gg, 1.2, trimM, 0.034, 0.012);
    for (const s of [-1, 1]) {
      const pad = add(gg, new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), trimM, s * 0.21, 1.42, 0);
      pad.scale.set(1.1, 0.8, 1);
      add(gg, new THREE.TorusGeometry(0.1, 0.01, 6, 18), glowM, s * 0.21, 1.42, 0, Math.PI / 2);
    }
    collar(gg, trimM, 0.03, 0.085);
  }, {
    legs: legsAll((L) => { const k = mesh(new THREE.SphereGeometry(0.06, 10, 8), trimM, 0, 0.0, -0.045); k.scale.set(1, 1, 0.8); L.shin.add(k); }, (L) => bootsOn(L, trimM, 0.24, 0.072), (L) => legRing(L.shin, -0.14, 0.074, glowM, 0.008)),
  });
  const helmet = new THREE.Group();
  const dome = mesh(new THREE.SphereGeometry(0.19, 16, 12), CM(main, 'metal'), 0, 0.02, 0);
  helmet.add(dome, mesh(new THREE.BoxGeometry(0.26, 0.05, 0.05), G(glow, 3), 0, 0.02, -0.17));
  if (opts.horns) for (const s of [-1, 1]) helmet.add(mesh(new THREE.ConeGeometry(0.04, 0.2, 8), trimM, s * 0.12, 0.2, 0, 0, 0, -s * 0.4));
  if (opts.crest) helmet.add(mesh(new THREE.BoxGeometry(0.03, 0.12, 0.3), trimM, 0, 0.2, 0));
  helmet.userData.headAnchor = true;
  g.userData.helmet = helmet;
  return g;
}
