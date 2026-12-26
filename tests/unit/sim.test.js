import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { createBody, stepBody, leanAmount } from '../../js/sim/body.js';
import { buildLevel } from '../../js/level.js';
import { buildNav, findPath } from '../../js/nav.js';
import { HostGame } from '../../js/sim/host.js';
import { K } from '../../js/sim/protocol.js';
import { rng } from '../../js/util.js';

await R.init();

const idle = { walk: 0, turn: 0, run: false, arms: {} };
const run = (body, seconds, input, solids = [], random = rng(1), load = {}) => {
  let fell = false;
  for (let i = 0; i < seconds * 60; i++) {
    fell ||= stepBody(body, 1 / 60, input, solids, load, random).fell;
    if (fell) break;
  }
  return fell;
};

test('standing still is stable', () => {
  for (let seed = 1; seed <= 20; seed++) {
    assert.equal(run(createBody(0, 0), 60, idle, [], rng(seed)), false, `fell with seed ${seed}`);
  }
});

test('walking in a straight line rarely needs saving', () => {
  let falls = 0;
  for (let seed = 1; seed <= 40; seed++) {
    if (run(createBody(0, 0), 12, { ...idle, walk: 1 }, [], rng(seed))) falls++;
  }
  assert.ok(falls <= 3, `fell ${falls}/40 times just walking`);
});

test('sprinting into a wall knocks the whole guy over', () => {
  const wall = [{ x0: -5, x1: 5, z0: -6.2, z1: -6, y0: 0, y1: 3 }];
  let falls = 0;
  for (let seed = 1; seed <= 20; seed++) {
    if (run(createBody(0, 0), 4, { ...idle, walk: 1, run: true }, wall, rng(seed))) falls++;
  }
  assert.ok(falls >= 15, `only fell ${falls}/20 times`);
});

test('heavy arms tip the guy and a counter-leaning head saves him', () => {
  const reach = (b) => ({ left: { x: b.x - 0.3, y: 1.4, z: b.z - 3 }, right: { x: b.x + 0.3, y: 1.4, z: b.z - 3 } });
  const load = { left: 9, right: 9 };
  const a = createBody(0, 0);
  assert.equal(run(a, 6, { ...idle, arms: reach(a) }, [], rng(3), load), true);
  const b = createBody(0, 0);
  assert.equal(run(b, 6, { ...idle, arms: reach(b), lean: { x: 0, y: -1 } }, [], rng(3), load), false);
  assert.ok(leanAmount(b) < 0.6);
});

test('every hangout is reachable from the front door', () => {
  const { solids, venue } = buildLevel('mansion', 7);
  const nav = buildNav(solids);
  for (const [x, z] of venue.hangouts) {
    const path = findPath(nav, 0, 6.5, x, z);
    assert.ok(path.length, `no path to ${x},${z}`);
  }
});

const makeGame = (names) => {
  const inbox = [];
  const game = new HostGame(R, { send: (id, m) => inbox.push([id, m]), broadcast: (m) => inbox.push(['*', m]) }, { seed: 42, campaign: { venue: 'mansion' } });
  names.forEach((n, i) => game.addPlayer(`p${i}`, n));
  game.startHeist();
  return { game, inbox, events: (e) => inbox.filter(([, m]) => m.e === e) };
};
const step = (game, seconds) => { for (let i = 0; i < seconds * 60; i++) game.tick(1 / 60); };
const climbAll = (game) => {
  for (const p of game.players.values()) {
    p.rac = { x: game.coatPos.x, y: 0, z: game.coatPos.z, yaw: 0, moving: 0 };
    game.act(p, 'use');
  }
  step(game, 1.5);
};

test('raccoons climb into the coat in order and become one guy', () => {
  const { game } = makeGame(['a', 'b', 'c', 'd']);
  climbAll(game);
  assert.ok(game.guy, 'the guy should be standing');
  assert.deepEqual(['p0', 'p1', 'p2', 'p3'].map((id) => game.rolesOf(id)[0]), ['legs', 'left', 'right', 'head']);
});

test('a solo raccoon gets every body part', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  assert.deepEqual(game.rolesOf('p0'), ['legs', 'left', 'right', 'head']);
});

test('walking into the house starts the party; falling spills everyone', () => {
  const { game, events } = makeGame(['a', 'b']);
  climbAll(game);
  game.handle('p0', { t: 'in', k: K.FWD, y: 0, p: 0, m: 0, a: null });
  step(game, 3.2);
  assert.equal(game.phase, 'party', `guy at z=${game.guy?.z}`);
  game.guy.lx = 1;
  step(game, 0.1);
  assert.equal(game.guy, null);
  assert.equal(game.coat.length, 0);
  assert.equal(events('fall').length, 1);
  assert.ok([...game.players.values()].every((p) => !p.inCoat));
});

test('an arm can grab loot and pocket it', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  const loot = game.spawnItem('wallet', game.guy.x, 1.0, game.guy.z - 0.8);
  loot.body.setGravityScale(0, true);
  game.handle('p0', { t: 'in', k: 0, y: 0, p: 0, m: 0, a: [0, 1.0, 0.8] });
  step(game, 1);
  game.act(game.players.get('p0'), 'grab', 'right');
  step(game, 1);
  assert.equal(game.held.right, loot.id);
  game.act(game.players.get('p0'), 'pocket');
  assert.equal(game.stash, 38);
  assert.equal(game.items.has(loot.id), false);
});

test('feeding the head scores the snack', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  const snack = game.spawnItem('cupcake', game.guy.x, 1.1, game.guy.z - 0.8);
  snack.body.setGravityScale(0, true);
  const p = game.players.get('p0');
  game.handle('p0', { t: 'in', k: 0, y: 0, p: 0, m: 0, a: [0, 1.1, 0.8] });
  step(game, 0.8);
  game.act(p, 'grab', 'right');
  step(game, 1);
  assert.equal(game.held.right, snack.id);
  game.handle('p0', { t: 'in', k: K.FEED, y: 0, p: 0, m: 0, a: [0, 1.1, 0.8] });
  step(game, 1.2);
  game.act(p, 'bite');
  assert.equal(game.eaten, 10);
});

test('a paw can reach things lying flat on a table', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  Object.assign(game.guy, { x: -8.42, z: -2.9, heading: Math.PI / 2, age: 0 });
  const spoon = game.spawnItem('spoon', -9.2, 0.89, -2.9);
  const p = game.players.get('p0');
  game.handle('p0', { t: 'in', k: 0, y: 0, p: 0, m: 0, a: [0, 0.89, 0.78] });
  step(game, 1);
  game.act(p, 'grab', 'right');
  step(game, 1);
  assert.equal(game.held.right, spoon.id);
});

const scamper = (game, id, x, z) => {
  const p = game.players.get(id);
  game.handle(id, { t: 'in', k: 0, y: 0, p: 0, m: 0, a: null, e: p.epoch, r: [x, 0, z, 0, 0] });
};

test('two swats crate a raccoon, and a friend can break them out', () => {
  const { game, events } = makeGame(['a', 'b']);
  game.phase = 'party';
  const guard = game.npcs.find((n) => n.kind === 'guard');
  const p = game.players.get('p0');
  game.swat(guard, 'p0');
  p.stun = 0;
  game.swat(guard, 'p0');
  assert.equal(p.caught, true);
  assert.equal(events('caught').length, 1);
  scamper(game, 'p1', -4.2, 6.6);
  game.act(game.players.get('p1'), 'use');
  assert.equal(p.caught, false);
});

test('a raccoon can carry loot in its mouth and stuff it in the coat', () => {
  const { game } = makeGame(['a', 'b']);
  const wallet = game.spawnItem('wallet', 3, 0.05, 12);
  step(game, 0.5);
  const p = game.players.get('p0');
  scamper(game, 'p0', 3, 12.2);
  game.act(p, 'use');
  assert.equal(p.mouthItem, wallet.id);
  scamper(game, 'p0', game.coatPos.x + 0.3, game.coatPos.z);
  game.act(p, 'use');
  assert.equal(game.stash, 38);
  assert.equal(p.mouthItem, null);
});

test('walking the coat back out ends the round with the loot banked', () => {
  const { game, events } = makeGame(['a']);
  climbAll(game);
  step(game, 3);
  assert.equal(game.phase, 'alley', 'standing outside is not leaving');
  game.guy.z = 5;
  game.guy.x = 0;
  step(game, 0.2);
  assert.equal(game.phase, 'party');
  game.stash = 400;
  game.guy.z = 12;
  step(game, 2.5);
  assert.equal(game.phase, 'results');
  const [, result] = events('results')[0];
  assert.equal(result.met, true);
  assert.equal(result.coatLoot, 400);
  game.handle('p0', { t: 'next' });
  assert.equal(game.phase, 'club');
  assert.equal(game.night, 2);
});

test('a lone scout going inside and coming back does not end the night', () => {
  const { game } = makeGame(['a', 'b']);
  scamper(game, 'p0', 0, 6);
  step(game, 0.5);
  assert.equal(game.phase, 'party');
  scamper(game, 'p0', 0, 12);
  step(game, 4);
  assert.equal(game.phase, 'party');
});

test('after a bust, dragging the coat outside saves the loot', () => {
  const { game, events } = makeGame(['a']);
  climbAll(game);
  Object.assign(game.guy, { x: 0, z: 6.5 });
  step(game, 0.2);
  game.stash = 300;
  game.suspect(500, 'testing');
  game.act(game.players.get('p0'), 'bail');
  assert.equal(game.guy, null);
  const p = game.players.get('p0');
  for (let z = 6.5; z < 11.5; z += 0.04) {
    game.handle('p0', { t: 'in', k: K.DRAG, y: 0, p: 0, m: 0, a: null, e: p.epoch, r: [0, 0, z + 0.7, 0, 1] });
    game.tick(1 / 60);
    p.stun = 0;
    if (game.phase === 'results') break;
  }
  step(game, 3);
  const [, result] = events('results')[0];
  assert.equal(result.coatLoot, 300);
});

test('a head-and-arm player keeps arms down until they click', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  game.handle('p0', { t: 'in', k: 0, y: 0, p: 0, m: 0, a: [0, 1.4, 1.4] });
  step(game, 1);
  const reach = () => -game.guy.hands.right.z;
  const resting = reach();
  game.act(game.players.get('p0'), 'grab', 'right');
  step(game, 1);
  assert.ok(reach() > resting + 0.6, `arm did not reach out: ${resting} -> ${reach()}`);
});

test('a paw aimed at one thing ignores what it passes on the way', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  const { x, z } = game.guy;
  const inTheWay = game.spawnItem('wallet', x + 0.34, 1.25, z - 0.45);
  const meant = game.spawnItem('wallet', x + 0.34, 1.3, z - 1.25);
  for (const item of [inTheWay, meant]) item.body.setGravityScale(0, true);
  game.handle('p0', { t: 'in', k: 0, y: 0, p: 0, m: 0, a: [0.34, 1.3, 1.25] });
  game.act(game.players.get('p0'), 'grab', 'right');
  step(game, 1);
  assert.equal(game.held.right, meant.id);
});

test('suspicion at 100 busts the party, and the round ends with results', () => {
  const { game, events } = makeGame(['a', 'b']);
  climbAll(game);
  game.phase = 'party';
  game.suspect(500, 'testing');
  assert.equal(game.phase, 'panic');
  step(game, 20);
  assert.equal(game.phase, 'panic', 'the officers have arrived, but nothing has ended');
  assert.equal(game.susp, 100, 'and nobody has forgotten what they saw');
  game.time = 1;
  step(game, 2);
  assert.equal(game.phase, 'results');
  assert.equal(events('results').length, 1);
  game.handle('p0', { t: 'next' });
  assert.equal(game.phase, 'club');
  assert.equal(game.night, 1);
});

test('the coat can walk out past the officers', () => {
  const { game } = makeGame(['a']);
  climbAll(game);
  Object.assign(game.guy, { x: 0, z: 4, heading: Math.PI }); // in the foyer, facing the door
  Object.assign(game, { phase: 'party', npcs: [] });
  game.suspect(500, 'testing');
  step(game, 17);
  assert.equal(game.npcs.filter((n) => n.kind === 'control' && n.z < 9).length, 2, 'both are between him and the door');
  game.handle('p0', { t: 'in', k: K.FWD, y: Math.PI, p: 0, m: 0, a: null });
  step(game, 6);
  assert.equal(game.phase, 'results', `stuck at z=${game.guy?.z}`);
});

test('a full house simulates for two minutes without trouble', () => {
  const { game } = makeGame(['a', 'b', 'c', 'd']);
  climbAll(game);
  const random = rng(99);
  for (let i = 0; i < 120 * 60 && game.phase !== 'results'; i++) {
    if (i % 30 === 0) {
      for (const p of game.players.values()) {
        game.handle(p.id, { t: 'in', k: random.int(128), y: random() - 0.5, p: random() - 0.5, m: random() * 0.3, a: [random() - 0.5, random() * 2, random() * 1.5] });
        const acts = ['grab', 'drop', 'pocket', 'bite', 'use', 'swipe', 'hop', 'stand'];
        game.act(p, random.pick(acts), random.pick(['left', 'right']));
        if (!p.inCoat && !p.caught && random() < 0.5) {
          p.rac = { x: game.coatPos.x, y: 0, z: game.coatPos.z, yaw: random() * 6, moving: 1 };
          game.act(p, 'use');
        }
      }
    }
    game.tick(1 / 60);
    if (i % 3 === 0) {
      const snap = game.snapshot();
      if (i % 600 === 0) assert.ok(JSON.stringify(snap).length < 16000, 'snapshot fits one data-channel message');
    }
  }
  for (const item of game.items.values()) {
    const p = item.body.translation();
    assert.ok(Number.isFinite(p.x + p.y + p.z), `${item.type} went to NaN`);
  }
  assert.ok(JSON.stringify(game.snapshot(true)).length < 16000);
  assert.ok(JSON.stringify(game.levelMessage()).length < 16000);
});
