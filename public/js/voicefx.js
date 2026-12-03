// Voice changer. Your microphone runs through a Web Audio effect chain BEFORE it is sent, so
// everyone in the room hears the changed voice. Everything happens on your own device:
// the server never touches audio.
//
//   mic ─┬─> [effect chain] ─> wet ─┐
//        └────────────────────> dry ─┴─> out ─> limiter ─┬─> sent to other players (WebRTC)
//                                                        ├─> level meter
//                                                        └─> "hear myself" (only when turned on)

// Real-time pitch shifter (two crossfaded delay taps). Also used on the receiving side for the
// Owner's Fredrick shapeshift.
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

const worklets = new WeakMap();
export function ensurePitchWorklet(ctx) {
  if (!worklets.has(ctx)) {
    let p;
    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') p = Promise.resolve(false);
    else {
      const url = URL.createObjectURL(new Blob([PITCH_WORKLET], { type: 'application/javascript' }));
      p = ctx.audioWorklet.addModule(url).then(() => true).catch((e) => { console.warn('pitch worklet unavailable', e); return false; });
    }
    worklets.set(ctx, p);
  }
  return worklets.get(ctx);
}

export function makePitchNode(ctx, ratio = 1) {
  const n = new AudioWorkletNode(ctx, 'ff-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  n.parameters.get('ratio').setValueAtTime(Math.max(0.5, Math.min(2, ratio)), ctx.currentTime);
  return n;
}

// The voices you can pick. `tag` is the short label shown next to MIC in the HUD.
export const VOICE_FX = [
  { id: 'normal', name: 'Normal', desc: 'Your real voice', tag: '' },
  { id: 'deep', name: 'Deep', desc: 'Low and heavy', tag: 'DEEP' },
  { id: 'chipmunk', name: 'Chipmunk', desc: 'Tiny and squeaky', tag: 'CHIPMUNK' },
  { id: 'robot', name: 'Robot', desc: 'Metal and buzzy', tag: 'ROBOT' },
  { id: 'monster', name: 'Monster', desc: 'Low, growling, distorted', tag: 'MONSTER' },
  { id: 'demon', name: 'Demon', desc: 'Two voices at once', tag: 'DEMON' },
  { id: 'alien', name: 'Alien', desc: 'High and wobbly', tag: 'ALIEN' },
  { id: 'radio', name: 'Walkie Talkie', desc: 'Crackly old radio', tag: 'RADIO' },
  { id: 'cave', name: 'Cave Echo', desc: 'Echo echo echo', tag: 'ECHO' },
  { id: 'ghost', name: 'Ghost', desc: 'Breathy and haunted', tag: 'GHOST' },
  { id: 'underwater', name: 'Underwater', desc: 'Muffled and bubbly', tag: 'BUBBLES' },
  { id: 'goat', name: 'Goat', desc: 'Shaky bleating voice', tag: 'GOAT' },
];
export const VOICE_FX_MAP = Object.fromEntries(VOICE_FX.map((v) => [v.id, v]));

// ---------------------------------------------------------------- building blocks
// Each block returns { input, output, stop } so they can be chained.
function series(ctx, blocks) {
  blocks = blocks.filter(Boolean);
  if (!blocks.length) { const g = ctx.createGain(); return { input: g, output: g, stop() {} }; }
  for (let i = 1; i < blocks.length; i++) blocks[i - 1].output.connect(blocks[i].input);
  return { input: blocks[0].input, output: blocks[blocks.length - 1].output, stop: () => blocks.forEach((b) => b.stop?.()) };
}

function node(n) {
  return { input: n, output: n, stop() {} };
}

function gain(ctx, v) {
  const g = ctx.createGain();
  g.gain.value = v;
  return node(g);
}

function filter(ctx, type, freq, Q = 0.7, dB = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  f.gain.value = dB;
  return node(f);
}

function pitch(ctx, ratio, ok) {
  if (!ok || Math.abs(ratio - 1) < 0.005) return null;
  return node(makePitchNode(ctx, ratio));
}

function distortion(ctx, amount) {
  const ws = ctx.createWaveShaper();
  const n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  ws.curve = curve;
  ws.oversample = '4x';
  return node(ws);
}

// output = input x sine wave: the classic sci-fi robot sound
function ringMod(ctx, freq, mix = 1) {
  const input = ctx.createGain(), output = ctx.createGain();
  const mod = ctx.createGain();
  mod.gain.value = 0;
  const osc = ctx.createOscillator();
  osc.frequency.value = freq;
  osc.connect(mod.gain);
  osc.start();
  const wet = ctx.createGain(), dry = ctx.createGain();
  wet.gain.value = mix;
  dry.gain.value = 1 - mix;
  input.connect(mod).connect(wet).connect(output);
  input.connect(dry).connect(output);
  return { input, output, stop: () => { try { osc.stop(); } catch {} } };
}

function lfoParam(ctx, param, rate, depth) {
  const osc = ctx.createOscillator();
  osc.frequency.value = rate;
  const d = ctx.createGain();
  d.gain.value = depth;
  osc.connect(d).connect(param);
  osc.start();
  return () => { try { osc.stop(); } catch {} };
}

// wobbles the pitch by sweeping a tiny delay
function vibrato(ctx, rate, depth) {
  const dl = ctx.createDelay(0.05);
  dl.delayTime.value = 0.006;
  const stop = lfoParam(ctx, dl.delayTime, rate, depth);
  return { input: dl, output: dl, stop };
}

// wobbles the volume
function tremolo(ctx, rate, depth) {
  const g = ctx.createGain();
  g.gain.value = 1 - depth / 2;
  const stop = lfoParam(ctx, g.gain, rate, depth / 2);
  return { input: g, output: g, stop };
}

function echo(ctx, time, feedback, wetV = 0.6) {
  const input = ctx.createGain(), output = ctx.createGain();
  const dl = ctx.createDelay(2);
  dl.delayTime.value = time;
  const fb = ctx.createGain();
  fb.gain.value = feedback;
  const wet = ctx.createGain();
  wet.gain.value = wetV;
  input.connect(output);
  input.connect(dl);
  dl.connect(fb).connect(dl);
  dl.connect(wet).connect(output);
  return { input, output, stop() {} };
}

// metallic comb filter (very short echo with lots of feedback)
function comb(ctx, time, feedback) {
  const input = ctx.createGain(), output = ctx.createGain();
  const dl = ctx.createDelay(0.1);
  dl.delayTime.value = time;
  const fb = ctx.createGain();
  fb.gain.value = feedback;
  input.connect(dl);
  dl.connect(fb).connect(dl);
  dl.connect(output);
  input.connect(output);
  return { input, output, stop() {} };
}

function reverb(ctx, seconds, decay, wetV, dryV = 1) {
  const input = ctx.createGain(), output = ctx.createGain();
  const conv = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  conv.buffer = buf;
  const wet = ctx.createGain(), dry = ctx.createGain();
  wet.gain.value = wetV;
  dry.gain.value = dryV;
  input.connect(conv).connect(wet).connect(output);
  input.connect(dry).connect(output);
  return { input, output, stop() {} };
}

// two copies of the voice at different pitches played together
function layered(ctx, a, b) {
  const input = ctx.createGain(), output = ctx.createGain();
  for (const br of [a, b]) {
    input.connect(br.input);
    br.output.connect(output);
  }
  return { input, output, stop: () => { a.stop?.(); b.stop?.(); } };
}

function compressor(ctx) {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -24;
  c.knee.value = 12;
  c.ratio.value = 6;
  c.attack.value = 0.003;
  c.release.value = 0.2;
  return node(c);
}

// Builds the chain for one voice. `shift` = extra pitch from the Pitch slider (1 = none).
export function buildChain(ctx, id, shift, pitchOk) {
  const P = (r) => pitch(ctx, r * shift, pitchOk);
  switch (id) {
    case 'deep': return series(ctx, [P(0.72), filter(ctx, 'lowshelf', 220, 0.7, 5), gain(ctx, 1.1)]);
    case 'chipmunk': return series(ctx, [P(1.65), filter(ctx, 'highpass', 160)]);
    case 'robot': return series(ctx, [P(1), ringMod(ctx, 55, 0.85), comb(ctx, 0.0065, 0.55), filter(ctx, 'highpass', 180), gain(ctx, 1.2)]);
    case 'monster': return series(ctx, [P(0.6), distortion(ctx, 40), filter(ctx, 'lowpass', 2200), gain(ctx, 0.9)]);
    case 'demon': {
      const low = series(ctx, [P(0.55), gain(ctx, 0.85)]);
      const mid = series(ctx, [P(0.82), gain(ctx, 0.5)]);
      return series(ctx, [layered(ctx, low, mid), distortion(ctx, 15), reverb(ctx, 1.2, 2.5, 0.35), gain(ctx, 0.9)]);
    }
    case 'alien': return series(ctx, [P(1.22), vibrato(ctx, 7, 0.0022), ringMod(ctx, 420, 0.25)]);
    case 'radio': return series(ctx, [P(1), filter(ctx, 'highpass', 550, 0.9), filter(ctx, 'lowpass', 2800, 0.9), distortion(ctx, 60), compressor(ctx), gain(ctx, 1.3)]);
    case 'cave': return series(ctx, [P(1), echo(ctx, 0.3, 0.42, 0.55), reverb(ctx, 2.6, 2.2, 0.45)]);
    case 'ghost': return series(ctx, [P(1.08), filter(ctx, 'highpass', 320), tremolo(ctx, 5, 0.45), reverb(ctx, 3.4, 1.8, 0.85, 0.55)]);
    case 'underwater': return series(ctx, [P(0.95), filter(ctx, 'lowpass', 480, 5), vibrato(ctx, 3.2, 0.0035), gain(ctx, 1.6)]);
    case 'goat': return series(ctx, [P(1.12), vibrato(ctx, 9, 0.0016), tremolo(ctx, 9, 0.4), gain(ctx, 1.1)]);
    default: return series(ctx, [P(1)]);
  }
}

export class VoiceChanger {
  constructor(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    // a limiter at the end so loud effects (Monster, Radio, Demon) never clip or blast people
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.12;
    this.out.connect(this.limiter);
    this.dest = ctx.createMediaStreamDestination();
    this.limiter.connect(this.dest);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.limiter.connect(this.analyser);
    this.monitor = ctx.createGain();
    this.monitor.gain.value = 0;
    this.limiter.connect(this.monitor).connect(ctx.destination);
    this.wet = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet.connect(this.out);
    this.dry.connect(this.out);
    this.source = null;
    this.chain = null;
    this.pitchOk = false;
    this.buf = new Float32Array(this.analyser.fftSize);
    this.level = 0;
    this.fx = 'normal';
  }

  // the processed stream that gets sent to other players
  get stream() {
    return this.dest.stream;
  }

  async setInput(micStream) {
    this.pitchOk = await ensurePitchWorklet(this.ctx);
    this.source?.disconnect();
    this.source = this.ctx.createMediaStreamSource(micStream);
    this.source.connect(this.dry);
    this.rebuild();
  }

  set(id, semitones = 0, mix = 1) {
    this.fx = VOICE_FX_MAP[id] ? id : 'normal';
    this.semitones = semitones;
    this.mix = mix;
    this.rebuild();
  }

  rebuild() {
    if (!this.source) return;
    try {
      if (this.chain) {
        try { this.source.disconnect(this.chain.input); } catch {}
        try { this.chain.output.disconnect(); } catch {}
        this.chain.stop();
      }
      const shift = Math.pow(2, (this.semitones || 0) / 12);
      const normal = this.fx === 'normal' && Math.abs(shift - 1) < 0.005;
      this.chain = buildChain(this.ctx, this.fx, shift, this.pitchOk);
      this.source.connect(this.chain.input);
      this.chain.output.connect(this.wet);
      // the Mix slider blends the changed voice with your real one; Normal is always 100% real
      const mix = normal ? 0 : Math.max(0, Math.min(1, this.mix ?? 1));
      const t = this.ctx.currentTime;
      this.wet.gain.setTargetAtTime(mix, t, 0.02);
      this.dry.gain.setTargetAtTime(1 - mix, t, 0.02);
    } catch (e) {
      // anything goes wrong: fall back to your normal voice
      console.warn('voice changer failed', e);
      this.wet.gain.value = 0;
      this.dry.gain.value = 1;
    }
  }

  setMonitor(on) {
    this.monitor.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.03);
  }

  // 0..1 loudness of what you are sending right now
  readLevel() {
    this.analyser.getFloatTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(s / this.buf.length);
    this.level = Math.max(rms * 6, this.level * 0.85);
    return Math.min(1, this.level);
  }

  stop() {
    try { this.source?.disconnect(); } catch {}
    this.chain?.stop();
    this.source = null;
    this.chain = null;
  }
}
