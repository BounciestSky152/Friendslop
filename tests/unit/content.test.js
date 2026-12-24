import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { buildLevel, CRATE, COAT_START } from '../../js/level.js';
import { VENUES } from '../../js/venues/index.js';
import { ITEMS } from '../../js/items.js';
import { buildNav, findPath } from '../../js/nav.js';
import { collideCircle } from '../../js/geo.js';
import { HostGame } from '../../js/sim/host.js';
import { startEvent } from '../../js/sim/events.js';
import { startTalk } from '../../js/sim/npc.js';
import { EVENTS, TASKS } from '../../js/sim/protocol.js';
import { newCampaign, cleanCampaign, buy, priceOf, modifiers } from '../../js/progress.js';
import { rng } from '../../js/util.js';

await R.init();

const step = (game, seconds) => { for (let i = 0; i < seconds * 60; i++) game.tick(1 / 60); };
const makeGame = (venue = 'mansion', { names = ['a'], campaign = {} } = {}) => {
  const inbox = [];
  const saved = [];
  const game = new HostGame(
    R,
    { send: (id, m) => inbox.push([id, m]), broadcast: (m) => inbox.push(['*', m]), save: (c) => saved.push(structuredClone(c)) },
    { seed: 42, campaign: { ...newCampaign(), venue, ...campaign } },
  );
  names.forEach((n, i) => game.addPlayer(`p${i}`, n));
  return { game, inbox, saved, events: (e) => inbox.filter(([, m]) => m.e === e).map(([, m]) => m) };
};
const climbAll = (game) => {
  for (const p of game.players.values()) {
    p.rac = { x: game.coatPos.x, y: 0, z: game.coatPos.z, yaw: 0, moving: 0 };
    game.act(p, 'use');
  }
  step(game, 1.5);
};
// Stand the guy somewhere inside, mid-party, with nobody interrupting.
const party = (game, x = 0, z = 6) => {
  if (!game.guy) climbAll(game);
  Object.assign(game.guy, { x, z, vx: 0, vz: 0, lx: 0, lz: 0, wx: 0, wz: 0, age: 0 });
  game.phase = 'party';
  game.greeted = true;
  game.chatGap = 1e9;
  game.eventWait = 1e9;
  game.tailT = 1e9;
};
const clearGuests = (game) => { for (const n of game.npcs) Object.assign(n, { x: -11, z: 15, path: [], t: 1e9, cooldown: 1e9 }); };
const keys = (game, id, k = 0, mic = 0, aim = null) => game.handle(id, { t: 'in', k, y: 0, p: 0, m: mic, a: aim });

// ---------------------------------------------------------------- layouts
for (const venue of VENUES) {
  test(`${venue.id}: guests can walk everywhere they are meant to`, () => {
    const { solids } = buildLevel(venue.id, 3);
    const nav = buildNav(solids.filter((s) => s.kind !== 'vaultdoor'));
    const spots = [
      ...venue.hangouts, venue.cast.host.at, venue.cast.waiter.at, ...venue.cast.waiter.rounds,
      ...venue.cast.guards.flatMap((g) => [g.at, ...g.rounds]),
    ];
    for (const [x, z] of spots) {
      const path = findPath(nav, 0, 7, x, z);
      assert.ok(path.length, `no path to ${x},${z}`);
      const [ex, ez] = path.at(-1);
      assert.ok(Math.hypot(ex - x, ez - z) < 1, `${x},${z} is inside furniture`);
    }
    for (const at of [[CRATE.x, CRATE.z], [COAT_START.x, COAT_START.z]]) {
      const free = collideCircle(solids, ...at, 0.3);
      assert.ok(!free.hit, `${at} is inside a wall`);
    }
  });

  test(`${venue.id}: every loot spot can be reached and nothing falls through`, () => {
    const { solids } = buildLevel(venue.id, 3);
    const open = solids.filter((s) => s.kind !== 'vaultdoor');
    for (const [type, x, z] of venue.spots) {
      // Somewhere to stand within arm's reach (guy radius 0.36, arm about 1.5).
      let ok = false;
      for (let a = 0; a < 32 && !ok; a++) {
        for (const d of [0.4, 0.7, 1.0, 1.25]) {
          const px = x + Math.cos(a) * d;
          const pz = z + Math.sin(a) * d;
          if (!collideCircle(open, px, pz, 0.34, 0, 2.2).hit) ok = true;
        }
      }
      assert.ok(ok, `${type} at ${x},${z} is out of reach`);
    }
    const { game } = makeGame(venue.id);
    const want = new Map(game.level.items.map((it, i) => [i + 1, it]));
    for (const item of game.items.values()) {
      const from = want.get(item.id);
      const p = item.body.translation();
      assert.ok(p.y > from.y - 0.2, `${item.type} at ${from.x},${from.z} fell to ${p.y.toFixed(2)}`);
      assert.ok(Math.hypot(p.x - from.x, p.z - from.z) < 0.5, `${item.type} at ${from.x},${from.z} slid away`);
    }
  });

  test(`${venue.id}: a chaotic two-minute night stays sane`, () => {
    const { game } = makeGame(venue.id, { names: ['a', 'b', 'c'], campaign: { gadgets: { banana: 9, stink: 9, mouse: 9, moustache: 9 } } });
    climbAll(game);
    const random = rng(7);
    Object.assign(game.guy, { x: 0, z: 6 });
    for (let i = 0; i < 120 * 60 && game.phase !== 'results'; i++) {
      if (i % 20 === 0) {
        for (const p of game.players.values()) {
          keys(game, p.id, random.int(512), random() * 0.3, [random() - 0.5, random() * 2, random() * 1.5]);
          game.act(p, random.pick(['grab', 'drop', 'pocket', 'bite', 'use', 'swipe', 'hop', 'stand', 'gadget']), random.pick(['left', 'right', 'banana', 'stink', 'mouse', 'moustache']));
          if (!p.inCoat && !p.caught && random() < 0.4) {
            p.rac = { x: game.coatPos.x, y: 0, z: game.coatPos.z, yaw: random() * 6, moving: 1 };
            game.act(p, 'use');
          }
        }
        game.susp = Math.min(game.susp, 60);
        if (random() < 0.02) startEvent(game, random.pick(Object.keys(EVENTS)));
      }
      game.tick(1 / 60);
      if (i % 3 === 0) {
        const snap = game.snapshot();
        if (i % 300 === 0) assert.ok(JSON.stringify(snap).length < 16000);
      }
    }
    for (const item of game.items.values()) {
      const p = item.body.translation();
      assert.ok(Number.isFinite(p.x + p.y + p.z), `${item.type} went to NaN`);
    }
    for (const n of game.npcs) assert.ok(Number.isFinite(n.x + n.z));
    assert.ok(JSON.stringify(game.levelMessage()).length < 16000);
  });
}

test('every objective a venue can ask for has a description', () => {
  for (const venue of VENUES) for (const id of venue.tasks) assert.ok(TASKS[id], `${venue.id}: ${id}`);
  for (const venue of VENUES) for (const [type] of venue.spots) assert.ok(ITEMS[type], `${venue.id}: ${type}`);
});

// ---------------------------------------------------------------- money
test('the shop only takes what you have, up to the maximum', () => {
  const c = newCampaign();
  assert.equal(buy(c, 'upgrade', 'spine'), false);
  c.bank = 10000;
  for (let i = 0; i < 3; i++) assert.equal(buy(c, 'upgrade', 'spine'), true);
  assert.equal(priceOf(c, 'upgrade', 'spine'), null);
  assert.equal(c.bank, 10000 - 200 - 400 - 700);
  assert.equal(buy(c, 'gadget', 'banana'), true);
  assert.equal(c.gadgets.banana, 3);
  assert.equal(buy(c, 'hat', 'crown'), true);
  assert.equal(c.hat, 'crown');
  assert.equal(buy(c, 'hat', 'crown'), false);
  assert.equal(buy(c, 'upgrade', '__proto__'), false);
  assert.ok(modifiers(c.upgrades).stiffness > 6);
});

test('a tampered save is cleaned up', () => {
  const c = cleanCampaign({ night: -4, bank: 'lots', upgrades: { spine: 99, nope: 1 }, hats: ['crown', 'evil'], hat: 'evil', gadgets: { banana: 1e9 } });
  assert.deepEqual([c.night, c.bank, c.hat], [1, 0, 'fedora']);
  assert.deepEqual(c.upgrades, { spine: 3 });
  assert.deepEqual(c.hats, ['fedora', 'crown']);
  assert.equal(c.gadgets.banana, 99);
});

test('a good night banks the haul, and the crew can spend it', () => {
  const { game, saved, events } = makeGame('mansion', { names: ['a', 'b'] });
  party(game);
  game.stash = 600;
  game.finish('time');
  assert.equal(game.campaign.bank, 600);
  assert.equal(game.night, 2);
  assert.ok(saved.length);
  game.handle('p1', { t: 'buy', kind: 'upgrade', id: 'knees' });
  assert.equal(game.campaign.bank, 400);
  assert.ok(game.mods.kneeVoice < 1);
  assert.equal(events('campaign')[0].by, 'b');
  game.handle('p1', { t: 'next', venue: 'cruise' }); // only the host drives
  assert.equal(game.phase, 'results');
  game.handle('p0', { t: 'next', venue: 'cruise' });
  assert.equal(game.level.venue.id, 'cruise');
  assert.equal(game.phase, 'alley');
});

test('the host can change venue from the alley but not mid-party', () => {
  const { game } = makeGame();
  game.handle('p0', { t: 'venue', venue: 'casino' });
  assert.equal(game.level.venue.id, 'casino');
  game.phase = 'party';
  game.handle('p0', { t: 'venue', venue: 'museum' });
  assert.equal(game.level.venue.id, 'casino');
});

// ---------------------------------------------------------------- gadgets
const useOn = (type) => {
  const made = makeGame('mansion', { campaign: { gadgets: { [type]: 2 } } });
  party(made.game, 0, -1);
  clearGuests(made.game);
  made.game.guy.heading = 0;
  made.game.act(made.game.players.get('p0'), 'gadget', type);
  return made;
};

test('a banana peel drops a guest who walks over it', () => {
  const { game, events } = useOn('banana');
  assert.equal(game.campaign.gadgets.banana, 1);
  const peel = game.gadgets[0];
  const n = game.npcs.find((q) => q.kind === 'guest');
  step(game, 0.8);
  Object.assign(n, { x: peel.x, z: peel.z, state: 'walk', path: [[peel.x + 3, peel.z]], cooldown: 1e9 });
  step(game, 0.1);
  assert.equal(n.state, 'down');
  assert.equal(events('slip').length, 1);
  step(game, 5);
  assert.notEqual(n.state, 'down');
});

test('a wind-up mouse draws the guests and a stink bomb clears them out', () => {
  let { game } = useOn('mouse');
  const mouse = game.gadgets[0];
  const n = game.npcs.find((q) => q.kind === 'guest');
  Object.assign(n, { x: mouse.x + 2, z: mouse.z });
  step(game, 0.2);
  assert.equal(n.state, 'lure');

  ({ game } = useOn('stink'));
  const cloud = game.gadgets[0];
  const m = game.npcs.find((q) => q.kind === 'guest');
  Object.assign(m, { x: cloud.x, z: cloud.z });
  step(game, 0.2);
  assert.equal(m.state, 'flee');
});

test('a spare moustache calms the room, and empty pockets give nothing', () => {
  const { game } = makeGame('mansion', { campaign: { gadgets: { moustache: 1 } } });
  party(game);
  game.susp = 80;
  game.act(game.players.get('p0'), 'gadget', 'moustache');
  assert.equal(game.susp, 40);
  game.act(game.players.get('p0'), 'gadget', 'moustache');
  assert.equal(game.susp, 40);
});

// ---------------------------------------------------------------- party events
const during = (id, act) => {
  const made = makeGame();
  party(made.game, 0, -1);
  clearGuests(made.game);
  startEvent(made.game, id);
  for (let i = 0; i < 20 * 60 && made.game.event; i++) {
    act?.(made.game);
    made.game.tick(1 / 60);
  }
  return made.events('partyEnd')[0];
};

test('musical statues: freeze and you win, walk and you lose', () => {
  assert.equal(during('statues', (g) => keys(g, 'p0', 0)).ok, true);
  assert.equal(during('statues', (g) => keys(g, 'p0', 1)).ok, false);
});

test('photo time needs stillness and a “cheese”', () => {
  assert.equal(during('photo', (g) => keys(g, 'p0', 0, 0.3)).ok, true);
  assert.equal(during('photo', (g) => keys(g, 'p0', 0, 0)).ok, false);
});

test('a toast is answered by raising a drink', () => {
  let glass = null;
  const raised = during('toast', (g) => {
    if (!glass) {
      glass = g.spawnItem('punch', g.guy.x, 2.2, g.guy.z - 0.5);
      keys(g, 'p0', 0, 0, [0.2, 2.4, 0.5]);
      g.grab('right');
    }
  });
  assert.equal(raised.ok, true);
  assert.equal(during('toast').ok, false);
});

test('nobody notices anything during a power cut', () => {
  const { game } = makeGame();
  party(game, 0, -2);
  Object.assign(game.npcs[0], { x: 0, z: -4, yaw: Math.PI, t: 1e9, path: [] });
  startEvent(game, 'blackout');
  game.tail = true;
  step(game, 3);
  assert.equal(game.susp, 0);
  game.event = null;
  step(game, 1);
  assert.ok(game.susp > 0);
});

test('a conversation is dropped when the party games start', () => {
  const { game } = makeGame();
  party(game, 0, -1);
  startTalk(game, game.npcs[3], 'chat');
  startEvent(game, 'statues');
  assert.equal(game.talker, null);
});

// ---------------------------------------------------------------- contraptions
test('the idol sets off the alarm, unless something takes its place', () => {
  for (const swap of [false, true]) {
    const { game, events } = makeGame('museum');
    party(game, 8.5, -12.6);
    clearGuests(game);
    const idol = [...game.items.values()].find((i) => i.type === 'idol');
    game.stashItem(idol, game.players.get('p0'));
    step(game, 0.5);
    if (swap) {
      const duck = game.spawnItem('duck', 8.5, 1.2, -14);
      duck.body.setLinvel({ x: 0, y: -0.5, z: 0 }, true);
    }
    step(game, 3);
    assert.equal(events('alarm').length > 0, !swap, `swap=${swap}`);
    assert.equal(game.bonus >= 150, swap);
  }
});

test('walking into the T-Rex brings it down in pieces', () => {
  const { game, events } = makeGame('museum');
  party(game, 0, -1.6);
  clearGuests(game);
  game.guy.heading = 0;
  const before = game.items.size;
  keys(game, 'p0', 1);
  step(game, 2);
  assert.equal(events('collapse').length, 1);
  assert.equal(game.items.size, before + 8);
});

test('a laser only trips while it is lit', () => {
  const { game, events } = makeGame('museum');
  party(game, 8.5, -5);
  clearGuests(game);
  const laser = game.features.find((f) => f.type === 'laser');
  const walkThrough = (lit) => {
    game.clock = lit ? -laser.phase : -laser.phase + laser.on + 0.2;
    laser.cool = 0;
    game.guy.z = -6.5;
    game.tick(1 / 60);
    game.guy.z = -7.0;
    game.guy.vz = 0;
    game.tick(1 / 60);
  };
  walkThrough(false);
  assert.equal(events('alarm').length, 0);
  walkThrough(true);
  assert.equal(events('alarm').length, 1);
});

test('a chair on the button holds the vault open', () => {
  const { game, events } = makeGame('casino');
  const door = game.level.solids.find((s) => s.kind === 'vaultdoor');
  step(game, 0.5);
  assert.ok(game.level.solids.includes(door), 'door should start closed');
  const chair = game.spawnItem('chair', -10.9, 0.5, -17);
  step(game, 1);
  assert.ok(!game.level.solids.includes(door), 'door should be open');
  assert.equal(events('vault').at(-1).open, true);
  chair.body.setTranslation({ x: -5, y: 0.5, z: -15 }, true);
  step(game, 6.5);
  assert.ok(game.level.solids.includes(door), 'door should close again');
});

test('the slots take $20 and sometimes give it back', () => {
  const { game, events } = makeGame('casino');
  party(game, 5, -6.4);
  clearGuests(game);
  game.stash = 200;
  const slot = game.features.find((f) => f.type === 'slot');
  keys(game, 'p0', 0, 0, [0, 1.1, 0.8]);
  for (let i = 0; i < 4; i++) {
    game.act(game.players.get('p0'), 'grab', 'right');
    step(game, 1);
    game.act(game.players.get('p0'), 'drop', 'right');
    step(game, 2);
    slot.cool = 0;
  }
  assert.ok(events('spin').length >= 3, `only ${events('spin').length} spins`);
  const won = events('slotwin').reduce((n, e) => n + e.win, 0);
  assert.equal(game.stash, 200 - 20 * events('spin').length + won);
});

test('security cameras watch until a raccoon pulls the breaker', async () => {
  const { cameraSees } = await import('../../js/sim/features.js');
  const { game } = makeGame('casino');
  game.features.filter((f) => f.type === 'camera').forEach((c) => { c.yaw = c.base; });
  assert.equal(cameraSees(game, -6, 1.5, -3), true);
  const p = game.players.get('p0');
  p.rac = { x: -1.4, y: 0, z: -17, yaw: 0, moving: 0 };
  game.act(p, 'use');
  assert.equal(cameraSees(game, -6, 1.5, -3), false);
});

test('the ship rocks, and the wheel summons a big wave', () => {
  const { game, events } = makeGame('cruise');
  party(game, 0, -15.6);
  clearGuests(game);
  keys(game, 'p0', 0, 0, [0, 1.2, 0.9]);
  game.act(game.players.get('p0'), 'grab', 'right');
  step(game, 4);
  assert.equal(events('wave').length, 1);
  assert.notEqual(game.rock.tilt, 0);
});

test('standing still on a calm deck is survivable, waves included', () => {
  let falls = 0;
  for (let seed = 0; seed < 5; seed++) {
    const { game, events } = makeGame('cruise');
    game.random = rng(seed);
    party(game, -2, -4);
    clearGuests(game);
    step(game, 70);
    falls += events('fall').length;
  }
  assert.ok(falls <= 1, `fell ${falls} times doing nothing`);
});
