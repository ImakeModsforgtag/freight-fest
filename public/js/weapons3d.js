// 3D models for the Owner's custom weapons, claws and Gary's TP gun.
// Same convention as tools in cosmetics.js: grip at the origin. Blades point up (+Y),
// guns point forward (-Z).
import * as THREE from 'three';
import { colorMat, glowMat } from './textures.js';
import { WEAPON_SIZES } from '/shared/weapons.js';

const M = (c, o) => colorMat(c, { metalness: 0.7, roughness: 0.3, ...o });
const G = (c, i = 2.6) => glowMat(c, i);
function mesh(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  return m;
}
const box = (w, h, d, m, ...p) => mesh(new THREE.BoxGeometry(w, h, d), m, ...p);
const cyl = (rt, rb, h, m, ...p) => mesh(new THREE.CylinderGeometry(rt, rb, h, 12), m, ...p);

// a flat blade with a sharp tip (extruded shape) so swords read as swords, not sticks
function blade(len, width, curve = 0) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0);
  s.quadraticCurveTo(-width / 2 + curve, len * 0.6, -width * 0.1 + curve * 1.4, len * 0.92);
  s.lineTo(curve * 1.6, len);
  s.lineTo(width / 2 + curve * 1.2, len * 0.86);
  s.quadraticCurveTo(width / 2 + curve, len * 0.5, width / 2, 0);
  s.lineTo(-width / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
  g.translate(0, 0, -0.006);
  return g;
}

export function buildWeaponModel(spec) {
  const g = new THREE.Group();
  if (!spec) return g;
  const s = WEAPON_SIZES[spec.size] || 1;
  const body = M(spec.color);
  const dark = M(0x16161a, { roughness: 0.5 });
  const glow = G(spec.glow);
  switch (spec.kind) {
    case 'sword': {
      g.add(cyl(0.018, 0.02, 0.18, dark, 0, -0.02, 0));
      g.add(box(0.2, 0.025, 0.04, body, 0, 0.08, 0));
      g.add(mesh(blade(0.75 * s, 0.07), body, 0, 0.09, 0));
      g.add(box(0.012, 0.66 * s, 0.026, glow, 0, 0.09 + 0.34 * s, 0));
      break;
    }
    case 'katana': {
      g.add(cyl(0.016, 0.016, 0.26, dark, 0, 0.0, 0));
      g.add(cyl(0.045, 0.045, 0.012, body, 0, 0.135, 0));
      g.add(mesh(blade(0.85 * s, 0.045, 0.05), body, 0, 0.14, 0));
      g.add(box(0.006, 0.8 * s, 0.018, glow, 0.01, 0.14 + 0.4 * s, 0, 0, 0, -0.04));
      break;
    }
    case 'axe': {
      g.add(cyl(0.018, 0.02, 0.65 * s, M(0x4a3020, { metalness: 0.1, roughness: 0.8 }), 0, 0.25 * s, 0));
      const head = new THREE.Shape();
      head.moveTo(0, -0.07); head.quadraticCurveTo(0.2, -0.16, 0.24, 0.0); head.quadraticCurveTo(0.2, 0.16, 0, 0.07); head.lineTo(0, -0.07);
      const hg = new THREE.ExtrudeGeometry(head, { depth: 0.02, bevelEnabled: false });
      hg.translate(0, 0, -0.01);
      const h = mesh(hg, body, 0.02, 0.52 * s, 0);
      h.scale.setScalar(s);
      g.add(h, box(0.03, 0.09 * s, 0.03, glow, 0.03, 0.52 * s, 0));
      break;
    }
    case 'hammer': {
      g.add(cyl(0.02, 0.022, 0.6 * s, dark, 0, 0.22 * s, 0));
      g.add(box(0.16 * s, 0.14 * s, 0.3 * s, body, 0, 0.55 * s, 0));
      g.add(box(0.17 * s, 0.15 * s, 0.04, glow, 0, 0.55 * s, -0.13 * s), box(0.17 * s, 0.15 * s, 0.04, glow, 0, 0.55 * s, 0.13 * s));
      break;
    }
    case 'scythe': {
      g.add(cyl(0.016, 0.018, 1.2 * s, dark, 0, 0.45 * s, 0));
      const c = new THREE.Shape();
      c.moveTo(0, 0); c.quadraticCurveTo(-0.25, 0.12, -0.55, -0.05); c.quadraticCurveTo(-0.28, 0.02, 0, -0.06); c.lineTo(0, 0);
      const cg = new THREE.ExtrudeGeometry(c, { depth: 0.012, bevelEnabled: false });
      cg.translate(0, 0, -0.006);
      const b = mesh(cg, body, 0, 1.02 * s, 0);
      b.scale.setScalar(s);
      g.add(b, box(0.04, 0.04, 0.04, glow, 0, 1.04 * s, 0));
      break;
    }
    case 'pistol': {
      g.add(box(0.035, 0.11, 0.05, dark, 0, -0.04, 0.02, 0.25));
      g.add(box(0.045, 0.06, 0.22, body, 0, 0.03, -0.07));
      g.add(cyl(0.012, 0.012, 0.06, dark, 0, 0.03, -0.2, Math.PI / 2));
      g.add(box(0.047, 0.012, 0.16, glow, 0, 0.065, -0.07));
      g.add(mesh(new THREE.CircleGeometry(0.01, 10), glow, 0, 0.03, -0.231, 0, Math.PI, 0));
      break;
    }
    case 'rifle': {
      g.add(box(0.035, 0.1, 0.05, dark, 0, -0.04, 0.03, 0.3));
      g.add(box(0.05, 0.07, 0.5, body, 0, 0.03, -0.12));
      g.add(box(0.04, 0.06, 0.16, dark, 0, 0.0, 0.18));
      g.add(cyl(0.013, 0.013, 0.24, dark, 0, 0.04, -0.48, Math.PI / 2));
      g.add(cyl(0.025, 0.025, 0.12, dark, 0, 0.1, -0.12, Math.PI / 2));
      g.add(box(0.052, 0.012, 0.42, glow, 0, 0.068, -0.12));
      g.add(mesh(new THREE.CircleGeometry(0.012, 10), glow, 0, 0.04, -0.601, 0, Math.PI, 0));
      break;
    }
    case 'blaster':
    default: {
      g.add(box(0.04, 0.11, 0.05, dark, 0, -0.04, 0.02, 0.25));
      g.add(box(0.07, 0.08, 0.26, body, 0, 0.03, -0.08));
      for (let i = 0; i < 3; i++) g.add(mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 18), glow, 0, 0.03, -0.12 - i * 0.05));
      g.add(cyl(0.03, 0.04, 0.06, dark, 0, 0.03, -0.25, Math.PI / 2));
      g.add(mesh(new THREE.CircleGeometry(0.026, 14), glow, 0, 0.03, -0.281, 0, Math.PI, 0));
    }
  }
  g.userData.weapon = spec;
  return g;
}

// Muzzle (guns) or tip (blades) in model space, for effects.
export function weaponTip(spec) {
  const s = WEAPON_SIZES[spec?.size] || 1;
  switch (spec?.kind) {
    case 'pistol': return new THREE.Vector3(0, 0.03, -0.24);
    case 'rifle': return new THREE.Vector3(0, 0.04, -0.6);
    case 'blaster': return new THREE.Vector3(0, 0.03, -0.29);
    case 'scythe': return new THREE.Vector3(-0.5 * s, 1.0 * s, 0);
    case 'hammer': return new THREE.Vector3(0, 0.55 * s, 0);
    case 'axe': return new THREE.Vector3(0.2, 0.52 * s, 0);
    default: return new THREE.Vector3(0, 0.85 * s, 0);
  }
}

// Long curved claws that sit over the fingertips of a hand model.
export function buildClaws(color = 0x1a1410) {
  const g = new THREE.Group();
  const m = colorMat(color, { roughness: 0.35, metalness: 0.2 });
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.11, 6), m);
    c.position.set(-0.03 + i * 0.02, -0.01, -0.12 - (i === 1 || i === 2 ? 0.01 : 0));
    c.rotation.x = -Math.PI / 2 - 0.35;
    g.add(c);
  }
  return g;
}

// Gary's TP gun: a chunky purple sci-fi pistol with a spinning core.
export function buildTpGun() {
  const g = new THREE.Group();
  const shell = M(0x2a1a3a), dark = M(0x101014), glow = G(0xc050ff, 3);
  g.add(box(0.04, 0.11, 0.05, dark, 0, -0.04, 0.02, 0.25));
  g.add(box(0.07, 0.085, 0.24, shell, 0, 0.035, -0.08));
  const core = mesh(new THREE.OctahedronGeometry(0.035, 0), glow, 0, 0.1, -0.06);
  g.add(core);
  g.add(cyl(0.02, 0.035, 0.09, dark, 0, 0.035, -0.23, Math.PI / 2));
  g.add(mesh(new THREE.TorusGeometry(0.038, 0.007, 6, 18), glow, 0, 0.035, -0.2));
  g.add(mesh(new THREE.CircleGeometry(0.018, 12), glow, 0, 0.035, -0.276, 0, Math.PI, 0));
  g.userData.anim = (m, t) => { core.rotation.y = t * 3; core.position.y = 0.1 + Math.sin(t * 4) * 0.008; };
  return g;
}
