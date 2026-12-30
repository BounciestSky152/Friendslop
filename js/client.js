// What one player sees, hears and presses.
import * as THREE from '../vendor/three.module.js';
import { CFG, ROLE_SETS } from './config.js';
import { ITEMS } from './items.js';
import { buildLevel, roomAt, CRATE } from './level.js';
import { venueById, CLUB } from './venues/index.js';
import { GADGETS, COATS, modifiers, newProfile } from './progress.js';
import { QUESTS } from './quests.js';
import { Shop } from './shop.js';
import { segmentHit, groundHeight } from './geo.js';
import { Effects, symbol } from './fx.js';
import { setOutlines } from './look.js';
import { clamp, damp, lerp, lookDir, Glide } from './util.js';
import { buildScene, updateStations, followShadows } from './scene.js';
import { buildClubhouse } from './clubhouse-scene.js';
import { Bloom } from './post.js';
import { Ultra } from './ultra/index.js';
import { makeGuy, makeRaccoon, makeCoatPile, makeNpc, makeItem, makeGadget, poseGuy } from './models.js';
import {
  createBody, torsoPoint, shoulder, mouth, eyes, forward, rightOf, toLocal, leanAmount,
} from './sim/body.js';
import { shakeSpot } from './sim/npc.js';
import { K, EVENTS } from './sim/protocol.js';
import { dialogFor, replyText } from './sim/dialog.js';
import { Raccoon } from './raccoon.js';
import { isTouch, strongGraphics } from './device.js';
import { ROLE_INFO } from './hud.js';

const PART_NAME = { legs: 'legs', left: 'left arm', right: 'right arm', head: 'head' };
const NPC_PITCH = [150, 230, 120, 260, 180, 205, 135, 240];
const SPILL_COLORS = { cake: 0xff9ecb, turkey: 0xb8652b, punch: 0xe63956, vase: 0x2f7fd6, plate: 0xfdfbf4, bottle: 0x2d8a4e };
const itemRadius = (type) => {
  const [w, h, d] = ITEMS[type].size;
  return (w + h + d) / 6;
};

export class Client {
  constructor({ session, audio, voice, hud, input, settings, canvas, touch = null }) {
    Object.assign(this, { session, audio, voice, hud, input, settings, canvas, touch });
    // Phone screens are dense and their chips are small: render a bit softer.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch });
    this.sharpness = Math.min(devicePixelRatio, isTouch ? 1.25 : 1.5);
    this.renderer.setPixelRatio(this.sharpness);
    this.slow = 0;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true; // the key light decides whether to cast
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.bloom = Bloom.supported(this.renderer) ? new Bloom(this.renderer) : null;
    this.ultra = Ultra.supported(this.renderer) ? new Ultra(this.renderer, { textureSize: strongGraphics() ? 1024 : 512 }) : null;
    this.quality = settings.graphics;
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.04, 90);
    this.spyCamera = new THREE.PerspectiveCamera(58, 1.6, 0.1, 60);
    this.players = new Map(); // id -> {name, color}
    this.raccoons = new Map();
    this.items = new Map();
    this.npcs = [];
    this.me = session.id;
    this.rac = new Raccoon();
    this.epoch = -1;
    this.snap = null;
    this.level = null;
    this.body = null;
    this.look = { yaw: 0, pitch: -0.15, rel: 0 };
    this.mode = 'raccoon';
    this.dist = 2.3;
    this.airDist = 1.15;
    this.aim = null;
    this.target = null;
    this.shake = 0;
    this.sendTimer = 0;
    this.time = 0;
    this.holding = new Set();
    this.resultsShown = false;
    this.gadget = 'banana';
    this.gadgets = new Map();
    this.mine = newProfile(); // my pockets, points and quests
    this.spectating = '';
    this.span = 0.05; // time between snapshots, as they actually arrive
    this.shop = new Shop(document.getElementById('results'), {
      buy: (kind, id) => this.session.toHost({ t: 'buy', kind, id }),
      equip: (kind, id) => this.session.toHost({ t: 'equip', kind, id }),
      next: () => this.session.toHost({ t: 'next' }),
      close: () => this.closeShop(),
    });
    this.hud.wire({
      bail: () => this.act('bail'),
      watch: (step) => this.cycleSpectate(step),
      back: () => { this.spectating = ''; },
    });

    input.on((type, code) => this.onKey(type, code));
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- level
  loadLevel(msg) {
    this.hud.clearPins();
    this.shop.close();
    this.input.enabled = true;
    this.resultsShown = false;
    if (this.scene) {
      this.ultra?.leave();
      this.scene.traverse((o) => { o.material?.map?.dispose?.(); });
      this.key?.shadow.dispose();
    }
    this.levelId = msg.seed;
    this.campaign = msg.campaign;
    this.level = buildLevel(msg.venue, msg.seed);
    this.tall = this.level.solids.filter((s) => s.y1 > 1.4);
    this.vaultDoor = this.level.solids.find((s) => s.kind === 'vaultdoor');
    const den = !!this.level.venue.den;
    const built = den ? buildClubhouse(this.level, msg.campaign) : buildScene(this.level);
    this.view = built;
    this.key = built.key;
    this.spectating = '';
    this.focus = null;
    this.guyGlide = new Glide([2, 6, 7]);
    this.lastSnapAt = 0;
    this.scene = built.scene;
    this.tiles = built.tiles;
    this.animate = built.animate;
    this.fx = new Effects(this.scene);
    this.lights = built.lights;
    this.parts = built.parts;
    this.gadgets = new Map();
    this.tilt = 0;
    this.items = new Map();
    for (const [id, type, x, y, z, qx, qy, qz, qw] of msg.items) this.addItem(id, type, [x, y, z], [qx, qy, qz, qw]);
    this.venueId = msg.venue;
    this.npcs = [];
    for (const npc of msg.npcs) this.addNpc(npc);
    this.guyMesh = this.coatMesh = null;
    this.dress();
    this.coatPos = null;
    this.body = null;
    this.snap = null;
    this.raccoons = new Map();
    this.lastRoles = '';
    this.handMarker = null;
    this.guySay = null;
    this.setQuality(this.quality);
  }

  applyGraphics() {
    this.setQuality(this.settings.graphics);
  }

  // ultra: realistic materials and lighting. best: cartoon outlines, shadows
  // and glow. fancy: outlines. fast: neither.
  setQuality(quality) {
    if (quality === 'ultra' && !this.ultra) quality = 'best';
    this.quality = quality;
    this.slow = -3; // give a new look a few seconds to settle
    const sharpness = quality === 'ultra' ? Math.min(this.sharpness, 1.25) : this.sharpness;
    if (this.renderer.getPixelRatio() !== sharpness) {
      this.renderer.setPixelRatio(sharpness);
      this.resize();
    }
    if (!this.scene) return;
    if (quality === 'ultra') this.ultra.enter(this.view, this.level.venue.theme);
    else this.ultra?.leave();
    setOutlines(this.scene, this.outlines);
    if (this.key) this.key.castShadow = quality === 'best' || quality === 'ultra';
    if (quality !== 'best') this.bloom?.dispose();
  }

  get outlines() {
    return this.quality === 'best' || this.quality === 'fancy';
  }

  // (Re)build the guy in whatever the crew is wearing tonight.
  dress() {
    const c = this.campaign;
    const style = { hat: c.hat, coat: COATS[c.coat].color };
    const key = `${c.hat}|${c.coat}`;
    if (this.guyMesh && this.style === key) return;
    this.style = key;
    if (this.guyMesh) this.scene.remove(this.guyMesh, this.coatMesh);
    this.guyMesh = makeGuy(style);
    this.guyMesh.visible = false;
    this.coatMesh = makeCoatPile(style.coat);
    this.scene.add(this.guyMesh, this.coatMesh);
    if (!this.outlines) setOutlines(this.scene, false);
  }

  // The night's report (with a result), or one of the clubhouse counters.
  openShop(result, tab) {
    document.exitPointerLock?.();
    this.input.releaseAll();
    this.input.enabled = false;
    this.shop.open({ result, tab, campaign: this.campaign, me: this.mine, isHost: this.session.isHost });
  }

  closeShop() {
    this.shop.close();
    this.input.enabled = true;
    this.input.lock();
  }

  showName(npc) {
    const c = this.camera.position;
    return Math.hypot(npc.x - c.x, npc.z - c.z) < 4.5 && segmentHit(this.tall, c.x, 1.7, c.z, npc.x, 1.7, npc.z) >= 1;
  }

  addNpc([id, kind, name, look]) {
    const mesh = makeNpc(kind, look, this.venueId, name);
    mesh.visible = false;
    if (!this.outlines) setOutlines(mesh, false);
    this.scene.add(mesh);
    const npc = { id, kind, name, look, mesh, x: 0, z: 0, yaw: 0, glide: new Glide([2]), moving: 0, state: 0, talk: 0, swing: 0 };
    this.hud.pin('tag npc', name, () => (this.showName(npc) ? [npc.x, 2.25, npc.z] : null));
    this.npcs.push(npc);
  }

  addItem(id, type, p, q) {
    const mesh = makeItem(type);
    mesh.position.set(...p);
    mesh.quaternion.set(...q);
    if (!this.outlines) setOutlines(mesh, false);
    this.scene.add(mesh);
    this.items.set(id, {
      id, type, mesh, pos: new THREE.Vector3(...p), quat: new THREE.Quaternion(...q),
      from: new THREE.Vector3(...p), fromQuat: new THREE.Quaternion(...q), at: 0,
    });
  }

  raccoonFor(id) {
    let r = this.raccoons.get(id);
    if (!r) {
      const color = this.players.get(id).color;
      const mesh = makeRaccoon(color);
      if (!this.outlines) setOutlines(mesh, false);
      this.scene.add(mesh);
      r = { id, mesh, x: 0, y: 0, z: 0, yaw: 0, moving: 0, mic: 0, fresh: true, flair: '', glide: new Glide([3]) };
      this.raccoons.set(id, r);
      if (id !== this.me) {
        r.tag = this.hud.pin('tag', this.nameTag(id), () => (r.mesh.visible ? [r.x, r.y + 0.85, r.z] : null));
        r.tag.e.style.color = `#${color.toString(16).padStart(6, '0')}`;
      }
    }
    return r;
  }

  nameTag(id) {
    const p = this.players.get(id);
    return `${p.name} · Lv ${p.level}`;
  }

  // New hat, new raccoon.
  redress(r, flair) {
    this.scene.remove(r.mesh);
    r.flair = flair;
    r.mesh = makeRaccoon(this.players.get(r.id).color, flair);
    if (!this.outlines) setOutlines(r.mesh, false);
    r.mesh.position.set(r.x, r.y, r.z);
    this.scene.add(r.mesh);
  }

  // ---------------------------------------------------------------- network
  onMessage(msg) {
    if (msg.t === 'level') this.loadLevel(msg);
    else if (msg.t === 'players') this.onPlayers(msg.list);
    else if (msg.t === 'snap') this.onSnap(msg);
    else if (msg.t === 'ev') this.onEvent(msg);
    else if (msg.t === 'full') this.onFull?.();
    else if (msg.t === 'kicked') this.onKicked?.();
  }

  onPlayers(list) {
    this.players = new Map(list.map((p) => [p.id, p]));
    this.voice.allow(list.map((p) => p.id).filter((id) => id !== this.me));
    for (const [id, r] of this.raccoons) if (r.tag && this.players.has(id)) r.tag.e.textContent = this.nameTag(id);
    this.onRoster?.();
    for (const [id, r] of this.raccoons) {
      if (this.players.has(id)) continue;
      this.scene.remove(r.mesh);
      r.tag?.remove();
      this.raccoons.delete(id);
      this.voice.hangUp(id);
    }
    // Later arrivals call everyone who was already here.
    for (const p of list) {
      if (p.id === this.me) break;
      this.voice.call(p.id);
    }
  }

  onSnap(s) {
    if (!this.level || s.lv !== this.levelId) return;
    if (this.snap && s.s <= this.snap.s) return;
    const first = !this.snap;
    this.snap = s;
    const now = this.time;
    if (this.lastSnapAt) this.span = clamp(lerp(this.span, now - this.lastSnapAt, 0.1), 0.04, 0.12);
    this.lastSnapAt = now;
    if (s.guy) {
      const [x, z, heading, lx, lz, hop, phase, , headYaw, headPitch, ...hands] = s.guy;
      this.guyGlide.aim([x, z, heading, lx, lz, hop, phase, headYaw, headPitch, ...hands.slice(0, 6)], now, this.span);
    } else this.guyGlide.to = null;
    this.syncGadgets(s.g);
    // The vault door is the one wall that moves.
    if (this.vaultDoor) {
      const list = this.level.solids;
      const at = list.indexOf(this.vaultDoor);
      if (s.st.vault && at >= 0) list.splice(at, 1);
      else if (!s.st.vault && at < 0) list.push(this.vaultDoor);
      this.tall = list.filter((q) => q.y1 > 1.4);
    }
    for (const [id, x, y, z, qx, qy, qz, qw] of s.i) {
      const it = this.items.get(id);
      if (!it) continue;
      it.from.copy(it.mesh.position);
      it.fromQuat.copy(it.mesh.quaternion);
      it.at = now;
      it.pos.set(x, y, z);
      it.quat.set(qx, qy, qz, qw);
    }
    s.n.forEach(([x, z, yaw, state, noticing], i) => {
      const n = this.npcs[i];
      if (!n) return;
      if (noticing) n.noticed = 0.7;
      if (first) Object.assign(n, { x, z, yaw });
      n.glide.aim([x, z, yaw], now, this.span);
      n.state = state;
      n.mesh.visible = true;
    });
    for (const [id, data] of Object.entries(s.p)) {
      // Positions can outrun the player list; wait until we know who this is.
      if (!this.players.has(id)) continue;
      const r = this.raccoonFor(id);
      const [x, y, z, yaw, moving, mic, caught, mouthItem, stun, , pockets, quests, points, flair, worn] = data;
      r.glide.aim([x, y, z, yaw], now, this.span);
      Object.assign(r, { movingTo: moving, mic, caught: !!caught, mouthItem, stun: !!stun });
      if (r.fresh) { Object.assign(r, { x, y, z, yaw }); r.fresh = false; }
      if (r.flair !== worn) this.redress(r, worn);
      if (id !== this.me) continue;
      const mine = { pockets, quests: quests.map(([q, n, done]) => ({ id: q, n, done: !!done })), points, flair, worn };
      const key = JSON.stringify(mine);
      if (key === this.mineKey) continue;
      this.mineKey = key;
      this.mine = mine;
      this.shop.update(this.campaign, mine);
    }
  }

  // Where the man (or his coat) is, for things that happen to him.
  guySpot() {
    if (this.body) return { x: this.body.x, y: 1, z: this.body.z };
    const cp = this.snap?.cp || [0, 0];
    return { x: cp[0], y: 0.4, z: cp[1] };
  }

  syncGadgets(list) {
    const seen = new Set();
    for (const [id, type, x, z, yaw] of list) {
      seen.add(id);
      let g = this.gadgets.get(id);
      if (!g) {
        g = { type, mesh: makeGadget(type), x, z };
        g.mesh.position.set(x, 0, z);
        this.scene.add(g.mesh);
        this.gadgets.set(id, g);
      }
      Object.assign(g, { x, z, yaw });
    }
    for (const [id, g] of this.gadgets) {
      if (seen.has(id)) continue;
      this.scene.remove(g.mesh);
      this.gadgets.delete(id);
    }
  }

  onEvent(m) {
    const at = m.x !== undefined ? { x: m.x, y: m.y ?? 0.8, z: m.z } : null;
    const play = (name, where = at, vol = 1) => this.audio.play(name, where, vol);
    switch (m.e) {
      case 'place':
        this.rac.place(m.x, m.y, m.z, m.v);
        this.epoch = m.epoch;
        break;
      case 'say': {
        const n = this.npcs.find((q) => q.id === m.id);
        if (!n) break;
        n.talk = Math.min(m.dur, 2.2);
        n.bubble?.remove();
        n.bubble = this.hud.pin('bubble', m.text, () => (this.cardFor === n.id ? null : [n.x, 2.5, n.z]), m.dur);
        this.audio.babble(m.text, { x: n.x, y: 1.7, z: n.z }, NPC_PITCH[n.look] * (n.kind === 'guard' ? 0.7 : 1));
        break;
      }
      case 'guysay':
        this.guySay?.remove();
        this.guySay = this.hud.pin('bubble guy', m.text, () => (this.body ? [this.body.x, 2.6, this.body.z] : null), 2.6);
        this.audio.babble(m.text, at, 105, 1);
        break;
      case 'chat': {
        if (this.voice.blocked.has(m.id)) break;
        const p = this.players.get(m.id);
        this.hud.chat(m.name, p?.color ?? 0xffffff, m.text);
        const r = this.raccoons.get(m.id);
        this.hud.pin('bubble', m.text, () => {
          if (this.snap?.coat.includes(m.id)) return this.body ? [this.body.x, 2.5, this.body.z] : [this.snap.cp[0], 0.9, this.snap.cp[1]];
          return r ? [r.x, r.y + 0.95, r.z] : null;
        }, 4);
        break;
      }
      case 'gone': {
        const it = this.items.get(m.id);
        if (it) this.scene.remove(it.mesh);
        this.items.delete(m.id);
        break;
      }
      case 'pocket':
        play('pocket');
        this.float(`+$${m.value}`, at);
        this.fx.burst(at, [0xffd23f, 0xfff2a8], 14, 1.4, { size: 0.035, life: 0.6 });
        break;
      case 'chomp':
        play('chomp');
        if (m.got) {
          this.float(`+$${m.value} nom`, at);
          this.burst(at, 0xe8c37a, 10, 1.5);
        }
        break;
      case 'grab': play('grab'); break;
      case 'thud': play('thud', at, 0.2 + m.power * 0.8); break;
      case 'smash':
        play(['cake', 'turkey'].includes(m.type) ? 'splat' : 'smash');
        this.burst(at, SPILL_COLORS[m.type] ?? 0xffffff, 18, 3);
        break;
      case 'fall': {
        const where = { x: m.x, y: 0.5, z: m.z };
        play('fall', where);
        this.burst(where, 0xd8cdb8, 16, 2.5);
        this.fx.dust({ x: m.x, y: 0, z: m.z }, 0.2, 16);
        this.fx.pop('dizzy', { x: m.x, y: 1.3, z: m.z }, 0.7, { life: 1.3, vy: 0.35 });
        this.shake = 0.5;
        this.hud.banner('THE GUY FELL APART', `Scramble! ${isTouch ? 'Get' : 'E'} near the coat ${isTouch ? 'and tap Climb in' : 'to climb back in'} (order matters)`);
        break;
      }
      case 'stand':
        play('stand', { x: m.x, y: 1.5, z: m.z });
        break;
      case 'climb': play('climb'); break;
      case 'bonk':
        play('bonk');
        this.shake = 0.25;
        this.fx.pop('dizzy', { x: m.x, y: 2.2, z: m.z }, 0.45);
        break;
      case 'land':
        play('thud', at, 0.5);
        this.shake = 0.12;
        this.fx.dust({ x: m.x, y: 0, z: m.z }, 0.12, 9);
        break;
      case 'tail': play('boing', this.body ? { x: this.body.x, y: 0.5, z: this.body.z } : null); break;
      case 'clench': play('clench'); break;
      case 'swipe': {
        const r = this.raccoons.get(m.id);
        if (r) play('swipe', { x: r.x, y: 0.4, z: r.z });
        break;
      }
      case 'swat': {
        const n = this.npcs.find((q) => q.id === m.npc);
        if (!n) break;
        n.swing = 0.3;
        play('swat', { x: n.x, y: 1, z: n.z });
        break;
      }
      case 'start':
        play('start', null);
        this.hud.banner("YOU'RE IN", 'Do the objectives, fill the coat, act natural, walk out');
        break;
      case 'bust':
        play('scratch', null);
        this.shake = 0.4;
        this.hud.banner('BUSTED!', 'Animal control is on the way: hide in the coat, or get out', 3.5);
        break;
      case 'control':
        for (const npc of m.npcs) this.addNpc(npc);
        play('alarm', null);
        this.shake = 0.5;
        this.hud.banner('ANIMAL CONTROL IS HERE', 'Two of them, with nets. Hide in the coat, or run!', 3.5);
        break;
      case 'alibi':
        play('task', null);
        this.hud.banner('YOUR ALIBI HELD', 'They believed you. Do not push it.', 3);
        break;
      case 'quest':
        play('task', null);
        this.fx.confetti(this.guySpot(), 30);
        this.hud.toast(`★ Quest done: ${m.text} (+${m.points} points if you stay out of the pound)`, 'good');
        break;
      case 'task':
        play('task', null);
        this.fx.confetti(this.guySpot(), 70);
        this.hud.toast(`✔ ${m.text}  +$${m.value}`, 'good');
        break;
      case 'caught':
        play('caught', null);
        this.hud.toast(`${m.name} ${m.netted ? 'got netted by animal control' : 'has been crated'}! Free them at the crate by the front door.`, 'bad');
        if (m.id === this.me) this.hud.toast(isTouch ? 'Tap Watch to spectate your friends.' : 'Press E to spectate your friends.');
        break;
      case 'freed':
        play('freed', { x: m.x, y: 0.5, z: m.z });
        this.hud.toast(`${m.name} staged a jailbreak.`, 'good');
        break;
      case 'toast': this.hud.toast(m.text); break;
      case 'results':
        if (m.up.includes(this.me)) this.onLevelUp?.();
        this.resultsShown = true;
        this.campaign = m.campaign;
        play(m.met ? 'win' : 'lose', null);
        if (m.met) for (let i = 0; i < 4; i++) this.fx.confetti({ x: -3 + i * 2, y: 1, z: -3 }, 60);
        this.openShop(m);
        break;
      case 'campaign':
        this.campaign = m.campaign;
        this.shop.update(m.campaign, this.mine);
        this.dress();
        play(m.bought ? 'pocket' : 'click', null);
        if (m.bought) this.hud.toast(m.kind === 'quest' ? `${m.by} took a quest: ${m.label}` : `${m.by} bought ${m.label}`, 'good');
        break;
      case 'spawn':
      case 'collapse':
        for (const [id, type, x, y, z, qx, qy, qz, qw] of m.items) this.addItem(id, type, [x, y, z], [qx, qy, qz, qw]);
        play('collapse', { x: m.x, y: 1, z: m.z });
        this.burst({ x: m.x, y: 1.2, z: m.z }, 0xece2c6, 30, 3.5);
        this.shake = 0.7;
        this.hud.banner('YOU KILLED HIM AGAIN', 'The T-Rex is now in several places');
        break;
      case 'party': {
        play(m.id === 'blackout' ? 'blackout' : 'fanfare', null);
        break;
      }
      case 'partyEnd':
        if (m.id === 'blackout') break;
        play(m.ok ? 'applause' : 'gasp', null, 0.8);
        this.hud.toast(m.ok ? `${EVENTS[m.id].title} Nailed it.` : `${EVENTS[m.id].title} Everyone saw that.`, m.ok ? 'good' : 'bad');
        break;
      case 'flash': play('shutter', null); this.hud.flash(); break;
      case 'cheers': play('clink', at); break;
      case 'gadget':
        play(m.type === 'mouse' ? 'squeak' : m.type === 'stink' ? 'stink' : 'boing', { x: m.x, y: 0.3, z: m.z });
        this.hud.toast(`${m.name} used ${GADGETS[m.type].name}`);
        break;
      case 'slip':
        play('slip', { x: m.x, y: 0.3, z: m.z });
        this.fx.dust({ x: m.x, y: 0, z: m.z }, 0.13, 8);
        this.fx.burst({ x: m.x, y: 0.4, z: m.z }, 0xffe135, 10, 2);
        break;
      case 'note': this.audio.note(m.note, { x: m.x, y: 1, z: m.z }); break;
      case 'applause':
        play('applause', { x: m.x, y: 1.5, z: m.z });
        this.fx.confetti({ x: m.x, y: 1, z: m.z }, 50);
        this.hud.toast('A standing ovation! +$25', 'good');
        break;
      case 'spin': play('spin', { x: m.x, y: 1.3, z: m.z }); break;
      case 'slotwin': {
        const where = { x: m.x, y: 1.5, z: m.z };
        if (m.win) {
          play(m.win >= 150 ? 'jackpot' : 'task', where);
          this.float(`+$${m.win}`, where);
          this.fx.burst(where, [0xffd23f, 0xfff2a8], m.win >= 150 ? 120 : 30, 2.2, { size: 0.06, life: 1.1, up: 1.6 });
          if (m.win >= 150) this.hud.banner('JACKPOT!', 'Everyone is looking. Act like this happens to you a lot.');
        } else play('click', where);
        break;
      }
      case 'wave':
        play('wave', null);
        this.shake = 0.5;
        this.hud.banner('BIG WAVE!', 'LEAN!', 1.8);
        break;
      case 'alarm':
        play('alarm', { x: m.x, y: 2, z: m.z });
        this.hud.banner('ALARM!', 'Act like it wasn’t you', 2);
        break;
      case 'vault': play('thud', { x: m.x, y: 1, z: m.z }); if (m.open) this.hud.toast('The vault is open!', 'good'); break;
      case 'breaker':
        play('blackout', { x: m.x, y: 1, z: m.z });
        this.hud.toast(`${m.name} cut the cameras for 25 seconds`, 'good');
        break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- input
  myRoles() {
    const coat = this.snap?.coat;
    if (!coat) return [];
    const i = coat.indexOf(this.me);
    return i < 0 ? [] : ROLE_SETS[Math.min(coat.length, 4)][i] || [];
  }

  act(a, n) {
    this.session.toHost({ t: 'act', a, n });
  }

  onKey(type, code) {
    if (!this.snap || this.resultsShown) return;
    const crated = !!this.raccoons.get(this.me)?.caught;
    if (crated && type === 'down' && this.spectateKey(code)) return;
    const roles = this.myRoles();
    const inCoat = roles.length > 0;
    const standing = !!this.snap.guy;
    const arms = roles.filter((r) => r === 'left' || r === 'right');
    if (code === 'Mouse0' || code === 'Mouse2') {
      if (!inCoat) {
        if (type === 'down' && code === 'Mouse0') this.act('swipe');
        return;
      }
      if (!arms.length) return;
      const side = arms.length === 2 ? (code === 'Mouse0' ? 'left' : 'right') : arms[0];
      this.act(type === 'down' ? 'grab' : 'drop', side);
      return;
    }
    if (type !== 'down') return;
    if (code === 'KeyE') {
      if (!inCoat) {
        const post = this.snap.ph === 'club' ? this.nearPost() : '';
        if (post && post !== 'exit') this.openShop(null, post);
        else this.act('use');
      } else if (roles.includes('head')) this.act('bite');
    } else if (code === 'KeyF' && inCoat) {
      if (arms.length) this.act('pocket');
    } else if (code === 'Space' && inCoat) {
      if (!standing) this.act('stand');
      else if (roles.includes('legs')) this.act('hop');
    } else if (code === 'KeyC' && roles.includes('legs')) {
      this.act('clench');
    } else if (code === 'KeyG' && inCoat) {
      this.act('bail');
    } else if (/^Digit[1-4]$/.test(code) && roles.includes('head')) {
      this.act('say', Number(code.slice(5)) - 1);
    } else if (code === 'KeyV') {
      this.settings.cam = !this.settings.cam;
    } else if (code === 'KeyZ') {
      this.act('gadget', this.gadget);
    } else if (code === 'KeyX') {
      const owned = this.ownedGadgets();
      this.gadget = owned[(owned.indexOf(this.gadget) + 1) % owned.length] || this.gadget;
    }
  }

  ownedGadgets() {
    return Object.keys(GADGETS).filter((id) => this.mine.pockets.includes(id));
  }

  // Which counter in the clubhouse this raccoon is standing at.
  nearPost() {
    const p = this.rac.pos;
    const near = Object.entries(CLUB.posts).find(([, post]) => Math.hypot(p.x - post.x, p.z - post.z) < (post.radius || 1.3));
    return near ? near[0] : '';
  }

  // ---------------------------------------------------------------- spectating
  // Who is still out there: the man, the coat with friends in it, loose raccoons.
  watchable(s) {
    const out = s.guy ? ['guy'] : s.coat.length ? ['coat'] : [];
    for (const [id, r] of this.raccoons) if (id !== this.me && !r.caught && !s.coat.includes(id)) out.push(id);
    return out;
  }

  cycleSpectate(step) {
    const list = this.watchable(this.snap);
    const at = list.indexOf(this.spectating);
    this.spectating = list.length ? list[at < 0 ? 0 : (at + step + list.length) % list.length] : '';
  }

  spectateKey(code) {
    const on = !!this.spectating;
    const forward = ['KeyE', 'Space', 'Mouse0'].includes(code) || (on && ['KeyD', 'ArrowRight'].includes(code));
    if (forward) this.cycleSpectate(1);
    else if (on && ['KeyA', 'ArrowLeft'].includes(code)) this.cycleSpectate(-1);
    else if (on && code === 'KeyQ') this.spectating = '';
    else return false;
    return true;
  }

  watchName(s) {
    if (this.spectating === 'guy' || this.spectating === 'coat') {
      const names = s.coat.map((id) => this.players.get(id)?.name).filter(Boolean).join(', ');
      return this.spectating === 'guy' ? `the guy (${names})` : `the coat (${names})`;
    }
    return this.players.get(this.spectating)?.name || '';
  }

  keyBits(inCoat) {
    const i = this.input;
    let k = 0;
    if (i.held('KeyW', 'ArrowUp')) k |= K.FWD;
    if (i.held('KeyS', 'ArrowDown')) k |= K.BACK;
    if (i.held('KeyA', 'ArrowLeft')) k |= K.LEFT;
    if (i.held('KeyD', 'ArrowRight')) k |= K.RIGHT;
    if (i.held('ShiftLeft', 'ShiftRight')) k |= K.RUN;
    if (i.held('KeyQ')) k |= K.LEANL;
    if (i.held('KeyR')) k |= K.LEANR;
    if (i.held('KeyF')) k |= inCoat ? K.FEED : K.DRAG;
    return k;
  }

  // ---------------------------------------------------------------- frame
  // Slower machines trade sharpness for frame rate.
  pace(dt) {
    this.slow = dt > 0.036 ? this.slow + dt : Math.max(0, this.slow - dt * 2); // under ~28 fps
    if (!this.scene || this.slow < 3) return;
    this.slow = 0;
    // Give up the frills first, then sharpness, then the outlines.
    if (this.quality === 'ultra') this.setQuality('best');
    else if (this.quality === 'best') this.setQuality('fancy');
    else if (this.sharpness <= 1 && this.quality === 'fancy') this.setQuality('fast');
    else if (this.sharpness > 0.6) {
      this.sharpness = Math.max(0.6, this.sharpness - 0.25);
      this.renderer.setPixelRatio(this.sharpness);
      this.resize();
    }
  }

  frame(dt, elapsed = dt) {
    this.pace(Math.min(elapsed, 0.5));
    this.time += dt;
    const mic = this.voice.sample(dt);
    this.audio.update();
    const { dx, dy, wheel } = this.input.takeLook();
    const s = this.snap;
    if (!s) {
      if (this.scene) this.renderer.render(this.scene, this.camera);
      this.touch?.update(null);
      return;
    }
    const roles = this.myRoles();
    const inCoat = roles.length > 0;
    const me = this.raccoons.get(this.me);
    if (!me?.caught) this.spectating = '';
    else if (this.spectating && !this.watchable(s).includes(this.spectating)) this.cycleSpectate(1);
    this.updateGuy(dt, s);
    this.chooseMode(roles, inCoat);
    this.aimLook(dx, dy, wheel);

    if (!inCoat && me) {
      const i = this.input;
      const frozen = me.caught || this.resultsShown;
      // A rolling deck slides everyone about.
      if (s.st.tilt) this.rac.vel.x += s.st.tilt * 45 * dt;
      this.rac.update(
        dt,
        {
          fwd: frozen ? 0 : (i.held('KeyW', 'ArrowUp') ? 1 : 0) - (i.held('KeyS', 'ArrowDown') ? 1 : 0),
          strafe: frozen ? 0 : (i.held('KeyD', 'ArrowRight') ? 1 : 0) - (i.held('KeyA', 'ArrowLeft') ? 1 : 0),
          run: i.held('ShiftLeft', 'ShiftRight'),
          jump: !frozen && i.held('Space'),
        },
        this.look.yaw,
        this.level.solids,
        this.input.held('KeyF') && !s.guy && s.ph !== 'club' ? 0.55 : me.mouthItem ? 0.85 : 1,
        modifiers(this.campaign.upgrades).hustle,
      );
    }

    this.updateEntities(dt, s);
    this.placeCamera(dt);
    this.updateAim(roles);
    this.sendInput(dt, inCoat, mic);
    this.updateVoices(s);
    this.updateVenue(dt, s);
    this.juice(dt, s);
    this.updateHud(dt, s, roles, mic);
    this.render(s);
    this.hud.updatePins(dt, this.camera);
    this.touch?.update(this.controls(s, roles));
  }

  // Contraptions, gadgets, lighting and the roll of the ship.
  updateVenue(dt, s) {
    updateStations(this.parts, s.st, this.time, dt);
    for (const g of this.gadgets.values()) {
      const m = g.mesh;
      m.position.x = lerp(m.position.x, g.x, damp(16, dt));
      m.position.z = lerp(m.position.z, g.z, damp(16, dt));
      if (g.type === 'mouse') {
        m.rotation.y = g.yaw;
        m.userData.key.rotation.y = this.time * 12;
      } else if (g.type === 'stink') {
        m.rotation.y += dt * 0.5;
        m.scale.setScalar(1 + Math.sin(this.time * 3) * 0.06);
      }
    }
    const at = this.focus || this.camera.position;
    if (this.key?.castShadow) followShadows(this.key, at.x, at.z);
    const dark = s.ev?.[0] === 'blackout';
    for (const l of this.lights) l.intensity = lerp(l.intensity, l.userData.power * (dark ? 0.09 : 1), damp(8, dt));
    this.tilt = lerp(this.tilt, s.st.tilt || 0, damp(8, dt));
    this.parts.glows.visible = !dark;
    this.animate(this.time, dt);
  }

  controls(s, roles) {
    if (this.resultsShown || this.shop.isOpen || !this.input.enabled) return null;
    const left = [];
    const right = [];
    const top = [
      { id: 'menu', label: 'Menu', action: 'menu', icon: 'menu' },
      { id: 'mic', label: this.voice.muted ? 'Mic off' : 'Mic on', action: 'mic', lit: !this.voice.muted, icon: this.voice.muted ? 'micOff' : 'mic' },
      { id: 'chat', label: 'Chat', action: 'chat', icon: 'chat' },
    ];
    const tap = (id, label, code, extra) => ({ id, label, code, type: 'tap', ...extra });
    const hold = (id, label, code) => ({ id, label, code, type: 'hold' });
    const toggle = (id, label, code, onLabel) => ({ id, label, code, type: 'toggle', onLabel });
    let stick = false;

    if (!roles.length) {
      const me = this.raccoons.get(this.me);
      stick = !me?.caught;
      if (stick) {
        const verb = this.useVerb(s);
        if (verb) right.push(tap('use', verb, 'KeyE', { big: true }));
        right.push(hold('jump', 'Jump', 'Space'), tap('swat', 'Swat', 'Mouse0'));
        const nearCoat = s.ph !== 'club' && !s.guy && Math.hypot(this.rac.pos.x - s.cp[0], this.rac.pos.z - s.cp[1]) < 1.6;
        if (nearCoat || this.touch.isOn('drag')) right.push(toggle('drag', 'Drag coat', 'KeyF', 'Let go'));
      }
    } else if (!s.guy) {
      right.push(tap('stand', 'Stand up', 'Space', { big: true }));
      top.push(tap('bail', 'Hop out', 'KeyG'));
    } else {
      const legs = roles.includes('legs');
      const head = roles.includes('head');
      const arms = roles.filter((r) => r === 'left' || r === 'right');
      stick = legs || head;
      // Someone with no stick can use their left thumb for grabbing.
      const paws = stick ? right : left;
      if (arms.length === 2) {
        paws.push(toggle('grabL', 'Left paw', 'Mouse0', 'Let go L'), toggle('grabR', 'Right paw', 'Mouse2', 'Let go R'));
      } else if (arms.length === 1) {
        paws.push({ ...toggle('grab', 'Grab', 'Mouse0', 'Let go'), big: true });
      }
      if (arms.length) {
        const kinds = arms.map((side) => this.items.get(s.held[side === 'left' ? 0 : 1])).filter(Boolean).map((it) => ITEMS[it.type].kind);
        if (kinds.includes('loot')) right.push(tap('pocket', 'Pocket', 'KeyF', { big: true }));
        if (kinds.includes('food') || this.touch.isOn('feed')) right.push(toggle('feed', 'Feed', 'KeyF', 'Feeding'));
      }
      if (head) {
        right.push(tap('bite', 'Bite', 'KeyE'));
        // Conversations are answered on the reply card itself.
        if (s.ev?.[0] === 'photo') right.push(tap('reply', 'Cheese!', 'Digit1'));
      }
      if (legs) right.push(tap('hop', 'Hop', 'Space'), tap('clench', 'Clench', 'KeyC'));
      if (legs && head) left.push(hold('leanL', 'Lean', 'KeyQ'), hold('leanR', 'Lean', 'KeyR'));
      top.push(tap('cam', 'Cam', 'KeyV'), tap('bail', 'Hop out', 'KeyG'));
    }

    const owned = this.ownedGadgets();
    if (owned.length && s.ph !== 'club') {
      const count = this.mine.pockets.filter((id) => id === this.gadget).length;
      right.push(tap('gadget', `${GADGETS[this.gadget]?.name.split(' ').pop()} ×${count}`, 'KeyZ'));
      if (owned.length > 1) top.push(tap('swap', 'Swap', 'KeyX'));
    }
    const icons = {
      jump: 'jump', swat: 'swat', drag: 'drag', stand: 'stand', bail: 'exit', cam: 'cam', swap: 'swap',
      grab: 'grab', grabL: 'grab', grabR: 'grab', pocket: 'pocket', feed: 'feed', bite: 'bite', reply: 'reply',
      hop: 'hop', clench: 'clench', leanL: 'leanL', leanR: 'leanR', gadget: 'gadget', use: 'paw',
    };
    for (const button of [...left, ...right, ...top]) button.icon ||= icons[button.id];
    return { stick, left, right, top };
  }

  // The label for the raccoon's "use" button, from the same hint keyboards see.
  useVerb(s) {
    const post = s.ph === 'club' ? this.nearPost() : '';
    if (post === 'exit') return this.session.isHost ? 'Go!' : '';
    if (post) return { bench: 'Upgrades', market: 'Market', wardrobe: 'Dress up', quests: 'Quests' }[post];
    const hint = this.useHint(s, false);
    if (!hint) return '';
    const what = hint.replace(/^E: /, '');
    if (what.startsWith('climb')) return 'Climb in';
    if (what.startsWith('stuff')) return 'Stash';
    if (what.startsWith('grab')) return 'Pick up';
    if (what.startsWith('drop')) return 'Drop';
    if (what.startsWith('free')) return 'Free them';
    return 'Use';
  }

  updateGuy(dt, s) {
    const at = s.guy && this.guyGlide.sample(this.time);
    if (!at) {
      this.body = null;
      return;
    }
    const [x, z, heading, lx, lz, hop, phase, headYaw, headPitch, ax, ay, az, bx, by, bz] = at;
    this.body ||= createBody(x, z, heading);
    const b = this.body;
    Object.assign(b, { x, z, heading, lx, lz, hop, phase, speed: s.guy[7], tail: !!s.guy[16] });
    Object.assign(b.head, { yaw: headYaw, pitch: headPitch });
    Object.assign(b.hands.left, { x: ax, y: ay, z: az });
    Object.assign(b.hands.right, { x: bx, y: by, z: bz });
  }

  chooseMode(roles, inCoat) {
    let mode = 'raccoon';
    if (this.resultsShown) mode = 'results';
    else if (this.spectating) mode = 'spectate';
    else if (inCoat && this.body) mode = roles.includes('head') ? 'head' : roles.includes('legs') && roles.length === 1 ? 'legs' : 'arms';
    else if (inCoat) mode = 'coat';
    if (mode === this.mode) return;
    const worldYaw = ['head', 'arms', 'legs'].includes(this.mode) ? this.lastHeading + this.look.rel : this.look.yaw;
    if (['head', 'arms', 'legs'].includes(mode)) {
      if (!['head', 'arms', 'legs'].includes(this.mode)) {
        this.look.rel = 0;
        this.look.pitch = mode === 'arms' ? -0.4 : -0.1;
      }
    } else {
      this.look.yaw = worldYaw || 0;
      this.look.pitch = mode === 'coat' ? -0.6 : mode === 'spectate' ? -0.35 : -0.3;
    }
    this.mode = mode;
  }

  aimLook(dx, dy, wheel) {
    const sens = 0.0023 * this.settings.sensitivity;
    const look = this.look;
    const body = this.body;
    look.pitch -= dy * sens;
    if (this.mode === 'head' || this.mode === 'arms' || this.mode === 'legs') {
      const [yawMax, up, down] = this.mode === 'legs' ? [0.6, 0.45, -0.45] : this.mode === 'head' ? [2.2, 1.1, -1.3] : [1.7, 1.1, -1.35];
      look.rel = clamp(look.rel - dx * sens, -yawMax, yawMax);
      look.pitch = clamp(look.pitch, down, up);
      if (body) this.lastHeading = body.heading;
      if (wheel) this.airDist = clamp(this.airDist - wheel * 0.12, 0.45, 1.8);
    } else {
      look.yaw -= dx * sens;
      look.pitch = clamp(look.pitch, -1.25, this.mode === 'coat' ? -0.15 : 0.6);
      if (wheel) this.dist = clamp(this.dist + wheel * 0.25, 1.1, 4.5);
    }
  }

  // Keep the camera on our side of walls.
  clearance(from, to, pad = 0.12) {
    const t = segmentHit(this.level.solids, from.x, from.y, from.z, to.x, to.y, to.z, pad);
    return t >= 1 ? to : { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), z: lerp(from.z, to.z, t) };
  }

  // Ease after whatever the camera is watching instead of being bolted to it.
  follow(target, dt) {
    const f = this.focus;
    if (!f || Math.hypot(target.x - f.x, target.y - f.y, target.z - f.z) > 2.5) this.focus = { ...target };
    else for (const k of ['x', 'y', 'z']) f[k] = lerp(f[k], target[k], damp(20, dt));
    return this.focus;
  }

  watchSpot(s) {
    if (this.spectating === 'guy' && this.body) return torsoPoint(this.body, 1.45);
    if (this.spectating === 'coat' || this.spectating === 'guy') return { x: s.cp[0], y: 0.55, z: s.cp[1] };
    const r = this.raccoons.get(this.spectating);
    return r ? { x: r.x, y: r.y + 0.55, z: r.z } : { x: CRATE.x, y: 0.6, z: CRATE.z };
  }

  placeCamera(dt) {
    const cam = this.camera;
    const look = this.look;
    let fov = 72;
    let roll = 0;
    let yaw = look.yaw;
    let pitch = look.pitch;
    let pos;
    if (this.mode === 'head' || this.mode === 'arms' || this.mode === 'legs') {
      const b = this.body;
      yaw = b.heading + look.rel;
      const f = forward(yaw);
      const side = b.lx * -f.z + b.lz * f.x; // lean across / along the view
      const ahead = b.lx * f.x + b.lz * f.z;
      let want;
      if (this.mode === 'head') want = torsoPoint(b, 2.02, 0, 0.24);
      else if (this.mode === 'arms') want = torsoPoint(b, 1.74, 0, 0.3);
      else want = torsoPoint(b, 0.66, 0, 0.5);
      pos = this.clearance({ x: b.x, y: want.y, z: b.z }, want);
      const sway = this.mode === 'legs' ? 0.5 : 1;
      this.roll = lerp(this.roll || 0, -side * 0.45 * sway, damp(12, dt));
      roll = this.roll;
      this.focus = { x: b.x, y: 1, z: b.z };
      pitch = look.pitch - ahead * 0.45 * sway;
      if (this.mode === 'legs') {
        fov = 62;
        pos.y += Math.abs(Math.sin(b.phase)) * 0.05;
      }
    } else if (this.mode === 'results') {
      const a = this.time * 0.12;
      pos = { x: Math.sin(a) * 4, y: 3.1, z: -3 + Math.cos(a) * 4.2 };
      this.focus = { x: 0, y: 0.8, z: -3 };
      cam.position.set(pos.x, pos.y, pos.z);
      cam.lookAt(0, 0.8, -3);
      this.setFov(70);
      return;
    } else {
      const s = this.snap;
      const me = this.raccoons.get(this.me);
      const focus = this.follow(this.mode === 'spectate' ? this.watchSpot(s)
        : this.mode === 'coat' ? { x: s.cp[0], y: 0.55, z: s.cp[1] }
          : me?.caught ? { x: CRATE.x, y: 0.6, z: CRATE.z }
            : { x: this.rac.pos.x, y: this.rac.pos.y + 0.58, z: this.rac.pos.z }, dt);
      const d = lookDir(yaw, pitch);
      const dist = this.mode === 'coat' || this.spectating === 'guy' ? this.dist + 0.4 : this.dist;
      const high = this.level.venue.den ? 4.2 : 3.1; // the yard has no ceiling
      pos = this.clearance(focus, { x: focus.x - d.x * dist, y: clamp(focus.y - d.y * dist, 0.15, high), z: focus.z - d.z * dist });
      fov = 70;
    }
    const k = this.shake;
    this.shake = Math.max(0, this.shake - 0.012);
    cam.position.set(pos.x + (Math.random() - 0.5) * k * 0.2, pos.y + (Math.random() - 0.5) * k * 0.2, pos.z);
    // The whole world rolls with the deck.
    cam.rotation.set(pitch, yaw, roll + (this.tilt || 0) * 0.8 * Math.cos(yaw), 'YXZ');
    this.setFov(fov);
  }

  setFov(fov) {
    if (this.camera.fov === fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  // Where is the arm player pointing?
  updateAim(roles) {
    this.aim = null;
    this.target = null;
    const b = this.body;
    const arms = roles.filter((r) => r === 'left' || r === 'right');
    if (!b || !arms.length) return;
    const o = this.camera.position;
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const held = new Set(this.snap.held);
    const holding = arms.some((side) => this.snap.held[side === 'left' ? 0 : 1]);
    let best = holding ? this.airDist : 2.7;
    let item = null;
    const wallT = segmentHit(this.level.solids, o.x, o.y, o.z, o.x + d.x * 3, o.y + d.y * 3, o.z + d.z * 3) * 3;
    if (wallT < 2.99) best = Math.min(best, wallT - 0.08);
    if (d.y < -0.05) best = Math.min(best, (0.06 - o.y) / d.y);
    if (!holding) {
      let nearest = Math.min(best + 0.4, wallT + 0.15, 2.7);
      for (const it of this.items.values()) {
        if (held.has(it.id) || !it.mesh.visible) continue;
        const rx = it.mesh.position.x - o.x;
        const ry = it.mesh.position.y - o.y;
        const rz = it.mesh.position.z - o.z;
        const t = rx * d.x + ry * d.y + rz * d.z;
        if (t < 0 || t > nearest) continue;
        const miss = Math.sqrt(Math.max(0, rx * rx + ry * ry + rz * rz - t * t));
        if (miss < itemRadius(it.type) + 0.07) { nearest = t; item = it; }
      }
      if (!item && best >= 2.69) best = this.airDist;
    }
    const point = item
      ? item.mesh.position
      : { x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best };
    this.aim = toLocal(b, point);
    if (item) {
      const reach = Math.min(...arms.map((side) => shoulder(b, side)).map((s) => Math.hypot(s.x - point.x, s.y - point.y, s.z - point.z)));
      this.target = { item, near: reach < CFG.guy.reachMax + modifiers(this.campaign.upgrades).reach + 0.2 };
    }
  }

  sendInput(dt, inCoat, mic) {
    this.sendTimer -= dt;
    if (this.sendTimer > 0) return;
    this.sendTimer = 1 / CFG.inputHz;
    const p = this.rac.pos;
    this.session.toHost(
      {
        t: 'in',
        k: this.resultsShown ? 0 : this.keyBits(inCoat),
        y: inCoat ? this.look.rel : this.look.yaw,
        p: this.look.pitch,
        m: mic,
        a: this.aim,
        e: this.epoch,
        r: [p.x, p.y, p.z, this.rac.yaw, this.rac.speed],
      },
      true,
    );
  }

  updateEntities(dt, s) {
    for (const it of this.items.values()) {
      const k = clamp((this.time - it.at) / this.span, 0, 1);
      it.mesh.position.lerpVectors(it.from, it.pos, k);
      it.mesh.quaternion.slerpQuaternions(it.fromQuat, it.quat, k);
      it.mesh.visible = true;
      // The thing you're about to grab says so.
      const aimed = this.target?.near && this.target.item === it;
      it.mesh.scale.setScalar(aimed ? 1.09 + Math.sin(this.time * 9) * 0.04 : 1);
    }

    this.npcs.forEach((n) => {
      const at = n.glide.sample(this.time);
      if (!at) return;
      const px = n.x;
      const pz = n.z;
      [n.x, n.z, n.yaw] = at;
      n.moving = lerp(n.moving, Math.hypot(n.x - px, n.z - pz) / Math.max(dt, 1e-3), damp(10, dt));
      n.talk -= dt;
      n.swing -= dt;
      // Flat on their back after meeting a banana.
      n.flat = lerp(n.flat || 0, n.state === 4 ? 1 : 0, damp(14, dt));
      n.mesh.position.set(n.x, n.flat * 0.25, n.z);
      n.mesh.rotation.set(n.flat * (Math.PI / 2), n.yaw, 0, 'YXZ');
      n.mesh.userData.animate(dt, {
        moving: n.moving, state: n.state, talking: n.talk > 0, swing: n.swing, time: this.time,
        angry: n.state === 3, shaking: s.prompt?.[0] === n.id && s.prompt[1] === 'shake' && n.state === 2,
      });
    });

    // Raccoons.
    for (const [id, r] of this.raccoons) {
      const at = r.glide.sample(this.time);
      if (!at) continue;
      const mine = id === this.me;
      const px = r.x;
      const pz = r.z;
      if (mine && !r.caught) {
        Object.assign(r, { x: this.rac.pos.x, y: this.rac.pos.y, z: this.rac.pos.z, yaw: this.rac.yaw });
      } else {
        [r.x, r.y, r.z, r.yaw] = at;
      }
      r.moving = mine ? this.rac.speed : lerp(r.moving, Math.hypot(r.x - px, r.z - pz) / Math.max(dt, 1e-3), damp(10, dt));
      r.mesh.visible = !s.coat.includes(id);
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.rotation.y = r.yaw;
      r.mesh.userData.animate(dt, { moving: r.moving, stun: r.stun, time: this.time, mic: mine ? this.voice.level : r.mic });
      const carried = this.items.get(r.mouthItem);
      if (carried && r.mesh.visible) {
        const f = forward(r.yaw);
        carried.mesh.position.set(r.x + f.x * 0.46, r.y + 0.36, r.z + f.z * 0.46);
        carried.pos.copy(carried.mesh.position);
      } else if (carried) {
        carried.mesh.visible = false;
      }
    }

    // The guy, or what is left of him.
    const b = this.body;
    this.guyMesh.visible = !!b;
    this.coatMesh.visible = !b && s.ph !== 'club';
    if (!b) {
      this.coatMesh.position.set(s.cp[0], 0, s.cp[1]);
      this.coatMesh.rotation.y = s.cp[2];
      // The pile heaves while raccoons are inside it.
      this.coatMesh.scale.set(1, 1 + (s.coat.length ? Math.sin(this.time * 9) * 0.12 + s.coat.length * 0.18 : 0), 1);
    } else {
      this.poseGuyMesh(b, s);
    }

    // Disco floor.
    const beat = Math.floor(this.time * 2.2);
    this.tiles.forEach((tile, i) => { tile.material.opacity = (i * 7 + beat) % 5 === 0 ? 0.95 : 0.35; });
  }

  poseGuyMesh(b, s) {
    this.guyMesh.position.set(b.x, 0, b.z);
    this.guyMesh.rotation.y = b.heading;
    const f = forward(b.heading);
    const r = rightOf(b.heading);
    const local = (p) => {
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      return [dx * r.x + dz * r.z, p.y, -(dx * f.x + dz * f.z)];
    };
    const mics = { legs: 0, arms: 0, head: 0 };
    s.coat.forEach((id, i) => {
      const roles = ROLE_SETS[Math.min(s.coat.length, 4)][i] || [];
      const mic = id === this.me ? this.voice.level : this.raccoons.get(id)?.mic || 0;
      if (roles.includes('head')) mics.head = Math.max(mics.head, mic);
      else if (roles.includes('legs')) mics.legs = Math.max(mics.legs, mic);
      else mics.arms = Math.max(mics.arms, mic);
    });
    poseGuy(
      this.guyMesh,
      {
        side: b.lx * r.x + b.lz * r.z,
        ahead: b.lx * f.x + b.lz * f.z,
        hop: b.hop,
        phase: b.phase,
        speed: b.speed || 0,
        headYaw: b.head.yaw,
        headPitch: b.head.pitch,
        shoulders: { left: local(shoulder(b, 'left')), right: local(shoulder(b, 'right')) },
        hands: {
          left: local({ x: b.x + b.hands.left.x, y: b.hands.left.y, z: b.z + b.hands.left.z }),
          right: local({ x: b.x + b.hands.right.x, y: b.hands.right.y, z: b.z + b.hands.right.z }),
        },
        tail: b.tail,
        mics,
      },
      this.time,
    );
    const u = this.guyMesh.userData;
    u.neck.visible = this.mode !== 'head';
    u.torso.visible = this.mode !== 'legs' && this.mode !== 'arms';
  }

  updateVoices(s) {
    const cam = this.camera.position;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.audio.listen(cam, dir);
    const together = s.coat.includes(this.me);
    for (const id of this.players.keys()) {
      if (id === this.me) continue;
      const inCoat = s.coat.includes(id);
      const r = this.raccoons.get(id);
      let p;
      if (inCoat && together) p = { x: cam.x + dir.x * 0.6, y: cam.y + dir.y * 0.6, z: cam.z + dir.z * 0.6 };
      else if (inCoat) p = this.body ? mouth(this.body) : { x: s.cp[0], y: 0.4, z: s.cp[1] };
      else if (r) p = { x: r.x, y: r.y + 0.4, z: r.z };
      else continue;
      const muffled = !(inCoat && together) && segmentHit(this.tall, cam.x, 1.5, cam.z, p.x, 1.5, p.z) < 1;
      this.voice.place(id, { ...p, squeaky: !inCoat, muffled });
    }
  }

  updateHud(dt, s, roles, mic) {
    const inCoat = roles.length > 0;
    const club = s.ph === 'club';
    const spot = this.body || this.rac.pos;
    const room = roomAt(this.level.rooms, spot.x, spot.z)?.name || '';
    const gig = club ? venueById(this.campaign.venue).name : this.level.venue.name;
    this.hud.status({
      night: s.night, level: this.players.get(this.me)?.level, stash: s.stash, eaten: s.eaten, bonus: s.bonus, quota: s.quota, time: s.time,
      phase: s.ph, control: !!s.ac, susp: s.susp, why: s.why, room, venue: gig, tasks: s.tasks,
      mic, muted: this.voice.muted, noMic: !this.voice.stream,
      bank: this.campaign.bank, me: this.mine, go: s.go,
      crew: club ? [...this.raccoons.values()].filter((r) => Math.hypot(r.x - CLUB.posts.exit.x, r.z - CLUB.posts.exit.z) < CLUB.posts.exit.radius).length : 0,
      size: this.players.size,
    });
    const crew = s.coat.map((id, i) => [id, (ROLE_SETS[Math.min(s.coat.length, 4)][i] || []).map((x) => PART_NAME[x]).join(' + ')]);
    this.hud.role(roles, crew, this.players, club);
    this.hud.hopOut(inCoat && !this.resultsShown);

    const key = roles.join();
    if (s.guy && key && key !== this.lastRoles) {
      const title = roles.length === 4 ? 'YOU ARE THE WHOLE GUY' : `YOU ARE ${roles.map((r) => ROLE_INFO[r].title).join(' + ')}`;
      this.hud.banner(title, roles.length === 4 ? 'Good luck.' : ROLE_INFO[roles[0]].keys[0]);
    }
    this.lastRoles = s.guy ? key : '';

    const b = this.body;
    if (b && inCoat) {
      const f = forward(b.heading);
      const r = rightOf(b.heading);
      this.hud.balance({ side: b.lx * r.x + b.lz * r.z, ahead: b.lx * f.x + b.lz * f.z }, true);
      if (leanAmount(b) > 0.45 && this.time - (this.lastWobble || 0) > 0.7) {
        this.lastWobble = this.time;
        this.audio.play('wobble');
      }
    } else {
      this.hud.balance(null, false);
    }
    this.hud.mask(this.mode === 'legs' ? 'buttonhole' : this.mode === 'arms' ? 'gap' : '');

    const warnings = [];
    if (s.guy && s.guy[16]) {
      // The legs can't see their own tail: someone has to tell them.
      if (roles.length === 4) warnings.push(`YOUR TAIL IS OUT: ${isTouch ? 'tap Clench' : 'press C'}`);
      else if (inCoat && !roles.includes('legs')) warnings.push(`THE TAIL IS OUT! Tell the legs to ${isTouch ? 'CLENCH' : 'press C'}`);
    }
    if (!s.guy && inCoat) warnings.push(`In the coat (${s.coat.length}). Waiting for the others… ${isTouch ? 'Tap Stand up to go now' : 'Space to stand up now'}`);
    if (s.exit > 0.05) warnings.push(`Leaving the party… ${(CFG.round.exitSeconds - s.exit).toFixed(1)}`);
    const me = this.raccoons.get(this.me);
    this.hud.spectate(me?.caught && !this.resultsShown && s.ph !== 'results'
      ? { on: !!this.spectating, name: this.spectating ? this.watchName(s) : '', can: this.watchable(s).length > 0 }
      : null);
    if (s.ph === 'panic' && !inCoat && !me?.caught) warnings.push(s.ac ? 'RUN, or hide in the coat!' : 'HIDE IN THE COAT before animal control gets here');
    if (s.ph === 'alley' && !s.guy && !inCoat && !me?.caught) warnings.push(`Everyone into the coat! (walk up to it, ${isTouch ? 'tap Climb in' : 'press E'})`);
    if (s.st.warn) warnings.push('A BIG ONE IS COMING');
    if (b && inCoat) warnings.push(...this.handHints(s, roles));
    this.hud.warnings(warnings);
    this.hud.party(s.ev);
    const owned = this.ownedGadgets();
    if (!owned.includes(this.gadget)) this.gadget = owned[0] || 'banana';
    this.hud.gadgets(club ? [] : this.mine.pockets, this.gadget);

    this.updatePrompt(s, roles);

    const label = this.target
      ? `${ITEMS[this.target.item.type].name}${ITEMS[this.target.item.type].value ? ` · $${ITEMS[this.target.item.type].value}` : ''}${this.target.near ? '' : ' (too far)'}`
      : isTouch ? '' : this.useHint(s, inCoat);
    this.hud.text('target', label);
    document.getElementById('target').classList.toggle('low', this.mode === 'raccoon');
    this.hud.show('crosshair', this.mode === 'arms' || this.mode === 'head');
    this.hud.show('click-hint', !isTouch && !this.resultsShown && !this.shop.isOpen && document.pointerLockElement !== this.canvas);

    // Musical statues only works if the music really stops.
    const hush = s.ev && ((s.ev[0] === 'statues' && s.ev[1] === 'live') || s.ev[0] === 'blackout');
    this.audio.setMood(hush ? '' : s.ph === 'panic' ? 'panic' : s.ph === 'party' ? 'party' : 'alley');
    if ((s.ph === 'party' || s.ph === 'panic') && s.time < 10 && Math.ceil(s.time) !== this.lastTick) {
      this.lastTick = Math.ceil(s.time);
      this.audio.play('tick');
    }
  }

  // Coaching for whatever is currently in the guy's paws.
  handHints(s, roles) {
    const arms = roles.includes('left') || roles.includes('right');
    const head = roles.includes('head');
    const m = mouth(this.body);
    for (const id of s.held) {
      const it = this.items.get(id);
      if (!it) continue;
      const def = ITEMS[it.type];
      if (def.kind === 'food') {
        const near = it.mesh.position.distanceTo(m) < 0.55;
        if (near && head) return [`SNACK! ${isTouch ? 'Tap Bite' : 'Press E to bite'}`];
        if (near && arms) return ['Tell the head to BITE (E)'];
        if (arms) return [`${isTouch ? 'Tap Feed' : 'Hold F'} to feed the head the ${def.name}`];
      } else if (def.kind === 'loot' && arms) {
        return [`${isTouch ? 'Tap Pocket' : 'Press F'} to pocket the ${def.name}`];
      }
    }
    return [];
  }

  // What would E do right now?
  useHint(s, inCoat) {
    if (inCoat || this.mode !== 'raccoon') return '';
    const me = this.raccoons.get(this.me);
    if (!me || me.caught) return '';
    const p = this.rac.pos;
    if (s.ph === 'club') {
      const post = this.nearPost();
      if (post === 'exit') return this.session.isHost ? 'E: start the heist' : 'Waiting for the whole crew to pile in';
      if (post) return `E: ${CLUB.posts[post].label}`;
    }
    const breaker = this.level.venue.stations.find((q) => q.type === 'breaker');
    if (breaker && !s.st.off && Math.hypot(p.x - breaker.x, p.z - breaker.z) < 1.1) return 'E: cut the cameras';
    const crated = [...this.raccoons.values()].some((r) => r.caught);
    if (crated && Math.hypot(p.x - CRATE.x, p.z - CRATE.z) < 1.4) return 'E: free your friends';
    const cx = this.body ? this.body.x : s.cp[0];
    const cz = this.body ? this.body.z : s.cp[1];
    if (Math.hypot(p.x - cx, p.z - cz) < 1.15) {
      if (me.mouthItem) return 'E: stuff it in the coat';
      return s.guy ? 'E: climb into the guy' : 'E: climb in  ·  hold F: drag the coat';
    }
    if (me.mouthItem) return 'E: drop it';
    for (const it of this.items.values()) {
      const def = ITEMS[it.type];
      if (def.mass <= 2.2 && Math.hypot(it.pos.x - p.x, (it.pos.y - p.y - 0.3) * 0.7, it.pos.z - p.z) < 0.85) return `E: grab ${def.name}`;
    }
    return '';
  }

  updatePrompt(s, roles) {
    const n = s.prompt && this.npcs.find((q) => q.id === s.prompt[0]);
    let text = '';
    let card = null;
    if (n && s.prompt[1] === 'shake' && n.state === 2) {
      text = roles.includes('left') || roles.includes('right')
        ? `Shake ${n.name}'s hand: hold click on it`
        : `ARMS: shake ${n.name}'s hand!`;
    } else if (n && s.prompt[1] === 'chat' && roles.length) {
      const [, , topic, options, left] = s.prompt;
      card = {
        name: n.name, line: dialogFor(topic).q, replies: options.map((o) => replyText(topic, o)),
        mine: roles.includes('head'), left: left / (14 + modifiers(this.campaign.upgrades).replyTime),
        pick: (i) => this.act('say', i),
      };
    }
    this.hud.dialog(this.resultsShown ? null : card);
    this.cardFor = card ? n.id : '';
    this.hud.text('prompt', text);
    this.hud.show('prompt', !!text);
    if (n && s.prompt[1] === 'shake') {
      if (!this.handMarker) {
        this.handMarker = this.hud.pin('handmark', '✋', () => this.shakeAt);
      }
      const h = shakeSpot(n);
      this.shakeAt = [h.x, h.y, h.z];
    } else if (this.handMarker) {
      this.handMarker.remove();
      this.handMarker = null;
    }
  }

  // ---------------------------------------------------------------- effects
  float(text, at) {
    this.hud.pin('float', text, () => [at.x, at.y + 0.2, at.z], 1.4, 0.6);
  }

  burst(at, color, count, force) {
    this.fx.burst(at, color, count, force);
  }

  // Everything that's purely for show.
  juice(dt, s) {
    const fx = this.fx;
    const solids = this.level.solids;
    fx.clearShadows();
    for (const it of this.items.values()) {
      if (!it.mesh.visible) continue;
      const p = it.mesh.position;
      const r = itemRadius(it.type);
      const ground = groundHeight(solids, p.x, p.z, 0.05, p.y);
      fx.shadow(p.x, ground, p.z, r * 1.7 * clamp(1.1 - (p.y - ground - r) * 0.5, 0.25, 1));
      // Loot winks at you.
      if (ITEMS[it.type].kind === 'loot' && Math.random() < dt * 0.55) {
        fx.pop('glint', { x: p.x + (Math.random() - 0.5) * r, y: p.y + r * 0.8, z: p.z + (Math.random() - 0.5) * r }, 0.18, { vy: 0.02, life: 0.55 });
      }
    }

    for (const n of this.npcs) {
      if (!n.mesh.visible) continue;
      fx.shadow(n.x, 0, n.z, 0.46);
      n.noticed = (n.noticed || 0) - dt;
      const mood = n.state === 4 ? 'dizzy' : n.state === 3 ? 'alert' : n.noticed > 0 ? 'hmm' : '';
      if (mood !== n.mood) {
        if (n.emote) this.scene.remove(n.emote);
        n.mood = mood;
        n.emote = mood ? symbol(mood, 0.001) : null;
        if (n.emote) this.scene.add(n.emote);
        n.moodAge = 0;
      }
      if (n.emote) {
        n.moodAge += dt;
        const grow = Math.min(1, n.moodAge * 7);
        const near = clamp(Math.hypot(n.x - this.camera.position.x, n.z - this.camera.position.z) / 3.2, 0.4, 1);
        n.emote.scale.setScalar(0.42 * near * grow * (1 + Math.sin(grow * Math.PI) * 0.35));
        n.emote.position.set(n.x, (n.state === 4 ? 1.15 : 2.42) + Math.sin(this.time * 5) * 0.03, n.z);
      }
    }

    this.stepTimer = (this.stepTimer || 0) - dt;
    const step = this.stepTimer <= 0;
    if (step) this.stepTimer = 0.14;
    for (const [id, r] of this.raccoons) {
      if (!r.mesh.visible) continue;
      const ground = groundHeight(solids, r.x, r.z, 0.2, r.y + 0.05);
      fx.shadow(r.x, ground, r.z, 0.33);
      if (step && r.moving > 3.6 && r.y - ground < 0.05) fx.dust({ x: r.x, y: ground, z: r.z }, 0.07, id === this.me ? 2 : 1);
    }

    const b = this.body;
    if (b) {
      fx.shadow(b.x, 0, b.z, 0.68);
      if (step && b.speed > 2.6) fx.dust({ x: b.x, y: 0, z: b.z }, 0.11, 3);
      // Sweating it out.
      if (leanAmount(b) > 0.42 && Math.random() < dt * 9) {
        const head = mouth(b);
        const side = Math.random() < 0.5 ? -1 : 1;
        const r = rightOf(b.heading);
        fx.pop('drop', { x: head.x + r.x * side * 0.3, y: head.y + 0.3, z: head.z + r.z * side * 0.3 }, 0.13, { vx: r.x * side * 0.8, vy: 0.9, vz: r.z * side * 0.8, gravity: 3.5 });
      }
    } else if (s && s.ph !== 'club') {
      fx.shadow(s.cp[0], 0, s.cp[1], 0.72);
    }
    for (const g of this.gadgets.values()) if (g.type !== 'stink') fx.shadow(g.mesh.position.x, 0, g.mesh.position.z, 0.18);
    fx.update(dt);
  }

  render(s) {
    const r = this.renderer;
    r.setViewport(0, 0, innerWidth, innerHeight);
    r.setScissorTest(false);
    if (this.quality === 'ultra') this.ultra.render(this.scene, this.camera, this.time);
    else if (this.quality === 'best' && this.bloom) this.bloom.render(this.scene, this.camera);
    else r.render(this.scene, this.camera);

    // Security camera: watch yourselves be a disaster.
    const b = this.body;
    const inCoat = s.coat.includes(this.me);
    // The legs get no security camera: being blind is their whole job.
    const show = this.settings.cam && b && inCoat && !this.resultsShown && this.mode !== 'legs' && innerWidth > 640;
    this.hud.show('pip', !!show);
    if (!show) return;
    const w = Math.round(Math.min(isTouch ? 190 : 340, innerWidth * 0.26));
    const h = Math.round(w * 0.64);
    // Distance from the bottom: above the desktop mic meter, or under the phone toolbar.
    const y = isTouch ? Math.max(8, innerHeight - h - 118) : 120;
    const room = roomAt(this.level.rooms, b.x, b.z);
    if (room) {
      const inset = 0.45;
      const corners = [
        [room.minX + inset, room.minZ + inset], [room.maxX - inset, room.minZ + inset],
        [room.minX + inset, room.maxZ - inset], [room.maxX - inset, room.maxZ - inset],
      ];
      const dist = ([x, z]) => Math.hypot(x - b.x, z - b.z);
      // Stick with the current corner until it stops being a good one.
      const far = corners.reduce((a, c) => (dist(c) > dist(a) ? c : a));
      if (!this.spot || roomAt(this.level.rooms, this.spot[0], this.spot[1]) !== room || dist(this.spot) < 2.2) this.spot = far;
      this.spyCamera.position.set(this.spot[0], 3.05, this.spot[1]);
    }
    this.spyCamera.lookAt(b.x, 1.0, b.z);
    const u = this.guyMesh.userData;
    u.neck.visible = u.torso.visible = true;
    const x = innerWidth - w - 16;
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    r.setScissorTest(true);
    r.shadowMap.autoUpdate = false; // this frame's shadows are already drawn
    r.render(this.scene, this.spyCamera);
    r.shadowMap.autoUpdate = true;
    r.setScissorTest(false);
    const pip = document.getElementById('pip');
    Object.assign(pip.style, { width: `${w}px`, height: `${h}px`, right: '16px', bottom: `${y}px` });
  }
}
