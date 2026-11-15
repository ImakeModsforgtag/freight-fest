// Renderer, camera rig, WebXR, fog and the dynamic light pool.
import * as THREE from 'three';
import { LIGHTS, LEVELS } from '/shared/world.js';
import { settings } from './settings.js';

export class Engine {
  constructor(container) {
    const q = settings.quality;
    this.quality = q;
    const renderer = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance', stencil: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'high' ? 1.75 : q === 'medium' ? 1.25 : 1));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1 * (settings.brightness || 1);
    renderer.shadowMap.enabled = q === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    if (renderer.xr.setFoveation) renderer.xr.setFoveation(q === 'low' ? 1 : 0.6);
    renderer.xr.setFramebufferScaleFactor(q === 'low' ? 0.85 : 1);
    renderer.domElement.className = 'three';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07080a);
    this.scene.fog = new THREE.FogExp2(0x0a0b0d, 0.05);
    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 170);
    this.camera.position.set(0, 1.6, 0);
    this.rig.add(this.camera);

    this.hemi = new THREE.HemisphereLight(0x8a96a8, 0x2a2018, 0.4);
    this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x8a9ccc, 0);
    this.moon.position.set(-25, 45, 70);
    this.moon.target.position.set(0, 0, 40);
    this.scene.add(this.moon, this.moon.target);
    if (q === 'high') {
      this.moon.castShadow = true;
      this.moon.shadow.mapSize.set(1024, 1024);
      const c = this.moon.shadow.camera;
      c.left = -45; c.right = 45; c.top = 45; c.bottom = -45; c.near = 10; c.far = 140;
      this.moon.shadow.bias = -0.0008;
    }

    const N = q === 'low' ? 4 : q === 'medium' ? 6 : 8;
    this.pool = [];
    for (let i = 0; i < N; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 8, 2);
      this.scene.add(l);
      this.pool.push({ light: l, fixture: null });
    }
    this.flash = new THREE.SpotLight(0xfff1d6, 0, 28, 0.42, 0.55, 1.4);
    if (q === 'high') {
      this.flash.castShadow = true;
      this.flash.shadow.mapSize.set(512, 512);
      this.flash.shadow.bias = -0.0015;
    }
    this.scene.add(this.flash, this.flash.target);
    this.handLight = new THREE.PointLight(0xffb060, 0, 7, 2);
    this.scene.add(this.handLight);

    this.lightTimer = 0;
    this.outage = 0; // 0 = lights on, 1 = full blackout
    this.flicker = 0;
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    if (this.renderer.xr.isPresenting) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  setBrightness(b) {
    this.renderer.toneMappingExposure = 1.1 * b;
  }

  // Fog/ambient per area. hour: 0..24 server time for day/night tint outdoors.
  setArea(lv, outdoor, hour) {
    const night = hour >= 19.5 || hour < 7;
    if (lv === 'surface' && outdoor) {
      this.scene.fog.color.set(night ? 0x0c0f16 : 0x2a2c2e);
      this.scene.fog.density = night ? 0.028 : 0.022;
      this.scene.background.set(night ? 0x080b14 : 0x24262a);
      this.hemi.intensity = night ? 0.62 : 1.0;
      this.hemi.color.set(night ? 0x7a8ab8 : 0xa8acb0);
      this.moon.intensity = night ? 1.5 : 1.5;
      this.moon.color.set(night ? 0x8a9ccc : 0xc8c4b8);
    } else if (lv === 'surface') {
      this.scene.fog.color.set(0x0b0a09);
      this.scene.fog.density = 0.045;
      this.scene.background.set(night ? 0x06080e : 0x1c1e20);
      this.hemi.intensity = 0.36;
      this.hemi.color.set(0x8a8070);
      this.moon.intensity = night ? 0.25 : 0.55;
    } else {
      this.scene.fog.color.set(lv === 'bunker' ? 0x080a0a : 0x0a0908);
      this.scene.fog.density = 0.06;
      this.scene.background.set(0x000000);
      this.hemi.intensity = 0.26;
      this.hemi.color.set(0x80786a);
      this.moon.intensity = 0;
    }
  }

  updateLights(dt, t, lv, pos) {
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.3;
      const floor = LEVELS[lv].floor;
      const near = LIGHTS.filter((f) => f.lv === lv)
        .map((f) => ({ f, d: Math.hypot(f.x - pos.x, (f.y - (pos.y - floor)) * 0.5, f.z - pos.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.pool.length);
      this.pool.forEach((p, i) => {
        const f = near[i]?.f || null;
        p.fixture = f;
        if (f) {
          // keep bulbs a little below the ceiling so they light the room instead of burning a hotspot into it
          p.light.position.set(f.x, Math.min(f.y, LEVELS[lv].ceil - 1.05), f.z);
          p.light.color.setHex(f.color);
          p.light.distance = f.range * 1.6;
          p.phase = (f.x * 13.1 + f.z * 7.7) % 100;
        }
      });
    }
    const on = 1 - this.outage;
    for (const p of this.pool) {
      const f = p.fixture;
      if (!f) { p.light.intensity = 0; continue; }
      let k = 1;
      const fl = Math.min(1, f.flicker + this.flicker);
      if (fl > 0) {
        const n = Math.sin(t * 23 + p.phase) * Math.sin(t * 7.3 + p.phase * 2) + Math.sin(t * 61 + p.phase);
        k = 1 - fl * 0.35 * (n * 0.5 + 0.5);
        if (fl > 0.5 && Math.sin(t * 2.1 + p.phase) > 0.93) k *= 0.15;
      }
      // Fire keeps burning during a power outage.
      const powered = f.color === 0xff7a2a || f.color === 0xff8a3a ? 1 : on;
      p.light.intensity = f.intensity * 5.5 * k * powered;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
