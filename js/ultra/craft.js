// Workshop tools for the realistic items: shapes with more to them than the
// cartoon's balls and boxes, painted per corner and welded into one mesh.
import * as THREE from '../../vendor/three.module.js';
import { painted } from './materials.js';
import { SURFACES, KIND } from './surfaces.js';

export const TAU = Math.PI * 2;
export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// What the corners are made of: [roughness, metalness, grain, fur].
export const MADE = {
  ...SURFACES,
  porcelain: [0.09, 0, KIND.glossy, 0],
  pearl: [0.16, 0.35, KIND.glossy, 0],
  silver: [0.18, 1, KIND.metal, 0],
  brass: [0.24, 1, KIND.metal, 0],
  wax: [0.42, 0, KIND.plain, 0],
  paper: [0.75, 0, KIND.plain, 0],
  velvet: [0.95, 0, KIND.cloth, 0],
  skinRoast: [0.27, 0, KIND.food, 0],
  icing: [0.5, 0, KIND.plain, 0],
  lacquer: [0.14, 0, KIND.glossy, 0],
  bone: [0.55, 0, KIND.stone, 0],
};

// ------------------------------------------------------------------ noise
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
export function noise(x, y, z) {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [fx, fy, fz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
  const mix = (a, b, t) => a + (b - a) * t;
  const at = (i, j, k) => hash(ix + i, iy + j, iz + k);
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), fx), mix(at(0, 1, 0), at(1, 1, 0), fx), fy),
    mix(mix(at(0, 0, 1), at(1, 0, 1), fx), mix(at(0, 1, 1), at(1, 1, 1), fx), fy), fz,
  );
}
export const fbm = (p, f) => 0.57 * noise(p.x * f, p.y * f, p.z * f) + 0.29 * noise(p.x * f * 2.1, p.y * f * 2.1, p.z * f * 2.1) + 0.14 * noise(p.x * f * 4.3, p.y * f * 4.3, p.z * f * 4.3);
export const clamp01 = (t) => Math.max(0, Math.min(1, t));
export const step = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const colors = new Map();
export const hex = (n) => {
  if (!colors.has(n)) colors.set(n, new THREE.Color(n));
  return colors.get(n);
};
const blended = new THREE.Color();
export const blend = (a, b, t) => blended.copy(hex(a)).lerp(hex(b), clamp01(t));

// ------------------------------------------------------------------ shapes
// Normals that agree where the surface meets itself.
function weld(g) {
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const sums = new Map();
  const keys = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    keys.push(key);
    if (!sums.has(key)) sums.set(key, new THREE.Vector3());
    sums.get(key).add(v.fromBufferAttribute(n, i));
  }
  keys.forEach((key, i) => {
    v.copy(sums.get(key)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  });
  return g;
}

// A turned profile of [radius, height] pairs; `shape(angle, y)` scales the
// radius for pleats, creases and dents.
export function lathe(points, { around = 48, shape = null } = {}) {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), around);
  if (shape) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = shape(Math.atan2(x, z), y);
      p.setXYZ(i, x * k, y, z * k);
    }
  }
  return weld(g);
}

// A lump moulded from a ball: `push(direction, point)` moves each corner.
export function blob(rx, ry, rz, push = null, detail = 40) {
  const g = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.75));
  const p = g.attributes.position;
  const d = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i);
    v.set(d.x * rx, d.y * ry, d.z * rz);
    push?.(d, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return weld(g);
}
export const ball = (r, detail = 16) => new THREE.SphereGeometry(r, detail, Math.max(6, Math.round(detail * 0.7)));

// A tube along a path whose thickness may vary; `lobes(angle)` shapes its
// cross section, `flat` squashes it top to bottom.
export function hose(points, radius, { along = 48, around = 12, lobes = null, flat = 1, closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : V(...p))), closed);
  const frames = curve.computeFrenetFrames(along, closed);
  const thick = typeof radius === 'function' ? radius : () => radius;
  const position = [];
  const index = [];
  const at = new THREE.Vector3();
  const out = new THREE.Vector3();
  const rows = along + 1;
  for (let i = 0; i < rows; i++) {
    const t = i / along;
    curve.getPointAt(t, at);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * TAU;
      const r = thick(t) * (lobes ? lobes(a, t) : 1);
      out.copy(frames.normals[i]).multiplyScalar(Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
      position.push(at.x + out.x, at.y + out.y * flat, at.z + out.z);
    }
  }
  const ring = around + 1;
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * ring + j;
      index.push(a, a + 1, a + ring + 1, a, a + ring + 1, a + ring);
    }
  }
  if (!closed) {
    for (const [row, way] of [[0, -1], [along, 1]]) {
      const centre = position.length / 3;
      curve.getPointAt(row / along, at);
      position.push(at.x, at.y, at.z);
      for (let j = 0; j < around; j++) {
        const a = row * ring + j;
        if (way < 0) index.push(centre, a + 1, a);
        else index.push(centre, a, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// A box with properly rounded edges.
export function pillow(w, h, d, r, cells = 8) {
  const g = new THREE.BoxGeometry(w, h, d, cells, cells, cells);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const core = V(w / 2 - r, h / 2 - r, d / 2 - r);
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Crowd the corners of the grid into the rounded part.
    for (const axis of ['x', 'y', 'z']) {
      const half = { x: w, y: h, z: d }[axis] / 2;
      const k = v[axis] / half;
      v[axis] = half * Math.sign(k) * Math.min(1, Math.abs(k) ** 0.45);
    }
    c.set(Math.max(-core.x, Math.min(core.x, v.x)), Math.max(-core.y, Math.min(core.y, v.y)), Math.max(-core.z, Math.min(core.z, v.z)));
    v.sub(c).setLength(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return weld(g);
}

// A flat outline given thickness, centred on z = 0.
export function slab(outline, depth, bevel = 0.003) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 16 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// A leaf, or a strip of peel: a surface laid along `path`, reaching `width(t)`
// to each side, its edges folded up by `cup`. `side(t)` says which way is
// across, `notch(t)` cuts splits into the margin, `lift` moves it off the path
// and `paint(t, v)` colours it (v runs from -1 to 1 across).
export function blade(path, width, { along = 16, across = 6, side = null, cup = 0, lift = 0, notch = null, paint }) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => (p.isVector3 ? p : V(...p))));
  const position = [];
  const color = [];
  const index = [];
  const at = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const aside = new THREE.Vector3();
  const up = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const t = i / along;
    curve.getPointAt(t, at);
    curve.getTangentAt(t, ahead);
    if (side) aside.copy(side(t));
    else aside.set(-ahead.z, 0, ahead.x);
    if (aside.lengthSq() < 1e-6) aside.set(1, 0, 0);
    aside.normalize();
    up.crossVectors(aside, ahead).normalize();
    const w = width(t);
    for (let j = 0; j <= across; j++) {
      const v = (j / across) * 2 - 1;
      let reach = v;
      if (notch && Math.abs(v) > 0.3) reach = Math.sign(v) * (0.3 + (Math.abs(v) - 0.3) * (1 - notch(t)));
      const rise = cup * reach * reach * w + lift;
      position.push(at.x + aside.x * reach * w + up.x * rise, at.y + aside.y * reach * w + up.y * rise, at.z + aside.z * reach * w + up.z * rise);
      const c = paint(t, v);
      const tone = typeof c === 'number' ? hex(c) : c;
      color.push(tone.r, tone.g, tone.b);
    }
  }
  const row = across + 1;
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * row + j;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// The inside of an open shell: the same surface seen from the other side.
export function inside(geometry) {
  const g = geometry.clone();
  const index = g.index.array;
  for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

// A cut stone: flat facets, each catching its own light and colour.
export function gem(r, tints, { depth = 0.86, crown = 0.34, table = 0.56, sides = 8, squash = 1 } = {}) {
  const ring = (count, radius, y, turn = 0) => Array.from({ length: count }, (_, i) => {
    const a = ((i + turn) / count) * TAU;
    return V(Math.sin(a) * radius, y, Math.cos(a) * radius * squash);
  });
  const top = ring(sides, r * table, r * crown);
  const star = ring(sides, r * (table + 1) * 0.52, r * crown * 0.66, 0.5);
  const girdle = ring(sides * 2, r, 0);
  const under = ring(sides, r * 0.52, -r * depth * 0.55, 0.5);
  const culet = V(0, -r * depth, 0);
  const faces = [];
  const centre = V(0, r * crown, 0);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [g0, g1, g2] = [girdle[i * 2], girdle[i * 2 + 1], girdle[(i * 2 + 2) % (sides * 2)]];
    faces.push([centre, top[i], top[j]], [top[i], star[i], top[j]], [top[j], star[i], g2], [top[i], g0, star[i]], [star[i], g0, g1], [star[i], g1, g2]);
    faces.push([g0, under[i], g1], [g1, under[i], g2], [g2, under[i], under[j]], [under[i], culet, under[j]], [g0, under[(i + sides - 1) % sides], under[i]]);
  }
  const position = [];
  const color = [];
  const mid = new THREE.Vector3();
  faces.forEach(([a, b, c], k) => {
    mid.copy(a).add(b).add(c).divideScalar(3);
    // Wind every facet outwards.
    const out = V().subVectors(b, a).cross(V().subVectors(c, a)).dot(mid) >= 0;
    const tri = out ? [a, b, c] : [a, c, b];
    const tint = hex(tints[(k * 7 + Math.floor(k / 3)) % tints.length]);
    for (const v of tri) {
      position.push(v.x, v.y, v.z);
      color.push(tint.r, tint.g, tint.b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ pictures
export function picture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------ assembly
const matrix = new THREE.Matrix4();
const quaternion = new THREE.Quaternion();
const euler = new THREE.Euler();
export function place(object, { at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] } = {}) {
  matrix.compose(V(...at), quaternion.setFromEuler(euler.set(...turn)), V(...size));
  return object.applyMatrix4(matrix);
}

// Collects painted shapes and welds them into one mesh.
export class Piece {
  // `material` draws the welded mesh (the usual painted one if not given).
  constructor(material = null) {
    this.material = material;
    this.parts = [];
    this.extras = [];
  }

  // `paint` is a colour, a function of (point, normal), or null to keep the
  // geometry's own. `made` names a surface.
  add(geometry, paint, made, where = {}) {
    const g = geometry.clone();
    place(g, where);
    this.parts.push({ g, paint, made: typeof made === 'string' ? MADE[made] : made });
    return this;
  }

  // Something with its own material (glass, a label, a flame).
  extra(geometry, material, where = {}) {
    const g = geometry.clone();
    place(g, where);
    const m = new THREE.Mesh(g, material);
    m.castShadow = !material.transparent;
    m.receiveShadow = true;
    this.extras.push(m);
    return this;
  }

  build() {
    const group = new THREE.Group();
    if (this.parts.length) {
      const position = [];
      const normal = [];
      const color = [];
      const surface = [];
      const index = [];
      const p = new THREE.Vector3();
      const n = new THREE.Vector3();
      let base = 0;
      for (const { g, paint, made } of this.parts) {
        const at = g.attributes.position;
        const own = g.attributes.color;
        for (let i = 0; i < at.count; i++) {
          p.fromBufferAttribute(at, i);
          n.fromBufferAttribute(g.attributes.normal, i).normalize();
          position.push(p.x, p.y, p.z);
          normal.push(n.x, n.y, n.z);
          surface.push(...made);
          if (paint === null) color.push(own.getX(i), own.getY(i), own.getZ(i));
          else {
            const c = typeof paint === 'function' ? paint(p, n) : paint;
            const tone = typeof c === 'number' ? hex(c) : c;
            color.push(tone.r, tone.g, tone.b);
          }
        }
        const count = g.index ? g.index.count : at.count;
        for (let i = 0; i < count; i++) index.push(base + (g.index ? g.index.getX(i) : i));
        base += at.count;
        g.dispose();
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      out.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 4));
      out.setIndex(index);
      const mesh = new THREE.Mesh(out, this.material || painted(false));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    for (const m of this.extras) group.add(m);
    return group;
  }
}
