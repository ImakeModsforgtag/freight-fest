// Trail cosmetics: small pooled particle effects left behind while a player walks.
// The pool lives under the avatar root but particles are kept in world space.
import * as THREE from 'three';

function starGeo(r = 0.05) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  sh.closePath();
  return new THREE.ShapeGeometry(sh);
}
function leafGeo() {
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.05);
  sh.quadraticCurveTo(0.04, -0.01, 0, 0.05);
  sh.quadraticCurveTo(-0.04, -0.01, 0, -0.05);
  return new THREE.ShapeGeometry(sh);
}

const KINDS = {
  ghostly_trail: { n: 18, rate: 14, life: 1.6, geo: () => new THREE.SphereGeometry(0.06, 8, 6), color: () => 0xcfe4ff, add: true, rise: 0.35, opacity: 0.35, grow: 1.8, spread: 0.18, y: 0.4 },
  ember_trail: { n: 22, rate: 20, life: 1.1, geo: () => new THREE.SphereGeometry(0.015, 5, 4), color: (r) => (r < 0.5 ? 0xff7a20 : 0xffc040), add: true, rise: 0.8, opacity: 1, grow: 0.4, spread: 0.2, y: 0.05, flicker: true },
  bubble_trail: { n: 16, rate: 8, life: 2.2, geo: () => new THREE.SphereGeometry(0.04, 10, 8), color: () => 0xd8f4ff, shiny: true, rise: 0.4, opacity: 0.35, grow: 1.2, spread: 0.25, y: 0.5, wobble: true },
  muddy_footprints: { n: 14, rate: 0, step: 0.55, life: 7, geo: () => { const g = new THREE.CircleGeometry(0.06, 10); g.scale(0.8, 1.7, 1); g.rotateX(-Math.PI / 2); return g; }, color: () => 0x3a2614, rise: 0, opacity: 0.85, grow: 1, spread: 0, y: 0.006, decal: true },
  star_trail: { n: 18, rate: 12, life: 1.3, geo: () => starGeo(0.045), color: (r) => (r < 0.7 ? 0xffd040 : 0xfff2b0), add: true, rise: 0.25, opacity: 1, grow: 0.5, spread: 0.22, y: 0.3, spin: 4 },
  leaf_trail: { n: 16, rate: 9, life: 2.0, geo: () => leafGeo(), color: (r) => [0xd06a10, 0xb03010, 0xe0a020][Math.floor(r * 3)], rise: -0.1, opacity: 1, grow: 1, spread: 0.3, y: 0.7, spin: 3, tumble: true },
};

export function makeTrail(id, group) {
  const k = KINDS[id];
  if (!k) return null;
  const geo = k.geo();
  const pool = [];
  for (let i = 0; i < k.n; i++) {
    const r = Math.random();
    const material = k.shiny
      ? new THREE.MeshStandardMaterial({ color: k.color(r), roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0, depthWrite: false })
      : new THREE.MeshBasicMaterial({ color: k.color(r), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: k.add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const m = new THREE.Mesh(geo, material);
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 5;
    group.add(m);
    pool.push({ m, age: 1e9, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: Math.random() * 6 });
  }
  let acc = 0, next = 0, foot = 1;
  const last = new THREE.Vector3(NaN, 0, 0);
  const spawn = (rootPos, dir) => {
    const p = pool[next];
    next = (next + 1) % pool.length;
    p.age = 0;
    if (k.decal) {
      // alternate left/right footprints, aligned with the walking direction
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.1 * foot);
      foot = -foot;
      p.pos.set(rootPos.x + side.x, rootPos.y + k.y, rootPos.z + side.z);
      p.m.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
      p.vel.set(0, 0, 0);
    } else {
      p.pos.set(rootPos.x + (Math.random() - 0.5) * k.spread, rootPos.y + k.y + Math.random() * 0.3, rootPos.z + (Math.random() - 0.5) * k.spread);
      p.vel.set((Math.random() - 0.5) * 0.15, k.rise * (0.6 + Math.random() * 0.6), (Math.random() - 0.5) * 0.15);
    }
    p.m.visible = true;
  };
  return {
    update(dt, t, rootPos, moving) {
      const dir = new THREE.Vector3();
      if (!Number.isNaN(last.x)) dir.subVectors(rootPos, last);
      const moved = dir.length();
      if (moved > 0.0001) dir.divideScalar(moved);
      if (moved < 3) {
        if (k.decal) {
          acc += moved;
          if (acc > k.step) { acc = 0; spawn(rootPos, dir); }
        } else if (moving) {
          acc += dt * k.rate;
          while (acc > 1) { acc -= 1; spawn(rootPos, dir); }
        }
      }
      last.copy(rootPos);
      for (const p of pool) {
        if (!p.m.visible) continue;
        p.age += dt;
        const life = p.age / k.life;
        if (life >= 1) { p.m.visible = false; continue; }
        p.pos.addScaledVector(p.vel, dt);
        if (k.wobble) p.pos.x += Math.sin(t * 3 + p.rot) * dt * 0.1;
        if (k.tumble) { p.pos.x += Math.sin(t * 2 + p.rot) * dt * 0.2; p.pos.y = Math.max(rootPos.y + 0.01, p.pos.y); }
        p.m.position.set(p.pos.x - rootPos.x, p.pos.y - rootPos.y, p.pos.z - rootPos.z);
        const s = 1 + (k.grow - 1) * life;
        p.m.scale.setScalar(s);
        if (k.spin) { p.m.rotation.z += dt * k.spin; if (k.tumble) p.m.rotation.x += dt * k.spin * 0.7; else p.m.rotation.y = t; }
        let o = k.opacity * (k.decal ? Math.min(1, (1 - life) * 3) : Math.sin(life * Math.PI));
        if (k.flicker) o *= 0.6 + Math.random() * 0.4;
        p.m.material.opacity = o;
      }
    },
  };
}
