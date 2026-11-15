// FREDRICK, the goat man of the backyard. A sculpted procedural creature: swept organic
// surfaces (skull, ribcage, muscles), ridged horns, slit-pupil goat eyes, digitigrade legs with
// cloven hooves, shaggy fur cards and a tattered rag, plus a full gait / stalk / crawl animation.
// Built facing -Z with the hooves on y = 0, about 2.3 m tall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- helpers
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const gauss = (x, s) => Math.exp(-(x * x) / (2 * s * s));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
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
// profile table [[t, w, d], ...] -> smooth interpolation
function table(rows) {
  return (t) => {
    if (t <= rows[0][0]) return [rows[0][1], rows[0][2]];
    for (let i = 1; i < rows.length; i++) {
      if (t <= rows[i][0]) {
        const a = rows[i - 1], b = rows[i];
        const k = smooth((t - a[0]) / (b[0] - a[0]));
        return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
      }
    }
    const l = rows[rows.length - 1];
    return [l[1], l[2]];
  };
}

// Sweep an elliptical cross-section along a curve.
// profile(t) -> [halfWidth (along B), halfDepth (along N)]; bump(t, angle) -> radius multiplier.
// ref: a direction roughly perpendicular to the curve that defines N (angle 0 points along N).
function sweep(points, profile, { ref = V(0, 0, -1), seg = 16, steps = 24, bump = null, square = 0, uvScale = 1, round = true } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const len = curve.getLength();
  const P = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T).normalize();
    N.copy(ref).addScaledVector(T, -T.dot(ref));
    if (N.lengthSq() < 1e-6) N.set(1, 0, 0);
    N.normalize();
    B.crossVectors(T, N).normalize();
    frames.push({ P: P.clone(), N: N.clone(), B: B.clone(), T: T.clone(), t });
  }
  // rings: the body of the sweep plus rounded (half-ellipsoid) end caps so ends never show a flat disc
  const rings = frames.map((f) => ({ ...f, s: 1, v: f.t * len }));
  if (round) {
    const CAP = 4;
    const f0 = frames[0], f1 = frames[frames.length - 1];
    const [w0] = profile(0), [w1] = profile(1);
    for (let k = 1; k <= CAP; k++) {
      const ph = (k / CAP) * (Math.PI / 2);
      rings.unshift({ ...f0, P: f0.P.clone().addScaledVector(f0.T, -Math.sin(ph) * w0 * 0.8), s: Math.cos(ph), t: 0, v: -Math.sin(ph) * w0 });
      rings.push({ ...f1, P: f1.P.clone().addScaledVector(f1.T, Math.sin(ph) * w1 * 0.8), s: Math.cos(ph), t: 1, v: len + Math.sin(ph) * w1 });
    }
  }
  const pos = [], uv = [], idx = [];
  const p = new THREE.Vector3();
  for (const R of rings) {
    const [w, d] = profile(R.t);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      let ca = Math.cos(a), sa = Math.sin(a);
      if (square) {
        const e = 2 / (2 + square * 4);
        ca = Math.sign(ca) * Math.pow(Math.abs(ca), e);
        sa = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      }
      const k = (bump ? bump(R.t, a) : 1) * Math.max(0.02, R.s);
      p.copy(R.P).addScaledVector(R.N, ca * d * k).addScaledVector(R.B, sa * w * k);
      pos.push(p.x, p.y, p.z);
      uv.push((j / seg) * uvScale, R.v * 3 * uvScale);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + row;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.frames = frames;
  g.userData.profile = profile;
  return g;
}

// Points on the surface of a swept part, for fur placement: { p, out, along }
function surfacePoint(geo, t, a) {
  const fr = geo.userData.frames;
  const f = t * (fr.length - 1);
  const i = Math.min(fr.length - 2, Math.floor(f)), k = f - i;
  const A = fr[i], Bf = fr[i + 1];
  const P = A.P.clone().lerp(Bf.P, k), N = A.N.clone().lerp(Bf.N, k).normalize(), Bn = A.B.clone().lerp(Bf.B, k).normalize();
  const along = Bf.P.clone().sub(A.P).normalize();
  const [w, d] = geo.userData.profile(t);
  const out = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(Bn, Math.sin(a)).normalize();
  const p = P.clone().addScaledVector(N, Math.cos(a) * d).addScaledVector(Bn, Math.sin(a) * w);
  return { p, out, along };
}

// ---------------------------------------------------------------- textures
function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
function heightToNormal(srcCanvas, strength = 2) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const src = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  return canvas(w, h, (ctx) => {
    const img = ctx.createImageData(w, h);
    const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1), o = (y * w + x) * 4;
      img.data[o] = (-dx / l * 0.5 + 0.5) * 255;
      img.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255;
      img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}
function tex(c, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

let MATS = null;
function materials() {
  if (MATS) return MATS;
  const r = rng(1987);
  // matted fur: long strands in clumps
  const furH = canvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#606060'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const x = r() * w, y = r() * h, len = 6 + r() * 16, v = 40 + r() * 170;
      ctx.strokeStyle = `rgba(${v},${v},${v},0.55)`;
      ctx.lineWidth = 0.7 + r() * 1.3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (r() - 0.5) * 6, y + len * 0.5, x + (r() - 0.5) * 8, y + len); ctx.stroke();
    }
  });
  const furCol = canvas(256, 256, (ctx, w, h) => {
    ctx.drawImage(furH, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#7a6450'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 26; i++) {
      const x = r() * w, y = r() * h, rad = 20 + r() * 50;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, r() < 0.5 ? 'rgba(20,14,10,0.45)' : 'rgba(110,96,80,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  });
  // leathery grey skin with veins, wrinkles and blotches
  const skinH = canvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = 90 + r() * 80; ctx.fillStyle = `rgba(${v},${v},${v},0.35)`; ctx.beginPath(); ctx.arc(r() * w, r() * h, 0.6 + r() * 2.2, 0, 7); ctx.fill(); }
    ctx.strokeStyle = 'rgba(40,40,40,0.5)';
    for (let i = 0; i < 160; i++) { let x = r() * w, y = r() * h; ctx.lineWidth = 0.6 + r(); ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 14; y += (r() - 0.5) * 5; ctx.lineTo(x, y); } ctx.stroke(); }
  });
  const skinCol = canvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4e403a'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = r() * w, y = r() * h, rad = 6 + r() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, ['rgba(40,30,28,0.35)', 'rgba(120,90,84,0.25)', 'rgba(70,40,46,0.3)'][i % 3]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.strokeStyle = 'rgba(54,40,70,0.35)';
    for (let i = 0; i < 24; i++) { let x = r() * w, y = r() * h; ctx.lineWidth = 0.8 + r() * 1.4; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 22; y += (r() - 0.2) * 18; ctx.lineTo(x, y); } ctx.stroke(); }
    ctx.globalAlpha = 0.35; ctx.drawImage(skinH, 0, 0); ctx.globalAlpha = 1;
  });
  // horn rings
  const hornCol = canvas(64, 256, (ctx, w, h) => {
    for (let y = 0; y < h; y++) { const v = 70 + Math.sin(y * 0.55) * 18 + Math.sin(y * 0.13) * 10 + r() * 12; ctx.fillStyle = `rgb(${v * 0.95},${v * 0.86},${v * 0.72})`; ctx.fillRect(0, y, w, 1); }
    for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(20,16,12,${r() * 0.3})`; ctx.fillRect(r() * w, r() * h, 1 + r() * 3, 1); }
  });
  const hornH = canvas(64, 256, (ctx, w, h) => { for (let y = 0; y < h; y++) { const v = 128 + Math.sin(y * 0.55) * 90; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(0, y, w, 1); } });
  // goat eye: amber iris, horizontal rectangular pupil
  const eyeC = canvas(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, '#ffe070'); g.addColorStop(0.55, '#e09a18'); g.addColorStop(0.85, '#7a4a08'); g.addColorStop(1, '#1a1006');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const a = r() * Math.PI * 2; ctx.strokeStyle = `rgba(90,50,0,${0.2 + r() * 0.3})`; ctx.beginPath(); ctx.moveTo(64 + Math.cos(a) * 16, 64 + Math.sin(a) * 16); ctx.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); ctx.stroke(); }
    ctx.fillStyle = '#050302';
    ctx.beginPath(); ctx.roundRect(22, 54, 84, 20, 9); ctx.fill();
  });
  // fur card strands with alpha
  const strand = canvas(128, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // sparse, thin, tapering hairs so the cards read as fur instead of feathers
    for (let i = 0; i < 70; i++) {
      const x = 10 + r() * (w - 20), len = h * (0.5 + r() * 0.5), v = 110 + r() * 120;
      const bend = (r() - 0.5) * 26;
      const steps = 10;
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps;
        const x0 = x + bend * t0 * t0, x1 = x + bend * t1 * t1;
        ctx.strokeStyle = `rgba(${v},${v * 0.9},${v * 0.78},${(1 - t0 * 0.85) * (0.75 + r() * 0.25)})`;
        ctx.lineWidth = Math.max(0.6, (1.8 + r() * 0.8) * (1 - t0 * 0.7));
        ctx.beginPath(); ctx.moveTo(x0, t0 * len); ctx.lineTo(x1, t1 * len); ctx.stroke();
      }
    }
  });
  const rag = canvas(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#3a3226'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 2) { ctx.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.1})`; ctx.fillRect(i, 0, 1, h); ctx.fillRect(0, i, w, 1); }
    for (let i = 0; i < 14; i++) { const x = r() * w, y = r() * h, rad = 6 + r() * 20; ctx.fillStyle = `rgba(${r() < 0.4 ? '60,20,14' : '18,14,10'},${0.2 + r() * 0.3})`; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); }
  });
  MATS = {
    fur: new THREE.MeshStandardMaterial({ map: tex(furCol, 2), normalMap: tex(heightToNormal(furH, 3), 2, false), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.95, color: 0xffffff }),
    skin: new THREE.MeshStandardMaterial({ map: tex(skinCol, 2), normalMap: tex(heightToNormal(skinH, 2.5), 2, false), normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.78, color: 0xd8c8c0 }),
    horn: new THREE.MeshStandardMaterial({ map: tex(hornCol, 1), normalMap: tex(heightToNormal(hornH, 4), 1, false), roughness: 0.55, color: 0xffffff }),
    hoof: new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.3, metalness: 0.05 }),
    claw: new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.25 }),
    teeth: new THREE.MeshStandardMaterial({ color: 0xb8a878, roughness: 0.35 }),
    gums: new THREE.MeshStandardMaterial({ color: 0x3a0e0e, roughness: 0.5 }),
    nose: new THREE.MeshStandardMaterial({ color: 0x1a1212, roughness: 0.25 }),
    eye: new THREE.MeshStandardMaterial({ map: tex(eyeC, 1), emissiveMap: tex(eyeC, 1), emissive: 0xffa020, emissiveIntensity: 0.9, roughness: 0.08, metalness: 0 }),
    furCard: new THREE.MeshStandardMaterial({ map: tex(strand, 1), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, color: 0x8a7258 }),
    beard: new THREE.MeshStandardMaterial({ map: tex(strand, 1), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, color: 0x9a8a74 }),
    rag: new THREE.MeshStandardMaterial({ map: tex(rag, 1.5), roughness: 1, side: THREE.DoubleSide }),
    rope: new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 1 }),
  };
  for (const m of [MATS.furCard, MATS.beard]) m.map.wrapS = m.map.wrapT = THREE.ClampToEdgeWrapping;
  return MATS;
}

// Clumps of fur cards rooted on a swept surface. filter(t, a) -> true to place.
function furOn(geo, count, seed, { tMin = 0, tMax = 1, aMin = 0, aMax = Math.PI * 2, len = 0.16, width = 0.08, droop = 0.6, down = V(0, -1, 0) } = {}) {
  count = Math.round(count * 1.6);
  width *= 0.6;
  const r = rng(seed);
  const parts = [];
  for (let i = 0; i < count; i++) {
    const t = lerp(tMin, tMax, r()), a = lerp(aMin, aMax, r());
    const { p, out } = surfacePoint(geo, t, a);
    const L = len * (0.7 + r() * 0.6), W = width * (0.7 + r() * 0.6);
    const q = new THREE.PlaneGeometry(W, L, 1, 3);
    q.translate(0, -L / 2, 0);
    // bend the card outward then down like hanging hair
    const pa = q.attributes.position;
    for (let k = 0; k < pa.count; k++) { const y = -pa.getY(k) / L; pa.setZ(k, Math.sin(y * 1.4) * L * 0.25); }
    const dir = out.clone().multiplyScalar(1 - droop).add(down.clone().multiplyScalar(droop)).normalize();
    const m = new THREE.Matrix4();
    const yAxis = dir.clone().negate();
    const zAxis = out.clone().addScaledVector(yAxis, -out.dot(yAxis)).normalize();
    if (zAxis.lengthSq() < 0.01) zAxis.set(0, 0, 1);
    const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
    m.makeBasis(xAxis, yAxis, zAxis);
    m.multiply(new THREE.Matrix4().makeRotationY((r() - 0.5) * 1.2));
    m.setPosition(p.addScaledVector(out, -0.004));
    q.applyMatrix4(m);
    parts.push(q);
  }
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return g;
}

const grp = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent?.add(g); return g; };
const addMesh = (parent, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };

// ---------------------------------------------------------------- the model
export function buildFredrick() {
  const M = materials();
  const root = new THREE.Group();
  root.name = 'Fredrick';
  const hips = grp(root, 0, 1.06, 0);

  // ---- pelvis + rag wrap ----
  const pelvis = sweep([V(0, -0.12, 0.02), V(0, 0.0, 0.03), V(0, 0.14, 0.04)], table([[0, 0.12, 0.1], [0.4, 0.17, 0.13], [1, 0.15, 0.115]]), { ref: V(0, 0, -1), steps: 10 });
  addMesh(hips, pelvis, M.fur);
  hips.add(new THREE.Mesh(furOn(pelvis, 34, 3, { len: 0.2, width: 0.09, droop: 0.85 }), M.furCard));
  {
    // tattered rag kilt hanging from a rope belt
    const g = new THREE.CylinderGeometry(0.19, 0.24, 0.42, 26, 6, true);
    const p = g.attributes.position, r = rng(77);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), x = p.getX(i), z = p.getZ(i);
      const a = Math.atan2(x, z);
      let ny = y;
      if (y < -0.1) ny = y + (Math.abs(Math.sin(a * 7 + 1.3)) * 0.14 + r() * 0.05) * ((-0.1 - y) / 0.11);
      const wob = 1 + Math.sin(a * 9 + y * 6) * 0.04;
      p.setXYZ(i, x * wob, ny, z * wob * 0.82);
    }
    g.computeVertexNormals();
    // leave the front open as a torn gap
    const kilt = addMesh(hips, g, M.rag, 0, -0.05, 0.0);
    kilt.rotation.y = 0.3;
    const rope = addMesh(hips, new THREE.TorusGeometry(0.19, 0.014, 6, 26), M.rope, 0, 0.12, 0.0);
    rope.rotation.x = Math.PI / 2;
    rope.scale.y = 0.82;
    for (let k = 0; k < 2; k++) addMesh(hips, new THREE.CylinderGeometry(0.01, 0.008, 0.22, 5), M.rope, 0.11 + k * 0.03, -0.02, -0.12).rotation.z = 0.15 - k * 0.2;
  }
  // tail
  const tail = grp(hips, 0, 0.06, 0.13);
  {
    const tg = sweep([V(0, 0, 0), V(0, 0.03, 0.06), V(0, 0.01, 0.12)], table([[0, 0.03, 0.03], [0.5, 0.025, 0.028], [1, 0.006, 0.006]]), { ref: V(0, 1, 0), steps: 8, seg: 8 });
    addMesh(tail, tg, M.fur);
    tail.add(new THREE.Mesh(furOn(tg, 8, 11, { len: 0.12, width: 0.05, droop: 0.5 }), M.furCard));
  }

  // ---- legs (digitigrade) ----
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = grp(hips, s * 0.12, -0.02, 0);
    // thigh: thick, furry, muscle bulge
    const thighG = sweep([V(0, 0.08, 0.01), V(0, -0.15, -0.01), V(0, -0.46, 0.0)], table([[0, 0.12, 0.13], [0.3, 0.135, 0.15], [0.75, 0.1, 0.11], [1, 0.075, 0.08]]), { ref: V(0, 0, -1), steps: 12, bump: (t, a) => 1 + 0.06 * gauss(t - 0.35, 0.15) * Math.cos(a) });
    addMesh(hip, thighG, M.fur);
    hip.add(new THREE.Mesh(furOn(thighG, 64, 20 + s, { tMax: 0.98, len: 0.26, width: 0.11, droop: 0.78 }), M.furCard));
    const knee = grp(hip, 0, -0.44, 0);
    // shin: tapering backward to the hock
    const shinG = sweep([V(0, 0.03, 0), V(0, -0.2, 0.005), V(0, -0.41, 0)], table([[0, 0.078, 0.085], [0.4, 0.068, 0.08], [1, 0.048, 0.052]]), { ref: V(0, 0, -1), steps: 10, bump: (t, a) => 1 + 0.08 * gauss(t - 0.25, 0.12) * Math.max(0, Math.cos(a + Math.PI)) });
    addMesh(knee, shinG, M.fur);
    knee.add(new THREE.Mesh(furOn(shinG, 40, 40 + s, { tMax: 0.9, len: 0.2, width: 0.08, droop: 0.82 }), M.furCard));
    const hock = grp(knee, 0, -0.41, 0);
    // cannon bone: bony, nearly bare
    const cannonG = sweep([V(0, 0.04, 0.004), V(0, -0.15, -0.005), V(0, -0.31, 0)], table([[0, 0.05, 0.055], [0.25, 0.04, 0.045], [0.6, 0.033, 0.037], [1, 0.036, 0.04]]), { ref: V(0, 0, -1), steps: 8, square: 0.3 });
    addMesh(hock, cannonG, M.fur);
    hock.add(new THREE.Mesh(furOn(cannonG, 16, 60 + s, { tMax: 0.5, len: 0.11, width: 0.06, droop: 0.9 }), M.furCard));
    hock.add(new THREE.Mesh(furOn(cannonG, 12, 61 + s, { tMin: 0.75, tMax: 1, len: 0.07, width: 0.05, droop: 0.95 }), M.furCard));
    const hoof = grp(hock, 0, -0.3, 0);
    addMesh(hoof, new THREE.SphereGeometry(0.038, 10, 8), M.fur).scale.set(1, 0.9, 1.1);
    // cloven hoof: two glossy toes plus dewclaws
    for (const k of [-1, 1]) {
      const toe = sweep([V(k * 0.022, -0.02, 0.01), V(k * 0.024, -0.055, -0.03), V(k * 0.02, -0.075, -0.075)], table([[0, 0.022, 0.03], [0.6, 0.024, 0.028], [1, 0.006, 0.01]]), { ref: V(0, -1, 0), steps: 8, seg: 10, square: 0.4 });
      addMesh(hoof, toe, M.hoof);
      addMesh(hoof, new THREE.ConeGeometry(0.01, 0.03, 6), M.hoof, k * 0.03, -0.01, 0.035).rotation.x = 2.4;
    }
    legs.push({ hip, thigh: hip, knee, hock, ankle: hock, hoof });
  }

  // ---- torso: gaunt, ribs showing, hunched spine ----
  const torso = grp(hips, 0, 0.1, 0.02);
  const chest = grp(torso, 0, 0, 0);
  const spinePts = [V(0, 0, 0.02), V(0, 0.22, 0.05), V(0, 0.46, 0.07), V(0, 0.66, 0.05), V(0, 0.78, 0.0)];
  const torsoProf = table([[0, 0.17, 0.13], [0.18, 0.155, 0.11], [0.4, 0.19, 0.14], [0.62, 0.23, 0.16], [0.8, 0.255, 0.155], [0.93, 0.2, 0.125], [1, 0.08, 0.08]]);
  const torsoG = sweep(spinePts, torsoProf, {
    ref: V(0, 0, -1), steps: 30, seg: 24,
    bump: (t, a) => {
      const side = Math.abs(Math.sin(a));
      const front = Math.max(0, Math.cos(a));
      const back = Math.max(0, -Math.cos(a));
      let k = 1;
      // ribs: ridges on the sides and front of the ribcage
      k += 0.045 * Math.max(0, Math.sin(t * 66)) * gauss(t - 0.57, 0.14) * (side * 0.8 + front * 0.4);
      // sunken belly under the ribs
      k -= 0.08 * gauss(t - 0.22, 0.08) * front;
      // spine vertebrae and shoulder blades
      k += 0.06 * gauss(Math.abs(wrapA(a - Math.PI)), 0.18) * (0.6 + 0.4 * Math.max(0, Math.sin(t * 90)));
      k += 0.07 * gauss(t - 0.8, 0.07) * gauss(Math.abs(wrapA(a - Math.PI)) - 0.75, 0.3);
      // collarbones
      k += 0.05 * gauss(t - 0.9, 0.035) * front;
      return k + back * 0;
    },
  });
  addMesh(chest, torsoG, M.skin);
  // shaggy mane over the shoulders and spine, patchy fur on the belly
  chest.add(new THREE.Mesh(furOn(torsoG, 110, 101, { tMin: 0.55, tMax: 0.99, aMin: Math.PI * 0.3, aMax: Math.PI * 1.7, len: 0.26, width: 0.11, droop: 0.72 }), M.furCard));
  chest.add(new THREE.Mesh(furOn(torsoG, 40, 102, { tMin: 0.02, tMax: 0.4, len: 0.16, width: 0.08, droop: 0.85 }), M.furCard));
  chest.add(new THREE.Mesh(furOn(torsoG, 50, 103, { tMin: 0.3, tMax: 0.95, aMin: Math.PI * 0.55, aMax: Math.PI * 1.45, len: 0.2, width: 0.1, droop: 0.8 }), M.furCard));
  chest.add(new THREE.Mesh(furOn(torsoG, 40, 104, { tMin: 0.62, tMax: 0.9, aMin: -0.7, aMax: 0.7, len: 0.09, width: 0.06, droop: 0.85 }), M.furCard));

  // ---- arms: long, sinewy, oversized hands ----
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = grp(torso, s * 0.255, 0.71, 0.03);
    // deltoid + upper arm in one sweep (no ball joint)
    const upperG = sweep([V(-s * 0.03, 0.08, 0), V(0, -0.02, 0), V(s * 0.005, -0.22, 0.005), V(0, -0.49, 0)], table([[0, 0.06, 0.07], [0.12, 0.09, 0.095], [0.4, 0.07, 0.078], [0.85, 0.05, 0.054], [1, 0.044, 0.046]]), { ref: V(0, 0, -1), steps: 14, bump: (t, a) => 1 + 0.14 * gauss(t - 0.45, 0.13) * Math.max(0, Math.cos(a)) + 0.1 * gauss(t - 0.5, 0.15) * Math.max(0, -Math.cos(a)) });
    addMesh(sh, upperG, M.skin);
    sh.add(new THREE.Mesh(furOn(upperG, 34, 200 + s, { tMax: 0.6, len: 0.18, width: 0.09, droop: 0.82 }), M.furCard));
    const el = grp(sh, 0, -0.47, 0);
    const foreG = sweep([V(0, 0.03, 0), V(0, -0.24, -0.005), V(0, -0.49, 0)], table([[0, 0.05, 0.052], [0.22, 0.058, 0.05], [0.85, 0.034, 0.028], [1, 0.034, 0.025]]), { ref: V(0, 0, -1), steps: 12, square: 0.2, bump: (t, a) => 1 + 0.14 * gauss(t - 0.2, 0.1) * Math.abs(Math.sin(a)) });
    addMesh(el, foreG, M.skin);
    el.add(new THREE.Mesh(furOn(foreG, 22, 220 + s, { tMax: 0.75, aMin: Math.PI * 0.5, aMax: Math.PI * 1.5, len: 0.14, width: 0.07, droop: 0.9 }), M.furCard));
    const wr = grp(el, 0, -0.49, 0);
    const hand = grp(wr, 0, 0, 0);
    hand.rotation.y = -s * Math.PI / 2; // palms face the thighs
    // palm
    const palmG = sweep([V(0, 0.01, 0), V(0, -0.06, -0.005), V(0, -0.12, 0)], table([[0, 0.032, 0.022], [0.5, 0.048, 0.022], [1, 0.05, 0.02]]), { ref: V(0, 0, -1), steps: 8, square: 0.5 });
    addMesh(hand, palmG, M.skin);
    // four long fingers, three segments, black claws; thumb
    const fingers = [];
    for (let f = 0; f < 4; f++) {
      const fx = (-0.033 + f * 0.022) * s;
      const flen = [0.13, 0.15, 0.14, 0.11][f];
      const knuckle = grp(hand, fx, -0.12, 0);
      const segs = [];
      let parent = knuckle;
      for (let k = 0; k < 3; k++) {
        const L = flen * [0.42, 0.33, 0.25][k];
        const seg = grp(parent, 0, k === 0 ? 0 : -flen * [0.42, 0.33, 0.25][k - 1], 0);
        const rr = 0.0115 - k * 0.0018;
        addMesh(seg, sweep([V(0, 0.004, 0), V(0, -L * 0.5, 0), V(0, -L, 0)], table([[0, rr * 1.1, rr * 1.05], [0.5, rr * 0.9, rr * 0.85], [1, rr, rr]]), { ref: V(0, 0, -1), steps: 4, seg: 8 }), M.skin);
        if (k === 2) {
          const claw = sweep([V(0, -L * 0.6, 0.002), V(0, -L - 0.02, -0.004), V(0, -L - 0.035, -0.016)], table([[0, rr * 0.9, rr * 0.8], [0.6, rr * 0.6, rr * 0.55], [1, 0.0015, 0.0015]]), { ref: V(0, 0, -1), steps: 6, seg: 6 });
          addMesh(seg, claw, M.claw);
        }
        segs.push(seg);
        parent = seg;
      }
      fingers.push(segs);
    }
    const thumb = grp(hand, -0.042 * s, -0.035, 0.01);
    thumb.rotation.set(-0.5, 0, -0.5 * s);
    addMesh(thumb, sweep([V(0, 0, 0), V(0, -0.04, 0), V(0, -0.08, 0)], table([[0, 0.014, 0.013], [1, 0.01, 0.01]]), { ref: V(0, 0, -1), steps: 4, seg: 8 }), M.skin);
    addMesh(thumb, new THREE.ConeGeometry(0.008, 0.03, 6), M.claw, 0, -0.095, -0.004).rotation.x = Math.PI - 0.3;
    arms.push({ sh, el, wr, hand, fingers, thumb });
  }

  // ---- neck ----
  const neck = grp(torso, 0, 0.78, -0.01);
  const neckG = sweep([V(0, -0.04, 0.02), V(0, 0.08, -0.02), V(0, 0.2, -0.06)], table([[0, 0.085, 0.08], [0.5, 0.068, 0.074], [1, 0.07, 0.078]]), { ref: V(0, 0, -1), steps: 10, bump: (t, a) => 1 + 0.12 * gauss(t - 0.5, 0.2) * gauss(Math.abs(wrapA(a)) - 0.5, 0.25) });
  addMesh(neck, neckG, M.skin);
  neck.add(new THREE.Mesh(furOn(neckG, 34, 300, { aMin: Math.PI * 0.4, aMax: Math.PI * 1.6, len: 0.2, width: 0.1, droop: 0.65 }), M.furCard));

  // ---- head: long goat skull ----
  const head = grp(neck, 0, 0.21, -0.07);
  const skullPts = [V(0, 0.03, 0.15), V(0, 0.07, 0.06), V(0, 0.06, -0.04), V(0, 0.0, -0.14), V(0, -0.045, -0.24), V(0, -0.07, -0.3)];
  const skullProf = table([[0, 0.025, 0.03], [0.08, 0.085, 0.09], [0.25, 0.1, 0.108], [0.42, 0.092, 0.095], [0.58, 0.068, 0.088], [0.75, 0.056, 0.076], [0.9, 0.05, 0.06], [0.97, 0.042, 0.044], [1, 0.016, 0.016]]);
  const eyeT = 0.42, eyeA = 1.18; // angle from "up" toward the sides
  const skullG = sweep(skullPts, skullProf, {
    ref: V(0, 1, 0), steps: 34, seg: 26, square: 0.25,
    bump: (t, a) => {
      let k = 1;
      const da = Math.min(Math.abs(wrapA(a - eyeA)), Math.abs(wrapA(a + eyeA)));
      k -= 0.16 * gauss(t - eyeT, 0.05) * gauss(da, 0.28); // eye sockets
      k += 0.09 * gauss(t - (eyeT - 0.07), 0.04) * gauss(Math.min(Math.abs(wrapA(a - 0.8)), Math.abs(wrapA(a + 0.8))), 0.3); // brow ridge
      k += 0.05 * gauss(t - 0.62, 0.08) * gauss(Math.abs(a) , 0.4); // nasal bridge bump (Roman nose)
      k -= 0.1 * gauss(t - 0.96, 0.03) * gauss(Math.min(Math.abs(wrapA(a - 2.2)), Math.abs(wrapA(a + 2.2))), 0.3); // nostrils
      k -= 0.12 * gauss(t - 0.7, 0.2) * gauss(Math.abs(wrapA(a - Math.PI)), 0.35); // flat underside where the jaw sits
      return k;
    },
  });
  addMesh(head, skullG, M.skin);
  head.add(new THREE.Mesh(furOn(skullG, 40, 401, { tMin: 0.0, tMax: 0.36, len: 0.11, width: 0.06, droop: 0.75, down: V(0, -0.3, 1).normalize() }), M.furCard));
  head.add(new THREE.Mesh(furOn(skullG, 22, 402, { tMin: 0.45, tMax: 0.85, aMin: -1.0, aMax: 1.0, len: 0.05, width: 0.04, droop: 0.85, down: V(0, -0.2, 1).normalize() }), M.furCard));
  // nose pad
  addMesh(head, new THREE.SphereGeometry(0.022, 12, 8), M.nose, 0, -0.068, -0.292).scale.set(1.35, 0.7, 0.45);
  // jaw (hinged) with a dark mouth and broken teeth
  const jaw = grp(head, 0, -0.04, -0.05);
  const jawG = sweep([V(0, -0.01, 0.02), V(0, -0.045, -0.1), V(0, -0.07, -0.23)], table([[0, 0.055, 0.03], [0.5, 0.045, 0.028], [0.92, 0.032, 0.022], [1, 0.012, 0.01]]), { ref: V(0, 1, 0), steps: 14, seg: 16, square: 0.3 });
  addMesh(jaw, jawG, M.skin);
  addMesh(jaw, new THREE.BoxGeometry(0.06, 0.012, 0.2), M.gums, 0, -0.022, -0.12).rotation.x = 0.2;
  jaw.add(new THREE.Mesh(furOn(jawG, 26, 450, { tMin: 0.45, tMax: 1, aMin: Math.PI * 0.6, aMax: Math.PI * 1.4, len: 0.2, width: 0.06, droop: 0.95 }), M.beard));
  const tr = rng(5);
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1, z = -0.08 - Math.floor(i / 2) * 0.035;
    addMesh(jaw, new THREE.ConeGeometry(0.0055, 0.018 + tr() * 0.012, 5), M.teeth, side * (0.022 - Math.floor(i / 2) * 0.002), -0.012, z).rotation.z = (tr() - 0.5) * 0.4;
    const up = addMesh(head, new THREE.ConeGeometry(0.006, 0.02 + tr() * 0.016, 5), M.teeth, side * (0.026 - Math.floor(i / 2) * 0.002), -0.06, z - 0.05);
    up.rotation.set(Math.PI + (tr() - 0.5) * 0.3, 0, (tr() - 0.5) * 0.4);
  }
  // goat eyes: amber iris with a horizontal pupil, under heavy lids
  const eyes = [], lids = [];
  const eyeball = new THREE.MeshStandardMaterial({ color: 0x2a1606, emissive: 0x6a2800, emissiveIntensity: 0.35, roughness: 0.05 });
  for (const s of [-1, 1]) {
    const sp = surfacePoint(skullG, eyeT, s * eyeA);
    const out = sp.out.clone().add(V(0, 0, -0.55)).normalize();
    const ePos = sp.p.clone().addScaledVector(sp.out, -0.017);
    addMesh(head, new THREE.SphereGeometry(0.02, 16, 12), eyeball, ePos.x, ePos.y, ePos.z);
    const ip = ePos.clone().addScaledVector(out, 0.0178);
    const iris = addMesh(head, new THREE.CircleGeometry(0.0165, 24), M.eye, ip.x, ip.y, ip.z);
    iris.quaternion.setFromUnitVectors(V(0, 0, 1), out);
    eyes.push(iris);
    const lid = addMesh(head, new THREE.SphereGeometry(0.0232, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), M.skin, ePos.x, ePos.y, ePos.z);
    const Yl = V(0, 1, 0).multiplyScalar(0.85).addScaledVector(out, 0.35).normalize();
    const Zl = out.clone().addScaledVector(Yl, -out.dot(Yl)).normalize();
    const Xl = new THREE.Vector3().crossVectors(Yl, Zl);
    lid.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xl, Yl, Zl));
    lid.userData.base = lid.quaternion.clone();
    lids.push(lid);
  }
  // drooping ears
  const ears = [];
  for (const s of [-1, 1]) {
    const pivot = grp(head, s * 0.085, 0.06, 0.07);
    const eg = sweep([V(0, 0, 0), V(s * 0.07, -0.03, -0.01), V(s * 0.16, -0.1, -0.015)], table([[0, 0.012, 0.02], [0.4, 0.016, 0.04], [0.85, 0.01, 0.03], [1, 0.002, 0.004]]), { ref: V(0, 0, -1), steps: 10, seg: 10 });
    addMesh(pivot, eg, M.skin);
    pivot.add(new THREE.Mesh(furOn(eg, 8, 500 + s, { len: 0.07, width: 0.04, droop: 0.6 }), M.furCard));
    ears.push(pivot);
  }
  // ridged horns sweeping back, out and down
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, a = t * Math.PI * 1.15;
      pts.push(V(s * (0.05 + t * 0.12 + Math.sin(a) * 0.05), 0.09 + Math.sin(a) * 0.13 - t * t * 0.1, 0.03 + t * 0.12 - Math.cos(a) * 0.0 + Math.sin(a * 0.5) * 0.12));
    }
    const hg = sweep(pts, (t) => { const r = lerp(0.034, 0.006, Math.pow(t, 0.8)); return [r * 1.05, r * 0.9]; }, { ref: V(0, 1, 0.3).normalize(), steps: 40, seg: 12, bump: (t) => 1 + 0.07 * Math.max(0, Math.sin(t * 70)) * (1 - t) });
    addMesh(head, hg, M.horn);
  }

  // glow sprites so the eyes read in fog and darkness
  const glowTex = tex(canvas(64, 64, (ctx) => { const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,190,80,1)'); g.addColorStop(0.3, 'rgba(255,140,20,.45)'); g.addColorStop(1, 'rgba(255,100,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); }));
  const glowM = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.45 });
  const glows = eyes.map((e) => { const sp = new THREE.Sprite(glowM); sp.scale.set(0.15, 0.15, 1); sp.position.copy(e.position).add(V(0, 0, -0.012)); head.add(sp); return sp; });

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.monster = 'fredrick'; } });
  return {
    root, hips, torso, chest, legs, arms, neck, head, jaw, eyes, lids, ears, tail, glows, glowM,
    anim: { walk: 0, blinkT: 2, blink: 0, twitchT: 3, twitch: new THREE.Vector3(), earT: 1, breathe: 0, tilt: 0, crawl: 0, lean: 0, reach: 0 },
  };
}

// ---------------------------------------------------------------- animation
// st: server state name; speed: m/s; look: optional world point to stare at
export function animateFredrick(F, st, speed, dt, t, look) {
  const A = F.anim;
  const k = (rate) => 1 - Math.exp(-dt * rate);
  const crawlWant = st === 'emerging' || st === 'hiding' ? 1 : 0;
  A.crawl = lerp(A.crawl, crawlWant, k(4));
  const chase = st === 'chase';
  const stalk = st === 'stare' || st === 'door_stare' || st === 'investigate';
  const flinch = st === 'flinch';
  const moving = Math.min(1, speed / 1.2);
  A.walk += dt * (chase ? 2.6 : 2.0) * Math.min(speed, 5.5) / (chase ? 1.6 : 1.0) + dt * 0.0;
  const ph = A.walk;
  const sw = Math.sin(ph) * moving;
  A.breathe += dt * (chase ? 5 : st === 'stare' ? 3.2 : 1.6);
  const breath = Math.sin(A.breathe);

  // posture
  const leanWant = chase ? -0.62 : stalk ? -0.3 : -0.45;
  A.lean = lerp(A.lean, leanWant, k(3));
  const c = A.crawl;
  F.hips.position.y = lerp(1.06 - Math.abs(Math.sin(ph)) * 0.045 * moving - (chase ? 0.06 : 0), 0.76, c);
  F.hips.rotation.z = Math.sin(ph) * 0.06 * moving;
  F.hips.rotation.y = Math.sin(ph) * 0.1 * moving;
  F.torso.rotation.x = lerp(A.lean + Math.cos(ph * 2) * 0.03 * moving, -1.25, c);
  F.torso.rotation.y = -Math.sin(ph) * 0.16 * moving;
  F.torso.rotation.z = -F.hips.rotation.z * 0.8;
  F.chest.scale.set(1 + breath * 0.018, 1, 1 + breath * 0.028);

  // legs: hip -> knee -> hock -> hoof (digitigrade)
  F.legs.forEach((L, i) => {
    const p = ph + (i ? Math.PI : 0);
    const s = Math.sin(p) * moving, lift = Math.max(0, Math.cos(p)) * moving;
    const stride = chase ? 0.7 : 0.45;
    let hip = 0.55 - s * stride;
    let knee = -1.2 - lift * 0.55;
    let hock = 0.78 + lift * 0.35;
    let hoof = -0.12 - lift * 0.5;
    if (c > 0.01) { hip = lerp(hip, 1.25 + s * 0.3, c); knee = lerp(knee, -1.9, c); hock = lerp(hock, 1.3, c); hoof = lerp(hoof, -0.4, c); }
    L.hip.rotation.x = hip;
    L.knee.rotation.x = knee;
    L.hock.rotation.x = hock;
    L.hoof.rotation.x = hoof;
    L.hip.rotation.z = (i ? -1 : 1) * 0.04;
  });

  // arms: angles are chosen in world terms (0 = hanging straight down, + = forward) and then
  // converted to the torso frame, so the hunch never swings the arms backward
  A.reach = lerp(A.reach, chase ? 1 : 0, k(4));
  const tp = F.torso.rotation.x;
  F.arms.forEach((Ar, i) => {
    const side = i ? 1 : -1;
    const p = ph + (i ? 0 : Math.PI);
    const s = Math.sin(p) * moving;
    let want = 0.08 + s * 0.5, shz = side * 0.1, elx = -0.3 - Math.max(0, s) * 0.4, wrx = -0.1;
    want = lerp(want, 1.05 + Math.sin(t * 9 + i * 2) * 0.15, A.reach);
    elx = lerp(elx, -0.35, A.reach);
    shz = lerp(shz, side * 0.3, A.reach);
    if (stalk) { want = lerp(want, 0.12 + Math.sin(t * 0.7 + i) * 0.04, 0.85); elx = -0.5; }
    if (flinch) { want = 2.3; elx = -1.7; shz = -side * 0.25; }
    if (c > 0.01) { want = lerp(want, 0.35 + s * 0.35, c); elx = lerp(elx, -0.6, c); wrx = lerp(wrx, -0.9, c); shz = lerp(shz, side * 0.12, c); }
    Ar.sh.rotation.set(want - tp, 0, shz);
    Ar.el.rotation.x = lerp(Ar.el.rotation.x, elx, k(10));
    Ar.wr.rotation.x = wrx;
    const curl = chase ? 0.15 + Math.sin(t * 7 + i) * 0.1 : stalk ? 0.55 + Math.sin(t * 2.3 + i * 2) * 0.25 : 0.35;
    Ar.fingers.forEach((segs, f) => segs.forEach((sg, kk) => (sg.rotation.x = -curl * (0.5 + kk * 0.35) - Math.sin(t * 3 + f + i) * 0.04)));
  });

  // head: stare at the target with an unnatural tilt; random twitches
  A.twitchT -= dt;
  if (A.twitchT <= 0) {
    A.twitchT = (stalk ? 0.6 : 1.8) + Math.random() * (stalk ? 1.6 : 3.5);
    A.twitch.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.9);
  }
  A.twitch.multiplyScalar(1 - k(stalk ? 2.5 : 6));
  A.tilt = lerp(A.tilt, st === 'stare' || st === 'door_stare' ? -0.42 : -0.12, k(1.5));
  let ny = 0, hx = 0;
  if (look && !flinch) {
    const local = F.root.worldToLocal(look.clone());
    ny = Math.max(-1.3, Math.min(1.3, Math.atan2(-local.x, -local.z)));
    const flat = Math.hypot(local.x, local.z);
    hx = Math.max(-0.5, Math.min(0.5, Math.atan2(local.y - 2.1, flat)));
  } else {
    ny = st === 'search' || st === 'investigate' ? Math.sin(t * 1.1) * 0.9 : Math.sin(t * 0.45) * 0.25;
    hx = flinch ? 0.5 : -0.05;
  }
  F.neck.rotation.y = lerp(F.neck.rotation.y, ny * 0.55, k(5));
  F.neck.rotation.x = lerp(F.neck.rotation.x, lerp(0.05 - A.lean * 0.55, 1.05, c), k(4));
  F.head.rotation.set(-hx * 0.6 + A.twitch.x - Math.cos(ph * 2) * 0.03 * moving, ny * 0.45 + A.twitch.y, A.tilt + A.twitch.z);

  // jaw: chewing when idle, gaping in a chase, panting while staring
  const jawOpen = chase ? 0.35 + Math.abs(Math.sin(t * 9)) * 0.15 : st === 'stare' ? 0.12 + Math.abs(breath) * 0.08 : Math.max(0, Math.sin(t * 2.4)) * 0.06;
  F.jaw.rotation.x = lerp(F.jaw.rotation.x, jawOpen, k(10));
  F.jaw.rotation.z = Math.sin(t * 2.4) * 0.03 * (chase ? 0 : 1);

  // ears flick, tail swishes
  A.earT -= dt;
  if (A.earT <= 0) { A.earT = 0.8 + Math.random() * 3; F.ears[Math.random() < 0.5 ? 0 : 1].userData.flick = 1; }
  F.ears.forEach((e, i) => {
    e.userData.flick = Math.max(0, (e.userData.flick || 0) - dt * 4);
    e.rotation.set(0.1 + (chase ? -0.5 : 0), 0, (i ? -1 : 1) * (0.15 + Math.sin(e.userData.flick * Math.PI) * 0.5));
  });
  F.tail.rotation.set(-0.4 + Math.sin(t * 3) * 0.1, Math.sin(t * (chase ? 9 : 2.2)) * 0.5, 0);

  // blink (and the eyes burn brighter when he is hunting)
  A.blinkT -= dt;
  if (A.blinkT <= 0) { A.blinkT = 2.5 + Math.random() * 4.5; A.blink = 1; }
  A.blink = Math.max(0, A.blink - dt * 7);
  const closed = Math.sin(A.blink * Math.PI);
  F.lids.forEach((l) => { l.quaternion.copy(l.userData.base); l.rotateX(closed * 1.1); });
  const glow = chase ? 2.4 : stalk ? 1.8 : 1.2;
  F.eyes.forEach((e) => (e.material.emissiveIntensity = glow * (1 - closed * 0.8)));
  F.glowM.opacity = (chase ? 0.9 : stalk ? 0.75 : 0.5) * (1 - closed);
}
