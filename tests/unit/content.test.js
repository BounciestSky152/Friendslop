import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { buildLevel, CRATE, COAT_START } from '../../js/level.js';
import { CLUB } from '../../js/venues/index.js';
import { signsFor, signBox, obstacles } from '../../js/signs.js';
import { pickDialog, isGood, replyText, TOPICS } from '../../js/sim/dialog.js';
import { VENUES } from '../../js/venues/index.js';
import { ITEMS } from '../../js/items.js';
import { buildNav, findPath } from '../../js/nav.js';
import { collideCircle } from '../../js/geo.js';
import { HostGame } from '../../js/sim/host.js';
import { startEvent } from '../../js/sim/events.js';
import { startTalk } from '../../js/sim/npc.js';
import { EVENTS, TASKS } from '../../js/sim/protocol.js';
import { newCampaign, newProfile, cleanCampaign, buy, equip, priceOf, modifiers, UPGRADES } from '../../js/progress.js';
import { rng } from '../../js/util.js';

await R.init();

const step = (game, seconds) => { for (let i = 0; i < seconds * 60; i++) game.tick(1 / 60); };
const makeGame = (venue = 'mansion', { names = ['a'], campaign = {}, heist = true } = {}) => {
  const inbox = [];
  const saved = [];
  const game = new HostGame(
    R,
    { send: (id, m) => inbox.push([id, m]), broadcast: (m) => inbox.push(['*', m]), save: (c) => saved.push(structuredClone(c)) },
    { seed: 42, campaign: { ...newCampaign(), venue, ...campaign } },
  );
  names.forEach((n, i) => game.addPlayer(`p${i}`, n));
  if (heist) game.startHeist();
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
const pockets = (game, id, list) => { game.profile(game.players.get(id)).pockets = list; };
const upgrade = (game, owned) => { game.campaign.upgrades = owned; game.mods = modifiers(owned); };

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
    const { game } = makeGame(venue.id, { names: ['a', 'b', 'c'] });
    pockets(game, 'p0', ['banana', 'stink', 'mouse']);
    pockets(game, 'p1', ['moustache', 'banana', 'mouse']);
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
test('the bench only sells what is on offer, one level a visit', () => {
  const c = newCampaign();
  c.offers = ['spine', 'alibi', 'tape'];
  assert.equal(buy(c, 'upgrade', 'spine'), false, 'no money yet');
  c.bank = 10000;
  assert.equal(buy(c, 'upgrade', 'paws'), false, 'not on the bench tonight');
  assert.equal(buy(c, 'upgrade', 'spine'), true);
  assert.equal(buy(c, 'upgrade', 'spine'), false, 'only one level a visit');
  assert.equal(c.bank, 10000 - 350);
  assert.equal(buy(c, 'upgrade', '__proto__'), false);
  assert.ok(modifiers(c.upgrades).stiffness > 2);
  c.taken = [];
  c.upgrades.spine = 3;
  assert.equal(priceOf(c, 'upgrade', 'spine'), null);
});

test('upgrades are dearer and everything is worth less', () => {
  assert.ok(Object.keys(UPGRADES).length >= 18);
  for (const u of Object.values(UPGRADES)) assert.ok(u.costs[0] >= 350, u.name);
  assert.equal(ITEMS.diamond.value, 220);
  for (const item of Object.values(ITEMS)) assert.ok(item.value <= 220);
});

test('a new game starts at night 1 with no upgrades, but keeps the money', () => {
  const saved = { night: 4, bank: 900, upgrades: { spine: 2, alibi: 1 }, offers: ['paws'], taken: ['spine'], hats: ['fedora', 'crown'], hat: 'crown' };
  const { game } = makeGame('mansion', { campaign: saved, heist: false });
  assert.deepEqual(game.campaign.upgrades, {});
  assert.deepEqual([game.campaign.taken, game.campaign.offers.length], [[], 3]);
  assert.equal(game.mods.stiffness, 0);
  assert.deepEqual([game.campaign.bank, game.night, game.campaign.hat], [900, 1, 'crown']);
  assert.equal(game.level.venue.id, 'clubhouse');
});

test('upgrades last from night to night inside one lobby', () => {
  const { game } = makeGame('mansion', { campaign: { bank: 5000 }, heist: false });
  game.campaign.offers = ['spine', 'paws', 'tape'];
  game.handle('p0', { t: 'buy', kind: 'upgrade', id: 'spine' });
  game.startHeist();
  game.finish('time');
  game.handle('p0', { t: 'next' });
  assert.deepEqual(game.campaign.upgrades, { spine: 1 });
});

test('three items from the store at a time, of any mix, never a fourth', () => {
  const { game } = makeGame('mansion', { campaign: { bank: 2000 }, heist: false });
  for (const id of ['banana', 'stink', 'mouse', 'moustache', 'banana']) game.handle('p0', { t: 'buy', kind: 'gadget', id });
  assert.deepEqual(game.profile(game.players.get('p0')).pockets, ['banana', 'stink', 'mouse']);
  assert.equal(game.campaign.bank, 2000 - 40 - 60 - 70, 'the refused ones cost nothing');
});

test('each raccoon has three pockets of their own, paid for from the stash', () => {
  const c = newCampaign();
  c.bank = 1000;
  const a = newProfile();
  const b = newProfile();
  for (let i = 0; i < 3; i++) assert.equal(buy(c, 'gadget', 'banana', a), true);
  assert.equal(buy(c, 'gadget', 'stink', a), false, 'pockets are full');
  assert.equal(buy(c, 'gadget', 'stink', b), true);
  assert.deepEqual([a.pockets, b.pockets], [['banana', 'banana', 'banana'], ['stink']]);
  assert.equal(c.bank, 1000 - 3 * 40 - 60);
});

test('flair costs a raccoon’s own points, not the stash', () => {
  const c = newCampaign();
  c.bank = 500;
  const me = newProfile();
  assert.equal(buy(c, 'flair', 'shades', me), false);
  me.points = 4;
  assert.equal(buy(c, 'flair', 'shades', me), true);
  assert.deepEqual([me.points, me.worn, c.bank], [1, 'shades', 500]);
  assert.equal(equip(c, 'flair', '', me), true);
  assert.equal(me.worn, '');
});

test('a tampered save is cleaned up', () => {
  const c = cleanCampaign({
    night: -4, bank: 'lots', upgrades: { spine: 99, nope: 1 }, hats: ['crown', 'evil'], hat: 'evil',
    offers: ['spine', 'evil'], crew: { '@a': { pockets: ['banana', 'banana', 'banana', 'banana', 'bomb'], points: -3, worn: 'halo', quests: [{ id: 'nope' }] }, __proto__: 1 },
  });
  assert.deepEqual([c.night, c.bank, c.hat], [1, 0, 'fedora']);
  assert.deepEqual(c.upgrades, { spine: 3 });
  assert.deepEqual(c.hats, ['fedora', 'crown']);
  assert.deepEqual(c.offers, ['spine']);
  assert.deepEqual(c.crew['@a'], { pockets: ['banana', 'banana', 'banana'], points: 0, flair: [], worn: '', quests: [] });
});

test('an old shared gadget pile is refunded', () => {
  assert.equal(cleanCampaign({ bank: 100, gadgets: { banana: 3 } }).bank, 160);
});

test('a good night banks the haul, and the crew spends it in the clubhouse', () => {
  const { game, saved, events } = makeGame('mansion', { names: ['a', 'b'] });
  party(game);
  game.stash = 600;
  game.finish('time');
  assert.equal(game.campaign.bank, 600);
  assert.equal(game.night, 2);
  assert.ok(saved.length);
  game.handle('p1', { t: 'buy', kind: 'upgrade', id: 'knees' });
  assert.equal(game.campaign.bank, 600, 'no shopping from the report');
  game.handle('p1', { t: 'next' }); // only the host drives
  assert.equal(game.phase, 'results');
  game.handle('p0', { t: 'next' });
  assert.equal(game.phase, 'club');
  game.campaign.offers = ['knees', 'paws', 'tape'];
  game.handle('p1', { t: 'buy', kind: 'upgrade', id: 'knees' });
  assert.equal(game.campaign.bank, 250);
  assert.ok(game.mods.kneeVoice < 1);
  assert.equal(events('campaign')[0].by, 'b');
});

// ---------------------------------------------------------------- the clubhouse
test('the next gig is picked at random, never the same twice running', () => {
  const seen = new Set();
  const { game } = makeGame('mansion', { heist: false });
  for (let i = 0; i < 40; i++) {
    game.startHeist();
    const last = game.level.venue.id;
    game.finish('time');
    game.handle('p0', { t: 'next' });
    assert.notEqual(game.campaign.venue, last);
    assert.equal(game.campaign.offers.length, 3);
    seen.add(game.campaign.venue);
  }
  assert.equal(seen.size, VENUES.length);
});

test('the crew leaves when everyone is in the pipe, or when the host says so', () => {
  const { game } = makeGame('cruise', { names: ['a', 'b'], heist: false });
  assert.equal(game.phase, 'club');
  assert.equal(game.npcs.length, 0);
  const { exit } = CLUB.posts;
  const go = (id) => { game.players.get(id).rac = { x: exit.x, y: 0, z: exit.z, yaw: 0, moving: 0 }; };
  go('p0');
  step(game, 3);
  assert.equal(game.phase, 'club', 'one is not everyone');
  go('p1');
  step(game, 2);
  assert.equal(game.phase, 'alley');
  assert.equal(game.level.venue.id, 'cruise');

  game.finish('time');
  game.handle('p0', { t: 'next' });
  go('p1');
  game.act(game.players.get('p1'), 'use');
  assert.equal(game.phase, 'club', 'only the host can leave people behind');
  go('p0');
  game.act(game.players.get('p0'), 'use');
  assert.equal(game.phase, 'alley');
});

test('nothing in your pockets gets used up in the clubhouse', () => {
  const { game } = makeGame('mansion', { heist: false });
  pockets(game, 'p0', ['banana']);
  game.act(game.players.get('p0'), 'gadget', 'banana');
  assert.deepEqual(game.profile(game.players.get('p0')).pockets, ['banana']);
});

// ---------------------------------------------------------------- objectives
test('every objective handed out can be done with what is in the building', () => {
  for (const venue of VENUES) {
    for (let seed = 1; seed <= 25; seed++) {
      const { game } = makeGame(venue.id);
      game.random = rng(seed);
      game.load(venue.id, seed);
      for (const { id } of game.pickTasks()) assert.ok(game.possible(id), `${venue.id}: ${id}`);
    }
    const { game } = makeGame(venue.id);
    assert.ok(game.possible('smash'), `${venue.id} has nothing expensive to break`);
  }
});

test('an objective that becomes impossible is swapped for another', () => {
  const { game } = makeGame('mansion');
  party(game);
  game.tasks = [{ id: 'punch', progress: 0, done: false }];
  for (const item of [...game.items.values()]) if (item.type === 'punch') game.removeItem(item);
  assert.notEqual(game.tasks[0].id, 'punch');
  assert.ok(game.possible(game.tasks[0].id));
});

test('the quota never asks for more than the house holds', () => {
  const { game } = makeGame('cruise', { heist: false });
  game.campaign.night = 60;
  game.startHeist();
  const worth = [...game.items.values()].reduce((n, it) => n + (it.def.kind === 'prop' ? 0 : it.def.value), 0);
  assert.ok(game.quota <= worth * 0.65, `${game.quota} of ${worth}`);
  assert.equal(makeGame('mansion').game.quota, 150);
});

test('no sign pokes into a wall, a door frame or a moulding', () => {
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0;
  for (const venue of VENUES) {
    const things = obstacles(buildLevel(venue.id, 1).solids);
    for (const s of signsFor(venue)) {
      const clash = things.find((o) => !(s.on && o.kind === s.on) && hit(signBox(s), o));
      assert.ok(!clash, `${venue.id}: “${s.lines[0]}” clips ${clash?.kind}`);
    }
  }
});

// ---------------------------------------------------------------- quests
const questRun = (id, act) => {
  const made = makeGame('mansion', { heist: false });
  const { game } = made;
  game.campaign.quests = [id];
  game.campaign.bank = 500;
  game.handle('p0', { t: 'buy', kind: 'quest', id });
  game.startHeist();
  party(game);
  act?.(game);
  return made;
};

test('a quest pays points only if it is done that very night', () => {
  const snack = (game, n) => { for (let i = 0; i < n; i++) game.track('eat', 1); };
  const done = questRun('snacks', (g) => snack(g, 5));
  assert.equal(done.game.campaign.bank, 500 - 40);
  done.game.finish('time');
  assert.equal(done.game.profile(done.game.players.get('p0')).points, 3);

  const short = questRun('snacks', (g) => snack(g, 4));
  short.game.finish('time');
  const me = short.game.profile(short.game.players.get('p0'));
  assert.deepEqual([me.points, me.quests.length], [0, 0], 'unfinished quests lapse');
});

test('end-of-night quests need the quota', () => {
  const rich = questRun('steady');
  rich.game.stash = 900;
  rich.game.finish('time');
  assert.equal(rich.events('results')[0].quests[0].done, true);
  const poor = questRun('steady');
  poor.game.finish('time');
  assert.equal(poor.events('results')[0].quests[0].done, false);
});

test('a night pulled off is a level for everyone out of the pound, and nothing takes it back', () => {
  const { game, events } = makeGame('mansion', { names: ['a', 'b'] });
  const levels = () => [...game.players.values()].map((p) => p.level);
  assert.deepEqual(levels(), [1, 1]);
  party(game);
  game.players.get('p1').caught = true;
  game.stash = 900;
  game.finish('time');
  assert.deepEqual(levels(), [2, 1]);
  assert.deepEqual(events('results')[0].up, ['p0']);

  game.handle('p0', { t: 'next' });
  game.startHeist();
  game.finish('time'); // empty-handed
  assert.deepEqual(levels(), [2, 1]);

  // A level earned elsewhere comes in with you; nonsense does not.
  assert.equal(game.addPlayer('p2', 'c', 7).level, 7);
  assert.equal(game.addPlayer('p3', 'd', -4).level, 1);
});

// ---------------------------------------------------------------- the pound
const officers = (game) => game.npcs.filter((n) => n.kind === 'control');
const busted = (names) => {
  const made = makeGame('mansion', { names });
  party(made.game);
  made.game.suspect(999, 'testing');
  for (const n of made.game.npcs) Object.assign(n, { cooldown: 1e9 }); // leave it to the professionals
  return made;
};

test('two officers walk in after a bust, and the night carries on', () => {
  const { game, events } = busted(['a', 'b']);
  step(game, 14);
  assert.equal(officers(game).length, 0);
  step(game, 2);
  assert.equal(officers(game).length, 2);
  assert.equal(events('control')[0].npcs.length, 2);
  step(game, 45);
  assert.equal(game.phase, 'panic', 'animal control does not end the round');
  assert.equal(events('results').length, 0);
  assert.equal(game.snapshot().n.length, game.npcs.length);
  assert.equal(game.levelMessage().npcs.length, game.npcs.length);
});

test('officers chase loose raccoons down and leave the hidden ones alone', () => {
  const { game, events } = busted(['a', 'b', 'c', 'd']);
  const [a, b, c, d] = ['p0', 'p1', 'p2', 'p3'].map((id) => game.players.get(id));
  for (const p of [c, d]) game.leaveCoat(p, false);
  Object.assign(c.rac, { x: -9, y: 0, z: -6 });
  Object.assign(d.rac, { x: 9, y: 0, z: -6 });
  step(game, 40);
  assert.deepEqual([a.caught, b.caught, c.caught, d.caught], [false, false, true, true]);
  assert.equal(events('caught').filter((e) => e.netted).length, 2);
  assert.ok(game.guy, 'they do not knock the guy apart');
  game.finish('time');
  const result = events('results')[0];
  assert.deepEqual(result.pounded, ['c', 'd']);
  assert.equal(result.bail, Math.min(result.banked + result.bail, 50));
});

test('thick fur slips the first net', () => {
  const { game } = makeGame('mansion', { names: ['a', 'b'], heist: false });
  upgrade(game, { hide: 1 });
  game.startHeist();
  const p = game.players.get('p0');
  const officer = { kind: 'control', x: 0, z: 0 };
  game.swat(officer, 'p0');
  assert.equal(p.caught, false);
  p.stun = 0;
  game.swat(officer, 'p0');
  assert.equal(p.caught, true);
});

test('a swat cannot knock over a guy with raccoons hiding in him', () => {
  const { game, events } = makeGame('mansion', { names: ['a', 'b'] });
  party(game);
  clearGuests(game);
  const guard = game.npcs.find((n) => n.kind === 'guard');
  for (let i = 0; i < 600; i++) {
    if (i % 20 === 0) {
      Object.assign(guard, { x: game.guy.x + 0.7, z: game.guy.z });
      game.swat(guard, 'guy');
    }
    game.tick(1 / 60);
    if (!game.guy) break;
  }
  assert.ok(game.guy, 'still standing');
  assert.equal(events('fall').length, 0);
});

test('an alibi forgives the first bust, and a hairpin opens the crate', () => {
  const { game, events } = makeGame('mansion', { names: ['a', 'b'], heist: false });
  upgrade(game, { alibi: 1, hairpin: 2 });
  game.startHeist();
  party(game);
  game.suspect(999, 'testing');
  assert.equal(game.phase, 'party');
  assert.equal(events('alibi').length, 1);
  game.suspect(999, 'testing');
  assert.equal(game.phase, 'panic');

  const two = makeGame('mansion', { names: ['a', 'b'], heist: false }).game;
  upgrade(two, { hairpin: 2 });
  two.startHeist();
  two.phase = 'party';
  const p = two.players.get('p0');
  Object.assign(p, { caught: true, crateT: 0 });
  step(two, 21);
  assert.equal(p.caught, false);
});

// ---------------------------------------------------------------- conversations
const chat = () => {
  const made = makeGame();
  party(made.game, 0, -1);
  clearGuests(made.game);
  const n = made.game.npcs.find((q) => q.kind === 'guest');
  Object.assign(n, { x: 0, z: -2.2 });
  startTalk(made.game, n, 'chat');
  step(made.game, 0.3);
  return made;
};

test('a conversation offers four replies, one to three of them bad', () => {
  const counts = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const { id, options } = pickDialog('casino', rng(seed));
    assert.equal(new Set(options).size, 4);
    for (const o of options) assert.ok(replyText(id, o).length > 3, `${id} ${o}`);
    counts.add(options.filter((o) => !isGood(o)).length);
  }
  assert.deepEqual([...counts].sort(), [1, 2, 3]);
  for (const [set, topics] of Object.entries(TOPICS)) {
    for (const t of topics) assert.deepEqual([t.good.length, t.bad.length], [3, 3], `${set}: ${t.q}`);
  }
});

test('a good answer goes down well and a bad one raises eyebrows', () => {
  for (const good of [true, false]) {
    const { game, events } = chat();
    const { options, topic } = game.prompt;
    const pick = options.findIndex((o) => isGood(o) === good);
    game.susp = 30;
    game.act(game.players.get('p0'), 'say', pick);
    assert.equal(events('guysay')[0].text, replyText(topic, options[pick]));
    step(game, 0.1);
    assert.equal(game.prompt, null);
    assert.equal(game.susp < 30, good, `susp ${game.susp}`);
  }
});

test('talking into the mic is no longer an answer, and silence costs you', () => {
  const { game } = chat();
  keys(game, 'p0', 0, 0.3);
  step(game, 5);
  assert.ok(game.prompt, 'still waiting for a choice');
  keys(game, 'p0', 0, 0);
  step(game, 20);
  assert.equal(game.prompt, null);
});

test('a fumbled handshake gets a second chance', () => {
  const { game } = makeGame('mansion');
  party(game, 2.2, 4.8);
  clearGuests(game);
  const host = game.npcs.find((n) => n.kind === 'host');
  Object.assign(host, { x: 2.2, z: 3.6, cooldown: 1e9, t: 1e9 });
  game.tasks = [{ id: 'shake', progress: 0, done: false }];
  game.greeted = false;
  step(game, 17);
  assert.equal(game.greeted, false, 'they gave up');
  step(game, 30);
  assert.ok(game.greeted || game.talker === 'host', 'and try again');
});

// ---------------------------------------------------------------- gadgets
const useOn = (type) => {
  const made = makeGame('mansion');
  pockets(made.game, 'p0', [type]);
  party(made.game, 0, -1);
  clearGuests(made.game);
  made.game.guy.heading = 0;
  made.game.act(made.game.players.get('p0'), 'gadget', type);
  return made;
};

test('a banana peel drops a guest who walks over it, and is used up', () => {
  const { game, events } = useOn('banana');
  assert.deepEqual(game.profile(game.players.get('p0')).pockets, []);
  game.act(game.players.get('p0'), 'gadget', 'banana');
  assert.equal(events('gadget').length, 1);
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

test('a spare moustache calms the room, and you cannot use one you do not have', () => {
  const { game } = makeGame('mansion', { names: ['a', 'b'] });
  pockets(game, 'p0', ['moustache']);
  party(game);
  game.susp = 80;
  game.act(game.players.get('p1'), 'gadget', 'moustache');
  assert.equal(game.susp, 80, 'somebody else’s moustache');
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
    assert.equal(game.bonus >= 70, swap);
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
