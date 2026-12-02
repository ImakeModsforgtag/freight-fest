// Turns shared/world.js into Three.js geometry, one lazily-built group per level
// (surface, basement, bunker) so the Quest only renders the floor the player is on.
import * as THREE from 'three';
import { WALLS, DOORS, ZONES, LEVELS, WALL_T, DOOR_H, PROPS, isHorizontal, propColliders, SOLID } from '/shared/world.js';
import { Batch, PB, scaleUV } from './batch.js';
import { mat, registerMaterial, cobwebTexture, canvasTexture, glowMat, colorMat } from '../textures.js';
import { PROP_BUILDERS } from './props.js';
import { OWNER_PROPS, updateOwnerProps } from './ownerprops.js';
import { buildDisplayModel } from '../cosmetics.js';
import { Avatar } from '../characters.js';

const ZONE_FLOOR = {
  main_room: 'wood_floor', rear_hall: 'wood_floor', library: 'wood_floor', secret_room: 'wood_floor',
  vault_room: 'metal_dark', staff_room: 'metal_dark', shop: 'shop_floor', playroom: 'carpet',
  basement_main: 'concrete', drawing_storage: 'concrete', boiler_room: 'concrete_dark',
  bunker_entrance: 'concrete_dark', bunker_hall: 'tile', bunker_lab_a: 'tile', bunker_storage: 'concrete',
  bunker_research: 'tile', bunker_control: 'tile', bunker_lab_b: 'tile', bunker_vault: 'metal_dark',
  owner_room: 'owner_floor',
};
const ZONE_CEIL = {
  main_room: 'plaster', rear_hall: 'plaster', library: 'plaster', secret_room: 'plaster', vault_room: 'metal',
  staff_room: 'metal', shop: 'shop_ceiling', playroom: 'plaster', owner_room: 'black_glass',
};

let cobwebsReady = false;
function ensureCobwebs() {
  if (cobwebsReady) return;
  cobwebsReady = true;
  const m = new THREE.MeshBasicMaterial({ map: cobwebTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.8 });
  registerMaterial('cobweb', m);
  const shard = new THREE.MeshStandardMaterial({ color: 0xa8c0c8, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
  registerMaterial('shard', shard);
}

function rand(seed) {
  const x = Math.sin(seed * 91.17 + 3.3) * 43758.5453;
  return x - Math.floor(x);
}

// ---------- doors ----------
class DoorView {
  constructor(d, floor) {
    this.d = d;
    this.open = false;
    this.t = 0;
    this.root = new THREE.Group();
    this.root.position.set(d.x, floor, d.z);
    this.root.rotation.y = d.axis === 'x' ? 0 : Math.PI / 2;
    this.rattle = 0;
    const w = d.w;
    const style = d.style;
    if (style === 'bookshelf') {
      this.mode = 'slide';
      this.panel = new THREE.Group();
      const b = new Batch();
      const pb = new PB(b, 0, 0, -0.24, 0, () => {});
      pb.box('wood_dark', w, 2.5, 0.42, 0, 1.25, 0);
      for (let i = 0; i < 5; i++) { pb.box('wood_mid', w - 0.1, 0.04, 0.38, 0, 0.15 + i * 0.5, -0.02); pb.box('books', w - 0.15, 0.38, 0.28, 0, 0.36 + i * 0.5, -0.04); }
      pb.box('red', 0.06, 0.34, 0.26, 0.4, 1.4, -0.1);
      b.build(this.panel);
      this.slideDist = w + 0.05;
    } else if (style === 'vault') {
      this.mode = 'swing';
      this.hinge = new THREE.Group();
      this.hinge.position.set(-w / 2, 0, 0.18);
      this.panel = new THREE.Group();
      this.panel.position.set(w / 2, 0, 0);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.35, 32), mat('steel'));
      disc.rotation.x = Math.PI / 2;
      disc.position.y = 1.2;
      this.panel.add(disc);
      for (let i = 0; i < 6; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), mat('iron'));
        spoke.position.set(0, 1.2, 0.2);
        spoke.rotation.z = (i / 6) * Math.PI;
        this.panel.add(spoke);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 16), mat('gold'));
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, 1.2, 0.25);
      this.panel.add(hub);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.05, 8, 32), glowMat(0x30ff70, 2));
      ring.position.set(0, 1.2, 0.18);
      this.panel.add(ring);
      this.hinge.add(this.panel);
      this.root.add(this.hinge);
      this.swingAngle = -1.75;
      this.panelHolder = this.hinge;
    } else if (style === 'bunker') {
      this.mode = 'lift';
      this.panel = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, DOOR_H, 0.2), mat('metal_dark'));
      slab.position.y = DOOR_H / 2;
      this.panel.add(slab);
      for (let i = 0; i < 6; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, w * 0.9, 0.01), mat(i % 2 ? 'black' : 'yellow'));
        stripe.rotation.z = 0.7;
        stripe.position.set(-w / 2 + 0.15 + i * (w / 6), 0.45, -0.105);
        this.panel.add(stripe);
      }
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 16), mat('rust'));
      wheel.position.set(0, 1.3, -0.12);
      this.panel.add(wheel);
      const well = new THREE.Mesh(new THREE.BoxGeometry(w, DOOR_H, 1.4), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      well.position.set(0, DOOR_H / 2, 0.82);
      this.root.add(well);
      for (let i = 0; i < 5; i++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.08, 0.25), mat('concrete_dark'));
        step.position.set(0, 0.04 - i * 0.12, 0.3 + i * 0.22);
        this.root.add(step);
      }
      this.slideDist = DOOR_H - 0.1;
    } else if (style === 'owner') {
      // Secret split panel: two halves that look like the staff room's metal wall from outside,
      // with a hairline green seam, and glowing blue trim on the Owner's side.
      this.mode = 'split';
      this.panel = new THREE.Group();
      this.halves = [];
      for (const s of [-1, 1]) {
        const half = new THREE.Group();
        const slab = new THREE.Mesh(new THREE.BoxGeometry(w / 2, DOOR_H + 0.04, WALL_T - 0.004), mat('metal'));
        slab.position.set(s * w / 4, (DOOR_H + 0.04) / 2, 0);
        const base = new THREE.Mesh(new THREE.BoxGeometry(w / 2, 0.14, 0.03), mat('trim'));
        base.position.set(s * w / 4, 0.07, -WALL_T / 2 - 0.012);
        const inner = new THREE.Mesh(new THREE.PlaneGeometry(w / 2 - 0.02, DOOR_H), mat('owner_wall'));
        inner.position.set(s * w / 4, DOOR_H / 2, WALL_T / 2 + 0.001);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.025, DOOR_H * 0.92, 0.02), glowMat(0x3a8cff, 2.4));
        trim.position.set(s * 0.03, DOOR_H / 2, WALL_T / 2 + 0.01);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.004, DOOR_H * 0.98, 0.01), glowMat(0x30ff70, 0.3));
        seam.position.set(s * 0.003, DOOR_H / 2, -WALL_T / 2 - 0.003);
        half.add(slab, base, inner, trim, seam);
        this.panel.add(half);
        this.halves.push({ g: half, s });
      }
      this.slideDist = w / 2 + 0.02;
    } else if (style === 'metal') {
      this.mode = 'slide';
      this.panel = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, DOOR_H, 0.12), mat('metal_dark'));
      slab.position.y = DOOR_H / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, DOOR_H * 0.9, 0.13), glowMat(0x30ff70, 2.4));
      strip.position.set(w * 0.3, DOOR_H / 2, 0);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.18), new THREE.MeshBasicMaterial({ map: canvasTexture(256, 80, (c, cw, ch) => { c.fillStyle = '#081a0c'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#40ff80'; c.font = 'bold 50px Arial'; c.textAlign = 'center'; c.fillText('STAFF', cw / 2, 58); }) }));
      plate.position.set(0, 1.7, 0.065);
      const plate2 = plate.clone();
      plate2.rotation.y = Math.PI;
      plate2.position.z = -0.065;
      this.panel.add(slab, strip, plate, plate2);
      this.slideDist = w + 0.02;
    } else {
      this.mode = 'swing';
      this.hinge = new THREE.Group();
      this.hinge.position.set(-w / 2, 0, 0);
      this.panel = new THREE.Group();
      this.panel.position.set(w / 2, 0, 0);
      const material = style === 'planks' ? mat('planks') : mat('wood_mid');
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, DOOR_H - 0.04, 0.06), material);
      slab.position.y = DOOR_H / 2;
      this.panel.add(slab);
      if (style === 'glass') {
        for (let i = 0; i < 4; i++) {
          const pane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.36, 0.32), mat('glass'));
          pane.position.set(((i % 2) - 0.5) * w * 0.42, 1.55 + Math.floor(i / 2) * 0.38, 0.035);
          const back = pane.clone();
          back.position.z = -0.035;
          this.panel.add(pane, back);
        }
        slab.scale.set(1, 1, 1);
      } else {
        for (const y of [0.6, 1.7]) {
          const inset = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.7, 0.075), mat('wood_dark'));
          inset.position.set(0, y, 0);
          this.panel.add(inset);
        }
      }
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mat('brass'));
      knob.position.set(w / 2 - 0.15, 1.0, 0.06);
      const knob2 = knob.clone();
      knob2.position.z = -0.06;
      this.panel.add(knob, knob2);
      this.hinge.add(this.panel);
      this.root.add(this.hinge);
      this.swingAngle = d.id === 'backyard' ? 1.7 : -1.7;
      this.panelHolder = this.hinge;
    }
    if (this.mode !== 'swing') this.root.add(this.panel);
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  set(open) {
    this.open = open;
  }

  update(dt) {
    const target = this.open ? 1 : 0;
    const speed = this.d.style === 'vault' ? 0.5 : this.d.style === 'bunker' ? 0.6 : 2.2;
    this.t += Math.sign(target - this.t) * Math.min(Math.abs(target - this.t), dt * speed);
    const e = this.t * this.t * (3 - 2 * this.t);
    if (this.mode === 'swing') this.panelHolder.rotation.y = this.swingAngle * e;
    else if (this.mode === 'slide') this.panel.position.x = this.slideDist * e;
    else if (this.mode === 'split') for (const h of this.halves) h.g.position.x = h.s * this.slideDist * e;
    else if (this.mode === 'lift') this.panel.position.y = this.slideDist * e;
    if (this.rattle > 0) {
      this.rattle -= dt;
      const r = Math.sin(this.rattle * 60) * 0.02 * this.rattle;
      if (this.panelHolder) this.panelHolder.rotation.y = r;
    }
  }
}

// ---------- level construction ----------
export class Level {
  constructor(lv, hooks) {
    this.lv = lv;
    this.group = new THREE.Group();
    this.group.name = 'level:' + lv;
    this.doors = new Map();
    this.anims = [];
    this.refs = { tv: [], clocks: [], leaderboards: [], hatches: [], monitors: [], maps: [], emitters: [], swings: [], lair: null, owner: {} };
    this.colliders = [...SOLID[lv], ...propColliders()[lv]];
    this.hooks = hooks;
    this.build();
  }

  build() {
    ensureCobwebs();
    const lv = this.lv;
    const L = LEVELS[lv];
    const batch = new Batch();
    const dyn = (parentMatrix) => (obj) => {
      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(parentMatrix);
      holder.add(obj);
      this.group.add(holder);
      holder.updateMatrixWorld(true);
    };

    // walls
    for (const w of WALLS) if (w.lv === lv) this.buildWall(batch, w);

    // floors and ceilings
    for (const z of ZONES) {
      if (z.lv !== lv) continue;
      const w = z.x1 - z.x0, d = z.z1 - z.z0, cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2;
      const fm = ZONE_FLOOR[z.id];
      if (fm) {
        const g = scaleUV(new THREE.PlaneGeometry(w, d), w / mat(fm).userData.size, d / mat(fm).userData.size);
        batch.add(g, fm, new THREE.Matrix4().compose(new THREE.Vector3(cx, L.floor + 0.002, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
      }
      const cm = ZONE_CEIL[z.id] || (lv === 'surface' ? null : 'concrete_dark');
      if (cm && !z.outdoor) {
        const g = scaleUV(new THREE.PlaneGeometry(w, d), w / mat(cm).userData.size, d / mat(cm).userData.size);
        batch.add(g, cm, new THREE.Matrix4().compose(new THREE.Vector3(cx, L.ceil, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
        this.cobwebs(batch, z, L);
      }
    }
    if (lv === 'surface') {
      const yard = scaleUV(new THREE.PlaneGeometry(80, 68), 16, 13.6);
      batch.add(yard, 'grass', new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 46), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
      const outer = scaleUV(new THREE.PlaneGeometry(220, 220), 30, 30);
      batch.add(outer, 'grass', new THREE.Matrix4().compose(new THREE.Vector3(0, -0.04, 20), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
    }

    // props. The shop is dense (dozens of dressed mannequins), so it gets its own batch that is
    // hidden whenever the player is somewhere it can't be seen from (see cull()).
    const shopBatch = new Batch();
    this.shopGroup = new THREE.Group();
    this.shopGroup.name = 'shop';
    const dynShop = (parentMatrix) => (obj) => {
      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(parentMatrix);
      holder.add(obj);
      this.shopGroup.add(holder);
      holder.updateMatrixWorld(true);
    };
    for (const p of PROPS) {
      if (p.lv !== lv) continue;
      const fn = PROP_BUILDERS[p.type] || OWNER_PROPS[p.type];
      if (!fn) continue;
      const inShop = lv === 'surface' && p.x > 7.9 && p.x < 20.1 && p.z > -12.1 && p.z < 0.1;
      const pb = new PB(inShop ? shopBatch : batch, p.x, L.floor, p.z, p.rot, null);
      pb.dyn = inShop ? dynShop(pb.base) : dyn(pb.base);
      try {
        fn(pb, p, this.propCtx(pb, p));
      } catch (err) {
        console.warn('prop failed', p.type, err);
      }
    }
    batch.build(this.group);
    shopBatch.build(this.shopGroup);
    this.group.add(this.shopGroup);

    // doors
    for (const d of DOORS) {
      if (d.lv !== lv) continue;
      const v = new DoorView(d, L.floor);
      this.group.add(v.root);
      this.doors.set(d.id, v);
    }
  }

  cobwebs(batch, z, L) {
    const corners = [[z.x0, z.z0, 0], [z.x1, z.z0, -Math.PI / 2], [z.x1, z.z1, Math.PI], [z.x0, z.z1, Math.PI / 2]];
    corners.forEach(([x, zz, ry], i) => {
      if (rand(x * 3 + zz + i) < 0.35) return;
      const s = 0.6 + rand(x + zz * 7) * 0.7;
      const g = new THREE.PlaneGeometry(s, s);
      g.translate(s / 2, -s / 2, 0);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x + (i === 1 || i === 2 ? -0.14 : 0.14), L.ceil - 0.01, zz + (i >= 2 ? -0.14 : 0.14)),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry + Math.PI / 4, 0.0)),
        new THREE.Vector3(1, 1, 1));
      batch.add(g, 'cobweb', m);
    });
  }

  buildWall(batch, w) {
    const L = LEVELS[w.lv];
    const floor = L.floor;
    const H = w.h ?? (L.ceil - L.floor);
    const horiz = isHorizontal(w);
    const lo = horiz ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]);
    const hi = horiz ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
    const fixed = horiz ? w.a[1] : w.a[0];
    const opens = [...w.open].sort((a, b) => a.at - b.at);
    const pieces = [];
    let cur = lo;
    for (const o of opens) {
      const a = o.at - o.w / 2, b = o.at + o.w / 2;
      if (a > cur) pieces.push([cur, a, 0, H]);
      if (o.kind === 'window') {
        pieces.push([a, b, 0, 1.0]);
        pieces.push([a, b, Math.min(2.3, H - 0.2), H]);
        this.windowDressing(batch, horiz, fixed, a, b, floor, w);
      } else {
        const top = o.kind === 'arch' ? Math.min(H, 2.75) : Math.min(H, DOOR_H + 0.04);
        if (top < H) pieces.push([a, b, top, H]);
        // the Owner's panel is hidden: no frame, it should look like more wall
        if (DOORS.find((d) => d.id === o.door)?.style !== 'owner') this.doorFrame(batch, horiz, fixed, a, b, top, floor);
      }
      cur = Math.max(cur, b);
    }
    if (cur < hi) pieces.push([cur, hi, 0, H]);

    const place = (along, y, perp, rx, ry) => {
      const pos = horiz ? new THREE.Vector3(along, y, perp) : new THREE.Vector3(perp, y, along);
      return new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1));
    };
    for (const [s, e, y0, y1] of pieces) {
      const len = e - s, h = y1 - y0, mid = (s + e) / 2, ym = floor + (y0 + y1) / 2;
      const core = new THREE.BoxGeometry(horiz ? len : WALL_T, h, horiz ? WALL_T : len);
      batch.add(core, 'trim', place(mid, ym, fixed, 0, 0));
      for (const side of [0, 1]) {
        const m = w.sides[side];
        const mm = mat(m);
        const g = new THREE.PlaneGeometry(len, h);
        const size = mm.userData.size;
        const su = len / size, sv = mm.userData.wall ? h / H : h / size;
        const ov = mm.userData.wall ? y0 / H : y0 / size;
        scaleUV(g, su, sv, s / size, ov);
        const off = (side === 0 ? -1 : 1) * (WALL_T / 2 + 0.002);
        const ry = horiz ? (side === 0 ? Math.PI : 0) : (side === 0 ? -Math.PI / 2 : Math.PI / 2);
        batch.add(g, m, place(mid, ym, fixed + off, 0, ry));
        if (y0 === 0 && !['siding', 'fence', 'planks', 'concrete', 'bunker', 'brick'].includes(m)) {
          const bb = new THREE.BoxGeometry(horiz ? len : 0.03, 0.14, horiz ? 0.03 : len);
          batch.add(bb, 'trim', place(mid, floor + 0.07, fixed + off * 1.08, 0, 0));
        }
      }
    }
    if (w.sides[0] === 'fence') this.fenceDetail(batch, horiz, fixed, lo, hi, floor);
  }

  doorFrame(batch, horiz, fixed, a, b, top, floor) {
    const place = (along, y, perp) => new THREE.Matrix4().makeTranslation(horiz ? along : perp, y, horiz ? perp : along);
    const jamb = () => new THREE.BoxGeometry(horiz ? 0.1 : WALL_T + 0.08, top, horiz ? WALL_T + 0.08 : 0.1);
    batch.add(jamb(), 'trim', place(a + 0.05, floor + top / 2, fixed));
    batch.add(jamb(), 'trim', place(b - 0.05, floor + top / 2, fixed));
    batch.add(new THREE.BoxGeometry(horiz ? b - a : WALL_T + 0.08, 0.1, horiz ? WALL_T + 0.08 : b - a), 'trim', place((a + b) / 2, floor + top - 0.05, fixed));
  }

  windowDressing(batch, horiz, fixed, a, b, floor, w) {
    const place = (along, y, perp, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(
      horiz ? new THREE.Vector3(along, y, perp) : new THREE.Vector3(perp, y, along),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, (horiz ? 0 : Math.PI / 2) + ry, rz)), new THREE.Vector3(1, 1, 1));
    const y0 = floor + 1.0, y1 = floor + 2.3, mid = (a + b) / 2, wid = b - a;
    const T = WALL_T + 0.06;
    const bar = (len, alongAxis) => new THREE.BoxGeometry(alongAxis ? len : 0.07, alongAxis ? 0.07 : len, T);
    batch.add(bar(wid + 0.1, true), 'trim', place(mid, y0, fixed));
    batch.add(bar(wid + 0.1, true), 'trim', place(mid, y1, fixed));
    batch.add(bar(1.3, false), 'trim', place(a, (y0 + y1) / 2, fixed));
    batch.add(bar(1.3, false), 'trim', place(b, (y0 + y1) / 2, fixed));
    batch.add(bar(1.3, false), 'trim', place(mid, (y0 + y1) / 2, fixed));
    batch.add(bar(wid, true), 'trim', place(mid, (y0 + y1) / 2, fixed));
    const seed = mid * 13 + fixed;
    // broken glass shards in the corners
    for (let i = 0; i < 4; i++) {
      const sh = new THREE.Shape();
      const sx = (i % 2 ? 1 : -1), sy = i < 2 ? 1 : -1;
      sh.moveTo(0, 0);
      sh.lineTo(sx * (0.2 + rand(seed + i) * 0.3), 0);
      sh.lineTo(0, sy * (0.15 + rand(seed + i * 3) * 0.35));
      const g = new THREE.ShapeGeometry(sh);
      const cx = i % 2 ? a + 0.04 : b - 0.04, cy = i < 2 ? y0 + 0.04 : y1 - 0.04;
      batch.add(g, 'shard', place(cx, cy, fixed, 0, 0, 0).multiply(new THREE.Matrix4().makeScale(-sx, -sy, 1)));
    }
    if (rand(seed) < 0.5) {
      for (let i = 0; i < 2; i++) {
        const plank = new THREE.BoxGeometry(wid + 0.3, 0.14, 0.03);
        batch.add(plank, 'planks', place(mid, (y0 + y1) / 2 + (i - 0.5) * 0.4, fixed + (w.sides[0] === 'siding' ? 0.16 : -0.16), 0, 0, (i ? 1 : -1) * (0.25 + rand(seed + i) * 0.2)));
      }
    }
  }

  fenceDetail(batch, horiz, fixed, lo, hi, floor) {
    for (let p = lo; p <= hi; p += 2.5) {
      const post = new THREE.BoxGeometry(0.14, 2.0, 0.14);
      const m = new THREE.Matrix4().compose(horiz ? new THREE.Vector3(p, floor + 1.0, fixed) : new THREE.Vector3(fixed, floor + 1.0, p),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (rand(p + fixed) - 0.5) * 0.12)), new THREE.Vector3(1, 1, 1));
      batch.add(post, 'wood_dark', m);
      if (rand(p * 2 + fixed) < 0.15) {
        const broken = new THREE.BoxGeometry(0.12, 1.2, 0.03);
        const bm = new THREE.Matrix4().compose(horiz ? new THREE.Vector3(p + 1, floor + 0.3, fixed + 0.3) : new THREE.Vector3(fixed + 0.3, floor + 0.3, p + 1),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(1.2, 0.3, 0.2)), new THREE.Vector3(1, 1, 1));
        batch.add(broken, 'fence', bm);
      }
    }
  }

  propCtx(pb, p) {
    const self = this;
    const toWorld = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(pb.base);
    return {
      ember(x, y, z) { self.refs.emitters.push({ type: 'ember', pos: toWorld(x, y, z) }); },
      steam(x, y, z) { self.refs.emitters.push({ type: 'steam', pos: toWorld(x, y, z) }); },
      boilerLight() {},
      armorLight() {},
      tvScreen(mesh) { self.refs.tv.push(mesh); },
      clock(pend, h1, h2) { self.refs.clocks.push({ pend, h1, h2 }); },
      leaderboard(mesh) { self.refs.leaderboards.push(mesh); },
      hatch(lid) { self.refs.hatches.push(lid); },
      swing(sw, x) { self.refs.swings.push({ sw, phase: x }); },
      spin(obj, speed) { self.anims.push((dt) => (obj.rotation.z += dt * speed)); },
      anim(fn) { self.anims.push(fn); },
      ownerRef(key, obj) { self.refs.owner[key] = obj; },
      lairEyes(x, y, z) {
        const g = new THREE.Group();
        for (const s of [-1, 1]) {
          const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), glowMat(0xffd020, 3));
          e.position.set(s * 0.08, 0, 0);
          g.add(e);
        }
        pb.mesh(g, x, y, z - 1.2);
        self.refs.lair = g;
      },
      monitor(mesh, i) { self.refs.monitors.push({ mesh, i }); },
      propertyMap(mesh) { self.refs.maps.push(mesh); },
      itemDisplay(itemId, x, y, z, size, onShelf = false, spin = false) {
        const m = buildDisplayModel(itemId, size * (onShelf ? 0.55 : 0.6));
        if (!m) return;
        pb.mesh(m, x, y + (onShelf ? 0.12 : 0), z, 0, Math.PI, 0);
        if (spin) self.anims.push((dt) => (m.rotation.y += dt * 0.8));
      },
      // A store mannequin wearing one item (or a list of items). It is baked into the static batch,
      // so even a room full of mannequins costs only a few draw calls.
      // Bake a display model of an item into the static batch (no extra draw calls).
      itemBake(itemId, x, y, z, size, ry = 0) {
        const m = buildDisplayModel(itemId, size);
        if (!m) return;
        m.updateMatrixWorld(true);
        const base = pb.local(x, y, z, 0, Math.PI + ry, 0);
        const visible = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
        m.traverse((o) => {
          if (!o.isMesh || o.isSkinnedMesh || !visible(o)) return;
          pb.batch.add(o.geometry.clone(), o.material, new THREE.Matrix4().multiplyMatrices(base, o.matrixWorld));
        });
      },
      // The shopkeeper's head is the only moving part: it turns toward you when you look away.
      shopkeeperHead(x, y, z) {
        const head = new THREE.Group();
        const plain = colorMat(0xd8d0c4, { roughness: 0.45 });
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), plain);
        egg.scale.set(0.92, 1.12, 1);
        head.add(egg);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 16), colorMat(0x141414));
        brim.position.y = 0.26;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.015, 18), colorMat(0x141414));
        rim.position.y = 0.14;
        head.add(brim, rim);
        for (const sx of [-1, 1]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), glowMat(0xc890ff, 2.5));
          eye.position.set(sx * 0.045, 0.02, -0.125);
          eye.visible = false;
          head.add(eye);
        }
        pb.mesh(head, x, y, z, 0, Math.PI, 0);
        self.refs.shopkeeper = { head, eyes: head.children.slice(-2), yaw: Math.PI, baseYaw: new THREE.Euler().setFromRotationMatrix(pb.base).y, world: new THREE.Vector3() };
      },
      mannequin(itemId, x, y, z, opts = {}, rotY = Math.PI) {
        if (typeof opts !== 'object' || !opts) opts = {};
        const a = new Avatar({ id: 7, name: '', level: 1, equipped: {} });
        const eq = {};
        for (const id of [].concat(itemId || [])) eq[guessSlot(id)] = id;
        a.setEquipped(eq);
        a.root.remove(a.tag);
        a.handL.visible = a.handR.visible = false;
        a.trailFx.visible = false;
        const plain = colorMat(0xd8d0c4, { roughness: 0.45 });
        for (const m of a.figure.parts.skin) m.material = plain;
        if (!eq.body && !eq.armor) a.figure.setMaterialAll(plain);
        if (opts.noHead) a.head.visible = false;
        else if (a.headMesh.visible) {
          a.headMesh.visible = false;
          const egg = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), plain);
          egg.scale.set(0.92, 1.12, 1);
          a.head.add(egg);
        }
        // simple mannequin hands at the hips
        for (const s of [-1, 1]) {
          const h = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.08, 4, 8), plain);
          h.position.set(s * 0.24, 0.98, -0.02);
          h.rotation.z = s * 0.15;
          a.body.add(h);
        }
        a.update(0.016, 0);
        a.root.position.set(0, 0, 0);
        a.root.updateMatrixWorld(true);
        const visible = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
        const base = pb.local(x, y, z, 0, rotY, 0);
        a.root.traverse((o) => {
          if (!o.isMesh || o.isSkinnedMesh || !visible(o)) return;
          const m = new THREE.Matrix4().multiplyMatrices(base, o.matrixWorld);
          pb.batch.add(o.geometry.clone(), o.material, m, { shadow: true });
        });
      },
    };
  }

  // Hide the shop's dense contents unless the viewer is somewhere they could be seen from.
  cull(x, z) {
    if (!this.shopGroup) return;
    this.shopGroup.visible = this.lv === 'surface' && z < 2.4 && x > -20.5 && x < 20.5 && z > -12.5;
  }

  update(dt, t) {
    const sk = this.refs.shopkeeper;
    const viewer = this.hooks?.viewer?.();
    if (sk && viewer && this.shopGroup?.visible) {
      // only turns while unobserved, and only toward you
      sk.head.getWorldPosition(sk.world);
      const to = new THREE.Vector3().subVectors(viewer.pos, sk.world);
      const dist = to.length();
      to.normalize();
      const seen = viewer.dir.dot(to.clone().negate()) > Math.cos(0.75);
      const wrap = (a) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      // head can twist up to ~110 degrees from the body, which is already too far for a person
      const want = Math.PI + Math.max(-1.9, Math.min(1.9, wrap(Math.atan2(-to.x, -to.z) - sk.baseYaw - Math.PI)));
      if (!seen && dist < 14) sk.yaw += wrap(want - sk.yaw) * Math.min(1, dt * 1.5);
      sk.head.rotation.y = sk.yaw;
      sk.eyes.forEach((e) => (e.visible = !seen && dist < 6));
    }
    for (const d of this.doors.values()) d.update(dt);
    for (const fn of this.anims) fn(dt, t);
    if (this.lv === 'surface' && viewer) updateOwnerProps(this.refs.owner, dt, t, Math.hypot(viewer.pos.x + 10.5, viewer.pos.z - 13) < 13);
    for (const s of this.refs.swings) s.sw.rotation.x = Math.sin(t * 0.9 + s.phase) * 0.18 * (this.hooks?.windStrength?.() ?? 1);
  }
}

import { ITEM_MAP } from '/shared/catalog.js';
function guessSlot(id) {
  return ITEM_MAP[id]?.slot || 'head';
}
