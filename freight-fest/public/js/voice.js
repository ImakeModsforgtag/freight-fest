// Positional voice chat over WebRTC. The server only relays signalling between players in the
// same room (and drops it for muted players); audio flows peer to peer and is played through
// a THREE.PositionalAudio attached to each speaker's head.
import * as THREE from 'three';
import { settings } from './settings.js';

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

export class Voice {
  constructor(game) {
    this.game = game;
    this.enabled = false;
    this.muted = false;
    this.stream = null;
    this.peers = new Map();
    this.localMuted = new Set();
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
  }

  applyVolumes() {
    for (const [id, p] of this.peers) {
      if (!p.sound) continue;
      const av = this.game.avatars.get(id);
      const serverMuted = av && (av.state.flags & 64);
      p.sound.setVolume(this.localMuted.has(id) || serverMuted ? 0 : settings.voice);
    }
  }

  close(id) {
    const p = this.peers.get(id);
    if (!p) return;
    try { p.pc.close(); } catch {}
    p.sound?.removeFromParent();
    if (p.el) p.el.srcObject = null;
    this.peers.delete(id);
  }
}
