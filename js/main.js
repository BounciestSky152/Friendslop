// Menu, room setup and the two clocks (rendering, and the host's simulation).
import { AudioEngine } from './audio.js';
import { Voice } from './voice.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Client } from './client.js';
import { hostRoom, joinRoom, soloRoom, enterPublic, probePublic, cleanCode, every, PUBLIC_SLOTS } from './net.js';
import { CFG } from './config.js';
import { cleanCampaign, newCampaign } from './progress.js';
import { isTouch, strongGraphics } from './device.js';
import { TouchControls } from './touch.js';
import { startAttract } from './attract.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (text, onclick) => {
  const b = make('button', '', text);
  b.type = 'button';
  b.onclick = onclick;
  return b;
};
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`onguy.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`onguy.${key}`, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

const NAMES = ['Bandit', 'Trashley', 'Sir Rummage', 'Noodle', 'Waffles', 'Dumpster Dan', 'Pickles', 'Meatball'];
// Your raccoon's level lives on your own device, so it follows you into any
// game. It only ever goes up.
const playerLevel = () => Math.max(1, Math.floor(Number(store.get('level', 1))) || 1);
// The security camera draws the scene twice, so phones start without it.
// Phones start a tier down: shadows and glow cost more than they are worth there.
const saved = store.get('settings', {});
const settings = { sensitivity: 1, volume: 0.8, music: 0.5, graphics: isTouch ? 'fancy' : 'best', cam: !isTouch, ...saved };
// "Fancy" used to be the top setting, so anyone still on it moves up with it.
if (!saved.v && settings.graphics === 'fancy' && !isTouch) settings.graphics = 'best';
// The same for "ultra", on computers that can draw it.
if ((saved.v || 0) < 3 && settings.graphics === 'best' && strongGraphics()) settings.graphics = 'ultra';
settings.v = 3;
if (isTouch) document.body.classList.add('touch');
const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
$('ios-tip').hidden = !(iPhone && !navigator.standalone);

// Lets a public-room host keep someone out after removing them.
let token = store.get('token', '');
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('');
  store.set('token', token);
}

// An invite link ends in #CODE (private) or #public-3.
const hash = location.hash.slice(1);
const linked = Number(/^public-([1-9])$/.exec(hash)?.[1]) || 0;
$('name').value = store.get('name', NAMES[Math.floor(Math.random() * NAMES.length)]);
$('code').value = linked ? '' : cleanCode(hash);
if ($('code').value) $('join').classList.add('primary');
if (linked && linked <= PUBLIC_SLOTS) {
  $('public').textContent = `Join public room ${linked}`;
  $('public').classList.add('primary');
}

// The crew's savings live in the host's browser.
let campaign = cleanCampaign(store.get('campaign', null));
const showCampaign = () => {
  $('campaign').textContent = `Level ${playerLevel()} · $${campaign.bank} in the crew stash`;
  const fresh = !campaign.bank && campaign.hats.length === 1 && campaign.coats.length === 1 && !Object.keys(campaign.crew).length;
  $('reset').hidden = fresh;
};
showCampaign();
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

// ------------------------------------------------------------ public rooms
let scan = 0;
let rooms = [];

function drawRooms() {
  $('rooms').replaceChildren(...rooms.map((r) => {
    const row = make('div', 'room');
    row.dataset.state = r.state;
    const info = make('div');
    const about = {
      looking: 'knocking…',
      empty: 'Empty. Open it and see who turns up.',
      banned: 'The host removed you from this one.',
    }[r.state] || `${r.name}’s party · ${r.players}/4 · ${r.venue} · night ${r.night}${['alley', 'club'].includes(r.phase) ? '' : ' · already inside'}`;
    info.append(make('b', '', `Room ${r.slot}`), make('small', '', about));
    const join = button({ empty: 'Open', open: 'Join', full: 'Full', banned: 'No', looking: '…' }[r.state], () => play('public', r.slot));
    join.id = `room-${r.slot}`;
    join.disabled = !['empty', 'open'].includes(r.state);
    row.append(info, join);
    return row;
  }));
}

async function refreshRooms() {
  const mine = ++scan;
  $('browser-error').textContent = '';
  rooms = Array.from({ length: PUBLIC_SLOTS }, (_, i) => ({ slot: i + 1, state: 'looking' }));
  drawRooms();
  try {
    const found = await probePublic(token, {
      onRoom: (room) => {
        if (mine !== scan) return;
        rooms[room.slot - 1] = { ...room };
        drawRooms();
      },
    });
    if (mine !== scan) return;
    rooms = found;
    drawRooms();
  } catch (err) {
    if (mine === scan) $('browser-error').textContent = err.message || 'Could not look for rooms.';
  }
}

function showBrowser(on) {
  $('browser').hidden = !on;
  $('menu').hidden = on;
  if (on) refreshRooms();
  else scan++;
}

// ------------------------------------------------------------ starting
let busy = false;

// Signs inside the game are painted with this font, so load it first.
const fontsReady = Promise.all([500, 600, 700].map((w) => document.fonts?.load(`${w} 40px Fredoka`))).catch(() => {});

// The live scene behind the menu.
let stopAttract = null;
let started = false;
fontsReady.then(() => {
  if (started) return;
  try {
    stopAttract = startAttract($('attract'), { ultra: settings.graphics === 'ultra' });
  } catch (err) {
    console.warn('No title scene:', err.message);
  }
});
const tell = (text) => { $('menu-error').textContent = $('browser-error').textContent = text; };

// kind: host | join | solo | public (slot 0 = quick join)
async function play(kind, slot = 0) {
  if (busy) return;
  const name = $('name').value.trim() || 'Raccoon';
  const code = cleanCode($('code').value);
  if (kind === 'join' && code.length !== 5) {
    tell('Enter the 5-letter party code.');
    return;
  }
  busy = true;
  // Has to happen while the tap still counts as a gesture.
  if (isTouch) goFullscreen();
  store.set('name', name);
  tell('Allow the microphone when asked (or block it to play without)…');
  let audio;
  let voice;
  try {
    audio = new AudioEngine();
    audio.resume();
    voice = new Voice(audio);
    await voice.init();
    tell(kind === 'public' ? 'Looking for a party… (empty rooms take a few seconds to check)' : 'Getting into position…');
    let session;
    if (kind === 'join') session = await joinRoom(code, name, token, playerLevel());
    else if (kind === 'host') session = await hostRoom();
    else if (kind === 'public') session = await enterPublic({ name, token, slot, level: playerLevel() });
    else session = soloRoom();
    await fontsReady;
    // Decided before anybody can be called.
    if (session.slot && $('startmuted').checked) voice.setMuted(true);
    await start({ session, audio, voice, name });
  } catch (err) {
    console.error(err);
    voice?.close();
    audio?.ctx.close();
    tell(err.message || 'Something went wrong.');
    busy = false;
  }
}

async function start({ session, audio, voice, name }) {
  started = true;
  stopAttract?.();
  stopAttract = null;
  $('attract')?.remove();
  const canvas = $('view');
  const hud = new Hud();
  const input = new Input(canvas);
  const touch = isTouch ? new TouchControls($('touch'), input) : null;
  const client = new Client({ session, audio, voice, hud, input, settings, canvas, touch });
  client.onLevelUp = () => store.set('level', playerLevel() + 1);
  voice.attach(session.peer); // before any message can ask us to call someone
  session.on('message', (msg) => client.onMessage(msg));

  let game = null;
  if (session.isHost) game = await runHost(session, name);
  else {
    session.on('closed', () => ended('The host left, and took the party with them.', session.slot));
    client.onFull = () => ended('That party already has four raccoons.', session.slot);
    client.onKicked = () => {
      ended('The host removed you from the room.');
      session.close();
    };
  }

  $('menu').hidden = true;
  $('browser').hidden = true;
  scan++;
  $('hud').hidden = false;
  if (voice.failed) hud.toast(voice.failed, 'bad');

  if (session.code || session.slot) {
    const tag = session.slot ? `public-${session.slot}` : session.code;
    const url = `${location.origin}${location.pathname}#${tag}`;
    $('invite').hidden = false;
    $('invite-label').textContent = session.slot ? 'Public room' : 'Party';
    $('invite-code').textContent = session.slot || session.code;
    $('invite').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        hud.toast('Invite link copied. Send it to your raccoons.', 'good');
      } catch {
        hud.toast(url);
      }
    };
    if (session.isHost) history.replaceState(null, '', `#${tag}`);
  }
  if (session.slot) {
    const others = session.isHost ? 'mute or remove others' : 'mute others';
    hud.toast(`Public room: strangers can hear you. ${isTouch ? `The Mic button mutes you; Menu to ${others}.` : `M mutes you, Esc to ${others}.`}`, 'bad');
    if (voice.muted) hud.toast(`Your mic is muted. ${isTouch ? 'Tap Mic off' : 'Press M'} to talk.`);
  }

  wireMenus({ audio, voice, input, hud, session, canvas, client, touch });
  addEventListener('pagehide', () => session.close());
  document.body.classList.add('ingame');
  keepAwake();
  if (isTouch && session.isHost && session.peer) {
    hud.toast('You are hosting: keep this screen on. If you switch apps, the party freezes.');
  }
  input.lock();

  let last = performance.now();
  const frame = (now) => {
    // The first frame's timestamp can predate us: time never runs backwards.
    const elapsed = Math.max(0, (now - last) / 1000);
    last = now;
    client.frame(Math.min(0.05, elapsed), elapsed);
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
  const open = session.slot > 0;
  const game = new HostGame(RAPIER, {
    send: (id, msg) => session.send(id, msg),
    broadcast: (msg) => session.broadcast(msg),
    // Strangers play with a fresh stash: your own savings stay yours.
    save: open ? () => {} : (progress) => store.set('campaign', progress),
    hostId: session.id,
  }, { campaign: open ? newCampaign() : campaign, open });
  session.on('join', (id, who, level) => game.addPlayer(id, who, level));
  session.on('leave', (id) => game.removePlayer(id));
  session.on('client-message', (id, msg) => game.handle(id, msg));
  game.addPlayer(session.id, name, playerLevel());
  if (open) {
    session.describe = () => ({
      name, players: game.players.size, venue: game.level.venue.name, night: game.night, phase: game.phase,
    });
  }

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

function wireMenus({ audio, voice, input, hud, session, canvas, client, touch }) {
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
  $('graphics').value = settings.graphics;
  $('graphics').onchange = () => {
    settings.graphics = $('graphics').value;
    apply();
    client.applyGraphics();
  };

  // Everyone else in the room, with a mute button (and, for the host, a door).
  const drawCrew = () => {
    const others = [...client.players.values()].filter((p) => p.id !== session.id);
    $('crew').replaceChildren(...others.map((p) => {
      const row = make('div', 'mate');
      const who = make('b', '', `${p.name} · Lv ${p.level}`);
      who.style.color = `#${p.color.toString(16).padStart(6, '0')}`;
      const mute = button(voice.blocked.has(p.id) ? 'Unmute' : 'Mute', () => {
        voice.block(p.id, !voice.blocked.has(p.id));
        drawCrew();
      });
      mute.dataset.act = 'mute';
      row.append(who, mute);
      if (session.isHost) {
        const out = button('Remove', () => session.kick(p.id));
        out.dataset.act = 'kick';
        row.append(out);
      }
      return row;
    }));
  };
  client.onRoster = drawCrew;

  let lockLostAt = 0;
  const pause = (on) => {
    $('pause').hidden = !on;
    input.releaseAll();
    input.enabled = !on;
    if (on) {
      drawCrew();
      document.exitPointerLock?.();
    } else input.lock();
  };
  $('resume').onclick = () => pause(false);
  $('quit').onclick = () => { session.close(); location.href = location.pathname; };

  const chat = $('chat');
  const openChat = (on) => {
    if (on) touch?.update(null);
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
  // Phones only start (or resume) sound from a touch.
  for (const type of ['mousedown', 'pointerdown', 'touchend']) addEventListener(type, () => audio.resume());
  if (touch) {
    touch.actions = {
      menu: () => { touch.update(null); pause(true); },
      mic: () => voice.setMuted(!voice.muted),
      chat: () => openChat(true),
    };
  }
  // Losing pointer lock (the browser eats that Esc) opens the pause menu.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && $('results').hidden && $('chatform').hidden && $('pause').hidden) {
      lockLostAt = performance.now();
      drawCrew();
      $('pause').hidden = false;
      input.releaseAll();
      input.enabled = false;
    }
  });
}

// Fill the screen and lie it on its side, where the browser allows it (iPhones
// only do this for pages added to the Home Screen).
function goFullscreen() {
  if (document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    ?.then(() => screen.orientation?.lock?.('landscape'))
    ?.catch(() => {});
}

// A phone that dozes off takes the party with it.
function keepAwake() {
  const ask = () => navigator.wakeLock?.request('screen').catch(() => {});
  ask();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
}

// `slot` set means there's a public room to jump back into.
function ended(reason, slot = 0) {
  if (!$('gameover').hidden) return; // the first reason is the real one
  document.exitPointerLock?.();
  $('gameover-text').textContent = reason;
  $('gameover').hidden = false;
  $('rejoin').hidden = !slot;
  $('rejoin').onclick = () => {
    // A fresh page is the simplest clean slate.
    sessionStorage.setItem('onguy.rejoin', slot);
    location.href = location.pathname;
  };
}

$('host').onclick = () => play('host');
$('join').onclick = () => play('join');
$('solo').onclick = () => play('solo');
$('public').onclick = () => (linked && linked <= PUBLIC_SLOTS ? play('public', linked) : showBrowser(true));
$('quick').onclick = () => play('public');
$('refresh').onclick = () => { if (!busy) refreshRooms(); };
$('browser-back').onclick = () => { if (!busy) showBrowser(false); };
$('startmuted').checked = store.get('startmuted', false);
$('startmuted').onchange = () => store.set('startmuted', $('startmuted').checked);
$('code').oninput = () => { $('code').value = cleanCode($('code').value); };
$('code').onkeydown = (e) => { if (e.code === 'Enter') play('join'); };
$('gameover-back').onclick = () => { location.href = location.pathname; };

// Coming back from a room whose host left.
const rejoin = Number(sessionStorage.getItem('onguy.rejoin')) || 0;
if (rejoin) {
  sessionStorage.removeItem('onguy.rejoin');
  play('public', rejoin);
}
