// Positional voice chat over WebRTC. The server only relays signalling between players in the
// same room (and drops it for muted players); audio flows peer to peer and is played through
// a THREE.PositionalAudio attached to each speaker's head. Your mic goes through the voice
// changer (voicefx.js) before it is sent, and a speaker icon shows above whoever is talking.
import * as THREE from 'three';
import { settings, saveSettings } from './settings.js';
import { ensurePitchWorklet, makePitchNode, VoiceChanger, VOICE_FX_MAP } from './voicefx.js';

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export const VOICE_PITCH = { deep: 0.72, small: 1.38 };

export class Voice {
  constructor(game) {
    this.game = game;
    this.enabled = false;
    this.muted = false;
    this.stream = null;
    this.peers = new Map();
    this.localMuted = new Set();
    this.shapeshifter = null; // player id wearing Fredrick's shape (null = nobody)
    this.raw = null; // the real microphone
    this.changer = null;
    this.monitoring = false;
    this.myLevel = 0;
    this.lvT = 0;
    this.iconTex = null;
  }

  get ctx() {
    return this.game.audio.listener.context;
  }

  ensureWorklet(ctx) {
    return ensurePitchWorklet(ctx);
  }

  // ---------- voice changer ----------
  get fx() {
    return VOICE_FX_MAP[settings.voiceFx] ? settings.voiceFx : 'normal';
  }

  setVoiceFx(id, semitones = settings.voicePitch, mix = settings.voiceMix) {
    settings.voiceFx = VOICE_FX_MAP[id] ? id : 'normal';
    settings.voicePitch = Math.max(-8, Math.min(8, Math.round(semitones || 0)));
    settings.voiceMix = Math.max(0, Math.min(1, mix ?? 1));
    saveSettings();
    this.changer?.set(settings.voiceFx, settings.voicePitch, settings.voiceMix);
  }

  setMonitor(on) {
    this.monitoring = on && this.enabled;
    this.changer?.setMonitor(this.monitoring);
  }

  setShapeshifter(id) {
    this.shapeshifter = id;
    this.applyPitch();
  }

  ratioFor(id) {
    if (this.shapeshifter == null) return 1;
    return id === this.shapeshifter ? VOICE_PITCH.deep : VOICE_PITCH.small;
  }

  applyPitch() {
    const ctx = this.ctx;
    for (const [id, p] of this.peers) {
      if (!p.pitch) continue;
      p.pitch.parameters.get('ratio').setValueAtTime(this.ratioFor(id), ctx.currentTime);
    }
  }

  isLocallyMuted(id) {
    return this.localMuted.has(id);
  }

  toggleLocalMute(id) {
    if (this.localMuted.has(id)) this.localMuted.delete(id);
    else this.localMuted.add(id);
    this.applyVolumes();
  }

  async setEnabled(on) {
    if (on === this.enabled) return;
    if (on) {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.game.hud.notify('Voice chat needs a secure (https) page and a microphone.', 'danger');
        return;
      }
      try {
        this.raw = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch {
        this.game.hud.notify('Microphone permission was denied. Voice chat is off.', 'danger');
        settings.voiceChat = false;
        saveSettings();
        return;
      }
      // everyone hears the voice changer's output; if Web Audio can't do it, send the real mic
      this.stream = this.raw;
      try {
        await this.game.audio.resume?.();
        this.changer = new VoiceChanger(this.ctx);
        await this.changer.setInput(this.raw);
        this.changer.set(this.fx, settings.voicePitch, settings.voiceMix);
        this.stream = this.changer.stream;
      } catch (e) {
        console.warn('voice changer unavailable, sending the normal voice', e);
        this.changer = null;
      }
      this.enabled = true;
      this.setMicMuted(false);
      for (const id of this.game.players.keys()) this.signal(id, 'hello');
      this.game.hud.notify('Voice chat on. Press M (desktop) or the left stick (VR) to mute.', 'info');
    } else {
      this.enabled = false;
      for (const id of [...this.peers.keys()]) { this.signal(id, 'bye'); this.close(id); }
      this.raw?.getTracks().forEach((t) => t.stop());
      this.changer?.stop();
      this.changer?.setMonitor(false);
      this.changer = null;
      this.raw = null;
      this.stream = null;
      this.monitoring = false;
    }
  }

  setMicMuted(m) {
    this.muted = m;
    const on = !m && !this.serverMuted;
    this.raw?.getAudioTracks().forEach((t) => (t.enabled = on));
    if (this.changer) this.changer.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.01);
  }

  setServerMuted(m) {
    this.serverMuted = m;
    this.setMicMuted(this.muted);
  }

  signal(to, type, data = null) {
    this.game.net.voice({ to, type, data });
  }

  onPlayerJoin(id) {
    if (this.enabled) this.signal(id, 'hello');
  }

  onPlayerLeave(id) {
    this.close(id);
  }

  async onSignal({ from, type, data }) {
    if (!this.enabled) return;
    const myId = this.game.profile.id;
    try {
      if (type === 'hello') {
        if (myId < from) await this.call(from);
        else if (!this.peers.has(from)) this.signal(from, 'hello-back');
      } else if (type === 'hello-back') {
        if (myId < from) await this.call(from);
      } else if (type === 'offer') {
        const pc = this.peer(from);
        await pc.setRemoteDescription(data);
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        this.signal(from, 'answer', pc.localDescription.toJSON());
      } else if (type === 'answer') {
        await this.peers.get(from)?.pc.setRemoteDescription(data);
      } else if (type === 'ice') {
        if (data) await this.peers.get(from)?.pc.addIceCandidate(data).catch(() => {});
      } else if (type === 'bye') this.close(from);
    } catch (err) {
      console.warn('voice signal error', err);
    }
  }

  peer(id) {
    let p = this.peers.get(id);
    if (p) return p.pc;
    const pc = new RTCPeerConnection({ iceServers: ICE });
    p = { pc, sound: null, el: null, analyser: null, icon: null, level: 0 };
    this.peers.set(id, p);
    this.stream?.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    pc.onicecandidate = (e) => this.signal(id, 'ice', e.candidate ? e.candidate.toJSON() : null);
    pc.ontrack = (e) => this.attach(id, e.streams[0]);
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) this.close(id); };
    return pc;
  }

  async call(id) {
    if (this.peers.has(id)) return;
    const pc = this.peer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.signal(id, 'offer', pc.localDescription.toJSON());
  }

  attach(id, stream) {
    const p = this.peers.get(id);
    const av = this.game.avatars.get(id);
    if (!p || !av) return;
    // Chrome needs the stream attached to a media element before WebAudio receives it.
    p.el = new Audio();
    p.el.srcObject = stream;
    p.el.muted = true;
    p.el.play().catch(() => {});
    const snd = new THREE.PositionalAudio(this.game.audio.listener);
    snd.setMediaStreamSource(stream);
    snd.setRefDistance(2.2);
    snd.setRolloffFactor(1.6);
    av.head.add(snd);
    p.sound = snd;
    this.applyVolumes();
    const ctx = this.ctx;
    // talking indicator: measure how loud this player is
    try {
      p.analyser = ctx.createAnalyser();
      p.analyser.fftSize = 256;
      p.buf = new Float32Array(p.analyser.fftSize);
      snd.source.connect(p.analyser);
    } catch { p.analyser = null; }
    // route the voice through the pitch shifter (it passes audio straight through at ratio 1)
    this.ensureWorklet(ctx).then((ok) => {
      if (!ok || this.peers.get(id) !== p || p.sound !== snd) return;
      try {
        p.pitch = makePitchNode(ctx, 1);
        snd.setFilters([p.pitch]);
        this.applyPitch();
      } catch (e) { console.warn('pitch shifter failed', e); }
    });
  }

  // a little speaker with sound waves, floating above the name of whoever is talking
  speakerIcon() {
    if (!this.iconTex) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#f0d9b0';
      x.strokeStyle = '#f0d9b0';
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(22, 50); x.lineTo(42, 50); x.lineTo(66, 28); x.lineTo(66, 100); x.lineTo(42, 78); x.lineTo(22, 78); x.closePath();
      x.fill();
      x.lineWidth = 8;
      for (const r of [18, 34]) { x.beginPath(); x.arc(70, 64, r, -0.8, 0.8); x.stroke(); }
      this.iconTex = new THREE.CanvasTexture(c);
      this.iconTex.colorSpace = THREE.SRGBColorSpace;
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.iconTex, transparent: true, depthWrite: false }));
    s.scale.setScalar(0.22);
    return s;
  }

  // every frame: talking icons for other players, and your own mic level for the HUD
  update(dt) {
    this.lvT += dt;
    if (this.lvT < 1 / 20) return;
    const step = this.lvT;
    this.lvT = 0;
    this.myLevel = this.changer && this.enabled && !this.muted && !this.serverMuted ? this.changer.readLevel() : 0;
    for (const [id, p] of this.peers) {
      if (!p.analyser) continue;
      const av = this.game.avatars.get(id);
      if (!av) continue;
      p.analyser.getFloatTimeDomainData(p.buf);
      let sum = 0;
      for (let i = 0; i < p.buf.length; i++) sum += p.buf[i] * p.buf[i];
      const rms = Math.sqrt(sum / p.buf.length) * 6;
      p.level = Math.max(rms, p.level - step * 2.5);
      const talking = p.level > 0.06 && !this.localMuted.has(id) && !(av.state.flags & 64);
      if (!p.icon) { p.icon = this.speakerIcon(); av.root.add(p.icon); }
      if (p.icon.parent !== av.root) av.root.add(p.icon);
      p.icon.visible = talking && av.root.visible;
      if (talking) {
        p.icon.position.set(0, (av.tag?.position.y ?? av.cur.hh + 0.42) + 0.26, 0);
        p.icon.scale.setScalar(0.2 + Math.min(1, p.level) * 0.1);
        p.icon.material.opacity = 0.55 + Math.min(1, p.level) * 0.45;
      }
    }
  }

  applyVolumes() {
    for (const [id, p] of this.peers) {
      if (!p.sound) continue;
      const av = this.game.avatars.get(id);
      const serverMuted = av && (av.state.flags & 64);
      p.sound.setVolume(this.localMuted.has(id) || serverMuted || settings.muteVoices ? 0 : settings.voice);
    }
  }

  close(id) {
    const p = this.peers.get(id);
    if (!p) return;
    try { p.pc.close(); } catch {}
    p.sound?.removeFromParent();
    p.icon?.removeFromParent();
    p.icon?.material.dispose();
    try { p.pitch?.disconnect(); } catch {}
    try { p.analyser?.disconnect(); } catch {}
    if (p.el) p.el.srcObject = null;
    this.peers.delete(id);
  }
}
