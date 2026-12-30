// Chunky cartoon models built from smooth shapes. All of them face -Z.
import * as THREE from '../vendor/three.module.js';
import { ITEMS } from './items.js';
import { mat, outline, PAINT, PAINT_RIM } from './look.js';
import { PEBBLE, TUBE, WIRE, CONE, TAPER, RING, sphereFor, roundedBox, lathed, forScenery, forHand } from './shapes.js';
import { SURFACES, surfaceFor, madeOf } from './ultra/surfaces.js';
import { personFor } from './ultra/people.js';

export { mat };
const flat = (color) => new THREE.MeshBasicMaterial({ color });

function part(parent, geo, color, [x, y, z], [sx, sy, sz], material) {
  const m = new THREE.Mesh(geo, material || mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}
// Round parts also shade whatever they sit against (see `occlusion`).
const round = (m) => { m.userData.round = true; return m; };

export const box = (p, color, pos, [w, h, d]) => part(p, roundedBox(w, h, d), color, pos, [1, 1, 1]);
export const ball = (p, color, pos, r, squash = [1, 1, 1]) => round(part(p, sphereFor(r), color, pos, [r * squash[0], r * squash[1], r * squash[2]]));
export const tube = (p, color, pos, r, h) => round(part(p, r < 0.022 ? WIRE : TUBE, color, pos, [r, h, r]));
export const cone = (p, color, pos, r, h) => round(part(p, CONE, color, pos, [r, h, r]));
// A tapering limb: wider at the top.
const limb = (p, color, pos, r, h) => round(part(p, TAPER, color, pos, [r, h, r]));
// A lathed profile, optionally squashed front to back.
const turn = (p, color, pos, points, { soft = true, squash = 1, around = 32 } = {}) =>
  part(p, lathed(points, soft, around), color, pos, [1, 1, squash]);
const HOOP = new THREE.TorusGeometry(1, 0.045, 8, 40); // the thin rim of a net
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
// Somewhere to put small surface features: they are shaded like the rest but
// not inked, so a face does not fill up with lines.
const detail = (parent) => ({ add: (m) => { m.userData.fine = true; parent.add(m); } });
const tint = (color, k) => new THREE.Color(color).multiplyScalar(k).getHex();
// Two takes on a feature, one for the cartoon look and one for the realistic
// ("ultra") graphics, which show only theirs.
const variant = (parent, style, ink = true) => {
  const g = group(parent);
  Object.assign(g.userData, { style, noInk: !ink || parent.userData.noInk, noShade: parent.userData.noShade });
  g.visible = style === 'toon';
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

// ------------------------------------------------------------------ depth
// The round parts of a model, as spheres that shade their neighbours.
function gather(root) {
  root.updateMatrixWorld(true);
  const list = [];
  const size = new THREE.Vector3();
  root.traverseVisible((o) => {
    // Parts that move about on their own (`keep`) must not stain their neighbours.
    if (!o.isMesh || !o.userData.round || o.userData.keep) return;
    size.setFromMatrixScale(o.matrixWorld);
    // A lathed shape says how thick it is; a simple one is judged by its scale.
    const r = o.userData.round === true ? Math.cbrt(size.x * size.y * size.z) : o.userData.round;
    if (r > 0.022) list.push({ mesh: o, r, at: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) });
  });
  return list;
}

// How much light reaches each corner of a part: less in the creases between
// parts and underneath. Painted into the colours once, it costs nothing to draw.
function occlusion(mesh, blockers) {
  const p = mesh.geometry.attributes.position;
  const n = mesh.geometry.attributes.normal;
  const out = new Float32Array(p.count);
  const normals = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const v = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const to = new THREE.Vector3();
  const centre = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
  const span = 0.6 + mesh.getWorldScale(to).length();
  const near = blockers.filter((b) => b.mesh !== mesh && b.at.distanceTo(centre) < b.r * 3 + span);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    facing.fromBufferAttribute(n, i).applyMatrix3(normals).normalize();
    let shade = 0;
    for (const b of near) {
      to.subVectors(b.at, v);
      const d2 = to.lengthSq();
      const r2 = b.r * b.r;
      if (d2 > r2 * 9 || d2 < r2 * 0.12) continue;
      const toward = facing.dot(to) / Math.sqrt(d2);
      if (toward > 0) shade += toward * Math.min(1, r2 / d2) * 0.4;
    }
    out[i] = (1 - Math.min(0.4, shade)) * (1 - 0.14 * Math.max(0, -facing.y));
  }
  return out;
}

// Furniture and walls darken a little where they meet the floor. The floor
// itself, and anything else facing up, is left alone.
function grounding(mesh) {
  const p = mesh.geometry.attributes.position;
  const n = mesh.geometry.attributes.normal;
  const e = mesh.matrixWorld.elements;
  const normals = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const facing = new THREE.Vector3();
  const out = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const y = e[1] * p.getX(i) + e[5] * p.getY(i) + e[9] * p.getZ(i) + e[13];
    facing.fromBufferAttribute(n, i).applyMatrix3(normals).normalize();
    const low = 1 - Math.min(1, Math.max(0, y / 0.55));
    out[i] = 1 - 0.22 * low * low * (1 - Math.max(0, facing.y)) - 0.08 * Math.max(0, -facing.y);
  }
  return out;
}

// Collapse many little meshes into few, to keep draw calls low. Solid colours
// all become one mesh with vertex colours; anything else groups by material.
function merge(meshes, matrixOf, material) {
  const position = [];
  const normal = [];
  const uv = [];
  const color = [];
  const surface = [];
  const index = [];
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let base = 0;
  for (const mesh of meshes) {
    const matrix = matrixOf(mesh);
    normalMatrix.getNormalMatrix(matrix);
    const g = mesh.geometry;
    const p = g.attributes.position;
    const paint = mesh.material.userData.paint ? mesh.material.color : null;
    const shade = mesh.userData.shade;
    const made = g.attributes.surface;
    const stuff = SURFACES[mesh.userData.surface || surfaceFor(mesh.material.color?.getHex())];
    for (let i = 0; i < p.count; i++) {
      if (made) surface.push(made.getX(i), made.getY(i), made.getZ(i), made.getW(i));
      else surface.push(...stuff);
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(normalMatrix).normalize();
      normal.push(v.x, v.y, v.z);
      uv.push(g.attributes.uv?.getX(i) ?? 0, g.attributes.uv?.getY(i) ?? 0);
      const c = g.attributes.color;
      const k = shade ? shade[i] : 1;
      if (paint) color.push(paint.r * k, paint.g * k, paint.b * k);
      else color.push((c?.getX(i) ?? 1) * k, (c?.getY(i) ?? 1) * k, (c?.getZ(i) ?? 1) * k);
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
  out.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 4));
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
// ao: shade creases and undersides.
export function bake(node, options = {}, blockers = null) {
  const { ink = 'thin', rim = false, ao = false } = options;
  const solids = blockers || (ao ? gather(node) : null);
  const painted = rim ? PAINT_RIM : PAINT;
  const loose = node.children.filter((c) => c.isMesh && !c.userData.keep && !c.children.length);
  if (solids && !node.userData.noShade) {
    for (const m of loose) if (m.material.userData.paint) m.userData.shade = occlusion(m, solids);
  }
  const local = (m) => { m.updateMatrix(); return m.matrix; };
  for (const [material, list] of batches(loose, painted)) {
    const merged = merge(list, local, material);
    // A hard shadow across a face reads as a stain. Characters still cast one.
    if (rim) merged.receiveShadow = false;
    list.forEach((m) => node.remove(m));
    node.add(merged);
    if (material !== painted || !ink || node.userData.noInk) continue;
    // The ink hull is drawn from the big shapes only.
    const bold = list.filter((m) => !m.userData.fine);
    if (bold.length) outline(merged, ink, bold.length === list.length ? merged.geometry : merge(bold, local, material).geometry);
  }
  node.children.forEach((c) => { if (!c.isMesh) bake(c, options, solids); });
  return node;
}

// Merge a whole static tree in world space.
export function bakeStatic(root, { ink = null, casts = false } = {}) {
  root.updateMatrixWorld(true);
  const loose = [];
  root.traverse((o) => { if (o.isMesh && !o.userData.keep) loose.push(o); });
  for (const m of loose) m.geometry = forScenery(m.geometry);
  for (const [material, list] of batches(loose, PAINT)) {
    if (material === PAINT) for (const m of list) m.userData.shade = grounding(m);
    const merged = merge(list, (m) => m.matrixWorld, material);
    merged.castShadow = casts; // walls only catch: a room is not a cave
    merged.userData.static = true;
    list.forEach((m) => m.removeFromParent());
    root.add(merged);
    if (material === PAINT && ink) outline(merged, ink);
  }
}

// ------------------------------------------------------------------ raccoons
const FUR = 0x8a8f9c;
const SADDLE = 0x6f7482;
const DARK = 0x2b2a33;
const LIGHT = 0xe4e2dc;

// The realistic raccoon's head is one sculpted surface: skull, pointed muzzle
// and fluffy cheeks, with the mask and markings painted into the fur.
let sculpted = null;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function raccoonSkull() {
  if (sculpted) return sculpted;
  const g = new THREE.SphereGeometry(1, 72, 54);
  const p = g.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const stuff = new Float32Array(p.count * 4);
  const aim = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  const snout = aim(0, -0.36, -1);
  const cheeks = [aim(-1, -0.45, -0.3), aim(1, -0.45, -0.3)];
  const sockets = [aim(-0.44, 0.13, -0.89), aim(0.44, 0.13, -0.89)];
  const near = (a, b, spread) => Math.exp(-(1 - a.dot(b)) / spread);
  const [grey, crown, pale, mask] = [0x8f929d, 0x5e5f69, 0xf2eee4, 0x121016].map((c) => new THREE.Color(c));
  const paint = new THREE.Color();
  const d = new THREE.Vector3();
  const v = new THREE.Vector3();
  // How far inside a tilted oval patch a point is (mirrored left to right).
  const patch = (x, y, z, cx, cy, cz, rx, ry, rz, tilt) => {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const u = (x - cx) * c + (y - cy) * s;
    const w = -(x - cx) * s + (y - cy) * c;
    return 1 - ease(((u / rx) ** 2 + (w / ry) ** 2 + ((z - cz) / rz) ** 2 - 0.55) / 0.9);
  };
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i);
    v.set(d.x * 0.18, d.y * 0.157, d.z * 0.16);
    const nose = near(d, snout, 0.085);
    v.x *= 1 - 0.38 * nose;
    v.addScaledVector(snout, 0.084 * nose ** 1.4);
    const fluff = Math.max(near(d, cheeks[0], 0.045), near(d, cheeks[1], 0.045));
    v.addScaledVector(d.x < 0 ? cheeks[0] : cheeks[1], 0.048 * fluff);
    const socket = Math.max(near(d, sockets[0], 0.012), near(d, sockets[1], 0.012));
    v.addScaledVector(sockets[d.x < 0 ? 0 : 1], -0.009 * socket);
    p.setXYZ(i, v.x, v.y, v.z);

    const x = Math.abs(v.x);
    const { y, z } = v;
    paint.copy(grey).lerp(crown, Math.min(1, ease((y - 0.06) / 0.09) * 0.8 + ease(z / 0.1) * 0.35));
    paint.lerp(pale, Math.max(patch(x, y, z, 0, -0.07, -0.2, 0.064, 0.046, 0.09, 0), patch(x, y, z, 0.085, -0.07, -0.12, 0.062, 0.038, 0.07, 0), ease((-0.092 - y) / 0.03)));
    paint.lerp(mask, Math.max(patch(x, y, z, 0.074, 0.012, -0.138, 0.062, 0.036, 0.075, -0.32), patch(x, y, z, 0.13, -0.022, -0.095, 0.05, 0.028, 0.065, -0.5)));
    paint.lerp(pale, patch(x, y, z, 0.068, 0.072, -0.128, 0.064, 0.027, 0.075, 0.2));
    paint.lerp(mask, (1 - ease((x - 0.008) / 0.012)) * ease((y - 0.035) / 0.03) * ease((-z - 0.07) / 0.05) * 0.8);
    // Grizzled: no two tufts quite alike.
    const speck = Math.sin(i * 12.9898) * 43758.5453;
    paint.multiplyScalar(0.84 + 0.32 * (speck - Math.floor(speck)));
    colors.set([paint.r, paint.g, paint.b], i * 3);
    const long = 0.0085 + 0.022 * fluff + 0.008 * ease(z / 0.12) - 0.005 * nose - 0.005 * Math.max(near(d, sockets[0], 0.02), near(d, sockets[1], 0.02));
    stuff.set([0.8, 0, SURFACES.fur[2], Math.max(0.0045, long)], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('surface', new THREE.BufferAttribute(stuff, 4));
  // Smooth normals across the seam where the sphere was closed.
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const sums = new Map();
  const keys = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    keys.push(key);
    if (!sums.has(key)) sums.set(key, new THREE.Vector3());
    sums.get(key).add(v.fromBufferAttribute(n, i));
  }
  keys.forEach((key, i) => n.setXYZ(i, ...v.copy(sums.get(key)).normalize().toArray()));
  return (sculpted = g);
}

export function raccoonHead(parent) {
  const head = group(parent);
  const face = detail(head);
  // Two heads: the cartoon one, built from balls, and the realistic sculpt.
  const toon = variant(head, 'toon');
  const bits = detail(toon);
  const real = variant(head, 'real', false);
  const hairs = detail(real);
  const skull = new THREE.Mesh(raccoonSkull(), PAINT_RIM);
  skull.castShadow = true;
  real.add(skull);
  // Skull and brow.
  ball(toon, FUR, [0, 0, 0], 0.172, [1.13, 0.95, 1]);
  ball(bits, FUR, [0, 0.05, -0.035], 0.13, [1.2, 0.82, 1]);
  const eyes = group(head, 0, 0.026, -0.165);
  eyes.userData.noInk = eyes.userData.noShade = true;
  const cartoon = variant(eyes, 'toon');
  const true_ = variant(eyes, 'real');
  for (const s of [-1, 1]) {
    // The bandit mask, sweeping back towards the ears.
    ball(bits, DARK, [s * 0.076, 0.012, -0.128], 0.073, [1.18, 0.8, 0.63]).rotation.z = s * 0.35;
    ball(bits, DARK, [s * 0.134, -0.016, -0.094], 0.048, [1.15, 0.7, 0.9]).rotation.z = s * 0.6;
    // Pale brows and muzzle sides frame it.
    ball(bits, LIGHT, [s * 0.07, 0.092, -0.134], 0.038, [1.4, 0.46, 0.62]).rotation.z = -s * 0.14;
    ball(bits, LIGHT, [s * 0.1, -0.072, -0.108], 0.062, [1.25, 0.72, 0.9]);
    // Cheek fluff.
    for (const [x, y, z, a, c] of [[0.184, -0.04, -0.04, 2.02, FUR], [0.172, -0.084, -0.036, 2.45, LIGHT]]) {
      cone(toon, c, [s * x, y, z], 0.042, 0.1).rotation.z = -s * a;
    }
    // Ears: a furry shell, pink inside, dark at the tip.
    cone(head, FUR, [s * 0.118, 0.17, 0.012], 0.072, 0.13).rotation.z = -s * 0.34;
    cone(face, DARK, [s * 0.1322, 0.2105, 0.012], 0.027, 0.048).rotation.z = -s * 0.34;
    cone(face, 0xd98ba6, [s * 0.117, 0.163, -0.022], 0.036, 0.08).rotation.z = -s * 0.34;
    for (const [dy, tilt] of [[0.008, 0.16], [-0.016, -0.1]]) {
      tube(bits, 0xf4f2ee, [s * 0.095, -0.056 + dy, -0.205], 0.0018, 0.1).rotation.z = Math.PI / 2 + s * tilt;
      // Real whiskers droop and sweep back from the snout.
      tube(hairs, 0xd8d6d0, [s * 0.058, -0.098 + dy * 0.8, -0.205], 0.001, 0.068).rotation.set(0, s * 0.55, Math.PI / 2 - s * (0.38 - tilt));
    }
    // Eyes: white, brown iris, pupil and two glints, under a heavy lid.
    ball(cartoon, 0xffffff, [s * 0.068, 0, 0], 0.04);
    ball(cartoon, 0x6b3f1e, [s * 0.066, -0.002, -0.025], 0.027);
    ball(cartoon, 0x120d18, [s * 0.065, -0.002, -0.04], 0.018);
    ball(cartoon, 0xffffff, [s * 0.065 + 0.01, 0.011, -0.056], 0.0075);
    ball(cartoon, 0xffffff, [s * 0.065 - 0.008, -0.01, -0.056], 0.0035);
    // A real raccoon's: small, nearly black, wet, set into the mask.
    ball(true_, 0x3a1e0a, [s * 0.072, -0.004, 0.024], 0.0185);
    ball(true_, 0x040202, [s * 0.073, -0.004, 0.012], 0.0115);
    ball(true_, 0xf4f4f4, [s * 0.073 + 0.006, 0.004, 0.0015], 0.0028);
  }
  // Snout, whisker pads, a glossy nose and a chin.
  ball(bits, FUR, [0, -0.006, -0.148], 0.058, [0.85, 0.85, 1.15]);
  ball(toon, LIGHT, [0, -0.056, -0.15], 0.072, [1.15, 0.76, 1.05]);
  for (const s of [-1, 1]) ball(bits, LIGHT, [s * 0.03, -0.064, -0.192], 0.036, [1.05, 0.85, 0.9]);
  ball(toon, 0x14131a, [0, -0.034, -0.229], 0.029, [1.2, 0.86, 0.95]);
  ball(bits, 0xa8a4c0, [0.01, -0.022, -0.255], 0.0068);
  ball(toon, LIGHT, [0, -0.118, -0.128], 0.044, [1.2, 0.7, 1]);
  ball(real, 0x14131a, [0, -0.073, -0.232], 0.021, [1.25, 0.86, 0.85]); // the real nose
  // A little forelock, and the stripe down the brow.
  for (const [x, a, h] of [[0, 0, 0.074], [-0.026, 0.5, 0.056], [0.026, -0.5, 0.056]]) {
    cone(bits, FUR, [x, 0.166, -0.05], 0.022, h).rotation.set(-0.55, 0, a);
  }
  ball(bits, DARK, [0, 0.084, -0.155], 0.018, [0.6, 1.8, 0.75]).rotation.x = -0.55;
  head.userData.mouth = ball(head, 0x3a1218, [0, -0.099, -0.2], 0.028, [1.3, 0.15, 0.6]);
  head.userData.mouth.userData.keep = true;
  head.userData.mouth.userData.real = { position: [0, -0.108, -0.19], scale: [0.8, 1, 0.8] };
  head.userData.eyes = eyes;
  madeOf(eyes, {}, 'eye');
  for (const c of eyes.children) c.children.forEach((m) => { m.userData.surface = 'eye'; });
  madeOf(head, { 0xd98ba6: 'skin', 0xf4f2ee: 'hair', 0xd8d6d0: 'silk', 0x14131a: 'wet', 0xa8a4c0: 'wet', 0x3a1218: 'wet' }, 'furFace');
  return head;
}

// A quick blink every few seconds, out of step with everyone else.
export const blink = (eyes, time, seed) => { eyes.scale.y = (time + seed * 1.7) % 3.6 < 0.13 ? 0.12 : 1; };

export function striped(parent, segments, radius) {
  const tail = group(parent);
  const links = [];
  for (let i = 0; i < segments; i++) {
    const link = ball(tail, i % 2 ? DARK : FUR, [0, 0, 0], radius * (1 - i * 0.05), [1, 1, 1.35]);
    link.userData.keep = true;
    link.userData.surface = 'furLong';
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
    case 'shades': {
      // Cartoon blocks; for realism, dark glass in a thin gold frame.
      const toon = variant(head, 'toon');
      const real = variant(head, 'real', false);
      for (const s of [-1, 1]) {
        box(toon, 0x14101c, [s * 0.07, 0.028, -0.232], [0.102, 0.058, 0.016]);
        box(toon, 0x8fd8ff, [s * 0.086, 0.044, -0.243], [0.028, 0.01, 0.004]);
        box(toon, 0x14101c, [s * 0.13, 0.036, -0.18], [0.012, 0.012, 0.11]).rotation.y = -s * 0.5;
        ball(real, 0x07060a, [s * 0.066, 0.024, -0.196], 0.036, [1.2, 0.82, 0.2]).userData.surface = 'eye';
        part(real, HOOP, 0xd9b45b, [s * 0.066, 0.024, -0.199], [0.044, 0.031, 0.044]);
        box(real, 0xd9b45b, [s * 0.128, 0.032, -0.158], [0.005, 0.005, 0.1]).rotation.y = -s * 0.55;
      }
      box(toon, 0x14101c, [0, 0.046, -0.234], [0.05, 0.012, 0.012]);
      box(real, 0xd9b45b, [0, 0.034, -0.203], [0.05, 0.005, 0.005]);
      break;
    }
    case 'bow':
      for (const s of [-1, 1]) cone(body, 0xe63956, [s * 0.052, 0.33, -0.345], 0.046, 0.095).rotation.z = s * Math.PI / 2;
      ball(body, 0x9b1f36, [0, 0.33, -0.35], 0.023);
      break;
    case 'cap':
      ball(head, 0x2f7fd6, [0, 0.12, 0.01], 0.138, [1, 0.64, 1]);
      box(head, 0x1b4f9c, [0, 0.12, 0.175], [0.15, 0.022, 0.13]).rotation.x = -0.15;
      ball(head, gold, [0, 0.207, 0.01], 0.016);
      break;
    case 'chain':
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        ball(body, gold, [Math.sin(a) * 0.128, 0.315 - Math.max(0, Math.cos(a)) * 0.078, -0.19 - Math.cos(a) * 0.128], 0.018);
      }
      tube(body, gold, [0, 0.185, -0.335], 0.048, 0.016).rotation.x = Math.PI / 2;
      ball(body, 0xffe98a, [0, 0.185, -0.346], 0.02, [1, 1, 0.4]);
      break;
    case 'flowers':
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const at = [Math.sin(a) * 0.125, 0.15 + Math.cos(a) * 0.012, Math.cos(a) * 0.115];
        const color = [0xff5d8f, 0xffd23f, 0x9d7bff, 0xffffff][i % 4];
        for (let k = 0; k < 4; k++) ball(head, color, [at[0] + Math.sin(k * 1.57) * 0.02, at[1], at[2] + Math.cos(k * 1.57) * 0.02], 0.018, [1, 0.6, 1]);
        ball(head, 0xffa62b, [at[0], at[1] + 0.01, at[2]], 0.012);
      }
      break;
    case 'wings':
      for (const s of [-1, 1]) {
        ball(body, 0xe8f6ff, [s * 0.2, 0.48, 0.1], 0.14, [0.9, 1.15, 0.12]).rotation.set(0.35, s * 0.5, -s * 0.6);
        ball(body, 0xc9e8ff, [s * 0.17, 0.33, 0.14], 0.09, [0.9, 1, 0.12]).rotation.set(0.35, s * 0.5, -s * 1.2);
        ball(body, 0xffffff, [s * 0.23, 0.53, 0.085], 0.06, [0.8, 1.2, 0.12]).rotation.set(0.35, s * 0.5, -s * 0.6);
      }
      break;
    case 'halo': {
      const halo = ring(head, gold, [0, 0.31, 0.02], 0.11);
      halo.material = flat(0xffe98a);
      break;
    }
    case 'royal':
      turn(head, gold, [0, 0.14, 0], [[0.082, 0], [0.086, 0.02], [0.082, 0.05]], { soft: false });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cone(head, gold, [Math.sin(a) * 0.075, 0.215, Math.cos(a) * 0.075], 0.022, 0.06);
        ball(head, gold, [Math.sin(a) * 0.075, 0.248, Math.cos(a) * 0.075], 0.01);
      }
      ball(head, 0xe63956, [0, 0.168, -0.087], 0.018);
      break;
    case 'wizard':
      turn(head, 0x4a2a8a, [0, 0.13, 0.01], [[0.001, 0], [0.175, 0.004], [0.18, 0.016], [0.11, 0.024], [0.001, 0.024]], { soft: false });
      cone(head, 0x6a3fc0, [0, 0.31, 0.03], 0.11, 0.34).rotation.x = 0.16;
      for (const [x, y, z] of [[0.05, 0.22, -0.07], [-0.04, 0.33, -0.03], [0.02, 0.4, 0.05]]) ball(head, gold, [x, y, z], 0.016);
      ring(head, gold, [0.072, 0.028, -0.228], 0.05, false);
      for (const [x, y, r] of [[0, -0.16, 0.075], [-0.05, -0.13, 0.05], [0.05, -0.13, 0.05]]) cone(head, 0xe4e2dc, [x, y - r, -0.14], r * 0.9, r * 2.4).rotation.x = Math.PI + 0.25;
      break;
    default:
  }
}

const BARREL = [[0.001, -0.25], [0.085, -0.236], [0.135, -0.19], [0.162, -0.1], [0.17, 0.02], [0.186, 0.14], [0.17, 0.235], [0.115, 0.29], [0.001, 0.31]];

export function makeRaccoon(color, flair = '') {
  const root = new THREE.Group();
  const body = group(root);
  // One smooth barrel from chest to rump, with a darker back and pale front.
  const barrel = turn(body, FUR, [0, 0.252, 0], BARREL, { squash: 0.95, around: 28 });
  barrel.rotation.x = Math.PI / 2;
  barrel.scale.x = 1.07;
  barrel.userData.round = 0.17;
  const coat = detail(body);
  ball(coat, SADDLE, [0, 0.37, 0.055], 0.11, [1.1, 0.52, 1.85]);
  ball(coat, LIGHT, [0, 0.19, -0.07], 0.135, [1.02, 0.8, 1.3]);
  ball(coat, LIGHT, [0, 0.272, -0.2], 0.084, [1.2, 1.05, 0.78]); // a fluffy chest
  for (const [x, y, a] of [[-0.058, 0.226, 0.5], [0, 0.208, 0], [0.058, 0.226, -0.5]]) {
    cone(coat, LIGHT, [x, y, -0.244], 0.028, 0.085).rotation.set(-2.65, 0, a);
  }
  for (const s of [-1, 1]) ball(coat, FUR, [s * 0.137, 0.228, 0.15], 0.084, [0.7, 1.08, 1.15]); // haunches
  madeOf(body, {}, 'fur');
  const head = raccoonHead(body);
  head.position.set(0, 0.445, -0.235);
  head.scale.setScalar(1.12);
  wear(body, head, flair);
  // A neckerchief in the player's colour, knotted.
  const scarf = ring(body, color, [0, 0.34, -0.2], 0.12);
  scarf.rotation.x = Math.PI / 2 - 0.5;
  cone(body, color, [0.056, 0.262, -0.302], 0.036, 0.12).rotation.set(0.35, 0, Math.PI - 0.25);
  ball(body, color, [0.046, 0.314, -0.298], 0.03);
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => {
    const hip = group(root, sx * 0.12, 0.18, sz * 0.17);
    ball(hip, DARK, [0, -0.08, 0], 0.05, [1, 1.9, 1]);
    ball(hip, DARK, [0, -0.165, -0.026], 0.05, [1.05, 0.64, 1.3]);
    for (const t of [-1, 0, 1]) ball(hip, 0x3d3c49, [t * 0.027, -0.173, -0.086 + Math.abs(t) * 0.01], 0.018, [1, 0.8, 1.2]);
    return hip;
  });
  const tail = striped(body, 8, 0.084);
  tail.position.set(0, 0.28, 0.27);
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
    curlTail(tail, time, 1, 0.056);
  };
  curlTail(tail, 0, 1, 0.056);
  madeOf(root, { [DARK]: 'furShort', 0x3d3c49: 'leather', 0x14101c: 'glossy' }, 'cloth');
  root.userData.capsule = [[0, 0.25, -0.16], [0, 0.25, 0.2], 0.17];
  return bake(root, { ink: 'bold', rim: true, ao: true });
}

// ------------------------------------------------------------------ the guy
const COAT = 0xb8935a;
const TROUSER = 0x3b3f52;
const GLOVE = 0x4d4858;

function makeHat(neck, id) {
  const g = group(neck, 0, 0.19, 0.01);
  const brim = (color, r) => turn(g, color, [0, 0, 0], [[0.001, 0], [r - 0.03, 0.002], [r, 0.022], [r - 0.014, 0.034], [r - 0.07, 0.02], [0.001, 0.024]], { soft: false, around: 40 });
  switch (id) {
    case 'tophat':
      brim(0x17171c, 0.31);
      turn(g, 0x17171c, [0, 0.01, 0], [[0.188, 0], [0.176, 0.2], [0.194, 0.39], [0.18, 0.405], [0.001, 0.41]], { soft: false });
      turn(g, 0xc0293c, [0, 0.03, 0], [[0.192, 0], [0.188, 0.065]], { soft: false });
      break;
    case 'cone':
      box(g, 0xff7b25, [0, 0.02, 0], [0.46, 0.04, 0.46]);
      turn(g, 0xff7b25, [0, 0.03, 0], [[0.18, 0], [0.035, 0.5], [0.001, 0.52]], { soft: false });
      turn(g, 0xffffff, [0, 0.19, 0], [[0.138, 0], [0.114, 0.08]], { soft: false });
      break;
    case 'crown':
      turn(g, 0xffc93c, [0, 0.01, 0], [[0.196, 0], [0.206, 0.025], [0.192, 0.12]], { soft: false });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        cone(g, 0xffc93c, [Math.cos(a) * 0.182, 0.18, Math.sin(a) * 0.182], 0.045, 0.12);
        ball(g, 0xfff2a8, [Math.cos(a) * 0.182, 0.242, Math.sin(a) * 0.182], 0.017);
        ball(g, i % 2 ? 0xe63956 : 0x37a7ff, [Math.cos(a) * 0.203, 0.07, Math.sin(a) * 0.203], 0.024, [1, 1.3, 1]);
      }
      break;
    case 'chef':
      turn(g, 0xf4f4f8, [0, 0.01, 0], [[0.186, 0], [0.178, 0.2]], { soft: false });
      ball(g, 0xf4f4f8, [0, 0.27, 0], 0.2, [1.15, 0.78, 1.15]);
      for (let i = 0; i < 6; i++) ball(g, 0xf4f4f8, [Math.cos(i * 1.05) * 0.15, 0.27, Math.sin(i * 1.05) * 0.15], 0.11);
      break;
    case 'santa':
      for (let i = 0; i < 18; i++) ball(g, 0xf4f4f8, [Math.cos(i * 0.35) * 0.21, 0.035, Math.sin(i * 0.35) * 0.21], 0.05);
      cone(g, 0xc0293c, [0.02, 0.24, 0.03], 0.21, 0.4).rotation.set(0.35, 0, -0.3);
      ball(g, 0xf4f4f8, [0.11, 0.4, 0.12], 0.068);
      break;
    case 'propeller': {
      ball(g, 0x37a7ff, [0, 0, 0], 0.22, [1, 0.65, 1]);
      for (let i = 0; i < 4; i++) ball(g, i % 2 ? 0xffc62e : 0xff4d6d, [Math.cos(i * 1.57) * 0.11, 0.08, Math.sin(i * 1.57) * 0.11], 0.075, [1, 0.62, 1]);
      tube(g, 0xffc62e, [0, 0.18, 0], 0.018, 0.1);
      const rotor = group(g, 0, 0.24, 0);
      for (const s of [-1, 1]) ball(rotor, s > 0 ? 0xff4d6d : 0x7be04a, [s * 0.13, 0, 0], 0.13, [1, 0.07, 0.3]);
      ball(rotor, 0xffc62e, [0, 0.01, 0], 0.026);
      g.userData.rotor = rotor;
      break;
    }
    case 'plunger':
      turn(g, 0xc0392b, [0, 0, 0], [[0.19, 0], [0.175, 0.07], [0.09, 0.13], [0.04, 0.17], [0.001, 0.175]]);
      tube(g, 0xd9b45b, [0, 0.37, 0], 0.028, 0.42);
      ball(g, 0xd9b45b, [0, 0.58, 0], 0.028);
      break;
    default: // the classic fedora, dented
      brim(0x4b3b2e, 0.34);
      turn(g, 0x4b3b2e, [0, 0.015, 0], [[0.196, 0], [0.19, 0.08], [0.172, 0.17], [0.125, 0.212], [0.06, 0.19], [0.001, 0.182]], { around: 40 });
      turn(g, 0x1c1c22, [0, 0.03, 0], [[0.2, 0], [0.197, 0.055]], { soft: false, around: 40 });
  }
  return g;
}

export function makeGuy(style = {}) {
  const fabric = style.coat ?? COAT;
  const lapel = tint(fabric, 0.72);
  const root = new THREE.Group();
  const lower = group(root);
  const legs = [-1, 1].map((s) => {
    const hip = group(lower, s * 0.15, 0.62, 0);
    const small = detail(hip);
    ball(small, TROUSER, [0, -0.03, 0], 0.116);
    limb(hip, TROUSER, [0, -0.25, 0], 0.118, 0.47);
    ring(small, 0x30333f, [0, -0.47, 0], 0.09);
    ball(hip, 0x2a1c14, [0, -0.545, -0.05], 0.115, [1.02, 0.66, 1.65]);
    ball(small, 0x3a281c, [0, -0.548, -0.172], 0.08, [1.25, 0.7, 1]);
    ball(small, 0x140e0a, [0, -0.602, -0.06], 0.12, [1.04, 0.2, 1.72]); // sole
    for (const z of [-0.075, -0.112]) box(small, 0xd9cfb8, [0, -0.468, z], [0.09, 0.01, 0.012]);
    return hip;
  });

  const torso = group(root, 0, 0.52, 0); // pivots at the hips
  const coat = new THREE.Group();
  torso.add(coat);
  const profile = [[0.47, -0.12], [0.462, 0.02], [0.418, 0.18], [0.352, 0.42], [0.33, 0.62], [0.35, 0.8], [0.398, 0.93], [0.402, 1], [0.356, 1.07], [0.25, 1.135], [0.15, 1.18]];
  // How wide the coat is at a height, for pinning things to it.
  const radius = (y) => {
    const i = Math.max(1, profile.findIndex(([, at]) => at >= y));
    const [r0, y0] = profile[i - 1];
    const [r1, y1] = profile[i];
    return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  };
  const front = (x, y, out = 0.006) => -Math.sqrt(Math.max(0, radius(y) ** 2 - x * x)) - out;
  turn(coat, fabric, [0, 0, 0], profile, { around: 36 });
  const trimmings = detail(coat);
  for (const s of [-1, 1]) {
    box(trimmings, lapel, [s * 0.29, 1.108, 0.01], [0.13, 0.022, 0.1]).rotation.z = -s * 0.5;
    ball(trimmings, 0xffd86b, [s * 0.25, 1.14, 0.01], 0.015);
    // Pocket flaps with a button each.
    box(trimmings, lapel, [s * 0.19, 0.27, front(0.19, 0.27, 0.01)], [0.17, 0.052, 0.03]).rotation.y = -s * 0.55;
    ball(trimmings, DARK, [s * 0.19, 0.265, front(0.19, 0.265, 0.026)], 0.016);
    // Lapels, collar and the shirt points showing.
    box(coat, lapel, [s * 0.13, 0.98, -0.362], [0.14, 0.3, 0.04]).rotation.set(-0.15, s * 0.3, s * 0.45);
    box(trimmings, tint(fabric, 0.86), [s * 0.17, 1.16, -0.1], [0.2, 0.14, 0.05]).rotation.set(0.5, s * 0.7, s * 0.3);
    box(trimmings, 0xf4efe6, [s * 0.052, 1.125, front(0.052, 1.125)], [0.085, 0.06, 0.02]).rotation.set(0.45, -s * 0.3, s * 0.6);
    for (const y of [0.11, 0.27, 0.66, 0.8]) {
      ball(trimmings, DARK, [s * 0.066, y, front(0.066, y, 0.004)], 0.026, [1, 1, 0.55]);
      ball(trimmings, 0x77748a, [s * 0.066, y, front(0.066, y, 0.019)], 0.006);
    }
  }
  // Belt and buckle.
  turn(coat, lapel, [0, 0.435, 0], [[radius(0.435) + 0.012, 0], [radius(0.47) + 0.018, 0.035], [radius(0.505) + 0.012, 0.07]], { soft: false, around: 36 });
  box(coat, 0xffd86b, [0, 0.47, front(0, 0.47, 0.028)], [0.125, 0.098, 0.022]);
  box(trimmings, lapel, [0, 0.47, front(0, 0.47, 0.042)], [0.064, 0.05, 0.01]);
  // Tie, its knot, and a pocket square.
  box(coat, 0xc0293c, [0, 0.93, front(0, 0.93, 0.004)], [0.062, 0.24, 0.022]);
  ball(trimmings, 0x9b1f36, [0, 1.068, front(0, 1.068, 0.022)], 0.036, [1.1, 0.85, 0.7]);
  box(trimmings, 0xf4efe6, [-0.19, 0.83, front(0.19, 0.83, 0.008)], [0.07, 0.035, 0.014]).rotation.y = 0.55;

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
  const peek = { legs: peeker(0.05, -0.475), arms: peeker(0.66, -0.36) };

  // The "face": a raccoon in a hat, glasses and a moustache.
  const neck = group(torso, 0, 1.3, -0.02);
  tube(neck, FUR, [0, -0.13, 0.02], 0.11, 0.13);
  const head = raccoonHead(neck);
  head.scale.setScalar(1.45);
  // Cartoon goggles and handlebars; for realism, fine wire rims and a
  // moustache that sits under the nose instead of over it.
  const toon = variant(neck, 'toon');
  const real = variant(neck, 'real', false);
  for (const s of [-1, 1]) {
    ring(toon, 0x1c1c22, [s * 0.098, 0.036, -0.315], 0.064, false);
    box(toon, 0x1c1c22, [s * 0.19, 0.04, -0.23], [0.012, 0.012, 0.17]).rotation.y = -s * 0.42;
    // A handlebar moustache.
    ball(toon, 0x4a2c17, [s * 0.03, -0.092, -0.335], 0.034, [1.35, 0.72, 0.8]);
    cone(toon, 0x4a2c17, [s * 0.098, -0.096, -0.318], 0.032, 0.13).rotation.z = -s * (Math.PI / 2 - 0.3);
    part(real, HOOP, 0xb8935a, [s * 0.106, 0.03, -0.248], [0.046, 0.046, 0.046]);
    box(real, 0xb8935a, [s * 0.17, 0.036, -0.185], [0.005, 0.005, 0.14]).rotation.y = -s * 0.5;
    ball(real, 0x4a2c17, [s * 0.024, -0.143, -0.318], 0.02, [1.45, 0.62, 0.8]);
    cone(real, 0x4a2c17, [s * 0.066, -0.143, -0.306], 0.016, 0.085).rotation.z = -s * (Math.PI / 2 - 0.35);
  }
  box(toon, 0x1c1c22, [0, 0.05, -0.318], [0.07, 0.012, 0.012]);
  box(real, 0xb8935a, [0, 0.042, -0.25], [0.122, 0.005, 0.005]);
  const hat = makeHat(neck, style.hat);

  const arms = {};
  for (const side of ['left', 'right']) {
    const inward = side === 'left' ? 1 : -1;
    const piece = (geometry, color) => {
      const m = new THREE.Mesh(geometry, mat(color));
      m.userData.keep = true;
      m.castShadow = true;
      outline(m, 'bold');
      root.add(m);
      return m;
    };
    const shoulder = piece(PEBBLE, fabric);
    shoulder.scale.setScalar(0.092);
    const upper = piece(TUBE, fabric);
    const elbow = piece(PEBBLE, fabric);
    elbow.scale.setScalar(0.07);
    const fore = piece(TUBE, fabric);
    const cuff = piece(TUBE, lapel);
    const paw = new THREE.Group();
    ball(paw, GLOVE, [0, 0, 0], 0.088, [1.05, 0.78, 1.08]);
    for (const i of [-1.5, -0.5, 0.5, 1.5]) ball(paw, GLOVE, [i * 0.04, -0.006, -0.098], 0.027, [1, 0.95, 1.75]);
    ball(paw, GLOVE, [inward * 0.086, -0.008, -0.034], 0.031, [1, 1, 1.6]).rotation.y = inward * 0.6;
    ball(detail(paw), 0x625c70, [0, -0.052, -0.022], 0.048, [1.15, 0.38, 1.05]);
    // Shaded on its own: it has not been put at the end of an arm yet.
    madeOf(paw, {}, 'leather');
    bake(paw, { ink: 'bold', rim: true, ao: true });
    root.add(paw);
    arms[side] = { shoulder, upper, elbow, fore, cuff, paw };
  }

  const tail = striped(root, 8, 0.11);
  tail.position.set(0.05, 0.42, 0.4);

  root.userData = { torso, neck, head, coat, lower, legs, arms, tail, peek, hat, capsule: [[0, 0.3, 0], [0, 1.55, 0], 0.34] };
  madeOf(root, {
    [FUR]: 'fur', 0x2a1c14: 'leather', 0x3a281c: 'leather', 0x140e0a: 'leather', 0x1c1c22: 'glossy', 0x4a2c17: 'hair',
    0xc0293c: 'silk', 0x9b1f36: 'silk', 0xffffff: 'eye', 0x111111: 'eye',
  }, 'cloth');
  return bake(root, { ink: 'bold', rim: true, ao: true });
}

const shoulderV = new THREE.Vector3();
const handV = new THREE.Vector3();
const elbowV = new THREE.Vector3();
const wristV = new THREE.Vector3();
const cuffV = new THREE.Vector3();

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
    // A soft elbow that sags and bows outward, straightening as the arm reaches.
    const slack = Math.max(0.15, Math.min(1, 1.3 - shoulderV.distanceTo(handV)));
    elbowV.lerpVectors(shoulderV, handV, 0.5);
    elbowV.y -= 0.14 * slack;
    elbowV.x += (side === 'left' ? -0.11 : 0.11) * slack;
    wristV.lerpVectors(handV, elbowV, 0.18);
    cuffV.lerpVectors(handV, elbowV, 0.46);
    arm.shoulder.position.copy(shoulderV);
    arm.elbow.position.copy(elbowV);
    stretch(arm.upper, shoulderV, elbowV, 0.072);
    stretch(arm.fore, elbowV, wristV, 0.063);
    stretch(arm.cuff, cuffV, wristV, 0.077);
    arm.paw.position.copy(handV);
    arm.paw.quaternion.copy(arm.fore.quaternion);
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
  const lapel = tint(fabric, 0.72);
  ball(g, fabric, [0, 0.1, 0], 0.5, [1.1, 0.26, 0.9]);
  ball(g, fabric, [0.3, 0.17, 0.12], 0.25, [1.2, 0.55, 1]);
  ball(g, lapel, [-0.25, 0.17, -0.1], 0.22, [1.3, 0.5, 0.8]);
  ball(g, tint(fabric, 0.86), [-0.14, 0.14, 0.24], 0.2, [1.4, 0.46, 0.8]);
  ball(g, tint(fabric, 0.93), [0.12, 0.21, -0.05], 0.16, [1.2, 0.5, 1]);
  for (const [x, z, a] of [[-0.5, 0.25, 0], [0.52, -0.25, 0.8]]) {
    tube(g, fabric, [x, 0.07, z], 0.09, 0.5).rotation.set(0, a, Math.PI / 2);
    tube(g, lapel, [x + Math.cos(a) * 0.23 * Math.sign(x), 0.07, z - Math.sin(a) * 0.23 * Math.sign(x)], 0.098, 0.07).rotation.set(0, a, Math.PI / 2);
  }
  for (const [x, z] of [[0.05, 0.3], [0.2, 0.28]]) ball(g, DARK, [x, 0.22, z], 0.028, [1, 0.5, 1]);
  const hat = group(g, 0.1, 0.22, -0.3);
  hat.rotation.x = 0.25;
  turn(hat, 0x4b3b2e, [0, 0, 0], [[0.001, 0], [0.27, 0.002], [0.3, 0.022], [0.28, 0.034], [0.2, 0.02], [0.001, 0.024]], { soft: false, around: 40 });
  turn(hat, 0x4b3b2e, [0, 0.015, 0], [[0.176, 0], [0.17, 0.07], [0.152, 0.15], [0.11, 0.19], [0.05, 0.17], [0.001, 0.163]]);
  turn(hat, 0x1c1c22, [0, 0.028, 0], [[0.18, 0], [0.177, 0.048]], { soft: false });
  madeOf(g, { 0x1c1c22: 'silk' }, 'cloth');
  g.userData.capsule = [[-0.25, 0.12, 0], [0.25, 0.12, 0], 0.3];
  return bake(g, { ink: 'bold', rim: true, ao: true });
}

// ------------------------------------------------------------------ guests
const SKIN = [0xf2c9a0, 0xdaa06d, 0xb9764b, 0x8d5a3b, 0xf6d7bd];
const OUTFIT = [0x2e3a59, 0x7b2d43, 0x2f6b5a, 0x6a4c93, 0x1f1f27, 0xa8552f, 0x356d8c, 0x8c8c2f];
const HAIR = [0x2a1a10, 0xd9b45b, 0x8b8b90, 0x6b3015, 0xf0f0f0];
const TROUSERS = [0x23232b, 0x2b2f45, 0x3a2f2a];
const IRIS = [0x4a2c17, 0x2f6b8f, 0x3f7a4a];

const HOSTS = { mansion: 0x9b2f8f, museum: 0x7a6a3f, cruise: 0x1b2f5c, casino: 0x6b1fa0 };

// The outline of a head from the chin up.
const FACE = [[0.001, -0.215], [0.095, -0.205], [0.172, -0.168], [0.214, -0.108], [0.232, -0.02], [0.238, 0.062], [0.224, 0.15], [0.176, 0.222], [0.096, 0.262], [0.001, 0.274]];

export function makeNpc(kind, look, venue = 'mansion', name = '') {
  const root = new THREE.Group();
  const skin = SKIN[look % SKIN.length];
  const boss = kind === 'host' ? venue : '';
  const control = kind === 'control';
  const outfit = control ? 0x6f7a3a : kind === 'guard' ? 0x1e2a4a : boss ? HOSTS[venue] : kind === 'waiter' ? 0xf1efe8 : OUTFIT[look % OUTFIT.length];
  const trim = tint(outfit, 0.72);
  const gown = boss === 'mansion' || (kind === 'guest' && look % 2 === 1);
  const big = kind === 'guard' ? 1.2 : control ? 1.15 : 1;
  const trousers = control ? 0x4a5026 : kind === 'guard' ? 0x141c33 : TROUSERS[look % TROUSERS.length];
  const body = group(root);
  const legs = [-1, 1].map((s) => {
    const hip = group(body, s * 0.12 * big, 0.62, 0);
    const small = detail(hip);
    if (gown) limb(hip, skin, [0, -0.29, 0], 0.07, 0.56);
    else {
      ball(small, trousers, [0, -0.02, 0], 0.09 * big);
      limb(hip, trousers, [0, -0.28, 0], 0.092 * big, 0.54);
    }
    ball(hip, 0x17131a, [0, -0.569, -0.045], 0.078, [1.08, 0.66, 1.6]);
    ball(small, 0x08070a, [0, -0.603, -0.045], 0.084, [1.1, 0.24, 1.62]); // sole
    return hip;
  });

  // The torso, shoulders and all, a little flatter front to back than wide.
  const shape = [[0.19, 0.67], [0.212, 0.76], [0.188, 0.9], [0.215, 1.06], [0.256, 1.18], [0.266, 1.245], [0.22, 1.315], [0.12, 1.37], [0.001, 1.385]].map(([r, y]) => [r * big, y]);
  turn(body, outfit, [0, 0, 0], shape, { squash: 0.8, around: 36 });
  tube(body, skin, [0, 1.41, 0], 0.076, 0.12);
  // How far forward the chest is at a height.
  const chest = (y) => -(y > 1.3 ? 0.176 : y > 1.1 ? 0.207 : y > 1 ? 0.182 : 0.158) * big;
  const small = detail(body);

  if (gown) {
    turn(body, outfit, [0, 0, 0], [[0.43, 0.2], [0.405, 0.3], [0.33, 0.52], [0.25, 0.8], [0.19, 1.0]], { around: 40 });
    turn(body, tint(outfit, 1.3), [0, 0.195, 0], [[0.44, 0], [0.418, 0.055]], { soft: false, around: 40 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      limb(small, trim, [Math.sin(a) * 0.318, 0.52, Math.cos(a) * 0.318], 0.022, 0.6).rotation.set(-Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29);
    }
    turn(body, tint(outfit, 1.3), [0, 0.89, 0], [[0.222, 0], [0.218, 0.06]], { soft: false, squash: 0.86 });
    ring(body, 0xffd86b, [0, 1.335, -0.04], 0.1).rotation.x = Math.PI / 2 - 0.45;
    ball(small, 0x49b6ff, [0, 1.245, -0.21], 0.024, [1, 1.3, 0.7]);
  } else {
    ball(small, trousers, [0, 0.685, 0], 0.19 * big, [1.05, 0.5, 0.85]);
    turn(body, 0x2a1c14, [0, 0.715, 0], [[0.208 * big, 0], [0.208 * big, 0.055]], { soft: false, squash: 0.84 });
    box(body, 0xffd86b, [0, 0.742, -0.178 * big], [0.062, 0.05, 0.014]);
  }

  const formal = !control && kind !== 'guard' && !gown;
  if (formal) {
    box(body, 0xffffff, [0, 1.19, chest(1.19) - 0.004], [0.1, 0.23, 0.028]).rotation.x = -0.1;
    for (const s of [-1, 1]) {
      box(small, 0xffffff, [s * 0.048, 1.325, -0.165], [0.075, 0.048, 0.022]).rotation.set(0.5, -s * 0.35, s * 0.5);
      box(body, kind === 'waiter' ? 0x1b1b20 : trim, [s * 0.09, 1.17, chest(1.17) - 0.008], [0.058, 0.25, 0.024]).rotation.set(-0.1, s * 0.28, s * 0.28);
    }
    if (look % 3 === 1 || kind === 'waiter') {
      for (const s of [-1, 1]) cone(body, 0x17131a, [s * 0.04, 1.3, -0.19], 0.032, 0.07).rotation.z = s * Math.PI / 2;
      ball(small, 0x17131a, [0, 1.3, -0.205], 0.018);
    } else {
      box(body, 0xc0293c, [0, 1.165, chest(1.165) - 0.02], [0.046, 0.21, 0.016]).rotation.x = -0.1;
      ball(small, 0x9b1f36, [0, 1.28, -0.208], 0.026, [1.1, 0.9, 0.7]);
    }
    for (const y of [0.85, 0.96]) ball(small, 0x17131a, [0, y, chest(y) - 0.002], 0.018, [1, 1, 0.6]);
    if (kind === 'waiter') {
      turn(body, 0x1b1b20, [0, 0, 0], [[0.205, 0.74], [0.198, 0.9], [0.224, 1.07]], { soft: false, squash: 0.85 });
    } else {
      box(small, 0xf4efe6, [-0.12, 1.16, chest(1.16)], [0.05, 0.022, 0.016]);
    }
  } else if (!gown) {
    for (const y of [0.86, 0.98, 1.1]) ball(small, 0xffd86b, [0, y, chest(y) - 0.004], 0.02, [1, 1, 0.6]);
    box(small, 0xffd86b, [-0.105 * big, 1.19, chest(1.19)], [0.06, 0.07, 0.016]);
    for (const s of [-1, 1]) {
      box(small, trim, [s * 0.11 * big, 1.09, chest(1.09) - 0.006], [0.085, 0.075, 0.02]);
      box(small, trim, [s * 0.2 * big, 1.33, 0], [0.11, 0.024, 0.09]).rotation.z = -s * 0.32;
    }
  }

  const head = group(body, 0, 1.64, 0);
  turn(head, skin, [0, 0, 0], FACE, { squash: 0.97, around: 36 }).userData.round = 0.22;
  const face = detail(head);
  const eyes = group(head, 0, 0.045, -0.215);
  eyes.userData.noInk = eyes.userData.noShade = true;
  const cartoon = variant(eyes, 'toon');
  const true_ = variant(eyes, 'real');
  const faceToon = variant(head, 'toon', false);
  const faceReal = variant(head, 'real', false);
  const toonBits = detail(faceToon);
  const realBits = detail(faceReal);
  for (const s of [-1, 1]) {
    ball(cartoon, 0xffffff, [s * 0.087, 0, 0], 0.054);
    ball(cartoon, IRIS[look % 3], [s * 0.084, -0.003, -0.037], 0.031);
    ball(cartoon, 0x15101c, [s * 0.083, -0.004, -0.058], 0.017);
    ball(cartoon, 0xffffff, [s * 0.083 + 0.012, 0.012, -0.073], 0.0085);
    ball(true_, 0xe9e0dc, [s * 0.08, 0, 0.014], 0.035);
    ball(true_, IRIS[look % 3], [s * 0.079, -0.002, -0.013], 0.019);
    ball(true_, 0x0a0608, [s * 0.079, -0.002, -0.029], 0.009);
    ball(toonBits, tint(skin, 0.9), [s * 0.087, 0.104, -0.222], 0.046, [1.15, 0.24, 0.7]); // lid
    ball(toonBits, 0xe8857a, [s * 0.142, -0.062, -0.174], 0.034, [1.2, 0.75, 0.3]);
    ball(realBits, tint(skin, 0.93), [s * 0.081, 0.074, -0.218], 0.042, [1.25, 0.36, 0.62]); // upper lid
    ball(realBits, tint(skin, 0.97), [s * 0.081, 0.012, -0.214], 0.036, [1.2, 0.26, 0.6]); // lower lid
    ball(head, skin, [s * 0.235, 0, 0.01], 0.056, [0.55, 1.1, 0.82]); // ear
    ball(face, tint(skin, 0.72), [s * 0.259, -0.002, 0.002], 0.027, [0.36, 1, 0.75]);
  }
  const brows = [-1, 1].map((s) => ball(head, 0x3a2416, [s * 0.09, 0.14, -0.226], 0.056, [1, 0.24, 0.36]));
  ball(toonBits, tint(skin, 0.95), [0, -0.03, -0.242], 0.041, [1.05, 1, 1]); // nose
  for (const s of [-1, 1]) ball(toonBits, tint(skin, 0.88), [s * 0.027, -0.042, -0.233], 0.022);
  ball(realBits, skin, [0, 0.004, -0.229], 0.024, [0.75, 2.1, 0.85]); // bridge
  ball(realBits, tint(skin, 0.96), [0, -0.042, -0.242], 0.027, [1.05, 0.85, 0.9]);
  for (const s of [-1, 1]) ball(realBits, tint(skin, 0.9), [s * 0.022, -0.048, -0.231], 0.017);
  ball(realBits, tint(skin, 0.86), [0, -0.1, -0.224], 0.026, [1.6, 0.34, 0.6]); // upper lip
  ball(realBits, tint(skin, 0.9), [0, -0.129, -0.219], 0.026, [1.45, 0.42, 0.6]); // lower lip
  const mouth = ball(head, 0x5a1d24, [0, -0.114, -0.226], 0.05, [1.3, 0.25, 0.5]);
  mouth.userData.keep = true;
  mouth.userData.real = { scale: [0.62, 1, 0.7] };
  head.userData.real = { scale: [0.83, 0.85, 0.83] };
  brows.forEach((b) => { b.userData.keep = true; b.userData.real = { scale: [0.82, 0.5, 0.7] }; });

  const hair = HAIR[look % HAIR.length];
  const lock = (color, pos, r, squash) => ball(head, color, pos, r, squash);
  const wisp = (color, pos, r, squash) => ball(face, color, pos, r, squash);
  if (control) {
    turn(head, 0x565f2c, [0, 0.14, 0], [[0.246, 0], [0.242, 0.08], [0.2, 0.135], [0.001, 0.15]], { around: 36 });
    box(head, 0x3c421e, [0, 0.162, -0.245], [0.3, 0.035, 0.18]);
    wisp(0xffc93c, [0, 0.23, -0.232], 0.045, [1, 1, 0.5]);
    for (const s of [-1, 1]) wisp(0x6b4a2a, [s * 0.07, -0.083, -0.25], 0.06, [1.5, 0.55, 0.7]).rotation.z = -s * 0.35;
    lock(0x6b4a2a, [0, 0.11, 0.07], 0.226, [1.04, 0.72, 0.96]);
    // A paw-print patch and a belt of pouches: official business.
    ball(small, 0xfdf6e3, [-0.11 * big, 1.12, -0.19 * big], 0.042, [1, 1, 0.4]);
    for (const [x, y] of [[-0.15, 1.18], [-0.11, 1.197], [-0.07, 1.18]]) ball(small, 0xfdf6e3, [x * big, y, -0.198 * big], 0.017, [1, 1, 0.5]);
    for (const [x, z] of [[-0.17, -0.11], [0.17, -0.11], [0.2, 0.02], [-0.2, 0.02]]) box(small, 0x3a2a1a, [x * big, 0.72, z * big], [0.075, 0.095, 0.06]);
  } else if (kind === 'guard') {
    turn(head, 0x17213d, [0, 0.13, 0], [[0.244, 0], [0.25, 0.1], [0.27, 0.15], [0.001, 0.175]], { soft: false, around: 36 });
    box(head, 0x0d1020, [0, 0.165, -0.248], [0.3, 0.035, 0.16]);
    wisp(0xffd86b, [0, 0.22, -0.248], 0.035, [1, 1, 0.45]);
    for (const s of [-1, 1]) wisp(0x2a1a10, [s * 0.062, -0.078, -0.248], 0.05, [1.55, 0.55, 0.7]).rotation.z = -s * 0.2;
  } else if (boss === 'mansion') {
    lock(0xd8d3e6, [0, 0.2, 0.05], 0.28, [1.02, 0.95, 0.9]);
    lock(0xd8d3e6, [0, 0.45, 0.06], 0.17);
    for (const s of [-1, 1]) {
      lock(0xd8d3e6, [s * 0.21, 0.02, 0.04], 0.095, [0.75, 1.5, 0.9]);
      wisp(0xffffff, [s * 0.265, -0.1, 0], 0.028); // earrings
    }
    wisp(0xffd86b, [0, 0.36, -0.14], 0.035, [1.4, 1, 0.6]);
    ring(body, 0xfdf6e3, [0, 1.35, -0.02], 0.16).rotation.x = Math.PI / 2 - 0.4;
  } else if (boss === 'museum') {
    lock(0x8b8b90, [0, 0.1, 0.07], 0.245, [1.05, 0.82, 0.95]);
    for (const s of [-1, 1]) {
      ring(head, 0x17171c, [s * 0.088, 0.045, -0.296], 0.07, false);
      lock(0x8b8b90, [s * 0.2, 0.08, -0.02], 0.09, [0.8, 1.1, 1]);
    }
    for (const s of [-1, 1]) cone(body, 0xc0293c, [s * 0.05, 1.31, -0.2], 0.042, 0.09).rotation.z = s * Math.PI / 2;
    ball(small, 0x9b1f36, [0, 1.31, -0.215], 0.022);
  } else if (boss === 'cruise') {
    lock(0xf0f0f0, [0, -0.17, -0.155], 0.115, [1.25, 1.05, 0.75]); // beard
    for (const [x, y] of [[-0.09, -0.12], [0.09, -0.12], [0, -0.23]]) wisp(0xf0f0f0, [x, y, -0.172], 0.078, [1.1, 1, 0.75]);
    for (const s of [-1, 1]) wisp(0xf0f0f0, [s * 0.055, -0.082, -0.255], 0.048, [1.4, 0.55, 0.6]);
    turn(head, 0xf4f4f8, [0, 0.17, 0], [[0.22, 0], [0.25, 0.09], [0.2, 0.13], [0.001, 0.14]], { around: 36 });
    turn(head, 0x1b2f5c, [0, 0.155, 0], [[0.234, 0], [0.234, 0.052]], { soft: false, around: 36 });
    box(head, 0x17171c, [0, 0.15, -0.245], [0.28, 0.03, 0.14]);
    wisp(0xffc93c, [0, 0.245, -0.232], 0.04, [1, 1, 0.5]);
  } else if (boss === 'casino') {
    lock(0x17171c, [0, 0.14, 0.03], 0.252, [1.03, 0.74, 1]);
    lock(0x17171c, [0, 0.3, -0.1], 0.13, [1.2, 0.8, 1.2]);
    for (const s of [-1, 1]) lock(0x17171c, [s * 0.215, 0.02, -0.06], 0.05, [0.5, 1.8, 1]);
    ring(body, 0xffc93c, [0, 1.22, -0.05], 0.2).rotation.x = Math.PI / 2 - 0.7;
    ball(head, 0x17171c, [0.085, 0.045, -0.292], 0.05, [1.2, 0.8, 0.25]);
  } else if (gown) {
    lock(hair, [0, 0.085, 0.058], 0.262, [1.06, 0.96, 1]);
    lock(hair, [0, 0.29, 0.085], 0.13, [1, 0.92, 1]); // bun
    for (const s of [-1, 1]) {
      lock(hair, [s * 0.215, -0.04, 0.02], 0.082, [0.7, 1.55, 0.95]);
      wisp(hair, [s * 0.095, 0.205, -0.17], 0.088, [1.3, 0.55, 0.8]).rotation.z = -s * 0.5;
    }
    ring(head, 0xffd86b, [0, 0.26, 0.06], 0.1);
  } else if (look % 4 === 0) {
    turn(head, 0x17171c, [0, 0.185, 0], [[0.001, 0], [0.27, 0.004], [0.28, 0.022], [0.2, 0.03], [0.001, 0.03]], { soft: false, around: 36 });
    turn(head, 0x17171c, [0, 0.2, 0], [[0.182, 0], [0.172, 0.18], [0.188, 0.34], [0.001, 0.35]], { soft: false, around: 36 });
    turn(head, 0x7b2d43, [0, 0.22, 0], [[0.186, 0], [0.182, 0.055]], { soft: false, around: 36 });
    for (const s of [-1, 1]) lock(hair, [s * 0.2, 0.04, 0.04], 0.09, [0.6, 1.3, 1.2]);
  } else {
    lock(hair, [0, 0.11, 0.045], 0.248, [1.04, 0.77, 0.99]);
    for (const [x, z, r] of [[-0.09, -0.135, 0.085], [0.02, -0.158, 0.095], [0.11, -0.125, 0.075]]) wisp(hair, [x, 0.2, z], r, [1.2, 0.62, 0.9]); // quiff
    for (const s of [-1, 1]) box(head, hair, [s * 0.226, 0.035, -0.055], [0.036, 0.12, 0.07]);
  }
  if (kind === 'guest' && !gown && look % 5 === 2) {
    for (const s of [-1, 1]) wisp(hair, [s * 0.05, -0.08, -0.252], 0.035, [1.6, 0.55, 0.7]).rotation.z = -s * 0.25;
  }
  if (kind === 'guest' && look % 3 === 0) ring(head, 0xffd86b, [0.085, 0.045, -0.292], 0.06, false);

  const arms = [-1, 1].map((s) => {
    const sh = group(body, s * 0.28 * big, 1.24, 0);
    const lower = gown ? skin : outfit;
    const joints = detail(sh);
    ball(joints, outfit, [0, -0.012, 0], 0.068 * big);
    limb(sh, outfit, [0, -0.135, 0], 0.07 * big, 0.27);
    ball(joints, lower, [0, -0.262, 0], 0.053 * big);
    limb(sh, lower, [0, -0.374, -0.015], 0.058 * big, 0.23).rotation.x = 0.13;
    if (!gown) turn(sh, 0xf4efe6, [0, -0.505, -0.03], [[0.05 * big, 0], [0.056 * big, 0.042]], { soft: false });
    ball(sh, skin, [0, -0.537, -0.034], 0.06, [0.85, 1.05, 0.78]);
    const fingers = detail(sh);
    for (const i of [-1, 0, 1]) ball(fingers, skin, [i * 0.025, -0.598, -0.04], 0.019, [1, 1.7, 1]);
    ball(sh, skin, [-s * 0.048, -0.546, -0.056], 0.022, [1, 1.55, 1]);
    return sh;
  });
  const broom = group(arms[1], 0, -0.54, 0);
  tube(broom, 0x8a6a3c, [0, 0, -0.45], 0.025, 1.3).rotation.x = Math.PI / 2;
  box(broom, 0x8a6a3c, [0, 0, -1.11], [0.36, 0.1, 0.08]);
  for (let i = 0; i < 11; i++) limb(broom, i % 2 ? 0xd9b45b : 0xc9a24b, [-0.15 + i * 0.03, 0, -1.25], 0.017, 0.24).rotation.x = Math.PI / 2;
  broom.visible = false;
  if (control) {
    // The long-handled net.
    const net = group(arms[1], 0, -0.54, 0);
    net.userData.net = true;
    tube(net, 0x8a6a3c, [0, 0, -0.55], 0.024, 1.15).rotation.x = Math.PI / 2;
    part(net, HOOP, 0xd5dae6, [0, 0, -1.4], [0.29, 0.29, 0.29]).rotation.x = Math.PI / 2;
    const bag = new THREE.Mesh(
      new THREE.ConeGeometry(0.29, 0.5, 18, 5, true),
      new THREE.MeshBasicMaterial({ color: 0xf4f0e6, wireframe: true, transparent: true, opacity: 0.75 }),
    );
    bag.position.set(0, -0.24, -1.4);
    bag.rotation.x = Math.PI;
    net.add(bag);
  }
  if (kind === 'waiter') {
    const tray = group(arms[0], 0, -0.56, -0.05);
    tray.userData.tray = true;
    tray.rotation.x = 1.35;
    turn(tray, 0xc9ccd6, [0, -0.012, 0], [[0.001, 0], [0.25, 0.002], [0.27, 0.028], [0.255, 0.032], [0.24, 0.016], [0.001, 0.016]], { soft: false, around: 36 });
    for (const [x, z] of [[-0.11, 0], [0.09, 0.08], [0.06, -0.11]]) {
      turn(tray, 0xbfe6f2, [x, 0.005, z], [[0.036, 0], [0.008, 0.012], [0.007, 0.06], [0.036, 0.085], [0.047, 0.15]], { soft: false, around: 20 });
      tube(tray, 0xff6b8a, [x, 0.125, z], 0.044, 0.04);
    }
  }

  const skins = Object.fromEntries([1, 0.97, 0.96, 0.95, 0.93, 0.9, 0.88, 0.86, 0.72].map((k) => [tint(skin, k), 'skin']));
  madeOf(eyes, {}, 'eye');
  eyes.traverse((m) => { if (m.isMesh) m.userData.surface = 'eye'; });
  madeOf(root, {
    ...skins, 0xe8857a: 'skin', [hair]: 'hair', 0x3a2416: 'hair', 0x6b4a2a: 'hair', 0x2a1a10: 'hair', 0xd8d3e6: 'hair', 0x8b8b90: 'hair', 0xf0f0f0: 'hair',
    0x5a1d24: 'wet', 0x17131a: 'leather', 0x08070a: 'leather', 0x2a1c14: 'leather', 0x3a2a1a: 'leather', 0x8a6a3c: 'wood',
  }, 'cloth');
  root.userData.capsule = [[0, 0.25, 0], [0, 1.62, 0], 0.23 * big];
  // Who plays this part in "ultra", and what they will need in their hands.
  root.userData.person = { id: personFor(kind, look, venue, name), kind };
  root.userData.props = { broom, net: arms[1].children.find((c) => c.userData.net), tray: arms[0].children.find((c) => c.userData.tray) };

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
  return bake(root, { ink: 'bold', rim: true, ao: true });
}

// ------------------------------------------------------------------ items
// What each piece of loot is mostly made of.
const LOOT_SURFACE = {
  shrimp: 'food', cupcake: 'food', cheese: 'food', turkey: 'food', cake: 'food', lobster: 'food',
  punch: 'glossy', spoon: 'metal', wallet: 'leather', watch: 'gold', candlestick: 'gold', goldduck: 'gold', trophy: 'gold',
  necklace: 'glossy', vase: 'glossy', plate: 'glossy', bottle: 'glossy', champagne: 'glossy', chair: 'wood', table: 'cloth',
  trashcan: 'metal', ball: 'glossy', mask: 'gold', coin: 'gold', scarab: 'glossy', idol: 'gold', statuette: 'stone', jar: 'glossy',
  skull: 'stone', captainhat: 'cloth', chips: 'glossy', goldbar: 'gold', crown: 'gold', bone: 'stone', duck: 'glossy', sandbag: 'cloth',
};

export function makeItem(type) {
  const g = new THREE.Group();
  const [w, h, d] = ITEMS[type].size;
  const y0 = -h / 2;
  const gold = 0xffc93c;
  const deep = 0xd99a1f;
  // A profile standing on the item's base.
  const stand = (color, points, options) => turn(g, color, [0, y0, 0], points, { soft: false, around: 24, ...options });
  const circle = (count, each) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      each(Math.sin(a), Math.cos(a), i, a);
    }
  };
  const bits = detail(g);
  switch (type) {
    case 'shrimp': {
      // A curled shrimp lying on its side.
      for (let i = 0; i < 9; i++) {
        const a = 0.2 + i * 0.47;
        ball(g, i % 2 ? 0xff8a70 : 0xffa48a, [Math.cos(a) * 0.07, -0.01, Math.sin(a) * 0.07], 0.048 - i * 0.0028, [1, 0.82, 1]);
      }
      for (const s of [-1, 1]) {
        ball(g, 0xff5b47, [-0.022 + s * 0.018, -0.012, -0.074], 0.028, [0.5, 0.3, 1.3]).rotation.y = -0.9 + s * 0.5;
        tube(g, 0xe85040, [0.098 + s * 0.012, 0, 0.055], 0.003, 0.11).rotation.set(1.2, 0, s * 0.3);
      }
      ball(bits, 0x17131a, [0.088, 0.022, 0.024], 0.01);
      break;
    }
    case 'cupcake':
      stand(0xb07a4a, [[0.001, 0], [0.056, 0], [0.066, 0.02], [0.082, 0.098], [0.001, 0.098]]);
      circle(16, (s, c) => limb(bits, 0x8f5f36, [s * 0.072, y0 + 0.05, c * 0.072], 0.008, 0.096).rotation.set(c * 0.2, 0, -s * 0.2));
      ball(g, 0xff9ecb, [0, 0.012, 0], 0.086, [1, 0.44, 1]);
      ball(g, 0xffb2d6, [0.006, 0.042, 0], 0.064, [1, 0.52, 1]);
      ball(g, 0xff9ecb, [0, 0.07, 0.004], 0.04, [1, 0.66, 1]);
      ball(g, 0xd9143a, [0, 0.1, 0], 0.025);
      tube(g, 0x3f7a2a, [0.012, 0.128, 0], 0.003, 0.04).rotation.z = -0.5;
      for (let i = 0; i < 10; i++) ball(bits, [0x37a7ff, 0xffd23f, 0x7be04a][i % 3], [Math.sin(i * 2.4) * 0.062, 0.036 + (i % 3) * 0.012, Math.cos(i * 2.4) * 0.062], 0.008);
      break;
    case 'cheese':
      stand(0xffd23f, [[0.001, 0], [w / 2 - 0.012, 0], [w / 2, 0.018], [w / 2, h - 0.018], [w / 2 - 0.012, h], [0.001, h]], { around: 26 });
      for (const [x, z, r] of [[0.08, 0.04, 0.038], [-0.1, -0.06, 0.046], [0.01, -0.12, 0.028], [-0.05, 0.1, 0.022]]) ball(g, 0xe0a91f, [x, h / 2, z], r, [1, 0.22, 1]);
      for (const [a, y, r] of [[0.4, 0.02, 0.03], [2.2, -0.03, 0.04], [4.1, 0.01, 0.026], [5.3, -0.04, 0.02]]) ball(g, 0xe0a91f, [Math.sin(a) * w * 0.49, y, Math.cos(a) * w * 0.49], r);
      break;
    case 'turkey':
      stand(0xe8e4da, [[0.001, 0], [0.25, 0.004], [0.31, 0.042], [0.29, 0.048], [0.24, 0.022], [0.001, 0.02]], { squash: 0.74, around: 26 });
      ball(g, 0xb8652b, [0, 0, 0], 0.168, [1.35, 0.88, 1]);
      ball(g, 0xc97a3a, [-0.02, 0.06, 0], 0.11, [1.4, 0.62, 1.05]);
      for (const s of [-1, 1]) {
        ball(g, 0xa5541f, [0.17, -0.008, s * 0.12], 0.082, [1.35, 0.8, 0.8]).rotation.y = -s * 0.25;
        limb(g, 0xa5541f, [0.25, 0.012, s * 0.128], 0.034, 0.09).rotation.z = -1.25;
        tube(g, 0xfaf3e0, [0.31, 0.032, s * 0.132], 0.016, 0.065).rotation.z = -1.25;
        ball(g, 0xfaf3e0, [0.342, 0.044, s * 0.132], 0.023);
        ball(g, 0x9a4a1a, [-0.13, -0.02, s * 0.13], 0.062, [1.25, 0.72, 0.62]);
      }
      for (let i = 0; i < 9; i++) ball(bits, i % 3 ? 0x4f8a3a : 0xd9443a, [Math.sin(i * 2.4) * 0.25, y0 + 0.048, Math.cos(i * 2.4) * 0.17], 0.024, [1.2, 0.7, 1.2]);
      break;
    case 'cake': {
      const tier = (y, r, tall, color) => turn(g, color, [0, y0 + y, 0], [[0.001, 0], [r, 0], [r, tall - 0.03], [r - 0.012, tall - 0.006], [r - 0.036, tall], [0.001, tall]], { soft: false, around: 26 });
      tier(0, 0.28, 0.18, 0xfff0f5);
      tier(0.18, 0.2, 0.14, 0xff9ecb);
      tier(0.32, 0.12, 0.09, 0xfff0f5);
      for (const [y, r, n, color] of [[0.172, 0.272, 22, 0xff9ecb], [0.312, 0.192, 16, 0xfff0f5]]) {
        circle(n, (s, c, i) => ball(bits, color, [s * r, y0 + y - 0.016 - (i % 3) * 0.008, c * r], 0.02, [1, 1.8, 1]));
      }
      circle(14, (s, c) => ball(bits, 0xff9ecb, [s * 0.268, y0 + 0.016, c * 0.268], 0.024));
      circle(6, (s, c) => ball(g, 0xd9143a, [s * 0.078, y0 + 0.424, c * 0.078], 0.021));
      ball(g, 0xd9143a, [0, y0 + 0.448, 0], 0.045);
      break;
    }
    case 'punch':
      stand(0xbfe6f2, [[0.001, 0], [0.058, 0], [0.056, 0.012], [0.013, 0.02], [0.012, 0.075], [0.05, 0.1], [0.07, 0.15], [0.073, 0.214]]);
      tube(g, 0xe63956, [0, y0 + 0.158, 0], 0.064, 0.072);
      ball(g, 0xffa62b, [0.056, y0 + 0.212, 0], 0.032, [0.28, 1, 1]);
      tube(g, 0xffffff, [-0.025, y0 + 0.212, 0.012], 0.006, 0.13).rotation.z = 0.35;
      break;
    case 'spoon':
      limb(g, 0xd5dae6, [-0.045, 0, 0], 0.015, 0.17).rotation.z = -Math.PI / 2;
      ball(g, 0xd5dae6, [-0.135, 0, 0], 0.024, [1.2, 0.5, 1.1]);
      ball(g, 0xd5dae6, [0.085, 0.004, 0], 0.05, [1.25, 0.36, 0.9]);
      ball(g, 0xaab2c4, [0.085, 0.015, 0], 0.035, [1.25, 0.2, 0.9]);
      break;
    case 'wallet':
      box(g, 0x6b3b1f, [0, 0, 0], [w, h, d]);
      box(g, 0x57301a, [0, h / 2 + 0.002, 0.045], [w - 0.024, 0.01, 0.07]);
      box(g, 0x7fd68a, [0.05, h / 2 + 0.004, -0.022], [0.14, 0.012, 0.09]);
      box(g, 0x5fb86a, [0.03, h / 2 + 0.014, -0.024], [0.14, 0.005, 0.08]).rotation.y = 0.22;
      ball(g, gold, [-0.062, h / 2 + 0.01, 0.045], 0.014);
      break;
    case 'watch':
      stand(gold, [[0.001, 0], [0.076, 0], [0.09, 0.018], [0.09, h - 0.016], [0.076, h], [0.066, h - 0.008], [0.001, h - 0.008]]);
      tube(g, 0xfdfbf0, [0, h / 2 - 0.006, 0], 0.066, 0.006);
      circle(12, (s, c) => ball(bits, 0x2a2333, [s * 0.052, h / 2 - 0.002, c * 0.052], 0.004));
      box(bits, 0x222222, [0.016, h / 2 + 0.002, 0], [0.04, 0.004, 0.008]);
      box(bits, 0x222222, [0, h / 2 + 0.002, -0.022], [0.007, 0.004, 0.052]);
      ball(g, gold, [-0.094, 0, 0], 0.016);
      for (let i = 0; i < 2; i++) ring(g, gold, [-0.116 - i * 0.024, 0, i * 0.008], 0.014, i % 2 === 0);
      break;
    case 'candlestick':
      stand(gold, [[0.001, 0], [0.1, 0], [0.096, 0.028], [0.042, 0.05], [0.022, 0.1], [0.046, 0.15], [0.02, 0.19], [0.018, 0.3], [0.036, 0.33], [0.058, 0.36], [0.05, 0.374], [0.001, 0.37]], { soft: true });
      turn(g, 0xfdf6e3, [0, y0 + 0.37, 0], [[0.028, 0], [0.027, 0.088], [0.018, 0.1], [0.001, 0.098]], { soft: false });
      ball(g, 0xfdf6e3, [0.025, y0 + 0.445, 0], 0.012, [0.8, 2, 0.8]); // a drip of wax
      ball(g, 0xffa62b, [0, y0 + 0.5, 0], 0.024, [0.85, 1.6, 0.85]);
      ball(g, 0xfff2a8, [0, y0 + 0.49, -0.006], 0.015, [0.8, 1.4, 0.8]);
      break;
    case 'goldduck':
    case 'duck': {
      const body = type === 'duck' ? 0xffd23f : gold;
      const wing = type === 'duck' ? 0xf2bb26 : deep;
      const k = type === 'duck' ? 0.84 : 1;
      ball(g, body, [0, -0.038 * k, 0.02 * k], 0.128 * k, [1, 0.86, 1.28]);
      ball(g, body, [0, 0.085 * k, -0.07 * k], 0.086 * k);
      cone(g, body, [0, 0.012 * k, 0.178 * k], 0.06 * k, 0.11 * k).rotation.x = 1.0;
      for (const s of [-1, 1]) {
        ball(g, wing, [s * 0.108 * k, -0.03 * k, 0.035 * k], 0.072 * k, [0.34, 0.8, 1.3]);
        ball(bits, 0x17171c, [s * 0.045 * k, 0.115 * k, -0.14 * k], 0.014 * k);
        ball(bits, 0xffffff, [s * 0.048 * k, 0.121 * k, -0.151 * k], 0.005 * k);
      }
      ball(g, 0xff7b25, [0, 0.07 * k, -0.158 * k], 0.036 * k, [1.1, 0.46, 1.3]);
      ball(g, 0xd9601a, [0, 0.053 * k, -0.15 * k], 0.028 * k, [1, 0.36, 1.1]);
      if (type === 'goldduck') stand(0x3a2a1a, [[0.001, 0], [0.11, 0], [0.11, 0.015], [0.09, 0.03], [0.001, 0.03]]);
      break;
    }
    case 'trophy':
      box(g, 0x3a2a1a, [0, y0 + 0.05, 0], [0.22, 0.1, 0.22]);
      box(g, gold, [0, y0 + 0.05, -0.112], [0.12, 0.045, 0.008]);
      turn(g, gold, [0, y0 + 0.1, 0], [[0.064, 0], [0.026, 0.03], [0.02, 0.085], [0.046, 0.115], [0.11, 0.155], [0.14, 0.245], [0.152, 0.34], [0.14, 0.346], [0.128, 0.33], [0.11, 0.25], [0.001, 0.2]], { soft: false, around: 24 });
      for (const s of [-1, 1]) ring(g, gold, [s * 0.15, 0.1, 0], 0.056, false);
      ball(g, 0xf4f4f8, [0, y0 + 0.43, 0], 0.052);
      break;
    case 'necklace':
      circle(28, (s, c, i, a) => ball(g, i % 2 ? 0xfdf6ee : 0xf0e6d8, [c * 0.112, Math.sin(a * 2) * 0.006, s * 0.112], 0.018));
      ring(g, gold, [0, 0.006, 0.138], 0.036);
      ball(g, 0x49b6ff, [0, 0.012, 0.138], 0.03, [1, 0.82, 1]);
      ball(g, 0xffffff, [0.01, 0.033, 0.13], 0.006);
      break;
    case 'diamond':
    case 'gem': {
      // A real cut stone: flat facets on purpose.
      const r = type === 'diamond' ? 0.13 : 0.112;
      const cut = new THREE.LatheGeometry([[0.001, -r], [r, 0.012], [r * 0.64, r * 0.52], [0.001, r * 0.54]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
      const stone = new THREE.Mesh(cut, new THREE.MeshPhongMaterial(type === 'diamond'
        ? { color: 0x9ff3ff, emissive: 0x2a8fb5, specular: 0xffffff, shininess: 140, flatShading: true }
        : { color: 0xff3b5c, emissive: 0x6b0f22, specular: 0xffc0c8, shininess: 140, flatShading: true }));
      stone.castShadow = true;
      outline(stone);
      g.add(stone);
      break;
    }
    case 'vase':
      stand(0x2f7fd6, [[0.001, 0], [0.1, 0], [0.108, 0.02], [0.163, 0.13], [0.17, 0.21], [0.138, 0.32], [0.07, 0.4], [0.06, 0.46], [0.088, 0.524], [0.098, 0.55], [0.08, 0.546], [0.001, 0.47]], { soft: true, around: 24 });
      turn(g, 0xfdf6e3, [0, y0 + 0.185, 0], [[0.174, 0], [0.173, 0.045]], { soft: false, around: 24 });
      turn(g, gold, [0, y0 + 0.535, 0], [[0.1, 0], [0.102, 0.014]], { soft: false, around: 24 });
      circle(7, (s, c) => ball(bits, 0xfdf6e3, [s * 0.152, y0 + 0.29, c * 0.152], 0.022, [1, 1.4, 1]));
      break;
    case 'plate':
      stand(0xfdfbf4, [[0.001, 0], [0.1, 0], [w / 2, 0.034], [w / 2 - 0.008, 0.05], [0.1, 0.018], [0.001, 0.016]], { around: 26 });
      turn(g, 0x49b6ff, [0, y0 + 0.002, 0], [[w / 2 - 0.04, 0.032], [w / 2 - 0.012, 0.046]], { soft: false, around: 26 });
      break;
    case 'bottle':
    case 'champagne': {
      const glass = type === 'bottle' ? 0x2d8a4e : 0x1f5c33;
      stand(glass, [[0.001, 0], [0.066, 0], [0.072, 0.016], [0.072, 0.23], [0.056, 0.28], [0.028, 0.315], [0.025, 0.38], [0.031, 0.386], [0.029, 0.4], [0.001, 0.4]]);
      turn(g, 0xfdf6e3, [0, y0 + 0.075, 0], [[0.074, 0], [0.074, 0.11]], { soft: false });
      turn(g, type === 'bottle' ? 0xc0293c : gold, [0, y0 + 0.11, 0], [[0.0756, 0], [0.0756, 0.036]], { soft: false });
      if (type === 'bottle') tube(g, gold, [0, y0 + 0.4, 0], 0.03, 0.02);
      else {
        turn(g, gold, [0, y0 + 0.33, 0], [[0.03, 0], [0.03, 0.05], [0.036, 0.075], [0.03, 0.095], [0.001, 0.1]], { soft: false });
      }
      break;
    }
    case 'chair':
      box(g, 0x7a4a2a, [0, 0, 0], [0.5, 0.075, 0.5]);
      ball(g, 0xb03a48, [0, 0.038, -0.012], 0.205, [1.04, 0.2, 1.02]);
      for (const x of [-0.215, 0.215]) limb(g, 0x5a3418, [x, 0.23, 0.222], 0.028, 0.44);
      box(g, 0x7a4a2a, [0, 0.39, 0.222], [0.46, 0.1, 0.045]);
      box(g, 0x7a4a2a, [0, 0.19, 0.222], [0.44, 0.05, 0.035]);
      for (const x of [-0.1, 0, 0.1]) tube(g, 0x5a3418, [x, 0.27, 0.222], 0.016, 0.15);
      for (const x of [-0.2, 0.2]) {
        for (const z of [-0.2, 0.2]) turn(g, 0x5a3418, [x, y0, z], [[0.018, 0], [0.025, 0.04], [0.018, 0.08], [0.031, 0.3], [0.033, 0.43]], { around: 14 });
        tube(g, 0x5a3418, [x, -0.27, 0], 0.012, 0.4).rotation.x = Math.PI / 2;
      }
      break;
    case 'table':
      turn(g, 0xf4efe6, [0, h / 2 - 0.07, 0], [[0.001, 0], [w / 2 - 0.012, 0], [w / 2, 0.014], [w / 2, 0.056], [w / 2 - 0.014, 0.07], [0.001, 0.07]], { soft: false, around: 28 });
      turn(g, 0xf4efe6, [0, h / 2 - 0.17, 0], [[w / 2 + 0.008, 0], [w / 2 + 0.002, 0.11]], { soft: false, around: 28 });
      circle(14, (s, c) => ball(g, 0xe4ddd0, [s * (w / 2), h / 2 - 0.14, c * (w / 2)], 0.028, [0.8, 2.2, 0.8]));
      stand(0x3a2a1a, [[0.001, 0], [0.26, 0], [0.25, 0.03], [0.075, 0.062], [0.042, 0.14], [0.07, 0.22], [0.038, 0.33], [0.034, 0.7], [0.062, 0.78], [0.1, 0.885], [0.001, 0.89]], { soft: true });
      break;
    case 'trashcan':
      stand(0x7d8594, [[0.001, 0], [0.25, 0], [0.262, 0.02], [0.282, 0.72], [0.298, 0.74], [0.001, 0.74]], { around: 24 });
      circle(18, (s, c) => tube(g, 0x6a7180, [s * 0.268, y0 + 0.37, c * 0.268], 0.012, 0.66).rotation.set(c * 0.028, 0, -s * 0.028));
      turn(g, 0x9aa2b1, [0, y0 + 0.74, 0], [[0.312, 0], [0.31, 0.022], [0.25, 0.062], [0.11, 0.094], [0.001, 0.1]], { around: 24 });
      ring(g, 0x3a3f4a, [0, h / 2, 0], 0.05, false);
      break;
    case 'ball':
      ball(g, 0xff5d8f, [0, 0, 0], w / 2);
      ring(g, 0xfdf6e3, [0, 0, 0], w / 2 - 0.02).scale.z = 0.25;
      for (const y of [-1, 1]) ball(g, 0xffd23f, [0, y * (w / 2 - 0.022), 0], 0.07, [1, 0.3, 1]);
      break;
    case 'painting':
      box(g, 0xd9a93c, [0, 0, 0], [w, h, d * 0.7]);
      for (const [x, y, bw, bh] of [[0, h / 2 - 0.02, w, 0.04], [0, -h / 2 + 0.02, w, 0.04], [-w / 2 + 0.02, 0, 0.04, h], [w / 2 - 0.02, 0, 0.04, h]]) box(g, 0xe8c25a, [x, y, -0.03], [bw, bh, 0.03]);
      box(g, 0xf4efe6, [0, 0, -0.035], [w - 0.1, h - 0.1, 0.012]);
      ball(g, 0xe63956, [-0.1, 0.04, -0.045], 0.09, [1, 1, 0.12]);
      box(g, 0x37a7ff, [0.11, -0.05, -0.048], [0.16, 0.16, 0.008]).rotation.z = 0.5;
      tube(g, 0x17131a, [0.02, 0.06, -0.047], 0.006, 0.3).rotation.z = 1.1;
      ball(g, 0xffd23f, [0.13, 0.1, -0.046], 0.04, [1, 1, 0.15]);
      break;
    case 'mask':
      ball(g, gold, [0, 0, 0], 0.17, [0.9, 1.2, 0.45]);
      ball(g, 0xffd966, [0, -0.02, -0.03], 0.12, [0.9, 1.15, 0.5]);
      box(g, 0x1b4f9c, [0, 0.19, 0], [0.34, 0.07, 0.1]);
      for (let i = -3; i <= 3; i++) box(g, i % 2 ? gold : 0x1b4f9c, [i * 0.045, 0.245, 0], [0.04, 0.05, 0.08]);
      for (const s of [-1, 1]) {
        ball(g, 0x17171c, [s * 0.062, 0.042, -0.088], 0.03, [1.45, 0.62, 0.5]);
        ball(g, 0x1b4f9c, [s * 0.066, 0.078, -0.082], 0.028, [1.7, 0.36, 0.5]);
        ball(g, deep, [s * 0.16, -0.02, 0], 0.034);
      }
      ball(g, gold, [0, -0.01, -0.09], 0.022, [0.8, 1.9, 1]);
      ball(g, 0xb8652b, [0, -0.09, -0.082], 0.028, [1.7, 0.55, 0.7]);
      break;
    case 'coin':
      stand(0xc9973c, [[0.001, 0], [w / 2 - 0.006, 0], [w / 2, 0.01], [w / 2, h - 0.01], [w / 2 - 0.006, h], [w / 2 - 0.018, h - 0.008], [0.001, h - 0.008]]);
      ball(g, 0xe8b95a, [0, h / 2 - 0.006, 0], 0.036, [1, 0.22, 1]);
      circle(8, (s, c) => ball(bits, 0xe8b95a, [s * 0.052, h / 2 - 0.006, c * 0.052], 0.007, [1, 0.6, 1]));
      break;
    case 'scarab':
      ball(g, 0x1f9c8a, [0, 0, 0.02], 0.09, [1, 0.56, 1.25]);
      tube(g, gold, [0, 0.048, 0.035], 0.004, 0.17).rotation.x = Math.PI / 2;
      ball(g, 0x178575, [0, 0.004, -0.085], 0.048, [1.1, 0.7, 0.9]);
      ball(g, gold, [0, -0.002, -0.128], 0.026);
      for (const s of [-1, 1]) {
        for (const z of [-0.05, 0.02, 0.09]) limb(g, gold, [s * 0.098, -0.032, z], 0.011, 0.075).rotation.z = s * 1.2;
        ball(g, 0x17131a, [s * 0.016, 0.01, -0.148], 0.007);
      }
      break;
    case 'idol':
      stand(0xc9973c, [[0.001, 0], [0.135, 0], [0.135, 0.03], [0.115, 0.045], [0.12, 0.08], [0.001, 0.08]], { around: 8 });
      ball(g, gold, [0, -0.045, 0], 0.118, [1.05, 1.08, 0.9]);
      ball(bits, 0xffd966, [0, -0.06, -0.06], 0.07, [1, 1.1, 0.7]);
      ball(g, gold, [0, 0.105, 0], 0.096);
      for (const s of [-1, 1]) {
        ball(g, gold, [s * 0.092, 0.182, 0], 0.038);
        ball(bits, deep, [s * 0.092, 0.182, -0.022], 0.02);
        ball(bits, 0x17c964, [s * 0.036, 0.122, -0.088], 0.022);
        ball(bits, 0x0d5c30, [s * 0.036, 0.122, -0.108], 0.009);
        limb(g, gold, [s * 0.1, -0.05, -0.05], 0.03, 0.11).rotation.set(-0.7, 0, s * 0.4);
        ball(g, gold, [s * 0.07, -0.13, -0.075], 0.042, [1, 0.7, 1.3]);
      }
      ball(bits, deep, [0, 0.092, -0.094], 0.017);
      box(bits, 0x8a5a1c, [0, 0.064, -0.092], [0.07, 0.012, 0.012]);
      ball(g, 0xe63956, [0, -0.005, -0.112], 0.022);
      break;
    case 'statuette':
      box(g, 0x6b6f7a, [0, y0 + 0.03, 0], [0.22, 0.06, 0.22]);
      turn(g, 0xe8e6ee, [0, y0 + 0.06, 0], [[0.085, 0], [0.072, 0.09], [0.048, 0.22], [0.072, 0.31], [0.05, 0.35], [0.001, 0.36]], { around: 24 });
      ball(g, 0xe8e6ee, [0, 0.175, 0], 0.07);
      ring(g, 0xc9c6d4, [0, 0.205, 0], 0.066);
      ball(g, 0xe8e6ee, [0, 0.165, -0.068], 0.016);
      for (const s of [-1, 1]) limb(g, 0xe8e6ee, [s * 0.082, 0.035, 0], 0.022, 0.19).rotation.z = s * 0.45;
      break;
    case 'jar':
      stand(0xd9c48a, [[0.001, 0], [0.085, 0], [0.1, 0.03], [0.125, 0.16], [0.115, 0.24], [0.08, 0.29], [0.09, 0.3], [0.001, 0.3]], { soft: true });
      for (const [y, color] of [[0.085, 0x2f5d6b], [0.19, 0xa8552f]]) turn(g, color, [0, y0 + y, 0], [[0.122, 0], [0.126, 0.03]], { soft: false, around: 22 });
      ball(g, 0x3a2a1a, [0, 0.14, 0], 0.075, [1, 0.9, 1]);
      for (const s of [-1, 1]) cone(g, 0x3a2a1a, [s * 0.038, 0.205, 0], 0.022, 0.06).rotation.z = -s * 0.25;
      ball(g, 0x3a2a1a, [0, 0.125, -0.07], 0.022, [1, 0.8, 1.2]);
      break;
    case 'skull':
      ball(g, 0xece2c6, [0, 0.02, 0.1], 0.2, [1.1, 0.85, 1]);
      ball(g, 0xece2c6, [0, 0.005, -0.12], 0.14, [0.92, 0.72, 1.35]);
      ball(g, 0xd8cda8, [0, -0.13, -0.08], 0.12, [1, 0.32, 1.55]);
      for (const s of [-1, 1]) {
        ball(g, 0x17171c, [s * 0.14, 0.07, 0], 0.062);
        ball(bits, 0xece2c6, [s * 0.11, 0.108, -0.04], 0.052, [1.15, 0.45, 1]); // brow
        ball(g, 0x17171c, [s * 0.045, 0.06, -0.3], 0.022, [1, 0.8, 1.2]);
        for (let i = 0; i < 4; i++) cone(g, 0xfffbe8, [s * (0.105 - i * 0.012), -0.075, -0.04 - i * 0.07], 0.018, 0.065).rotation.x = Math.PI;
      }
      for (let i = -2; i <= 2; i++) cone(g, 0xfffbe8, [i * 0.038, -0.082, -0.3], 0.016, 0.058).rotation.x = Math.PI;
      break;
    case 'captainhat':
      turn(g, 0xf4f4f8, [0, -0.02, 0], [[0.16, 0], [0.19, 0.06], [0.165, 0.098], [0.001, 0.108]], { around: 24 });
      turn(g, 0x1b2f5c, [0, -0.065, 0], [[0.172, 0], [0.172, 0.05]], { soft: false, around: 24 });
      ball(g, 0x17171c, [0, -0.062, -0.15], 0.11, [1.15, 0.12, 0.75]);
      turn(g, gold, [0, -0.052, 0], [[0.176, 0], [0.176, 0.014]], { soft: false, around: 24 });
      ball(g, gold, [0, 0.025, -0.17], 0.036, [1, 1, 0.45]);
      for (const s of [-1, 1]) ball(g, gold, [s * 0.042, 0.02, -0.168], 0.024, [1.4, 0.45, 0.35]).rotation.z = s * 0.4;
      break;
    case 'chips': {
      const colors = [0xc0293c, 0x1b4f9c, 0x2a2a33, 0x2f8a3a, 0xc0293c];
      colors.forEach((color, i) => {
        const x = (i % 2) * 0.008;
        const y = y0 + 0.014 + i * 0.027;
        tube(g, color, [x, y, 0], 0.08, 0.024);
        circle(6, (s, c) => ball(bits, 0xfdf6e3, [x + s * 0.078, y, c * 0.078], 0.01, [1, 1.1, 1]));
      });
      ball(g, 0xfdf6e3, [0.008, y0 + 0.136, 0], 0.04, [1, 0.08, 1]);
      break;
    }
    case 'goldbar':
      box(g, deep, [0, y0 + h * 0.3, 0], [w, h * 0.6, d]);
      box(g, gold, [0, y0 + h * 0.72, 0], [w * 0.88, h * 0.56, d * 0.82]);
      box(g, 0xffd966, [0, y0 + h, 0], [w * 0.46, 0.008, d * 0.4]);
      break;
    case 'crown':
      turn(g, gold, [0, -0.095, 0], [[0.138, 0], [0.152, 0.02], [0.14, 0.04], [0.14, 0.1], [0.148, 0.115]], { soft: false, around: 24 });
      circle(6, (s, c, i) => {
        cone(g, gold, [s * 0.132, 0.072, c * 0.132], 0.036, 0.1);
        ball(g, 0xfff2a8, [s * 0.132, 0.126, c * 0.132], 0.015);
        ball(g, i % 2 ? 0xe63956 : 0x37a7ff, [s * 0.145, -0.04, c * 0.145], 0.022, [1, 1.3, 1]);
      });
      circle(14, (s, c) => ball(bits, 0xfdf6ee, [s * 0.15, -0.078, c * 0.15], 0.012));
      ball(g, 0x8e2d46, [0, -0.03, 0], 0.12, [1, 0.6, 1]);
      break;
    case 'lobster':
      ball(g, 0xd93a2b, [0, -0.01, -0.02], 0.085, [1.05, 0.72, 1.35]);
      for (let i = 0; i < 4; i++) ball(g, i % 2 ? 0xc62f22 : 0xd93a2b, [0, -0.014 - i * 0.004, 0.075 + i * 0.042], 0.066 - i * 0.008, [1.15, 0.6, 0.62]);
      for (const s of [-1, 1]) {
        ball(g, 0xe85040, [s * 0.035, -0.028, 0.245], 0.038, [1, 0.28, 1.1]).rotation.y = s * 0.5;
        limb(g, 0xd93a2b, [s * 0.085, -0.004, -0.09], 0.02, 0.12).rotation.set(Math.PI / 2, 0, s * 0.55);
        ball(g, 0xe85040, [s * 0.118, 0, -0.175], 0.06, [0.95, 0.62, 1.35]);
        cone(g, 0xe85040, [s * 0.092, 0, -0.245], 0.022, 0.085).rotation.x = -Math.PI / 2;
        cone(g, 0xc62f22, [s * 0.14, 0, -0.245], 0.026, 0.095).rotation.x = -Math.PI / 2;
        ball(g, 0x17171c, [s * 0.034, 0.05, -0.118], 0.018);
        tube(g, 0xe85040, [s * 0.07, 0.035, -0.19], 0.004, 0.17).rotation.set(1.45, 0, s * 0.45);
        for (const z of [-0.02, 0.035, 0.09]) limb(g, 0xb82f22, [s * 0.105, -0.044, z], 0.009, 0.1).rotation.z = s * 1.25;
      }
      break;
    case 'bone':
      tube(g, 0xece2c6, [0, 0, 0], 0.033, 0.46).rotation.z = Math.PI / 2;
      for (const x of [-0.262, 0.262]) {
        for (const z of [-0.036, 0.036]) ball(g, 0xece2c6, [x, 0, z], 0.05);
        ball(g, 0xece2c6, [x * 0.88, 0, 0], 0.046, [1.4, 1, 1.2]);
      }
      break;
    case 'sandbag':
      ball(g, 0xb59a6b, [0, -0.012, 0], 0.13, [1.18, 0.76, 0.92]);
      ball(g, 0xb59a6b, [0.135, 0.048, 0], 0.048, [1.2, 1, 1]);
      ring(g, 0x6b4a2a, [0.11, 0.034, 0], 0.044, false).rotation.set(0, Math.PI / 2, 0.6);
      for (let i = -3; i <= 3; i++) box(g, 0x7a6a48, [i * 0.035, 0.087 - Math.abs(i) * 0.008, 0], [0.008, 0.006, 0.05]);
      break;
    default:
      box(g, 0xff00ff, [0, 0, 0], [w, h, d]);
  }
  g.traverse((o) => { if (o.isMesh) o.geometry = forHand(o.geometry); });
  madeOf(g, {}, LOOT_SURFACE[type] || 'plain');
  g.userData.item = type; // the realistic graphics have their own
  return bake(g, { ao: true });
}

// ------------------------------------------------------------------ gadgets
export function makeGadget(type) {
  const g = new THREE.Group();
  if (type === 'banana') {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      ball(g, 0xffe135, [Math.cos(a) * 0.07, 0.035, Math.sin(a) * 0.07], 0.06, [1.3, 0.3, 0.62]).rotation.y = -a;
      ball(g, 0xfff2a8, [Math.cos(a) * 0.155, 0.018, Math.sin(a) * 0.155], 0.048, [1.5, 0.2, 0.52]).rotation.y = -a;
      ball(g, 0x8a7a1c, [Math.cos(a) * 0.224, 0.016, Math.sin(a) * 0.224], 0.012);
    }
    limb(g, 0x8a7a1c, [0, 0.078, 0], 0.024, 0.08).rotation.z = 0.25;
  } else if (type === 'mouse') {
    ball(g, 0x9a9aa6, [0, 0.085, 0.01], 0.1, [0.86, 0.8, 1.35]);
    ball(g, 0x9a9aa6, [0, 0.082, -0.115], 0.056, [1, 0.92, 1.15]);
    ball(g, 0xff9ecb, [0, 0.074, -0.182], 0.014);
    for (const s of [-1, 1]) {
      ball(g, 0x9a9aa6, [s * 0.062, 0.162, -0.078], 0.048, [1, 1, 0.3]);
      ball(g, 0xff9ecb, [s * 0.062, 0.162, -0.091], 0.032, [1, 1, 0.22]);
      ball(g, 0x17171c, [s * 0.034, 0.108, -0.145], 0.015);
      ball(g, 0x55556a, [s * 0.082, 0.028, -0.04], 0.032, [0.5, 1, 1]);
      ball(g, 0x55556a, [s * 0.085, 0.028, 0.08], 0.032, [0.5, 1, 1]);
      for (const k of [-1, 1]) tube(g, 0xf4f2ee, [s * 0.06, 0.074 + k * 0.008, -0.155], 0.0018, 0.09).rotation.z = Math.PI / 2 + s * k * 0.2;
    }
    for (let i = 0; i < 8; i++) ball(g, 0xff9ecb, [Math.sin(i * 0.8) * 0.02, 0.06 - i * 0.004, 0.15 + i * 0.026], 0.012 - i * 0.0008, [1, 1, 1.8]);
    const key = group(g, 0, 0.19, 0.03);
    tube(key, 0xd99a1f, [0, -0.02, 0], 0.01, 0.05);
    for (const s of [-1, 1]) ring(key, 0xffc93c, [s * 0.038, 0.012, 0], 0.032, false);
    g.userData.key = key;
  } else {
    const puff = new THREE.MeshBasicMaterial({ color: 0x8fbf3f, transparent: true, opacity: 0.22, depthWrite: false });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = 0.3 + (i % 5) * 0.45;
      part(g, PEBBLE, 0, [Math.cos(a) * r, 0.5 + (i % 3) * 0.45, Math.sin(a) * r], [0.7, 0.55, 0.7], puff);
    }
  }
  g.userData.gadget = type; // the realistic graphics have their own
  if (type === 'stink') return g;
  madeOf(g, {}, 'glossy');
  return bake(g, { ao: true });
}

export { flat };
