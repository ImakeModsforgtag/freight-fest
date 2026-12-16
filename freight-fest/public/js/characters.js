// Character models: player avatars, hands, Gary, Fredrick and the Watcher.
// All built facing -Z (the same way the camera looks at yaw 0).
import * as THREE from 'three';
import { colorMat, glowMat, mat, canvasTexture } from './textures.js';
import { buildWeaponModel } from './weapons3d.js';
import { buildItemModel } from './cosmetics.js';
import { ITEM_MAP } from '/shared/catalog.js';
import { ROLE_COLORS } from '/shared/roles.js';
import { makeBody, clothMat, skinMat } from './body.js';
import { makeTrail } from './trails.js';

const UPV = new THREE.Vector3(0, 1, 0);
function isLegPart(mesh, figure) {
  return figure.legs.some((L) => { let o = mesh; while (o) { if (o === L.pivot) return true; o = o.parent; } return false; });
}

// A simple but human head: skin, ears, nose, brows, eyes and hair (hair color varies per player).
function makeHead(id = 0) {
  const g = new THREE.Group();
  const skin = skinMat();
  // hair colors kept clearly darker than skin, so the back of a head never reads as a face
  const hairCols = [0x2a1a10, 0x4a3018, 0x111111, 0x6a4a24, 0x5a2a14, 0x3a2a1c, 0x7a5426, 0x1e1610];
  const hair = clothMat(hairCols[Math.abs(id) % hairCols.length], 'cloth');
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 18, 14), skin);
  skull.scale.set(0.92, 1.08, 1.0);
  g.add(skull);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), skin);
  jaw.position.set(0, -0.075, -0.035);
  jaw.scale.set(1.0, 0.85, 1.0);
  g.add(jaw);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.06, 8), skin);
  nose.position.set(0, -0.005, -0.148);
  nose.rotation.x = -Math.PI / 2 + 0.35;
  g.add(nose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), skin);
    ear.position.set(s * 0.135, 0.0, 0.005);
    ear.scale.set(0.45, 1.0, 0.75);
    g.add(ear);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), clothMat(0xeeeae2, 'shiny'));
    white.position.set(s * 0.05, 0.03, -0.122);
    white.scale.set(1.1, 0.75, 0.6);
    g.add(white);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 8, 6), clothMat(0x1c140e, 'shiny'));
    iris.position.set(s * 0.05, 0.03, -0.133);
    g.add(iris);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.01, 0.015), hair);
    brow.position.set(s * 0.05, 0.062, -0.128);
    brow.rotation.z = -s * 0.08;
    g.add(brow);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.007, 0.01), clothMat(0x6a2a24, 'shiny'));
  mouth.position.set(0, -0.075, -0.135);
  g.add(mouth);
  // hair: the cap tilts BACK, so the hairline sits above the brows at the front and the hair
  // covers the back of the head down to the neck (no bare "face" on the back of the head)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.153, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair);
  cap.position.set(0, 0.014, 0.008);
  cap.rotation.x = 0.58;
  cap.scale.set(0.95, 1.06, 1.04);
  g.add(cap);
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hair);
  back.position.set(0, -0.02, 0.035);
  back.rotation.x = 1.75;
  back.scale.set(1.03, 1.02, 0.92);
  g.add(back);
  return g;
}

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
// Realistic skinned hands live in hands.js; re-exported here for older imports.
export { makeHand } from './hands.js';
import { makeHand } from './hands.js';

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
    this.defaultClothes = {
      top: new THREE.Color().setHSL(hue, 0.32, 0.3).getHex(),
      pants: new THREE.Color().setHSL((hue + 0.55) % 1, 0.25, 0.2).getHex(),
      shoes: 0x2a1d14,
    };
    this.figure = makeBody();
    this.base = this.figure.group; // kept for older code paths that toggle base.visible
    this.body.add(this.base);
    this.head = new THREE.Group();
    this.head.position.y = 1.6;
    this.headMesh = makeHead(info.id);
    this.head.add(this.headMesh);
    this.headSlot = new THREE.Group();
    this.faceSlot = new THREE.Group();
    this.head.add(this.headSlot, this.faceSlot);
    this.root.add(this.head);
    this.backSlot = new THREE.Group();
    this.backSlot.position.set(0, 1.42, 0.0);
    this.bodySlot = new THREE.Group();
    this.armorSlot = new THREE.Group();
    this.body.add(this.backSlot, this.bodySlot, this.armorSlot);
    this.auraSlot = new THREE.Group();
    this.root.add(this.auraSlot);
    this.companionSlot = new THREE.Group();
    this.companionSlot.position.set(0.45, 1.55, 0.2);
    this.root.add(this.companionSlot);
    this.trailFx = new THREE.Group();
    this.root.add(this.trailFx);
    this.trail = null;
    this.handL = makeHand('left');
    this.handR = makeHand('right');
    this.root.add(this.handL, this.handR);
    // same tool mount as the local VR hand (controls.js), so tools sit in the fist the same way
    this.toolSlot = new THREE.Group();
    this.toolSlot.rotation.x = -0.6;
    this.toolSlot.position.set(0, 0, -0.02);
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
    this.walkAmt = 0;
    this.setEquipped(info.equipped || {});
  }

  setInfo(info) {
    const changed = ['name', 'level', 'title', 'role', 'muted'].some((k) => info[k] !== undefined && info[k] !== this.info[k]);
    const weaponChanged = info.weapon !== undefined && JSON.stringify(info.weapon) !== JSON.stringify(this.info.weapon);
    Object.assign(this.info, info);
    if (changed) {
      this.root.remove(this.tag);
      this.tag.material.map.dispose();
      this.tag = makeNameTag(this.info);
      this.root.add(this.tag);
      this.refreshRoleLabel();
    }
    if (info.equipped) this.setEquipped(info.equipped);
    else if (weaponChanged) this.setEquipped(this.info.equipped || {});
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
    for (const slot of [this.headSlot, this.faceSlot, this.backSlot, this.bodySlot, this.auraSlot, this.armorSlot, this.toolSlot, this.companionSlot, this.trailFx]) slot.clear();
    this.figure.clearExtras();
    this.headMesh.visible = true;
    this.base.visible = true;
    this.figure.torso.parent.children.forEach((c) => (c.visible = true));
    this.handL.userData.setGlove(null);
    this.handR.userData.setGlove(null);
    this.spinners = [];
    this.companion = null;
    this.trail = null;
    let clothes = { ...this.defaultClothes };
    const add = (slot, id) => {
      const m = id && buildItemModel(id);
      if (!m) return null;
      if (m.gloves) { m.gloves(this.handL); m.gloves(this.handR); return null; }
      slot.add(m);
      if (m.userData.hideHead) this.headMesh.visible = false;
      if (m.userData.spin || m.userData.wings || m.userData.float || m.userData.anim) this.spinners.push(m);
      return m;
    };
    const dress = (m) => {
      if (!m) return;
      if (m.userData.clothes) clothes = { ...clothes, ...m.userData.clothes };
      if (m.userData.legs) for (const L of this.figure.legs) m.userData.legs(L.extras, L.side);
      if (m.userData.bodyShell) {
        // full costume: hide the torso/pelvis, keep legs (they get the costume colors)
        for (const part of [...this.figure.parts.top, ...this.figure.parts.sleeve, ...this.figure.parts.pants]) if (!isLegPart(part, this.figure)) part.visible = false;
      }
    };
    if (eq.armor) {
      const a = add(this.armorSlot, eq.armor);
      dress(a);
      if (a && a.userData.helmet) { this.headSlot.add(a.userData.helmet); this.headMesh.visible = false; }
    } else {
      add(this.headSlot, eq.head);
      add(this.faceSlot, eq.face);
      dress(add(this.bodySlot, eq.body));
    }
    this.figure.setClothes(clothes);
    add(this.backSlot, eq.back);
    add(this.auraSlot, eq.aura);
    if (eq.hands) add(null, eq.hands);
    this.companion = add(this.companionSlot, eq.companion);
    if (eq.trail) this.trail = makeTrail(eq.trail, this.trailFx);
    // the Owner's custom weapon replaces whatever tool is equipped
    if (this.info.weapon) this.toolSlot.add(buildWeaponModel(this.info.weapon));
    else add(this.toolSlot, eq.tool);
    this.refreshRoleLabel();
    shadowAll(this.root);
  }

  setTarget(s) {
    const jump = Math.hypot(s.x - this.state.x, s.z - this.state.z) > 3 || Math.abs(s.y - this.state.y) > 3.5;
    this.state = s;
    if (jump) Object.assign(this.cur, s);
  }

  update(dt, t) {
    const k = 1 - Math.exp(-dt * 14);
    const c = this.cur, s = this.state;
    const ox = c.x, oz = c.z;
    c.x = lerp(c.x, s.x, k);
    c.z = lerp(c.z, s.z, k);
    c.y = lerp(c.y, s.y, k);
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
    this.walk += dt * Math.min(speed, 5) * 3.2;
    this.walkAmt = lerp(this.walkAmt, Math.min(1, speed / 1.6), 1 - Math.exp(-dt * 8));
    this.figure.walk(this.walk, this.walkAmt);
    const swing = this.walkAmt * Math.sin(this.walk) * 0.55;
    // pet floats beside your shoulder, lagging a little behind as you turn and walk
    if (this.companion) {
      const side = new THREE.Vector3(0.5, 0, 0.18).applyAxisAngle(UPV, c.yaw);
      const want = new THREE.Vector3(side.x, c.hh * 0.98 + Math.sin(t * 1.9) * 0.06, side.z);
      this.companionSlot.position.lerp(want, 1 - Math.exp(-dt * 3));
      this.companionSlot.rotation.y = angLerp(this.companionSlot.rotation.y, c.yaw, 1 - Math.exp(-dt * 4));
    }
    if (this.trail) this.trail.update(dt, t, this.root.position, this.walkAmt > 0.15);
    const vr = s.flags & 1;
    const toLocal = (h, hand) => {
      hand.position.set(h[0] - c.x, h[1] - c.y, h[2] - c.z);
      hand.quaternion.set(h[3], h[4], h[5], h[6]);
      if (h.length >= 9) hand.userData.setCurl(h[7], h[8]);
    };
    if (vr && s.lh && s.rh) {
      toLocal(s.lh, this.handL);
      toLocal(s.rh, this.handR);
    } else {
      const fwd = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
      const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw);
      // Desktop players. Hands are posed in controller grip space, like a VR player's would be:
      // a relaxed hand hangs at the side with the thumb forward and the wrist above it; a hand
      // holding a tool is held in front of the chest with the tool pointing where they look.
      const sc = Math.max(0.6, Math.min(1.15, c.hh / 1.6));
      const place = (hand, side, ahead, height) => hand.position.set(right.x * side * sc + fwd.x * ahead * sc, height * sc, right.z * side * sc + fwd.z * ahead * sc);
      const holding = this.toolSlot.children.length > 0;
      place(this.handL, -0.25, 0.03 - swing * 0.14, 0.86);
      this.handL.rotation.set(0.12 + swing * 0.25, c.yaw, -0.08, 'YXZ');
      this.handL.userData.setCurl(0.3, 0.25);
      if (holding) {
        place(this.handR, 0.2, 0.36, 1.2 + c.pitch * 0.22);
        this.handR.rotation.set(c.pitch + 0.6, c.yaw, 0, 'YXZ');
        this.handR.userData.setCurl(0.95, 0.65);
      } else {
        place(this.handR, 0.25, 0.03 + swing * 0.14, 0.86);
        this.handR.rotation.set(0.12 - swing * 0.25, c.yaw, 0.08, 'YXZ');
        this.handR.userData.setCurl(0.3, 0.25);
      }
    }
    this.tag.position.set(0, c.hh + 0.42, 0);
    if (this.roleLabel) this.roleLabel.position.set(0, c.hh + 0.72 + Math.sin(t * 2) * 0.03, 0);
    for (const m of this.spinners || []) {
      if (m.userData.spin) m.rotation.y += dt * m.userData.spin;
      if (m.userData.float) m.position.y = Math.sin(t * 3) * 0.02;
      if (m.userData.wings) m.children.forEach((w) => { if (w.userData.flap) w.rotation.y = w.userData.flap * (0.35 + Math.sin(t * 3) * 0.25); });
      if (m.userData.anim) m.userData.anim(m, t, dt);
    }
    // ability visuals
    const invisible = s.flags & 4, phantom = s.flags & 8, shield = s.flags & 16, caught = s.flags & 32;
    this.root.visible = !invisible && !caught;
    if (phantom && !this.phantomFx) {
      this.phantomFx = capsule(0.32, 1.2, new THREE.MeshBasicMaterial({ color: 0x80c0ff, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.95, 0);
      this.fx.add(this.phantomFx);
    } else if (!phantom && this.phantomFx) { this.fx.remove(this.phantomFx); this.phantomFx = null; }
    if (this.phantomFx) { this.phantomFx.material.opacity = 0.18 + Math.sin(t * 8) * 0.08; this.base.visible = Math.sin(t * 13) > -0.6; }
    else if (!this.base.visible) this.base.visible = true;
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

// Fredrick lives in fredrick.js (sculpted model + animation).
export { buildFredrick } from './fredrick.js';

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
