// Local (per-device) settings. Stored in localStorage when available.
export const IS_QUEST = /OculusBrowser|Quest/i.test(navigator.userAgent);

const DEFAULTS = {
  master: 0.9,
  music: 0.55,
  sfx: 0.9,
  voice: 1.0,
  quality: IS_QUEST ? 'low' : 'medium', // low | medium | high
  locomotion: 'smooth', // smooth | teleport
  turning: 'snap', // snap | smooth
  snapAngle: 30,
  turnSpeed: 120,
  moveSpeed: 3.0,
  subtitles: true,
  vignette: true,
  mouseSens: 1.0,
  voiceChat: false,
  voiceFx: 'normal', // voice changer preset (see voicefx.js)
  voicePitch: 0, // extra pitch in semitones, -8..8
  voiceMix: 1, // 0 = your real voice, 1 = fully changed
  brightness: 1.0,
  jumpscare: true, // Owner menu: SETTINGS > Jumpscare
  muteGame: false, // Owner menu: SETTINGS > Mute
  muteVoices: false,
};

function load() {
  try {
    const raw = localStorage.getItem('ff.settings');
    return { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings = load();
const listeners = new Set();

export function saveSettings() {
  try { localStorage.setItem('ff.settings', JSON.stringify(settings)); } catch { /* private mode */ }
  for (const fn of listeners) fn(settings);
}

export function onSettings(fn) {
  listeners.add(fn);
}
