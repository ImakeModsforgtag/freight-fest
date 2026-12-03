// Boot: login / registration, connect to the server on the same origin, start the game.
import { Net } from './net.js';
import { IS_QUEST } from './settings.js';

const $ = (id) => document.getElementById(id);
let mode = 'login';
let game = null;
let net = null;

function setMode(m) {
  mode = m;
  $('tab-login').classList.toggle('active', m === 'login');
  $('tab-register').classList.toggle('active', m === 'register');
  $('row-display').classList.toggle('hidden', m !== 'register');
  $('auth-submit').textContent = m === 'login' ? 'Enter the house' : 'Create account';
  $('f-password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('auth-error').textContent = '';
}

async function checkServer() {
  const el = $('server-status');
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    const s = await r.json();
    if (s.ok) { el.textContent = 'Server online'; el.className = 'status good'; }
    else { el.textContent = 'Server problem: ' + (s.problems?.join(' ') || 'database unavailable'); el.className = 'status bad'; }
  } catch {
    el.textContent = 'Cannot reach the game server. If it was asleep it may take up to a minute to wake up. Refresh in a moment.';
    el.className = 'status bad';
  }
}

async function submit(e) {
  e.preventDefault();
  const btn = $('auth-submit');
  btn.disabled = true;
  $('auth-error').textContent = '';
  try {
    const body = { username: $('f-username').value.trim(), password: $('f-password').value };
    if (mode === 'register') body.displayName = $('f-display').value.trim() || body.username;
    const r = await fetch(mode === 'login' ? '/api/login' : '/api/register', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin',
    });
    const j = await r.json().catch(() => ({ ok: false, error: 'Unexpected server response.' }));
    if (!j.ok) { $('auth-error').textContent = j.error || 'Login failed.'; return; }
    boot();
  } catch {
    $('auth-error').textContent = 'Could not reach the server. Check your connection and try again.';
  } finally {
    btn.disabled = false;
  }
}

function banner(text) {
  const b = $('conn-banner');
  if (!text) { b.classList.add('hidden'); return; }
  b.textContent = text;
  b.classList.remove('hidden');
}

async function boot() {
  $('login').classList.add('hidden');
  $('loading').classList.remove('hidden');
  $('loading-detail').textContent = 'Connecting to the server...';
  net = new Net();
  let first = true;
  net.on('connect', () => banner(null));
  net.on('disconnect', (reason) => { if (reason !== 'io client disconnect') banner('Connection lost. Reconnecting...'); });
  net.on('connect_error', () => banner('Cannot reach the game server. Retrying...'));
  net.on('fatal', (f) => {
    const msg = { not_logged_in: 'Your login expired. Please log in again.', session_replaced: 'You logged in from somewhere else.', banned: f.message, database: f.message }[f.error] || f.message || 'Disconnected.';
    banner(msg);
    if (f.error === 'not_logged_in') setTimeout(() => location.reload(), 1500);
    net.socket.io.opts.reconnection = f.error !== 'session_replaced' && f.error !== 'banned';
  });
  net.on('hello', async (hello) => {
    if (!first) { game?.onHello(hello); return; }
    first = false;
    try {
      const { Game } = await import('./game.js');
      game = new Game(net, hello);
      await game.init($('game'), (t) => ($('loading-detail').textContent = t));
      window.__ff = game;
      await game.onHello(hello);
      $('loading').classList.add('hidden');
      showStart();
      if (hello.motd) game.hud.notify(hello.motd, 'info');
    } catch (err) {
      console.error(err);
      $('loading-detail').textContent = 'Failed to start the game: ' + err.message;
    }
  });
}

async function showStart() {
  const s = $('start');
  s.classList.remove('hidden');
  $('start-room').textContent = game.room ? `Room "${game.room.name}"  ·  code ${game.room.code}` : '';
  const vrBtn = $('btn-vr');
  let vrOk = false;
  try { vrOk = !!(navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr'))); } catch {}
  vrBtn.disabled = !vrOk;
  vrBtn.textContent = vrOk ? 'ENTER VR' : (window.isSecureContext ? 'VR NOT AVAILABLE ON THIS DEVICE' : 'VR NEEDS HTTPS');
  if (IS_QUEST && vrOk) $('btn-play').textContent = 'PLAY ON SCREEN (NO VR)';
}

function play() {
  if (!game) return;
  game.audio.resume().then(() => { game.updateAmbience(true); game.autoVoice(); });
  game.started = true;
  $('start').classList.add('hidden');
  game.controls.lock();
}

async function enterVR() {
  if (!game || !navigator.xr) return;
  await game.audio.resume();
  game.autoVoice();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    await game.engine.renderer.xr.setSession(session);
    game.updateAmbience(true);
  } catch (err) {
    game.hud.notify('Could not start VR: ' + err.message, 'danger');
  }
}

$('tab-login').addEventListener('click', () => setMode('login'));
$('tab-register').addEventListener('click', () => setMode('register'));
$('auth-form').addEventListener('submit', submit);
$('btn-play').addEventListener('click', play);
$('btn-vr').addEventListener('click', enterVR);
$('btn-logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  location.reload();
});
document.addEventListener('click', (e) => {
  // clicking the 3D view while the start screen is hidden but pointer is unlocked re-locks it
  if (game && game.started && !game.ui.isOpen && !game.controls.locked && !game.controls.vr && e.target.tagName === 'CANVAS' && e.target.id !== 'panel-canvas') game.controls.lock();
});

(async () => {
  checkServer();
  try {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    if (r.ok) return boot();
  } catch {}
  setMode('login');
})();
