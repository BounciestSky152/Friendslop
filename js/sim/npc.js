// The humans. They mingle, make small talk, and are very upset about raccoons.
import { CFG } from '../config.js';
import { canSee, collideCircle } from '../geo.js';
import { findPath } from '../nav.js';
import { angleDiff, dist2d } from '../util.js';
import { forward } from './body.js';
import { inStink, activeMouse } from './gadgets.js';
import { pickDialog, dialogFor } from './dialog.js';

const NAMES = [
  'Barnaby', 'Prudence', 'Chadwick', 'Mildred', 'Thaddeus', 'Gwendolyn', 'Percival',
  'Beatrix', 'Rupert', 'Clementine', 'Montgomery', 'Ingrid',
];

const PLEASED = ['How delightful!', 'Fascinating. Truly.', 'Ha! Oh, you.', 'Well said, old sport.', 'I could not agree more.'];
const OFFENDED = ['…Are you quite alright?', 'I beg your pardon?', 'Hm. Strange man.', 'Did you just say that?', 'Security…?'];
const BORED = ['…Well. Rude.', 'Was it something I said?', 'Hello? Anybody in there?'];

// What the head mutters when nobody has asked anything.
export const IDLE_REPLIES = [
  'Ah yes. Business.',
  'I am a normal adult man.',
  'The shrimp? Magnificent.',
  'Taxes, am I right?',
];

const person = (random, id, kind, name, [x, z], extra) => ({
  id, kind, name, x, z, yaw: random() * Math.PI * 2,
  state: 'idle', t: random() * 4, path: [], goal: null, repath: 0, cooldown: 0,
  chatCooldown: 8 + random() * 20, shakeCooldown: 0, swat: 0, look: random.int(8), stuck: 0, ...extra,
});

// Animal control: two of them, coming in off the street.
export const createOfficers = (random) => [
  person(random, 'control0', 'control', 'Officer Pike', [-1.8, 10.6], { yaw: 0 }),
  person(random, 'control1', 'control', 'Officer Dunn', [1.8, 10.6], { yaw: 0 }),
];

const SNIFFING = ['Smells like raccoon in here.', 'Excuse me, sir. Seen any raccoons?', 'Come out, come out…', 'I know you’re here somewhere.'];

// They only want loose raccoons, and they always know where those are. Anyone
// in the coat is just part of a tall gentleman.
function hunt(game, n, dt) {
  n.repath -= dt;
  const partner = game.npcs.find((q) => q.kind === 'control' && q !== n);
  const away = (p) => dist2d(n.x, n.z, p.rac.x, p.rac.z);
  // Split up: leave your partner's raccoon to them if there is another.
  const prey = [...game.players.values()]
    .filter((p) => !p.inCoat && !p.caught)
    .sort((a, b) => (a.id === partner?.prey) - (b.id === partner?.prey) || away(a) - away(b))[0];
  n.prey = prey?.id || null;
  n.state = prey ? 'chase' : 'walk';
  const at = prey ? prey.rac : game.guy || game.coatPos;
  if (n.repath <= 0) {
    goTo(game, n, at.x, at.z);
    n.repath = prey ? 0.35 : 0.8;
  }
  const d = dist2d(n.x, n.z, at.x, at.z);
  // With nobody to chase they loom over whoever is left, suspiciously.
  if (d > (prey ? 0.75 : 1.7)) walk(game, n, prey ? CFG.control.speed : 1.6, dt);
  else face(n, at.x, at.z, dt);
  if (!prey) {
    if (game.random() < dt * 0.12) game.say(n, game.random.pick(SNIFFING), 2.5);
    return;
  }
  if (d < CFG.control.reach && n.swat <= 0 && at.y < 1.7) {
    n.swat = CFG.control.swing;
    game.swat(n, prey.id);
  }
}

export function createCast(venue, count, random) {
  const spots = random.shuffle(venue.hangouts.slice());
  const names = random.shuffle(NAMES.slice());
  const make = (...args) => person(random, ...args);
  const { host, guards, waiter } = venue.cast;
  const cast = [make('host', 'host', host.name, host.at, { area: host.area, yaw: Math.PI })];
  guards.forEach((g, i) => cast.push(make(`guard${i}`, 'guard', g.name, g.at, { rounds: g.rounds })));
  cast.push(make('waiter', 'waiter', waiter.name, waiter.at, { rounds: waiter.rounds }));
  for (let i = 0; i < count; i++) cast.push(make(`g${i}`, 'guest', names[i % names.length], spots[i % spots.length]));
  return cast;
}

export function npcSees(game, n, p, range = CFG.suspicion.sight) {
  if (n.state === 'down') return false;
  const dx = p.x - n.x;
  const dz = p.z - n.z;
  const d = Math.hypot(dx, dz);
  // In a power cut you only notice what you walk into.
  if (d > (game.event?.id === 'blackout' ? 1.3 : range)) return false;
  if (inStink(game, n.x, n.z) || inStink(game, p.x, p.z)) return false;
  if (d > 1.4) {
    const facing = Math.atan2(-dx, -dz);
    if (Math.abs(angleDiff(n.yaw, facing)) > CFG.suspicion.sightAngle) return false;
  }
  return canSee(game.tallSolids, n.x, 1.65, n.z, p.x, p.y ?? 1.2, p.z);
}

const face = (n, x, z, dt) => {
  const want = Math.atan2(-(x - n.x), -(z - n.z));
  n.yaw += angleDiff(n.yaw, want) * Math.min(1, dt * 9);
};

function goTo(game, n, x, z) {
  n.goal = [x, z];
  n.path = findPath(game.nav, n.x, n.z, x, z);
  n.stuck = 0;
}

// Advance along the path; returns true once there is nowhere left to go.
function walk(game, n, speed, dt) {
  if (!n.path.length) return true;
  const [tx, tz] = n.path[0];
  const dx = tx - n.x;
  const dz = tz - n.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.25) {
    n.path.shift();
    return n.path.length === 0;
  }
  face(n, tx, tz, dt);
  const step = Math.min(d, speed * dt);
  const bx = n.x;
  const bz = n.z;
  const moved = collideCircle(game.level.solids, n.x + (dx / d) * step, n.z + (dz / d) * step, 0.3, 0, 1.8);
  n.x = moved.x;
  n.z = moved.z;
  n.stuck = Math.hypot(n.x - bx, n.z - bz) < step * 0.3 ? n.stuck + dt : 0;
  if (n.stuck > 1) n.path = [];
  return false;
}

function wander(game, n) {
  const random = game.random;
  if (n.kind === 'host') {
    const [x0, x1, z0, z1] = n.area;
    goTo(game, n, x0 + random() * (x1 - x0), z0 + random() * (z1 - z0));
  } else if (n.rounds) {
    goTo(game, n, ...random.pick(n.rounds));
  } else {
    goTo(game, n, ...random.pick(game.level.venue.hangouts));
  }
  n.state = 'walk';
}

export const rest = (n, seconds) => {
  n.state = 'idle';
  n.t = seconds;
  n.path = [];
};

export function startTalk(game, n, kind) {
  n.state = 'approach';
  n.talkKind = kind;
  n.t = 9;
  n.repath = 0;
  game.talker = n.id;
}

// result: 'good', 'bad' (said something daft), 'silent' or 'gone'.
export function endTalk(game, n, result) {
  if (game.talker === n.id) game.talker = null;
  game.prompt = null;
  game.answer = '';
  n.chatCooldown = 30 + game.random() * 30;
  game.chatGap = 14;
  if (result === 'good') {
    game.say(n, n.talkKind === 'shake' ? 'What a firm handshake!' : game.random.pick(PLEASED));
    game.calm((n.talkKind === 'shake' ? 20 : 12) * game.mods.calm);
    game.conversationWon(n.talkKind);
  } else if (result === 'bad') {
    game.say(n, game.random.pick(OFFENDED));
    game.suspect(18, 'a very strange answer', n);
  } else if (result === 'silent') {
    game.say(n, game.random.pick(BORED));
    game.suspect(12, 'awkward silence', n);
  }
  // Fumble a handshake you still need and the host will try again in a bit.
  if (n.talkKind === 'shake' && result !== 'good' && game.tasks.some((t) => t.id === 'shake' && !t.done)) {
    game.greeted = false;
    n.shakeCooldown = 25;
  }
  rest(n, 2);
}

// Drop whatever conversation is going on (events and accidents interrupt).
export function interrupt(game) {
  const n = game.npcs.find((q) => q.id === game.talker);
  if (n) endTalk(game, n, 'gone');
}

function converse(game, n, dt) {
  const guy = game.guy;
  if (!guy) return endTalk(game, n, 'gone');
  const f = forward(guy.heading);
  const d = dist2d(n.x, n.z, guy.x, guy.z);

  if (n.state === 'approach') {
    n.t -= dt;
    n.repath -= dt;
    if (n.repath <= 0) {
      goTo(game, n, guy.x + f.x * 1.25, guy.z + f.z * 1.25);
      n.repath = 0.5;
    }
    walk(game, n, 2.1, dt);
    if (d < 1.8) {
      n.state = 'talk';
      n.path = [];
      game.answer = '';
      let text = 'Welcome! Welcome! *holds out hand*';
      if (n.talkKind === 'shake') {
        n.t = 14;
        game.prompt = { npc: n.id, kind: 'shake' };
      } else {
        // Reading four answers takes a moment.
        n.t = 14 + game.mods.replyTime;
        const { id, options } = pickDialog(game.level.venue.id, game.random, game.lastTopic);
        game.lastTopic = id;
        game.prompt = { npc: n.id, kind: 'chat', topic: id, options };
        text = dialogFor(id).q;
      }
      game.say(n, text, n.t);
    } else if (n.t <= 0) {
      endTalk(game, n, 'gone');
    }
    return undefined;
  }

  // Making noises at them buys a little time, but you still have to pick.
  n.t -= dt * (n.talkKind === 'chat' && game.headVoice() > 0.14 ? 0.5 : 1);
  face(n, guy.x, guy.z, dt);
  if (d > 3.8) return endTalk(game, n, 'silent');
  if (n.talkKind === 'shake') {
    const hand = shakeSpot(n);
    if (game.guyShaking(hand)) return endTalk(game, n, 'good');
  } else if (game.answer) {
    return endTalk(game, n, game.answer);
  }
  if (n.t <= 0) return endTalk(game, n, 'silent');
  return undefined;
}

export const shakeSpot = (n) => ({
  x: n.x - Math.sin(n.yaw) * 0.55,
  y: 1.15,
  z: n.z - Math.cos(n.yaw) * 0.55,
});

// Who is there to be angry at?
function findPrey(game, n) {
  let best = null;
  let bestD = Infinity;
  const panic = game.phase === 'panic';
  for (const p of game.players.values()) {
    if (p.inCoat || p.caught) continue;
    const at = { x: p.rac.x, y: p.rac.y + 0.3, z: p.rac.z };
    if (at.z > 8.2) continue; // the alley is the raccoons' business
    const d = dist2d(n.x, n.z, at.x, at.z);
    const range = panic || n.kind === 'guard' ? 11 : 6;
    if (d < bestD && d < range && npcSees(game, n, at, range)) {
      best = p.id;
      bestD = d;
    }
  }
  if (panic && game.guy && game.guy.z < 8.2 && game.event?.id !== 'blackout') {
    const d = dist2d(n.x, n.z, game.guy.x, game.guy.z);
    if (d < bestD) best = 'guy';
  }
  return best;
}

function chase(game, n, dt) {
  const prey = n.prey === 'guy' ? game.guy : game.players.get(n.prey);
  if (!prey || (n.prey !== 'guy' && (prey.inCoat || prey.caught))) return rest(n, 1);
  const at = n.prey === 'guy' ? prey : prey.rac;
  n.t -= dt;
  n.repath -= dt;
  if (at.z > 8.2) n.t = 0;
  if (n.repath <= 0) {
    goTo(game, n, at.x, Math.min(at.z, 7.4));
    n.repath = 0.35;
    if (npcSees(game, n, { x: at.x, y: (at.y || 0) + 0.4, z: at.z }, 11)) n.t = 3.5;
  }
  const d = dist2d(n.x, n.z, at.x, at.z);
  const speed = n.kind === 'guard' ? 3.8 : n.kind === 'host' ? 3.0 : 3.3;
  if (d > 0.8) walk(game, n, speed, dt);
  else face(n, at.x, at.z, dt);
  if (d < 1.1 && n.swat <= 0 && (at.y || 0) < 1.3) {
    n.swat = 1.3;
    game.swat(n, n.prey);
  }
  if (n.t <= 0) return rest(n, 1);
  return undefined;
}

// Peels, stink bombs and wind-up mice override whatever a guest had planned.
function distracted(game, n, dt) {
  if (n.state === 'down') {
    n.t -= dt;
    if (n.t <= 0) {
      rest(n, 1);
      n.cooldown = 1.5;
    }
    return true;
  }
  if (inStink(game, n.x, n.z)) {
    if (n.state !== 'flee') {
      if (game.talker === n.id) interrupt(game);
      const away = game.level.venue.hangouts
        .filter(([x, z]) => !inStink(game, x, z))
        .sort((a, b) => dist2d(n.x, n.z, ...a) - dist2d(n.x, n.z, ...b))[0];
      if (away) goTo(game, n, ...away);
      n.state = 'flee';
      game.say(n, game.random.pick(['WHAT is that SMELL?!', 'Oh, good heavens!', 'Who did that?!']), 2);
    }
  }
  if (n.state === 'flee') {
    if (walk(game, n, 2.8, dt)) rest(n, 2);
    return true;
  }
  const mouse = activeMouse(game);
  if (mouse && (n.state === 'lure' || (dist2d(n.x, n.z, mouse.x, mouse.z) < 8 && canSee(game.tallSolids, n.x, 1.6, n.z, mouse.x, 0.4, mouse.z)))) {
    if (n.state !== 'lure') {
      if (game.talker === n.id) interrupt(game);
      n.state = 'lure';
      n.repath = 0;
      game.say(n, game.random.pick(['A MOUSE!', 'Eek! Vermin!', 'Get it! Get it!']), 2);
    }
    n.repath -= dt;
    if (n.repath <= 0) {
      goTo(game, n, mouse.x, mouse.z);
      n.repath = 0.6;
    }
    if (dist2d(n.x, n.z, mouse.x, mouse.z) > 1) walk(game, n, 2.4, dt);
    else face(n, mouse.x, mouse.z, dt);
    return true;
  }
  if (n.state === 'lure') rest(n, 1);
  return false;
}

export function updateNpcs(game, dt) {
  game.chatGap -= dt;
  for (const n of game.npcs) {
    n.cooldown -= dt;
    n.swat -= dt;
    n.chatCooldown -= dt;
    n.shakeCooldown -= dt;
    if (distracted(game, n, dt)) continue;
    if (n.kind === 'control') {
      hunt(game, n, dt);
      continue;
    }

    if (n.state !== 'chase') {
      const prey = n.cooldown <= 0 && game.phase !== 'alley' ? findPrey(game, n) : null;
      if (prey) {
        if (game.talker === n.id) { game.talker = null; game.prompt = null; }
        n.state = 'chase';
        n.prey = prey;
        n.t = 4;
        n.repath = 0;
        if (prey !== 'guy') game.sighted(n, prey);
      }
    }

    if (n.state === 'chase') chase(game, n, dt);
    else if (n.state === 'approach' || n.state === 'talk') converse(game, n, dt);
    else if (n.state === 'walk') {
      if (walk(game, n, n.kind === 'waiter' ? 1.7 : 1.15, dt)) rest(n, 2 + game.random() * 6);
    } else {
      n.t -= dt;
      if (n.t <= 0) wander(game, n);
    }

    // Start a chat when the mysterious tall gentleman is nearby.
    const guy = game.guy;
    if (
      guy && game.phase === 'party' && !game.talker && !game.event && n.state !== 'chase' &&
      (n.kind === 'guest' || n.kind === 'host') && guy.z < 7.6
    ) {
      const d = dist2d(n.x, n.z, guy.x, guy.z);
      if (n.kind === 'host' && !game.greeted && n.shakeCooldown <= 0 && d < 6 && guy.z > 1.5) {
        game.greeted = true;
        startTalk(game, n, 'shake');
      } else if (game.chatGap <= 0 && n.chatCooldown <= 0 && d < 5 && npcSees(game, n, { x: guy.x, y: 1.6, z: guy.z })) {
        startTalk(game, n, 'chat');
      }
    }
  }

  // People shouldn't stand inside each other.
  for (let i = 0; i < game.npcs.length; i++) {
    for (let j = i + 1; j < game.npcs.length; j++) {
      const a = game.npcs[i];
      const b = game.npcs[j];
      if (a.state === 'down' || b.state === 'down') continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= 0.6 || d < 1e-4) continue;
      const push = (0.6 - d) / 2 / d;
      Object.assign(a, pick(collideCircle(game.level.solids, a.x - dx * push, a.z - dz * push, 0.3)));
      Object.assign(b, pick(collideCircle(game.level.solids, b.x + dx * push, b.z + dz * push, 0.3)));
    }
  }
}
const pick = ({ x, z }) => ({ x, z });
