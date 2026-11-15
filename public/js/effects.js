// Particles, floating text, dust, fire/steam emitters and the jumpscare.
import * as THREE from 'three';
import { canvasTexture } from './textures.js';
import { buildGary } from './characters.js';
import { buildFredrick, animateFredrick } from './fredrick.js';

const dotTex = canvasTexture(64, 64, (ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
});

const BURSTS = {
  coins: { color: 0xffd040, n: 40, speed: 3.2, life: 1.3, size: 0.09, gravity: -6 },
  green: { color: 0x40ff80, n: 50, speed: 4.5, life: 0.8, size: 0.1, gravity: 0 },
  purple: { color: 0xb050ff, n: 50, speed: 2.5, life: 1.2, size: 0.1, gravity: 1 },
  blue: { color: 0x70b8ff, n: 40, speed: 1.5, life: 1.6, size: 0.08, gravity: 1.5 },
  gold: { color: 0xffc030, n: 70, speed: 4, life: 1.6, size: 0.1, gravity: -2 },
  white: { color: 0xffffff, n: 30, speed: 2, life: 0.6, size: 0.08, gravity: 0 },
  red: { color: 0xff3020, n: 30, speed: 2, life: 0.8, size: 0.08, gravity: 0 },
  dark: { color: 0x302040, n: 40, speed: 1.5, life: 1.5, size: 0.15, gravity: 0.5 },
};

export class Effects {
  constructor(engine, quality) {
    this.engine = engine;
    this.scene = engine.scene;
    this.low = quality === 'low';
    this.bursts = [];
    this.texts = [];
    this.emitters = [];
    this.shake = 0;
    // floating dust around the player
    const n = this.low ? 120 : 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 12; pos[i * 3 + 1] = Math.random() * 4; pos[i * 3 + 2] = (Math.random() - 0.5) * 12; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ map: dotTex, size: 0.025, color: 0xd8ccb0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  setEmitters(list) {
    for (const e of this.emitters) e.points.removeFromParent();
    this.emitters = list.map((e) => {
      const n = e.type === 'ember' ? (this.low ? 16 : 30) : (this.low ? 14 : 26);
      const pos = new Float32Array(n * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ map: dotTex, size: e.type === 'ember' ? 0.05 : 0.4, color: e.type === 'ember' ? 0xff8030 : 0xb8b8b0,
        transparent: true, opacity: e.type === 'ember' ? 0.9 : 0.25, depthWrite: false, blending: e.type === 'ember' ? THREE.AdditiveBlending : THREE.NormalBlending });
      const points = new THREE.Points(g, m);
      points.frustumCulled = false;
      this.scene.add(points);
      const ages = Array.from({ length: n }, () => Math.random());
      return { ...e, points, ages, boost: 0 };
    });
  }

  burst(kind, pos) {
    const def = BURSTS[kind] || BURSTS.white;
    const n = this.low ? Math.ceil(def.n / 2) : def.n;
    const arr = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y; arr[i * 3 + 2] = pos.z;
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(def.speed * (0.4 + Math.random() * 0.6));
      vel.push(v);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: dotTex, size: def.size, color: def.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.bursts.push({ pts, vel, life: def.life, age: 0, gravity: def.gravity });
  }

  floatText(text, pos, color = '#ffd040') {
    const tex = canvasTexture(512, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = 'bold 76px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText(text, w / 2, h / 2);
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, h / 2);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
    sp.scale.set(1.2, 0.3, 1);
    sp.position.copy(pos);
    sp.renderOrder = 999;
    this.scene.add(sp);
    this.texts.push({ sp, age: 0 });
  }

  update(dt, camWorld) {
    // dust follows the camera in a wrapping box
    const p = this.dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i) + Math.sin(i + performance.now() * 0.0002) * dt * 0.05;
      let y = p.getY(i) - dt * 0.03;
      let z = p.getZ(i) + Math.cos(i * 1.3 + performance.now() * 0.00017) * dt * 0.05;
      if (y < camWorld.y - 2) y += 4;
      if (x < camWorld.x - 6) x += 12; else if (x > camWorld.x + 6) x -= 12;
      if (z < camWorld.z - 6) z += 12; else if (z > camWorld.z + 6) z -= 12;
      if (y > camWorld.y + 2) y -= 4;
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const a = b.pts.geometry.attributes.position;
      for (let k = 0; k < a.count; k++) {
        b.vel[k].y += b.gravity * dt;
        a.setXYZ(k, a.getX(k) + b.vel[k].x * dt, a.getY(k) + b.vel[k].y * dt, a.getZ(k) + b.vel[k].z * dt);
      }
      a.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, 1 - b.age / b.life);
      if (b.age > b.life) {
        b.pts.removeFromParent();
        b.pts.geometry.dispose();
        this.bursts.splice(i, 1);
      }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.age += dt;
      t.sp.position.y += dt * 0.6;
      t.sp.material.opacity = Math.max(0, 1 - t.age / 1.8);
      if (t.age > 1.8) { t.sp.removeFromParent(); this.texts.splice(i, 1); }
    }
    for (const e of this.emitters) {
      const a = e.points.geometry.attributes.position;
      const rate = e.type === 'ember' ? 0.7 : (0.35 + e.boost);
      e.boost = Math.max(0, e.boost - dt * 0.2);
      for (let k = 0; k < a.count; k++) {
        e.ages[k] += dt * rate;
        if (e.ages[k] > 1) e.ages[k] -= 1;
        const age = e.ages[k];
        const s = Math.sin(k * 12.9898) * 0.5;
        if (e.type === 'ember') a.setXYZ(k, e.pos.x + s * 0.5 + Math.sin(age * 6 + k) * 0.05, e.pos.y + age * 1.2, e.pos.z + Math.cos(k * 4.1) * 0.2);
        else a.setXYZ(k, e.pos.x + s * 0.3 + age * 0.4, e.pos.y + age * 1.6, e.pos.z + Math.cos(k * 3.3) * 0.3 * age);
      }
      a.needsUpdate = true;
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }
}

// Jumpscare: a monster face lunges at the camera, works in desktop and VR.
export class Jumpscare {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.visible = false;
    camera.add(this.group);
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x600000, transparent: true, opacity: 0, depthTest: false }));
    this.flash.position.z = -0.3;
    this.flash.renderOrder = 1000;
    this.group.add(this.flash);
    this.gary = buildGary();
    this.gary.root.scale.setScalar(2.4);
    this.fred = buildFredrick();
    this.fred.root.scale.setScalar(0.9);
    for (const r of [this.gary.root, this.fred.root]) {
      r.traverse((o) => { if (o.material) { o.renderOrder = 1001; } });
      r.rotation.y = Math.PI;
      this.group.add(r);
    }
    this.t = 0;
    this.active = false;
  }

  play(monster) {
    this.active = true;
    this.t = 0;
    this.monster = monster;
    this.group.visible = true;
    this.gary.root.visible = monster === 'gary';
    this.fred.root.visible = monster !== 'gary';
    this.gary.glow.forEach((g) => (g.visible = true));
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t;
    const lunge = Math.min(1, t / 0.18);
    const jitter = Math.sin(t * 90) * 0.02;
    if (this.monster === 'gary') {
      this.gary.root.position.set(jitter, -1.0 + lunge * 0.1, -1.6 + lunge * 0.95);
      this.gary.head.rotation.z = Math.sin(t * 40) * 0.2;
    } else {
      animateFredrick(this.fred, 'chase', 0, dt, t, null);
      this.fred.root.position.set(jitter, -1.95 + lunge * 0.12, -1.25 + lunge * 0.6);
      this.fred.jaw.rotation.x = 0.45 + Math.abs(Math.sin(t * 25)) * 0.25;
      this.fred.head.rotation.z += Math.sin(t * 30) * 0.15;
    }
    this.flash.material.opacity = t < 1.4 ? 0.25 + Math.abs(Math.sin(t * 30)) * 0.35 : Math.max(0, 0.6 - (t - 1.4) * 1.5);
    if (t > 1.5) this.gary.root.visible = this.fred.root.visible = false;
    if (t > 2.0) { this.active = false; this.group.visible = false; }
  }
}
