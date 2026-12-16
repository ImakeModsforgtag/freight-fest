// Local (per-device) settings. Stored in localStorage when available.
export const IS_QUEST = /OculusBrowser|Quest/i.test(navigator.userAgent);

// Phones and tablets: touch controls, a lighter renderer and a bigger HUD.
// Add ?touch=1 or ?touch=0 to the address to force it on or off (remembered on this device).
function detectMobile() {
  try {
    const q = new URLSearchParams(location.search).get('touch');
    if (q === '1' || q === '0') localStorage.setItem('ff.touch', q);
    const forced = localStorage.getItem('ff.touch');
    if (forced === '1') return true;
    if (forced === '0') return false;
  } catch {}
  if (IS_QUEST) return false;
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(navigator.userAgent);
  // iPads say they are a Mac: a "Mac" with a touch screen is an iPad
  const iPadOS = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  const coarseOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  return touch && (uaMobile || iPadOS || coarseOnly);
}
export const IS_MOBILE = detectMobile();

const DEFAULTS = {
  master: 0.9,
  music: 0.55,
  sfx: 0.9,
  voice: 1.0,
  quality: IS_QUEST || IS_MOBILE ? 'low' : 'medium', // low | medium | high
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
