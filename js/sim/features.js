// The contraptions that make each venue different.
import { canSee } from '../geo.js';
import { angleDiff, dist2d, round } from '../util.js';
import { handWorld, SIDES } from './body.js';

const SLOT_COST = 20;
const CAMERA_HALF = 0.42;

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const stations = (game, type) => game.features.filter((f) => f.type === type);

export function createFeatures(game) {
  const venue = game.level.venue;
  game.features = venue.stations.map((s) => ({ ...s, cool: 0 }));
  game.rock = venue.rock ? { ...venue.rock, t: 0, tilt: 0, next: venue.rock.waveEvery[0], wave: 0, dir: 1 } : null;
  game.camsOff = 0;
  for (const f of game.features) {
    if (f.type === 'piano') Object.assign(f, { notes: 0, applause: 0 });
    if (f.type === 'trex') Object.assign(f, { down: false, swipes: 0, solid: game.level.solids.find((s) => s.kind === 'trex') });
    if (f.type === 'idol') Object.assign(f, { item: [...game.items.values()].find((i) => i.type === 'idol'), grace: 0, state: 'safe' });
    if (f.type === 'laser') Object.assign(f, { live: true });
    if (f.type === 'slot') Object.assign(f, { reels: [0, 1, 2], spin: 0 });
    if (f.type === 'wheel') Object.assign(f, { angle: 0 });
    if (f.type === 'vault') Object.assign(f, { open: false, hold: 0, opened: false, solid: game.level.solids.find((s) => s.kind === 'vaultdoor') });
    if (f.type === 'camera') Object.assign(f, { base: Math.atan2(-(f.look[0] - f.x), -(f.look[1] - f.z)), yaw: 0 });
  }
  game.clock = 0;
}

// Is a security camera looking at this point?
export function cameraSees(game, x, y, z) {
  if (game.camsOff > 0 || game.event?.id === 'blackout') return false;
  return stations(game, 'camera').some((c) => {
    if (dist2d(c.x, c.z, x, z) > c.range) return false;
    if (Math.abs(angleDiff(c.yaw, Math.atan2(-(x - c.x), -(z - c.z)))) > CAMERA_HALF) return false;
    return canSee(game.tallSolids, c.x, 2.9, c.z, x, y, z);
  });
}

// A raccoon pressing E near something. Returns true if it did something.
export function raccoonStation(game, player) {
  const breaker = stations(game, 'breaker')[0];
  if (breaker && dist2d(player.rac.x, player.rac.z, breaker.x, breaker.z) < 1.1 && game.camsOff <= 0) {
    game.camsOff = 25;
    game.io.broadcast({ t: 'ev', e: 'breaker', x: breaker.x, z: breaker.z, name: player.name });
    return true;
  }
  return false;
}

export function swipeStation(game, x, z) {
  const trex = stations(game, 'trex')[0];
  if (!trex || trex.down) return;
  const s = trex.solid;
  if (x > s.x0 - 0.3 && x < s.x1 + 0.3 && z > s.z0 - 0.3 && z < s.z1 + 0.3 && ++trex.swipes >= 3) collapse(game, trex);
}

function collapse(game, trex) {
  trex.down = true;
  const spawned = [];
  const drop = (type, i, total) => {
    const a = (i / total) * Math.PI * 2;
    const item = game.spawnItem(type, trex.x + Math.cos(a) * 1.75, 1.2 + (i % 3) * 0.4, trex.z + Math.sin(a) * 1.9);
    item.body.setAngvel({ x: game.random() * 6 - 3, y: game.random() * 6 - 3, z: game.random() * 6 - 3 }, true);
    spawned.push([item.id, type, ...game.itemTransform(item)]);
  };
  for (let i = 0; i < 7; i++) drop('bone', i, 8);
  drop('skull', 7, 8);
  game.io.broadcast({ t: 'ev', e: 'collapse', x: trex.x, z: trex.z, items: spawned });
  game.progress('dino', 1);
  game.witness(28, 'murdering a dinosaur');
}

function alarm(game, why, amount, x, z) {
  game.io.broadcast({ t: 'ev', e: 'alarm', x, z });
  game.suspect(amount, why);
}

// Did the move from a to b cross the segment of a laser?
function crosses(a, b, l) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const p = [l.x0, l.z0];
  const q = [l.x1, l.z1];
  return side(p, q, a) * side(p, q, b) <= 0 && side(a, b, p) * side(a, b, q) <= 0;
}

// Any paw closed around a control?
const gripping = (game, point, reach = 0.5) =>
  !!game.guy && SIDES.some((side) => game.grip[side] && !game.held[side] && dist3(handWorld(game.guy, side), point) < reach);

function setSolid(game, solid, present) {
  const list = game.level.solids;
  const at = list.indexOf(solid);
  if (present === at >= 0) return;
  if (present) list.push(solid);
  else list.splice(at, 1);
  game.solidColliders.get(solid).setEnabled(present);
  game.rebuildGeometry();
}

const TICK = {
  piano(game, f) {
    if (f.cool > 0 || !gripping(game, f, 0.55)) return;
    f.cool = 0.25;
    f.notes++;
    game.io.broadcast({ t: 'ev', e: 'note', x: f.x, z: f.z, note: Math.floor(game.random() * 8) });
    game.progress('piano', 1);
    if (f.notes % 10 === 0 && f.applause < 3) {
      f.applause++;
      game.bonus += 25;
      game.calm(10);
      game.io.broadcast({ t: 'ev', e: 'applause', x: f.x, z: f.z });
    }
  },

  wheel(game, f, dt) {
    if (f.cool > 26) f.angle += dt * 9;
    if (f.cool > 0 || !game.rock || !gripping(game, f, 0.55)) return;
    f.cool = 30;
    game.rock.next = Math.min(game.rock.next, 2.2);
    game.io.broadcast({ t: 'ev', e: 'toast', text: 'Somebody spun the ship’s wheel. BRACE.' });
  },

  trex(game, f) {
    const b = game.guy;
    if (f.down || !b) return;
    const s = f.solid;
    const d = Math.hypot(b.x - Math.max(s.x0, Math.min(s.x1, b.x)), b.z - Math.max(s.z0, Math.min(s.z1, b.z)));
    if (d < 0.45 && game.lastBump > 1.1) collapse(game, f);
  },

  idol(game, f, dt) {
    if (f.state === 'done' || !f.item) return;
    if (f.state === 'safe') {
      const gone = !game.items.has(f.item.id);
      const p = gone ? null : f.item.body.translation();
      if (gone || f.item.carried || dist2d(p.x, p.z, f.x, f.z) > 0.32 || p.y > f.top + 0.45) {
        f.state = 'lifted';
        f.grace = 2.5;
      }
      return;
    }
    // Something of similar smugness has to take its place, and quickly.
    const swapped = [...game.items.values()].some((it) => {
      if (it === f.item || it.carried || Object.values(game.held).includes(it.id)) return false;
      const p = it.body.translation();
      return Math.abs(p.x - f.x) < 0.36 && Math.abs(p.z - f.z) < 0.36 && p.y > f.top && p.y < f.top + 0.6;
    });
    f.grace -= dt;
    if (swapped) {
      f.state = 'done';
      game.bonus += 150;
      game.progress('idol', 1);
      game.io.broadcast({ t: 'ev', e: 'toast', text: 'The smoothest swap in history. +$150' });
    } else if (f.grace <= 0) {
      f.state = 'done';
      alarm(game, 'the idol alarm', 45, f.x, f.z);
    }
  },

  laser(game, f) {
    f.live = (game.clock + f.phase) % (f.on + f.off) < f.on;
    if (!f.live || f.cool > 0) return;
    let hit = false;
    const b = game.guy;
    if (b && game.guyWas && b.hop < 0.16 && crosses(game.guyWas, [b.x, b.z], f)) hit = true;
    for (const p of game.players.values()) {
      if (!p.inCoat && !p.caught && p.was && p.rac.y < 0.3 && crosses(p.was, [p.rac.x, p.rac.z], f)) hit = true;
    }
    if (!hit) return;
    f.cool = 3;
    alarm(game, 'tripping a laser', 28, (f.x0 + f.x1) / 2, f.z0);
  },

  camera(game, f) {
    f.yaw = f.base + Math.sin((game.clock / f.period) * Math.PI * 2) * f.sweep;
  },

  slot(game, f, dt) {
    if (f.spin > 0) {
      f.spin -= dt;
      if (f.spin <= 0) payOut(game, f);
      return;
    }
    if (f.cool > 0 || !gripping(game, f, 0.55)) return;
    f.cool = 2.4;
    if (game.stash < SLOT_COST) {
      game.io.broadcast({ t: 'ev', e: 'toast', text: `The slots want $${SLOT_COST}. Put something in the coat first.` });
      return;
    }
    game.stash -= SLOT_COST;
    f.spin = 1.4;
    game.progress('slots', 1);
    game.io.broadcast({ t: 'ev', e: 'spin', x: f.x, z: f.z });
  },

  vault(game, f, dt) {
    const pressed = f.buttons.some(([x, z]) => {
      if (game.guy && dist2d(game.guy.x, game.guy.z, x, z) < 0.6) return true;
      for (const p of game.players.values()) {
        if (!p.inCoat && !p.caught && p.rac.y < 0.3 && dist2d(p.rac.x, p.rac.z, x, z) < 0.55) return true;
      }
      for (const it of game.items.values()) {
        if (it.carried || it.def.mass < 1.5) continue;
        const q = it.body.translation();
        if (q.y < 0.8 && dist2d(q.x, q.z, x, z) < 0.55) return true;
      }
      return false;
    });
    f.hold = pressed ? 5 : f.hold - dt;
    if (pressed && !f.open) {
      f.open = true;
      setSolid(game, f.solid, false);
      game.io.broadcast({ t: 'ev', e: 'vault', open: true, x: 4, z: -13 });
      if (!f.opened) game.progress('vault', 1);
      f.opened = true;
    } else if (f.open && f.hold <= 0) {
      // Never slam it on somebody standing in the doorway.
      const s = f.solid;
      const inWay = (x, z, r) => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r;
      const blocked =
        (game.guy && inWay(game.guy.x, game.guy.z, 0.45)) ||
        [...game.players.values()].some((p) => !p.inCoat && inWay(p.rac.x, p.rac.z, 0.3)) ||
        [...game.items.values()].some((it) => !it.carried && inWay(it.body.translation().x, it.body.translation().z, 0.3));
      if (blocked) return;
      f.open = false;
      setSolid(game, f.solid, true);
      game.io.broadcast({ t: 'ev', e: 'vault', open: false, x: 4, z: -13 });
    }
  },
};

function payOut(game, f) {
  const roll = game.random();
  let win = 0;
  const any = () => Math.floor(game.random() * 4);
  const s = 1 + any();
  if (roll < 0.04) { win = 300; f.reels = [0, 0, 0]; }
  else if (roll < 0.15) { win = 60; f.reels = [s % 5 || 1, s % 5 || 1, s % 5 || 1]; }
  else if (roll < 0.34) { win = 30; f.reels = [s, s, (s % 4) + 1]; }
  else f.reels = [s, (s % 4) + 1, ((s + 1) % 4) + 1];
  game.stash += win;
  game.io.broadcast({ t: 'ev', e: 'slotwin', x: f.x, z: f.z, win });
  if (win >= 300) game.witness(16, 'hitting the jackpot');
}

function tickRock(game, dt) {
  const r = game.rock;
  r.t += dt;
  let tilt = Math.sin((r.t / r.period) * Math.PI * 2) * r.amp;
  if (r.wave > 0) {
    r.wave -= dt;
    tilt += Math.sin((1 - Math.max(0, r.wave) / 2.8) * Math.PI) * r.waveAmp * r.dir;
    if (r.wave <= 0) {
      // Survived it without falling apart?
      if (r.rode && game.guy && game.guy.z < 7.6 && game.guy.born === r.rode) game.progress('wave', 1);
      r.rode = null;
    }
  } else {
    r.next -= dt;
    if (r.next <= 0) {
      r.wave = 2.8;
      r.dir = game.random() < 0.5 ? -1 : 1;
      r.next = r.waveEvery[0] + game.random() * (r.waveEvery[1] - r.waveEvery[0]);
      r.rode = game.guy ? game.guy.born : null;
      game.io.broadcast({ t: 'ev', e: 'wave', dir: r.dir });
      for (const item of game.items.values()) {
        if (item.carried) continue;
        const m = item.def.mass * (0.5 + game.random());
        item.body.applyImpulse({ x: r.dir * m * 1.1, y: m * 0.5, z: (game.random() - 0.5) * m }, true);
      }
    }
  }
  r.tilt = tilt;
  game.world.gravity = { x: 9.81 * Math.sin(tilt) * 1.4, y: -9.81, z: 0 };
}

export function tickFeatures(game, dt) {
  game.clock += dt;
  game.camsOff -= dt;
  if (game.rock) tickRock(game, dt);
  for (const f of game.features) {
    f.cool -= dt;
    TICK[f.type]?.(game, f, dt);
  }
  game.guyWas = game.guy ? [game.guy.x, game.guy.z] : null;
  for (const p of game.players.values()) p.was = p.inCoat || p.caught ? null : [p.rac.x, p.rac.z];
}

// What clients need in order to draw it all.
export function featureSnapshot(game) {
  const out = {};
  if (game.rock) {
    out.tilt = round(game.rock.tilt, 1000);
    out.warn = game.rock.wave <= 0 && game.rock.next < 3 ? 1 : 0;
  }
  const trex = stations(game, 'trex')[0];
  if (trex) out.trex = trex.down ? 1 : 0;
  const vault = stations(game, 'vault')[0];
  if (vault) out.vault = vault.open ? 1 : 0;
  const lasers = stations(game, 'laser');
  if (lasers.length) out.las = lasers.map((l) => (l.live ? 1 : 0));
  const cams = stations(game, 'camera');
  if (cams.length) {
    out.cam = cams.map((c) => round(c.yaw, 1000));
    out.off = game.camsOff > 0 ? 1 : 0;
  }
  const slots = stations(game, 'slot');
  if (slots.length) out.slots = slots.map((s) => [...s.reels, s.spin > 0 ? 1 : 0]);
  const wheel = stations(game, 'wheel')[0];
  if (wheel) out.wheel = round(wheel.angle, 100);
  return out;
}
