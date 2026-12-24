// Menu, room setup and the two clocks (rendering, and the host's simulation).
import { AudioEngine } from './audio.js';
import { Voice } from './voice.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Client } from './client.js';
import { hostRoom, joinRoom, soloRoom, cleanCode, every } from './net.js';
import { CFG } from './config.js';
import { VENUES } from './venues/index.js';
import { cleanCampaign, newCampaign } from './progress.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`onguy.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`onguy.${key}`, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

const NAMES = ['Bandit', 'Trashley', 'Sir Rummage', 'Noodle', 'Waffles', 'Dumpster Dan', 'Pickles', 'Meatball'];
const settings = { sensitivity: 1, volume: 0.8, music: 0.5, cam: true, ...store.get('settings', {}) };

$('name').value = store.get('name', NAMES[Math.floor(Math.random() * NAMES.length)]);
$('code').value = cleanCode(location.hash.slice(1));
if ($('code').value) $('join').classList.add('primary');

// The crew's savings live in the host's browser.
let campaign = cleanCampaign(store.get('campaign', null));
const showCampaign = () => {
  $('venue').value = campaign.venue;
  $('campaign').textContent = `Night ${campaign.night} · $${campaign.bank} in the crew stash`;
  $('reset').hidden = campaign.night === 1 && campaign.bank === 0;
};
$('venue').replaceChildren(...VENUES.map((v) => new Option(v.name, v.id)));
showCampaign();
$('venue').onchange = () => { campaign.venue = $('venue').value; store.set('campaign', campaign); };
$('reset').onclick = () => {
  // Two clicks, so nobody wipes the savings by accident.
  if ($('reset').textContent !== 'really?') {
    $('reset').textContent = 'really?';
    return;
  }
  campaign = newCampaign();
  store.set('campaign', campaign);
  $('reset').textContent = 'start over';
  showCampaign();
};

let busy = false;

async function play(kind) {
  if (busy) return;
  const name = $('name').value.trim() || 'Raccoon';
  const code = cleanCode($('code').value);
  if (kind === 'join' && code.length !== 5) {
    $('menu-error').textContent = 'Enter the 5-letter party code.';
    return;
  }
  busy = true;
  store.set('name', name);
  $('menu-error').textContent = 'Allow the microphone when asked (or block it to play without)…';
  let audio;
  let voice;
  try {
    audio = new AudioEngine();
    audio.resume();
    voice = new Voice(audio);
    await voice.init();
    $('menu-error').textContent = 'Getting into position…';
    let session;
    if (kind === 'join') session = await joinRoom(code, name);
    else if (kind === 'host') session = await hostRoom();
    else session = soloRoom();
    await start({ session, audio, voice, name });
  } catch (err) {
    console.error(err);
    voice?.close();
    audio?.ctx.close();
    $('menu-error').textContent = err.message || 'Something went wrong.';
    busy = false;
  }
}

async function start({ session, audio, voice, name }) {
  const canvas = $('view');
  const hud = new Hud();
  const input = new Input(canvas);
  const client = new Client({ session, audio, voice, hud, input, settings, canvas });
  voice.attach(session.peer); // before any message can ask us to call someone
  session.on('message', (msg) => client.onMessage(msg));

  let game = null;
  if (session.isHost) game = await runHost(session, name);
  else {
    session.on('closed', () => ended('The host left, and took the party with them.'));
    client.onFull = () => ended('That party already has four raccoons.');
  }

  $('menu').hidden = true;
  $('hud').hidden = false;
  if (voice.failed) hud.toast(voice.failed, 'bad');

  if (session.code) {
    const url = `${location.origin}${location.pathname}#${session.code}`;
    $('invite').hidden = false;
    $('invite-code').textContent = session.code;
    $('invite').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        hud.toast('Invite link copied. Send it to your raccoons.', 'good');
      } catch {
        hud.toast(url);
      }
    };
    if (session.isHost) history.replaceState(null, '', `#${session.code}`);
  }

  wireMenus({ audio, voice, input, hud, session, canvas, client });
  addEventListener('pagehide', () => session.close());
  input.lock();

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    client.frame(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // Hook for automated play-testing.
  window.onguy = { client, game, session, voice };
}

async function runHost(session, name) {
  const { HostGame } = await import('./sim/host.js');
  const RAPIER = (await import('../vendor/rapier.mjs')).default;
  await RAPIER.init();
  const game = new HostGame(RAPIER, {
    send: (id, msg) => session.send(id, msg),
    broadcast: (msg) => session.broadcast(msg),
    save: (progress) => store.set('campaign', progress),
    hostId: session.id,
  }, { campaign });
  session.on('join', (id, who) => game.addPlayer(id, who));
  session.on('leave', (id) => game.removePlayer(id));
  session.on('client-message', (id, msg) => game.handle(id, msg));
  game.addPlayer(session.id, name);

  // Keeps ticking when the host's tab is in the background.
  let last = performance.now();
  let owed = 0;
  let sinceSnap = 0;
  every(16, () => {
    const now = performance.now();
    owed = Math.min(0.25, owed + (now - last) / 1000);
    last = now;
    while (owed >= 1 / 60) {
      game.tick(1 / 60);
      owed -= 1 / 60;
      sinceSnap += 1 / 60;
    }
    if (sinceSnap >= 1 / CFG.snapHz && game.phase !== 'results') {
      sinceSnap = 0;
      session.broadcast(game.snapshot(), true);
    }
  });
  return game;
}

function wireMenus({ audio, voice, input, hud, session, canvas, client }) {
  const apply = () => {
    audio.master.gain.value = settings.volume;
    audio.music.gain.value = settings.music * 0.32;
    store.set('settings', settings);
  };
  apply();
  for (const key of ['sensitivity', 'volume', 'music']) {
    $(key).value = settings[key];
    $(key).oninput = () => { settings[key] = Number($(key).value); apply(); };
  }
  let lockLostAt = 0;
  const pause = (on) => {
    $('pause').hidden = !on;
    input.releaseAll();
    input.enabled = !on;
    if (on) document.exitPointerLock?.();
    else input.lock();
  };
  $('resume').onclick = () => pause(false);
  $('quit').onclick = () => { session.close(); location.href = location.pathname; };

  const chat = $('chat');
  const openChat = (on) => {
    $('chatform').hidden = !on;
    input.releaseAll();
    input.enabled = !on;
    if (on) chat.focus();
    else canvas.focus();
  };
  $('chatform').onsubmit = (e) => {
    e.preventDefault();
    if (chat.value.trim()) session.toHost({ t: 'chat', text: chat.value.trim() });
    chat.value = '';
    openChat(false);
  };

  addEventListener('keydown', (e) => {
    audio.resume();
    if (e.code === 'Escape') {
      if (client.shop.isOpen) {
        if (!client.shop.result) client.closeShop();
      } else if (!$('chatform').hidden) openChat(false);
      else if (performance.now() - lockLostAt > 300) pause($('pause').hidden);
    } else if (e.target === chat) {
      return;
    } else if (e.code === 'Enter' && $('pause').hidden && !client.shop.isOpen) {
      e.preventDefault();
      openChat(true);
    } else if (e.code === 'KeyM') {
      voice.setMuted(!voice.muted);
    } else if (e.code === 'Tab') {
      e.preventDefault();
      $('rolecard').classList.toggle('collapsed');
    }
  });
  addEventListener('mousedown', () => audio.resume());
  // Losing pointer lock (the browser eats that Esc) opens the pause menu.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && $('results').hidden && $('chatform').hidden && $('pause').hidden) {
      lockLostAt = performance.now();
      $('pause').hidden = false;
      input.releaseAll();
      input.enabled = false;
    }
  });
}

function ended(reason) {
  document.exitPointerLock?.();
  $('gameover-text').textContent = reason;
  $('gameover').hidden = false;
}

$('host').onclick = () => play('host');
$('join').onclick = () => play('join');
$('solo').onclick = () => play('solo');
$('code').oninput = () => { $('code').value = cleanCode($('code').value); };
$('code').onkeydown = (e) => { if (e.code === 'Enter') play('join'); };
$('gameover-back').onclick = () => { location.href = location.pathname; };
