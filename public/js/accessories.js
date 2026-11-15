// Head, face, back, glove, aura, pet (companion) and trail-preview models for the newer shop items.
// Head/face items anchor at the head centre (radius ~0.15, face front at z = -0.14).
// Back items anchor at the upper back (body y 1.42). Auras anchor at the feet.
// Pets are built around their own centre; the avatar floats them beside the shoulder.
import * as THREE from 'three';
import { colorMat, glowMat, canvasTexture } from './textures.js';
import { clothMat as CM } from './body.js';
import { patternMat } from './wardrobe.js';

const M = (c, o) => colorMat(c, o);
const G = (c, i = 2.2) => glowMat(c, i);
function mesh(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}
const box = (w, h, d, m, ...p) => mesh(new THREE.BoxGeometry(w, h, d), m, ...p);
const sph = (r, m, ...p) => mesh(new THREE.SphereGeometry(r, 14, 10), m, ...p);
const cyl = (rt, rb, h, m, ...p) => mesh(new THREE.CylinderGeometry(rt, rb, h, 14), m, ...p);
const cone = (r, h, m, ...p) => mesh(new THREE.ConeGeometry(r, h, 12), m, ...p);
const tor = (r, t, m, ...p) => mesh(new THREE.TorusGeometry(r, t, 8, 22), m, ...p);
const group = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => k && g.add(k)); return g; };
const scaled = (o, x, y, z) => { o.scale.set(x, y, z); return o; };
const transparent = (c, opacity, extra = {}) => new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity, roughness: 0.05, metalness: 0.1, depthWrite: false, ...extra });

function staticTexture() {
  return canvasTexture(64, 48, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}
function horn(m, side, len = 0.22, curl = 1) {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector3(side * (0.02 + t * 0.12 * curl), t * len * 0.7, -Math.sin(t * 2.2) * 0.08 * curl + t * 0.06));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 16, 0.028, 8);
  const pos = geo.attributes.position;
  // taper toward the tip
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.floor(i / 9) / 16;
    const c = curve.getPoint(Math.min(1, seg));
    const k = 1 - seg * 0.85;
    pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * k, c.y + (pos.getY(i) - c.y) * k, c.z + (pos.getZ(i) - c.z) * k);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, m);
}
function featherWing(side, color, glow) {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const f = sph(0.05, CM(color, 'cloth'), 0, 0, 0);
    f.scale.set(0.35, 1, 0.12);
    const len = 0.22 + i * 0.05;
    f.scale.y = len / 0.1;
    f.position.set(side * (0.08 + i * 0.055), 0.12 - i * 0.045 - len * 0.35, 0.02 * i);
    f.rotation.z = side * (0.6 + i * 0.12);
    g.add(f);
  }
  if (glow) g.add(scaled(sph(0.06, G(glow, 1.2), side * 0.2, 0.0, 0.02), 3.5, 0.6, 0.2));
  g.userData.flap = side;
  return g;
}
function batWing(side, color, size = 1) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(0.3 * size, 0.18 * size);
  sh.lineTo(0.42 * size, 0.06 * size);
  sh.lineTo(0.34 * size, -0.02 * size);
  sh.lineTo(0.3 * size, -0.14 * size);
  sh.lineTo(0.2 * size, -0.06 * size);
  sh.lineTo(0.14 * size, -0.16 * size);
  sh.lineTo(0.06 * size, -0.05 * size);
  sh.lineTo(0, 0);
  const geo = new THREE.ShapeGeometry(sh);
  if (side < 0) geo.scale(-1, 1, 1);
  const m = CM(color, 'leather').clone();
  m.side = THREE.DoubleSide;
  const w = new THREE.Mesh(geo, m);
  w.userData.flap = side;
  const g = new THREE.Group();
  g.add(w);
  g.userData.flap = side;
  return g;
}
const orbit = (speed, bob = 0.05) => (obj, t) => {
  obj.children.forEach((c, i) => {
    const a = t * speed * (0.6 + (i % 3) * 0.2) + i * 2.1;
    const r = c.userData.r ?? 0.5;
    c.position.set(Math.cos(a) * r, (c.userData.y ?? 1) + Math.sin(t * 1.7 + i) * bob, Math.sin(a) * r);
  });
};

export const ACCESSORIES = {
  // ---------------- HEAD ----------------
  miner_helmet: () => {
    const y = M(0xe0b020, { roughness: 0.4 });
    const g = group(scaled(mesh(new THREE.SphereGeometry(0.17, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), y, 0, 0.03, 0), 1, 0.85, 1.05),
      scaled(tor(0.17, 0.012, y, 0, 0.035, 0, Math.PI / 2), 1, 1.06, 1), box(0.03, 0.03, 0.22, y, 0, 0.17, 0.0));
    g.add(cyl(0.035, 0.035, 0.05, M(0x2a2a2a), 0, 0.1, -0.165, Math.PI / 2));
    g.add(mesh(new THREE.CircleGeometry(0.03, 14), G(0xfff2c0, 3), 0, 0.1, -0.191, 0, Math.PI, 0));
    return g;
  },
  vhs_head: () => {
    const tex = staticTexture();
    const screen = new THREE.MeshBasicMaterial({ map: tex });
    const g = group(box(0.36, 0.3, 0.3, M(0x3a3430, { roughness: 0.6 }), 0, 0.03, 0.02),
      box(0.28, 0.21, 0.01, screen, 0, 0.04, -0.13),
      box(0.04, 0.02, 0.02, M(0x9a9a9a, { metalness: 0.7 }), 0.13, -0.08, -0.13),
      cyl(0.004, 0.004, 0.22, M(0x9a9a9a, { metalness: 0.8 }), -0.06, 0.26, 0.04, 0, 0, 0.4),
      cyl(0.004, 0.004, 0.22, M(0x9a9a9a, { metalness: 0.8 }), 0.06, 0.26, 0.04, 0, 0, -0.4));
    g.userData.hideHead = true;
    let acc = 0;
    g.userData.anim = (o, t, dt) => { acc += dt; if (acc > 0.08) { acc = 0; tex.offset.set(Math.random(), Math.random()); } };
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return g;
  },
  conductor_cap: () => group(cyl(0.15, 0.14, 0.09, CM(0x1a2448), 0, 0.15, 0), cyl(0.155, 0.155, 0.02, CM(0x1a2448), 0, 0.2, 0),
    scaled(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 16, 1, false, Math.PI / 2, Math.PI), CM(0x0a0a0a, 'shiny'), 0, 0.115, -0.1, 0.15, 0, 0), 1, 1, 0.8),
    box(0.05, 0.03, 0.01, CM(0xc8a040, 'metal'), 0, 0.16, -0.148), tor(0.141, 0.008, CM(0x0a0a0a, 'shiny'), 0, 0.12, 0, Math.PI / 2)),
  beanie: () => {
    const knit = patternMat('stripes', 0x2a5a4a, 0x1e4438, 0, 6);
    return group(scaled(mesh(new THREE.SphereGeometry(0.162, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), knit, 0, 0.04, 0), 1, 1.05, 1),
      scaled(tor(0.158, 0.028, knit, 0, 0.05, 0, Math.PI / 2), 1, 1, 1), sph(0.04, CM(0xe8e0d0, 'fur'), 0, 0.22, 0));
  },
  cowboy_hat: () => {
    const l = CM(0x6a4424, 'leather');
    const crown = scaled(cyl(0.12, 0.135, 0.15, l, 0, 0.2, 0), 1, 1, 1.1);
    const brim = scaled(cyl(0.29, 0.29, 0.012, l, 0, 0.13, 0), 1, 1, 0.85);
    const g = group(crown, brim, tor(0.135, 0.012, CM(0x2a1a10, 'leather'), 0, 0.15, 0, Math.PI / 2));
    for (const s of [-1, 1]) g.add(scaled(tor(0.06, 0.014, l, s * 0.27, 0.16, 0, 0, Math.PI / 2, 0), 1, 0.6, 1));
    return g;
  },
  wizard_hat: () => {
    const p = CM(0x3a2070);
    const g = group(cone(0.15, 0.42, p, 0, 0.34, 0.02, -0.15, 0, 0), cyl(0.26, 0.26, 0.012, p, 0, 0.13, 0), tor(0.152, 0.014, CM(0xd0a030, 'metal'), 0, 0.15, 0, Math.PI / 2));
    for (let i = 0; i < 7; i++) g.add(sph(0.012, G(0xfff0a0, 2.5), Math.cos(i * 2.3) * (0.12 - i * 0.012), 0.18 + i * 0.04, Math.sin(i * 2.3) * (0.12 - i * 0.012) - 0.01));
    return g;
  },
  traffic_cone: () => group(cone(0.15, 0.42, M(0xff6010, { roughness: 0.5 }), 0, 0.33, 0), cyl(0.098, 0.115, 0.06, CM(0xf0f0f0, 'shiny'), 0, 0.3, 0),
    cyl(0.06, 0.074, 0.05, CM(0xf0f0f0, 'shiny'), 0, 0.42, 0), box(0.34, 0.025, 0.34, M(0xff6010), 0, 0.13, 0)),
  antlers: () => {
    const b = CM(0x8a6a48, 'leather');
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      g.add(cyl(0.016, 0.022, 0.24, b, s * 0.13, 0.25, 0, 0, 0, -s * 0.5));
      g.add(cyl(0.012, 0.016, 0.16, b, s * 0.22, 0.38, 0, 0, 0, -s * 0.15));
      g.add(cyl(0.01, 0.013, 0.12, b, s * 0.16, 0.38, -0.03, -0.3, 0, s * 0.4));
      g.add(cyl(0.008, 0.011, 0.1, b, s * 0.27, 0.32, 0.02, 0, 0, -s * 1.0));
    }
    return g;
  },
  party_hat: () => group(cone(0.09, 0.26, patternMat('stripes', 0xff40a0, 0x40c0ff, 0, 3), 0, 0.27, -0.02, -0.12, 0, 0), sph(0.03, CM(0xfff040, 'fur'), 0, 0.41, -0.04)),
  viking_helmet: () => {
    const iron = CM(0x5a5c60, 'metal');
    const g = group(scaled(mesh(new THREE.SphereGeometry(0.17, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), iron, 0, 0.02, 0), 1, 1, 1.05),
      scaled(tor(0.168, 0.016, CM(0x8a6a3a, 'metal'), 0, 0.03, 0, Math.PI / 2), 1, 1.05, 1), box(0.03, 0.12, 0.02, iron, 0, -0.02, -0.17));
    for (const s of [-1, 1]) g.add(horn(CM(0xe8dcc0, 'shiny'), s, 0.2), sph(0.02, iron, s * 0.15, 0.08, 0));
    g.children.slice(-4).forEach((h, i) => { if (h.geometry.type === 'TubeGeometry') h.position.set(0, 0.07, 0); });
    return g;
  },
  astronaut_helmet: () => group(sph(0.235, transparent(0xc8e8ff, 0.18), 0, 0.0, 0),
    scaled(mesh(new THREE.SphereGeometry(0.238, 18, 12, Math.PI * 0.7, Math.PI * 0.6, Math.PI * 0.2, Math.PI * 0.35), transparent(0xd4a537, 0.55, { metalness: 0.9 }), 0, 0, 0), 1, 1, 1),
    scaled(tor(0.2, 0.035, CM(0xd8d8d4, 'cloth'), 0, -0.2, 0, Math.PI / 2), 1, 1, 1)),
  chef_hat: () => {
    const w = CM(0xf6f4f0, 'cloth');
    const g = group(cyl(0.15, 0.15, 0.1, w, 0, 0.18, 0));
    for (let i = 0; i < 6; i++) g.add(sph(0.09, w, Math.cos(i) * 0.08, 0.3, Math.sin(i) * 0.08));
    g.add(sph(0.11, w, 0, 0.33, 0));
    return g;
  },

  // ---------------- FACE ----------------
  plague_mask: () => {
    const l = CM(0x2a2018, 'leather');
    const g = group(scaled(mesh(new THREE.SphereGeometry(0.155, 16, 12, Math.PI / 2, Math.PI), l, 0, 0.0, 0), 1, 1.05, 1.05),
      cone(0.06, 0.3, l, 0, -0.06, -0.27, -Math.PI / 2 - 0.35, 0, 0));
    for (const s of [-1, 1]) {
      g.add(tor(0.035, 0.009, CM(0xb08a40, 'metal'), s * 0.055, 0.03, -0.14));
      g.add(mesh(new THREE.CircleGeometry(0.033, 14), transparent(0xc08030, 0.6), s * 0.055, 0.03, -0.143, 0, Math.PI, 0));
    }
    g.add(scaled(tor(0.156, 0.008, CM(0x1a120c, 'leather'), 0, 0.04, 0, Math.PI / 2), 1, 1, 1));
    return g;
  },
  broken_doll: () => {
    const porcelain = M(0xf0e8e0, { roughness: 0.2 });
    const g = group(scaled(mesh(new THREE.SphereGeometry(0.152, 18, 12, Math.PI / 2, Math.PI, 0.25, Math.PI * 0.7), porcelain, 0, -0.01, 0.0), 0.98, 1.08, 1.02));
    for (const s of [-1, 1]) {
      g.add(sph(0.022, M(0x3060a0, { roughness: 0.1 }), s * 0.052, 0.03, -0.137));
      g.add(scaled(sph(0.024, M(0xe08080, { transparent: true, opacity: 0.6 }), s * 0.08, -0.04, -0.125), 1, 0.6, 0.3));
    }
    g.add(box(0.035, 0.012, 0.008, M(0xa01818), 0, -0.08, -0.142));
    const crack = M(0x2a2420);
    g.add(box(0.004, 0.08, 0.004, crack, 0.03, 0.08, -0.14, 0, 0, 0.4), box(0.004, 0.05, 0.004, crack, 0.05, 0.03, -0.142, 0, 0, -0.5), box(0.004, 0.06, 0.004, crack, -0.07, -0.02, -0.13, 0, 0, 0.2));
    return g;
  },
  hockey_mask: () => {
    const w = M(0xf0ece2, { roughness: 0.35 });
    const g = group(scaled(mesh(new THREE.SphereGeometry(0.152, 18, 12, Math.PI * 0.62, Math.PI * 0.76, 0.2, Math.PI * 0.62), w, 0, 0, 0), 1, 1.15, 1.08));
    const hole = M(0x0a0a0a);
    for (let i = 0; i < 8; i++) g.add(sph(0.007, hole, -0.04 + (i % 4) * 0.027, -0.04 - Math.floor(i / 4) * 0.025, -0.155));
    for (const s of [-1, 1]) {
      g.add(scaled(sph(0.024, hole, s * 0.05, 0.035, -0.148), 1.2, 0.8, 0.3));
      g.add(box(0.008, 0.06, 0.004, M(0xb01818), s * 0.075, 0.07, -0.142, 0, 0, s * 0.3));
    }
    return g;
  },
  gas_mask: () => {
    const r = CM(0x1a1a1a, 'rubber');
    const g = group(scaled(mesh(new THREE.SphereGeometry(0.15, 16, 12, Math.PI * 0.6, Math.PI * 0.8, 0.3, Math.PI * 0.6), r, 0, -0.01, 0), 1, 1.1, 1.08));
    for (const s of [-1, 1]) {
      g.add(tor(0.034, 0.01, CM(0x4a4a4a, 'metal'), s * 0.055, 0.03, -0.14));
      g.add(mesh(new THREE.CircleGeometry(0.032, 14), transparent(0x405040, 0.7), s * 0.055, 0.03, -0.145, 0, Math.PI, 0));
    }
    g.add(cyl(0.04, 0.045, 0.08, CM(0x4a5a3a, 'metal'), 0, -0.08, -0.17, Math.PI / 2 - 0.4));
    g.add(scaled(tor(0.154, 0.01, r, 0, 0.04, 0, Math.PI / 2), 1, 1, 1));
    return g;
  },
  clown_nose: () => group(sph(0.03, M(0xd01010, { roughness: 0.3 }), 0, -0.005, -0.165)),
  fake_mustache: () => {
    const h = CM(0x2a1a10, 'fur');
    const g = new THREE.Group();
    for (const s of [-1, 1]) g.add(scaled(tor(0.028, 0.012, h, s * 0.032, -0.05, -0.145, 0, 0, s * 0.3), 1, 0.7, 1));
    return g;
  },
  cool_shades: () => {
    const f = M(0x0a0a0a, { roughness: 0.2 });
    const lens = M(0x101418, { roughness: 0.05, metalness: 0.6 });
    const g = group(box(0.25, 0.012, 0.01, f, 0, 0.055, -0.15));
    for (const s of [-1, 1]) {
      g.add(box(0.095, 0.05, 0.01, lens, s * 0.058, 0.03, -0.152));
      g.add(box(0.008, 0.008, 0.13, f, s * 0.12, 0.05, -0.085));
    }
    return g;
  },
  eye_patch: () => group(scaled(sph(0.03, CM(0x0a0a0a, 'leather'), -0.052, 0.03, -0.14), 1.1, 0.95, 0.35),
    scaled(tor(0.152, 0.005, CM(0x0a0a0a, 'leather'), 0, 0.06, 0, Math.PI / 2 - 0.25), 1, 1, 1)),
  bandit_mask: () => {
    const m = CM(0x0e0e0e, 'cloth');
    const g = group(scaled(mesh(new THREE.CylinderGeometry(0.154, 0.154, 0.055, 22, 1, true), m.clone(), 0, 0.03, 0), 1, 1, 1.02));
    g.children[0].material.side = THREE.DoubleSide;
    for (const s of [-1, 1]) g.add(scaled(sph(0.022, M(0x1a1410), s * 0.052, 0.03, -0.153), 1.2, 0.8, 0.2));
    return g;
  },
  goat_mask: () => {
    const fur = CM(0xd8d0c0, 'fur');
    const g = group(scaled(sph(0.17, fur, 0, 0.02, 0), 0.95, 1.05, 1.05), scaled(sph(0.08, fur, 0, -0.05, -0.18), 0.85, 0.8, 1.4),
      scaled(sph(0.025, M(0x2a2020), 0, -0.03, -0.29), 1.4, 0.8, 0.6), cone(0.025, 0.12, fur, 0, -0.17, -0.17, Math.PI + 0.3, 0, 0));
    for (const s of [-1, 1]) {
      g.add(scaled(cone(0.04, 0.16, fur, s * 0.17, 0.04, 0.0, 0, 0, s * (Math.PI / 2 + 0.4)), 1, 1, 0.4));
      g.add(cone(0.025, 0.14, CM(0x5a4a3a, 'shiny'), s * 0.07, 0.2, -0.02, -0.3, 0, -s * 0.3));
      g.add(scaled(sph(0.02, G(0xffb030, 1.5), s * 0.07, 0.04, -0.15), 1, 0.5, 0.5));
    }
    g.userData.hideHead = true;
    return g;
  },

  // ---------------- BACK ----------------
  glowstick_pack: () => {
    const g = group(box(0.28, 0.32, 0.13, CM(0x2a3a4a), 0, -0.24, 0.15), box(0.24, 0.1, 0.03, CM(0x1e2a36), 0, -0.34, 0.225));
    [0x40ff60, 0xff40c0, 0x40c0ff, 0xffe040, 0xff6020, 0xb040ff].forEach((c, i) => g.add(cyl(0.012, 0.012, 0.2, G(c, 2.6), -0.1 + i * 0.04, -0.02, 0.15 + (i % 2) * 0.03, 0, 0, (i - 2.5) * 0.08)));
    return g;
  },
  rail_pack: () => {
    const canvas = CM(0x6a5a3a);
    const g = group(box(0.28, 0.34, 0.14, canvas, 0, -0.26, 0.15), box(0.26, 0.08, 0.16, CM(0x5a4a2e), 0, -0.1, 0.15),
      scaled(tor(0.08, 0.02, CM(0xb09060, 'cloth'), 0, -0.44, 0.17, Math.PI / 2), 1, 1, 0.6));
    g.add(cyl(0.025, 0.03, 0.07, M(0xffd080, { transparent: true, opacity: 0.6 }), 0.17, -0.36, 0.16), sph(0.015, G(0xffb040, 3), 0.17, -0.36, 0.16));
    return g;
  },
  shadow_cloak: () => {
    const geo = new THREE.PlaneGeometry(0.62, 1.25, 8, 8);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), x = pos.getX(i);
      pos.setZ(i, Math.pow((0.6 - y) * 0.45, 2) * 0.55);
      if (y < -0.55) pos.setY(i, y - Math.abs(Math.sin(x * 21)) * 0.12);
    }
    geo.computeVertexNormals();
    const m = CM(0x0c0a10, 'cloth').clone();
    m.side = THREE.DoubleSide;
    const c = mesh(geo, m, 0, -0.62, 0.17);
    const hood = scaled(mesh(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), m, 0, 0.16, 0.1, -1.3, 0, 0), 1, 1, 0.9);
    return group(c, hood, box(0.48, 0.05, 0.05, CM(0x0a0a0a), 0, -0.02, 0.15));
  },
  teddy_backpack: () => {
    const fur = CM(0x7a5434, 'fur');
    const g = group(scaled(sph(0.15, fur, 0, -0.28, 0.2), 1, 1.15, 0.7), sph(0.1, fur, 0, -0.06, 0.2), scaled(sph(0.06, CM(0xb08a60, 'fur'), 0, -0.3, 0.29), 1, 1.2, 0.4));
    for (const s of [-1, 1]) g.add(sph(0.04, fur, s * 0.08, 0.02, 0.2));
    g.add(sph(0.014, M(0x111111, { roughness: 0.2 }), -0.035, -0.04, 0.29), box(0.024, 0.004, 0.004, M(0x111111), 0.035, -0.04, 0.293), sph(0.016, M(0x2a1a10), 0, -0.08, 0.3));
    return g;
  },
  angel_wings: () => {
    const g = group(featherWing(-1, 0xf4f2ee, 0xfff8e0), featherWing(1, 0xf4f2ee, 0xfff8e0));
    g.children.forEach((w) => (w.position.set(0, -0.12, 0.18)));
    g.userData.wings = true;
    return g;
  },
  bat_wings: () => {
    const g = group(batWing(-1, 0x1a1012, 0.9), batWing(1, 0x1a1012, 0.9));
    g.children.forEach((w) => w.position.set(0, -0.1, 0.17));
    g.userData.wings = true;
    return g;
  },
  jetpack: () => {
    const steel = CM(0xb8bcc0, 'metal');
    const g = group(box(0.16, 0.28, 0.08, CM(0x3a3a3a, 'metal'), 0, -0.22, 0.17));
    const flames = [];
    for (const s of [-1, 1]) {
      g.add(cyl(0.06, 0.06, 0.36, steel, s * 0.1, -0.24, 0.23), sph(0.06, steel, s * 0.1, -0.06, 0.23), cone(0.05, 0.08, CM(0x2a2a2a, 'metal'), s * 0.1, -0.46, 0.23, Math.PI, 0, 0));
      const f = cone(0.04, 0.16, new THREE.MeshBasicMaterial({ color: 0xff8020, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }), s * 0.1, -0.57, 0.23, Math.PI, 0, 0);
      flames.push(f);
      g.add(f);
    }
    g.userData.anim = (o, t) => flames.forEach((f, i) => { const k = 0.6 + Math.random() * 0.5; f.scale.set(1, k, 1); f.position.y = -0.5 - 0.08 * k; });
    return g;
  },
  guitar: () => {
    const wood = CM(0xb07838, 'shiny');
    const g = new THREE.Group();
    const body = new THREE.Group();
    body.add(scaled(sph(0.16, wood, 0, -0.1, 0), 1, 1, 0.3), scaled(sph(0.12, wood, 0, 0.1, 0), 1, 1, 0.3), mesh(new THREE.CircleGeometry(0.04, 16), M(0x111111), 0, 0.0, 0.05));
    body.add(box(0.05, 0.45, 0.03, CM(0x3a2414, 'shiny'), 0, 0.42, 0), box(0.07, 0.1, 0.025, CM(0x2a1a10, 'shiny'), 0, 0.68, 0));
    body.position.set(0.0, -0.3, 0.2);
    body.rotation.set(0, 0, 0.7);
    g.add(body);
    return g;
  },

  // ---------------- AURAS (feet origin) ----------------
  flickering_halo: () => {
    const m = new THREE.MeshBasicMaterial({ color: 0xf0fff8, transparent: true, opacity: 1 });
    const ring = tor(0.17, 0.014, m, 0, 1.92, 0, Math.PI / 2);
    const g = group(ring, tor(0.17, 0.03, new THREE.MeshBasicMaterial({ color: 0xc0ffe0, transparent: true, opacity: 0.25, depthWrite: false }), 0, 1.92, 0, Math.PI / 2));
    let nextFlick = 0, off = false;
    g.userData.anim = (o, t) => {
      if (t > nextFlick) { off = !off && Math.random() < 0.6; nextFlick = t + (off ? 0.05 + Math.random() * 0.12 : 0.4 + Math.random() * 2.5); }
      m.opacity = off ? 0.15 : 1;
      o.children[1].material.opacity = off ? 0.03 : 0.25;
    };
    return g;
  },
  firefly_swarm: () => {
    const g = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const f = sph(0.015, G(i % 3 ? 0xd8ff60 : 0xffe060, 3), 0, 0, 0);
      f.userData.r = 0.35 + (i % 4) * 0.12;
      f.userData.y = 0.5 + (i % 5) * 0.3;
      g.add(f);
    }
    g.userData.anim = orbit(0.8, 0.15);
    return g;
  },
  rain_cloud: () => {
    const cloud = CM(0x8a8e96, 'cloth');
    const g = new THREE.Group();
    const c = new THREE.Group();
    for (let i = 0; i < 6; i++) c.add(sph(0.09 + (i % 2) * 0.03, cloud, Math.cos(i) * 0.12, Math.sin(i * 3) * 0.02, Math.sin(i) * 0.08));
    c.position.y = 2.15;
    g.add(c);
    const dropM = new THREE.MeshBasicMaterial({ color: 0x9ac8ff, transparent: true, opacity: 0.7 });
    const drops = [];
    for (let i = 0; i < 12; i++) { const d = box(0.006, 0.07, 0.006, dropM, (Math.random() - 0.5) * 0.3, 2.0, (Math.random() - 0.5) * 0.2); drops.push(d); g.add(d); }
    g.userData.anim = (o, t, dt) => drops.forEach((d) => { d.position.y -= dt * 2.2; if (d.position.y < 0.1) d.position.y = 2.08; });
    return g;
  },
  ghost_orbs: () => {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const o = sph(0.045, new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.55, depthWrite: false }), 0, 0, 0);
      o.userData.r = 0.55;
      o.userData.y = 0.6 + i * 0.25;
      g.add(o);
    }
    g.userData.anim = orbit(0.6, 0.08);
    return g;
  },
  snow_aura: () => {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 18; i++) {
      const f = box(0.018, 0.018, 0.004, m, 0, 0, 0, 0, 0, 0.78);
      f.userData.r = 0.3 + (i % 5) * 0.1;
      f.userData.y = 0.3 + (i % 9) * 0.2;
      g.add(f);
    }
    g.userData.anim = orbit(0.5, 0.25);
    return g;
  },

  // ---------------- PETS (companion slot) ----------------
  haunted_lantern: () => {
    const g = group(cyl(0.07, 0.08, 0.03, CM(0x2a2a2a, 'metal'), 0, -0.08, 0), cyl(0.06, 0.06, 0.14, M(0xffd080, { transparent: true, opacity: 0.45 }), 0, 0.0, 0),
      cone(0.08, 0.07, CM(0x2a2a2a, 'metal'), 0, 0.105, 0), tor(0.04, 0.007, CM(0x2a2a2a, 'metal'), 0, 0.17, 0));
    const flame = sph(0.03, G(0x60ffd0, 3), 0, -0.01, 0);
    g.add(flame);
    for (const s of [-1, 1]) g.add(sph(0.007, M(0x050505), s * 0.01, 0.005, -0.028));
    g.userData.anim = (o, t) => { flame.scale.setScalar(0.85 + Math.sin(t * 13) * 0.1 + Math.random() * 0.08); o.rotation.z = Math.sin(t * 1.3) * 0.12; };
    return g;
  },
  ghost_buddy: () => {
    const w = new THREE.MeshStandardMaterial({ color: 0xf4f6ff, transparent: true, opacity: 0.85, roughness: 0.6, emissive: 0x404858, emissiveIntensity: 0.4 });
    const skirtGeo = new THREE.CylinderGeometry(0.1, 0.13, 0.12, 16, 1, true);
    const p = skirtGeo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) - Math.abs(Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 3)) * 0.04);
    const g = group(sph(0.1, w, 0, 0.06, 0), mesh(skirtGeo, w, 0, -0.01, 0));
    g.children[1].material = w.clone();
    g.children[1].material.side = THREE.DoubleSide;
    for (const s of [-1, 1]) g.add(scaled(sph(0.018, M(0x0a0a0a), s * 0.035, 0.08, -0.09), 1, 1.4, 0.5));
    g.add(scaled(sph(0.015, M(0x0a0a0a), 0, 0.03, -0.095), 1.2, 1, 0.5));
    g.userData.anim = (o, t) => { o.rotation.z = Math.sin(t * 2) * 0.15; o.position.y = Math.sin(t * 2.6) * 0.03; };
    return g;
  },
  crow_companion: () => {
    const b = CM(0x101014, 'shiny');
    const g = group(scaled(sph(0.07, b, 0, 0, 0), 0.8, 0.8, 1.3), sph(0.045, b, 0, 0.05, -0.08), cone(0.015, 0.06, M(0x2a2a2a), 0, 0.045, -0.14, -Math.PI / 2, 0, 0),
      scaled(cone(0.04, 0.12, b, 0, -0.01, 0.13, Math.PI / 2, 0, 0), 1, 1, 0.3));
    for (const s of [-1, 1]) g.add(sph(0.007, G(0xffd030, 2), s * 0.022, 0.06, -0.11));
    const wings = [batWing(-1, 0x101014, 0.45), batWing(1, 0x101014, 0.45)];
    wings.forEach((w) => { w.position.set(0, 0.03, 0); g.add(w); });
    g.userData.anim = (o, t) => wings.forEach((w) => (w.rotation.z = w.userData.flap * Math.sin(t * 9) * 0.6));
    return g;
  },
  bat_companion: () => {
    const b = CM(0x2a1a1e, 'fur');
    const g = group(scaled(sph(0.045, b, 0, 0, 0), 1, 1.2, 1), sph(0.035, b, 0, 0.055, 0), cone(0.012, 0.03, b, -0.02, 0.09, 0), cone(0.012, 0.03, b, 0.02, 0.09, 0));
    for (const s of [-1, 1]) g.add(sph(0.007, G(0xff3030, 2), s * 0.014, 0.06, -0.03));
    const wings = [batWing(-1, 0x1a1012, 0.5), batWing(1, 0x1a1012, 0.5)];
    wings.forEach((w) => { w.position.set(0, 0.02, 0); g.add(w); });
    g.userData.anim = (o, t) => { wings.forEach((w) => (w.rotation.y = w.userData.flap * Math.sin(t * 16) * 0.9)); o.position.y = Math.sin(t * 5) * 0.03; };
    return g;
  },
  pumpkin_spirit: () => {
    const g = group(scaled(sph(0.09, M(0xd06a10, { roughness: 0.6 }), 0, 0, 0), 1.15, 0.9, 1.1), cyl(0.012, 0.016, 0.04, M(0x3a5a20), 0, 0.09, 0));
    for (const s of [-1, 1]) g.add(cone(0.016, 0.025, G(0xffb030, 2.5), s * 0.03, 0.02, -0.088, -Math.PI / 2, 0, 0));
    g.add(box(0.05, 0.012, 0.01, G(0xffb030, 2.5), 0, -0.025, -0.092));
    g.userData.anim = (o, t) => { o.rotation.y = Math.sin(t * 1.4) * 0.4; };
    return g;
  },
  glow_wisp: () => {
    const core = sph(0.035, G(0x80d0ff, 3), 0, 0, 0);
    const halo = sph(0.08, new THREE.MeshBasicMaterial({ color: 0x4090ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }), 0, 0, 0);
    const tail = [];
    const g = group(core, halo);
    for (let i = 0; i < 5; i++) { const s = sph(0.02 - i * 0.003, new THREE.MeshBasicMaterial({ color: 0x80c0ff, transparent: true, opacity: 0.5 - i * 0.08, depthWrite: false }), 0, 0, 0.04 + i * 0.03); tail.push(s); g.add(s); }
    g.userData.anim = (o, t) => { halo.scale.setScalar(1 + Math.sin(t * 5) * 0.15); tail.forEach((s, i) => (s.position.x = Math.sin(t * 4 - i * 0.7) * 0.02 * i)); };
    return g;
  },
  rubber_duck: () => {
    const y = M(0xffd820, { roughness: 0.35 });
    const g = group(scaled(sph(0.07, y, 0, 0, 0), 1, 0.8, 1.2), sph(0.045, y, 0, 0.065, -0.04), scaled(cone(0.02, 0.04, M(0xff7a10), 0, 0.055, -0.095, -Math.PI / 2, 0, 0), 1.3, 1, 0.6),
      scaled(cone(0.03, 0.05, y, 0, 0.02, 0.085, Math.PI / 2 - 0.5, 0, 0), 1, 1, 0.5));
    for (const s of [-1, 1]) g.add(sph(0.007, M(0x111111), s * 0.022, 0.08, -0.075));
    g.userData.anim = (o, t) => { o.rotation.z = Math.sin(t * 1.8) * 0.15; o.rotation.x = Math.sin(t * 1.3) * 0.1; };
    return g;
  },
  mini_ufo: () => {
    const steel = CM(0xa8b0b8, 'metal');
    const g = group(scaled(sph(0.12, steel, 0, 0, 0), 1, 0.25, 1), sph(0.05, transparent(0x80ffb0, 0.5), 0, 0.03, 0));
    const lights = [];
    for (let i = 0; i < 6; i++) { const l = sph(0.01, G(0xffe040, 2.5), Math.cos(i * 1.047) * 0.11, -0.005, Math.sin(i * 1.047) * 0.11); lights.push(l); g.add(l); }
    const beam = cone(0.09, 0.4, new THREE.MeshBasicMaterial({ color: 0x80ffb0, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }), 0, -0.22, 0);
    g.add(beam);
    g.userData.anim = (o, t) => { o.rotation.y = t * 2; lights.forEach((l, i) => l.scale.setScalar(Math.sin(t * 6 + i) > 0 ? 1 : 0.4)); beam.material.opacity = 0.08 + Math.sin(t * 3) * 0.04; };
    return g;
  },
};

// Gloves need the hand object, so they are described here and turned into decorators by cosmetics.js.
export const NEW_GLOVES = {
  green_gloves: [0x208a30],
  white_gloves: [0xf4f2ee],
  work_gloves: [0x9a7a50, { leather: true }],
  claw_gloves: [0x3a2a24, { extra: () => group(...[-1, 0, 1].map((i) => cone(0.006, 0.045, M(0xe8e0c8, { roughness: 0.3 }), i * 0.017, 0.022, -0.035, -Math.PI / 2 + 0.3, 0, 0))) }],
  gold_gloves: [0xd4a537, { metal: true }],
  skeleton_gloves: [0x101010, { extra: () => group(box(0.006, 0.05, 0.004, G(0xe8f0e0, 1.4), -0.015, 0.022, -0.01), box(0.006, 0.05, 0.004, G(0xe8f0e0, 1.4), 0.0, 0.022, -0.01), box(0.006, 0.05, 0.004, G(0xe8f0e0, 1.4), 0.015, 0.022, -0.01)) }],
};

// Small static stand-ins used when a trail is shown on a shelf or in the preview.
export function trailPreview(id) {
  const g = new THREE.Group();
  const cols = { ghostly_trail: 0xcfe4ff, ember_trail: 0xff7a20, bubble_trail: 0xd8f4ff, muddy_footprints: 0x3a2614, star_trail: 0xffd040, leaf_trail: 0xd06a10 };
  const c = cols[id] || 0xffffff;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    let o;
    if (id === 'muddy_footprints') { o = mesh(new THREE.CircleGeometry(0.05, 10), M(c), (i % 2 ? 0.06 : -0.06), 0.005, -t * 0.8 + 0.4, -Math.PI / 2, 0, 0); o.scale.set(0.8, 1.7, 1); }
    else o = sph(0.02 + t * 0.025, id === 'bubble_trail' ? transparent(c, 0.4) : G(c, 2), Math.sin(t * 6) * 0.1, 0.05 + t * 0.4, -t * 0.4 + 0.2);
    g.add(o);
  }
  return g;
}
