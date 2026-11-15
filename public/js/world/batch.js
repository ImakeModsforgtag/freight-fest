// Static geometry batching: thousands of primitive pieces are merged into one mesh per
// material, which keeps draw calls low enough for a standalone Quest 3.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from '../textures.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function scaleUV(geo, su, sv, ou = 0, ov = 0) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ou + uv.getX(i) * su, ov + uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geo;
}

export class Batch {
  constructor() {
    this.buckets = new Map();
  }

  // matName: a library material name, or a THREE.Material object (e.g. baked mannequins)
  add(geo, matName, matrix, { shadow = false } = {}) {
    const g = geo.index ? geo : geo; // geometries are kept indexed or non-indexed per bucket
    g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    const material = typeof matName === 'string' ? null : matName;
    const key = (material ? 'obj:' + material.uuid : matName) + (g.index ? '|i' : '|n') + (shadow ? '|s' : '');
    if (!this.buckets.has(key)) this.buckets.set(key, { matName, material, shadow, list: [] });
    this.buckets.get(key).list.push(g);
  }

  build(parent, { receiveShadow = true } = {}) {
    for (const { matName, material, shadow, list } of this.buckets.values()) {
      for (let i = 0; i < list.length; i += 2000) {
        const merged = mergeGeometries(list.slice(i, i + 2000), false);
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, material || mat(matName));
        mesh.receiveShadow = receiveShadow;
        mesh.castShadow = shadow;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        parent.add(mesh);
      }
      for (const g of list) g.dispose();
    }
    this.buckets.clear();
  }
}

// Builder with a local transform (a prop's position/rotation). Coordinates are relative to
// the prop origin on the floor.
export class PB {
  constructor(batch, x, y, z, ry, dyn) {
    this.batch = batch;
    this.base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    this.dyn = dyn; // function(object3D) to add a dynamic object in prop space
    this.shadow = false;
  }

  local(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _p.set(x, y, z);
    _q.setFromEuler(_e.set(rx, ry, rz));
    _s.set(sx, sy, sz);
    return new THREE.Matrix4().multiplyMatrices(this.base, _m.compose(_p, _q, _s));
  }

  geo(g, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.batch.add(g, m, this.local(x, y, z, rx, ry, rz, sx, sy, sz), { shadow: this.shadow });
    return this;
  }

  box(m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, uvScale = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (uvScale) scaleUV(g, Math.max(w, d) / uvScale, h / uvScale);
    return this.geo(g, m, x, y, z, rx, ry, rz);
  }

  cyl(m, rt, rb, h, x, y, z, seg = 10, rx = 0, ry = 0, rz = 0, open = false) {
    return this.geo(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), m, x, y, z, rx, ry, rz);
  }

  sphere(m, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 10) {
    return this.geo(new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7 | 0)), m, x, y, z, 0, 0, 0, sx, sy, sz);
  }

  cone(m, r, h, x, y, z, seg = 8, rx = 0, ry = 0, rz = 0) {
    return this.geo(new THREE.ConeGeometry(r, h, seg), m, x, y, z, rx, ry, rz);
  }

  plane(m, w, h, x, y, z, rx = 0, ry = 0, rz = 0) {
    return this.geo(new THREE.PlaneGeometry(w, h), m, x, y, z, rx, ry, rz);
  }

  torus(m, r, t, x, y, z, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2) {
    return this.geo(new THREE.TorusGeometry(r, t, 6, 16, arc), m, x, y, z, rx, ry, rz);
  }

  // A mesh that must stay separate (unique texture, animation, or transparency).
  mesh(obj, x, y, z, rx = 0, ry = 0, rz = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(rx, ry, rz);
    this.dyn(obj);
    return obj;
  }
}
