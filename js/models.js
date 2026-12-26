// Chunky cartoon models built from primitives. All of them face -Z.
import * as THREE from '../vendor/three.module.js';
import { ITEMS } from './items.js';
import { mat, outline, PAINT, PAINT_RIM } from './look.js';

export { mat };
const flat = (color) => new THREE.MeshBasicMaterial({ color });

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BALL = new THREE.SphereGeometry(1, 16, 12);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 16);
const CONE = new THREE.ConeGeometry(1, 1, 16);
const RING = new THREE.TorusGeometry(1, 0.22, 8, 24);
const BEAD = new THREE.SphereGeometry(1, 8, 6);
const PEBBLE = new THREE.SphereGeometry(1, 12, 9);
const WIRE = new THREE.CylinderGeometry(1, 1, 1, 5);

function part(parent, geo, color, [x, y, z], [sx, sy, sz], material) {
  const m = new THREE.Mesh(geo, material || mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}
export const box = (p, color, pos, [w, h, d]) => part(p, BOX, color, pos, [w, h, d]);
export const ball = (p, color, pos, r, squash = [1, 1, 1]) => part(p, r < 0.045 ? BEAD : r < 0.172 ? PEBBLE : BALL, color, pos, [r * squash[0], r * squash[1], r * squash[2]]);
export const tube = (p, color, pos, r, h) => part(p, r < 0.022 ? WIRE : TUBE, color, pos, [r, h, r]);
export const cone = (p, color, pos, r, h) => part(p, CONE, color, pos, [r, h, r]);
const ring = (p, color, pos, r, flatOnGround = true) => {
  const m = part(p, RING, color, pos, [r, r, r]);
  if (flatOnGround) m.rotation.x = Math.PI / 2;
  return m;
};
const group = (parent, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
};

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
// Stretch a unit cylinder between two points (parent space).
export function stretch(mesh, a, b, radius) {
  tmpA.copy(b).sub(a);
  const len = tmpA.length() || 0.001;
  mesh.position.copy(a).addScaledVector(tmpA, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, tmpA.multiplyScalar(1 / len));
  mesh.scale.set(radius, len, radius);
}

// Collapse many little meshes into few, to keep draw calls low. Solid colours
// all become one mesh with vertex colours; anything else groups by material.
function merge(meshes, matrixOf, material) {
  const position = [];
  const normal = [];
  const uv = [];
  const color = [];
  const index = [];
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let base = 0;
  for (const mesh of meshes) {
    const matrix = matrixOf(mesh);
    normalMatrix.getNormalMatrix(matrix);
    const g = mesh.geometry;
    const p = g.attributes.position;
    const tint = mesh.material.userData.paint ? mesh.material.color : null;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(normalMatrix).normalize();
      normal.push(v.x, v.y, v.z);
      uv.push(g.attributes.uv?.getX(i) ?? 0, g.attributes.uv?.getY(i) ?? 0);
      const c = g.attributes.color;
      if (tint) color.push(tint.r, tint.g, tint.b);
      else color.push(c?.getX(i) ?? 1, c?.getY(i) ?? 1, c?.getZ(i) ?? 1);
    }
    const count = g.index ? g.index.count : p.count;
    for (let i = 0; i < count; i++) index.push(base + (g.index ? g.index.getX(i) : i));
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  out.setIndex(index);
  const mesh = new THREE.Mesh(out, material);
  mesh.userData.baked = true;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// [material to draw with, meshes] pairs.
function batches(meshes, painted) {
  const map = new Map();
  for (const m of meshes) {
    const key = m.material.userData.paint ? painted : m.material;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(m);
  }
  return [...map].filter(([key, list]) => key === painted || list.length > 1);
}

// Merge within each animated node; anything marked `keep` stays separate.
// ink: outline weight ('thin', 'bold' or null). rim: light the silhouette.
export function bake(node, { ink = 'thin', rim = false } = {}) {
  const painted = rim ? PAINT_RIM : PAINT;
  const loose = node.children.filter((c) => c.isMesh && !c.userData.keep && !c.children.length);
  for (const [material, list] of batches(loose, painted)) {
    const merged = merge(list, (m) => { m.updateMatrix(); return m.matrix; }, material);
    list.forEach((m) => node.remove(m));
    node.add(merged);
    if (material === painted && ink && !node.userData.noInk) outline(merged, ink);
  }
  node.children.forEach((c) => { if (!c.isMesh) bake(c, { ink, rim }); });
  return node;
}

// Merge a whole static tree in world space.
export function bakeStatic(root, { ink = null, casts = false } = {}) {
  root.updateMatrixWorld(true);
  const loose = [];
  root.traverse((o) => { if (o.isMesh && !o.userData.keep) loose.push(o); });
  for (const [material, list] of batches(loose, PAINT)) {
    const merged = merge(list, (m) => m.matrixWorld, material);
    merged.castShadow = casts; // walls only catch: a room is not a cave
    list.forEach((m) => m.removeFromParent());
    root.add(merged);
    if (material === PAINT && ink) outline(merged, ink);
  }
}

// ------------------------------------------------------------------ raccoons
const FUR = 0x8a8f9c;
const DARK = 0x2b2a33;
const LIGHT = 0xe4e2dc;

export function raccoonHead(parent) {
  const head = group(parent);
  ball(head, FUR, [0, 0, 0], 0.175, [1.14, 0.96, 1]);
  const eyes = group(head, 0, 0.026, -0.165);
  eyes.userData.noInk = true;
  for (const s of [-1, 1]) {
    ball(head, DARK, [s * 0.076, 0.014, -0.128], 0.076, [1.15, 0.8, 0.58]).rotation.z = s * 0.35;
    ball(eyes, 0xffffff, [s * 0.068, 0, 0], 0.039);
    ball(eyes, 0x17121d, [s * 0.064, -0.002, -0.028], 0.024);
    ball(eyes, 0xffffff, [s * 0.064 + 0.009, 0.01, -0.05], 0.0075);
    ball(head, LIGHT, [s * 0.072, 0.09, -0.128], 0.042, [1.35, 0.5, 0.6]).rotation.z = s * 0.2;
    cone(head, FUR, [s * 0.118, 0.17, 0.01], 0.07, 0.13).rotation.z = -s * 0.32;
    cone(head, 0xd98ba6, [s * 0.117, 0.163, -0.022], 0.036, 0.08).rotation.z = -s * 0.32;
    // Cheek tufts.
    cone(head, LIGHT, [s * 0.185, -0.05, -0.04], 0.05, 0.1).rotation.z = -s * 2.05;
  }
  ball(head, LIGHT, [0, -0.055, -0.142], 0.078, [1.12, 0.76, 1]);
  ball(head, 0x14131a, [0, -0.034, -0.222], 0.03, [1.15, 0.85, 1]);
  ball(head, 0x8a879c, [0.009, -0.025, -0.248], 0.008);
  head.userData.mouth = ball(head, 0x3a1218, [0, -0.096, -0.186], 0.028, [1.3, 0.15, 0.6]);
  head.userData.mouth.userData.keep = true;
  head.userData.eyes = eyes;
  return head;
}

// A quick blink every few seconds, out of step with everyone else.
export const blink = (eyes, time, seed) => { eyes.scale.y = (time + seed * 1.7) % 3.6 < 0.13 ? 0.12 : 1; };

export function striped(parent, segments, radius) {
  const tail = group(parent);
  const links = [];
  for (let i = 0; i < segments; i++) {
    const link = ball(tail, i % 2 ? DARK : FUR, [0, 0, 0], radius * (1 - i * 0.055), [1, 1, 1.25]);
    link.userData.keep = true;
    outline(link, 'bold');
    links.push(link);
  }
  tail.userData.links = links;
  return tail;
}
export function curlTail(tail, time, lift = 1, spacing = 0.062) {
  tail.userData.links.forEach((l, i) => {
    l.position.set(Math.sin(time * 4 + i * 0.6) * 0.008 * i, i * i * 0.005 * lift, i * spacing);
  });
}

// Quest-point finery, plus the Quest Raccoon's own hat.
function wear(body, head, flair) {
  const gold = 0xffc93c;
  switch (flair) {
    case 'shades':
      for (const s of [-1, 1]) box(head, 0x14101c, [s * 0.068, 0.028, -0.222], [0.1, 0.055, 0.016]);
      box(head, 0x14101c, [0, 0.045, -0.222], [0.05, 0.012, 0.012]);
      for (const s of [-1, 1]) box(head, 0x8fd8ff, [s * 0.082, 0.042, -0.232], [0.03, 0.01, 0.004]);
      break;
    case 'bow':
      for (const s of [-1, 1]) cone(body, 0xe63956, [s * 0.05, 0.33, -0.34], 0.045, 0.09).rotation.z = s * Math.PI / 2;
      ball(body, 0x9b1f36, [0, 0.33, -0.345], 0.022);
      break;
    case 'cap':
      ball(head, 0x2f7fd6, [0, 0.12, 0.01], 0.135, [1, 0.62, 1]);
      box(head, 0x1b4f9c, [0, 0.12, 0.17], [0.15, 0.02, 0.13]).rotation.x = -0.15;
      ball(head, gold, [0, 0.205, 0.01], 0.016);
      break;
    case 'chain':
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ball(body, gold, [Math.sin(a) * 0.125, 0.315 - Math.max(0, Math.cos(a)) * 0.075, -0.19 - Math.cos(a) * 0.12], 0.022);
      }
      tube(body, gold, [0, 0.19, -0.325], 0.048, 0.014).rotation.x = Math.PI / 2;
      break;
    case 'flowers':
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const at = [Math.sin(a) * 0.12, 0.145 + Math.cos(a) * 0.012, Math.cos(a) * 0.11];
        ball(head, [0xff5d8f, 0xffd23f, 0x9d7bff, 0xffffff][i % 4], at, 0.036, [1, 0.7, 1]);
      }
      break;
    case 'wings':
      for (const s of [-1, 1]) {
        ball(body, 0xe8f6ff, [s * 0.2, 0.48, 0.1], 0.14, [0.9, 1.15, 0.12]).rotation.set(0.35, s * 0.5, -s * 0.6);
        ball(body, 0xc9e8ff, [s * 0.17, 0.33, 0.14], 0.09, [0.9, 1, 0.12]).rotation.set(0.35, s * 0.5, -s * 1.2);
      }
      break;
    case 'halo': {
      const halo = ring(head, gold, [0, 0.31, 0.02], 0.11);
      halo.material = flat(0xffe98a);
      break;
    }
    case 'royal':
      tube(head, gold, [0, 0.165, 0], 0.085, 0.05);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cone(head, gold, [Math.sin(a) * 0.075, 0.215, Math.cos(a) * 0.075], 0.022, 0.06);
      }
      ball(head, 0xe63956, [0, 0.168, -0.087], 0.018);
      break;
    case 'wizard':
      tube(head, 0x4a2a8a, [0, 0.14, 0.01], 0.17, 0.02);
      cone(head, 0x6a3fc0, [0, 0.31, 0.03], 0.11, 0.34).rotation.x = 0.16;
      for (const [x, y, z] of [[0.05, 0.22, -0.07], [-0.04, 0.33, -0.03], [0.02, 0.4, 0.05]]) ball(head, gold, [x, y, z], 0.016);
      ring(head, gold, [0.072, 0.028, -0.215], 0.05, false);
      cone(head, 0xe4e2dc, [0, -0.19, -0.14], 0.08, 0.2).rotation.x = Math.PI + 0.25;
      break;
    default:
  }
}

export function makeRaccoon(color, flair = '') {
  const root = new THREE.Group();
  const body = group(root);
  ball(body, FUR, [0, 0.25, 0.02], 0.2, [1, 0.92, 1.45]);
  ball(body, LIGHT, [0, 0.2, -0.08], 0.14, [1, 0.8, 1.2]);
  const head = raccoonHead(body);
  head.position.set(0, 0.445, -0.235);
  head.scale.setScalar(1.12);
  wear(body, head, flair);
  const scarf = ring(body, color, [0, 0.34, -0.2], 0.12);
  scarf.rotation.x = Math.PI / 2 - 0.5;
  box(body, color, [0.08, 0.26, -0.29], [0.06, 0.14, 0.02]);
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => {
    const hip = group(root, sx * 0.12, 0.18, sz * 0.17);
    tube(hip, DARK, [0, -0.09, 0], 0.045, 0.18);
    ball(hip, DARK, [0, -0.17, -0.025], 0.055, [1, 0.6, 1.4]);
    return hip;
  });
  const tail = striped(body, 7, 0.085);
  tail.position.set(0, 0.28, 0.28);
  let phase = 0;
  const seed = Math.random() * 5;
  root.userData.animate = (dt, { moving, stun, time, mic }) => {
    blink(head.userData.eyes, time, seed);
    phase += dt * moving * 4;
    legs.forEach((leg, i) => { leg.rotation.x = Math.sin(phase * 3 + (i === 1 || i === 2 ? Math.PI : 0)) * Math.min(1, moving / 2) * 0.9; });
    body.position.y = Math.abs(Math.sin(phase * 3)) * 0.035 * Math.min(1, moving);
    body.rotation.z = stun ? Math.sin(time * 22) * 0.25 : 0;
    head.userData.mouth.scale.y = 0.004 + mic * 0.055;
    head.rotation.x = -mic * 0.25;
    curlTail(tail, time);
  };
  return bake(root, { ink: 'bold', rim: true });
}

// ------------------------------------------------------------------ the guy
const COAT = 0xb8935a;

function makeHat(neck, id) {
  const g = group(neck, 0, 0.19, 0.01);
  const brim = (color, r) => tube(g, color, [0, 0.01, 0], r, 0.025);
  switch (id) {
    case 'tophat':
      brim(0x17171c, 0.31);
      tube(g, 0x17171c, [0, 0.21, 0], 0.19, 0.4);
      tube(g, 0xc0293c, [0, 0.06, 0], 0.196, 0.06);
      break;
    case 'cone':
      box(g, 0xff7b25, [0, 0.02, 0], [0.46, 0.04, 0.46]);
      cone(g, 0xff7b25, [0, 0.28, 0], 0.18, 0.5);
      tube(g, 0xffffff, [0, 0.2, 0], 0.128, 0.07);
      break;
    case 'crown':
      tube(g, 0xffc93c, [0, 0.07, 0], 0.2, 0.12);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        cone(g, 0xffc93c, [Math.cos(a) * 0.18, 0.18, Math.sin(a) * 0.18], 0.045, 0.12);
        ball(g, 0xe63956, [Math.cos(a) * 0.205, 0.07, Math.sin(a) * 0.205], 0.022);
      }
      break;
    case 'chef':
      tube(g, 0xf4f4f8, [0, 0.11, 0], 0.18, 0.2);
      ball(g, 0xf4f4f8, [0, 0.27, 0], 0.24, [1.1, 0.75, 1.1]);
      break;
    case 'santa':
      tube(g, 0xf4f4f8, [0, 0.03, 0], 0.23, 0.09);
      cone(g, 0xc0293c, [0.02, 0.24, 0.03], 0.21, 0.4).rotation.set(0.35, 0, -0.3);
      ball(g, 0xf4f4f8, [0.11, 0.4, 0.12], 0.065);
      break;
    case 'propeller': {
      ball(g, 0x37a7ff, [0, 0, 0], 0.22, [1, 0.65, 1]);
      tube(g, 0xffc62e, [0, 0.18, 0], 0.018, 0.1);
      const rotor = group(g, 0, 0.24, 0);
      box(rotor, 0xff4d6d, [0, 0, 0], [0.5, 0.015, 0.07]);
      g.userData.rotor = rotor;
      break;
    }
    case 'plunger':
      cone(g, 0xc0392b, [0, 0.09, 0], 0.19, 0.19);
      tube(g, 0xd9b45b, [0, 0.36, 0], 0.028, 0.42);
      break;
    default: // the classic fedora
      brim(0x4b3b2e, 0.34);
      tube(g, 0x4b3b2e, [0, 0.11, 0], 0.19, 0.19);
      tube(g, 0x1c1c22, [0, 0.05, 0], 0.196, 0.055);
  }
  return g;
}

export function makeGuy(style = {}) {
  const fabric = style.coat ?? COAT;
  const lapel = new THREE.Color(fabric).multiplyScalar(0.72).getHex();
  const root = new THREE.Group();
  const lower = group(root);
  const legs = [-1, 1].map((s) => {
    const hip = group(lower, s * 0.15, 0.62, 0);
    tube(hip, 0x3b3f52, [0, -0.26, 0], 0.11, 0.52);
    ball(hip, 0x2a1c14, [0, -0.54, -0.07], 0.13, [1.05, 0.65, 1.6]);
    return hip;
  });

  const torso = group(root, 0, 0.52, 0); // pivots at the hips
  const coat = new THREE.Group();
  torso.add(coat);
  const profile = [[0.47, -0.12], [0.45, 0.1], [0.34, 0.45], [0.33, 0.7], [0.38, 0.95], [0.32, 1.08], [0.18, 1.16]];
  const lathe = new THREE.Mesh(
    new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28),
    mat(fabric),
  );
  coat.add(lathe);
  for (const side of [-1, 1]) {
    box(coat, lapel, [side * 0.22, 0.24, -0.355], [0.17, 0.045, 0.05]).rotation.set(0.25, side * 0.55, 0);
  }
  ring(coat, lapel, [0, 0.47, 0], 0.345).scale.z = 0.15;
  box(coat, 0xffd86b, [0, 0.47, -0.36], [0.11, 0.09, 0.03]);
  for (const y of [0.14, 0.66, 0.84]) ball(coat, DARK, [0.02, y, y < 0.3 ? -0.45 : -0.38], 0.032);
  for (const s of [-1, 1]) {
    box(coat, lapel, [s * 0.13, 0.98, -0.32], [0.14, 0.3, 0.04]).rotation.set(-0.15, s * 0.3, s * 0.45);
    box(coat, lapel, [s * 0.17, 1.16, -0.1], [0.2, 0.14, 0.05]).rotation.set(0.5, s * 0.7, s * 0.3);
  }
  box(coat, 0xc0293c, [0, 0.93, -0.375], [0.06, 0.26, 0.02]);

  // Passengers peek out between the buttons when they talk.
  const peeker = (y, z) => {
    const g = group(torso, 0, y, z);
    ball(g, DARK, [0, 0, 0], 0.11, [1.1, 0.8, 0.25]);
    for (const s of [-1, 1]) {
      ball(g, 0xffffff, [s * 0.043, 0.012, -0.028], 0.028);
      ball(g, 0x111111, [s * 0.043, 0.012, -0.053], 0.014);
    }
    g.userData.mouth = ball(g, 0xd9485f, [0, -0.045, -0.028], 0.025, [1.4, 0.3, 0.5]);
    g.userData.mouth.userData.keep = true;
    g.visible = false;
    return g;
  };
  const peek = { legs: peeker(0.05, -0.455), arms: peeker(0.66, -0.345) };

  // The "face": a raccoon in a hat, glasses and a moustache.
  const neck = group(torso, 0, 1.3, -0.02);
  const head = raccoonHead(neck);
  head.scale.setScalar(1.45);
  for (const s of [-1, 1]) {
    ring(neck, 0x1c1c22, [s * 0.095, 0.035, -0.29], 0.062, false);
    ball(neck, 0x4a2c17, [s * 0.065, -0.095, -0.305], 0.05, [1.5, 0.55, 0.6]).rotation.z = -s * 0.35;
  }
  box(neck, 0x1c1c22, [0, 0.05, -0.3], [0.07, 0.012, 0.012]);
  const hat = makeHat(neck, style.hat);

  const arms = {};
  for (const side of ['left', 'right']) {
    const sleeve = new THREE.Mesh(TUBE, mat(fabric));
    const paw = new THREE.Group();
    ball(paw, 0x4d4858, [0, 0, 0], 0.095, [1, 0.8, 1.1]);
    for (let i = -1; i <= 1; i++) ball(paw, 0x4d4858, [i * 0.055, 0, -0.1], 0.038);
    const cuff = new THREE.Mesh(TUBE, mat(lapel));
    sleeve.userData.keep = cuff.userData.keep = true;
    outline(sleeve, 'bold');
    outline(cuff, 'bold');
    root.add(sleeve, paw, cuff);
    arms[side] = { sleeve, paw, cuff };
  }

  const tail = striped(root, 8, 0.11);
  tail.position.set(0.05, 0.42, 0.4);

  root.userData = { torso, neck, head, coat, lower, legs, arms, tail, peek, hat };
  return bake(root, { ink: 'bold', rim: true });
}

const shoulderV = new THREE.Vector3();
const handV = new THREE.Vector3();
const elbowV = new THREE.Vector3();
const wristV = new THREE.Vector3();

// state: { side/ahead lean, hop, phase, speed, headYaw, headPitch, shoulders, hands (root space), tail, mics }
export function poseGuy(guy, s, time) {
  const u = guy.userData;
  u.torso.rotation.set(-s.ahead * 0.85, 0, -s.side * 0.85);
  u.torso.position.y = 0.52 + s.hop + Math.abs(Math.sin(s.phase)) * 0.03;
  u.lower.position.y = s.hop;
  const stride = Math.min(1, s.speed / 1.6);
  u.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(s.phase + i * Math.PI) * stride * 0.65; });
  u.neck.rotation.set(s.headPitch * 0.7, s.headYaw, 0, 'YXZ');
  blink(u.head.userData.eyes, time, 2);
  u.head.userData.mouth.scale.y = 0.004 + s.mics.head * 0.075;
  for (const side of ['left', 'right']) {
    const arm = u.arms[side];
    shoulderV.set(...s.shoulders[side]);
    handV.set(...s.hands[side]);
    wristV.copy(handV).lerp(shoulderV, 0.09);
    elbowV.copy(handV).lerp(shoulderV, 0.22);
    stretch(arm.sleeve, shoulderV, wristV, 0.062);
    stretch(arm.cuff, elbowV, wristV, 0.078);
    arm.paw.position.copy(handV);
    arm.paw.quaternion.copy(arm.sleeve.quaternion);
    arm.paw.rotateX(Math.PI / 2);
  }
  u.tail.visible = s.tail;
  if (u.hat.userData.rotor) u.hat.userData.rotor.rotation.y = time * 14;
  curlTail(u.tail, time * 1.5, 0.9, 0.09);
  for (const [name, mic] of [['legs', s.mics.legs], ['arms', s.mics.arms]]) {
    u.peek[name].visible = mic > 0.1;
    u.peek[name].userData.mouth.scale.y = 0.005 + mic * 0.05;
  }
}

// The coat on its own, crumpled on the floor.
export function makeCoatPile(fabric = COAT) {
  const g = new THREE.Group();
  const lapel = new THREE.Color(fabric).multiplyScalar(0.72).getHex();
  ball(g, fabric, [0, 0.1, 0], 0.5, [1.1, 0.26, 0.9]);
  ball(g, fabric, [0.3, 0.17, 0.12], 0.25, [1.2, 0.55, 1]);
  ball(g, lapel, [-0.25, 0.17, -0.1], 0.22, [1.3, 0.5, 0.8]);
  tube(g, fabric, [-0.5, 0.07, 0.25], 0.09, 0.5).rotation.z = Math.PI / 2;
  tube(g, fabric, [0.52, 0.07, -0.25], 0.09, 0.5).rotation.set(0, 0.8, Math.PI / 2);
  tube(g, 0x4b3b2e, [0.1, 0.22, -0.3], 0.3, 0.025).rotation.x = 0.25;
  tube(g, 0x4b3b2e, [0.1, 0.3, -0.32], 0.17, 0.17).rotation.x = 0.25;
  return bake(g, { ink: 'bold', rim: true });
}

// ------------------------------------------------------------------ guests
const SKIN = [0xf2c9a0, 0xdaa06d, 0xb9764b, 0x8d5a3b, 0xf6d7bd];
const OUTFIT = [0x2e3a59, 0x7b2d43, 0x2f6b5a, 0x6a4c93, 0x1f1f27, 0xa8552f, 0x356d8c, 0x8c8c2f];
const HAIR = [0x2a1a10, 0xd9b45b, 0x8b8b90, 0x6b3015, 0xf0f0f0];

const HOSTS = { mansion: 0x9b2f8f, museum: 0x7a6a3f, cruise: 0x1b2f5c, casino: 0x6b1fa0 };

export function makeNpc(kind, look, venue = 'mansion') {
  const root = new THREE.Group();
  const skin = SKIN[look % SKIN.length];
  const boss = kind === 'host' ? venue : '';
  const control = kind === 'control';
  const outfit = control ? 0x6f7a3a : kind === 'guard' ? 0x1e2a4a : boss ? HOSTS[venue] : kind === 'waiter' ? 0xf1efe8 : OUTFIT[look % OUTFIT.length];
  const gown = boss === 'mansion' || (kind === 'guest' && look % 2 === 1);
  const big = kind === 'guard' ? 1.2 : control ? 1.15 : 1;
  const body = group(root);
  const legs = [-1, 1].map((s) => {
    const hip = group(body, s * 0.12 * big, 0.62, 0);
    tube(hip, gown ? skin : 0x23232b, [0, -0.3, 0], 0.075, 0.6);
    ball(hip, 0x17171c, [0, -0.59, -0.05], 0.09, [1, 0.6, 1.5]);
    return hip;
  });
  if (gown) cone(body, outfit, [0, 0.72, 0], 0.42, 1.0);
  tube(body, outfit, [0, 0.99, 0], 0.24 * big, 0.62);
  ball(body, outfit, [0, 1.28, 0], 0.25 * big, [1.05, 0.6, 0.9]);
  if (kind === 'waiter') {
    tube(body, 0x1b1b20, [0, 0.93, 0], 0.248, 0.4);
  }
  box(body, kind === 'guest' && !gown ? 0xffffff : 0xffd86b, [0, 1.15, -0.235 * big], [0.09, 0.22, 0.03]);

  const head = group(body, 0, 1.64, 0);
  ball(head, skin, [0, 0, 0], 0.25, [1, 1.08, 1]);
  const eyes = group(head, 0, 0.045, -0.215);
  eyes.userData.noInk = true;
  for (const s of [-1, 1]) {
    ball(eyes, 0xffffff, [s * 0.087, 0, 0], 0.056);
    ball(eyes, 0x221a28, [s * 0.083, -0.004, -0.043], 0.029);
    ball(eyes, 0xffffff, [s * 0.083 + 0.011, 0.012, -0.07], 0.0085);
    ball(head, 0xe8857a, [s * 0.155, -0.055, -0.19], 0.038, [1.25, 0.75, 0.45]);
    ball(head, skin, [s * 0.245, 0, 0.01], 0.05, [0.6, 1, 0.8]);
  }
  const brows = [-1, 1].map((s) => box(head, 0x2a1a10, [s * 0.09, 0.13, -0.235], [0.11, 0.025, 0.02]));
  ball(head, skin, [0, -0.015, -0.25], 0.045, [1, 1.2, 1]);
  const mouth = ball(head, 0x5a1d24, [0, -0.11, -0.225], 0.05, [1.3, 0.25, 0.5]);
  mouth.userData.keep = true;
  brows.forEach((b) => { b.userData.keep = true; });
  const hair = HAIR[look % HAIR.length];
  if (control) {
    tube(head, 0x565f2c, [0, 0.21, 0], 0.245, 0.13);
    box(head, 0x3c421e, [0, 0.16, -0.24], [0.3, 0.035, 0.18]);
    ball(head, 0xffc93c, [0, 0.23, -0.235], 0.045);
    ball(head, 0x6b4a2a, [0, -0.085, -0.235], 0.085, [2.1, 0.45, 0.6]);
    // A paw-print patch and a belt of pouches: official business.
    ball(body, 0xfdf6e3, [-0.11 * big, 1.14, -0.235 * big], 0.042, [1, 1, 0.3]);
    for (const [x, y] of [[-0.15, 1.2], [-0.11, 1.215], [-0.07, 1.2]]) ball(body, 0xfdf6e3, [x * big, y, -0.23 * big], 0.017, [1, 1, 0.4]);
    tube(body, 0x3a2a1a, [0, 0.74, 0], 0.255 * big, 0.09);
  } else if (kind === 'guard') {
    tube(head, 0x17213d, [0, 0.21, 0], 0.24, 0.13);
    box(head, 0x0d1020, [0, 0.16, -0.24], [0.3, 0.035, 0.16]);
    ball(head, 0x2a1a10, [0, -0.07, -0.24], 0.07, [1.9, 0.5, 0.6]);
  } else if (boss === 'mansion') {
    ball(head, 0xd8d3e6, [0, 0.22, 0.04], 0.3, [1, 1, 0.9]);
    ball(head, 0xd8d3e6, [0, 0.46, 0.05], 0.18);
    ring(body, 0xfdf6e3, [0, 1.35, -0.02], 0.16).rotation.x = Math.PI / 2 - 0.4;
  } else if (boss === 'museum') {
    ball(head, 0x8b8b90, [0, 0.1, 0.07], 0.25, [1.05, 0.8, 0.95]);
    for (const s of [-1, 1]) ring(head, 0x17171c, [s * 0.088, 0.045, -0.285], 0.07, false);
    box(body, 0xc0293c, [0, 1.3, -0.25], [0.2, 0.08, 0.05]);
  } else if (boss === 'cruise') {
    ball(head, 0xf0f0f0, [0, -0.13, -0.17], 0.15, [1.3, 1.1, 0.7]);
    tube(head, 0xf4f4f8, [0, 0.24, 0], 0.23, 0.14);
    tube(head, 0x1b2f5c, [0, 0.17, 0], 0.245, 0.05);
    box(head, 0x17171c, [0, 0.14, -0.24], [0.28, 0.03, 0.14]);
    ball(head, 0xffc93c, [0, 0.25, -0.23], 0.04);
  } else if (boss === 'casino') {
    ball(head, 0x17171c, [0, 0.14, 0.03], 0.255, [1.02, 0.72, 1]);
    ball(head, 0x17171c, [0, 0.3, -0.1], 0.13, [1.2, 0.8, 1.2]);
    ring(body, 0xffc93c, [0, 1.22, -0.05], 0.2).rotation.x = Math.PI / 2 - 0.7;
    ball(head, 0x17171c, [0.085, 0.045, -0.27], 0.05, [1.2, 0.8, 0.3]);
  } else if (gown) {
    ball(head, hair, [0, 0.09, 0.06], 0.27, [1.05, 0.95, 1]);
    ball(head, hair, [0, 0.27, 0.06], 0.14);
  } else if (look % 4 === 0) {
    tube(head, 0x17171c, [0, 0.2, 0], 0.27, 0.03);
    tube(head, 0x17171c, [0, 0.38, 0], 0.18, 0.34);
  } else {
    ball(head, hair, [0, 0.11, 0.045], 0.255, [1.02, 0.75, 0.98]);
  }
  if (kind === 'guest' && look % 3 === 0) ring(head, 0xffd86b, [0.085, 0.045, -0.275], 0.06, false);

  const arms = [-1, 1].map((s) => {
    const sh = group(body, s * 0.29 * big, 1.25, 0);
    tube(sh, outfit, [0, -0.25, 0], 0.065 * big, 0.5);
    ball(sh, skin, [0, -0.54, 0], 0.075);
    return sh;
  });
  const broom = group(arms[1], 0, -0.54, 0);
  tube(broom, 0x8a6a3c, [0, 0, -0.45], 0.025, 1.3).rotation.x = Math.PI / 2;
  box(broom, 0xd9b45b, [0, 0, -1.18], [0.34, 0.12, 0.24]);
  broom.visible = false;
  if (control) {
    // The long-handled net.
    const net = group(arms[1], 0, -0.54, 0);
    tube(net, 0x8a6a3c, [0, 0, -0.55], 0.024, 1.15).rotation.x = Math.PI / 2;
    ring(net, 0xd5dae6, [0, 0, -1.4], 0.29);
    const bag = new THREE.Mesh(
      new THREE.ConeGeometry(0.29, 0.5, 14, 4, true),
      new THREE.MeshBasicMaterial({ color: 0xf4f0e6, wireframe: true, transparent: true, opacity: 0.75 }),
    );
    bag.position.set(0, -0.24, -1.4);
    bag.rotation.x = Math.PI;
    net.add(bag);
  }
  if (kind === 'waiter') {
    const tray = group(arms[0], 0, -0.56, -0.05);
    tray.rotation.x = 1.35;
    tube(tray, 0xc9ccd6, [0, 0, 0], 0.26, 0.025);
    for (const [x, z] of [[-0.11, 0], [0.09, 0.08], [0.06, -0.11]]) tube(tray, 0xff6b8a, [x, 0.09, z], 0.045, 0.14);
  }

  let phase = Math.random() * 6;
  const seed = Math.random() * 5;
  body.scale.setScalar(kind === 'guard' ? 1.03 : 0.95 + (look % 5) * 0.022);
  root.userData.animate = (dt, { moving, state, talking, shaking, time, swing, angry }) => {
    blink(eyes, time, seed);
    phase += dt * moving * 4.6;
    const stride = Math.min(1, moving / 1.2);
    legs.forEach((leg, i) => { leg.rotation.x = Math.sin(phase + i * Math.PI) * stride * 0.6; });
    arms.forEach((arm, i) => { arm.rotation.x = -Math.sin(phase + i * Math.PI) * stride * 0.35; });
    body.position.y = Math.abs(Math.sin(phase)) * 0.04 * stride + Math.sin(time * 2 + look) * 0.006;
    broom.visible = state === 3 && !control;
    if (state === 3) arms[1].rotation.x = 2.1 - Math.max(0, swing) * 3.2 + Math.sin(time * 9) * 0.25;
    else if (control) arms[1].rotation.x = 1.25; // net held out, ready
    if (kind === 'waiter') arms[0].rotation.x = 1.35;
    if (shaking) arms[1].rotation.x = 1.45 + Math.sin(time * 5) * 0.08;
    mouth.scale.y = talking ? 0.015 + Math.abs(Math.sin(time * 17)) * 0.035 : angry ? 0.04 : 0.012;
    brows.forEach((b, i) => { b.rotation.z = angry ? (i ? 0.45 : -0.45) : 0; });
    head.rotation.y = state === 0 ? Math.sin(time * 0.5 + seed * 3) * 0.35 : 0;
    head.rotation.z = talking ? Math.sin(time * 7) * 0.06 : 0;
  };
  return bake(root, { ink: 'bold', rim: true });
}

// ------------------------------------------------------------------ items
export function makeItem(type) {
  const g = new THREE.Group();
  const [w, h, d] = ITEMS[type].size;
  const y0 = -h / 2;
  const gold = 0xffc93c;
  switch (type) {
    case 'shrimp': {
      // A curled shrimp lying on its side.
      for (let i = 0; i < 6; i++) {
        const a = 0.3 + i * 0.68;
        ball(g, i % 2 ? 0xff8a70 : 0xffa48a, [Math.cos(a) * 0.07, -0.01, Math.sin(a) * 0.07], 0.047 - i * 0.004, [1, 0.8, 1]);
      }
      for (const s of [-1, 1]) ball(g, 0xff5b47, [0.045 + s * 0.022, -0.015, -0.085], 0.028, [0.6, 0.35, 1.3]).rotation.y = s * 0.5;
      break;
    }
    case 'cupcake':
      tube(g, 0xb07a4a, [0, y0 + 0.05, 0], 0.075, 0.1);
      ball(g, 0xff9ecb, [0, 0.02, 0], 0.09, [1, 0.7, 1]);
      ball(g, 0xd9143a, [0, 0.09, 0], 0.028);
      break;
    case 'cheese':
      tube(g, 0xffd23f, [0, 0, 0], w / 2, h);
      for (const [x, z] of [[0.08, 0.04], [-0.1, -0.06], [0.01, -0.12]]) ball(g, 0xe0a91f, [x, h / 2, z], 0.035, [1, 0.3, 1]);
      break;
    case 'turkey':
      ball(g, 0xe8e4da, [0, y0 + 0.02, 0], 0.3, [1, 0.08, 0.75]);
      ball(g, 0xb8652b, [0, 0, 0], 0.17, [1.35, 0.9, 1]);
      for (const s of [-1, 1]) {
        ball(g, 0xa5541f, [0.17, -0.01, s * 0.12], 0.08, [1.3, 0.8, 0.8]);
        tube(g, 0xfaf3e0, [0.3, 0.03, s * 0.13], 0.02, 0.1).rotation.z = -1;
      }
      break;
    case 'cake':
      tube(g, 0xfff0f5, [0, y0 + 0.09, 0], 0.28, 0.18);
      tube(g, 0xff9ecb, [0, y0 + 0.25, 0], 0.2, 0.14);
      tube(g, 0xfff0f5, [0, y0 + 0.36, 0], 0.12, 0.1);
      ball(g, 0xd9143a, [0, y0 + 0.44, 0], 0.045);
      break;
    case 'punch':
      tube(g, 0xbfe6f2, [0, -0.04, 0], 0.035, 0.14);
      tube(g, 0xe63956, [0, 0.055, 0], 0.07, 0.11);
      tube(g, 0xbfe6f2, [0, y0 + 0.008, 0], 0.06, 0.015);
      break;
    case 'spoon':
      box(g, 0xd5dae6, [-0.03, 0, 0], [0.18, 0.025, 0.03]);
      ball(g, 0xd5dae6, [0.09, 0, 0], 0.05, [1.2, 0.4, 0.9]);
      break;
    case 'wallet':
      box(g, 0x6b3b1f, [0, 0, 0], [w, h, d]);
      box(g, 0x7fd68a, [0.05, h / 2, 0.02], [0.14, 0.015, 0.1]);
      break;
    case 'watch':
      tube(g, gold, [0, 0, 0], 0.09, h);
      tube(g, 0xfdfbf0, [0, h / 2 + 0.002, 0], 0.07, 0.005);
      box(g, 0x222222, [0.02, h / 2 + 0.01, 0], [0.05, 0.004, 0.008]);
      ring(g, gold, [-0.11, 0, 0], 0.025);
      break;
    case 'candlestick':
      tube(g, gold, [0, y0 + 0.02, 0], 0.1, 0.04);
      tube(g, gold, [0, -0.04, 0], 0.025, 0.34);
      tube(g, 0xfdf6e3, [0, 0.19, 0], 0.028, 0.1);
      ball(g, 0xffa62b, [0, 0.27, 0], 0.028, [0.8, 1.4, 0.8]);
      break;
    case 'goldduck':
      ball(g, gold, [0, -0.04, 0.02], 0.13, [1, 0.85, 1.3]);
      ball(g, gold, [0, 0.09, -0.07], 0.085);
      cone(g, 0xff7b25, [0, 0.08, -0.17], 0.035, 0.08).rotation.x = -Math.PI / 2;
      for (const s of [-1, 1]) ball(g, 0x17171c, [s * 0.045, 0.12, -0.135], 0.014);
      break;
    case 'trophy':
      box(g, 0x3a2a1a, [0, y0 + 0.05, 0], [0.22, 0.1, 0.22]);
      tube(g, gold, [0, y0 + 0.17, 0], 0.03, 0.15);
      cone(g, gold, [0, 0.1, 0], 0.15, 0.28).rotation.x = Math.PI;
      for (const s of [-1, 1]) ring(g, gold, [s * 0.14, 0.13, 0], 0.055, false);
      break;
    case 'necklace':
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ball(g, 0xfdf6ee, [Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11], 0.025);
      }
      ball(g, 0x49b6ff, [0, 0.01, 0.13], 0.04);
      break;
    case 'diamond': {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshPhongMaterial({ color: 0x9ff3ff, emissive: 0x2a8fb5, shininess: 120, flatShading: true }));
      gem.scale.y = 0.95;
      outline(gem);
      g.add(gem);
      break;
    }
    case 'vase':
      ball(g, 0x2f7fd6, [0, -0.08, 0], 0.17, [1, 1.15, 1]);
      tube(g, 0x2f7fd6, [0, 0.13, 0], 0.065, 0.18);
      ring(g, 0xfdf6e3, [0, -0.08, 0], 0.165).scale.z = 0.3;
      ring(g, gold, [0, 0.23, 0], 0.075);
      break;
    case 'plate':
      tube(g, 0xfdfbf4, [0, 0, 0], w / 2, h);
      ring(g, 0x49b6ff, [0, h / 2, 0], 0.11).scale.z = 0.02;
      break;
    case 'bottle':
      tube(g, 0x2d8a4e, [0, -0.07, 0], 0.07, 0.26);
      tube(g, 0x2d8a4e, [0, 0.13, 0], 0.027, 0.14);
      tube(g, gold, [0, 0.2, 0], 0.033, 0.03);
      box(g, 0xfdf6e3, [0, -0.06, -0.066], [0.09, 0.11, 0.012]);
      break;
    case 'chair':
      box(g, 0x7a4a2a, [0, 0, 0], [0.5, 0.08, 0.5]);
      box(g, 0xb03a48, [0, 0.05, 0], [0.42, 0.04, 0.42]);
      box(g, 0x7a4a2a, [0, 0.26, 0.22], [0.5, 0.38, 0.06]);
      for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) box(g, 0x5a3418, [x, -0.24, z], [0.06, 0.42, 0.06]);
      break;
    case 'table':
      tube(g, 0xf4efe6, [0, h / 2 - 0.03, 0], w / 2, 0.06);
      tube(g, 0x3a2a1a, [0, 0, 0], 0.05, h - 0.08);
      tube(g, 0x3a2a1a, [0, y0 + 0.02, 0], 0.26, 0.04);
      break;
    case 'trashcan':
      tube(g, 0x7d8594, [0, -0.04, 0], w / 2 - 0.02, h - 0.1);
      tube(g, 0x9aa2b1, [0, h / 2 - 0.05, 0], w / 2, 0.08);
      ball(g, 0x3a3f4a, [0, h / 2, 0], 0.07, [1, 0.5, 1]);
      break;
    case 'ball':
      ball(g, 0xff5d8f, [0, 0, 0], w / 2);
      ring(g, 0xfdf6e3, [0, 0, 0], w / 2 - 0.02).scale.z = 0.25;
      break;
    case 'painting':
      box(g, 0xd9a93c, [0, 0, 0], [w, h, d * 0.7]);
      box(g, 0xf4efe6, [0, 0, -0.035], [w - 0.1, h - 0.1, 0.02]);
      ball(g, 0xe63956, [-0.1, 0.04, -0.045], 0.09, [1, 1, 0.15]);
      box(g, 0x37a7ff, [0.11, -0.05, -0.048], [0.16, 0.16, 0.008]).rotation.z = 0.5;
      break;
    case 'mask':
      ball(g, gold, [0, 0, 0], 0.17, [0.9, 1.2, 0.45]);
      box(g, 0x1b4f9c, [0, 0.19, 0], [0.34, 0.07, 0.1]);
      for (const s of [-1, 1]) ball(g, 0x17171c, [s * 0.06, 0.04, -0.075], 0.028, [1.4, 0.7, 0.6]);
      box(g, 0xb8652b, [0, -0.09, -0.07], [0.08, 0.02, 0.02]);
      break;
    case 'coin':
      tube(g, 0xc9973c, [0, 0, 0], w / 2, h);
      tube(g, 0xe8b95a, [0, h / 2, 0], w / 3, 0.008);
      break;
    case 'gem': {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), new THREE.MeshPhongMaterial({ color: 0xff3b5c, emissive: 0x6b0f22, shininess: 120, flatShading: true }));
      outline(gem);
      g.add(gem);
      break;
    }
    case 'scarab':
      ball(g, 0x1f9c8a, [0, 0, 0.02], 0.09, [1, 0.55, 1.25]);
      ball(g, gold, [0, 0, -0.1], 0.04);
      for (const s of [-1, 1]) for (const z of [-0.05, 0.02, 0.09]) box(g, gold, [s * 0.1, -0.03, z], [0.07, 0.015, 0.02]);
      break;
    case 'idol':
      box(g, 0xc9973c, [0, y0 + 0.04, 0], [0.24, 0.08, 0.24]);
      ball(g, gold, [0, -0.04, 0], 0.12, [1.05, 1.1, 0.9]);
      ball(g, gold, [0, 0.11, 0], 0.095);
      for (const s of [-1, 1]) {
        ball(g, gold, [s * 0.09, 0.19, 0], 0.035);
        ball(g, 0x17c964, [s * 0.038, 0.12, -0.085], 0.022);
      }
      box(g, 0x8a5a1c, [0, 0.075, -0.088], [0.08, 0.016, 0.012]);
      break;
    case 'statuette':
      box(g, 0x6b6f7a, [0, y0 + 0.03, 0], [0.22, 0.06, 0.22]);
      tube(g, 0xe8e6ee, [0, -0.07, 0], 0.07, 0.3);
      ball(g, 0xe8e6ee, [0, 0.15, 0], 0.085);
      for (const s of [-1, 1]) tube(g, 0xe8e6ee, [s * 0.09, -0.01, 0], 0.022, 0.2).rotation.z = s * 0.5;
      break;
    case 'jar':
      tube(g, 0xd9c48a, [0, -0.04, 0], 0.11, 0.26);
      tube(g, 0x2f5d6b, [0, 0.02, 0], 0.114, 0.04);
      ball(g, 0x3a2a1a, [0, 0.13, 0], 0.085);
      cone(g, 0x3a2a1a, [0, 0.21, 0], 0.03, 0.06);
      break;
    case 'skull':
      ball(g, 0xece2c6, [0, 0.02, 0.1], 0.2, [1.1, 0.85, 1]);
      box(g, 0xece2c6, [0, -0.02, -0.14], [0.26, 0.17, 0.34]);
      box(g, 0xd8cda8, [0, -0.14, -0.1], [0.24, 0.06, 0.36]);
      for (const s of [-1, 1]) ball(g, 0x17171c, [s * 0.15, 0.08, 0.01], 0.06);
      for (let i = -2; i <= 2; i++) cone(g, 0xffffff, [i * 0.05, -0.1, -0.28], 0.018, 0.06).rotation.x = Math.PI;
      break;
    case 'captainhat':
      tube(g, 0xf4f4f8, [0, 0.03, 0], 0.17, 0.1);
      tube(g, 0x1b2f5c, [0, -0.04, 0], 0.175, 0.05);
      box(g, 0x17171c, [0, -0.06, -0.16], [0.24, 0.025, 0.11]);
      ball(g, gold, [0, 0.02, -0.17], 0.035);
      break;
    case 'chips':
      for (let i = 0; i < 5; i++) tube(g, [0xc0293c, 0x1b4f9c, 0x17171c, 0x2f8a3a, 0xc0293c][i], [(i % 2) * 0.008, y0 + 0.015 + i * 0.027, 0], 0.08, 0.024);
      break;
    case 'goldbar':
      box(g, gold, [0, 0, 0], [w, h, d]);
      box(g, 0xffd966, [0, h / 2, 0], [w * 0.8, 0.012, d * 0.7]);
      break;
    case 'crown':
      tube(g, gold, [0, -0.04, 0], 0.14, 0.11);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cone(g, gold, [Math.cos(a) * 0.125, 0.06, Math.sin(a) * 0.125], 0.035, 0.1);
        ball(g, 0x37a7ff, [Math.cos(a) * 0.145, -0.04, Math.sin(a) * 0.145], 0.02);
      }
      break;
    case 'champagne':
      tube(g, 0x1f5c33, [0, -0.07, 0], 0.07, 0.28);
      tube(g, 0x1f5c33, [0, 0.11, 0], 0.028, 0.14);
      tube(g, gold, [0, 0.17, 0], 0.034, 0.07);
      box(g, 0xfdf6e3, [0, -0.07, -0.068], [0.09, 0.1, 0.012]);
      break;
    case 'lobster':
      ball(g, 0xd93a2b, [0, -0.01, 0.02], 0.09, [1, 0.7, 1.6]);
      ball(g, 0xd93a2b, [0, -0.02, 0.18], 0.07, [1.1, 0.5, 1]);
      for (const s of [-1, 1]) {
        ball(g, 0xe85040, [s * 0.11, 0, -0.17], 0.065, [1, 0.6, 1.4]);
        tube(g, 0xd93a2b, [s * 0.08, 0, -0.08], 0.018, 0.12).rotation.set(Math.PI / 2, 0, s * 0.5);
        ball(g, 0x17171c, [s * 0.035, 0.05, -0.11], 0.018);
        for (const z of [0, 0.07]) box(g, 0xb82f22, [s * 0.11, -0.04, z], [0.11, 0.014, 0.018]);
      }
      break;
    case 'bone':
      tube(g, 0xece2c6, [0, 0, 0], 0.035, 0.52).rotation.z = Math.PI / 2;
      for (const x of [-0.27, 0.27]) for (const z of [-0.035, 0.035]) ball(g, 0xece2c6, [x, 0, z], 0.05);
      break;
    case 'duck':
      ball(g, 0xffd23f, [0, -0.04, 0.02], 0.11, [1, 0.8, 1.25]);
      ball(g, 0xffd23f, [0, 0.07, -0.07], 0.072);
      cone(g, 0xff7b25, [0, 0.06, -0.14], 0.028, 0.065).rotation.x = -Math.PI / 2;
      for (const s of [-1, 1]) ball(g, 0x17171c, [s * 0.038, 0.095, -0.125], 0.012);
      break;
    case 'sandbag':
      ball(g, 0xb59a6b, [0, -0.01, 0], 0.13, [1.15, 0.75, 0.9]);
      tube(g, 0x8a6a3c, [0.11, 0.07, 0], 0.03, 0.06);
      break;
    default:
      box(g, 0xff00ff, [0, 0, 0], [w, h, d]);
  }
  return bake(g);
}

// ------------------------------------------------------------------ gadgets
export function makeGadget(type) {
  const g = new THREE.Group();
  if (type === 'banana') {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      ball(g, 0xffe135, [Math.cos(a) * 0.1, 0.02, Math.sin(a) * 0.1], 0.08, [1.5, 0.22, 0.6]).rotation.y = -a;
    }
    tube(g, 0x8a7a1c, [0, 0.06, 0], 0.025, 0.08);
  } else if (type === 'mouse') {
    ball(g, 0x9a9aa6, [0, 0.08, 0], 0.1, [0.85, 0.8, 1.4]);
    for (const s of [-1, 1]) {
      ball(g, 0xff9ecb, [s * 0.06, 0.16, -0.08], 0.045, [1, 1, 0.3]);
      ball(g, 0x17171c, [s * 0.035, 0.11, -0.13], 0.015);
    }
    tube(g, 0xff9ecb, [0, 0.06, 0.24], 0.012, 0.22).rotation.x = Math.PI / 2;
    const key = group(g, 0, 0.19, 0.03);
    box(key, 0xffc93c, [0, 0, 0], [0.13, 0.06, 0.02]);
    g.userData.key = key;
  } else {
    const puff = new THREE.MeshBasicMaterial({ color: 0x8fbf3f, transparent: true, opacity: 0.22, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = 0.3 + (i % 5) * 0.45;
      part(g, BALL, 0, [Math.cos(a) * r, 0.5 + (i % 3) * 0.45, Math.sin(a) * r], [0.7, 0.55, 0.7], puff);
    }
  }
  return type === 'stink' ? g : bake(g);
}

export { flat };
