// Positional voice chat over WebRTC. The server only relays signalling between players in the
// same room (and drops it for muted players); audio flows peer to peer and is played through
// a THREE.PositionalAudio attached to each speaker's head.
import * as THREE from 'three';
import { settings } from './settings.js';

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

// Real-time pitch shifter (two crossfaded delay taps). Used by the Owner's Fredrick shapeshift:
// Fredrick's voice goes deep and everyone else's goes small.
const PITCH_WORKLET = `
class FFPitch extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'ratio', defaultValue: 1, minValue: 0.5, maxValue: 2, automationRate: 'k-rate' }]; }
  constructor() { super(); this.N = 8192; this.buf = new Float32Array(this.N); this.w = 0; this.ph = 0; this.win = 1536; }
  read(pos) { const N = this.N; pos = ((pos % N) + N) % N; const i = Math.floor(pos), f = pos - i; return this.buf[i] * (1 - f) + this.buf[(i + 1) % N] * f; }
  process(inputs, outputs, params) {
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const inp = inputs[0] && inputs[0][0];
    const r = params.ratio[0];
    const o = out[0];
    for (let i = 0; i < o.length; i++) {
      const x = inp ? inp[i] : 0;
      this.buf[this.w] = x;
      if (r === 1) o[i] = x;
      else {
        this.ph += (1 - r) / this.win;
        this.ph -= Math.floor(this.ph);
        const p2 = (this.ph + 0.5) % 1;
        const g1 = Math.sin(Math.PI * this.ph) ** 2, g2 = Math.sin(Math.PI * p2) ** 2;
        o[i] = this.read(this.w - this.ph * this.win - 1) * g1 + this.read(this.w - p2 * this.win - 1) * g2;
      }
      this.w = (this.w + 1) % this.N;
    }
    for (let c = 1; c < out.length; c++) out[c].set(o);
    return true;
  }
}
registerProcessor('ff-pitch', FFPitch);
`;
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
    this.worklet = null;
  }

  ensureWorklet(ctx) {
    if (!this.worklet) {
      if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') this.worklet = Promise.resolve(false);
      else {
        const url = URL.createObjectURL(new Blob([PITCH_WORKLET], { type: 'application/javascript' }));
        this.worklet = ctx.audioWorklet.addModule(url).then(() => true).catch((e) => { console.warn('pitch worklet unavailable', e); return false; });
      }
    }
    return this.worklet;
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
    const ctx = this.game.audio.listener.context;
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
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch {
        this.game.hud.notify('Microphone permission was denied. Voice chat is off.', 'danger');
        settings.voiceChat = false;
        return;
      }
      this.enabled = true;
      this.setMicMuted(false);
      for (const id of this.game.players.keys()) this.signal(id, 'hello');
      this.game.hud.notify('Voice chat on. Press M (desktop) or the left stick (VR) to mute.', 'info');
    } else {
      this.enabled = false;
      for (const id of [...this.peers.keys()]) { this.signal(id, 'bye'); this.close(id); }
      this.stream?.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  setMicMuted(m) {
    this.muted = m;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !m && !this.serverMuted));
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
    p = { pc, sound: null, el: null };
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
    // route the voice through the pitch shifter (it passes audio straight through at ratio 1)
    const ctx = this.game.audio.listener.context;
    this.ensureWorklet(ctx).then((ok) => {
      if (!ok || this.peers.get(id) !== p || p.sound !== snd) return;
      try {
        p.pitch = new AudioWorkletNode(ctx, 'ff-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        snd.setFilters([p.pitch]);
        this.applyPitch();
      } catch (e) { console.warn('pitch shifter failed', e); }
    });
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
    try { p.pitch?.disconnect(); } catch {}
    if (p.el) p.el.srcObject = null;
    this.peers.delete(id);
  }
}
