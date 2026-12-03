// Fully procedural audio (no sound files). Sounds are synthesized into AudioBuffers on first
// use and played through Three.js positional audio so they come from the right place in VR.
import * as THREE from 'three';
import { settings } from './settings.js';

const SUBTITLES = {
  creak: 'Floorboards creak', knock: 'Knocking at the front door', growl: 'A deep growl', breath: 'Heavy breathing',
  gary_giggle: 'A muffled giggle', gary_shuffle: 'Something soft shuffles nearby', watcher_steps: 'Footsteps behind you',
  boiler_bang: 'The boiler bangs', scream: 'A horrible scream', hoof: 'Hooves on dirt', power_down: 'The power cuts out',
  music_box: 'A music box starts playing', door_rattle: 'The door rattles', denied: 'ACCESS DENIED buzzer',
  swing_creak: 'A rusty swing creaks', watcher_drone: 'A low hum', distant: 'Something moves in the distance',
  explosion: 'A huge explosion',
};

function noise() { return Math.random() * 2 - 1; }

export class AudioSystem {
  constructor(camera, scene) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.scene = scene;
    this.ctx = this.listener.context;
    this.buffers = new Map();
    this.loops = {};
    this.onSubtitle = () => {};
    this.applyVolumes();
  }

  async resume() {
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
  }

  applyVolumes() {
    this.listener.setMasterVolume(settings.master);
    for (const l of Object.values(this.loops)) if (l.sound) l.sound.setVolume(l.base * (settings.muteGame ? 0 : l.cat === 'music' ? settings.music : settings.sfx));
  }

  gen(name) {
    const sr = this.ctx.sampleRate;
    const mk = (sec, fn, ch = 1) => {
      const len = Math.floor(sec * sr);
      const b = this.ctx.createBuffer(ch, len, sr);
      for (let c = 0; c < ch; c++) {
        const d = b.getChannelData(c);
        let state = { lp: 0, lp2: 0, hp: 0, ph: 0, ph2: 0 };
        for (let i = 0; i < len; i++) d[i] = fn(i / sr, i, state, c, sec);
        // fade edges to avoid clicks
        const f = Math.min(len, 64);
        for (let i = 0; i < f; i++) { d[i] *= i / f; d[len - 1 - i] *= i / f; }
      }
      return b;
    };
    const lp = (st, x, a, key = 'lp') => (st[key] += (x - st[key]) * a);
    const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
    switch (name) {
      case 'step_wood': return mk(0.16, (t, i, s) => lp(s, noise(), 0.12) * env(t, 0.004, 0.03) * 1.8 + Math.sin(t * 2 * Math.PI * 90) * env(t, 0.002, 0.04) * 0.5);
      case 'step_grass': return mk(0.2, (t, i, s) => (noise() - lp(s, noise(), 0.3)) * env(t, 0.01, 0.06) * 0.5);
      case 'step_concrete': return mk(0.12, (t, i, s) => lp(s, noise(), 0.35) * env(t, 0.002, 0.02) * 1.4);
      case 'hoof': return mk(0.25, (t, i, s) => (lp(s, noise(), 0.08) * 2 + Math.sin(t * 2 * Math.PI * 60) * 0.8) * env(t, 0.002, 0.05));
      case 'creak': return mk(1.1, (t, i, s) => {
        const f = 150 + Math.sin(t * 7) * 40 + t * 60;
        s.ph += f / this.ctx.sampleRate;
        const saw = ((s.ph % 1) * 2 - 1);
        return lp(s, saw * (0.5 + 0.5 * Math.sin(t * 40)), 0.08) * Math.sin(Math.PI * t / 1.1) * 0.9;
      });
      case 'swing_creak': return mk(0.9, (t, i, s) => { s.ph += (320 + Math.sin(t * 9) * 80) / this.ctx.sampleRate; return lp(s, ((s.ph % 1) * 2 - 1), 0.1) * Math.sin(Math.PI * t / 0.9) * 0.6; });
      case 'door_open': return mk(0.9, (t, i, s) => { s.ph += (110 + t * 90) / this.ctx.sampleRate; return lp(s, ((s.ph % 1) * 2 - 1) * Math.abs(Math.sin(t * 30)), 0.06) * Math.sin(Math.PI * t / 0.9) * 0.8; });
      case 'door_close': return mk(0.5, (t, i, s) => (lp(s, noise(), 0.05) * 2.5 + Math.sin(t * 2 * Math.PI * 55) * 0.8) * env(t, 0.003, 0.08));
      case 'door_rattle': return mk(0.7, (t, i, s) => lp(s, noise(), 0.2) * (Math.sin(t * 2 * Math.PI * 14) > 0.3 ? 1 : 0.1) * env(t, 0.01, 0.3));
      case 'metal_door': return mk(1.0, (t, i, s) => (lp(s, noise(), 0.25) * 0.4 * Math.sin(Math.PI * Math.min(1, t / 0.8)) + (t > 0.8 ? Math.sin(t * 2 * Math.PI * 180) * env(t - 0.8, 0.002, 0.05) : 0)));
      case 'vault': return mk(2.5, (t, i, s) => lp(s, noise(), 0.02) * 2 * Math.sin(Math.PI * t / 2.5) + Math.sin(t * 2 * Math.PI * 40) * 0.3 * Math.sin(Math.PI * t / 2.5));
      case 'hatch': return mk(0.6, (t, i, s) => (lp(s, noise(), 0.06) * 2 + Math.sin(t * 2 * Math.PI * 70) * 0.6) * env(t, 0.005, 0.12));
      case 'knock': return mk(0.35, (t, i, s) => (lp(s, noise(), 0.07) * 2.6 + Math.sin(t * 2 * Math.PI * 85) * 0.9) * env(t, 0.002, 0.05));
      case 'growl': return mk(1.6, (t, i, s) => {
        s.ph += (62 + Math.sin(t * 5) * 8) / this.ctx.sampleRate;
        const saw = (s.ph % 1) * 2 - 1;
        return lp(s, saw + noise() * 0.6, 0.05) * (0.6 + 0.4 * Math.sin(t * 31)) * Math.sin(Math.PI * t / 1.6) * 1.4;
      });
      case 'breath': return mk(2.6, (t, i, s) => { const n = noise() - lp(s, noise(), 0.02, 'lp2'); return lp(s, n, 0.15) * Math.pow(Math.max(0, Math.sin(Math.PI * t / 1.3)), 2) * 0.9; });
      case 'gary_giggle': return mk(1.0, (t, i, s) => {
        const burst = Math.floor(t * 8), lt = t * 8 - burst;
        s.ph += (900 + burst * 60 + Math.sin(t * 60) * 120) / this.ctx.sampleRate;
        return Math.sin(s.ph * 2 * Math.PI) * Math.sin(Math.PI * lt) * (burst < 6 ? 0.35 : 0) * (1 - t);
      });
      case 'gary_shuffle': return mk(0.5, (t, i, s) => lp(s, noise(), 0.25) * Math.sin(Math.PI * t / 0.5) * 0.4);
      case 'squeak': return mk(0.3, (t, i, s) => { s.ph += (1400 - t * 2500) / this.ctx.sampleRate; return Math.sin(s.ph * 2 * Math.PI) * env(t, 0.01, 0.1) * 0.5; });
      case 'music_box': return mk(8, (t, i, s) => {
        const notes = [659, 587, 523, 494, 523, 440, 494, 392, 440, 349, 392, 330, 349, 294, 330, 262];
        const k = Math.floor(t * 2), lt = t * 2 - k, f = notes[k % notes.length] * (k >= 8 ? 0.94 : 1);
        return (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 2.01 * t) * 0.2) * Math.exp(-lt * 3.5) * 0.4;
      });
      case 'watcher_steps': return mk(3.2, (t, i, s) => {
        const k = Math.floor(t / 0.8), lt = t - k * 0.8;
        return (lp(s, noise(), 0.06) * 1.8 + Math.sin(lt * 2 * Math.PI * 50) * 0.5) * env(lt, 0.004, 0.07) * (k < 4 ? 1 : 0);
      });
      case 'watcher_drone': return mk(4, (t) => (Math.sin(2 * Math.PI * 41 * t) * 0.5 + Math.sin(2 * Math.PI * 43.2 * t) * 0.5 + Math.sin(2 * Math.PI * 123 * t) * 0.1) * Math.sin(Math.PI * t / 4) * 0.6);
      case 'scream': return mk(1.5, (t, i, s) => {
        let v = 0;
        for (const f of [440, 466, 523, 554, 830]) v += ((t * f * (1 + Math.sin(t * 30) * 0.03)) % 1) * 2 - 1;
        return (v * 0.18 + noise() * 0.5) * env(t, 0.01, 0.6) * 1.1;
      });
      case 'coin': return mk(0.5, (t) => (Math.sin(2 * Math.PI * 1320 * t) * env(t, 0.002, 0.07) + Math.sin(2 * Math.PI * 1980 * t) * env(Math.max(0, t - 0.08), 0.002, 0.15) * (t > 0.08 ? 1 : 0)) * 0.4);
      case 'coins': return mk(1.2, (t) => { let v = 0; for (let k = 0; k < 8; k++) { const t0 = k * 0.11; if (t > t0) v += Math.sin(2 * Math.PI * (1200 + k * 140) * (t - t0)) * Math.exp(-(t - t0) * 18); } return v * 0.25; });
      case 'zap': return mk(0.35, (t, i, s) => { s.ph += (1600 - t * 4000) / this.ctx.sampleRate; return (s.ph % 1 > 0.5 ? 0.4 : -0.4) * env(t, 0.003, 0.1); });
      case 'whoosh': return mk(0.5, (t, i, s) => lp(s, noise(), 0.05 + t * 0.4) * Math.sin(Math.PI * t / 0.5) * 1.5);
      case 'hammer_hit': return mk(0.9, (t, i, s) => (Math.sin(2 * Math.PI * 60 * t) * env(t, 0.002, 0.2) + (((t * 3000 * (1 - t)) % 1) * 2 - 1) * env(t, 0.005, 0.25) * 0.4 + noise() * env(t, 0.001, 0.05) * 0.6));
      case 'horn': return mk(0.9, (t) => (((t * (420 + Math.sin(t * 40) * 15)) % 1) * 2 - 1) * Math.sin(Math.PI * t / 0.9) * 0.35);
      case 'camera': return mk(0.5, (t) => (t < 0.03 ? noise() : 0) + Math.sin(2 * Math.PI * (2000 + t * 4000) * t) * env(Math.max(0, t - 0.05), 0.05, 0.2) * 0.15);
      case 'beep': return mk(0.1, (t) => Math.sin(2 * Math.PI * 1760 * t) * 0.35);
      case 'denied': return mk(0.6, (t) => ((t * 120) % 1 > 0.5 ? 0.35 : -0.35) * (t < 0.25 || t > 0.32 ? 1 : 0) * (t < 0.57 ? 1 : 0));
      case 'unlock': return mk(0.5, (t) => Math.sin(2 * Math.PI * (t < 0.15 ? 880 : 1320) * t) * env(t % 0.15, 0.003, 0.1) * 0.4);
      case 'click': return mk(0.05, (t) => noise() * env(t, 0.001, 0.008) * 0.5);
      case 'chime': return mk(1.2, (t) => { let v = 0; [523, 659, 784, 1047].forEach((f, k) => { const t0 = k * 0.1; if (t > t0) v += Math.sin(2 * Math.PI * f * (t - t0)) * Math.exp(-(t - t0) * 3); }); return v * 0.25; });
      case 'fanfare': return mk(1.6, (t) => { let v = 0; [392, 523, 659, 784, 1047].forEach((f, k) => { const t0 = k * 0.12; if (t > t0) v += (((f * (t - t0)) % 1) * 2 - 1) * 0.3 * Math.exp(-(t - t0) * 2); }); return v * 0.3; });
      // Owner's Fredrick explosion: sharp crack, then a falling, rumbling boom
      case 'explosion': return mk(2.6, (t, i, s) => {
        const crack = noise() * env(t, 0.001, 0.035) * 1.4;
        const body = lp(s, noise(), 0.012 + 0.3 * Math.exp(-t * 4)) * 3.2 * env(t, 0.004, 0.55);
        const rumble = lp(s, noise(), 0.006, 'lp2') * 6 * env(t, 0.02, 0.9);
        const thump = Math.sin(2 * Math.PI * (55 - t * 18) * t) * env(t, 0.003, 0.35) * 0.9;
        return Math.max(-1, Math.min(1, crack + body + rumble + thump));
      });
      case 'boiler_bang': return mk(1.2, (t, i, s) => (lp(s, noise(), 0.03) * 3 + Math.sin(2 * Math.PI * 45 * t) * 0.8) * env(t, 0.003, 0.25));
      case 'boiler_loop': return mk(6, (t, i, s) => (lp(s, noise(), 0.01) * 1.2 + Math.sin(2 * Math.PI * 38 * t) * 0.15) * (0.7 + 0.3 * Math.sin(t * 2.1)));
      case 'power_down': return mk(1.6, (t) => Math.sin(2 * Math.PI * (120 - t * 60) * t) * (1 - t / 1.6) * 0.5);
      case 'tv_static': return mk(2, (t, i, s) => (noise() - lp(s, noise(), 0.4)) * 0.25);
      case 'tick': return mk(0.06, (t) => Math.sin(2 * Math.PI * 3000 * t) * env(t, 0.001, 0.006) * 0.4);
      case 'distant': return mk(2.0, (t, i, s) => lp(s, noise(), 0.01) * 3 * Math.sin(Math.PI * t / 2) * (0.5 + 0.5 * Math.sin(t * 9)));
      case 'wind': return mk(10, (t, i, s, c) => { const g = 0.5 + 0.5 * Math.sin(t * 0.63 + c) * Math.sin(t * 0.21 + 1); return lp(s, noise(), 0.012 + g * 0.02) * (0.6 + g) * 2.2; }, 2);
      case 'drone': return mk(12, (t, i, s, c) => (Math.sin(2 * Math.PI * 55 * t) * 0.3 + Math.sin(2 * Math.PI * 55.6 * t + c) * 0.3 + Math.sin(2 * Math.PI * 82.4 * t) * 0.12 * (0.5 + 0.5 * Math.sin(t * 0.5)) + lp(s, noise(), 0.004) * 1.5) * 0.5, 2);
      case 'music': return mk(16, (t, i, s, c) => {
        const chords = [[110, 130.8, 164.8], [98, 116.5, 146.8], [87.3, 110, 130.8], [82.4, 98, 123.5]];
        const ch = chords[Math.floor(t / 4) % 4];
        let v = 0;
        for (const f of ch) v += Math.sin(2 * Math.PI * f * t + c) * 0.18 + Math.sin(2 * Math.PI * f * 2.003 * t) * 0.05;
        const lt = t % 2;
        const mel = [440, 392, 349, 330, 293, 330, 349, 262][Math.floor(t / 2) % 8];
        v += Math.sin(2 * Math.PI * mel * t) * Math.exp(-lt * 2.5) * 0.12;
        return v * (0.6 + 0.4 * Math.sin(Math.PI * (t % 4) / 4));
      }, 2);
      default: return mk(0.1, () => 0);
    }
  }

  buffer(name) {
    if (!this.buffers.has(name)) this.buffers.set(name, this.gen(name));
    return this.buffers.get(name);
  }

  // Play a sound. pos: THREE.Vector3 for positional audio (or an Object3D to follow).
  play(name, { pos = null, follow = null, volume = 1, rate = 1, refDistance = 3, cat = 'sfx', subtitle = true } = {}) {
    if (this.ctx.state !== 'running') return null;
    const vol = volume * (settings.muteGame ? 0 : cat === 'music' ? settings.music : settings.sfx);
    let snd;
    if (pos || follow) {
      snd = new THREE.PositionalAudio(this.listener);
      snd.setRefDistance(refDistance);
      snd.setRolloffFactor(1.4);
      snd.setDistanceModel('inverse');
      if (follow) follow.add(snd);
      else {
        snd.position.copy(pos);
        this.scene.add(snd);
      }
    } else {
      snd = new THREE.Audio(this.listener);
    }
    snd.setBuffer(this.buffer(name));
    snd.setVolume(vol);
    snd.setPlaybackRate(rate);
    snd.onEnded = () => { snd.isPlaying = false; snd.removeFromParent(); snd.disconnect(); };
    snd.play();
    if (subtitle && SUBTITLES[name] && settings.subtitles) this.onSubtitle(SUBTITLES[name]);
    return snd;
  }

  loop(key, name, { volume = 0.5, cat = 'sfx', follow = null, refDistance = 4 } = {}) {
    if (this.loops[key]) return this.loops[key];
    if (this.ctx.state !== 'running') return null;
    let snd;
    if (follow) {
      snd = new THREE.PositionalAudio(this.listener);
      snd.setRefDistance(refDistance);
      follow.add(snd);
    } else snd = new THREE.Audio(this.listener);
    snd.setBuffer(this.buffer(name));
    snd.setLoop(true);
    snd.setVolume(volume * (settings.muteGame ? 0 : cat === 'music' ? settings.music : settings.sfx));
    snd.play();
    this.loops[key] = { sound: snd, base: volume, cat };
    return this.loops[key];
  }

  stopLoop(key) {
    const l = this.loops[key];
    if (!l) return;
    try { l.sound.stop(); } catch {}
    l.sound.removeFromParent();
    delete this.loops[key];
  }

  setLoopVolume(key, volume) {
    const l = this.loops[key];
    if (!l) return;
    l.base = volume;
    l.sound.setVolume(volume * (settings.muteGame ? 0 : l.cat === 'music' ? settings.music : settings.sfx));
  }
}
