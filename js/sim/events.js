// Party games that interrupt the heist and force the whole crew to coordinate.
import { EVENTS, TASK_BONUS } from './protocol.js';
import { handWorld, leanAmount, SIDES } from './body.js';
import { interrupt } from './npc.js';

const POOL = Object.keys(EVENTS);
export const DRINKS = ['punch', 'champagne', 'bottle'];

export function resetEvents(game) {
  game.event = null;
  game.eventWait = 28 + game.random() * 14;
  game.lastEvent = '';
}

export function startEvent(game, id) {
  const def = EVENTS[id];
  interrupt(game);
  game.event = { id, phase: def.warn ? 'warn' : 'live', t: def.warn || def.live, failed: false, said: false, score: 0 };
  game.lastEvent = id;
  game.io.broadcast({ t: 'ev', e: 'party', id });
}

// Lean towards events that an unfinished objective needs.
function pickEvent(game) {
  const wanted = game.tasks.filter((t) => !t.done && EVENTS[t.id] && t.id !== game.lastEvent).map((t) => t.id);
  if (wanted.length && game.random() < 0.7) return game.random.pick(wanted);
  return game.random.pick(POOL.filter((id) => id !== game.lastEvent));
}

function end(game, ok, blame) {
  const { id } = game.event;
  game.event = null;
  if (id !== 'blackout') {
    if (ok) {
      game.bonus += Math.round((TASK_BONUS - 10) * game.mods.showbiz);
      game.calm(18);
      game.progress(id, 1);
      game.track('party', 1);
    } else if (blame) {
      game.suspect(14, blame);
    }
  }
  game.io.broadcast({ t: 'ev', e: 'partyEnd', id, ok });
}

export function tickEvents(game, dt) {
  if (game.phase !== 'party') {
    game.event = null;
    return;
  }
  const b = game.guy;
  const inside = b && b.z < 7.6;
  const e = game.event;
  if (!e) {
    if (!inside) return;
    game.eventWait -= dt;
    if (game.eventWait <= 0) {
      startEvent(game, pickEvent(game));
      game.eventWait = 40 + game.random() * 25;
    }
    return;
  }
  e.t -= dt;
  // Falling apart mid-game is its own punishment.
  if (!inside) {
    if (e.id !== 'blackout') end(game, false);
    else if (e.t <= 0) end(game, true);
    return;
  }

  const speed = Math.hypot(b.vx, b.vz);
  const paws = Math.max(b.hands.left.speed, b.hands.right.speed);
  const lean = leanAmount(b);

  if (e.id === 'photo') {
    if (game.headVoice() > 0.14) e.said = true;
    if (e.t <= 0) {
      game.io.broadcast({ t: 'ev', e: 'flash' });
      const still = speed < 0.3 && lean < 0.3 && paws < 2;
      end(game, still && e.said, still ? 'not smiling in a photo' : 'a very blurry photo');
    }
    return;
  }

  if (e.phase === 'warn') {
    if (e.t <= 0) {
      e.phase = 'live';
      e.t = EVENTS[e.id].live;
    }
    return;
  }

  if (e.id === 'statues') {
    const loud = game.coat.some((id) => game.players.get(id).input.mic > 0.5);
    const walking = (game.owner('legs')?.input.keys || 0) & 15;
    if (walking || speed > 0.45 || paws > 1.4 || lean > 0.45 || loud) {
      e.failed = true;
      game.suspect(8 * dt, 'moving during statues');
    }
    if (e.t <= 0) end(game, !e.failed, 'moving during statues');
  } else if (e.id === 'toast') {
    const raised = SIDES.some((side) => {
      const item = game.items.get(game.held[side]);
      return item && DRINKS.includes(item.type) && handWorld(b, side).y > 2.02;
    });
    if (raised) {
      game.io.broadcast({ t: 'ev', e: 'cheers', x: b.x, z: b.z });
      end(game, true);
    } else if (e.t <= 0) end(game, false, 'snubbing the toast');
  } else if (e.id === 'dance') {
    if (speed > 0.6 || paws > 1.6 || lean > 0.22) e.score += dt;
    else if (e.t < 5) game.suspect(4 * dt, 'standing very still');
    if (e.t <= 0) end(game, e.score > 3.5, 'refusing to dance');
  } else if (e.t <= 0) {
    end(game, true);
  }
}
