// What one player sees, hears and presses.
import * as THREE from '../vendor/three.module.js';
import { CFG, ROLE_SETS } from './config.js';
import { ITEMS } from './items.js';
import { buildLevel, roomAt, CRATE } from './level.js';
import { segmentHit } from './geo.js';
import { clamp, damp, lerp, lerpAngle, angleDiff, lookDir } from './util.js';
import { buildScene } from './scene.js';
import { makeGuy, makeRaccoon, makeCoatPile, makeNpc, makeItem, poseGuy, box, ball, mat } from './models.js';
import {
  createBody, torsoPoint, shoulder, mouth, eyes, forward, rightOf, toLocal, leanAmount,
} from './sim/body.js';
import { shakeSpot } from './sim/npc.js';
import { K } from './sim/protocol.js';
import { Raccoon } from './raccoon.js';
import { ROLE_INFO } from './hud.js';

const PART_NAME = { legs: 'legs', left: 'left arm', right: 'right arm', head: 'head' };
const NPC_PITCH = [150, 230, 120, 260, 180, 205, 135, 240];
const SPILL_COLORS = { cake: 0xff9ecb, turkey: 0xb8652b, punch: 0xe63956, vase: 0x2f7fd6, plate: 0xfdfbf4, bottle: 0x2d8a4e };
const itemRadius = (type) => {
  const [w, h, d] = ITEMS[type].size;
  return (w + h + d) / 6;
};

export class Client {
  constructor({ session, audio, voice, hud, input, settings, canvas }) {
    Object.assign(this, { session, audio, voice, hud, input, settings, canvas });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.sharpness = Math.min(devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(this.sharpness);
    this.slow = 0;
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
    this.particles = [];
    this.holding = new Set();
    this.resultsShown = false;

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
    this.hud.results(null);
    this.resultsShown = false;
    if (this.scene) {
      this.scene.traverse((o) => { o.material?.map?.dispose?.(); });
    }
    this.levelId = msg.seed;
    this.level = buildLevel(msg.seed);
    this.tall = this.level.solids.filter((s) => s.y1 > 1.4);
    const built = buildScene(this.level);
    this.scene = built.scene;
    this.tiles = built.tiles;
    this.items = new Map();
    for (const [id, type, x, y, z, qx, qy, qz, qw] of msg.items) this.addItem(id, type, [x, y, z], [qx, qy, qz, qw]);
    this.npcs = msg.npcs.map(([id, kind, name, look]) => {
      const mesh = makeNpc(kind, look);
      mesh.visible = false;
      this.scene.add(mesh);
      const npc = { id, kind, name, look, mesh, x: 0, z: 0, yaw: 0, to: null, moving: 0, state: 0, talk: 0, swing: 0 };
      this.hud.pin('tag npc', name, () => (this.showName(npc) ? [npc.x, 2.25, npc.z] : null));
      return npc;
    });
    this.guyMesh = makeGuy();
    this.guyMesh.visible = false;
    this.coatMesh = makeCoatPile();
    this.scene.add(this.guyMesh, this.coatMesh);
    this.coatPos = null;
    this.body = null;
    this.snap = null;
    this.raccoons = new Map();
    this.particles = [];
    this.lastRoles = '';
    this.handMarker = null;
    this.guySay = null;
  }

  showName(npc) {
    const c = this.camera.position;
    return Math.hypot(npc.x - c.x, npc.z - c.z) < 4.5 && segmentHit(this.tall, c.x, 1.7, c.z, npc.x, 1.7, npc.z) >= 1;
  }

  addItem(id, type, p, q) {
    const mesh = makeItem(type);
    mesh.position.set(...p);
    mesh.quaternion.set(...q);
    this.scene.add(mesh);
    this.items.set(id, { id, type, mesh, pos: new THREE.Vector3(...p), quat: new THREE.Quaternion(...q) });
  }

  raccoonFor(id) {
    let r = this.raccoons.get(id);
    if (!r) {
      const color = this.players.get(id).color;
      const mesh = makeRaccoon(color);
      this.scene.add(mesh);
      r = { id, mesh, x: 0, y: 0, z: 0, yaw: 0, moving: 0, mic: 0, fresh: true };
      this.raccoons.set(id, r);
      if (id !== this.me) {
        r.tag = this.hud.pin('tag', this.players.get(id).name, () => (r.mesh.visible ? [r.x, r.y + 0.85, r.z] : null));
        r.tag.e.style.color = `#${color.toString(16).padStart(6, '0')}`;
      }
    }
    return r;
  }

  // ---------------------------------------------------------------- network
  onMessage(msg) {
    if (msg.t === 'level') this.loadLevel(msg);
    else if (msg.t === 'players') this.onPlayers(msg.list);
    else if (msg.t === 'snap') this.onSnap(msg);
    else if (msg.t === 'ev') this.onEvent(msg);
    else if (msg.t === 'full') this.onFull?.();
  }

  onPlayers(list) {
    this.players = new Map(list.map((p) => [p.id, p]));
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
    for (const [id, x, y, z, qx, qy, qz, qw] of s.i) {
      const it = this.items.get(id);
      if (!it) continue;
      it.pos.set(x, y, z);
      it.quat.set(qx, qy, qz, qw);
    }
    s.n.forEach(([x, z, yaw, state], i) => {
      const n = this.npcs[i];
      if (!n) return;
      if (first) Object.assign(n, { x, z, yaw });
      n.to = { x, z, yaw };
      n.state = state;
      n.mesh.visible = true;
    });
    for (const [id, data] of Object.entries(s.p)) {
      // Positions can outrun the player list; wait until we know who this is.
      if (!this.players.has(id)) continue;
      const r = this.raccoonFor(id);
      const [x, y, z, yaw, moving, mic, caught, mouthItem, stun] = data;
      r.to = { x, y, z, yaw };
      Object.assign(r, { movingTo: moving, mic, caught: !!caught, mouthItem, stun: !!stun });
      if (r.fresh) { Object.assign(r, { x, y, z, yaw }); r.fresh = false; }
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
        n.bubble = this.hud.pin('bubble', m.text, () => [n.x, 2.5, n.z], m.dur);
        this.audio.babble(m.text, { x: n.x, y: 1.7, z: n.z }, NPC_PITCH[n.look] * (n.kind === 'guard' ? 0.7 : 1));
        break;
      }
      case 'guysay':
        this.guySay?.remove();
        this.guySay = this.hud.pin('bubble guy', m.text, () => (this.body ? [this.body.x, 2.6, this.body.z] : null), 2.6);
        this.audio.babble(m.text, at, 105, 1);
        break;
      case 'chat': {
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
        this.shake = 0.5;
        this.hud.banner('THE GUY FELL APART', 'Scramble! E near the coat to climb back in (order matters)');
        break;
      }
      case 'stand':
        play('stand', { x: m.x, y: 1.5, z: m.z });
        break;
      case 'climb': play('climb'); break;
      case 'bonk': play('bonk'); this.shake = 0.25; break;
      case 'land': play('thud', at, 0.5); this.shake = 0.12; break;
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
        this.hud.banner('BUSTED!', 'Get the coat to the alley before animal control arrives', 3.5);
        break;
      case 'task':
        play('task', null);
        this.hud.toast(`✔ ${m.text}  +$${m.value}`, 'good');
        break;
      case 'caught':
        play('caught', null);
        this.hud.toast(`${m.name} has been crated! (E at the crate in the foyer to free them)`, 'bad');
        break;
      case 'freed':
        play('freed', { x: m.x, y: 0.5, z: m.z });
        this.hud.toast(`${m.name} staged a jailbreak.`, 'good');
        break;
      case 'toast': this.hud.toast(m.text); break;
      case 'results':
        this.resultsShown = true;
        play(m.met ? 'win' : 'lose', null);
        document.exitPointerLock?.();
        this.hud.results(m, this.session.isHost, () => this.session.toHost({ t: 'next' }));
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
      if (!inCoat) this.act('use');
      else if (roles.includes('head')) this.act('bite');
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
    }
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
    this.slow = dt > 0.028 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
    if (this.slow < 3 || this.sharpness <= 0.6) return;
    this.slow = 0;
    this.sharpness = Math.max(0.6, this.sharpness - 0.25);
    this.renderer.setPixelRatio(this.sharpness);
    this.resize();
  }

  frame(dt) {
    this.pace(dt);
    this.time += dt;
    const mic = this.voice.sample(dt);
    this.audio.update();
    const { dx, dy, wheel } = this.input.takeLook();
    const s = this.snap;
    if (!s) {
      if (this.scene) this.renderer.render(this.scene, this.camera);
      return;
    }
    const roles = this.myRoles();
    const inCoat = roles.length > 0;
    this.updateGuy(dt, s);
    this.chooseMode(roles, inCoat);
    this.aimLook(dx, dy, wheel);

    const me = this.raccoons.get(this.me);
    if (!inCoat && me) {
      const i = this.input;
      const frozen = me.caught || this.resultsShown;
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
        this.input.held('KeyF') && !s.guy ? 0.55 : me.mouthItem ? 0.85 : 1,
      );
    }

    this.updateEntities(dt, s);
    this.placeCamera(roles);
    this.updateAim(roles);
    this.sendInput(dt, inCoat, mic);
    this.updateVoices(s);
    this.updateParticles(dt);
    this.updateHud(dt, s, roles, mic);
    this.render(s);
    this.hud.updatePins(dt, this.camera);
  }

  updateGuy(dt, s) {
    if (!s.guy) {
      this.body = null;
      return;
    }
    const [x, z, heading, lx, lz, hop, phase, speed, headYaw, headPitch, ax, ay, az, bx, by, bz, tail] = s.guy;
    if (!this.body) {
      this.body = createBody(x, z, heading);
      Object.assign(this.body.hands.left, { x: ax, y: ay, z: az });
      Object.assign(this.body.hands.right, { x: bx, y: by, z: bz });
    }
    const b = this.body;
    const t = damp(18, dt);
    b.x = lerp(b.x, x, t);
    b.z = lerp(b.z, z, t);
    b.heading = lerpAngle(b.heading, heading, t);
    b.lx = lerp(b.lx, lx, t);
    b.lz = lerp(b.lz, lz, t);
    b.hop = lerp(b.hop, hop, t);
    b.phase += angleDiff(b.phase, phase) * t;
    b.speed = speed;
    b.head.yaw = lerp(b.head.yaw, headYaw, t);
    b.head.pitch = lerp(b.head.pitch, headPitch, t);
    b.tail = !!tail;
    for (const [hand, hx, hy, hz] of [[b.hands.left, ax, ay, az], [b.hands.right, bx, by, bz]]) {
      hand.x = lerp(hand.x, hx, t);
      hand.y = lerp(hand.y, hy, t);
      hand.z = lerp(hand.z, hz, t);
    }
  }

  chooseMode(roles, inCoat) {
    let mode = 'raccoon';
    if (this.resultsShown) mode = 'results';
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
      this.look.pitch = mode === 'coat' ? -0.6 : -0.3;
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

  placeCamera(roles) {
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
      roll = -side * 0.6 * sway;
      pitch = look.pitch - ahead * 0.45 * sway;
      if (this.mode === 'legs') {
        fov = 62;
        pos.y += Math.abs(Math.sin(b.phase)) * 0.05;
      }
    } else if (this.mode === 'results') {
      const a = this.time * 0.12;
      pos = { x: Math.sin(a) * 4, y: 3.1, z: -3 + Math.cos(a) * 4.2 };
      cam.position.set(pos.x, pos.y, pos.z);
      cam.lookAt(0, 0.8, -3);
      this.setFov(70);
      return;
    } else {
      const s = this.snap;
      const me = this.raccoons.get(this.me);
      const focus = this.mode === 'coat'
        ? { x: s.cp[0], y: 0.55, z: s.cp[1] }
        : me?.caught
          ? { x: CRATE.x, y: 0.6, z: CRATE.z }
          : { x: this.rac.pos.x, y: this.rac.pos.y + 0.58, z: this.rac.pos.z };
      const d = lookDir(yaw, pitch);
      const dist = this.mode === 'coat' ? this.dist + 0.3 : this.dist;
      pos = this.clearance(focus, { x: focus.x - d.x * dist, y: clamp(focus.y - d.y * dist, 0.15, 3.1), z: focus.z - d.z * dist });
      fov = 70;
    }
    const k = this.shake;
    this.shake = Math.max(0, this.shake - 0.012);
    cam.position.set(pos.x + (Math.random() - 0.5) * k * 0.2, pos.y + (Math.random() - 0.5) * k * 0.2, pos.z);
    cam.rotation.set(pitch, yaw, roll, 'YXZ');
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
      this.target = { item, near: reach < CFG.guy.reachMax + 0.2 };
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
    const t = damp(16, dt);
    for (const it of this.items.values()) {
      it.mesh.position.lerp(it.pos, damp(22, dt));
      it.mesh.quaternion.slerp(it.quat, damp(22, dt));
      it.mesh.visible = true;
    }

    this.npcs.forEach((n) => {
      if (!n.to) return;
      const px = n.x;
      const pz = n.z;
      n.x = lerp(n.x, n.to.x, t);
      n.z = lerp(n.z, n.to.z, t);
      n.yaw = lerpAngle(n.yaw, n.to.yaw, t);
      n.moving = lerp(n.moving, Math.hypot(n.x - px, n.z - pz) / Math.max(dt, 1e-3), damp(10, dt));
      n.talk -= dt;
      n.swing -= dt;
      n.mesh.position.set(n.x, 0, n.z);
      n.mesh.rotation.y = n.yaw;
      n.mesh.userData.animate(dt, {
        moving: n.moving, state: n.state, talking: n.talk > 0, swing: n.swing, time: this.time,
        angry: n.state === 3, shaking: s.prompt?.[0] === n.id && s.prompt[1] === 'shake' && n.state === 2,
      });
    });

    // Raccoons.
    for (const [id, r] of this.raccoons) {
      if (!r.to) continue;
      const mine = id === this.me;
      const px = r.x;
      const pz = r.z;
      if (mine && !r.caught) {
        Object.assign(r, { x: this.rac.pos.x, y: this.rac.pos.y, z: this.rac.pos.z, yaw: this.rac.yaw });
      } else {
        r.x = lerp(r.x, r.to.x, t);
        r.y = lerp(r.y, r.to.y, t);
        r.z = lerp(r.z, r.to.z, t);
        r.yaw = lerpAngle(r.yaw, r.to.yaw, t);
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
    this.coatMesh.visible = !b;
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
    const spot = this.body || this.rac.pos;
    const room = roomAt(spot.x, spot.z)?.name || '';
    this.hud.status({
      night: s.night, stash: s.stash, eaten: s.eaten, bonus: s.bonus, quota: s.quota, time: s.time,
      phase: s.ph, susp: s.susp, why: s.why, room, tasks: s.tasks,
      mic, muted: this.voice.muted, noMic: !this.voice.stream,
    });
    const crew = s.coat.map((id, i) => [id, (ROLE_SETS[Math.min(s.coat.length, 4)][i] || []).map((x) => PART_NAME[x]).join(' + ')]);
    this.hud.role(roles, crew, this.players);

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
      if (roles.length === 4) warnings.push('YOUR TAIL IS OUT: press C');
      else if (inCoat && !roles.includes('legs')) warnings.push('THE TAIL IS OUT! Tell the legs to press C');
    }
    if (!s.guy && inCoat) warnings.push(`In the coat (${s.coat.length}). Waiting for the others… Space to stand up now`);
    if (s.exit > 0.05) warnings.push(`Leaving the party… ${(CFG.round.exitSeconds - s.exit).toFixed(1)}`);
    const me = this.raccoons.get(this.me);
    if (me?.caught) warnings.push('You are in the crate. Scream for help.');
    if (s.ph === 'alley' && !s.guy && !inCoat) warnings.push('Everyone into the coat! (walk up to it, press E)');
    if (b && inCoat) warnings.push(...this.handHints(s, roles));
    this.hud.warnings(warnings);

    this.updatePrompt(s, roles);

    const label = this.target
      ? `${ITEMS[this.target.item.type].name}${ITEMS[this.target.item.type].value ? ` · $${ITEMS[this.target.item.type].value}` : ''}${this.target.near ? '' : ' (too far)'}`
      : this.useHint(s, inCoat);
    this.hud.text('target', label);
    document.getElementById('target').classList.toggle('low', this.mode === 'raccoon');
    this.hud.show('crosshair', this.mode === 'arms' || this.mode === 'head');
    this.hud.show('click-hint', !this.resultsShown && document.pointerLockElement !== this.canvas);

    this.audio.setMood(s.ph === 'panic' ? 'panic' : s.ph === 'party' ? 'party' : 'alley');
    if (s.ph !== 'alley' && s.ph !== 'results' && s.time < 10 && Math.ceil(s.time) !== this.lastTick) {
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
        if (near && head) return ['SNACK! Press E to bite'];
        if (near && arms) return ['Tell the head to BITE (E)'];
        if (arms) return [`Hold F to feed the head the ${def.name}`];
      } else if (def.kind === 'loot' && arms) {
        return [`Press F to pocket the ${def.name}`];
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
    if (n && n.state === 2) {
      if (s.prompt[1] === 'shake') {
        text = roles.includes('left') || roles.includes('right')
          ? `Shake ${n.name}'s hand: hold click on it`
          : `ARMS: shake ${n.name}'s hand!`;
      } else {
        text = roles.includes('head')
          ? `${n.name} wants a chat. Talk into your mic, or press 1–4`
          : `HEAD: answer ${n.name}! (everyone else, shush)`;
      }
    }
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
    for (let i = 0; i < count; i++) {
      const m = box(this.scene, color, [at.x, at.y, at.z], [0.05, 0.05, 0.05]);
      m.material = mat(color);
      this.particles.push({
        m, life: 0.6 + Math.random() * 0.6,
        v: [(Math.random() - 0.5) * force * 2, Math.random() * force, (Math.random() - 0.5) * force * 2],
      });
    }
  }

  updateParticles(dt) {
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.m); return false; }
      p.v[1] -= 9 * dt;
      p.m.position.x += p.v[0] * dt;
      p.m.position.y = Math.max(0.03, p.m.position.y + p.v[1] * dt);
      p.m.position.z += p.v[2] * dt;
      p.m.rotation.x += dt * 8;
      return true;
    });
  }

  render(s) {
    const r = this.renderer;
    r.setViewport(0, 0, innerWidth, innerHeight);
    r.setScissorTest(false);
    r.render(this.scene, this.camera);

    // Security camera: watch yourselves be a disaster.
    const b = this.body;
    const inCoat = s.coat.includes(this.me);
    // The legs get no security camera: being blind is their whole job.
    const show = this.settings.cam && b && inCoat && !this.resultsShown && this.mode !== 'legs' && innerWidth > 640;
    this.hud.show('pip', !!show);
    if (!show) return;
    const w = Math.round(Math.min(340, innerWidth * 0.26));
    const h = Math.round(w * 0.64);
    const room = roomAt(b.x, b.z);
    if (room) {
      const inset = 0.45;
      const corners = [
        [room.minX + inset, room.minZ + inset], [room.maxX - inset, room.minZ + inset],
        [room.minX + inset, room.maxZ - inset], [room.maxX - inset, room.maxZ - inset],
      ];
      const dist = ([x, z]) => Math.hypot(x - b.x, z - b.z);
      // Stick with the current corner until it stops being a good one.
      const far = corners.reduce((a, c) => (dist(c) > dist(a) ? c : a));
      if (!this.spot || roomAt(this.spot[0], this.spot[1]) !== room || dist(this.spot) < 2.2) this.spot = far;
      this.spyCamera.position.set(this.spot[0], 3.05, this.spot[1]);
    }
    this.spyCamera.lookAt(b.x, 1.0, b.z);
    const u = this.guyMesh.userData;
    u.neck.visible = u.torso.visible = true;
    const x = innerWidth - w - 16;
    r.setViewport(x, 120, w, h);
    r.setScissor(x, 120, w, h);
    r.setScissorTest(true);
    r.render(this.scene, this.spyCamera);
    r.setScissorTest(false);
    const pip = document.getElementById('pip');
    Object.assign(pip.style, { width: `${w}px`, height: `${h}px`, right: '16px', bottom: '120px' });
  }
}
