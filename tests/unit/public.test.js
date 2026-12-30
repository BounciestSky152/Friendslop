import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { HostGame, PUBLIC_RESULTS_SECONDS, PUBLIC_CLUB_SECONDS, IDLE_SECONDS } from '../../js/sim/host.js';

await R.init();

const step = (game, seconds) => { for (let i = 0; i < seconds * 60; i++) game.tick(1 / 60); };
const makeGame = (open, names = ['a', 'b'], { heist = true } = {}) => {
  const inbox = [];
  const game = new HostGame(R, { send: (id, m) => inbox.push(m), broadcast: (m) => inbox.push(m) }, { seed: 5, open });
  names.forEach((n, i) => game.addPlayer(`p${i}`, n));
  if (heist) game.startHeist();
  return { game, events: (e) => inbox.filter((m) => m.e === e) };
};
const climb = (game, ...ids) => {
  for (const id of ids) {
    const p = game.players.get(id);
    p.rac = { x: game.coatPos.x, y: 0, z: game.coatPos.z, yaw: 0, moving: 0 };
    game.act(p, 'use');
  }
};
const input = (game, id, k, yaw = 0) => game.handle(id, { t: 'in', k, y: yaw, p: 0, m: 0, a: null });

test('a public room starts the next night by itself', () => {
  for (const open of [true, false]) {
    const { game, events } = makeGame(open);
    game.finish('time');
    assert.equal(events('results')[0].auto, open ? PUBLIC_RESULTS_SECONDS : 0);
    step(game, PUBLIC_RESULTS_SECONDS + 1);
    assert.equal(game.phase, open ? 'club' : 'results');
  }
});

test('a sleeping passenger slides out of the coat in public rooms only', () => {
  for (const open of [true, false]) {
    const { game } = makeGame(open);
    climb(game, 'p0', 'p1');
    step(game, 1.5);
    for (let t = 0; t < IDLE_SECONDS + 5; t++) {
      input(game, 'p0', 0, (t % 2) * 0.5); // p0 keeps looking around
      step(game, 1);
    }
    assert.equal(game.coat.includes('p0'), true);
    assert.equal(game.coat.includes('p1'), !open);
  }
});

test('one raccoon who wandered off cannot hold up a public room', () => {
  const { game } = makeGame(true);
  step(game, 31);
  input(game, 'p0', 0, 1);
  climb(game, 'p0');
  step(game, 1.5);
  assert.ok(game.guy, 'p0 should be able to stand without the sleeper');
});

test('chat cannot be flooded', () => {
  const { game, events } = makeGame(true);
  for (let i = 0; i < 20; i++) game.handle('p1', { t: 'chat', text: `spam ${i}` });
  assert.equal(events('chat').length, 1);
});

test('only the host may move a public room on', () => {
  const { game } = makeGame(true);
  game.finish('time');
  game.handle('p1', { t: 'next' });
  assert.equal(game.phase, 'results');
  game.handle('p0', { t: 'next' });
  assert.equal(game.phase, 'club');
});

test('a public clubhouse sets off by itself, even with a sleeper in it', () => {
  const { game } = makeGame(true, ['a', 'b'], { heist: false });
  step(game, PUBLIC_CLUB_SECONDS - 5);
  assert.equal(game.phase, 'club');
  step(game, 6);
  assert.equal(game.phase, 'alley');
});
