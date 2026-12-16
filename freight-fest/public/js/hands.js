// Realistic hands. A skinned hand mesh (generic-hand from @webxr-input-profiles/assets, MIT,
// see /models/hands/LICENSE.md) is posed procedurally so the fingers wrap around the controller
// grip, the index finger follows the trigger and the thumb lifts when it leaves the buttons.
// makeHand() returns a Group in controller grip space, so everything that used the old glove
// (tool slots, remote avatars, glove cosmetics) keeps working unchanged.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const LINKS = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
const THUMB = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'];

// Where the wrist sits relative to the grip origin (the centre of the fist).
// tilt: the handle runs diagonally across the palm, so the forearm leans toward the pinky side.
export const HAND_FIT = { tilt: 0.42, back: 0.072, dorsal: 0.024, along: 0.004 };

// ---------------- skin ----------------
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

function skinMaps() {
  const N = 256;
  const r = rng(4417);
  const col = document.createElement('canvas');
  col.width = col.height = N;
  const cx = col.getContext('2d');
  cx.fillStyle = 'rgb(196,150,122)';
  cx.fillRect(0, 0, N, N);
  // soft mottling: redder and paler patches like real skin
  for (let i = 0; i < 90; i++) {
    const x = r() * N, y = r() * N, rad = 8 + r() * 34;
    const warm = r() < 0.55;
    const g = cx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, warm ? 'rgba(178,104,92,0.18)' : 'rgba(226,190,160,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g;
    cx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // freckles and tiny veins
  for (let i = 0; i < 140; i++) {
    cx.fillStyle = `rgba(120,72,50,${0.05 + r() * 0.12})`;
    cx.beginPath();
    cx.arc(r() * N, r() * N, 0.4 + r() * 1.1, 0, Math.PI * 2);
    cx.fill();
  }
  cx.strokeStyle = 'rgba(96,104,150,0.07)';
  cx.lineWidth = 1.2;
  for (let i = 0; i < 10; i++) {
    let x = r() * N, y = r() * N;
    cx.beginPath();
    cx.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 30; y += (r() - 0.3) * 26; cx.lineTo(x, y); }
    cx.stroke();
  }
  const img = cx.getImageData(0, 0, N, N);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 9;
    img.data[i] += n; img.data[i + 1] += n * 0.9; img.data[i + 2] += n * 0.8;
  }
  cx.putImageData(img, 0, 0);

  // normal map: pores and fine creases from a height field
  const H = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) H[i] = r() * 0.35;
  for (let k = 0; k < 120; k++) {
    // short crease lines
    let x = r() * N, y = r() * N;
    const a = r() * Math.PI, len = 4 + r() * 14;
    for (let s = 0; s < len; s++) {
      const ix = ((x | 0) + N) % N, iy = ((y | 0) + N) % N;
      H[iy * N + ix] -= 0.22;
      x += Math.cos(a); y += Math.sin(a);
    }
  }
  const nrm = document.createElement('canvas');
  nrm.width = nrm.height = N;
  const nx = nrm.getContext('2d');
  const nd = nx.createImageData(N, N);
  const h = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 0.9;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 0.9;
      const len = Math.hypot(dx, dy, 1);
      const o = (y * N + x) * 4;
      nd.data[o] = ((-dx / len) * 0.5 + 0.5) * 255;
      nd.data[o + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      nd.data[o + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      nd.data[o + 3] = 255;
    }
  }
  nx.putImageData(nd, 0, 0);
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(nrm);
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 4);
    t.anisotropy = 4;
  }
  return { map, normalMap };
}

let SKIN = null, NAIL = null, SLEEVE = null, CUFF = null;
export function skinMaterial() {
  if (!SKIN) {
    const { map, normalMap } = skinMaps();
    SKIN = new THREE.MeshStandardMaterial({
      map, normalMap, normalScale: new THREE.Vector2(0.22, 0.22),
      color: 0xffffff, roughness: 0.62, metalness: 0,
      emissive: 0x3a0e06, emissiveIntensity: 0.12, // a hint of blood under the skin so it never reads grey
    });
    SKIN.name = 'hand_skin';
  }
  return SKIN;
}
function nailMaterial() {
  if (!NAIL) NAIL = new THREE.MeshStandardMaterial({ color: 0xe7c2b0, roughness: 0.28, metalness: 0, emissive: 0x2a0a06, emissiveIntensity: 0.1 });
  return NAIL;
}

// ---------------- loading ----------------
const templates = { left: null, right: null };
const pending = [];
let loadState = 'idle';
export function loadHands() {
  if (loadState !== 'idle') return;
  loadState = 'loading';
  const loader = new GLTFLoader();
  let done = 0;
  const finish = () => {
    if (++done < 2) return;
    loadState = templates.left && templates.right ? 'ready' : 'failed';
    for (const fn of pending.splice(0)) fn();
  };
  for (const side of ['left', 'right']) {
    loader.load(`/models/hands/${side}.glb`, (gltf) => { templates[side] = gltf.scene; finish(); }, undefined, (err) => {
      console.warn('hand model failed to load, using the simple hand', err);
      finish();
    });
  }
}
export function handsReady() {
  return loadState === 'ready';
}

// ---------------- posing ----------------
const _ax = new THREE.Vector3();
const _rq = new THREE.Quaternion();
const _d = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

// Rotate links i..end of a chain around joint i (pivot + axis from the joint's current frame).
function bend(P, Q, i, axisLocal, angle) {
  if (!angle) return;
  _ax.copy(axisLocal).applyQuaternion(Q[i]).normalize();
  _rq.setFromAxisAngle(_ax, angle);
  const px = P[i].x, py = P[i].y, pz = P[i].z;
  for (let k = i; k < P.length; k++) {
    _d.set(P[k].x - px, P[k].y - py, P[k].z - pz).applyQuaternion(_rq);
    P[k].set(px + _d.x, py + _d.y, pz + _d.z);
    Q[k].premultiply(_rq);
  }
}

class RealHand {
  constructor(side, model) {
    this.side = side;
    this.model = model;
    this.mesh = null;
    this.bones = {};
    model.traverse((o) => {
      if (o.isSkinnedMesh) this.mesh = o;
      if (o.name && !this.bones[o.name]) this.bones[o.name] = o;
    });
    this.mesh.material = skinMaterial();
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    const chain = (names) => names.map((n) => {
      const b = this.bones[n];
      return { bone: b, p: b.position.clone(), q: b.quaternion.clone() };
    });
    this.fingers = FINGERS.map((f) => chain(LINKS.map((l) => `${f}-${l}`)));
    this.thumb = chain(THUMB);
    this.P = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
    this.Q = [0, 1, 2, 3, 4].map(() => new THREE.Quaternion());
    // fingernails ride on the distal bones
    this.nails = [];
    const nm = nailMaterial();
    const nailGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const nailSpec = { 'thumb': [0.0062, 0.0115, 0.013, 0.0102], 'index-finger': [0.0058, 0.0094, 0.0108, 0.0088], 'middle-finger': [0.0058, 0.0096, 0.011, 0.0092], 'ring-finger': [0.0054, 0.0088, 0.0104, 0.0088], 'pinky-finger': [0.0054, 0.0078, 0.009, 0.0084] };
    for (const [f, [y, w, l, along]] of Object.entries(nailSpec)) {
      const b = this.bones[`${f}-phalanx-distal`];
      if (!b) continue;
      const nail = new THREE.Mesh(nailGeo, nm);
      nail.scale.set(w / 2, 0.0011, l / 2);
      nail.position.set(0, y, -along);
      nail.rotation.x = -0.08;
      b.add(nail);
      this.nails.push(nail);
    }
    // jacket sleeve so the wrist never ends in a cut-off stump
    if (!SLEEVE) {
      SLEEVE = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.95 });
      CUFF = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.9 });
    }
    const wrist = this.bones.wrist;
    const sx = side === 'left' ? -1 : 1;
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.08, 1, 18), SLEEVE);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.scale.set(0.031, 0.15, 0.025);
    sleeve.position.set(0.0012 * sx, -0.0035, 0.071);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 6, 20), CUFF);
    cuff.scale.set(0.031, 0.025, 0.03);
    cuff.position.set(0.0012 * sx, -0.0035, -0.003);
    sleeve.castShadow = cuff.castShadow = true;
    wrist.add(sleeve, cuff);
    this.sleeve = [sleeve, cuff];
    this.wristRest = new THREE.Matrix4().compose(this.bones.wrist.position, this.bones.wrist.quaternion, new THREE.Vector3(1, 1, 1));
    this.fit();
  }

  fit() {
    const f = HAND_FIT, s = this.side === 'left' ? -1 : 1;
    const c = Math.cos(f.tilt), sn = Math.sin(f.tilt);
    const Zw = new THREE.Vector3(0, c, sn); // toward the forearm
    const Yw = new THREE.Vector3(s, 0, 0); // back of the hand
    const Xw = new THREE.Vector3().crossVectors(Yw, Zw);
    const pos = Zw.clone().multiplyScalar(f.back).addScaledVector(Yw, f.dorsal).add(new THREE.Vector3(0, 0, f.along));
    const target = new THREE.Matrix4().makeBasis(Xw, Yw, Zw).setPosition(pos);
    const m = target.multiply(this.wristRest.clone().invert());
    m.decompose(this.model.position, this.model.quaternion, this.model.scale);
  }

  // grip/trigger 0..1, thumb 0 (lifted) .. 1 (wrapped), point: index fully extended
  pose(grip, trigger, thumb, point = false) {
    const P = this.P, Q = this.Q;
    for (let fi = 0; fi < 4; fi++) {
      const ch = this.fingers[fi];
      const isIndex = fi === 0;
      const c = isIndex ? (point ? 0 : 0.18 + trigger * 0.82) : 0.3 + grip * 0.7;
      for (let k = 0; k < 5; k++) { P[k].copy(ch[k].p); Q[k].copy(ch[k].q); }
      const extra = fi * 0.07; // the little finger side closes a bit tighter
      // spread the relaxed fingers slightly, close them together in a fist
      bend(P, Q, 1, Y, (fi - 1.5) * 0.06 * (1 - c));
      bend(P, Q, 1, X, -(0.1 + c * (1.32 + extra)));
      bend(P, Q, 2, X, -(0.16 + c * (1.5 + extra * 0.5)));
      bend(P, Q, 3, X, -(0.08 + c * 0.9));
      for (let k = 0; k < 5; k++) { ch[k].bone.position.copy(P[k]); ch[k].bone.quaternion.copy(Q[k]); }
    }
    const th = this.thumb;
    for (let k = 0; k < 4; k++) { P[k].copy(th[k].p); Q[k].copy(th[k].q); }
    const t = thumb;
    bend(P, Q, 0, Y, -0.1 * t * (this.side === 'left' ? -1 : 1));
    bend(P, Q, 0, X, -(0.05 + t * 0.32));
    bend(P, Q, 1, X, -(0.08 + t * 0.55));
    bend(P, Q, 2, X, -(0.06 + t * 0.7));
    for (let k = 0; k < 4; k++) { th[k].bone.position.copy(P[k]); th[k].bone.quaternion.copy(Q[k]); }
  }

  setMaterial(m) {
    this.mesh.material = m || skinMaterial();
    for (const n of this.nails) n.visible = !m;
  }
}

// ---------------- simple fallback (only if the model can't load) ----------------
function simpleHand(side, material) {
  const s = side === 'left' ? -1 : 1;
  const g = new THREE.Group();
  const parts = [];
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.085), material);
  g.add(palm);
  parts.push(palm);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.027 + i * 0.018, 0, -0.045);
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.045 - Math.abs(i - 1.5) * 0.006, 4, 10), material);
    f.rotation.x = Math.PI / 2;
    f.position.z = -0.03;
    pivot.add(f);
    parts.push(f);
    g.add(pivot);
    fingers.push(pivot);
  }
  g.rotation.set(-0.3, 0, -s * 1.3);
  g.position.set(0, -0.01, 0.05);
  return {
    group: g,
    pose: (grip, trigger) => fingers.forEach((f, i) => (f.rotation.x = -(i === 0 ? trigger : grip) * 1.4)),
    setMaterial: (m) => parts.forEach((p) => (p.material = m || material)),
  };
}

// ---------------- public ----------------
export function makeHand(side) {
  side = side === 'left' ? 'left' : 'right';
  const g = new THREE.Group();
  g.name = 'hand_' + side;
  const state = { grip: 0, trigger: 0, thumb: 0.75, point: false, glove: null, impl: null, claws: null };
  const back = new THREE.Group();
  const clawObjs = [];
  // Shapeshifter claws: a long dark claw grows out of every fingertip (follows the finger bones).
  const applyClaws = () => {
    for (const c of clawObjs) c.removeFromParent();
    clawObjs.length = 0;
    const real = state.impl?.real;
    if (state.claws == null || !real) return;
    const m = new THREE.MeshStandardMaterial({ color: state.claws, roughness: 0.3, metalness: 0.25 });
    const gs = g.getWorldScale(new THREE.Vector3()).x || 1;
    g.updateMatrixWorld(true);
    for (const f of [...FINGERS, 'thumb']) {
      const d = real.bones[f === 'thumb' ? 'thumb-phalanx-distal' : `${f}-phalanx-distal`];
      const t = real.bones[f === 'thumb' ? 'thumb-tip' : `${f}-tip`];
      if (!d || !t || t.position.lengthSq() < 1e-12) continue;
      const dir = t.position.clone().normalize();
      const ws = d.getWorldScale(new THREE.Vector3()).x / gs || 1;
      const len = f === 'pinky-finger' ? 0.07 : f === 'thumb' ? 0.06 : 0.1;
      const geo = new THREE.ConeGeometry(0.009, len, 6);
      geo.translate(0, len / 2, 0);
      const claw = new THREE.Mesh(geo, m);
      claw.position.copy(t.position).addScaledVector(dir, -0.004 / ws);
      claw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      claw.scale.setScalar(1 / ws);
      claw.castShadow = true;
      d.add(claw);
      clawObjs.push(claw);
    }
  };
  const install = () => {
    if (state.impl?.real) return;
    if (state.impl) g.remove(state.impl.group);
    if (templates[side]) {
      const model = skeletonClone(templates[side]);
      const real = new RealHand(side, model);
      state.impl = { real, group: model, pose: (a, b, c, d) => real.pose(a, b, c, d), setMaterial: (m) => real.setMaterial(m) };
    } else {
      state.impl = simpleHand(side, skinMaterial());
    }
    g.add(state.impl.group);
    if (state.impl.real) {
      state.impl.real.bones.wrist.add(back);
      back.position.set(0, -0.012, -0.045);
    } else {
      state.impl.group.add(back);
      back.position.set(0, 0, 0);
    }
    state.impl.setMaterial(state.glove);
    state.impl.pose(state.grip, state.trigger, state.thumb, state.point);
    applyClaws();
  };
  if (loadState === 'ready' || loadState === 'failed') install();
  else {
    install(); // simple placeholder until the model arrives
    pending.push(install);
    loadHands();
  }
  g.userData.setGlove = (m) => {
    state.glove = m || null;
    state.impl?.setMaterial(state.glove);
    if (!m) for (const ch of [...back.children]) back.remove(ch); // drop old glove decorations
  };
  // decorations from glove cosmetics (lights, bands) sit on the back of the hand
  g.userData.backAnchor = back;
  g.userData.setClaws = (on, color = 0x5a4a3a) => {
    state.claws = on ? color : null;
    applyClaws();
  };
  // grip / trigger 0..1; opts.thumbDown (thumb resting on the buttons), opts.point (index off the trigger)
  g.userData.setCurl = (grip, trigger, opts = {}) => {
    state.grip = grip;
    state.trigger = trigger;
    state.thumb = opts.thumbDown === false ? 0 : Math.max(0.55, grip * 0.9, trigger * 0.7);
    state.point = !!opts.point;
    state.impl?.pose(state.grip, state.trigger, state.thumb, state.point);
  };
  return g;
}
