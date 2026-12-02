// Set dressing for the Owner's secret annex behind the staff room: the face scanner, the console,
// matrix wall screens, server racks, specimen tubes holding tiny Fredrick and Gary, and a roof.
import * as THREE from 'three';
import { colorMat, glowMat } from '../textures.js';
import { sharedRain } from '../matrix.js';
import { buildFredrick, animateFredrick } from '../fredrick.js';
import { buildGary } from '../characters.js';

// ---------------------------------------------------------------- face scanner screen
// The screen runs a fake "biometric lookup" that ends in the player ID the server sent back.
export class ScannerScreen {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 320;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mode = 'idle';
    this.t = 0;
    this.acc = 0;
    this.lines = [];
    this.result = null;
    this.draw();
  }

  start(res) {
    this.mode = 'scan';
    this.t = 0;
    this.result = res;
    const hex = () => Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
    this.lines = [
      '> init biometric.scan()',
      '> capture face mesh ......',
      `> landmarks: 468  hash ${hex()}`,
      `> SELECT id, role FROM players`,
      `>   WHERE face = '${hex()}${hex()}'`,
      `> match: player id = ${res.id}`,
      `> role = ${res.role}`,
      res.ok ? '> id == 0 ... TRUE' : '> id == 0 ... FALSE',
    ];
  }

  update(dt) {
    this.t += dt;
    this.acc += dt;
    if (this.mode === 'scan' && this.t > 2.4) { this.mode = 'result'; this.t = 0; }
    else if (this.mode === 'result' && this.t > 4) { this.mode = 'idle'; this.t = 0; }
    if (this.acc < 1 / 20) return;
    this.acc = 0;
    this.draw();
  }

  get scanning() {
    return this.mode === 'scan';
  }

  draw() {
    const { ctx } = this;
    const w = 256, h = 320, t = this.t;
    ctx.fillStyle = '#020604';
    ctx.fillRect(0, 0, w, h);
    // faint grid
    ctx.strokeStyle = 'rgba(48,255,112,0.07)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 16) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.textAlign = 'center';
    const green = '#30ff70';
    const res = this.result;
    const bad = this.mode === 'result' && res && !res.ok;
    const col = bad ? '#ff3a30' : green;
    // face outline
    ctx.save();
    ctx.translate(w / 2, 118);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.globalAlpha = this.mode === 'idle' ? 0.45 + Math.sin(this.t * 3) * 0.2 : 0.95;
    ctx.beginPath(); ctx.ellipse(0, 0, 52, 68, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-20, -12, 10, 5, 0, 0, Math.PI * 2); ctx.ellipse(20, -12, 10, 5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(-6, 16); ctx.lineTo(6, 16); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 30, 16, 0.2, Math.PI - 0.2); ctx.stroke();
    // corner brackets
    ctx.globalAlpha = 1;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(sx * 72, sy * 62); ctx.lineTo(sx * 72, sy * 84); ctx.lineTo(sx * 50, sy * 84);
      ctx.stroke();
    }
    if (this.mode === 'scan') {
      // mesh dots + sweeping scan line
      for (let i = 0; i < 40; i++) {
        const a = i * 2.39996, r = Math.sqrt(i / 40);
        ctx.fillStyle = `rgba(48,255,112,${0.3 + Math.random() * 0.6})`;
        ctx.fillRect(Math.cos(a) * r * 48 - 1, Math.sin(a) * r * 62 - 1, 3, 3);
      }
      const sy = Math.sin(t * 5) * 70;
      const g = ctx.createLinearGradient(0, sy - 10, 0, sy + 10);
      g.addColorStop(0, 'rgba(48,255,112,0)'); g.addColorStop(0.5, 'rgba(160,255,190,0.95)'); g.addColorStop(1, 'rgba(48,255,112,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-80, sy - 10, 160, 20);
    }
    ctx.restore();
    ctx.font = 'bold 15px "Courier New", monospace';
    if (this.mode === 'idle') {
      ctx.fillStyle = green;
      ctx.fillText('FACE  ID', w / 2, 24);
      ctx.font = '13px "Courier New", monospace';
      ctx.fillStyle = 'rgba(48,255,112,0.8)';
      ctx.fillText('STAND ON THE RING', w / 2, 226);
      ctx.fillText('PRESS TO SCAN', w / 2, 244);
      ctx.fillText(Math.sin(this.t * 4) > 0 ? '_' : ' ', w / 2, 266);
    } else {
      ctx.fillStyle = col;
      ctx.fillText(this.mode === 'scan' ? 'SCANNING...' : 'LOOKUP COMPLETE', w / 2, 24);
      ctx.textAlign = 'left';
      ctx.font = '11px "Courier New", monospace';
      const shown = this.mode === 'scan' ? Math.min(this.lines.length, Math.floor(t / 0.3) + 1) : this.lines.length;
      for (let i = 0; i < shown; i++) {
        ctx.fillStyle = i === shown - 1 && this.mode === 'scan' ? '#c8ffd8' : 'rgba(48,255,112,0.85)';
        if (this.mode === 'result' && i >= 5) ctx.fillStyle = col;
        ctx.fillText(this.lines[i], 8, 212 + i * 13 - (this.mode === 'result' ? 0 : 0));
      }
      if (this.mode === 'result') {
        ctx.fillStyle = bad ? 'rgba(80,0,0,0.85)' : 'rgba(0,50,20,0.85)';
        ctx.fillRect(10, 52, w - 20, 40);
        ctx.textAlign = 'center';
        ctx.font = 'bold 22px "Courier New", monospace';
        ctx.fillStyle = bad ? '#ff5040' : '#80ffb0';
        ctx.fillText(bad ? 'ACCESS DENIED' : 'ACCESS GRANTED', w / 2, 80);
        ctx.font = 'bold 14px "Courier New", monospace';
        ctx.fillStyle = bad ? '#ff8070' : '#3a8cff';
        ctx.fillText(bad ? `ID ${res.id} NOT AUTHORIZED` : 'WELCOME, OWNER', w / 2, 200);
      }
    }
    // scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    this.tex.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- shared materials
const screenMat = (tex) => { const m = new THREE.MeshBasicMaterial({ map: tex }); m.toneMapped = false; return m; };

function rackTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 448;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#07090a';
    ctx.fillRect(0, 0, 128, 448);
    for (let u = 0; u < 14; u++) {
      const y = 6 + u * 31;
      ctx.fillStyle = '#121618';
      ctx.fillRect(6, y, 116, 26);
      ctx.fillStyle = '#1c2226';
      for (let v = 0; v < 8; v++) ctx.fillRect(48 + v * 9, y + 6, 6, 14);
      for (let k = 0; k < 4; k++) {
        const on = Math.random() < 0.6;
        ctx.fillStyle = on ? (k === 3 ? '#3a8cff' : '#30ff70') : '#0a1a10';
        ctx.fillRect(12 + k * 8, y + 10, 5, 5);
      }
    }
    tex.needsUpdate = true;
  };
  draw();
  return { tex, draw };
}
let rack = null;

// a frozen pose for the specimens, baked into the static batch so they cost almost nothing
function bakeModel(pb, model, x, y, z, s, ry = 0) {
  model.root.position.set(0, 0, 0);
  model.root.scale.setScalar(s);
  model.root.updateMatrixWorld(true);
  const base = pb.local(x, y, z, 0, ry, 0);
  const visible = (o) => { while (o) { if (!o.visible) return false; o = o.parent; } return true; };
  model.root.traverse((o) => {
    if (!o.isMesh || !visible(o)) return;
    pb.batch.add(o.geometry.clone(), o.material, new THREE.Matrix4().multiplyMatrices(base, o.matrixWorld));
  });
}

export const OWNER_PROPS = {
  face_scanner(b, p, ctx) {
    const y = 1.55;
    // housing, glowing ring, camera lens and the screen (front = +Z, facing the staff room)
    b.box('black_glass', 0.36, 0.52, 0.06, 0, y, 0.03);
    b.box('metal_dark', 0.4, 0.56, 0.03, 0, y, 0.005);
    b.box('staff_glow', 0.38, 0.012, 0.02, 0, y + 0.28, 0.06);
    b.box('staff_glow', 0.38, 0.012, 0.02, 0, y - 0.28, 0.06);
    b.cyl('black', 0.035, 0.035, 0.03, 0, y + 0.21, 0.07, 14, Math.PI / 2);
    b.cyl('screen_glow', 0.018, 0.018, 0.032, 0, y + 0.21, 0.072, 12, Math.PI / 2);
    b.torus('staff_glow', 0.045, 0.006, 0, y + 0.21, 0.082);
    const scr = new ScannerScreen();
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.338), screenMat(scr.tex));
    b.mesh(screen, 0, y - 0.03, 0.062);
    // the floor ring where you stand
    b.geo(new THREE.RingGeometry(0.32, 0.36, 40), 'staff_glow', 0, 0.006, 0.62, -Math.PI / 2);
    b.geo(new THREE.RingGeometry(0.2, 0.215, 40), 'staff_glow', 0, 0.006, 0.62, -Math.PI / 2);
    // the laser fan that sweeps over your face while it scans
    const fanGeo = new THREE.BufferGeometry();
    fanGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.32, 0.0, 0.62, 0.32, 0.0, 0.62], 3));
    const fan = new THREE.Mesh(fanGeo, new THREE.MeshBasicMaterial({ color: 0x30ff70, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    const fanHolder = new THREE.Group();
    fanHolder.add(fan);
    fanHolder.visible = false;
    b.mesh(fanHolder, 0, y + 0.21, 0.08);
    ctx.ownerRef('scanner', { screen: scr, fan: fanHolder });
  },

  owner_exit_panel(b, p, ctx) {
    const y = 1.2;
    b.box('black_glass', 0.22, 0.3, 0.04, 0, y, 0.02);
    b.box('owner_glow', 0.24, 0.01, 0.02, 0, y + 0.16, 0.03);
    b.box('owner_glow', 0.24, 0.01, 0.02, 0, y - 0.16, 0.03);
    const tex = new THREE.CanvasTexture((() => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 160;
      const x = c.getContext('2d');
      x.fillStyle = '#02040a'; x.fillRect(0, 0, 128, 160);
      x.strokeStyle = '#3a8cff'; x.lineWidth = 4;
      x.beginPath(); x.arc(64, 70, 34, 0, Math.PI * 2); x.stroke();
      x.font = 'bold 18px "Courier New", monospace'; x.fillStyle = '#80b8ff'; x.textAlign = 'center';
      x.fillText('OPEN', 64, 77); x.font = '12px "Courier New", monospace'; x.fillText('PANEL', 64, 138);
      return c;
    })());
    tex.colorSpace = THREE.SRGBColorSpace;
    b.mesh(new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.225), screenMat(tex)), 0, y, 0.042);
  },

  matrix_wall(b, p, ctx) {
    // a huge screen set into the wall, showing falling binary
    b.box('black', 3.3, 2.5, 0.06, 0, 1.95, 0.03);
    b.box('owner_glow', 3.3, 0.025, 0.03, 0, 3.21, 0.05);
    b.box('owner_glow', 3.3, 0.025, 0.03, 0, 0.69, 0.05);
    const rain = sharedRain();
    b.mesh(new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.34), screenMat(rain.texture)), 0, 1.95, 0.065);
    ctx.ownerRef('rain', rain);
  },

  server_rack(b, p, ctx) {
    b.shadow = true;
    b.box('black', 0.62, 2.2, 0.62, 0, 1.1, 0);
    b.box('metal_dark', 0.64, 0.05, 0.64, 0, 2.22, 0);
    if (!rack) rack = rackTexture();
    b.mesh(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.75), screenMat(rack.tex)), 0, 1.1, 0.315);
    b.box('owner_glow', 0.02, 2.1, 0.02, -0.3, 1.1, 0.315);
    b.box('owner_glow', 0.02, 2.1, 0.02, 0.3, 1.1, 0.315);
    ctx.ownerRef('rack', rack);
  },

  specimen_tube(b, p) {
    // metal base and cap, glowing liquid, a tiny monster floating inside
    b.shadow = true;
    b.cyl('metal_dark', 0.44, 0.48, 0.3, 0, 0.15, 0, 20);
    b.cyl('metal_dark', 0.44, 0.44, 0.22, 0, 2.55, 0, 20);
    b.torus('matrix_glow', 0.42, 0.015, 0, 0.31, 0, Math.PI / 2);
    b.torus('matrix_glow', 0.42, 0.015, 0, 2.43, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) b.cyl('steel', 0.015, 0.015, 0.5, Math.cos(i * 2.1) * 0.3, 2.9, Math.sin(i * 2.1) * 0.3, 6);
    b.shadow = false;
    if (p.monster === 'gary') {
      const g = buildGary();
      bakeModel(b, g, 0, 0.95, 0, 1.9, Math.PI);
    } else {
      const f = buildFredrick();
      animateFredrick(f, 'stare', 0, 0.016, 1.2, null);
      bakeModel(b, f, 0, 0.42, 0, 0.82, Math.PI);
    }
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 2.1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x18ff70, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    liquid.material.toneMapped = false;
    b.mesh(liquid, 0, 1.37, 0);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 2.12, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8fff0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.18, depthWrite: false }));
    b.mesh(glass, 0, 1.37, 0);
    const label = new THREE.CanvasTexture((() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#020604'; x.fillRect(0, 0, 256, 64);
      x.font = 'bold 26px "Courier New", monospace'; x.fillStyle = '#30ff70'; x.textAlign = 'center';
      x.fillText(p.monster === 'gary' ? 'SPECIMEN K-01' : 'SPECIMEN F-87', 128, 42);
      return c;
    })());
    label.colorSpace = THREE.SRGBColorSpace;
    b.mesh(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.1), screenMat(label)), 0, 0.17, 0.485);
  },

  owner_console(b, p, ctx) {
    b.shadow = true;
    // curved black desk
    b.box('black_glass', 1.9, 0.08, 0.75, 0, 0.92, 0.0);
    b.box('black', 1.8, 0.86, 0.6, 0, 0.45, -0.05);
    b.box('owner_glow', 1.92, 0.02, 0.02, 0, 0.88, 0.37);
    b.box('owner_glow', 1.8, 0.02, 0.02, 0, 0.05, 0.25);
    // keyboard with glowing keys
    b.box('black', 0.7, 0.03, 0.22, 0, 0.975, 0.18);
    for (let r2 = 0; r2 < 4; r2++) b.box('matrix_glow', 0.64 - r2 * 0.04, 0.006, 0.03, 0, 0.994, 0.1 + r2 * 0.05);
    b.shadow = false;
    // three monitors
    const rain = sharedRain();
    for (const [x, ry] of [[-0.62, 0.35], [0, 0], [0.62, -0.35]]) {
      b.box('black', 0.56, 0.36, 0.03, x, 1.32, -0.18, -0.08, ry, 0);
      b.box('metal_dark', 0.04, 0.3, 0.04, x, 1.08, -0.2);
      b.mesh(new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.32), screenMat(rain.texture)), x + Math.sin(ry) * 0.017, 1.32, -0.18 + Math.cos(ry) * 0.017, -0.08, ry, 0);
    }
    // the hologram: a spinning blue ring and "OWNER" floating above the desk
    const holo = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.006, 6, 48), glowMat(0x3a8cff, 2.6));
    ring.rotation.x = Math.PI / 2;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.004, 6, 40), glowMat(0x30ff70, 2.2));
    ring2.rotation.x = Math.PI / 2;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.05, 0.5, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x3a8cff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    beam.position.y = 0.25;
    const word = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.11), new THREE.MeshBasicMaterial({ map: (() => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const x = c.getContext('2d');
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 96px "Courier New", monospace';
      for (const [blur, a] of [[24, 0.6], [6, 1]]) { x.shadowColor = '#3a8cff'; x.shadowBlur = blur; x.globalAlpha = a; x.fillStyle = a < 1 ? '#3a8cff' : '#cfe2ff'; x.fillText('OWNER', 256, 66); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    word.material.toneMapped = false;
    word.position.y = 0.55;
    holo.add(ring, ring2, beam, word);
    b.mesh(holo, 0, 0.97, 0.08);
    ctx.anim((dt, t) => { ring.rotation.z += dt * 0.8; ring2.rotation.z -= dt * 1.4; word.rotation.y = Math.sin(t * 0.6) * 0.5; word.position.y = 0.55 + Math.sin(t * 1.7) * 0.02; });
    ctx.ownerRef('console', { holo });
  },

  annex_roof(b) {
    // looks like a dull concrete utility box from the yard: flat roof, a vent and an AC unit
    b.shadow = true;
    b.box('concrete_dark', 5.4, 0.26, 4.5, 0, 4.13, 0.15);
    b.box('concrete', 5.5, 0.3, 0.12, 0, 4.4, 2.36);
    b.box('concrete', 0.12, 0.3, 4.5, -2.7, 4.4, 0.15);
    b.box('concrete', 0.12, 0.3, 4.5, 2.7, 4.4, 0.15);
    b.box('metal', 1.1, 0.7, 0.8, 1.2, 4.6, 1.0);
    b.cyl('iron', 0.28, 0.28, 0.04, 1.2, 4.97, 1.0, 16);
    b.cyl('rust', 0.12, 0.12, 0.6, -1.4, 4.55, 1.4, 10);
    b.cyl('rust', 0.17, 0.17, 0.08, -1.4, 4.88, 1.4, 10);
  },
};

// The rain and rack textures animate a few times per second while you are near the annex.
export function updateOwnerProps(refs, dt, t, near) {
  if (!refs || !near) return;
  if (refs.rain) refs.rain.update(dt);
  if (refs.rack) {
    refs.rackT = (refs.rackT || 0) + dt;
    if (refs.rackT > 0.25) { refs.rackT = 0; refs.rack.draw(); }
  }
}
