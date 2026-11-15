// 3D models for every item in shared/catalog.js. Models are built in AVATAR space:
// front = -Z, up = +Y. Head items anchor at the head center (head radius ~0.16),
// back items at the upper back, body items around the torso, tools in the right hand
// pointing -Z with the grip at the origin.
import * as THREE from 'three';
import { colorMat, glowMat, mat } from './textures.js';
import { ITEM_MAP } from '/shared/catalog.js';

const M = (c, o) => colorMat(c, o);
const G = (c, i) => glowMat(c, i);
function mesh(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  if (s !== 1) m.scale.setScalar(s);
  return m;
}
const box = (w, h, d, m, ...p) => mesh(new THREE.BoxGeometry(w, h, d), m, ...p);
const sph = (r, m, ...p) => mesh(new THREE.SphereGeometry(r, 12, 9), m, ...p);
const cyl = (rt, rb, h, m, ...p) => mesh(new THREE.CylinderGeometry(rt, rb, h, 12), m, ...p);
const cone = (r, h, m, ...p) => mesh(new THREE.ConeGeometry(r, h, 10), m, ...p);
const tor = (r, t, m, ...p) => mesh(new THREE.TorusGeometry(r, t, 8, 20), m, ...p);
const group = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => k && g.add(k)); return g; };

function ear(color, inner, x, rz, h = 0.22) {
  return group(cone(0.05, h, M(color), x, 0.2, 0, 0, 0, rz), cone(0.03, h * 0.75, M(inner), x, 0.19, -0.012, 0, 0, rz));
}

function torsoShell(color, { glowColor = null, r = 0.235 } = {}) {
  const g = group(mesh(new THREE.CapsuleGeometry(r, 0.42, 6, 12), M(color), 0, 1.15, 0));
  g.add(mesh(new THREE.CapsuleGeometry(0.085, 0.62, 4, 8), M(color), -0.1, 0.45, 0));
  g.add(mesh(new THREE.CapsuleGeometry(0.085, 0.62, 4, 8), M(color), 0.1, 0.45, 0));
  if (glowColor) {
    g.add(box(0.03, 0.4, 0.02, G(glowColor, 2), 0, 1.18, -r - 0.005));
    g.add(tor(r + 0.003, 0.012, G(glowColor, 2), 0, 0.92, 0, Math.PI / 2));
  }
  g.userData.bodyShell = true;
  return g;
}

function armorSet(main, trim, glow, opts = {}) {
  const g = torsoShell(main, { r: 0.25 });
  g.add(box(0.5, 0.12, 0.3, M(trim, { metalness: 0.7, roughness: 0.3 }), 0, 1.42, 0));
  for (const s of [-1, 1]) {
    g.add(sph(0.12, M(trim, { metalness: 0.7, roughness: 0.3 }), s * 0.28, 1.4, 0, 0, 0, 0));
    g.add(box(0.12, 0.16, 0.14, M(trim), s * 0.1, 0.08, -0.02));
  }
  g.add(box(0.04, 0.5, 0.02, G(glow, 2.4), 0, 1.15, -0.258));
  g.add(tor(0.26, 0.015, G(glow, 2.4), 0, 0.95, 0, Math.PI / 2));
  const helmet = group(
    sph(0.19, M(main, { metalness: 0.6, roughness: 0.35 }), 0, 0.02, 0),
    box(0.26, 0.05, 0.05, G(glow, 3), 0, 0.02, -0.17),
  );
  if (opts.horns) helmet.add(cone(0.04, 0.2, M(trim), -0.12, 0.2, 0, 0, 0, 0.4), cone(0.04, 0.2, M(trim), 0.12, 0.2, 0, 0, 0, -0.4));
  if (opts.crest) helmet.add(box(0.03, 0.12, 0.3, M(trim), 0, 0.2, 0));
  helmet.userData.headAnchor = true;
  g.userData.helmet = helmet;
  return g;
}

function gloves(color, opts = {}) {
  // returns a function that decorates a hand group
  return (hand) => {
    const m = opts.glow ? G(color, 1.6) : M(color, opts.metal ? { metalness: 0.8, roughness: 0.25 } : {});
    hand.userData.setGlove?.(m);
    if (opts.extra) hand.add(opts.extra());
  };
}

function wings() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.quadraticCurveTo(0.35 * s, 0.35, 0.7 * s, 0.25);
    sh.lineTo(0.55 * s, 0.05);
    sh.lineTo(0.62 * s, -0.12);
    sh.lineTo(0.42 * s, -0.05);
    sh.lineTo(0.38 * s, -0.25);
    sh.lineTo(0.2 * s, -0.1);
    sh.lineTo(0, 0);
    const w = mesh(new THREE.ShapeGeometry(sh), M(0x4a1a2a, { side: THREE.DoubleSide }), 0.05 * s, 0, 0.05, 0, s * 0.35, 0);
    w.userData.flap = s;
    g.add(w);
  }
  g.userData.wings = true;
  return g;
}

function cape(color, glow) {
  const geo = new THREE.PlaneGeometry(0.55, 1.0, 1, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.pow((0.5 - pos.getY(i)) * 0.5, 2) * 0.6);
  geo.computeVertexNormals();
  const c = mesh(geo, M(color, { side: THREE.DoubleSide }), 0, -0.55, 0.05);
  c.userData.cape = true;
  const g = group(c, box(0.5, 0.05, 0.05, M(0x111111), 0, -0.05, 0));
  if (glow) {
    const trim = mesh(new THREE.PlaneGeometry(0.56, 0.03), G(glow, 2.4), 0, -1.04, 0.15);
    trim.material.side = THREE.DoubleSide;
    g.add(trim);
  }
  return g;
}

const BUILD = {
  // ---------- HEAD ----------
  oversized_glasses: () => group(tor(0.07, 0.012, M(0x111111), -0.075, 0.02, -0.165), tor(0.07, 0.012, M(0x111111), 0.075, 0.02, -0.165),
    mesh(new THREE.CircleGeometry(0.065, 16), M(0x9fc0d0, { transparent: true, opacity: 0.35 }), -0.075, 0.02, -0.168),
    mesh(new THREE.CircleGeometry(0.065, 16), M(0x9fc0d0, { transparent: true, opacity: 0.35 }), 0.075, 0.02, -0.168), box(0.03, 0.01, 0.01, M(0x111111), 0, 0.03, -0.17)),
  bunny_ears: () => group(ear(0xf0d8e0, 0xe890b0, -0.06, 0.15, 0.32), ear(0xf0d8e0, 0xe890b0, 0.06, -0.25, 0.3)),
  devil_horns: () => group(cone(0.035, 0.12, M(0xb01818), -0.08, 0.17, -0.02, 0, 0, 0.35), cone(0.035, 0.12, M(0xb01818), 0.08, 0.17, -0.02, 0, 0, -0.35)),
  pumpkin_head: () => {
    const g = group(mesh(new THREE.SphereGeometry(0.24, 14, 10), M(0xd06a10), 0, 0.02, 0, 0, 0, 0), cyl(0.025, 0.03, 0.08, M(0x3a5a20), 0, 0.27, 0));
    g.children[0].scale.set(1.1, 0.9, 1.05);
    for (const x of [-0.08, 0.08]) g.add(cone(0.04, 0.06, G(0xffb030, 2.5), x, 0.06, -0.23, -Math.PI / 2, 0, 0));
    g.add(box(0.14, 0.03, 0.02, G(0xffb030, 2.5), 0, -0.07, -0.235));
    g.userData.hideHead = true;
    return g;
  },
  glowing_crown: () => {
    const g = group(cyl(0.12, 0.12, 0.07, G(0xa0f0ff, 1.8), 0, 0.17, 0));
    for (let i = 0; i < 6; i++) g.add(cone(0.022, 0.08, G(0xe0ffff, 2.2), Math.cos(i) * 0.11, 0.24, Math.sin(i) * 0.11));
    return g;
  },
  top_hat: () => group(cyl(0.11, 0.11, 0.24, M(0x141414), 0, 0.26, 0), cyl(0.18, 0.18, 0.015, M(0x141414), 0, 0.14, 0), cyl(0.112, 0.112, 0.04, M(0x7a1010), 0, 0.17, 0)),
  cat_ears: () => group(cone(0.05, 0.1, M(0x151515), -0.09, 0.17, 0, 0, 0, 0.3), cone(0.05, 0.1, M(0x151515), 0.09, 0.17, 0, 0, 0, -0.3),
    cone(0.03, 0.06, M(0xd08aa0), -0.088, 0.165, -0.02, 0, 0, 0.3), cone(0.03, 0.06, M(0xd08aa0), 0.088, 0.165, -0.02, 0, 0, -0.3)),
  ghost_hood: () => {
    const g = group(mesh(new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), M(0xe8e6e0, { side: THREE.DoubleSide }), 0, 0.02, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.25, 14, 1, true), M(0xe8e6e0, { side: THREE.DoubleSide }), 0, -0.15, 0));
    for (const x of [-0.06, 0.06]) g.add(mesh(new THREE.CircleGeometry(0.03, 10), M(0x050505), x, 0.02, -0.2, 0, Math.PI, 0));
    g.userData.hideHead = true;
    return g;
  },
  bookworm_glasses: () => group(tor(0.05, 0.008, M(0xb08a40, { metalness: 0.8 }), -0.065, 0.02, -0.165), tor(0.05, 0.008, M(0xb08a40, { metalness: 0.8 }), 0.065, 0.02, -0.165), box(0.03, 0.006, 0.006, M(0xb08a40), 0, 0.025, -0.17)),
  goat_skull_mask: () => {
    const g = group(mesh(new THREE.SphereGeometry(0.18, 12, 9), M(0xd8cfb8), 0, 0.02, -0.02), box(0.12, 0.1, 0.2, M(0xd8cfb8), 0, -0.06, -0.17));
    g.children[0].scale.set(0.95, 1.05, 1.1);
    for (const s of [-1, 1]) {
      g.add(cone(0.04, 0.22, M(0x4a3a2a), s * 0.12, 0.2, 0.02, 0.4, 0, -s * 0.6));
      g.add(sph(0.03, M(0x050505), s * 0.06, 0.04, -0.18));
    }
    g.userData.hideHead = true;
    return g;
  },
  watcher_eyes: () => {
    const g = group(sph(0.025, G(0xffffff, 3), -0.06, 0.32, -0.05), sph(0.025, G(0xffffff, 3), 0.06, 0.32, -0.05));
    g.userData.float = true;
    return g;
  },
  explorer_hat: () => group(cyl(0.13, 0.14, 0.1, M(0x8a6a40), 0, 0.17, 0), cyl(0.24, 0.24, 0.012, M(0x8a6a40), 0, 0.13, 0), cyl(0.132, 0.132, 0.025, M(0x3a2a1a), 0, 0.15, 0)),
  night_stalker_mask: () => group(box(0.3, 0.12, 0.05, M(0x111111), 0, 0.03, -0.155), box(0.07, 0.025, 0.01, G(0xff2020, 2.5), -0.065, 0.03, -0.182), box(0.07, 0.025, 0.01, G(0xff2020, 2.5), 0.065, 0.03, -0.182)),
  legend_crown: () => {
    const g = group(cyl(0.13, 0.12, 0.09, M(0xd4a537, { metalness: 0.9, roughness: 0.25 }), 0, 0.18, 0));
    for (let i = 0; i < 8; i++) g.add(cone(0.025, 0.1, M(0xd4a537, { metalness: 0.9 }), Math.cos(i * 0.785) * 0.12, 0.27, Math.sin(i * 0.785) * 0.12));
    g.add(sph(0.025, G(0xff3060, 2), 0, 0.2, -0.13));
    return g;
  },
  golden_staff_crown: () => {
    const g = BUILD.legend_crown();
    g.add(box(0.16, 0.03, 0.01, G(0x40ff80, 2.5), 0, 0.17, -0.135));
    return g;
  },

  // ---------- BACK ----------
  mini_backpack: () => group(box(0.26, 0.3, 0.12, M(0x3a5a8a), 0, -0.25, 0.12), box(0.2, 0.1, 0.03, M(0x2a4a7a), 0, -0.35, 0.19)),
  dragon_wings: () => wings(),
  glowing_cape: () => cape(0x2a1a4a, 0x80a0ff),
  skeleton_backpack: () => {
    const g = group(box(0.05, 0.35, 0.04, M(0xe0dccc), 0, -0.25, 0.16));
    for (let i = 0; i < 4; i++) g.add(tor(0.11 - i * 0.012, 0.012, M(0xe0dccc), 0, -0.12 - i * 0.08, 0.13, 0, Math.PI / 2, Math.PI / 2));
    g.add(sph(0.07, M(0xe0dccc), 0.0, -0.02, 0.18));
    return g;
  },
  tiny_stuffed_animal: () => {
    const g = group(sph(0.06, M(0x8a8884), 0.2, 0.06, 0.02), sph(0.045, M(0x8a8884), 0.2, 0.14, 0.0), sph(0.02, M(0x8a8884), 0.165, 0.17, 0), sph(0.02, M(0x8a8884), 0.235, 0.17, 0), sph(0.012, M(0x111111), 0.2, 0.135, -0.04));
    return g;
  },
  golden_koala: () => {
    const gold = M(0xd4a537, { metalness: 0.9, roughness: 0.3 });
    return group(sph(0.07, gold, 0.21, 0.06, 0.02), sph(0.05, gold, 0.21, 0.15, 0.0), sph(0.025, gold, 0.17, 0.19, 0), sph(0.025, gold, 0.25, 0.19, 0));
  },
  veteran_cape: () => cape(0x5a1010, 0xffc040),
  staff_cape: () => cape(0x0a0a0a, 0x30ff70),

  // ---------- BODY ----------
  flannel_outfit: () => torsoShell(0x8a2020),
  explorer_outfit: () => {
    const g = torsoShell(0x8a7a50);
    for (const x of [-0.1, 0.1]) g.add(box(0.08, 0.08, 0.03, M(0x6a5a3a), x, 1.05, -0.24));
    return g;
  },
  monster_costume: () => {
    const g = torsoShell(0x3a7a30);
    for (let i = 0; i < 5; i++) g.add(cone(0.03, 0.08, M(0x2a5a20), 0, 1.4 - i * 0.12, 0.24, Math.PI / 2, 0, 0));
    return g;
  },
  halloween_costume: () => {
    const g = torsoShell(0x111111);
    for (let i = 0; i < 4; i++) g.add(box(0.28, 0.025, 0.02, G(0xe8f0e0, 1.2), 0, 1.3 - i * 0.08, -0.24));
    g.add(box(0.03, 0.35, 0.02, G(0xe8f0e0, 1.2), 0, 1.18, -0.245));
    for (const x of [-0.1, 0.1]) g.add(box(0.025, 0.55, 0.02, G(0xe8f0e0, 1.2), x, 0.45, -0.09));
    return g;
  },
  survivor_outfit: () => {
    const g = torsoShell(0x4a4a38);
    g.add(box(0.06, 0.6, 0.02, M(0x2a1a10), 0.08, 1.15, -0.24, 0, 0, 0.5));
    g.add(tor(0.235, 0.025, M(0x2a1a10), 0, 0.95, 0, Math.PI / 2));
    g.add(box(0.1, 0.08, 0.06, M(0x3a2a1a), 0.17, 0.92, -0.18));
    return g;
  },
  neon_outfit: () => {
    const g = torsoShell(0x141428);
    const cols = [0xff30a0, 0x30ffe0, 0xfff030];
    for (let i = 0; i < 3; i++) g.add(tor(0.238, 0.012, G(cols[i], 2.4), 0, 1.0 + i * 0.16, 0, Math.PI / 2));
    return g;
  },
  staff_suit: () => {
    const g = torsoShell(0x0a0a0a, { glowColor: 0x30ff70, r: 0.24 });
    for (const s of [-1, 1]) {
      g.add(box(0.14, 0.08, 0.2, M(0x1a1a1a, { metalness: 0.7, roughness: 0.3 }), s * 0.24, 1.42, 0));
      g.add(box(0.13, 0.08, 0.2, M(0x101010), s * 0.1, 0.06, -0.03));
      g.add(box(0.135, 0.02, 0.21, G(0x30ff70, 2), s * 0.1, 0.11, -0.03));
    }
    const c = cape(0x050505, 0x30ff70);
    c.position.set(0, 1.4, 0.2);
    g.add(c);
    g.userData.staffLabel = true;
    return g;
  },
  moderator_outfit: () => {
    const g = torsoShell(0x14284a, { glowColor: 0x4a8dff });
    g.add(box(0.12, 0.12, 0.02, G(0x4a8dff, 2), 0.12, 1.3, -0.245));
    g.userData.staffLabel = true;
    return g;
  },
  lab_coat: () => {
    const g = torsoShell(0xe8e8e0, { r: 0.245 });
    g.add(mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.5, 12, 1, true), M(0xe8e8e0, { side: THREE.DoubleSide }), 0, 0.7, 0));
    return g;
  },

  // ---------- HANDS ----------
  glowing_gloves: () => gloves(0x40e0ff, { glow: true }),
  skeleton_hands: () => gloves(0xe8e4d4),
  robot_hands: () => gloves(0x9aa4ae, { metal: true, extra: () => sph(0.018, G(0x40c0ff, 2.5), 0, 0.0, -0.05) }),
  red_gloves: () => gloves(0xb02020),
  blue_gloves: () => gloves(0x2040b0),
  purple_gloves: () => gloves(0x6a20a0),
  yellow_gloves: () => gloves(0xd0b020),
  staff_gloves: () => gloves(0x0a0a0a, { extra: () => box(0.07, 0.008, 0.02, G(0x30ff70, 2.5), 0, 0.03, -0.02) }),

  // ---------- AURA ----------
  admin_aura: () => {
    const g = new THREE.Group();
    for (let i = 0; i < 12; i++) {
      const s = sph(0.03, G(0xff3030, 2.5), Math.cos(i * 0.52) * 0.55, 0.1, Math.sin(i * 0.52) * 0.55);
      g.add(s);
    }
    g.add(mesh(new THREE.RingGeometry(0.5, 0.56, 32), G(0xff2020, 1.6), 0, 0.02, 0, -Math.PI / 2));
    g.userData.spin = 1.5;
    return g;
  },

  // ---------- ARMOR ----------
  shadow_armor: () => armorSet(0x0c0a12, 0x2a1a3a, 0xa040ff, { horns: true }),
  phantom_armor: () => armorSet(0xd8e0ea, 0xa8b8d0, 0x60b0ff, { crest: true }),
  overlord_armor: () => armorSet(0x121212, 0xd4a537, 0xffd040, { horns: true, crest: true }),
  void_armor: () => armorSet(0x0a0614, 0x2a0a4a, 0xc040ff, { crest: true }),
  guardian_armor: () => armorSet(0xa8b0b8, 0x3a8a4a, 0x40ff80, { crest: true }),

  // ---------- TOOLS (grip at origin, pointing -Z) ----------
  flashlight: () => group(cyl(0.025, 0.025, 0.22, M(0x2a2a2a, { metalness: 0.6, roughness: 0.4 }), 0, 0, -0.05, Math.PI / 2), cyl(0.04, 0.03, 0.07, M(0x3a3a3a, { metalness: 0.6 }), 0, 0, -0.18, Math.PI / 2), mesh(new THREE.CircleGeometry(0.035, 12), G(0xfff0c0, 2), 0, 0, -0.216, 0, Math.PI, 0)),
  lantern: () => group(cyl(0.06, 0.07, 0.03, M(0x2a2a2a), 0, -0.05, 0), cyl(0.05, 0.05, 0.12, M(0xffd080, { transparent: true, opacity: 0.5 }), 0, 0.03, 0), sph(0.025, G(0xffb040, 3), 0, 0.03, 0), cone(0.065, 0.06, M(0x2a2a2a), 0, 0.12, 0), tor(0.04, 0.006, M(0x2a2a2a), 0, 0.18, 0)),
  toy_hammer: () => group(cyl(0.015, 0.015, 0.3, M(0xffd030), 0, 0.12, 0), cyl(0.06, 0.06, 0.16, M(0xff3040), 0, 0.28, 0, 0, 0, Math.PI / 2)),
  glow_stick: () => group(cyl(0.012, 0.012, 0.18, G(0x50ff60, 2.6), 0, 0.05, 0)),
  noise_maker: () => group(cyl(0.01, 0.035, 0.22, M(0xff40a0), 0, 0, -0.1, Math.PI / 2), cyl(0.012, 0.012, 0.05, M(0x30c0ff), 0, 0, 0.02, Math.PI / 2)),
  ghost_detector: () => group(box(0.08, 0.14, 0.03, M(0x2a3a2a), 0, 0.02, 0), box(0.06, 0.04, 0.005, G(0x40ff80, 1.2), 0, 0.05, -0.017), cyl(0.004, 0.004, 0.1, M(0x888888), 0.03, 0.13, 0), sph(0.008, G(0xff3030, 2), 0.03, 0.18, 0)),
  monster_radar: () => group(box(0.14, 0.1, 0.03, M(0x1a1a1a), 0, 0.02, 0), mesh(new THREE.CircleGeometry(0.04, 20), G(0x20ff60, 1.0), 0, 0.03, -0.017, 0, Math.PI, 0), cyl(0.01, 0.01, 0.06, M(0x444444), 0, -0.05, 0)),
  camera: () => group(box(0.14, 0.1, 0.07, M(0x2a2a2a), 0, 0.02, 0), cyl(0.03, 0.035, 0.05, M(0x111111), 0, 0.02, -0.055, Math.PI / 2), box(0.04, 0.02, 0.02, G(0xffffff, 1.6), 0.04, 0.07, -0.02)),
  gold_blaster: () => {
    const gold = M(0xe0b030, { metalness: 0.8, roughness: 0.3 });
    const g = group(box(0.05, 0.1, 0.05, gold, 0, -0.04, 0.02, 0.25), box(0.06, 0.07, 0.26, gold, 0, 0.03, -0.08), cyl(0.03, 0.04, 0.08, M(0xffe060, { metalness: 0.9 }), 0, 0.03, -0.25, Math.PI / 2),
      mesh(new THREE.CircleGeometry(0.028, 12), G(0xffe040, 3), 0, 0.03, -0.291, 0, Math.PI, 0), tor(0.04, 0.008, G(0xffd030, 2), 0, 0.03, -0.14));
    return g;
  },
  staff_kick_hammer: () => {
    const g = group(cyl(0.018, 0.018, 0.45, M(0x0a0a0a, { metalness: 0.6 }), 0, 0.15, 0), box(0.11, 0.11, 0.24, M(0x0a0a0a, { metalness: 0.7, roughness: 0.3 }), 0, 0.42, 0),
      box(0.115, 0.115, 0.05, G(0x30ff70, 3), 0, 0.42, -0.1), box(0.115, 0.115, 0.05, G(0x30ff70, 3), 0, 0.42, 0.1), tor(0.025, 0.006, G(0x30ff70, 2.5), 0, 0.25, 0, Math.PI / 2));
    g.userData.hammerGlow = 0x30ff70;
    return g;
  },
  staff_hammer_skin: () => {
    const g = BUILD.staff_kick_hammer();
    g.traverse((o) => { if (o.material && o.material.type === 'MeshBasicMaterial') o.material = G(0xb040ff, 3); });
    g.userData.hammerGlow = 0xb040ff;
    return g;
  },
};

export function buildItemModel(itemId) {
  const fn = BUILD[itemId];
  if (!fn) return null;
  const obj = fn();
  if (typeof obj === 'function') return { gloves: obj };
  obj.userData.itemId = itemId;
  return obj;
}

// A display version (for shop shelves, pedestals, mannequins): normalized size, centered.
export function buildDisplayModel(itemId, size = 0.4) {
  const item = ITEM_MAP[itemId];
  let obj = buildItemModel(itemId);
  if (!obj) return null;
  if (obj.gloves) {
    obj = group(box(0.09, 0.03, 0.11, M(0x666666), 0, 0, 0));
    const tmp = new THREE.Group();
    tmp.userData.setGlove = (m) => obj.children[0].material = m;
    BUILD[itemId]()(tmp);
  }
  if (obj.userData.helmet) obj.add(obj.userData.helmet.clone());
  const bb = new THREE.Box3().setFromObject(obj);
  const sz = bb.getSize(new THREE.Vector3());
  const s = size / Math.max(sz.x, sz.y, sz.z, 0.01);
  const c = bb.getCenter(new THREE.Vector3());
  const wrap = new THREE.Group();
  obj.position.sub(c);
  wrap.add(obj);
  wrap.scale.setScalar(s);
  wrap.userData.item = item;
  return wrap;
}
