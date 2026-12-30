// Things bought from the black market and used mid-party.
import { GADGETS } from '../progress.js';
import { collideCircle } from '../geo.js';
import { dist2d } from '../util.js';
import { forward, kick } from './body.js';
import { interrupt } from './npc.js';

export const STINK_RADIUS = 2.8;
const LIFE = { banana: 60, stink: 9, mouse: 10 };

export const inStink = (game, x, z) =>
  !!game.gadgets?.some((g) => g.type === 'stink' && dist2d(g.x, g.z, x, z) < STINK_RADIUS);
export const activeMouse = (game) => game.gadgets?.find((g) => g.type === 'mouse') || null;

export function useGadget(game, player, type) {
  if (!Object.hasOwn(GADGETS, type) || game.phase === 'club' || game.phase === 'results') return false;
  const me = game.profile(player);
  const slot = me.pockets.indexOf(type);
  if (slot < 0) return false;
  let from;
  if (player.inCoat) {
    if (!game.guy) return false;
    from = { x: game.guy.x, z: game.guy.z, yaw: game.guy.heading };
  } else {
    if (player.caught) return false;
    from = { x: player.rac.x, z: player.rac.z, yaw: player.rac.yaw };
  }

  if (type === 'moustache') {
    if (game.phase !== 'party') return false;
    game.calm(40);
  } else {
    // Peels go behind you, everything else goes ahead.
    const f = forward(from.yaw);
    const ahead = type === 'banana' ? -0.75 : type === 'mouse' ? 0.6 : 1.4;
    const at = collideCircle(game.level.solids, from.x + f.x * ahead, from.z + f.z * ahead, 0.2, 0, 0.5);
    game.gadgets.push({ id: game.nextGadgetId++, type, x: at.x, z: at.z, yaw: from.yaw, age: 0 });
  }
  me.pockets.splice(slot, 1);
  game.save();
  game.io.broadcast({ t: 'ev', e: 'gadget', type, x: from.x, z: from.z, name: player.name });
  return true;
}

export function tickGadgets(game, dt) {
  for (const g of [...game.gadgets]) {
    g.age += dt;
    let spent = g.age > LIFE[g.type];
    if (g.type === 'mouse' && !spent) {
      const f = forward(g.yaw);
      const moved = collideCircle(game.level.solids, g.x + f.x * 1.7 * dt, g.z + f.z * 1.7 * dt, 0.15, 0, 0.3, 0);
      g.x = moved.x;
      g.z = moved.z;
      if (moved.hit) g.yaw += Math.PI * (0.6 + game.random() * 0.8);
      else g.yaw += (game.random() - 0.5) * dt * 6;
    } else if (g.type === 'banana' && g.age > 0.6) {
      spent = slip(game, g) || spent;
    }
    if (spent) game.gadgets.splice(game.gadgets.indexOf(g), 1);
  }
}

function slip(game, peel) {
  const n = game.npcs.find(
    (q) => q.state !== 'down' && q.path.length && dist2d(q.x, q.z, peel.x, peel.z) < 0.5,
  );
  if (n) {
    if (game.talker === n.id) interrupt(game);
    n.state = 'down';
    n.t = 4.5;
    n.path = [];
    game.io.broadcast({ t: 'ev', e: 'slip', x: n.x, z: n.z });
    game.say(n, game.random.pick(['WHOOOOA!', 'My hip!', 'Who eats bananas at a gala?!']), 2.5);
    game.track('slip', 1);
    game.calm(8); // everyone is looking at them instead
    return true;
  }
  const b = game.guy;
  if (b && peel.age > 1.6 && dist2d(b.x, b.z, peel.x, peel.z) < 0.35 && Math.hypot(b.vx, b.vz) > 0.8) {
    kick(b, b.vx * 1.4, b.vz * 1.4);
    b.age = 2;
    game.io.broadcast({ t: 'ev', e: 'slip', x: b.x, z: b.z });
    return true;
  }
  return false;
}
