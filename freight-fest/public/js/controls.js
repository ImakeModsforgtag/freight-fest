// Desktop + WebXR input, locomotion, collision and targeting.
import * as THREE from 'three';
import { LEVELS, DOORS, doorBox, zoneAt, PLAYER_R, SPAWN_YAW, blocked, reachFraction } from '/shared/world.js';
import { settings } from './settings.js';
import { makeHand } from './hands.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class Controls {
  constructor(game) {
    this.game = game;
    const eng = game.engine;
    this.engine = eng;
    this.keys = new Set();
    this.yaw = SPAWN_YAW;
    this.pitch = 0;
    this.locked = false;
    this.bob = 0;
    this.stepDist = 0;
    this.velocity = new THREE.Vector3();
    this.moving = 0;
    this.turning = 0;
    this.teleportAim = null;
    this.snapReady = true;
    this.prevButtons = [{}, {}];
    this.headPos = new THREE.Vector3();
    this.lastHandPos = [new THREE.Vector3(), new THREE.Vector3()];
    this.handVel = [0, 0];
    this.fy = 0; // height above the floor (Owner: Gorilla Movement)
    this.lift = 0; // extra eye height (Owner: Fredrick shapeshift is taller)
    this.carried = null; // { x, z, fy } while Fredrick (the Owner) is carrying you

    const canvas = eng.renderer.domElement;
    document.addEventListener('keydown', (e) => this.onKey(e, true));
    document.addEventListener('keyup', (e) => this.onKey(e, false));
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const s = 0.0022 * settings.mouseSens;
      this.yaw -= e.movementX * s;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * s));
    });
    canvas.addEventListener('mousedown', (e) => {
      if (this.game.ui.isOpen || !this.game.started) return;
      if (!this.locked) { this.lock(); return; }
      if (e.button === 0) this.game.useTool();
      if (e.button === 2 && !this.game.owner?.onSecondary()) this.game.dropHeld();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { if (this.locked && !this.game.ui.isOpen) this.game.cycleTool(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked && this.game.started && !this.game.ui.isOpen && !this.game.owner?.menuOpen && !eng.renderer.xr.isPresenting) this.game.openMenu();
    });

    // ----- VR controllers + hands -----
    this.ctrl = [];
    for (let i = 0; i < 2; i++) {
      const ray = eng.renderer.xr.getController(i);
      const grip = eng.renderer.xr.getControllerGrip(i);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]),
        new THREE.LineBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.7 }));
      line.scale.z = 3;
      line.visible = false;
      ray.add(line);
      // anchor: follows the grip, but is pulled back when the hand would go through a wall
      const anchor = new THREE.Group();
      grip.add(anchor);
      const c = { i, ray, grip, anchor, line, side: null, source: null, hand: null, blockedT: 0 };
      ray.addEventListener('connected', (e) => {
        c.source = e.data;
        c.side = e.data.handedness;
        if (!c.hand) {
          c.hand = makeHand(c.side);
          anchor.add(c.hand);
          if (c.side === 'right') {
            c.toolSlot = new THREE.Group();
            c.toolSlot.rotation.x = -0.6;
            c.toolSlot.position.set(0, 0.0, -0.02);
            anchor.add(c.toolSlot);
            this.game.refreshLocalTool();
          }
          this.game.refreshLocalGloves();
        }
      });
      ray.addEventListener('disconnected', () => { c.source = null; });
      eng.rig.add(ray, grip);
      this.ctrl.push(c);
    }
    // teleport marker
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 28), new THREE.MeshBasicMaterial({ color: 0x80ffb0, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    eng.scene.add(this.marker);
    this.arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new Array(24).fill(0).map(() => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0x80ffb0 }));
    this.arc.visible = false;
    this.arc.frustumCulled = false;
    eng.scene.add(this.arc);
    // comfort vignette
    const vg = new THREE.RingGeometry(0.16, 0.6, 40);
    this.vignette = new THREE.Mesh(vg, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false }));
    this.vignette.position.z = -0.2;
    this.vignette.renderOrder = 950;
    eng.camera.add(this.vignette);
  }

  get vr() {
    return this.engine.renderer.xr.isPresenting;
  }

  rightCtrl() {
    return this.ctrl.find((c) => c.side === 'right' && c.source);
  }

  leftCtrl() {
    return this.ctrl.find((c) => c.side === 'left' && c.source);
  }

  lock() {
    if (this.mobile) return; // phones have no mouse to lock: the touch controls drive the camera
    const c = this.engine.renderer.domElement;
    if (c.requestPointerLock) c.requestPointerLock();
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onKey(e, down) {
    const g = this.game;
    if (g.ui.isOpen && !this.vr) {
      if (down && g.ui.key(e)) { e.preventDefault(); g.ui.refresh(); return; }
      if (down && (e.code === 'Escape')) { g.ui.close(); return; }
      return;
    }
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
    if (!down || !g.started) return;
    if (e.code === 'KeyE') g.interact();
    if (e.code === 'KeyQ') g.cycleTool(1);
    if (e.code === 'KeyG') g.dropHeld();
    if (e.code === 'KeyF') g.useAbility();
    if (e.code === 'KeyM') g.toggleMic();
    if (e.code === 'KeyV') g.openMenu('voice', 'VOICE');
    if (e.code === 'KeyT') g.owner?.throwCarried();
    if (e.code === 'KeyO') g.owner?.toggleMenu();
    if (e.code === 'Space') { e.preventDefault(); g.owner?.jump(); }
    if (e.code === 'Tab') { e.preventDefault(); g.openMenu('players'); }
    if (/^Digit[1-9]$/.test(e.code)) g.selectToolIndex(Number(e.code.slice(5)) - 1);
  }

  // ---------- position helpers ----------
  // Player "feet" position (x,z) is the head position projected to the floor.
  getHead(out = this.headPos) {
    return this.engine.camera.getWorldPosition(out);
  }

  viewDir(out = new THREE.Vector3()) {
    return this.engine.camera.getWorldDirection(out);
  }

  setPosition(lv, x, z, yaw = null) {
    const eng = this.engine;
    const floor = LEVELS[lv].floor;
    if (this.vr) {
      const head = this.getHead(new THREE.Vector3());
      eng.rig.position.x += x - head.x;
      eng.rig.position.z += z - head.z;
      eng.rig.position.y = floor;
      if (yaw != null) {
        const camYaw = this.cameraYaw();
        this.rotateAroundHead(yaw - camYaw);
      }
    } else {
      eng.rig.position.set(x, floor, z);
      if (yaw != null) { this.yaw = yaw; this.pitch = 0; }
    }
  }

  cameraYaw() {
    const d = this.viewDir(_v);
    return Math.atan2(-d.x, -d.z);
  }

  cameraPitch() {
    const d = this.viewDir(_v);
    return Math.asin(Math.max(-1, Math.min(1, d.y)));
  }

  rotateAroundHead(angle) {
    const rig = this.engine.rig;
    const head = this.getHead(new THREE.Vector3());
    const off = rig.position.clone().sub(head);
    off.applyAxisAngle(UP, angle);
    rig.position.copy(head).add(off);
    rig.rotation.y += angle;
  }

  colliders() {
    const lvl = this.game.level;
    const boxes = lvl ? lvl.colliders : [];
    const extra = [];
    for (const d of DOORS) {
      if (d.lv !== this.game.lv) continue;
      const open = d.type !== 'portal' && this.game.doors[d.id];
      if (!open) extra.push(doorBox(d));
    }
    return boxes.concat(extra);
  }

  collide(x, z, r = PLAYER_R) {
    const boxes = this.colliders();
    for (let iter = 0; iter < 3; iter++) {
      for (const b of boxes) {
        const cx = Math.max(b.minX, Math.min(x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
        const dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          x = cx + (dx / d) * r;
          z = cz + (dz / d) * r;
        } else {
          const pushes = [[b.minX - r - x, 0], [b.maxX + r - x, 0], [0, b.minZ - r - z], [0, b.maxZ + r - z]];
          pushes.sort((p, q) => Math.abs(p[0] + p[1]) - Math.abs(q[0] + q[1]));
          x += pushes[0][0];
          z += pushes[0][1];
        }
      }
    }
    return [x, z];
  }

  // World position of a VR hand after wall clamping (use this instead of the raw grip).
  handPos(c, out = new THREE.Vector3()) {
    return c.anchor.getWorldPosition(out);
  }

  // Keep hands (and held tools) on this side of walls, windows, closed doors, floor and ceiling.
  // The test runs from the head to the hand, so reaching around a corner or over a counter still
  // works, but pushing a hand into a wall stops it at the surface like a real hand would.
  clampHands() {
    const g = this.game;
    const L = LEVELS[g.lv];
    if (!L) return;
    const head = this.getHead(new THREE.Vector3());
    for (const c of this.ctrl) {
      if (!c.source) continue;
      c.anchor.position.set(0, 0, 0);
      c.grip.updateWorldMatrix(true, false);
      const p = _v.setFromMatrixPosition(c.grip.matrixWorld);
      const pad = c.toolSlot && c.toolSlot.children.length ? 0.1 : 0.055;
      const f = reachFraction(g.lv, head.x, head.z, p.x, p.z, g.doors, pad);
      let x = p.x, y = p.y, z = p.z;
      if (f < 1) {
        const k = Math.max(0, f - 0.01);
        x = head.x + (p.x - head.x) * k;
        y = head.y + (p.y - head.y) * k;
        z = head.z + (p.z - head.z) * k;
      }
      y = Math.max(L.floor + 0.04, Math.min(L.ceil - 0.04, y));
      c.blockedT = f < 1 || y !== p.y ? Math.min(1, c.blockedT + 0.2) : Math.max(0, c.blockedT - 0.1);
      if (x !== p.x || y !== p.y || z !== p.z) {
        const local = c.grip.worldToLocal(new THREE.Vector3(x, y, z));
        c.anchor.position.copy(local);
      }
      c.anchor.updateMatrixWorld(true);
    }
  }

  // ---------- per-frame ----------
  update(dt) {
    const g = this.game;
    this.applyHeight();
    if (this.vr) this.clampHands();
    if (!g.started || g.frozen) { this.moving = 0; return; }
    if (this.carried) this.followCarry(dt);
    if (this.vr) { this.updateVR(dt); this.applyHeight(); this.clampHands(); } // again after the rig moved
    else this.updateDesktop(dt);
    this.vignette.material.opacity = this.vr && settings.vignette ? Math.min(0.85, Math.max(this.moving, this.turning) * 0.85) : 0;
    this.vignette.visible = this.vignette.material.opacity > 0.01;
  }

  // The rig sits on the floor, raised by Gorilla Movement (fy) and, in VR, by the Fredrick shape.
  applyHeight() {
    const L = LEVELS[this.game.lv];
    if (!L) return;
    if (!this.carried && !this.game.owner?.state.gorilla) this.fy = 0;
    this.engine.rig.position.y = L.floor + this.fy + (this.vr ? this.lift : 0);
  }

  // Being carried: glide to where the server says Fredrick is holding you (you can still look around).
  followCarry(dt) {
    const c = this.carried, rig = this.engine.rig;
    const k = 1 - Math.exp(-dt * 12);
    const head = this.getHead(new THREE.Vector3());
    rig.position.x += (c.x - head.x) * k;
    rig.position.z += (c.z - head.z) * k;
    this.fy += (c.fy - this.fy) * k;
    this.moving = 0;
  }

  updateDesktop(dt) {
    const g = this.game, eng = this.engine;
    const eye = 1.6 + this.lift;
    eng.camera.position.set(0, eye, 0);
    eng.rig.rotation.y = this.yaw;
    eng.camera.rotation.set(this.pitch, 0, 0);
    if (g.ui.isOpen || this.carried) { if (!this.carried) this.moving = 0; return; }
    let fx = 0, fz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) fx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) fx += 1;
    // touch joystick: analog, so a small push walks slowly
    let analog = 1;
    const tm = this.touchMove;
    if (tm && (tm.x || tm.y) && !fx && !fz) { fx = tm.x; fz = tm.y; analog = Math.min(1, Math.hypot(fx, fz)); }
    const len = Math.hypot(fx, fz);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || !!tm?.run;
    const gorilla = !!g.owner?.state.gorilla && g.owner.isOwner;
    const speed = (sprint ? 4.6 : settings.moveSpeed) * (gorilla ? 1.6 : 1) * (this.lift > 0 ? 1.15 : 1);
    let vx = 0, vz = 0;
    if (len > 0) {
      fx /= len; fz /= len;
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      const wx = fx * c + fz * s, wz = -fx * s + fz * c;
      vx = wx * speed * analog; vz = wz * speed * analog;
      this.moveBy(vx * dt, vz * dt);
      if (this.fy <= 0) this.bob += dt * speed * 2.2;
      eng.camera.position.y = eye + (this.fy <= 0 ? Math.sin(this.bob) * 0.035 : 0);
    }
    if (gorilla) g.owner.gorillaDesktop(dt, vx, vz);
    this.moving = len > 0 ? 1 : 0;
  }

  moveBy(dx, dz) {
    const rig = this.engine.rig;
    const head = this.vr ? this.getHead(new THREE.Vector3()) : rig.position;
    const ox = head.x, oz = head.z;
    let [nx, nz] = this.collide(ox + dx, oz + dz);
    if (!zoneAt(this.game.lv, nx, nz, 0.1)) { nx = ox; nz = oz; }
    rig.position.x += nx - ox;
    rig.position.z += nz - oz;
    const moved = Math.hypot(nx - ox, nz - oz);
    if (this.fy <= 0) this.stepDist += moved;
    if (this.stepDist > 0.75) { this.stepDist = 0; this.game.footstep(); }
  }

  updateVR(dt) {
    const g = this.game, eng = this.engine;
    const left = this.leftCtrl(), right = this.rightCtrl();
    const gp = (c) => c?.source?.gamepad;
    const btn = (c, i) => !!gp(c)?.buttons[i]?.pressed;
    const val = (c, i) => gp(c)?.buttons[i]?.value || 0;
    const axes = (c) => { const a = gp(c)?.axes || []; return [a[2] ?? a[0] ?? 0, a[3] ?? a[1] ?? 0]; };
    const edge = (c, i) => {
      if (!c) return false;
      const now = btn(c, i), prev = this.prevButtons[c.i][i];
      this.prevButtons[c.i][i] = now;
      return now && !prev;
    };
    const release = (c, i) => {
      if (!c) return false;
      const key = 'r' + i;
      const now = btn(c, i), prev = this.prevButtons[c.i][key];
      this.prevButtons[c.i][key] = now;
      return !now && prev;
    };
    // hands animation + hand speed (for the kick hammer swing)
    // Touch sensors: the thumb lifts off the buttons and the index points when they are not touched.
    // Some controllers never report touch, so only use it once a touch has actually been seen.
    const touched = (c, i) => !!gp(c)?.buttons[i]?.touched;
    for (const c of [left, right]) {
      if (!c?.hand) continue;
      const thumbTouch = touched(c, 3) || touched(c, 4) || touched(c, 5) || touched(c, 6);
      const indexTouch = touched(c, 0);
      if ((thumbTouch && !btn(c, 3) && !btn(c, 4) && !btn(c, 5)) || (indexTouch && !btn(c, 0))) this.touchSeen = true;
      c.curl = [val(c, 1), val(c, 0)];
      c.hand.userData.setCurl(c.curl[0], c.curl[1], this.touchSeen ? { thumbDown: thumbTouch || val(c, 1) > 0.5, point: !indexTouch && val(c, 0) < 0.05 } : {});
      const p = this.handPos(c);
      this.handVel[c.i] = p.distanceTo(this.lastHandPos[c.i]) / Math.max(dt, 1e-3);
      this.lastHandPos[c.i].copy(p);
    }

    // OWNER menu: right thumbstick click toggles it; the right ray + trigger works its buttons
    if (edge(right, 3)) g.owner?.toggleMenu();
    if (g.owner?.menuOpen && right && !g.ui.isOpen) {
      const hit = g.owner.menuRayHit(right.ray);
      if (hit) {
        right.line.visible = true;
        g.owner.vrPointer(right, edge(right, 0));
      } else right.line.scale.z = 3;
    }

    // UI pointer
    const uiOpen = g.ui.isOpen;
    for (const c of this.ctrl) c.line.visible = !!c.source && (uiOpen || c.side === 'right');
    if (uiOpen) {
      const ptr = right || left;
      if (ptr) {
        const hit = g.uiRayHit(ptr.ray);
        ptr.line.scale.z = hit ? hit.distance : 2;
        if (hit) g.ui.pointerMove(hit.uv.x * 1280, (1 - hit.uv.y) * 800);
        if (edge(ptr, 0) && hit) g.ui.click(hit.uv.x * 1280, (1 - hit.uv.y) * 800);
        const [, ay] = axes(ptr);
        if (Math.abs(ay) > 0.5 && hit) g.ui.wheel(hit.uv.x * 1280, (1 - hit.uv.y) * 800, ay * 20);
      }
      if (edge(left, 4) || edge(left, 5)) g.ui.close();
      this.moving = 0;
      return;
    }

    // locomotion: left stick
    const [lx, ly] = axes(left);
    const dead = 0.15;
    if (Math.hypot(lx, ly) > dead && settings.locomotion === 'smooth' && !this.carried) {
      const d = this.viewDir(new THREE.Vector3());
      d.y = 0;
      d.normalize();
      const r = new THREE.Vector3().crossVectors(d, UP);
      const sp = settings.moveSpeed * (btn(left, 3) ? 1.45 : 1);
      this.moveBy((d.x * -ly + r.x * lx) * sp * dt, (d.z * -ly + r.z * lx) * sp * dt);
      this.moving = Math.min(1, Math.hypot(lx, ly));
    } else this.moving = 0;

    // turning / teleport: right stick
    const [rx, ry] = axes(right);
    this.turning = 0;
    if (settings.locomotion === 'teleport' && ry < -0.6 && !this.carried) {
      this.aimTeleport(right);
    } else if (this.teleportAim) {
      this.finishTeleport();
    } else if (settings.turning === 'snap') {
      if (Math.abs(rx) > 0.7 && this.snapReady) {
        this.snapReady = false;
        this.rotateAroundHead(-Math.sign(rx) * (settings.snapAngle * Math.PI) / 180);
      } else if (Math.abs(rx) < 0.3) this.snapReady = true;
    } else if (Math.abs(rx) > dead) {
      this.rotateAroundHead(-rx * ((settings.turnSpeed * Math.PI) / 180) * dt);
      this.turning = Math.abs(rx);
    }
    // teleport locomotion also lets the left stick move slowly for small adjustments
    if (settings.locomotion === 'teleport' && Math.hypot(lx, ly) > 0.6 && !this.carried) {
      const d = this.viewDir(new THREE.Vector3()); d.y = 0; d.normalize();
      const r = new THREE.Vector3().crossVectors(d, UP);
      this.moveBy((d.x * -ly + r.x * lx) * 1.2 * dt, (d.z * -ly + r.z * lx) * 1.2 * dt);
    }

    // Owner: Gorilla Movement (push off the floor and walls with your hands)
    if (g.owner?.state.gorilla && g.owner.isOwner && !this.carried) g.owner.gorillaVR(dt, [left, right]);

    // keep the head out of walls when walking around the play space physically
    const head = this.getHead(new THREE.Vector3());
    const [cx, cz] = this.collide(head.x, head.z, 0.22);
    eng.rig.position.x += cx - head.x;
    eng.rig.position.z += cz - head.z;

    // buttons
    if (edge(right, 0)) g.vrTrigger(right);
    if (edge(left, 0)) g.vrTrigger(left);
    if (edge(right, 1)) g.vrGrab(right);
    if (release(right, 1)) g.vrRelease(right);
    if (edge(left, 1)) g.vrGrab(left);
    if (release(left, 1)) g.vrRelease(left);
    if (edge(right, 4)) g.cycleTool(1);
    if (edge(right, 5)) g.useAbility();
    if (edge(left, 4) || edge(left, 5)) g.openMenu();
    if (edge(left, 3)) g.toggleMic();
    // physical hammer swing
    if (right && this.handVel[right.i] > 2.6) g.vrSwing(right);
    // Owner: claws (either hand) and melee weapons (right hand)
    if (g.owner?.isOwner && (g.owner.state.shape || g.owner.state.weapon)) {
      for (const c of [left, right]) if (c && this.handVel[c.i] > 2.3) g.owner.onSwing(c);
    }
  }

  aimTeleport(c) {
    if (!c) return;
    const origin = c.ray.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.ray.getWorldQuaternion(_q));
    const floor = LEVELS[this.game.lv].floor;
    const pts = [];
    const v = dir.clone().multiplyScalar(7);
    const p = origin.clone();
    let hit = null;
    for (let i = 0; i < 24; i++) {
      pts.push(p.clone());
      const next = p.clone().addScaledVector(v, 0.06);
      v.y -= 9.8 * 0.06;
      if (next.y <= floor) {
        const t = (p.y - floor) / (p.y - next.y);
        hit = p.clone().lerp(next, t);
        pts.push(hit.clone());
        break;
      }
      p.copy(next);
    }
    while (pts.length < 24) pts.push(pts[pts.length - 1].clone());
    this.arc.geometry.setFromPoints(pts.slice(0, 24));
    this.arc.visible = true;
    const head = this.getHead(new THREE.Vector3());
    let valid = false;
    if (hit) {
      const [cx, cz] = this.collide(hit.x, hit.z);
      const close = Math.hypot(cx - hit.x, cz - hit.z) < 0.05;
      valid = close && Math.hypot(hit.x - head.x, hit.z - head.z) < 9 && !!zoneAt(this.game.lv, hit.x, hit.z, 0) &&
        !blocked(this.game.lv, head.x, head.z, hit.x, hit.z, this.game.doors, { pad: 0.05 });
    }
    this.marker.visible = !!hit;
    if (hit) this.marker.position.set(hit.x, floor + 0.02, hit.z);
    this.marker.material.color.set(valid ? 0x80ffb0 : 0xff5040);
    this.arc.material.color.set(valid ? 0x80ffb0 : 0xff5040);
    this.teleportAim = valid ? hit : { invalid: true };
  }

  finishTeleport() {
    const t = this.teleportAim;
    this.teleportAim = null;
    this.marker.visible = false;
    this.arc.visible = false;
    if (!t || t.invalid) return;
    const head = this.getHead(new THREE.Vector3());
    this.engine.rig.position.x += t.x - head.x;
    this.engine.rig.position.z += t.z - head.z;
    this.game.fade(0.15);
    this.game.sendPose(true);
  }

  // Ray-based selection used by both desktop (camera) and VR (controller).
  findTarget(origin, dir, { maxAngle = 30, players = false, range = 3.2 } = {}) {
    const g = this.game;
    const floor = LEVELS[g.lv].floor;
    const head = this.getHead(new THREE.Vector3());
    let best = null, bestScore = Infinity;
    const consider = (t, px, py, pz, r) => {
      const flat = Math.hypot(px - head.x, pz - head.z);
      if (flat > r + 0.45) return;
      _v.set(px - origin.x, py - origin.y, pz - origin.z);
      const dist = _v.length();
      const ang = dist < 0.01 ? 0 : (_v.angleTo(dir) * 180) / Math.PI;
      if (ang > maxAngle && dist > 0.9) return;
      if (blocked(g.lv, head.x, head.z, px, pz, g.doors, { opaque: true, pad: -0.15 }) && dist > 1.2) return;
      const score = ang + dist * 3;
      if (score < bestScore) { bestScore = score; best = t; }
    };
    if (players) {
      for (const [id, av] of g.avatars) {
        if (av.lv !== g.lv) continue;
        consider({ type: 'player', id, label: av.info.name }, av.cur.x, floor + av.cur.hh - 0.4, av.cur.z, range);
      }
      return best;
    }
    for (const it of g.interactables()) consider({ type: 'interact', it, label: it.label }, it.x, floor + it.y, it.z, it.r);
    for (const pr of Object.values(g.props)) {
      if (pr.lv !== g.lv || pr.holder != null) continue;
      consider({ type: 'grab', id: pr.id, label: 'Pick up ' + pr.type.replace('_', ' ') }, pr.x, floor + pr.y + 0.1, pr.z, 2.2);
    }
    return best;
  }
}
