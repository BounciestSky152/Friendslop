// The authoritative game. Runs in the hosting player's browser (and in tests).
import { CFG, ROLE_SETS, PLAYER_COLORS, quotaFor, guestsFor, sharpnessFor } from '../config.js';
import { ITEMS } from '../items.js';
import { buildLevel, BOUNDS, CRATE, COAT_START, EXIT_Z } from '../level.js';
import { VENUES } from '../venues/index.js';
import { cleanCampaign, buy, equip, modifiers, UPGRADES, GADGETS, HATS, COATS } from '../progress.js';
import { buildNav } from '../nav.js';
import { collideCircle } from '../geo.js';
import { rng, clamp, dist2d, round } from '../util.js';
import {
  createBody, stepBody, leanAmount, torsoPoint, mouth, handWorld, fromLocal, forward, kick, SIDES,
} from './body.js';
import { createCast, updateNpcs, npcSees, interrupt, REPLIES } from './npc.js';
import { createWorld, addItemBody, Pusher, ITEM_GROUPS, HELD_GROUPS } from './physics.js';
import { useGadget, tickGadgets } from './gadgets.js';
import { resetEvents, tickEvents } from './events.js';
import { createFeatures, tickFeatures, featureSnapshot, raccoonStation, swipeStation, cameraSees } from './features.js';
import { K, TASKS, ANYWHERE, TASK_BONUS } from './protocol.js';

const NPC_STATE = { idle: 0, walk: 1, approach: 1, flee: 1, lure: 1, talk: 2, chase: 3, down: 4 };
const CATALOGS = { upgrade: UPGRADES, gadget: GADGETS, hat: HATS, coat: COATS };
const BREAKABLE_PRIZES = ['vase', 'cake', 'jar', 'statuette'];
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const itemRadius = (type) => {
  const [w, h, d] = ITEMS[type].size;
  return (w + h + d) / 6;
};
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
// In public rooms: how long before the next night starts by itself, and how
// long a motionless passenger can stay in the coat.
export const PUBLIC_RESULTS_SECONDS = 45;
export const IDLE_SECONDS = 75;
const freshStats = () => ({ falls: 0, knees: 0, loot: 0, snacks: 0, caught: 0, smashed: 0 });

export class HostGame {
  constructor(RAPIER, io, { seed = (Math.random() * 1e9) | 0, campaign, open = false } = {}) {
    this.R = RAPIER;
    this.open = open; // a public room, full of strangers
    this.io = io; // { send(id, msg), broadcast(msg), save?(campaign), hostId? }
    this.players = new Map();
    this.campaign = cleanCampaign(campaign);
    this.mods = modifiers(this.campaign.upgrades);
    this.random = rng(seed ^ 0x5eed);
    this.hostId = io.hostId || null;
    this.nextGuyId = 1;
    this.newRound(seed);
  }

  get night() {
    return this.campaign.night;
  }

  save() {
    this.io.save?.(this.campaign);
  }

  // ---------------------------------------------------------------- setup
  newRound(seed = (this.random() * 1e9) | 0) {
    this.world?.free();
    this.seed = seed;
    this.level = buildLevel(this.campaign.venue, seed);
    this.campaign.venue = this.level.venue.id;
    this.rebuildGeometry();
    const { world, colliders } = createWorld(this.R, this.level.solids);
    this.world = world;
    this.solidColliders = colliders;
    this.items = new Map();
    this.nextItemId = 1;
    for (const it of this.level.items) this.spawnItem(it.type, it.x, it.y, it.z);
    for (let i = 0; i < 60; i++) this.world.step();
    for (const item of this.items.values()) item.body.sleep();

    const R = this.R;
    this.npcs = createCast(this.level.venue, guestsFor(this.night), this.random);
    this.npcPushers = this.npcs.map(() => new Pusher(R, this.world, R.ColliderDesc.capsule(0.5, 0.27)));
    this.guyLegs = new Pusher(R, this.world, R.ColliderDesc.cylinder(0.45, 0.28));
    this.guyTorso = new Pusher(R, this.world, R.ColliderDesc.capsule(0.3, 0.3));
    this.handPushers = { left: new Pusher(R, this.world, R.ColliderDesc.ball(0.1)), right: new Pusher(R, this.world, R.ColliderDesc.ball(0.1)) };

    this.phase = 'alley';
    this.time = CFG.round.seconds;
    this.panicT = 0;
    this.busted = false;
    this.susp = 0;
    this.why = '';
    this.stash = 0;
    this.eaten = 0;
    this.bonus = 0;
    this.quota = quotaFor(this.night);
    this.tasks = this.pickTasks();

    this.guy = null;
    this.coat = [];
    this.coatPos = { x: COAT_START.x, z: COAT_START.z, heading: 0 };
    this.standT = 0;
    this.climbLock = 0;
    this.exitT = 0;
    this.coatWent = false; // has the coat been inside yet?
    this.grip = { left: false, right: false };
    this.held = { left: null, right: null };
    this.swing = { left: 0, right: 0 };
    this.tail = false;
    this.tailT = 20;
    this.talker = null;
    this.prompt = null;
    this.replied = false;
    this.greeted = false;
    this.chatGap = 8;
    this.lastBump = 0;
    this.gadgets = [];
    this.nextGadgetId = 1;
    this.noticing = new Map(); // guests currently giving the man a funny look
    this.tick_ = 0;
    this.result = null;
    resetEvents(this);
    createFeatures(this);

    let i = 0;
    for (const p of this.players.values()) this.resetPlayer(p, i++);
    this.io.broadcast(this.levelMessage());
  }

  // Walls can move (the vault), so line of sight and pathfinding follow.
  rebuildGeometry() {
    this.tallSolids = this.level.solids.filter((s) => s.y1 > 1.4);
    this.nav = buildNav(this.level.solids);
  }

  // Two objectives that belong to this venue, two that could happen anywhere.
  pickTasks() {
    const special = this.random.shuffle(this.level.venue.tasks.slice()).slice(0, 2);
    const general = ANYWHERE.slice();
    if (this.campaign.gadgets.banana) general.push('slip');
    return [...special, ...this.random.shuffle(general).slice(0, 4 - special.length)]
      .map((id) => ({ id, progress: 0, done: false }));
  }

  spawnItem(type, x, y, z) {
    const id = this.nextItemId++;
    const { body, collider } = addItemBody(this.R, this.world, type, x, y, z);
    const item = { id, type, def: ITEMS[type], body, collider, sent: '', blame: null, blameT: 0, age: 0, carried: false };
    this.items.set(id, item);
    return item;
  }

  levelMessage() {
    return {
      t: 'level',
      seed: this.seed,
      venue: this.level.venue.id,
      night: this.night,
      campaign: this.campaign,
      items: [...this.items.values()].map((it) => [it.id, it.type, ...this.itemTransform(it)]),
      npcs: this.npcs.map((n) => [n.id, n.kind, n.name, n.look]),
    };
  }

  itemTransform(it) {
    const p = it.body.translation();
    const q = it.body.rotation();
    return [round(p.x, 1000), round(p.y, 1000), round(p.z, 1000), round(q.x, 1000), round(q.y, 1000), round(q.z, 1000), round(q.w, 1000)];
  }

  // ---------------------------------------------------------------- players
  addPlayer(id, name) {
    this.hostId ||= id;
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
    const p = {
      id,
      name: String(name || 'Raccoon').slice(0, 16),
      color,
      input: { keys: 0, yaw: 0, pitch: 0, mic: 0, aim: null },
      epoch: 0,
      idle: 0,
      chatted: 0,
      pusher: new Pusher(this.R, this.world, this.R.ColliderDesc.ball(0.22)),
      stats: freshStats(),
    };
    this.players.set(id, p);
    this.resetPlayer(p, this.players.size - 1, false);
    this.io.send(id, this.levelMessage());
    this.broadcastRoster();
    this.place(p, p.rac.x, p.rac.y, p.rac.z);
    // Latecomers get the current picture, including a results screen.
    this.io.send(id, this.snapshot(true));
    if (this.result) this.io.send(id, this.result);
    this.toast(`${p.name} scurried in.`);
    return p;
  }

  resetPlayer(p, i, newWorld = true) {
    if (newWorld) p.pusher = new Pusher(this.R, this.world, this.R.ColliderDesc.ball(0.22));
    p.inCoat = false;
    p.caught = false;
    p.hits = 0;
    p.stun = 0;
    p.seenT = 0;
    p.mouthItem = null;
    p.was = null;
    p.rac = { x: -2.2 + (i % 4) * 1.45, y: 0, z: 11.6, yaw: 0, moving: 0 };
    p.stats = freshStats();
    if (newWorld) this.place(p, p.rac.x, 0, p.rac.z);
  }

  // Tell a client where its raccoon now is; older position reports are ignored.
  place(p, x, y, z, vel = [0, 0, 0]) {
    p.epoch++;
    Object.assign(p.rac, { x, y, z });
    p.was = null; // teleports don't trip lasers
    this.io.send(p.id, { t: 'ev', e: 'place', x, y, z, v: vel, epoch: p.epoch });
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.inCoat) this.leaveCoat(p, false);
    this.dropMouth(p);
    p.pusher.park();
    this.players.delete(id);
    this.broadcastRoster();
    this.toast(`${p.name} left.`);
    if (this.phase !== 'results' && this.players.size && [...this.players.values()].every((q) => q.caught)) this.finish('caught');
  }

  broadcastRoster() {
    this.io.broadcast({ t: 'players', list: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color })) });
  }

  rolesOf(id) {
    const i = this.coat.indexOf(id);
    if (i < 0) return [];
    return ROLE_SETS[Math.min(this.coat.length, 4)][i] || [];
  }

  owner(part) {
    for (const id of this.coat) if (this.rolesOf(id).includes(part)) return this.players.get(id);
    return null;
  }

  // ---------------------------------------------------------------- messages
  handle(id, msg) {
    const p = this.players.get(id);
    if (!p || !msg) return;
    const boss = id === this.hostId;
    if (msg.t === 'act' || msg.t === 'chat' || msg.t === 'buy' || msg.t === 'equip') p.idle = 0;
    if (msg.t === 'in') {
      const { keys, yaw, pitch } = p.input;
      if ((msg.k | 0) !== keys || Math.abs(finite(msg.y) - yaw) > 0.01 || Math.abs(finite(msg.p) - pitch) > 0.01 || msg.m > 0.2) p.idle = 0;
      p.input.keys = msg.k | 0;
      p.input.yaw = finite(msg.y);
      p.input.pitch = clamp(finite(msg.p), -1.4, 1.4);
      p.input.mic = clamp(finite(msg.m), 0, 1);
      p.input.aim = Array.isArray(msg.a) && msg.a.every(Number.isFinite) ? msg.a.slice(0, 3) : null;
      if (!p.inCoat && !p.caught && msg.e === p.epoch && Array.isArray(msg.r) && msg.r.every(Number.isFinite)) {
        const [x, y, z, yaw, moving] = msg.r;
        p.rac = { x: clamp(x, BOUNDS.minX, BOUNDS.maxX), y: clamp(y, 0, 4), z: clamp(z, BOUNDS.minZ, BOUNDS.maxZ), yaw, moving };
      }
    } else if (msg.t === 'act') {
      this.act(p, msg.a, msg.n);
    } else if (msg.t === 'chat') {
      const text = String(msg.text || '').slice(0, 80);
      if (Date.now() - p.chatted < 700) return; // no flooding
      p.chatted = Date.now();
      if (text) this.io.broadcast({ t: 'ev', e: 'chat', id: p.id, name: p.name, text });
    } else if (msg.t === 'next' && boss && this.phase === 'results') {
      this.chooseVenue(msg.venue);
      this.newRound();
    } else if (msg.t === 'venue' && boss && this.phase === 'alley') {
      if (this.chooseVenue(msg.venue)) this.newRound();
    } else if ((msg.t === 'buy' || msg.t === 'equip') && (this.phase === 'results' || this.phase === 'alley')) {
      this.shop(p, msg);
    }
  }

  chooseVenue(id) {
    if (!VENUES.some((v) => v.id === id) || id === this.campaign.venue) return false;
    this.campaign.venue = id;
    this.save();
    return true;
  }

  // Anybody in the crew can spend the money. That is the point.
  shop(p, { t, kind, id }) {
    const done = t === 'buy' ? buy(this.campaign, kind, id) : equip(this.campaign, kind, id);
    if (!done) return;
    this.mods = modifiers(this.campaign.upgrades);
    this.save();
    const label = CATALOGS[kind]?.[id]?.name;
    this.io.broadcast({ t: 'ev', e: 'campaign', campaign: this.campaign, by: p.name, label, bought: t === 'buy' });
  }

  act(p, a, n) {
    if (this.phase === 'results') return;
    const roles = this.rolesOf(p.id);
    const side = n === 'right' ? 'right' : 'left';
    if (a === 'grab' && this.guy && roles.includes(side)) this.grab(side);
    else if (a === 'drop' && roles.includes(side)) this.drop(side);
    else if (a === 'pocket' && this.guy) this.pocket(p, roles);
    else if (a === 'bite' && this.guy && roles.includes('head')) this.bite(p);
    else if (a === 'say' && this.guy && roles.includes('head')) this.reply(n);
    else if (a === 'hop' && this.guy && roles.includes('legs')) this.hop = true;
    else if (a === 'clench' && this.guy && roles.includes('legs')) this.clench();
    else if (a === 'bail' && p.inCoat) this.leaveCoat(p, true);
    else if (a === 'stand' && p.inCoat && !this.guy) this.stand();
    else if (a === 'gadget') useGadget(this, p, n);
    else if (a === 'use' && !p.inCoat && !p.caught && p.stun <= 0) this.raccoonUse(p);
    else if (a === 'swipe' && !p.inCoat && !p.caught) this.swipe(p);
  }

  // ---------------------------------------------------------------- arms & mouth
  // Holding the button closes the paw on whatever it reaches first.
  grab(side) {
    this.grip[side] = true;
    if (this.held[side] || !this.guy) return;
    const b = this.guy;
    const hand = handWorld(b, side);
    const owner = this.owner(side);
    const aim = owner?.input.aim ? fromLocal(b, owner.input.aim) : hand;
    // What is the player pointing at, if anything?
    let meant = null;
    let meantD = 0.1;
    for (const item of this.items.values()) {
      if (item.carried) continue;
      const d = dist3(aim, item.body.translation()) - itemRadius(item.type);
      if (d < meantD) { meantD = d; meant = item; }
    }
    // Until the paw gets there, it only closes on that.
    const arrived = dist3(hand, aim) < 0.25;
    let best = null;
    let bestD = 0.3;
    for (const item of this.items.values()) {
      if (item.carried || (meant && !arrived && item !== meant)) continue;
      const p = item.body.translation();
      const d = Math.min(dist3(hand, p), dist3(aim, p) + (dist3(hand, aim) > 0.7 ? 1 : 0)) - itemRadius(item.type);
      if (d < bestD) { bestD = d; best = item; }
    }
    if (!best) return;
    this.held[side] = best.id;
    best.collider.setCollisionGroups(HELD_GROUPS);
    best.body.wakeUp();
    this.blame(best, owner);
    this.io.broadcast({ t: 'ev', e: 'grab', type: best.type, x: hand.x, y: hand.y, z: hand.z });
  }

  drop(side) {
    this.grip[side] = false;
    const item = this.items.get(this.held[side]);
    this.held[side] = null;
    if (!item || Object.values(this.held).includes(item.id)) return;
    item.collider.setCollisionGroups(ITEM_GROUPS);
    const v = item.body.linvel();
    const s = Math.hypot(v.x, v.y, v.z);
    if (s > 8) item.body.setLinvel({ x: (v.x / s) * 8, y: (v.y / s) * 8, z: (v.z / s) * 8 }, true);
  }

  blame(item, player) {
    if (!player) return;
    item.blame = player.id;
    item.blameT = 4;
  }

  removeItem(item) {
    for (const side of SIDES) if (this.held[side] === item.id) this.held[side] = null;
    for (const p of this.players.values()) if (p.mouthItem === item.id) p.mouthItem = null;
    this.world.removeRigidBody(item.body);
    this.items.delete(item.id);
    this.io.broadcast({ t: 'ev', e: 'gone', id: item.id });
  }

  // Loot goes into the coat lining.
  stashItem(item, player) {
    const p = item.body.translation();
    const value = Math.round(item.def.value * this.mods.loot);
    this.stash += value;
    if (player) player.stats.loot += value;
    this.io.broadcast({ t: 'ev', e: 'pocket', value, name: item.def.name, x: p.x, y: p.y, z: p.z });
    this.progress('loot', 1);
    if (item.type === 'diamond') this.progress('diamond', 1);
    if (item.type === 'captainhat') this.progress('captain', 1);
    this.removeItem(item);
    this.witness(9, 'pocketing things');
  }

  pocket(player, roles) {
    for (const side of SIDES) {
      if (!roles.includes(side)) continue;
      const item = this.items.get(this.held[side]);
      if (item?.def.kind === 'loot') this.stashItem(item, player);
    }
  }

  bite(player) {
    const m = mouth(this.guy);
    let best = null;
    let bestD = 0.55;
    for (const side of SIDES) {
      const item = this.items.get(this.held[side]);
      if (!item || item.def.kind !== 'food') continue;
      const d = dist3(m, item.body.translation());
      if (d < bestD) { bestD = d; best = item; }
    }
    const value = best ? Math.round(best.def.value * this.mods.food) : 0;
    this.io.broadcast({ t: 'ev', e: 'chomp', x: m.x, y: m.y, z: m.z, got: !!best, value, name: best?.def.name });
    if (!best) return;
    this.eaten += value;
    player.stats.snacks++;
    this.progress('eat', 1);
    if (best.type === 'punch') this.progress('punch', 1);
    this.removeItem(best);
  }

  reply(n) {
    const text = this.event?.id === 'photo' ? 'CHEEEESE!' : REPLIES[n | 0];
    if (!text) return;
    const m = mouth(this.guy);
    this.io.broadcast({ t: 'ev', e: 'guysay', text, x: m.x, y: m.y, z: m.z });
    if (this.event?.id === 'photo') this.event.said = true;
    if (this.prompt?.kind === 'chat') this.replied = true;
  }

  clench() {
    if (!this.tail) return;
    this.tail = false;
    this.tailT = (18 + this.random() * 22) * this.mods.tail;
    this.io.broadcast({ t: 'ev', e: 'clench' });
  }

  // ---------------------------------------------------------------- coat
  climbIn(p) {
    this.dropMouth(p);
    p.inCoat = true;
    p.hits = 0;
    p.pusher.park();
    this.coat.push(p.id);
    this.releaseHands();
    const x = this.guy ? this.guy.x : this.coatPos.x;
    const z = this.guy ? this.guy.z : this.coatPos.z;
    this.io.broadcast({ t: 'ev', e: 'climb', id: p.id, x, z });
    this.witness(12, 'something climbing into that coat');
  }

  leaveCoat(p, voluntary) {
    const at = this.guy ? { x: this.guy.x, z: this.guy.z } : this.coatPos;
    this.releaseHands();
    this.coat = this.coat.filter((id) => id !== p.id);
    p.inCoat = false;
    if (this.guy && !this.coat.length) {
      this.coatPos = { x: this.guy.x, z: this.guy.z, heading: this.guy.heading };
      this.guy = null;
    }
    const a = this.random() * Math.PI * 2;
    const free = collideCircle(this.level.solids, at.x + Math.cos(a) * 0.6, at.z + Math.sin(a) * 0.6, 0.25, 0, 0.6);
    this.place(p, free.x, 0, free.z, [Math.cos(a) * 1.5, 3, Math.sin(a) * 1.5]);
    if (voluntary) this.witness(14, 'a raccoon falling out of a man');
  }

  releaseHands() {
    for (const side of SIDES) this.drop(side);
  }

  stand() {
    if (this.guy || !this.coat.length) return;
    const free = collideCircle(this.level.solids, this.coatPos.x, this.coatPos.z, CFG.guy.radius, 0, 2.2);
    this.guy = createBody(free.x, free.z, this.coatPos.heading);
    this.guy.born = this.nextGuyId++;
    this.standT = 0;
    this.tail = false;
    this.tailT = (15 + this.random() * 20) * this.mods.tail;
    this.io.broadcast({ t: 'ev', e: 'stand', x: free.x, z: free.z, crew: this.coat });
  }

  fall() {
    const b = this.guy;
    if (!b) return;
    const legs = this.owner('legs');
    if (legs) legs.stats.falls++;
    this.releaseHands();
    const lean = leanAmount(b) || 1;
    const dir = { x: b.lx / lean, z: b.lz / lean };
    const land = collideCircle(this.level.solids, b.x + dir.x * 0.9, b.z + dir.z * 0.9, 0.3, 0, 1.5);
    this.coatPos = { x: land.x, z: land.z, heading: b.heading };
    this.guy = null;
    const crew = this.coat.map((id) => this.players.get(id));
    this.coat = [];
    this.climbLock = 2.2;
    crew.forEach((p, i) => {
      p.inCoat = false;
      const a = (i / crew.length) * Math.PI * 2 + this.random() * 2;
      const at = collideCircle(this.level.solids, land.x + Math.cos(a) * 0.45, land.z + Math.sin(a) * 0.45, 0.25, 0, 0.6);
      this.place(p, at.x, 0.8, at.z, [Math.cos(a) * 3 + dir.x, 3.5, Math.sin(a) * 3 + dir.z]);
    });
    // Everything nearby goes flying.
    for (const item of this.items.values()) {
      if (item.carried) continue;
      const q = item.body.translation();
      const d = dist2d(q.x, q.z, land.x, land.z);
      if (d > 1.4) continue;
      const m = item.def.mass * (1.6 - d);
      item.body.applyImpulse({ x: ((q.x - b.x) / (d + 0.3)) * m + dir.x * m, y: m * 1.3, z: ((q.z - b.z) / (d + 0.3)) * m + dir.z * m }, true);
      this.blame(item, legs);
    }
    this.io.broadcast({ t: 'ev', e: 'fall', x: land.x, z: land.z, dx: dir.x, dz: dir.z, heading: b.heading });
    interrupt(this);
    const watcher = this.npcs.find((n) => npcSees(this, n, { x: land.x, y: 1, z: land.z }));
    if (this.phase === 'party' && (watcher || cameraSees(this, land.x, 1, land.z))) {
      if (watcher) this.say(watcher, this.random.pick(['He came APART!', 'Is that man… made of animals?!', 'Somebody call a doctor! Or a vet!']));
      this.suspect(34, 'the man exploded', watcher);
    }
  }

  // ---------------------------------------------------------------- raccoons
  raccoonUse(p) {
    if (raccoonStation(this, p)) return;
    const r = p.rac;
    const caught = [...this.players.values()].filter((q) => q.caught);
    if (caught.length && dist2d(r.x, r.z, CRATE.x, CRATE.z) < 1.4) {
      caught.forEach((q, i) => {
        q.caught = false;
        q.hits = 0;
        this.place(q, CRATE.x + 0.5 + i * 0.3, 0.6, CRATE.z - 0.5, [1, 3, -1]);
      });
      this.io.broadcast({ t: 'ev', e: 'freed', name: p.name, x: CRATE.x, z: CRATE.z });
      return;
    }
    const cx = this.guy ? this.guy.x : this.coatPos.x;
    const cz = this.guy ? this.guy.z : this.coatPos.z;
    const nearCoat = dist2d(r.x, r.z, cx, cz) < 1.15 && r.y < 1.4;
    const mouthItem = this.items.get(p.mouthItem);
    if (nearCoat) {
      if (mouthItem) {
        if (mouthItem.def.kind === 'prop') this.dropMouth(p);
        else {
          p.mouthItem = null;
          mouthItem.body.setEnabled(true);
          this.stashItem(mouthItem, p);
        }
      } else if (this.climbLock <= 0 && this.coat.length < 4) this.climbIn(p);
      return;
    }
    if (mouthItem) { this.dropMouth(p); return; }
    let best = null;
    let bestD = 0.85;
    for (const item of this.items.values()) {
      if (item.carried || item.def.mass > 2.2 || Object.values(this.held).includes(item.id)) continue;
      const q = item.body.translation();
      const d = Math.hypot(q.x - r.x, (q.y - (r.y + 0.3)) * 0.7, q.z - r.z);
      if (d < bestD) { bestD = d; best = item; }
    }
    if (!best) return;
    best.carried = true;
    best.body.setEnabled(false);
    p.mouthItem = best.id;
    this.blame(best, p);
    this.io.broadcast({ t: 'ev', e: 'grab', type: best.type, x: r.x, y: r.y + 0.3, z: r.z });
    if (best.type === 'diamond') this.progress('diamond', 1);
    if (best.type === 'captainhat') this.progress('captain', 1);
  }

  dropMouth(p) {
    const item = this.items.get(p.mouthItem);
    p.mouthItem = null;
    if (!item) return;
    const f = forward(p.rac.yaw);
    item.carried = false;
    item.body.setEnabled(true);
    item.body.setTranslation({ x: p.rac.x + f.x * 0.3, y: p.rac.y + 0.45, z: p.rac.z + f.z * 0.3 }, true);
    item.body.setLinvel({ x: f.x * 1.5, y: 1, z: f.z * 1.5 }, true);
    this.blame(item, p);
  }

  swipe(p) {
    const f = forward(p.rac.yaw);
    const x = p.rac.x + f.x * 0.45;
    const z = p.rac.z + f.z * 0.45;
    for (const item of this.items.values()) {
      if (item.carried) continue;
      const q = item.body.translation();
      if (Math.hypot(q.x - x, q.y - p.rac.y - 0.35, q.z - z) > 0.7) continue;
      const m = Math.min(item.def.mass, 2.5) * 3.2;
      item.body.applyImpulse({ x: f.x * m, y: m * 0.55, z: f.z * m }, true);
      this.blame(item, p);
    }
    swipeStation(this, x, z);
    this.io.broadcast({ t: 'ev', e: 'swipe', id: p.id });
  }

  // ---------------------------------------------------------------- suspicion
  suspect(amount, why, npc) {
    if (this.phase !== 'party' || amount <= 0) return;
    if (npc) this.noticing.set(npc.id, 40);
    this.susp = Math.min(100, this.susp + amount * sharpnessFor(this.night) * this.mods.suspicion);
    this.why = why;
    this.whyT = 2.5;
    if (this.susp >= 100) this.bust(npc);
  }

  // Suspicion that only counts if somebody (or something) is looking.
  witness(amount, why) {
    const at = this.guy ? { x: this.guy.x, y: 1.4, z: this.guy.z } : { x: this.coatPos.x, y: 0.5, z: this.coatPos.z };
    const npc = this.npcs.find((n) => npcSees(this, n, at));
    if (npc || cameraSees(this, at.x, at.y, at.z)) this.suspect(amount, why, npc);
  }

  calm(amount) {
    this.susp = Math.max(0, this.susp - amount);
  }

  sighted(npc, id) {
    const p = this.players.get(id);
    if (!p || p.seenT > 0) return;
    p.seenT = 7;
    this.say(npc, this.random.pick(['RACCOON!!', 'EEK! A raccoon!', 'Get out, you bandit!', 'NOT IN THIS HOUSE!']));
    this.suspect(16, 'a raccoon sighting', npc);
  }

  bust(npc) {
    if (this.busted) return;
    this.busted = true;
    this.phase = 'panic';
    this.panicT = CFG.round.panicSeconds;
    this.talker = null;
    this.prompt = null;
    this.io.broadcast({ t: 'ev', e: 'bust' });
    const shouter = npc || this.npcs.find((n) => n.kind === 'guard');
    if (shouter) this.say(shouter, "THAT'S NO MAN! THAT'S RACCOONS!!", 4);
    for (const n of this.npcs) n.cooldown = 0.8 + this.random() * 1.2;
  }

  swat(npc, prey) {
    this.io.broadcast({ t: 'ev', e: 'swat', npc: npc.id });
    if (prey === 'guy') {
      const b = this.guy;
      if (!b) return;
      const d = dist2d(npc.x, npc.z, b.x, b.z) || 1;
      const hit = 2.6 * this.mods.bump;
      kick(b, ((b.x - npc.x) / d) * hit, ((b.z - npc.z) / d) * hit);
      b.age = 2;
      return;
    }
    const p = this.players.get(prey);
    if (!p || p.inCoat || p.caught || p.stun > 0) return;
    this.dropMouth(p);
    p.hits++;
    p.stun = 1.2;
    p.seenT = 7;
    if (p.hits >= CFG.raccoon.hitsToCatch + this.mods.hits) {
      p.caught = true;
      p.stats.caught++;
      p.pusher.park();
      this.place(p, CRATE.x, 0.1, CRATE.z);
      this.io.broadcast({ t: 'ev', e: 'caught', id: p.id, name: p.name });
      if ([...this.players.values()].every((q) => q.caught)) this.finish('caught');
    } else {
      const d = dist2d(npc.x, npc.z, p.rac.x, p.rac.z) || 1;
      this.place(p, p.rac.x, p.rac.y + 0.1, p.rac.z, [((p.rac.x - npc.x) / d) * 6, 4.5, ((p.rac.z - npc.z) / d) * 6]);
    }
  }

  say(npc, text, seconds = 3) {
    this.io.broadcast({ t: 'ev', e: 'say', id: npc.id, text, dur: seconds });
  }

  toast(text) {
    this.io.broadcast({ t: 'ev', e: 'toast', text });
  }

  headVoice() {
    return this.owner('head')?.input.mic || 0;
  }

  guyShaking(spot) {
    if (!this.guy) return false;
    return SIDES.some((side) => this.grip[side] && dist3(handWorld(this.guy, side), spot) < 0.45);
  }

  conversationWon(kind) {
    this.replied = false;
    this.progress(kind === 'shake' ? 'shake' : 'chat', 1);
  }

  progress(id, amount) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task || task.done) return;
    task.progress = Math.min(TASKS[id].target, task.progress + amount);
    if (task.progress < TASKS[id].target) return;
    task.done = true;
    this.bonus += TASK_BONUS;
    this.io.broadcast({ t: 'ev', e: 'task', text: TASKS[id].text, value: TASK_BONUS });
  }

  // ---------------------------------------------------------------- simulation
  tick(dt = 1 / 60) {
    this.tick_++;
    if (this.phase === 'results') {
      // Nobody should be stuck waiting on a stranger to press a button.
      if (this.open && (this.resultsT -= dt) <= 0) this.newRound();
      return;
    }
    this.climbLock -= dt;
    this.whyT -= dt;
    if (!this.prompt) this.replied = false;
    for (const [id, left] of this.noticing) this.noticing.set(id, left - 1);

    this.tickGuy(dt);
    this.tickPlayers(dt);
    updateNpcs(this, dt);
    tickGadgets(this, dt);
    tickEvents(this, dt);
    tickFeatures(this, dt);
    this.tickItems(dt);
    this.tickRound(dt);
  }

  tickGuy(dt) {
    // Don't make everyone wait for somebody who has wandered off.
    const free = [...this.players.values()].filter((p) => !p.caught && !(this.open && !p.inCoat && p.idle > 30));
    this.lastBump = 0;
    if (!this.guy) {
      this.guyLegs.park();
      this.guyTorso.park();
      this.handPushers.left.park();
      this.handPushers.right.park();
      const ready = this.coat.length > 0 && this.coat.length >= Math.min(free.length, 4);
      this.standT = ready ? this.standT + dt : 0;
      if (this.standT > 1) this.stand();
      return;
    }
    const b = this.guy;
    const legs = this.owner('legs');
    const head = this.owner('head');
    const keys = legs?.input.keys || 0;
    const walkInput = (keys & K.FWD ? 1 : 0) - (keys & K.BACK ? 1 : 0);
    const turn = (keys & K.LEFT ? 1 : 0) - (keys & K.RIGHT ? 1 : 0);

    const lean = { x: 0, y: 0 };
    if (head) {
      const h = head.input.keys;
      if (this.rolesOf(head.id).includes('legs')) {
        lean.x = (h & K.LEANR ? 1 : 0) - (h & K.LEANL ? 1 : 0);
      } else {
        lean.x = (h & K.RIGHT ? 1 : 0) - (h & K.LEFT ? 1 : 0);
        lean.y = (h & K.FWD ? 1 : 0) - (h & K.BACK ? 1 : 0);
      }
      b.head.yaw = clamp(head.input.yaw, -2.2, 2.2);
      b.head.pitch = head.input.pitch;
    } else {
      b.head.yaw *= 0.9;
      b.head.pitch = -0.7 * (1 - Math.exp(-b.age)); // headless: chin drops
    }

    const arms = {};
    const load = {};
    for (const side of SIDES) {
      const p = this.owner(side);
      const item = this.items.get(this.held[side]);
      load[side] = item ? item.def.mass : 0;
      // Someone who is also the head keeps their arms down until they use them,
      // so they can see (and don't walk around like a zombie).
      const relaxed = p && this.rolesOf(p.id).includes('head') && !this.grip[side] && !item;
      if (!p || !p.input.aim || relaxed) { arms[side] = null; continue; }
      const feeding = p.input.keys & K.FEED && item?.def.kind === 'food';
      if (feeding) {
        arms[side] = mouth(b);
      } else {
        const aim = fromLocal(b, p.input.aim);
        aim.y = clamp(aim.y, 0, 2.6);
        // Two hands on one brain: keep them shoulder-width-ish apart.
        const both = this.rolesOf(p.id).includes('left') && this.rolesOf(p.id).includes('right');
        if (both) {
          const spread = (side === 'left' ? -1 : 1) * 0.13;
          aim.x += Math.cos(b.heading) * spread;
          aim.z += -Math.sin(b.heading) * spread;
        }
        arms[side] = aim;
      }
    }

    const solo = this.coat.length === 1;
    const tilt = this.rock?.tilt || 0;
    const events = stepBody(
      b, dt,
      { walk: walkInput, turn, run: !!(keys & K.RUN), hop: this.hop, lean, leanYaw: b.heading + b.head.yaw, arms },
      this.level.solids, load, this.random, solo ? 0.6 : 1,
      this.mods, tilt ? { x: tilt * 9.81 * 0.95, z: 0 } : null,
    );
    this.hop = false;
    this.lastBump = events.bump;
    for (const side of SIDES) if (this.grip[side] && !this.held[side]) this.grab(side);

    // Bumping into guests.
    for (const n of this.npcs) {
      if (n.state === 'down') continue;
      const dx = b.x - n.x;
      const dz = b.z - n.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.68 || d < 1e-4) continue;
      const closing = -((b.vx * dx + b.vz * dz) / d);
      const out = collideCircle(this.level.solids, n.x + (dx / d) * 0.68, n.z + (dz / d) * 0.68, 0.36, 0, 2.2);
      b.x = out.x;
      b.z = out.z;
      if (closing > 0.8 && !(n.bumpT > this.tick_)) {
        n.bumpT = this.tick_ + 90;
        const hit = closing * 0.6 * this.mods.bump;
        kick(b, (dx / d) * hit, (dz / d) * hit);
        if (n.state !== 'chase') {
          this.say(n, this.random.pick(['Watch it!', 'Oof!', 'Excuse YOU.', 'My drink!']), 2);
          this.suspect(7, 'shoving people', n);
        }
      }
    }
    if (events.bump > 1.2) this.io.broadcast({ t: 'ev', e: 'bonk', x: b.x, z: b.z });
    if (events.landed) this.io.broadcast({ t: 'ev', e: 'land', x: b.x, z: b.z });

    this.guyLegs.move(b.x, 0.45 + b.hop, b.z);
    const chest = torsoPoint(b, 1.4);
    this.guyTorso.move(chest.x, chest.y, chest.z);
    // Hands only knock things over when swung; a careful reach doesn't.
    for (const side of SIDES) {
      const h = handWorld(b, side);
      if (b.hands[side].speed > 4.6) this.swing[side] = 0.15;
      this.swing[side] -= dt;
      if (this.held[side] || this.swing[side] <= 0) this.handPushers[side].park();
      else this.handPushers[side].move(h.x, h.y, h.z);
    }

    // Tail malfunction.
    if (!this.tail && this.phase === 'party') {
      this.tailT -= dt;
      if (this.tailT <= 0) {
        this.tail = true;
        this.io.broadcast({ t: 'ev', e: 'tail' });
      }
    }

    if (events.fell) this.fall();
    else this.judge(dt);
  }

  // What the guests make of the gentleman's behaviour.
  judge(dt) {
    const b = this.guy;
    if (this.phase !== 'party' || b.z > 7.8 || this.event?.id === 'blackout') return;
    const watchers = this.npcs.filter((n) => n.state !== 'chase' && npcSees(this, n, { x: b.x, y: 1.6, z: b.z }));
    const floor = this.level.venue.dance;
    const onFloor = !!floor && b.x > floor.minX && b.x < floor.maxX && b.z > floor.minZ && b.z < floor.maxZ;
    const speed = Math.hypot(b.vx, b.vz);
    const f = forward(b.heading);
    const handSpeed = Math.max(b.hands.left.speed, b.hands.right.speed);
    if (onFloor && (speed > 0.5 || handSpeed > 1.2 || leanAmount(b) > 0.2)) this.progress('dance', dt);

    let worst = 0;
    let why = '';
    let total = 0;
    const add = (rate, reason) => {
      total += rate;
      if (rate > worst) { worst = rate; why = reason; }
    };
    const filmed = cameraSees(this, b.x, 1.6, b.z);
    if (watchers.length || filmed) {
      const free = onFloor || this.event?.id === 'dance' ? 0.15 : 1; // anything goes while dancing
      const lean = leanAmount(b);
      if (lean > 0.3) add((lean - 0.3) * 26 * free, 'all that wobbling');
      if (speed > 2.6) add(2.5 * free, 'running indoors');
      if (b.vx * f.x + b.vz * f.z < -0.5) add(2.5 * free, 'walking backwards');
      if (handSpeed > 4.2) add(6 * free, 'flailing arms');
      if (this.event?.id !== 'toast' && (b.hands.left.y > 2.05 || b.hands.right.y > 2.05)) add(5 * free, 'hands in the air');
      if (Math.abs(b.head.yaw) > 1.75) add(8, 'his head is on backwards');
      if (this.tail) add(7, 'a fluffy striped tail');
    }
    // Knees and elbows are not supposed to talk.
    const near = this.npcs.some((n) => n.state !== 'chase' && n.state !== 'down' && dist2d(n.x, n.z, b.x, b.z) < 4.2);
    if (near) {
      for (const id of this.coat) {
        const p = this.players.get(id);
        const isHead = this.rolesOf(id).includes('head');
        const mic = p.input.mic;
        if (!isHead && mic > 0.22) {
          add((mic - 0.18) * 30 * this.mods.kneeVoice, 'voices coming from his knees');
          p.stats.knees += dt * mic;
        } else if (isHead && mic > 0.8) add(8, 'all that screaming');
      }
    }
    const crowd = 1 + 0.12 * Math.max(0, watchers.length - 1);
    if (total > 0) {
      for (const n of watchers) this.noticing.set(n.id, 40);
      this.suspect(total * crowd * dt, why, watchers[0]);
    }
    else this.susp = Math.max(0, this.susp - CFG.suspicion.decay * dt);
  }

  tickPlayers(dt) {
    for (const p of this.players.values()) {
      p.idle += dt;
      if (this.open && p.inCoat && p.idle > IDLE_SECONDS) {
        p.idle = 0;
        this.leaveCoat(p, false);
        this.toast(`${p.name} dozed off and slid out of the coat.`);
      }
      p.stun -= dt;
      p.seenT -= dt;
      if (p.inCoat || p.caught) { p.pusher.park(); continue; }
      p.pusher.move(p.rac.x, p.rac.y + 0.25, p.rac.z);
      if (p.seenT <= 0 && this.phase === 'party' && p.rac.z < 7.6 && cameraSees(this, p.rac.x, p.rac.y + 0.3, p.rac.z)) {
        p.seenT = 7;
        this.toast(`${p.name} was caught on camera!`);
        this.suspect(14, 'a raccoon on camera');
      }
      if (p.input.keys & K.DRAG && !this.guy && p.stun <= 0) {
        const d = dist2d(p.rac.x, p.rac.z, this.coatPos.x, this.coatPos.z);
        if (d > 0.45 && d < 1.6) {
          const step = Math.min(d - 0.45, 3 * dt);
          const moved = collideCircle(
            this.level.solids,
            this.coatPos.x + ((p.rac.x - this.coatPos.x) / d) * step,
            this.coatPos.z + ((p.rac.z - this.coatPos.z) / d) * step,
            0.2, 0, 0.5,
          );
          this.coatPos.x = moved.x;
          this.coatPos.z = moved.z;
        }
      }
    }
  }

  tickItems(dt) {
    // Held items chase their hands.
    for (const item of this.items.values()) {
      const sides = SIDES.filter((s) => this.held[s] === item.id);
      if (!sides.length || !this.guy) continue;
      let x = 0;
      let y = 0;
      let z = 0;
      for (const s of sides) {
        const h = handWorld(this.guy, s);
        x += h.x / sides.length;
        y += h.y / sides.length;
        z += h.z / sides.length;
      }
      const p = item.body.translation();
      const dx = x - p.x;
      const dy = y - p.y;
      const dz = z - p.z;
      if (Math.hypot(dx, dy, dz) > 1.15) {
        sides.forEach((s) => this.drop(s));
        continue;
      }
      const gain = 18;
      let vx = dx * gain;
      let vy = dy * gain;
      let vz = dz * gain;
      const s = Math.hypot(vx, vy, vz);
      if (s > 9) { vx *= 9 / s; vy *= 9 / s; vz *= 9 / s; }
      item.body.setLinvel({ x: vx, y: vy, z: vz }, true);
      const w = item.body.angvel();
      item.body.setAngvel({ x: w.x * 0.8, y: w.y * 0.8, z: w.z * 0.8 }, true);
    }

    const before = new Map();
    for (const item of this.items.values()) {
      if (!item.carried && !item.body.isSleeping()) before.set(item.id, item.body.linvel());
    }
    this.npcs.forEach((n, i) => {
      if (n.state === 'down') this.npcPushers[i].park();
      else this.npcPushers[i].move(n.x, 0.8, n.z);
    });
    this.world.step();

    for (const item of this.items.values()) {
      item.age += dt;
      item.blameT -= dt;
      if (item.carried) continue;
      const p = item.body.translation();
      if (p.y < -3 || Math.abs(p.x) > 40 || Math.abs(p.z) > 40) { this.removeItem(item); continue; }
      const was = before.get(item.id);
      if (!was) continue;
      const v = item.body.linvel();
      const jolt = Math.hypot(v.x - was.x, v.y - was.y + 9.81 * dt, v.z - was.z);
      const held = Object.values(this.held).includes(item.id);
      if (item.def.fragile && jolt > item.def.fragile * (held ? 1.6 : 1) && item.age > 1) {
        this.smash(item);
      } else if (jolt > 2.2 && !(item.thudT > this.tick_)) {
        item.thudT = this.tick_ + 20;
        this.io.broadcast({ t: 'ev', e: 'thud', x: p.x, y: p.y, z: p.z, power: round(Math.min(1, jolt / 6)), type: item.type });
      }
    }
  }

  smash(item) {
    const p = item.body.translation();
    const culprit = this.players.get(item.blame);
    this.io.broadcast({ t: 'ev', e: 'smash', type: item.type, x: p.x, y: p.y, z: p.z });
    if (culprit && item.blameT > 0) {
      culprit.stats.smashed++;
      if (BREAKABLE_PRIZES.includes(item.type)) this.progress('smash', 1);
    }
    const watcher = this.npcs.find((n) => dist2d(n.x, n.z, p.x, p.z) < 7 && npcSees(this, n, { x: p.x, y: 0.9, z: p.z }, 7));
    const guyNear = this.guy && dist2d(this.guy.x, this.guy.z, p.x, p.z) < 2.2;
    if (watcher && guyNear && item.type !== 'plate') {
      this.say(watcher, this.random.pick(['My heirloom!', 'Butterfingers!', 'That was 14th century!']), 2.5);
      this.suspect(item.type === 'vase' ? 14 : 8, 'breaking things', watcher);
    }
    this.removeItem(item);
  }

  tickRound(dt) {
    const everyone = [...this.players.values()];
    if (!everyone.length) return;
    const free = everyone.filter((p) => !p.caught);
    if (this.phase === 'alley') {
      const inside = (this.guy && this.guy.z < 7.6) || free.some((p) => !p.inCoat && p.rac.z < 7.6);
      if (inside) {
        this.phase = 'party';
        this.io.broadcast({ t: 'ev', e: 'start' });
      }
      return;
    }
    if (this.phase === 'party') {
      this.time -= dt;
      if (this.time <= 0) { this.time = 0; this.finish('time'); return; }
    } else if (this.phase === 'panic') {
      this.panicT -= dt;
      if (this.panicT <= 0) { this.finish('panic'); return; }
    }
    // Leaving only counts once the coat has actually been to the party.
    this.coatWent ||= (this.guy ? this.guy.z : this.coatPos.z) < 7.6;
    const coatOut = this.coatWent && (this.guy
      ? this.guy.z > EXIT_Z
      : this.coatPos.z > EXIT_Z && free.every((p) => p.inCoat || p.rac.z > 8.2));
    this.exitT = coatOut ? this.exitT + dt : 0;
    if (this.exitT > CFG.round.exitSeconds) this.finish('escaped');
  }

  finish(reason) {
    if (this.phase === 'results') return;
    this.phase = 'results';
    this.event = null;
    const coatOut = (this.guy ? this.guy.z : this.coatPos.z) > 8.2 || (reason === 'time' && !this.busted);
    const coatLoot = this.busted && !coatOut ? Math.round(this.stash * 0.25) : this.stash;
    const haul = coatLoot + this.eaten + this.bonus;
    const met = reason !== 'caught' && haul >= this.quota;
    const night = this.night;
    // The crew keeps the money: all of it for a good night, half for a bad one.
    const banked = met ? haul : Math.floor(haul / 2);
    this.campaign.bank += banked;
    if (met) this.campaign.night += 1;
    this.save();

    const best = (title, stat, format) => {
      let top = null;
      for (const p of this.players.values()) if (p.stats[stat] > 0 && (!top || p.stats[stat] > top.stats[stat])) top = p;
      return top ? { title, name: top.name, color: top.color, detail: format(top.stats[stat]) } : null;
    };
    const awards = [
      best('Worst Legs in the Business', 'falls', (v) => `${v} collapse${v > 1 ? 's' : ''}`),
      best('Loudest Knee', 'knees', (v) => `${v.toFixed(0)}s of leg opinions`),
      best('Stickiest Paws', 'loot', (v) => `$${v} pocketed`),
      best('Snack Goblin', 'snacks', (v) => `${v} snack${v > 1 ? 's' : ''} inhaled`),
      best('Property Damage', 'smashed', (v) => `${v} item${v > 1 ? 's' : ''} destroyed`),
      best('Frequent Flyer at Animal Control', 'caught', (v) => `crated ${v}×`),
    ].filter(Boolean);

    this.result = {
      t: 'ev', e: 'results', reason, met, night, haul, banked, quota: this.quota,
      coatLoot, stash: this.stash, eaten: this.eaten, bonus: this.bonus, busted: this.busted,
      tasks: this.tasks.map((t) => ({ text: TASKS[t.id].text, done: t.done })),
      awards, campaign: this.campaign,
      auto: this.open ? PUBLIC_RESULTS_SECONDS : 0,
    };
    this.resultsT = PUBLIC_RESULTS_SECONDS;
    this.io.broadcast(this.result);
  }

  // ---------------------------------------------------------------- snapshots
  snapshot(full = false) {
    const items = [];
    for (const it of this.items.values()) {
      if (it.carried) continue;
      if (!full && it.body.isSleeping() && it.sent) continue;
      const t = this.itemTransform(it);
      const key = t.join();
      if (!full) {
        if (key === it.sent) continue;
        it.sent = key;
      }
      items.push([it.id, ...t]);
    }
    const b = this.guy;
    const r = (v) => round(v, 1000);
    const hand = (s) => [r(b.hands[s].x), r(b.hands[s].y), r(b.hands[s].z)];
    const players = {};
    for (const p of this.players.values()) {
      players[p.id] = [
        r(p.rac.x), r(p.rac.y), r(p.rac.z), r(p.rac.yaw), r(p.rac.moving), r(p.input.mic),
        p.caught ? 1 : 0, p.mouthItem || 0, p.stun > 0 ? 1 : 0, p.seenT > 0 ? 1 : 0,
      ];
    }
    return {
      t: 'snap',
      lv: this.seed,
      s: this.tick_,
      ph: this.phase,
      time: r(this.phase === 'panic' ? this.panicT : this.time),
      susp: r(this.susp),
      why: this.whyT > 0 ? this.why : '',
      stash: this.stash,
      eaten: this.eaten,
      bonus: this.bonus,
      quota: this.quota,
      night: this.night,
      tasks: this.tasks.map((t) => [t.id, round(t.progress, 10), t.done ? 1 : 0]),
      exit: r(this.exitT),
      guy: b && [r(b.x), r(b.z), r(b.heading), r(b.lx), r(b.lz), r(b.hop), r(b.phase), r(Math.hypot(b.vx, b.vz)), r(b.head.yaw), r(b.head.pitch), ...hand('left'), ...hand('right'), this.tail ? 1 : 0],
      held: [this.items.get(this.held.left)?.id || 0, this.items.get(this.held.right)?.id || 0],
      coat: this.coat,
      cp: [r(this.coatPos.x), r(this.coatPos.z), r(this.coatPos.heading)],
      p: players,
      n: this.npcs.map((n) => [r(n.x), r(n.z), r(n.yaw), NPC_STATE[n.state], this.noticing.get(n.id) > 0 ? 1 : 0]),
      prompt: this.prompt && [this.prompt.npc, this.prompt.kind],
      ev: this.event && [this.event.id, this.event.phase, round(this.event.t, 10)],
      st: featureSnapshot(this),
      g: this.gadgets.map((g) => [g.id, g.type, r(g.x), r(g.z), r(g.yaw)]),
      i: items,
    };
  }
}
