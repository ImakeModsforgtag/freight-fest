// Character models: player avatars, hands, Gary, Fredrick and the Watcher.
// All built facing -Z (the same way the camera looks at yaw 0).
import * as THREE from 'three';
import { colorMat, glowMat, mat, canvasTexture } from './textures.js';
import { buildItemModel } from './cosmetics.js';
import { ITEM_MAP } from '/shared/catalog.js';
import { ROLE_COLORS } from '/shared/roles.js';

const M = (c, o) => colorMat(c, o);
const lerp = (a, b, t) => a + (b - a) * t;
const angLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
function capsule(r, len, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), material);
  m.position.set(x, y, z);
  return m;
}
function sphere(r, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}
function shadowAll(o) {
  o.traverse((c) => { if (c.isMesh) { c.castShadow = true; } });
  return o;
}

// ---------------- hands ----------------
export function makeHand(side) {
  const s = side === 'left' ? -1 : 1;
  const glove = M(0x7d8a9c);
  const g = new THREE.Group();
  const parts = [];
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.085), glove);
  palm.position.set(0, 0, 0.0);
  parts.push(palm);
  g.add(palm);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.027 + i * 0.018, 0, -0.045);
    const f = capsule(0.0095, 0.045 - Math.abs(i - 1.5) * 0.006, glove, 0, 0, -0.03);
    f.rotation.x = Math.PI / 2;
    pivot.add(f);
    parts.push(f);
    g.add(pivot);
    fingers.push(pivot);
  }
  const thumb = new THREE.Group();
  thumb.position.set(-0.04 * s, 0, -0.005);
  const t = capsule(0.011, 0.035, glove, 0, 0, -0.025);
  t.rotation.x = Math.PI / 2;
  thumb.rotation.y = 0.6 * s;
  thumb.add(t);
  parts.push(t);
  g.add(thumb);
  g.rotation.z = -s * 0.9;
  g.userData.setGlove = (m) => parts.forEach((p) => (p.material = m || glove));
  g.userData.setCurl = (grip, trigger) => {
    fingers.forEach((f, i) => (f.rotation.x = -(i === 0 ? trigger : grip) * 1.4));
    thumb.rotation.x = -Math.max(grip, trigger) * 0.6;
  };
  g.userData.parts = parts;
  return g;
}

// ---------------- name tags ----------------
export function makeNameTag(info) {
  const tex = canvasTexture(512, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const role = info.role || 'PLAYER';
    ctx.fillStyle = 'rgba(10,8,6,0.55)';
    ctx.beginPath();
    ctx.roundRect(16, 40, w - 32, 120, 20);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px Georgia';
    ctx.fillStyle = role !== 'PLAYER' ? ROLE_COLORS[role] : '#f2ead8';
    ctx.fillText(String(info.name || '?').slice(0, 20), w / 2, 100);
    ctx.font = '30px Georgia';
    ctx.fillStyle = '#c9bea6';
    ctx.fillText(`Lv ${info.level || 1}  ·  ${info.title || ''}${info.muted ? '  ·  MUTED' : ''}`, w / 2, 145);
    if (role !== 'PLAYER') {
      ctx.fillStyle = ROLE_COLORS[role];
      ctx.beginPath();
      ctx.roundRect(w / 2 - 90, 0, 180, 40, 10);
      ctx.fill();
      ctx.fillStyle = '#0a0a0a';
      ctx.font = 'bold 28px Arial';
      ctx.fillText(role, w / 2, 30);
    }
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  sp.scale.set(0.9, 0.34, 1);
  return sp;
}

function makeRoleLabel(role) {
  const tex = canvasTexture(512, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.font = 'bold 96px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = ROLE_COLORS[role];
    ctx.shadowBlur = 24;
    ctx.fillStyle = ROLE_COLORS[role];
    ctx.fillText(role, w / 2, h / 2);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, toneMapped: false }));
  sp.scale.set(0.8, 0.2, 1);
  return sp;
}

// ---------------- player avatars ----------------
export class Avatar {
  constructor(info) {
    this.id = info.id;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    const hue = ((info.id * 137.5) % 360) / 360;
    const jacket = M(new THREE.Color().setHSL(hue, 0.35, 0.32).getHex());
    const pants = M(0x2a2a30);
    this.base = new THREE.Group();
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    this.legL.position.set(-0.1, 0.85, 0);
    this.legR.position.set(0.1, 0.85, 0);
    this.legL.add(capsule(0.08, 0.62, pants, 0, -0.42, 0));
    this.legR.add(capsule(0.08, 0.62, pants, 0, -0.42, 0));
    this.base.add(this.legL, this.legR, capsule(0.22, 0.42, jacket, 0, 1.15, 0));
    this.body.add(this.base);
    this.head = new THREE.Group();
    this.head.position.y = 1.6;
    this.headMesh = new THREE.Group();
    this.headMesh.add(sphere(0.16, M(0xd9b896)));
    this.headMesh.add(sphere(0.028, M(0x111111), -0.055, 0.02, -0.145), sphere(0.028, M(0x111111), 0.055, 0.02, -0.145));
    this.headMesh.add(sphere(0.165, M(0x3a2a1a), 0, 0.05, 0.02, 1, 0.7, 1));
    this.head.add(this.headMesh);
    this.headSlot = new THREE.Group();
    this.head.add(this.headSlot);
    this.root.add(this.head);
    this.backSlot = new THREE.Group();
    this.backSlot.position.set(0, 1.42, 0.0);
    this.bodySlot = new THREE.Group();
    this.armorSlot = new THREE.Group();
    this.body.add(this.backSlot, this.bodySlot, this.armorSlot);
    this.auraSlot = new THREE.Group();
    this.root.add(this.auraSlot);
    this.handL = makeHand('left');
    this.handR = makeHand('right');
    this.root.add(this.handL, this.handR);
    this.toolSlot = new THREE.Group();
    this.handR.add(this.toolSlot);
    this.tag = makeNameTag(info);
    this.root.add(this.tag);
    this.roleLabel = null;
    this.beam = null;
    this.fx = new THREE.Group();
    this.root.add(this.fx);
    shadowAll(this.root);
    this.info = { ...info };
    this.state = { x: info.x || 0, z: info.z || 0, y: 0, hh: info.hh || 1.6, yaw: info.yaw || 0, pitch: 0, flags: 0, lh: null, rh: null };
    this.cur = { ...this.state };
    this.walk = 0;
    this.setEquipped(info.equipped || {});
  }

  setInfo(info) {
    const changed = ['name', 'level', 'title', 'role', 'muted'].some((k) => info[k] !== undefined && info[k] !== this.info[k]);
    Object.assign(this.info, info);
    if (changed) {
      this.root.remove(this.tag);
      this.tag.material.map.dispose();
      this.tag = makeNameTag(this.info);
      this.root.add(this.tag);
      this.refreshRoleLabel();
    }
    if (info.equipped) this.setEquipped(info.equipped);
  }

  refreshRoleLabel() {
    if (this.roleLabel) { this.root.remove(this.roleLabel); this.roleLabel = null; }
    const eq = this.info.equipped || {};
    const wantsLabel = (eq.body && ITEM_MAP[eq.body]?.minRole) && this.info.role && this.info.role !== 'PLAYER';
    if (wantsLabel) {
      this.roleLabel = makeRoleLabel(this.info.role);
      this.root.add(this.roleLabel);
    }
  }

  setEquipped(eq) {
    this.info.equipped = eq;
    for (const slot of [this.headSlot, this.backSlot, this.bodySlot, this.auraSlot, this.armorSlot, this.toolSlot]) slot.clear();
    this.headMesh.visible = true;
    this.base.visible = true;
    this.handL.userData.setGlove(null);
    this.handR.userData.setGlove(null);
    this.spinners = [];
    const add = (slot, id) => {
      const m = id && buildItemModel(id);
      if (!m) return null;
      if (m.gloves) { m.gloves(this.handL); m.gloves(this.handR); return null; }
      slot.add(m);
      if (m.userData.hideHead) this.headMesh.visible = false;
      if (m.userData.spin || m.userData.wings || m.userData.float) this.spinners.push(m);
      return m;
    };
    if (eq.armor) {
      const a = add(this.armorSlot, eq.armor);
      if (a) {
        this.base.visible = false;
        if (a.userData.helmet) { this.headSlot.add(a.userData.helmet); this.headMesh.visible = false; }
      }
    } else {
      add(this.headSlot, eq.head);
      const b = add(this.bodySlot, eq.body);
      if (b && b.userData.bodyShell) this.base.visible = false;
    }
    add(this.backSlot, eq.back);
    add(this.auraSlot, eq.aura);
    if (eq.hands) add(null, eq.hands);
    const tool = add(this.toolSlot, eq.tool);
    if (tool) { tool.rotation.x = -0.3; }
    this.refreshRoleLabel();
    shadowAll(this.root);
  }

  setTarget(s) {
    const jump = Math.hypot(s.x - this.state.x, s.z - this.state.z) > 3 || s.y !== this.state.y;
    this.state = s;
    if (jump) Object.assign(this.cur, s);
  }

  update(dt, t) {
    const k = 1 - Math.exp(-dt * 14);
    const c = this.cur, s = this.state;
    const ox = c.x, oz = c.z;
    c.x = lerp(c.x, s.x, k);
    c.z = lerp(c.z, s.z, k);
    c.y = s.y;
    c.hh = lerp(c.hh, s.hh, k);
    c.yaw = angLerp(c.yaw, s.yaw, k);
    c.pitch = lerp(c.pitch, s.pitch, k);
    this.root.position.set(c.x, c.y, c.z);
    this.body.rotation.y = c.yaw;
    const scale = Math.max(0.6, Math.min(1.15, c.hh / 1.6));
    this.body.scale.setScalar(scale);
    this.head.position.y = c.hh;
    this.head.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
    const speed = Math.hypot(c.x - ox, c.z - oz) / Math.max(dt, 1e-3);
    this.walk += dt * Math.min(speed, 5) * 2.4;
    const swing = Math.min(1, speed / 2) * Math.sin(this.walk) * 0.55;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    const vr = s.flags & 1;
    const toLocal = (h, hand) => {
      hand.position.set(h[0] - c.x, h[1] - c.y, h[2] - c.z);
      hand.quaternion.set(h[3], h[4], h[5], h[6]);
    };
    if (vr && s.lh && s.rh) {
      toLocal(s.lh, this.handL);
      toLocal(s.rh, this.handR);
    } else {
      const fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
      const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
      const hy = c.hh * 0.55;
      this.handL.position.set(-right.x * 0.28 + fwd.x * (0.05 - swing * 0.15), hy, -right.z * 0.28 + fwd.z * (0.05 - swing * 0.15));
      this.handR.position.set(right.x * 0.25 + fwd.x * 0.32, hy + 0.25 + c.pitch * 0.25, right.z * 0.25 + fwd.z * 0.32);
      this.handL.rotation.set(0, c.yaw, 0.9);
      this.handR.rotation.set(c.pitch, c.yaw, -0.2, 'YXZ');
    }
    this.tag.position.set(0, c.hh + 0.42, 0);
    if (this.roleLabel) this.roleLabel.position.set(0, c.hh + 0.72 + Math.sin(t * 2) * 0.03, 0);
    for (const m of this.spinners || []) {
      if (m.userData.spin) m.rotation.y += dt * m.userData.spin;
      if (m.userData.float) m.position.y = Math.sin(t * 3) * 0.02;
      if (m.userData.wings) m.children.forEach((w) => (w.rotation.y = w.userData.flap * (0.35 + Math.sin(t * 3) * 0.25)));
    }
    // ability visuals
    const invisible = s.flags & 4, phantom = s.flags & 8, shield = s.flags & 16, caught = s.flags & 32;
    this.root.visible = !invisible && !caught;
    if (phantom && !this.phantomFx) {
      this.phantomFx = capsule(0.32, 1.2, new THREE.MeshBasicMaterial({ color: 0x80c0ff, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.95, 0);
      this.fx.add(this.phantomFx);
    } else if (!phantom && this.phantomFx) { this.fx.remove(this.phantomFx); this.phantomFx = null; }
    if (this.phantomFx) { this.phantomFx.material.opacity = 0.18 + Math.sin(t * 8) * 0.08; this.base.visible = Math.sin(t * 13) > -0.6 && !this.info.equipped?.body && !this.info.equipped?.armor; }
    if (shield && !this.shieldFx) {
      this.shieldFx = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 14), new THREE.MeshBasicMaterial({ color: 0x40ff80, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
      this.shieldFx.position.y = 0.95;
      this.fx.add(this.shieldFx);
    } else if (!shield && this.shieldFx) { this.fx.remove(this.shieldFx); this.shieldFx = null; }
    if (this.shieldFx) this.shieldFx.rotation.y += dt;
    // flashlight beam for remote players
    const fl = s.flags & 2;
    const tool = this.info.equipped?.tool;
    if (fl && tool === 'flashlight' && !this.beam) {
      const geo = new THREE.ConeGeometry(0.9, 6, 16, 1, true);
      geo.translate(0, -3, 0);
      geo.rotateX(Math.PI / 2);
      this.beam = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      this.beam.position.z = -0.2;
      this.handR.add(this.beam);
    } else if ((!fl || tool !== 'flashlight') && this.beam) { this.handR.remove(this.beam); this.beam = null; }
  }

  dispose() {
    this.root.removeFromParent();
  }
}

// ---------------- Gary ----------------
export function buildGary() {
  const root = new THREE.Group();
  const fur = mat('fur'), dark = mat('fur_dark');
  const body = new THREE.Group();
  root.add(body);
  body.add(sphere(0.15, fur, 0, 0.17, 0, 1, 1.15, 0.9));
  body.add(sphere(0.1, M(0xa8a49a), 0, 0.16, -0.075, 1, 1.25, 0.5));
  body.add(sphere(0.05, dark, 0.07, 0.25, -0.09, 1, 1, 0.5));
  const head = new THREE.Group();
  head.position.y = 0.39;
  head.add(sphere(0.13, fur, 0, 0, 0, 1.05, 0.95, 1));
  const earGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.03, 16);
  const earL = new THREE.Mesh(earGeo, fur);
  earL.rotation.x = Math.PI / 2;
  earL.position.set(-0.13, 0.08, 0.01);
  const innerL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.032, 12), M(0xd8c8c0));
  innerL.rotation.x = Math.PI / 2;
  innerL.position.set(-0.13, 0.08, 0.0);
  const earR = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 16, 1, false, 0.4, 4.0), fur);
  earR.rotation.set(Math.PI / 2, 0, -0.5);
  earR.position.set(0.13, 0.05, 0.01);
  const tear = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.005, 0.005), M(0x222222));
  tear.position.set(0.16, 0.08, -0.01);
  tear.rotation.z = 0.6;
  head.add(earL, innerL, earR, tear);
  head.add(sphere(0.042, M(0x1a1614), 0, -0.02, -0.125, 0.85, 1.25, 0.7));
  const eyes = [];
  for (const x of [-0.05, 0.05]) {
    const e = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14), M(0x080808, { roughness: 0.15, metalness: 0.3 }));
    e.rotation.x = Math.PI / 2;
    e.position.set(x, 0.03, -0.118);
    head.add(e);
    eyes.push(e);
    for (let i = 0; i < 4; i++) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.004, 4, 3), M(0x777777));
      h.position.set(x + (i % 2 ? 0.006 : -0.006), 0.03 + (i < 2 ? 0.006 : -0.006), -0.126);
      head.add(h);
    }
  }
  for (let i = 0; i < 7; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, 0.004), M(0x1a1a1a));
    st.position.set(0, 0.08 + i * 0.022, -0.136 + i * 0.004);
    st.rotation.z = (i % 2 ? 1 : -1) * 0.6;
    body.add(st);
    const st2 = st.clone();
    st2.position.set(-0.04 + i * 0.013, 0.12, -0.1);
    st2.rotation.set(0, 0, Math.PI / 2 + (i % 2 ? 0.4 : -0.4));
    head.add(st2);
  }
  root.add(head);
  const armL = capsule(0.035, 0.12, fur, -0.13, 0.22, -0.06);
  armL.rotation.set(-0.8, 0, 0.5);
  const armR = capsule(0.035, 0.12, fur, 0.13, 0.22, -0.06);
  armR.rotation.set(-0.8, 0, -0.5);
  body.add(armL, armR);
  body.add(sphere(0.05, fur, -0.07, 0.04, -0.06, 1, 0.7, 1.3), sphere(0.05, fur, 0.07, 0.04, -0.06, 1, 0.7, 1.3));
  shadowAll(root);
  const glow = [];
  for (const e of eyes) {
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), glowMat(0xff2010, 3));
    g.position.copy(e.position).add(new THREE.Vector3(0, 0, -0.008));
    g.visible = false;
    head.add(g);
    glow.push(g);
  }
  return { root, head, body, armL, armR, glow };
}

// ---------------- Fredrick ----------------
function hornGeometry(side) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, a = t * Math.PI * 1.35;
    pts.push(new THREE.Vector3(side * (0.02 + Math.sin(a) * 0.14 + t * 0.1), 0.02 + Math.cos(a) * 0.12 + t * 0.03 - 0.1 + 0.1, 0.05 + t * 0.12 - Math.sin(a) * 0.05));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tub = 24, rad = 8;
  const geo = new THREE.TubeGeometry(curve, tub, 0.045, rad, false);
  const pos = geo.attributes.position;
  for (let i = 0; i <= tub; i++) {
    const c = curve.getPointAt(i / tub);
    const f = 1 - 0.85 * (i / tub);
    for (let j = 0; j <= rad; j++) {
      const idx = i * (rad + 1) + j;
      pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * f, c.y + (pos.getY(idx) - c.y) * f, c.z + (pos.getZ(idx) - c.z) * f);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function tattered(geo, amount) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < -0.2) pos.setY(i, pos.getY(i) - Math.abs(Math.sin(i * 12.9898) * amount));
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildFredrick() {
  const fur = mat('fur_dark'), skin = M(0x4a3a30), cloth = M(0x16120f, { side: THREE.DoubleSide }), hoof = M(0x111111);
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 1.02;
  root.add(hips);
  const legs = [];
  for (const s of [-1, 1]) {
    const thigh = new THREE.Group();
    thigh.position.set(s * 0.14, 0, 0);
    thigh.add(capsule(0.095, 0.36, fur, 0, -0.22, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    knee.add(capsule(0.07, 0.38, fur, 0, -0.22, 0));
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.45, 0);
    ankle.add(capsule(0.045, 0.12, fur, 0, -0.06, 0));
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.09, 8), hoof);
    h.position.y = -0.16;
    ankle.add(h);
    knee.add(ankle);
    thigh.add(knee);
    thigh.rotation.x = -0.45;
    knee.rotation.x = 0.95;
    ankle.rotation.x = -0.55;
    hips.add(thigh);
    legs.push({ thigh, knee, ankle });
  }
  const torso = new THREE.Group();
  hips.add(torso);
  torso.add(capsule(0.2, 0.38, skin, 0, 0.42, 0));
  torso.add(sphere(0.22, fur, 0, 0.55, 0.05, 1.1, 0.9, 0.9));
  const coat = new THREE.Mesh(tattered(new THREE.CylinderGeometry(0.25, 0.33, 0.85, 14, 6, true, 0.35, Math.PI * 2 - 0.7), 0.14), cloth);
  coat.position.set(0, 0.35, 0);
  coat.rotation.y = Math.PI;
  torso.add(coat);
  torso.rotation.x = 0.25;
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(s * 0.27, 0.72, 0);
    sh.add(capsule(0.065, 0.42, cloth, 0, -0.26, 0));
    const el = new THREE.Group();
    el.position.set(0, -0.52, 0);
    el.add(capsule(0.05, 0.48, skin, 0, -0.28, 0));
    const hand = new THREE.Group();
    hand.position.set(0, -0.58, 0);
    hand.add(sphere(0.05, skin, 0, 0, 0, 1, 1.2, 0.7));
    for (let i = 0; i < 3; i++) {
      const f = capsule(0.013, 0.17, skin, (i - 1) * 0.025, -0.11, -0.01);
      f.rotation.x = -0.25;
      hand.add(f);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.04, 5), M(0x1a1a1a));
      claw.position.set((i - 1) * 0.025, -0.22, -0.035);
      claw.rotation.x = Math.PI - 0.3;
      hand.add(claw);
    }
    el.add(hand);
    sh.add(el);
    sh.rotation.z = s * 0.12;
    el.rotation.x = -0.25;
    torso.add(sh);
    arms.push({ sh, el, hand });
  }
  const neck = new THREE.Group();
  neck.position.set(0, 0.86, -0.04);
  neck.add(capsule(0.07, 0.12, fur, 0, 0.06, 0));
  torso.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.2, -0.03);
  neck.add(head);
  head.add(sphere(0.15, fur, 0, 0, 0.02, 0.85, 0.95, 1.15));
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.24, 10), skin);
  snout.rotation.x = Math.PI / 2 + 0.25;
  snout.position.set(0, -0.06, -0.17);
  head.add(snout);
  head.add(sphere(0.04, M(0x0a0a0a), 0, -0.08, -0.29, 1.2, 0.8, 0.6));
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.2), skin);
  jaw.position.set(0, -0.13, -0.15);
  head.add(jaw);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 7), fur);
  beard.rotation.x = Math.PI;
  beard.position.set(0, -0.25, -0.12);
  head.add(beard);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 6), skin);
    ear.rotation.z = s * -1.6;
    ear.position.set(s * 0.16, 0.02, 0.03);
    ear.scale.set(1, 1, 0.4);
    head.add(ear);
    const horn = new THREE.Mesh(hornGeometry(s), M(0x3a3026, { roughness: 0.6 }));
    horn.position.set(s * 0.05, 0.1, 0);
    head.add(horn);
  }
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), glowMat(0xffd020, 3));
    e.position.set(s * 0.075, 0.03, -0.11);
    head.add(e);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.008, 0.01), M(0x000000));
    pupil.position.set(s * 0.075, 0.03, -0.138);
    head.add(pupil);
    eyes.push(e);
  }
  shadowAll(root);
  return { root, hips, torso, legs, arms, neck, head, jaw, eyes };
}

// ---------------- the Watcher ----------------
export function buildWatcher() {
  const black = new THREE.MeshBasicMaterial({ color: 0x020202 });
  const root = new THREE.Group();
  const limbs = [];
  for (const s of [-1, 1]) {
    const leg = capsule(0.05, 1.45, black, s * 0.1, 0.78, 0);
    leg.rotation.z = s * 0.03;
    root.add(leg);
    const arm = new THREE.Group();
    arm.position.set(s * 0.2, 2.42, 0);
    const up = capsule(0.035, 0.85, black, 0, -0.45, 0);
    const low = capsule(0.03, 0.9, black, 0, -1.35, -0.04);
    const fingers = new THREE.Group();
    fingers.position.set(0, -1.86, -0.05);
    for (let i = 0; i < 4; i++) {
      const f = capsule(0.008, 0.2, black, (i - 1.5) * 0.02, -0.12, 0);
      f.rotation.z = (i - 1.5) * 0.08;
      fingers.add(f);
    }
    arm.add(up, low, fingers);
    arm.rotation.z = s * 0.06;
    root.add(arm);
    limbs.push(arm);
  }
  root.add(capsule(0.13, 0.85, black, 0, 2.0, 0));
  const head = new THREE.Group();
  head.position.set(0, 2.72, -0.02);
  head.add(sphere(0.12, black, 0, 0, 0, 0.85, 1.35, 0.9));
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), glowMat(0xffffff, 3));
    e.position.set(s * 0.048, 0.03, -0.1);
    head.add(e);
  }
  root.add(head);
  // faint cold haze behind the figure so its silhouette reads against a dark night
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(150,165,190,0.55)');
      g.addColorStop(1, 'rgba(150,165,190,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }), transparent: true, depthWrite: false, opacity: 0.55,
  }));
  haze.scale.set(2.6, 4.2, 1);
  haze.position.set(0, 1.7, 0.6);
  haze.renderOrder = -1;
  root.add(haze);
  return { root, head, limbs };
}
