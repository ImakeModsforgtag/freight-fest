// The human body shared by player avatars, shop mannequins and outfit previews.
// Built in avatar space: feet at y = 0, facing -Z, about 1.75 m tall with the head at 1.6.
// Outfits recolor the body's clothing parts (top, pants, shoes) and add details on top.
import * as THREE from 'three';

// ---------- cloth materials ----------
let WEAVE = null;
function weaveTexture() {
  if (WEAVE) return WEAVE;
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d');
  x.fillStyle = '#d8d8d8';
  x.fillRect(0, 0, N, N);
  // woven threads + soft wear patches, kept light so it only tints the base color
  for (let i = 0; i < N; i += 2) {
    x.fillStyle = `rgba(0,0,0,${0.05 + ((i * 7) % 5) * 0.012})`;
    x.fillRect(0, i, N, 1);
    x.fillStyle = `rgba(255,255,255,${0.04 + ((i * 3) % 4) * 0.01})`;
    x.fillRect(i, 0, 1, N);
  }
  let s = 99;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const px = rnd() * N, py = rnd() * N, r = 6 + rnd() * 22;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  WEAVE = new THREE.CanvasTexture(c);
  WEAVE.colorSpace = THREE.SRGBColorSpace;
  WEAVE.wrapS = WEAVE.wrapT = THREE.RepeatWrapping;
  WEAVE.repeat.set(3, 3);
  return WEAVE;
}

const clothCache = new Map();
// kind: 'cloth' (default) | 'leather' | 'rubber' | 'shiny' | 'metal' | 'fur' | 'glow'
export function clothMat(color, kind = 'cloth') {
  const key = color + '|' + kind;
  if (clothCache.has(key)) return clothCache.get(key);
  let m;
  if (kind === 'glow') m = new THREE.MeshBasicMaterial({ color });
  else {
    const p = { color, roughness: 0.92, metalness: 0 };
    if (kind === 'cloth' || kind === 'fur') p.map = weaveTexture();
    if (kind === 'leather') { p.roughness = 0.55; }
    if (kind === 'rubber') { p.roughness = 0.45; }
    if (kind === 'shiny') { p.roughness = 0.25; }
    if (kind === 'metal') { p.roughness = 0.3; p.metalness = 0.8; }
    if (kind === 'skin') { p.roughness = 0.6; p.emissive = 0x2a0a04; p.emissiveIntensity = 0.12; }
    m = new THREE.MeshStandardMaterial(p);
  }
  clothCache.set(key, m);
  return m;
}
export const SKIN_COLOR = 0xc9946f;
export function skinMat() {
  return clothMat(SKIN_COLOR, 'skin');
}

// ---------- shape ----------
// Torso radius at height y (before the 0.68 front/back squash).
const TORSO = [[0.0, 0.86], [0.148, 0.87], [0.162, 0.95], [0.156, 1.04], [0.168, 1.16], [0.19, 1.29], [0.2, 1.37], [0.19, 1.43], [0.14, 1.48], [0.07, 1.515], [0.0, 1.52]];
export const DEPTH = 0.68;
export function torsoRadius(y) {
  for (let i = 1; i < TORSO.length; i++) {
    const [r0, y0] = TORSO[i - 1], [r1, y1] = TORSO[i];
    if (y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1));
  }
  return 0;
}
// z of the front / back surface of the torso at height y (front is -Z)
export const frontZ = (y, off = 0) => -(torsoRadius(y) + off) * DEPTH;
export const backZ = (y, off = 0) => (torsoRadius(y) + off) * DEPTH;

function lathe(points, seg = 20, phiStart = 0, phiLength = Math.PI * 2) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg, phiStart, phiLength);
}
// A shell that follows the torso, from y0 to y1, puffed out by `off`. gap opens the front (radians).
// frontArc > 0 makes a front-only panel of that width in radians (shirt fronts, bibs).
export function torsoShellGeo(y0, y1, off = 0.012, gap = 0, flare = 0, frontArc = 0) {
  const pts = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const y = y0 + ((y1 - y0) * i) / steps;
    const f = flare * Math.max(0, (1.0 - y) / 0.5);
    pts.push([torsoRadius(Math.min(1.5, Math.max(0.87, y))) + off + f, y]);
  }
  const g = frontArc ? lathe(pts, 10, Math.PI - frontArc / 2, frontArc) : gap ? lathe(pts, 22, Math.PI + gap / 2, Math.PI * 2 - gap) : lathe(pts, 22);
  g.scale(1, 1, DEPTH);
  return g;
}
// Long coat / robe skirt from the waist down to `bottom`, widening toward the hem.
export function skirtGeo(top = 0.98, bottom = 0.45, widen = 0.07, gap = 0) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const y = top + (bottom - top) * t;
    pts.push([0.175 + widen * t + 0.01 * Math.sin(t * 3), y]);
  }
  pts.reverse();
  const g = gap ? lathe(pts, 22, Math.PI + gap / 2, Math.PI * 2 - gap) : lathe(pts, 22);
  g.scale(1, 1, 0.8);
  return g;
}

// ---------- the body ----------
export function makeBody() {
  const group = new THREE.Group();
  const parts = { top: [], sleeve: [], pants: [], shoes: [], skin: [], sole: [] };
  const add = (geo, kind, parent = group, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, clothMat(0x777777));
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    parts[kind].push(m);
    return m;
  };
  // torso with shoulders
  const torsoGeo = lathe(TORSO, 22);
  torsoGeo.scale(1, 1, DEPTH);
  const torso = add(torsoGeo, 'top');
  for (const s of [-1, 1]) {
    const sh = add(new THREE.SphereGeometry(0.072, 12, 9), 'sleeve', group, s * 0.185, 1.39, 0.005);
    sh.scale.set(1, 0.85, 0.95);
    // short upper-arm sleeves so the shoulders don't end in a sharp edge
    const arm = add(new THREE.CapsuleGeometry(0.058, 0.2, 4, 10), 'sleeve', group, s * 0.215, 1.24, 0.01);
    arm.rotation.z = s * 0.1;
  }
  // pelvis
  const pelvisGeo = lathe([[0.0, 0.76], [0.13, 0.765], [0.158, 0.8], [0.163, 0.87], [0.155, 0.93], [0.0, 0.93]], 20);
  pelvisGeo.scale(1, 1, 0.74);
  add(pelvisGeo, 'pants');
  // neck
  add(new THREE.CylinderGeometry(0.052, 0.06, 0.14, 12), 'skin', group, 0, 1.52, 0.008);
  // legs: hip pivot -> thigh -> knee -> shin -> shoe
  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.088, 0.83, 0);
    group.add(pivot);
    const thigh = add(new THREE.CapsuleGeometry(0.074, 0.3, 4, 12), 'pants', pivot, 0, -0.2, 0);
    thigh.scale.set(1, 1, 1.05);
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    pivot.add(knee);
    add(new THREE.CapsuleGeometry(0.06, 0.3, 4, 12), 'pants', knee, 0, -0.18, 0.005);
    const foot = new THREE.Group();
    foot.position.set(0, -0.385, 0);
    knee.add(foot);
    const shoeGeo = new THREE.CapsuleGeometry(0.052, 0.17, 4, 10);
    shoeGeo.rotateX(Math.PI / 2);
    const shoe = add(shoeGeo, 'shoes', foot, 0, -0.012, -0.045);
    shoe.scale.set(1.05, 0.72, 1);
    const sole = add(new THREE.BoxGeometry(0.1, 0.02, 0.27), 'sole', foot, 0, -0.04, -0.045);
    sole.material = clothMat(0x1a1714, 'rubber');
    // outfit details per leg segment (cleared whenever the outfit changes)
    const extras = { thigh: new THREE.Group(), shin: new THREE.Group(), foot: new THREE.Group() };
    pivot.add(extras.thigh);
    knee.add(extras.shin);
    foot.add(extras.foot);
    legs.push({ side: s, pivot, thigh, knee, foot, extras });
  }
  const body = {
    group, torso, legs, parts,
    // c: { top, topKind, topMat, sleeves, sleevesKind, pants, pantsKind, pantsMat, shoes, shoesKind, skin }
    setClothes(c = {}) {
      const top = c.topMat || clothMat(c.top ?? 0x55606a, c.topKind || 'cloth');
      const sleeve = c.sleevesMat || (c.sleeves != null ? clothMat(c.sleeves, c.sleevesKind || c.topKind || 'cloth') : top);
      const pants = c.pantsMat || clothMat(c.pants ?? 0x2c3442, c.pantsKind || 'cloth');
      const shoes = clothMat(c.shoes ?? 0x2a1d14, c.shoesKind || 'leather');
      for (const m of parts.top) m.material = top;
      for (const m of parts.sleeve) m.material = sleeve;
      for (const m of parts.pants) m.material = pants;
      for (const m of parts.shoes) m.material = shoes;
      for (const m of parts.skin) m.material = c.skin != null ? clothMat(c.skin, 'skin') : skinMat();
    },
    setMaterialAll(material) {
      for (const k of Object.keys(parts)) for (const m of parts[k]) m.material = material;
    },
    // walking: phase in radians, amount 0..1
    walk(phase, amount) {
      for (const L of legs) {
        const p = phase + (L.side < 0 ? 0 : Math.PI);
        const sw = Math.sin(p) * 0.5 * amount;
        L.pivot.rotation.x = sw;
        L.knee.rotation.x = Math.max(0, -Math.cos(p)) * 0.8 * amount + 0.02;
        L.foot.rotation.x = -L.knee.rotation.x * 0.35 - sw * 0.3;
      }
    },
    clearExtras() {
      for (const L of legs) for (const g of Object.values(L.extras)) g.clear();
    },
  };
  body.setClothes({});
  return body;
}
