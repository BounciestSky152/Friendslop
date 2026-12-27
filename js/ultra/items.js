// The realistic food, loot and table things of the "ultra" graphics. Each is
// built to the size of its cartoon twin, standing on y = -height / 2 with its
// front towards -z.
import * as THREE from '../../vendor/three.module.js';
import { ITEMS } from '../items.js';
import { Piece, V, TAU, hex, blend, noise, fbm, clamp01, step, lathe, blob, ball, hose, pillow, slab, inside, gem, picture, place } from './craft.js';
import { loadPerson, makePerson } from './people.js';

// ------------------------------------------------------------------ materials
const made = new Map();
const once = (key, make) => {
  if (!made.has(key)) made.set(key, make());
  return made.get(key);
};
const glass = (color, opacity) => once(`glass ${color} ${opacity}`, () => new THREE.MeshStandardMaterial({
  color, transparent: true, opacity, roughness: 0.03, envMapIntensity: 3.5, depthWrite: false, side: THREE.DoubleSide,
}));
const jewels = (glow) => once(`jewels ${glow}`, () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.03, flatShading: true, emissive: glow });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 glint = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
      float flash = fract(sin(dot(floor(glint * 3.2), vec3(12.99, 78.23, 37.72))) * 43758.5453);
      outgoingLight = outgoingLight * (0.45 + 1.1 * flash) + diffuseColor.rgb * (smoothstep(0.72, 1.0, flash) * 1.7 + 0.06);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'jewel';
  return m;
});
const printed = (map, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ map, roughness, metalness });
const flame = (r, g, b, k) => once(`flame ${k}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b).multiplyScalar(k) }));

// Several stones as one mesh.
function cluster(list) {
  const names = ['position', 'normal', 'color'];
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const all = [];
    for (const g of list) all.push(...g.attributes[name].array);
    out.setAttribute(name, new THREE.Float32BufferAttribute(all, 3));
  }
  return out;
}
const DIAMOND = [0xffffff, 0xcfe4ff, 0xf6fbff, 0xb9d4ff, 0xfff2df, 0xe9e2ff];
const RUBY = [0xd4002a, 0x8a0018, 0xff2d55, 0xa80026, 0xe8123c];
const SAPPHIRE = [0x1746c8, 0x0a2a86, 0x3b78ff, 0x1236a6];
const EMERALD = [0x0c8f55, 0x05603a, 0x2fd08a, 0x08764a];

// ------------------------------------------------------------------ pieces
const ring = (radius, tube, around = 40) => new THREE.TorusGeometry(radius, tube, 8, around);
const flat = [-Math.PI / 2, 0, 0]; // lay a standing outline on the table
const read = [-Math.PI / 2, 0, Math.PI]; // lay a picture flat, right way up from the front
const bar = (w, h, d, r = Math.min(w, h, d) * 0.3) => pillow(w, h, d, r, 4);
const disc = (r, thick) => lathe([[0.0005, -thick / 2], [r * 0.93, -thick / 2], [r, -thick / 4], [r, thick / 4], [r * 0.93, thick / 2], [0.0005, thick / 2]]);

// A slice of orange: pith, rind and bright segments.
function orange(p, r, where) {
  const g = new THREE.RingGeometry(0.001, r, 64, 8);
  const paint = (v) => {
    const at = v.clone().sub(V(...where.at));
    at.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(where.turn || [0, 0, 0]))).invert());
    const d = Math.hypot(at.x, at.y) / r;
    const a = Math.atan2(at.y, at.x);
    if (d > 0.9) return 0xf08a12;
    if (d > 0.8 || d < 0.1 || Math.abs(Math.sin(a * 5)) < 0.13) return 0xfbe6b8;
    return blend(0xf59a1c, 0xffc04a, fbm(v, 260));
  };
  p.add(g, paint, 'lacquer', where);
  p.add(inside(g), paint, 'lacquer', where);
}

function leaf(p, at, turn, size = 1, color = 0x2f6a24) {
  p.add(blob(0.012 * size, 0.0025 * size, 0.024 * size, (d, v) => { v.x *= 1 - 0.5 * Math.abs(d.z); v.y += Math.abs(v.x) * 0.3; }, 14), (v) => blend(color, 0x6aa53a, fbm(v, 140) - 0.3), 'leaf', { at, turn });
}

// A sugar rose: rings of curled petals round a bud.
function rose(p, at, size, color, turn = [0, 0, 0]) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn));
  const put = (geometry, local, spin) => {
    const g = geometry.clone();
    place(g, spin);
    place(g, { at: local });
    g.applyQuaternion(q);
    p.add(g, (v) => blend(color, 0xfff0f2, clamp01(v.distanceTo(V(...at)) / size - 0.25)), 'icing', { at });
  };
  put(ball(size * 0.22, 12), [0, size * 0.22, 0], {});
  for (let k = 0; k < 3; k++) {
    const count = 3 + k * 2;
    for (let j = 0; j < count; j++) {
      const a = (j / count) * TAU + k * 0.9;
      const out = size * (0.2 + 0.22 * k);
      const petal = blob(size * 0.34, size * 0.3, size * 0.07, (d, v) => { v.z += d.x * d.x * size * 0.14 - Math.max(0, d.y) * size * 0.05; }, 10);
      put(petal, [Math.sin(a) * out, size * (0.2 - 0.07 * k), Math.cos(a) * out], { turn: [0.25 + k * 0.33, a, 0] });
    }
  }
}

// ------------------------------------------------------------------ the list
const BUILD = {
  shrimp(p, y0) {
    const path = [];
    for (let i = 0; i <= 8; i++) {
      const a = 0.4 + (i / 8) * 4.2;
      const r = 0.06 - i * 0.0018;
      path.push(V(Math.cos(a) * r, y0 + 0.036 - i * 0.001, Math.sin(a) * r));
    }
    const skin = (v, n) => {
      const a = Math.atan2(v.z, v.x);
      const c = blend(0xf7a184, 0xe4603c, step(0.55, 0.95, Math.sin(a * 17)));
      return n.y < -0.25 ? c.lerp(hex(0xffe4d6), 0.6) : c.lerp(hex(0xffd2c0), fbm(v, 90) - 0.35);
    };
    p.add(hose(path, (t) => (0.034 - 0.025 * t) * (0.9 + 0.11 * Math.abs(Math.sin(t * 22))) * Math.min(1, 0.55 + t * 9), { along: 90, around: 20, flat: 0.9 }), skin, 'skinRoast');
    const end = path[8];
    const way = end.clone().sub(path[7]).normalize();
    const yaw = Math.atan2(way.x, way.z);
    for (const k of [-1, 0, 1]) {
      const a = yaw + k * 0.55;
      p.add(blob(0.011, 0.0028, 0.03, (d, v) => { v.x *= 0.45 + 0.55 * clamp01(d.z + 0.6); }, 16), 0xe4603c, 'skinRoast', { at: [end.x + Math.sin(a) * 0.024, end.y - 0.004, end.z + Math.cos(a) * 0.024], turn: [0, a, 0] });
    }
    const start = path[0];
    const back = start.clone().sub(path[1]).normalize();
    const side = V(-back.z, 0, back.x);
    p.add(hose([start, start.clone().addScaledVector(back, 0.04).add(V(0, 0.014, 0))], (t) => 0.007 * (1 - t) + 0.0006, { along: 8 }), 0xe4603c, 'skinRoast');
    for (const s of [-1, 1]) {
      const eye = start.clone().addScaledVector(back, 0.008).addScaledVector(side, s * 0.022).add(V(0, 0.014, 0));
      p.add(ball(0.0056, 12), 0x100a08, 'lacquer', { at: eye.toArray() });
      const tip = start.clone().addScaledVector(back, 0.05).addScaledVector(side, s * 0.05);
      p.add(hose([start, start.clone().addScaledVector(back, 0.04).add(V(0, 0.03, 0)), tip.setY(y0 + 0.008)], 0.0011, { along: 24, around: 6 }), 0xd9603c, 'skinRoast');
    }
    for (let i = 1; i <= 5; i++) {
      const a = 0.4 + (i / 14) * 4.2;
      const from = V(Math.cos(a) * 0.04, y0 + 0.03, Math.sin(a) * 0.04);
      p.add(hose([from, from.clone().multiplyScalar(0.62).setY(y0 + 0.018), from.clone().multiplyScalar(0.55).setY(y0 + 0.004)], 0.0022, { along: 10, around: 6 }), 0xf08a68, 'skinRoast');
    }
  },

  cupcake(p, y0) {
    p.add(lathe([[0.0005, y0], [0.056, y0], [0.061, y0 + 0.005], [0.083, y0 + 0.084], [0.086, y0 + 0.089]], { around: 112, shape: (a) => 1 + 0.045 * Math.cos(a * 28) }),
      (v) => blend(0xa87438, 0xe8c88a, 0.5 + 0.5 * Math.cos(Math.atan2(v.x, v.z) * 28)), 'paper');
    p.add(lathe([[0.083, y0 + 0.083], [0.081, y0 + 0.095], [0.06, y0 + 0.107], [0.0005, y0 + 0.116]], { around: 64, shape: (a, y) => 1 + 0.04 * (noise(a * 6, y * 90, 1) - 0.5) }),
      (v) => blend(0x7a3c14, 0xc8854a, fbm(v, 70) * 1.6 - 0.3), 'food');
    const swirl = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const a = t * 2.9 * TAU;
      const r = 0.057 * (1 - t) ** 0.85 + 0.002;
      swirl.push(V(Math.sin(a) * r, y0 + 0.11 + t * 0.068, Math.cos(a) * r));
    }
    p.add(hose(swirl, (t) => 0.023 * (1 - 0.5 * t) * (t > 0.95 ? 0.25 + (1 - t) * 15 : 1), { along: 150, around: 28, lobes: (a) => 1 + 0.15 * Math.cos(a * 7) }),
      (v) => blend(0xe8709c, 0xffc2da, (v.y - y0 - 0.1) / 0.09 + fbm(v, 60) - 0.4), 'icing');
    for (let i = 0; i < 34; i++) {
      const t = 0.04 + 0.8 * ((i * 0.618) % 1);
      const a = t * 2.9 * TAU + (noise(i, 2, 3) - 0.5) * 0.4;
      const r = 0.057 * (1 - t) ** 0.85 + 0.002 + 0.014 * (1 - t * 0.5);
      p.add(hose([[-0.0065, 0, 0], [0.0065, 0, 0]], 0.0022, { along: 3, around: 6 }), [0x2f8fe8, 0xf6c52a, 0x4cc25a, 0xffffff, 0xd9345a][i % 5], 'lacquer',
        { at: [Math.sin(a) * r, y0 + 0.122 + t * 0.068, Math.cos(a) * r], turn: [noise(i, 5, 1) - 0.5, i * 2.4, noise(i, 1, 7) - 0.5] });
    }
    p.add(blob(0.022, 0.021, 0.022, (d, v) => { v.y -= Math.max(0, d.y - 0.75) * 0.03; }, 24), (v) => blend(0x8f0414, 0xd21f34, v.y - y0 - 0.17), 'lacquer', { at: [0, y0 + 0.19, 0] });
    p.add(hose([[0, y0 + 0.204, 0], [0.006, y0 + 0.224, 0.002], [0.022, y0 + 0.232, 0.006]], 0.0017, { along: 16, around: 6 }), 0x5a5a20, 'leaf');
  },

  cheese(p, y0) {
    p.add(lathe([[0.0005, y0], [0.198, y0], [0.208, y0 + 0.006], [0.204, y0 + 0.022], [0.0005, y0 + 0.022]], { around: 72 }),
      (v) => blend(0x5a3014, 0xb0743a, fbm(V(v.x * 0.25, v.y, v.z * 3), 34) * 1.8 - 0.45), 'wood');
    const R = 0.17;
    const H = 0.13;
    const base = y0 + 0.022;
    const start = Math.PI + 0.52;
    const length = TAU - 1.04;
    const rind = (v) => blend(0xc98a2a, 0xf0bf52, fbm(v, 30) * 1.5 - 0.3);
    const side = new THREE.LatheGeometry([[0.0005, base], [R - 0.01, base], [R, base + 0.01], [R, base + H - 0.012], [R - 0.012, base + H], [0.0005, base + H]].map(([r, y]) => new THREE.Vector2(r, y)), 72, start, length);
    p.add(side, rind, 'food');
    // The cut faces, with their holes.
    const cut = (angle, way, holes, radius = R - 0.002, shift = [0, 0]) => {
      const [across, up] = [44, 34];
      const out = V(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(way);
      const along = V(Math.sin(angle), 0, Math.cos(angle));
      const position = [];
      const color = [];
      const index = [];
      for (let j = 0; j <= up; j++) {
        for (let i = 0; i <= across; i++) {
          const r = (i / across) * radius;
          const y = base + (j / up) * H;
          let deep = 0;
          for (const [hr, hy, size] of holes) {
            const d = Math.hypot(r - hr, y - base - hy);
            if (d < size) deep = Math.max(deep, Math.sqrt(size * size - d * d) * 0.75);
          }
          const at = along.clone().multiplyScalar(r).addScaledVector(out, -deep);
          position.push(at.x + shift[0], y, at.z + shift[1]);
          const c = r > radius - 0.008 || j === up ? hex(0xd99a34) : blend(0xffe08a, 0xc98f22, deep * 70);
          color.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < up; j++) {
        for (let i = 0; i < across; i++) {
          const a = j * (across + 1) + i;
          const b = a + across + 1;
          if (way > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
          else index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      p.add(g, null, 'food');
    };
    cut(start, -1, [[0.05, 0.085, 0.017], [0.11, 0.04, 0.022], [0.135, 0.1, 0.012], [0.08, 0.03, 0.009], [0.03, 0.035, 0.012]]);
    cut(start + length, 1, [[0.06, 0.04, 0.019], [0.12, 0.08, 0.02], [0.038, 0.1, 0.011], [0.14, 0.03, 0.01]]);
    // A wedge already cut, drawn out a little.
    const from = Math.PI - 0.24;
    const to = Math.PI + 0.24;
    p.add(new THREE.LatheGeometry([[0.0005, base], [R - 0.012, base], [R - 0.004, base + 0.01], [R - 0.004, base + H - 0.012], [R - 0.014, base + H], [0.0005, base + H]].map(([r, y]) => new THREE.Vector2(r, y)), 12, from, to - from), rind, 'food', { at: [0, 0, -0.022] });
    cut(from, -1, [[0.08, 0.06, 0.02], [0.13, 0.095, 0.012]], R - 0.006, [0, -0.022]);
    cut(to, 1, [[0.06, 0.08, 0.014], [0.12, 0.04, 0.018]], R - 0.006, [0, -0.022]);
  },

  turkey(p, y0) {
    p.add(lathe([[0.0005, y0], [0.2, y0], [0.27, y0 + 0.022], [0.278, y0 + 0.034], [0.266, y0 + 0.034], [0.205, y0 + 0.014], [0.0005, y0 + 0.014]], { around: 72 }), 0xeceef0, 'silver', { size: [1, 1, 0.74] });
    const roast = (v, n) => {
      const t = fbm(v, 24);
      const c = blend(0xc8781f, 0x6e2a05, step(0.4, 0.72, t) * (0.35 + 0.65 * clamp01(n.y)));
      return c.lerp(hex(0xe8a84a), step(0.6, 0.85, fbm(v, 55)) * 0.7);
    };
    const near = (d, x, y, z, spread) => Math.exp(-(1 - d.dot(V(x, y, z).normalize())) / spread);
    p.add(blob(0.168, 0.105, 0.118, (d, v) => {
      v.addScaledVector(d, 0.016 * (near(d, -0.25, 1, 0.5, 0.09) + near(d, -0.25, 1, -0.5, 0.09)));
      v.y -= 0.008 * Math.exp(-((d.z / 0.13) ** 2)) * Math.max(0, d.y);
      v.y *= 1 - 0.22 * step(0.35, 1, d.x);
      v.addScaledVector(d, (fbm(v, 45) - 0.5) * 0.006);
    }, 64), roast, 'skinRoast', { at: [-0.015, y0 + 0.118, 0] });
    for (const s of [-1, 1]) {
      p.add(hose([[0.05, y0 + 0.075, s * 0.092], [0.14, y0 + 0.11, s * 0.112], [0.185, y0 + 0.165, s * 0.07], [0.2, y0 + 0.19, s * 0.045]], (t) => 0.02 + 0.042 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15)) * (1 - 0.6 * t), { along: 40, around: 18 }), roast, 'skinRoast');
      p.add(hose([[0.195, y0 + 0.185, s * 0.048], [0.222, y0 + 0.222, s * 0.03]], 0.0115, { along: 8 }), 0xf0e2c2, 'bone');
      for (const k of [-1, 1]) p.add(ball(0.0135, 14), 0xf0e2c2, 'bone', { at: [0.228 + k * 0.006, y0 + 0.232 - k * 0.006, s * 0.028 + k * 0.006] });
      p.add(hose([[-0.085, y0 + 0.14, s * 0.098], [-0.035, y0 + 0.098, s * 0.132], [0.045, y0 + 0.072, s * 0.122], [0.02, y0 + 0.05, s * 0.102]], (t) => 0.031 - 0.02 * t, { along: 32, around: 14, flat: 0.8 }), roast, 'skinRoast');
    }
    for (let i = 0; i < 46; i++) {
      const a = (i % 2 ? 0.6 : 3.4) + noise(i, 1, 2) * 2.1;
      const r = 0.2 + noise(i, 4, 4) * 0.035;
      p.add(ball(0.0095, 8), (v) => blend(0x6a0410, 0xc0182c, noise(v.x * 90, v.z * 90, 1)), 'lacquer', { at: [Math.sin(a) * r, y0 + 0.028 + (i % 3 === 0 ? 0.012 : 0), Math.cos(a) * r * 0.74] });
    }
    for (let s = 0; s < 6; s++) {
      const a = s * 1.05 + 0.35;
      const from = V(Math.sin(a) * 0.19, y0 + 0.03, Math.cos(a) * 0.14);
      const way = V(Math.cos(a), 0, -Math.sin(a) * 0.74).normalize();
      const stem = [from, from.clone().addScaledVector(way, 0.045).add(V(0, 0.012, 0)), from.clone().addScaledVector(way, 0.09).add(V(0, 0.006, 0))];
      p.add(hose(stem, 0.0022, { along: 10, around: 5 }), 0x4a3a1c, 'wood');
      for (let k = 0; k < 16; k++) {
        const at = from.clone().addScaledVector(way, k * 0.0058);
        p.add(hose([[0, 0, 0], [0.014, 0.006, 0], [0.024, 0.008, 0]], (t) => 0.0022 * (1 - t * 0.7), { along: 4, around: 5, flat: 0.6 }), 0x35602c, 'leaf',
          { at: [at.x, at.y + 0.006, at.z], turn: [0, Math.atan2(way.x, way.z) - Math.PI / 2 + (k % 2 ? 0.9 : -0.9), 0.15] });
      }
    }
    orange(p, 0.038, { at: [-0.21, y0 + 0.045, 0.06], turn: [-1.0, 0.7, 0] });
    orange(p, 0.034, { at: [-0.205, y0 + 0.042, -0.06], turn: [-1.2, -0.9, 0] });
  },

  cake(p, y0) {
    p.add(lathe([[0.0005, y0], [0.13, y0], [0.124, y0 + 0.012], [0.05, y0 + 0.03], [0.044, y0 + 0.055], [0.1, y0 + 0.064], [0.272, y0 + 0.066], [0.279, y0 + 0.075], [0.268, y0 + 0.078], [0.0005, y0 + 0.076]], { around: 80 }), 0xeceef0, 'silver');
    const tiers = [[0.076, 0.226, 0.136], [0.212, 0.162, 0.112], [0.324, 0.102, 0.088]];
    for (const [at, r, tall] of tiers) {
      const [low, high] = [y0 + at, y0 + at + tall];
      p.add(lathe([[0.0005, low], [r, low], [r, high - 0.014], [r - 0.004, high - 0.004], [r - 0.014, high], [0.0005, high]], { around: 72 }), 0xf7f0e1, 'icing');
      const count = Math.round((TAU * r) / 0.0175);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        p.add(ball(0.0092, 8), 0xf6ecd8, 'pearl', { at: [Math.sin(a) * (r + 0.002), low + 0.007, Math.cos(a) * (r + 0.002)] });
      }
      const swags = Math.round((TAU * r) / 0.105);
      const point = (a, drop) => V(Math.sin(a) * (r + 0.003), high - 0.022 - drop, Math.cos(a) * (r + 0.003));
      for (let i = 0; i < swags; i++) {
        const a = (i / swags) * TAU;
        const b = a + TAU / swags;
        p.add(hose([0, 0.25, 0.5, 0.75, 1].map((t) => point(a + (b - a) * t, Math.sin(Math.PI * t) * 0.03)), 0.0038, { along: 12, around: 6 }), 0xf7cd68, 'gold');
        p.add(ball(0.0085, 8), 0xf7cd68, 'gold', { at: point(a, 0).toArray() });
      }
    }
    const top = y0 + 0.412;
    rose(p, [0, top, 0], 0.05, 0xd8547a);
    rose(p, [-0.055, top - 0.004, -0.045], 0.028, 0xe98fa8);
    rose(p, [0.085, y0 + 0.33, -0.11], 0.033, 0xe98fa8, [-0.9, -0.6, 0]);
    rose(p, [-0.14, y0 + 0.215, -0.14], 0.036, 0xd8547a, [-0.9, 0.7, 0]);
    for (const [x, y, z, a] of [[0.04, top + 0.004, -0.04, 2.4], [-0.04, top + 0.004, 0.035, -0.7], [0.11, y0 + 0.32, -0.09, 1.8], [-0.11, y0 + 0.206, -0.175, -2.2], [-0.175, y0 + 0.215, -0.1, -1.0]]) leaf(p, [x, y, z], [0.2, a, 0]);
  },

  punch(p, y0) {
    p.extra(lathe([[0.0005, y0], [0.052, y0], [0.05, y0 + 0.005], [0.012, y0 + 0.014], [0.0065, y0 + 0.03], [0.0065, y0 + 0.075], [0.014, y0 + 0.088], [0.05, y0 + 0.11], [0.066, y0 + 0.15], [0.069, y0 + 0.214]], { around: 56 }), glass(0xdfeef4, 0.2));
    p.add(lathe([[0.0005, y0 + 0.093], [0.03, y0 + 0.099], [0.047, y0 + 0.113], [0.062, y0 + 0.148], [0.0635, y0 + 0.172], [0.0005, y0 + 0.172]], { around: 56 }), 0x8c0a24, 'lacquer');
    orange(p, 0.032, { at: [0.064, y0 + 0.214, 0], turn: [0, Math.PI / 2 - 0.3, 0.2] });
    leaf(p, [-0.012, y0 + 0.178, 0.008], [0.3, 0.8, 0.2], 0.9);
    leaf(p, [0.004, y0 + 0.176, -0.012], [0.1, 2.6, -0.2], 0.75);
  },

  spoon(p, y0) {
    const bowl = new THREE.SphereGeometry(1, 40, 14, 0, TAU, Math.PI / 2, Math.PI / 2);
    const where = { at: [0.08, y0 + 0.022, 0], size: [0.054, 0.02, 0.036] };
    p.add(bowl, 0xf0f1f3, 'silver', where);
    p.add(inside(bowl), 0xdcdee3, 'silver', where);
    p.add(hose(Array.from({ length: 24 }, (_, i) => V(0.08 + Math.cos((i / 24) * TAU) * 0.054, y0 + 0.022, Math.sin((i / 24) * TAU) * 0.036)), 0.0022, { closed: true, along: 72, around: 8 }), 0xf6f7f9, 'silver');
    p.add(hose([[0.028, y0 + 0.02, 0], [0.008, y0 + 0.028, 0], [-0.035, y0 + 0.018, 0], [-0.09, y0 + 0.011, 0], [-0.138, y0 + 0.013, 0]],
      (t) => 0.0068 - 0.0022 * step(0, 0.35, t) + 0.0075 * step(0.55, 1, t), { along: 60, around: 14, flat: 0.5 }), 0xf0f1f3, 'silver');
    for (const k of [-1, 0, 1]) p.add(hose([[-0.108, y0 + 0.0158, k * 0.0016], [-0.134, y0 + 0.0166, k * 0.0062]], (t) => 0.0011 + 0.0007 * Math.sin(Math.PI * t), { along: 10, around: 6 }), 0xf6f7f9, 'silver');
  },

  wallet(p, y0) {
    const hide = (v) => blend(0x3a1c0c, 0x6a3a1e, fbm(v, 55) * 1.5 - 0.3);
    p.add(pillow(0.228, 0.036, 0.17, 0.012, 10), hide, 'leather', { at: [0, y0 + 0.019, 0] });
    p.add(pillow(0.228, 0.018, 0.165, 0.008, 10), hide, 'leather', { at: [0, y0 + 0.047, 0.004], turn: [-0.045, 0, 0] });
    for (let i = 0; i < 52; i++) {
      const t = i / 52;
      const [w, d] = [0.198, 0.138];
      const around = t * 2 * (w + d);
      const [x, z, turned] = around < w ? [around - w / 2, -d / 2, 0] : around < w + d ? [w / 2, around - w - d / 2, 1] : around < 2 * w + d ? [w / 2 - (around - w - d), d / 2, 0] : [-w / 2, d / 2 - (around - 2 * w - d), 1];
      p.add(bar(0.0075, 0.0014, 0.0017), 0xc9a878, 'cloth', { at: [x, y0 + 0.0567 - (z - 0.004) * 0.045, z + 0.004], turn: [0, turned * Math.PI / 2, 0] });
    }
    const bill = once('bill', () => printed(picture(512, 224, (g, w, h) => {
      g.fillStyle = '#a8c79a';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2f5a3a';
      for (let i = 0; i < 46; i++) {
        g.globalAlpha = 0.25;
        g.beginPath();
        for (let x = 0; x <= w; x += 8) g.lineTo(x, i * 5 + Math.sin(x / 22 + i) * 4);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.lineWidth = 6;
      g.strokeRect(12, 12, w - 24, h - 24);
      g.lineWidth = 2;
      g.strokeRect(22, 22, w - 44, h - 44);
      g.fillStyle = '#86ad7c';
      g.beginPath();
      g.ellipse(w / 2, h / 2, 62, 80, 0, 0, TAU);
      g.fill();
      g.stroke();
      g.fillStyle = '#2f5a3a';
      g.beginPath();
      g.arc(w / 2, h / 2 - 22, 28, 0, TAU);
      g.fill();
      g.beginPath();
      g.ellipse(w / 2, h / 2 + 46, 46, 34, 0, Math.PI, TAU);
      g.fill();
      g.font = 'bold 46px Georgia';
      for (const [x, y] of [[36, 68], [w - 112, 68], [36, h - 36], [w - 112, h - 36]]) g.fillText('100', x, y);
      g.font = 'bold 20px Georgia';
      g.textAlign = 'center';
      g.fillText('RESERVE OF SNOOTY', w / 2, 40);
    }), 0.8));
    for (let k = 0; k < 3; k++) p.extra(new THREE.PlaneGeometry(0.19, 0.082), bill, { at: [0.006 * k - 0.006, y0 + 0.0372 + k * 0.0012, -0.052 - k * 0.006], turn: [-Math.PI / 2, 0, Math.PI + (k - 1) * 0.05] });
    p.add(bar(0.072, 0.0024, 0.046, 0.001), 0x1b2f6a, 'lacquer', { at: [0.062, y0 + 0.0405, -0.074], turn: [0, -0.12, 0] });
    p.add(disc(0.012, 0.006), 0xf7cd68, 'gold', { at: [-0.07, y0 + 0.059, 0.05] });
  },

  watch(p, y0) {
    const gold = 0xf7cb64;
    p.add(lathe([[0.0005, y0], [0.06, y0], [0.078, y0 + 0.009], [0.084, y0 + 0.027], [0.08, y0 + 0.044], [0.073, y0 + 0.05], [0.067, y0 + 0.047], [0.066, y0 + 0.041], [0.0005, y0 + 0.041]], { around: 80 }), gold, 'brass');
    p.add(ring(0.0705, 0.0035, 80), 0xffe08c, 'gold', { at: [0, y0 + 0.049, 0], turn: flat });
    const dial = once('dial', () => printed(picture(512, 512, (g) => {
      g.fillStyle = '#f6f1e2';
      g.fillRect(0, 0, 512, 512);
      g.translate(256, 256);
      g.strokeStyle = g.fillStyle = '#1b1714';
      for (let i = 0; i < 60; i++) {
        g.save();
        g.rotate((i / 60) * TAU);
        g.fillRect(i % 5 ? -1.5 : -4, -244, i % 5 ? 3 : 8, i % 5 ? 14 : 26);
        g.restore();
      }
      g.lineWidth = 3;
      for (const r of [247, 228]) {
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      }
      g.font = 'bold 44px Georgia';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => g.fillText(n, Math.sin((i / 12) * TAU) * 188, -Math.cos((i / 12) * TAU) * 188));
      g.font = 'italic 26px Georgia';
      g.fillText('Genuine', 0, -80);
      g.beginPath();
      g.arc(0, 88, 46, 0, TAU);
      g.stroke();
      for (let i = 0; i < 12; i++) g.fillRect(Math.sin((i / 12) * TAU) * 40 - 2, 88 - Math.cos((i / 12) * TAU) * 40 - 2, 4, 4);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, 88);
      g.lineTo(24, 66);
      g.stroke();
    }), 0.25));
    p.extra(new THREE.CircleGeometry(0.066, 64), dial, { at: [0, y0 + 0.0425, 0], turn: read });
    for (const [angle, length, width] of [[-1.05, 0.036, 0.0058], [1.05, 0.054, 0.0038]]) {
      const hand = place(slab([[-width / 2, -0.01], [width / 2, -0.01], [width * 0.35, length * 0.8], [0, length], [-width * 0.35, length * 0.8]], 0.0012, 0), { turn: flat });
      p.add(hand, 0x131a3a, 'lacquer', { at: [0, y0 + 0.0445 + length * 0.02, 0], turn: [0, Math.PI - angle, 0] });
    }
    p.add(disc(0.0046, 0.006), gold, 'brass', { at: [0, y0 + 0.046, 0] });
    p.extra(new THREE.SphereGeometry(0.1, 48, 8, 0, TAU, 0, 0.72), glass(0xffffff, 0.12), { at: [0, y0 + 0.048 - 0.0338, 0], size: [0.69 / 0.66, 0.45, 0.69 / 0.66] });
    p.add(hose([[-0.082, y0 + 0.027, 0], [-0.103, y0 + 0.027, 0]], (t) => (t < 0.35 ? 0.0055 : 0.0105), { along: 12, around: 40, lobes: (a) => 1 + 0.07 * Math.cos(a * 20) }), gold, 'brass');
    p.add(ring(0.0145, 0.0034), gold, 'brass', { at: [-0.116, y0 + 0.027, 0], turn: flat });
    const chain = new THREE.CatmullRomCurve3([V(-0.128, y0 + 0.022, 0.004), V(-0.128, y0 + 0.006, 0.05), V(-0.08, y0 + 0.006, 0.092), V(-0.01, y0 + 0.006, 0.102), V(0.06, y0 + 0.006, 0.088)]);
    for (let i = 0; i < 22; i++) {
      const at = chain.getPointAt(i / 21);
      const way = chain.getTangentAt(i / 21);
      p.add(ring(0.0072, 0.0022, 16), gold, 'brass', { at: at.toArray(), turn: [i % 2 ? Math.PI / 2 : 0, Math.atan2(-way.z, way.x), 0], size: [1.35, 1, 1] });
    }
  },

  candlestick(p, y0) {
    const profile = [[0.0005, 0], [0.098, 0], [0.1, 0.012], [0.088, 0.021], [0.078, 0.018], [0.07, 0.03], [0.04, 0.042], [0.022, 0.062], [0.018, 0.085], [0.033, 0.108], [0.04, 0.128], [0.031, 0.15], [0.016, 0.165], [0.0135, 0.2], [0.021, 0.213], [0.012, 0.228], [0.016, 0.27], [0.029, 0.284], [0.052, 0.3], [0.056, 0.312], [0.031, 0.314], [0.027, 0.332], [0.03, 0.345], [0.0005, 0.34]];
    p.add(lathe(profile.map(([r, y]) => [r, y0 + y]), { around: 72 }), 0xe6ba5e, 'brass');
    for (const y of [0.016, 0.128, 0.345]) p.add(ring(y === 0.016 ? 0.09 : y === 0.128 ? 0.04 : 0.03, 0.003, 64), 0xfad076, 'gold', { at: [0, y0 + y, 0], turn: flat });
    p.add(lathe([[0.0225, y0 + 0.335], [0.022, y0 + 0.438], [0.019, y0 + 0.445], [0.01, y0 + 0.439], [0.0005, y0 + 0.44]]), (v) => blend(0xf2e6c8, 0xfff6e2, (v.y - y0 - 0.34) * 10), 'wax');
    for (let i = 0; i < 5; i++) {
      const a = i * 1.7 + 0.4;
      const low = 0.425 - 0.06 * noise(i, 3, 9);
      p.add(hose([[Math.sin(a) * 0.019, y0 + 0.443, Math.cos(a) * 0.019], [Math.sin(a) * 0.0235, y0 + 0.432, Math.cos(a) * 0.0235], [Math.sin(a) * 0.0232, y0 + low, Math.cos(a) * 0.0232]], (t) => 0.0032 + 0.0022 * step(0.75, 0.95, t), { along: 16, around: 8 }), 0xf6ecd2, 'wax');
    }
    p.add(hose([[0, y0 + 0.44, 0], [0.001, y0 + 0.449, 0], [0.004, y0 + 0.455, 0]], 0.0013, { along: 8, around: 6 }), 0x14100c, 'plain');
    p.extra(lathe([[0.0005, y0 + 0.45], [0.008, y0 + 0.458], [0.0095, y0 + 0.47], [0.005, y0 + 0.486], [0.0005, y0 + 0.502]]), flame(1, 0.45, 0.08, 2.6));
    p.extra(lathe([[0.0005, y0 + 0.454], [0.0045, y0 + 0.461], [0.0045, y0 + 0.47], [0.0005, y0 + 0.483]]), flame(1, 0.85, 0.5, 4.2), { at: [0, 0, -0.0062] });
  },

  goldduck(p, y0) {
    p.add(pillow(0.2, 0.055, 0.25, 0.008, 14), (v) => blend(0x0c1a14, 0x3e6a54, step(0.56, 0.72, fbm(V(v.x * 1.6, v.y * 3, v.z), 26))), 'porcelain', { at: [0, y0 + 0.0275, 0] });
    p.add(bar(0.086, 0.024, 0.005), 0xf4d076, 'brass', { at: [0, y0 + 0.028, -0.127] });
    duckling(p, y0 + 0.055, 1, { body: 0xf4c154, wing: 0xe6b046, bill: 0xeab448, made: 'gold', eye: 0x1a1208 });
  },

  duck(p, y0) {
    duckling(p, y0 - 0.003, 0.93, { body: 0xf7c70c, wing: 0xefb806, bill: 0xe85f08, made: 'lacquer', eye: 0x08080a });
  },

  trophy(p, y0) {
    const walnut = (v) => blend(0x1e0d05, 0x5c3014, fbm(V(v.x * 4, v.y * 0.4, v.z * 4), 12) * 1.8 - 0.4);
    p.add(pillow(0.18, 0.088, 0.18, 0.007, 8), walnut, 'wood', { at: [0, y0 + 0.044, 0] });
    p.add(pillow(0.15, 0.018, 0.15, 0.005, 6), walnut, 'wood', { at: [0, y0 + 0.096, 0] });
    const plaque = once('plaque', () => printed(picture(512, 192, (g, w, h) => {
      g.fillStyle = '#c9a552';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = g.fillStyle = '#4a3408';
      g.lineWidth = 5;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.textAlign = 'center';
      g.font = 'bold 50px Georgia';
      g.fillText('CHARITY OPEN', w / 2, 84);
      g.font = '40px Georgia';
      g.fillText('· FIRST PLACE ·', w / 2, 146);
    }), 0.3, 0.9));
    p.extra(new THREE.PlaneGeometry(0.11, 0.041), plaque, { at: [0, y0 + 0.045, -0.0907], turn: [0, Math.PI, 0] });
    const cup = [[0.05, 0.104], [0.053, 0.112], [0.018, 0.13], [0.0135, 0.168], [0.025, 0.181], [0.0155, 0.195], [0.05, 0.214], [0.088, 0.25], [0.106, 0.31], [0.115, 0.366], [0.129, 0.386], [0.122, 0.389], [0.11, 0.37], [0.099, 0.31], [0.08, 0.256], [0.0005, 0.228]];
    p.add(lathe(cup.map(([r, y]) => [r, y0 + y]), { around: 72 }), 0xf7cb62, 'gold');
    for (const s of [-1, 1]) p.add(hose([[s * 0.113, y0 + 0.362, 0], [s * 0.16, y0 + 0.362, 0], [s * 0.17, y0 + 0.312, 0], [s * 0.138, y0 + 0.262, 0], [s * 0.092, y0 + 0.262, 0]], (t) => 0.0085 - 0.003 * t, { along: 40, around: 12, flat: 1 }), 0xf7cb62, 'gold');
    p.add(lathe([[0.1, y0 + 0.372], [0.092, y0 + 0.39], [0.055, y0 + 0.41], [0.018, y0 + 0.42], [0.009, y0 + 0.432], [0.013, y0 + 0.444], [0.0005, y0 + 0.447]]), 0xf7cb62, 'gold');
    // A golf ball, dimples and all.
    const dimples = Array.from({ length: 130 }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 130;
      const a = i * 2.39996;
      return V(Math.sin(a) * Math.sqrt(1 - y * y), y, Math.cos(a) * Math.sqrt(1 - y * y));
    });
    p.add(blob(0.033, 0.033, 0.033, (d, v) => {
      let best = -1;
      for (const c of dimples) best = Math.max(best, d.dot(c));
      v.multiplyScalar(1 - 0.075 * step(0.988, 0.9975, best));
    }, 72), 0xf2f2ee, 'lacquer', { at: [0, y0 + 0.478, 0] });
  },

  necklace(p, y0) {
    let a = 0.16;
    for (let i = 0; a < TAU - 0.14; i++) {
      const front = clamp01(-Math.cos(a));
      const r = 0.0082 + 0.0045 * front ** 1.5;
      const loop = 0.104 + 0.013 * Math.sin(a * 3 + 1);
      const tint = [0xf8f0e2, 0xfbe6e6, 0xeef0f8, 0xf6ecd6][i % 4];
      p.add(ball(r, 18), tint, 'pearl', { at: [Math.sin(a) * loop * 1.08, y0 + r + 0.001, Math.cos(a) * loop * 0.95] });
      a += (r * 2.02) / loop;
    }
    p.add(hose([[-0.016, y0 + 0.009, 0.097], [0.016, y0 + 0.009, 0.097]], (t) => 0.0062 + 0.002 * Math.sin(t * Math.PI), { along: 10, around: 12 }), 0xf7cd68, 'gold');
    const z = -0.126;
    p.add(ring(0.025, 0.0045), 0xf7cd68, 'gold', { at: [0, y0 + 0.011, z], turn: flat, size: [0.85, 1, 1] });
    const stones = [place(gem(0.021, SAPPHIRE, { squash: 1.25, depth: 0.55, crown: 0.45 }), { at: [0, y0 + 0.014, z] })];
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * TAU;
      stones.push(place(gem(0.0056, DIAMOND, { sides: 6 }), { at: [Math.sin(t) * 0.0235, y0 + 0.016, z + Math.cos(t) * 0.028] }));
    }
    p.extra(cluster(stones), jewels(0x0a1430));
  },

  diamond(p, y0) {
    cushion(p, y0, 0x101a3c);
    p.extra(gem(0.112, DIAMOND), jewels(0x26333d), { at: [0, y0 + 0.14, 0], turn: [-0.34, 0.3, 0.06] });
  },

  gem(p, y0) {
    cushion(p, y0, 0x1c1c22, 0.82);
    p.extra(gem(0.09, RUBY, { squash: 0.76, depth: 0.74, crown: 0.42, sides: 8 }), jewels(0x3a0008), { at: [0, y0 + 0.104, 0], turn: [-0.3, 0.5, 0] });
  },

  mask(p) {
    const gold = 0xf7c95e;
    const near = (d, x, y, z, spread) => Math.exp(-(1 - d.dot(V(x, y, z).normalize())) / spread);
    const band = (d, at, wide) => Math.exp(-(((d - at) / wide) ** 2));
    p.add(blob(0.093, 0.126, 0.064, (d, v) => {
      const front = clamp01(-d.z * 2);
      v.x *= 1 - 0.2 * step(0.2, 0.95, -d.y);
      v.z -= front * (0.022 * band(d.x, 0, 0.09) * step(-0.36, -0.2, d.y) * (1 - step(0.05, 0.4, d.y)) * (1.3 - d.y * 1.5) // nose
        + 0.008 * band(d.x, 0, 0.22) * (band(d.y, -0.44, 0.045) + band(d.y, -0.54, 0.04)) // lips
        + 0.007 * band(d.x, 0, 0.3) * band(d.y, -0.76, 0.1) // chin
        + 0.006 * band(Math.abs(d.x), 0.34, 0.22) * band(d.y, 0.38, 0.07)); // brow
      v.addScaledVector(d, -0.011 * (near(d, -0.38, 0.2, -0.9, 0.012) + near(d, 0.38, 0.2, -0.9, 0.012)) * front);
    }, 64), (v) => blend(gold, 0xffe088, fbm(v, 30) - 0.3), 'gold', { at: [0, -0.005, -0.012] });
    const lapis = 0x14307a;
    for (const s of [-1, 1]) {
      p.add(blob(0.022, 0.0088, 0.006, (d, v) => { v.y *= 1 - 0.55 * d.x * d.x; }, 24), 0xf4efe2, 'porcelain', { at: [s * 0.034, 0.02, -0.068], turn: [0, -s * 0.3, s * 0.08] });
      p.add(ball(0.0068, 16), 0x0a0806, 'lacquer', { at: [s * 0.033, 0.02, -0.0705] });
      const rim = [[-0.024, 0], [-0.012, 0.0085], [0.006, 0.0095], [0.024, 0.001], [0.006, -0.0085], [-0.012, -0.007]].map(([x, y]) => V(s * (0.034 + x), 0.02 + y + x * 0.08, -0.0735 + Math.max(0, x) * 0.35));
      p.add(hose(rim, 0.0021, { closed: true, along: 48, around: 6 }), lapis, 'lacquer');
      p.add(hose([[s * 0.056, 0.022, -0.066], [s * 0.074, 0.018, -0.052], [s * 0.086, 0.018, -0.038]], (t) => 0.003 * (1 - t * 0.6), { along: 12, around: 6 }), lapis, 'lacquer');
      p.add(hose([[s * 0.01, 0.042, -0.08], [s * 0.035, 0.05, -0.074], [s * 0.064, 0.043, -0.058], [s * 0.084, 0.034, -0.042]], (t) => 0.0042 * (1 - t * 0.6), { along: 20, around: 8, flat: 0.8 }), lapis, 'lacquer');
    }
    // The striped headcloth.
    const stripes = once('nemes', () => {
      const t = picture(16, 64, (g) => {
        g.fillStyle = '#f6c862';
        g.fillRect(0, 0, 16, 64);
        g.fillStyle = '#173278';
        g.fillRect(0, 0, 16, 30);
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 27);
      return printed(t, 0.26, 0.75);
    });
    const cloth = [[-0.158, -0.112], [-0.162, -0.02], [-0.138, 0.08], [-0.098, 0.146], [-0.046, 0.176], [0, 0.182], [0.046, 0.176], [0.098, 0.146], [0.138, 0.08], [0.162, -0.02], [0.158, -0.112], [0.098, -0.118], [0.094, -0.02], [0.086, 0.066], [0.05, 0.106], [0, 0.118], [-0.05, 0.106], [-0.086, 0.066], [-0.094, -0.02], [-0.098, -0.118]];
    p.extra(slab(cloth, 0.05, 0.008), stripes, { at: [0, 0, 0.012] });
    for (const s of [-1, 1]) p.extra(slab([[-0.03, 0], [0.03, 0], [0.024, -0.09], [-0.024, -0.09]], 0.016, 0.004), stripes, { at: [s * 0.122, -0.106, -0.012] });
    p.add(blob(0.09, 0.07, 0.05, null, 32), gold, 'gold', { at: [0, 0.085, 0.022] });
    p.add(hose([[-0.092, 0.07, -0.02], [-0.052, 0.104, -0.052], [0, 0.114, -0.064], [0.052, 0.104, -0.052], [0.092, 0.07, -0.02]], 0.0075, { along: 40, around: 10 }), gold, 'gold');
    p.add(hose([[0, 0.112, -0.062], [0, 0.135, -0.082], [0, 0.152, -0.068], [0, 0.172, -0.072]], (t) => 0.0062 - 0.002 * t, { along: 24, around: 10 }), gold, 'gold');
    p.add(blob(0.015, 0.018, 0.006, null, 20), gold, 'gold', { at: [0, 0.168, -0.074] });
    for (const s of [-1, 1]) p.add(ball(0.0026, 8), 0xc4102a, 'lacquer', { at: [s * 0.0055, 0.175, -0.079] });
    p.add(hose([[0, -0.122, -0.046], [0, -0.165, -0.058], [0, -0.206, -0.05]], (t) => 0.016 - 0.006 * t, { along: 60, around: 30, lobes: (a, t) => 1 + 0.13 * Math.sin(a * 3 + t * 55) }), (v) => (Math.sin(v.y * 620) > 0.3 ? lapis : gold), 'gold');
    // A broad collar of beads.
    for (let row = 0; row < 3; row++) {
      for (let i = -9 - row; i <= 9 + row; i++) {
        const t = i / (9 + row);
        p.add(ball(0.0082, 8), [gold, lapis, 0x1c9c94, 0xb8361c][(row * 2 + Math.abs(i)) % 4], row === 1 ? 'lacquer' : 'gold',
          { at: [t * (0.074 + row * 0.018), -0.118 - row * 0.017 - (1 - t * t) * (0.008 + row * 0.012), -0.022 - (1 - t * t) * 0.012], size: [1, 1.15, 0.8] });
      }
    }
  },

  coin(p, y0) {
    // The head and lettering are drawn flat, then raised into the gold.
    const size = 220;
    const heights = once('coin', () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#202020';
      g.fillRect(0, 0, size, size);
      g.translate(size / 2, size / 2);
      g.strokeStyle = '#b4b4b4';
      g.lineWidth = 8;
      g.beginPath();
      g.arc(0, 0, 101, 0, TAU);
      g.stroke();
      g.fillStyle = '#6c6c6c';
      for (let i = 0; i < 48; i++) {
        g.beginPath();
        g.arc(Math.sin((i / 48) * TAU) * 88, Math.cos((i / 48) * TAU) * 88, 3, 0, TAU);
        g.fill();
      }
      g.filter = 'blur(1.6px)';
      g.fillStyle = '#cccccc';
      g.scale(1.3, 1.2);
      g.beginPath(); // a head in profile
      g.moveTo(-24, -46);
      g.bezierCurveTo(14, -66, 52, -36, 40, 4);
      g.bezierCurveTo(36, 20, 30, 26, 32, 62);
      g.lineTo(-20, 62);
      g.bezierCurveTo(-16, 44, -20, 38, -30, 36);
      g.lineTo(-40, 30);
      g.lineTo(-36, 18);
      g.lineTo(-44, 8);
      g.lineTo(-36, 4);
      g.lineTo(-50, -8);
      g.lineTo(-36, -22);
      g.closePath();
      g.fill();
      g.fillStyle = '#909090';
      g.beginPath();
      g.ellipse(10, 2, 9, 13, 0.2, 0, TAU);
      g.fill();
      g.beginPath();
      g.arc(-24, -16, 4.5, 0, TAU);
      g.fill();
      g.fillStyle = '#e8e8e8';
      for (let i = 0; i < 9; i++) {
        const a = -2.1 + i * 0.32;
        g.save();
        g.translate(Math.cos(a) * 36 + 2, Math.sin(a) * 40 - 6);
        g.rotate(a + 1.9);
        g.beginPath();
        g.ellipse(0, 0, 2.8, 7.5, 0, 0, TAU);
        g.fill();
        g.restore();
      }
      return g.getImageData(0, 0, size, size).data;
    });
    const R = 0.077;
    const edge = (a) => R * (1 + 0.022 * Math.sin(a * 3 + 1) + 0.012 * Math.sin(a * 7));
    // (The top of the drawing is the far side, so it reads from the front.)
    const pixel = (t) => Math.min(size - 1, Math.max(0, Math.round((0.5 - t / R / 2) * size)));
    const at = (x, z) => heights[(pixel(z) * size + pixel(x)) * 4] / 255;
    const [rings, sectors] = [46, 120];
    const position = [];
    const color = [];
    const index = [];
    for (let j = 0; j <= rings; j++) {
      for (let i = 0; i <= sectors; i++) {
        const a = (i / sectors) * TAU;
        const r = (j / rings) * edge(a);
        const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
        const h = j === rings ? 0.2 : at(x, z);
        position.push(x, y0 + 0.022 + h * 0.008, z);
        const c = blend(0x9c701e, 0xffd468, h * 1.5 + fbm(V(x, 0, z), 90) * 0.5 - 0.15);
        color.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < sectors; i++) {
        const a = j * (sectors + 1) + i;
        const b = a + sectors + 1;
        index.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
    const face = new THREE.BufferGeometry();
    face.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    face.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    face.setIndex(index);
    face.computeVertexNormals();
    p.add(face, null, [0.34, 1, 5, 0]);
    p.add(lathe([[0.0005, y0], [R - 0.004, y0], [R, y0 + 0.004], [R, y0 + 0.0225], [R - 0.002, y0 + 0.024]], { around: 96, shape: (a) => edge(a) / R }), 0xdca840, [0.34, 1, 5, 0]);
  },

  scarab(p, y0) {
    const lapis = 0x123a8c;
    const teal = 0x0f8f7e;
    const gold = 0xf7cb60;
    p.add(blob(0.072, 0.04, 0.094, (d, v) => {
      if (v.y < -0.008) v.y = -0.008 + (v.y + 0.008) * 0.25;
      v.y -= 0.004 * Math.exp(-((d.x / 0.05) ** 2)) * Math.max(0, d.y) * step(-0.5, -0.2, d.z);
    }, 88), (v) => {
      const [x, z] = [v.x, v.z - 0.025];
      if (z < -0.036) return z < -0.046 ? teal : gold;
      if (Math.abs(x) < 0.003 || Math.abs(Math.sin(x * 160)) < 0.13) return gold;
      return blend(lapis, 0x2a62c8, fbm(v, 70) - 0.3);
    }, 'lacquer', { at: [0, y0 + 0.042, 0.025] });
    p.add(blob(0.042, 0.024, 0.03, null, 32), teal, 'lacquer', { at: [0, y0 + 0.032, -0.082] });
    for (let i = -2; i <= 2; i++) p.add(hose([[i * 0.01, y0 + 0.031, -0.104], [i * 0.0118, y0 + 0.029, -0.114 + Math.abs(i) * 0.002]], (t) => 0.0038 * (1 - t) + 0.0014, { along: 6, around: 8 }), gold, 'gold');
    p.add(hose(Array.from({ length: 24 }, (_, i) => V(Math.sin((i / 24) * TAU) * 0.073, y0 + 0.031, 0.025 + Math.cos((i / 24) * TAU) * 0.094)), 0.0042, { closed: true, along: 80, around: 8 }), gold, 'gold');
    for (const s of [-1, 1]) {
      p.add(ball(0.0072, 12), 0x0a0806, 'lacquer', { at: [s * 0.03, y0 + 0.042, -0.092] });
      for (const z of [-0.042, 0.022, 0.078]) {
        p.add(hose([[s * 0.056, y0 + 0.03, z], [s * 0.096, y0 + 0.028, z + (z - 0.018) * 0.3], [s * 0.11, y0 + 0.005, z + (z - 0.018) * 0.65]], (t) => 0.0082 - 0.005 * t, { along: 20, around: 8, lobes: (a, t) => 1 + 0.12 * Math.sin(t * 30) }), gold, 'gold');
      }
    }
  },

  idol(p, y0) {
    const aged = (v, n) => blend(0x8e6218, 0xffd058, 0.62 + n.y * 0.22 - n.z * 0.12 + (fbm(v, 38) - 0.5) * 1.5);
    const near = (d, x, y, z, spread) => Math.exp(-(1 - d.dot(V(x, y, z).normalize())) / spread);
    p.add(lathe([[0.0005, y0], [0.138, y0], [0.14, y0 + 0.012], [0.127, y0 + 0.02], [0.127, y0 + 0.056], [0.117, y0 + 0.068], [0.0005, y0 + 0.068]], { around: 8 }), (v) => blend(0x45413a, 0x8a8276, fbm(v, 40) * 1.5 - 0.3), 'stone');
    p.add(blob(0.092, 0.09, 0.072, (d, v) => { v.addScaledVector(d, 0.012 * near(d, 0, -0.3, -1, 0.12)); }, 48), aged, 'gold', { at: [0, y0 + 0.152, 0] });
    p.add(lathe([[0.042, y0 + 0.225], [0.038, y0 + 0.245]]), aged, 'gold');
    p.add(blob(0.082, 0.078, 0.07, (d, v) => {
      const front = clamp01(-d.z * 2);
      v.addScaledVector(d, -0.014 * (near(d, -0.42, 0.1, -0.9, 0.014) + near(d, 0.42, 0.1, -0.9, 0.014)) * front);
      v.z -= front * 0.018 * Math.exp(-((d.x / 0.12) ** 2)) * step(-0.35, -0.15, d.y) * (1 - step(0.05, 0.3, d.y));
      v.z += front * 0.012 * Math.exp(-((d.x / 0.3) ** 2) - (((d.y + 0.45) / 0.07) ** 2));
    }, 64), aged, 'gold', { at: [0, y0 + 0.306, 0] });
    for (const s of [-1, 1]) {
      p.add(ball(0.0105, 16), (v) => blend(0x0a6a44, 0x2fd08a, (v.y - y0 - 0.3) * 40), 'lacquer', { at: [s * 0.03, y0 + 0.314, -0.056], size: [1.25, 0.75, 1] });
      p.add(ball(0.004, 10), 0x041a10, 'lacquer', { at: [s * 0.03, y0 + 0.314, -0.0665] });
      p.add(blob(0.017, 0.03, 0.012, null, 20), aged, 'gold', { at: [s * 0.084, y0 + 0.3, 0] });
      p.add(ring(0.017, 0.006, 28), aged, 'gold', { at: [s * 0.09, y0 + 0.276, -0.008] });
      p.add(hose([[s * 0.07, y0 + 0.2, -0.005], [s * 0.108, y0 + 0.155, -0.025], [s * 0.076, y0 + 0.122, -0.066], [s * 0.022, y0 + 0.14, -0.082]], (t) => 0.022 - 0.008 * t, { along: 32, around: 12 }), aged, 'gold');
      for (let k = 0; k < 3; k++) p.add(hose([[s * 0.028, y0 + 0.148 - k * 0.009, -0.085], [s * 0.004, y0 + 0.146 - k * 0.009, -0.082]], 0.0045, { along: 6, around: 8 }), aged, 'gold');
      p.add(hose([[s * 0.052, y0 + 0.1, 0.01], [s * 0.112, y0 + 0.094, -0.02], [s * 0.07, y0 + 0.084, -0.074], [s * 0.012, y0 + 0.082, -0.08]], (t) => 0.031 - 0.012 * t, { along: 32, around: 14 }), aged, 'gold');
    }
    p.add(hose([[-0.03, y0 + 0.268, -0.062], [0, y0 + 0.265, -0.068], [0.03, y0 + 0.268, -0.062]], 0.0045, { along: 16, around: 8 }), 0x7a4e10, 'gold');
    p.add(hose(Array.from({ length: 20 }, (_, i) => V(Math.sin((i / 20) * TAU) * 0.079, y0 + 0.344, Math.cos((i / 20) * TAU) * 0.069)), 0.009, { closed: true, along: 80, around: 10, lobes: (a, t) => 1 + 0.18 * Math.sin(t * TAU * 22) }), aged, 'gold');
    for (let i = -3; i <= 3; i++) {
      p.add(slab([[-0.012, 0], [0.012, 0], [0.016, 0.05 - Math.abs(i) * 0.006], [0, 0.064 - Math.abs(i) * 0.007], [-0.016, 0.05 - Math.abs(i) * 0.006]], 0.01), aged, 'gold',
        { at: [i * 0.022, y0 + 0.352 - i * i * 0.0028, -0.03 + i * i * 0.002], turn: [-0.1, 0, -i * 0.2] });
    }
    p.add(ball(0.016, 16), 0xb00a28, 'lacquer', { at: [0, y0 + 0.19, -0.07] });
  },

  jar(p, y0) {
    const alabaster = (v) => blend(0xc9b48a, 0xf0e2c2, fbm(V(v.x, v.y * 3.5, v.z), 16) * 1.7 - 0.35);
    p.add(lathe([[0.0005, 0], [0.07, 0], [0.083, 0.012], [0.1, 0.06], [0.117, 0.14], [0.119, 0.2], [0.108, 0.24], [0.078, 0.262], [0.086, 0.277], [0.081, 0.29], [0.0005, 0.29]].map(([r, y]) => [r, y0 + y]), { around: 72 }), alabaster, 'porcelain');
    const glyphs = once('glyphs', () => {
      const t = picture(1024, 128, (g, w, h) => {
        g.fillStyle = '#c9a860';
        g.fillRect(0, 0, w, h);
        g.fillStyle = g.strokeStyle = '#2a1c0c';
        g.fillRect(0, 6, w, 5);
        g.fillRect(0, h - 11, w, 5);
        g.lineWidth = 6;
        for (let i = 0; i < 24; i++) {
          const x = 20 + i * 42;
          g.beginPath();
          if (i % 6 === 0) { g.ellipse(x, 48, 12, 8, 0, 0, TAU); g.moveTo(x, 56); g.lineTo(x, 104); g.moveTo(x - 13, 70); g.lineTo(x + 13, 70); }
          else if (i % 6 === 1) { g.moveTo(x - 14, 96); g.quadraticCurveTo(x - 4, 30, x + 14, 40); g.lineTo(x + 4, 56); g.lineTo(x + 10, 98); }
          else if (i % 6 === 2) { for (let k = 0; k < 4; k++) { g.moveTo(x - 14, 36 + k * 20); g.lineTo(x - 5, 28 + k * 20); g.lineTo(x + 5, 40 + k * 20); g.lineTo(x + 14, 32 + k * 20); } }
          else if (i % 6 === 3) { g.ellipse(x, 62, 16, 9, 0, 0, TAU); g.moveTo(x + 4, 62); g.arc(x, 62, 4, 0, TAU); g.moveTo(x - 4, 71); g.lineTo(x - 12, 100); g.moveTo(x + 6, 70); g.quadraticCurveTo(x + 18, 98, x + 4, 100); }
          else if (i % 6 === 4) { g.rect(x - 13, 34, 26, 16); g.moveTo(x, 50); g.lineTo(x, 100); g.moveTo(x - 14, 100); g.lineTo(x + 14, 100); }
          else { g.moveTo(x, 28); g.lineTo(x + 14, 96); g.lineTo(x - 14, 96); g.closePath(); }
          g.stroke();
        }
      });
      t.wrapS = THREE.RepeatWrapping;
      return printed(t, 0.2);
    });
    p.extra(lathe([[0.1128, y0 + 0.118], [0.1178, y0 + 0.141], [0.1202, y0 + 0.172], [0.1205, y0 + 0.198]], { around: 72 }), glyphs);
    for (const y of [0.114, 0.201]) p.add(ring(y < 0.15 ? 0.1122 : 0.1198, 0.0035, 72), 0xf7cb60, 'gold', { at: [0, y0 + y, 0], turn: flat });
    const black = 0x161210;
    p.add(ring(0.066, 0.0085, 48), 0xf7cb60, 'gold', { at: [0, y0 + 0.296, 0], turn: flat });
    p.add(lathe([[0.066, y0 + 0.29], [0.05, y0 + 0.305], [0.034, y0 + 0.325]]), black, 'lacquer');
    p.add(blob(0.043, 0.042, 0.046, null, 32), black, 'lacquer', { at: [0, y0 + 0.335, 0] });
    p.add(hose([[0, y0 + 0.332, -0.028], [0, y0 + 0.325, -0.066], [0, y0 + 0.321, -0.096]], (t) => 0.024 - 0.013 * t, { along: 20, around: 16, flat: 0.85 }), black, 'lacquer');
    p.add(ball(0.0095, 12), 0x080606, 'porcelain', { at: [0, y0 + 0.325, -0.1] });
    for (const s of [-1, 1]) {
      p.add(slab([[-0.014, 0], [0.014, 0], [0.002, 0.062]], 0.008), black, 'lacquer', { at: [s * 0.026, y0 + 0.36, 0.004], turn: [0, 0, -s * 0.22] });
      p.add(slab([[-0.006, 0.008], [0.006, 0.008], [0.001, 0.045]], 0.002, 0), 0xf7cb60, 'gold', { at: [s * 0.026, y0 + 0.36, -0.004], turn: [0, 0, -s * 0.22] });
      p.add(blob(0.0085, 0.0048, 0.004, null, 16), 0xffd468, 'gold', { at: [s * 0.022, y0 + 0.345, -0.043], turn: [0, -s * 0.45, s * 0.3] });
    }
  },

  skull(p) {
    const near = (d, x, y, z, spread) => Math.exp(-(1 - d.dot(V(x, y, z).normalize())) / spread);
    const bone = (v) => {
      const c = blend(0x8a6c42, 0xe6d8b6, fbm(v, 17) * 1.8 - 0.35);
      if (Math.abs(noise(v.x * 34, v.y * 34, v.z * 34) - 0.5) < 0.018) c.multiplyScalar(0.55);
      return c;
    };
    const hollow = (holes) => (v) => {
      const c = bone(v);
      for (const [x, y, z, r] of holes) c.lerp(hex(0x140d06), 1 - step(r * 0.7, r * 1.25, v.distanceTo(V(x, y, z))));
      return c;
    };
    p.add(blob(0.148, 0.115, 0.155, (d, v) => {
      for (const s of [-1, 1]) {
        v.addScaledVector(d, -0.05 * near(d, s * 0.82, 0.22, -0.5, 0.045)); // eyes
        v.addScaledVector(d, -0.034 * near(d, s * 0.72, 0.5, 0.45, 0.04));
        v.addScaledVector(d, 0.022 * near(d, s * 0.6, 0.72, -0.34, 0.025)); // brow horns
      }
      v.y -= 0.03 * step(0.1, 1, -d.y);
      v.addScaledVector(d, (fbm(v, 34) - 0.5) * 0.012);
    }, 56), hollow([[-0.105, 0.06, 0.06, 0.046], [0.105, 0.06, 0.06, 0.046], [-0.09, 0.09, 0.19, 0.03], [0.09, 0.09, 0.19, 0.03]]), 'bone', { at: [0, 0.035, 0.135] });
    p.add(blob(0.092, 0.088, 0.21, (d, v) => {
      v.x *= 1 - 0.34 * step(-0.2, 1, -d.z);
      if (v.y < -0.035) v.y = -0.035 + (v.y + 0.035) * 0.2;
      for (const s of [-1, 1]) {
        v.addScaledVector(d, -0.026 * near(d, s * 0.92, 0.2, 0.3, 0.03));
        v.addScaledVector(d, -0.018 * near(d, s * 0.55, 0.65, -0.52, 0.012)); // nostrils
      }
      v.addScaledVector(d, (fbm(v, 40) - 0.5) * 0.01);
    }, 56), hollow([[-0.078, 0.03, -0.03, 0.034], [0.078, 0.03, -0.03, 0.034], [-0.038, 0.064, -0.19, 0.018], [0.038, 0.064, -0.19, 0.018]]), 'bone', { at: [0, 0.012, -0.085] });
    for (const s of [-1, 1]) {
      p.add(hose([[s * 0.112, 0.02, 0.19], [s * 0.114, -0.065, 0.15], [s * 0.088, -0.12, 0.03], [s * 0.056, -0.142, -0.12], [s * 0.012, -0.138, -0.262]], (t) => 0.02 + 0.014 * Math.sin(Math.PI * Math.min(1, t * 1.25)), { along: 60, around: 14, flat: 1.25 }), bone, 'bone');
      p.add(hose([[s * 0.105, 0.035, 0.03], [s * 0.098, -0.02, 0.01], [s * 0.066, -0.035, -0.09], [s * 0.048, -0.042, -0.23], [s * 0.016, -0.038, -0.282]], 0.015, { along: 48, around: 10 }), bone, 'bone');
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const [x, z] = [s * (0.024 + 0.07 * step(0, 1, t)), -0.278 + t * 0.29];
        const long = 0.032 + 0.028 * noise(i * 3, s, 1);
        p.add(hose([[x, -0.042, z], [x * 1.04, -0.042 - long * 0.65, z + 0.005], [x, -0.042 - long, z + 0.017]], (u) => 0.0105 * (1 - u) + 0.0007, { along: 10, around: 8 }), (v) => blend(0x8a6a3a, 0xf2e8cc, -(v.y + 0.04) * 26), 'lacquer');
        if (i < 7) p.add(hose([[x * 0.82, -0.128, z + 0.02], [x * 0.84, -0.104, z + 0.022], [x * 0.8, -0.088, z + 0.028]], (u) => 0.0082 * (1 - u) + 0.0006, { along: 8, around: 8 }), 0xd8c8a0, 'lacquer');
      }
    }
  },

  captainhat(p) {
    const gold = 0xf7cb60;
    p.add(lathe([[0.158, -0.072], [0.162, -0.046], [0.162, -0.022]], { around: 80 }), 0x0d1a3c, 'velvet');
    p.add(lathe([[0.157, -0.024], [0.171, -0.006], [0.183, 0.03], [0.179, 0.056], [0.152, 0.075], [0.085, 0.089], [0.0005, 0.091]], { around: 80, shape: (a, y) => 1 + 0.012 * Math.sin(a * 5) * step(-0.02, 0.05, y) }), 0xeceae4, 'cloth');
    p.add(lathe([[0.0005, -0.05], [0.156, -0.072]], { around: 80 }), 0x1a1612, 'leather');
    for (const [y, t] of [[-0.022, 0.0042], [-0.07, 0.0045]]) p.add(ring(0.1615, t, 96), gold, 'gold', { at: [0, y, 0], turn: flat });
    const cord = [-1.1, -0.55, 0, 0.55, 1.1].map((a) => V(Math.sin(a) * 0.17, -0.052 - Math.cos(a) * 0.004, -Math.cos(a) * 0.17));
    p.add(hose(cord, 0.0062, { along: 90, around: 16, lobes: (a, t) => 1 + 0.2 * Math.sin(a * 2 + t * 130) }), gold, 'gold');
    for (const s of [-1, 1]) p.add(ball(0.0105, 14), gold, 'gold', { at: [s * 0.154, -0.05, -0.078] });
    const peak = [];
    for (let i = 0; i <= 16; i++) {
      const a = -1.25 + (i / 16) * 2.5;
      peak.push([Math.sin(a) * 0.154, Math.cos(a) * 0.154]);
    }
    for (let i = 16; i >= 0; i--) {
      const a = -1.25 + (i / 16) * 2.5;
      const out = 0.154 + 0.074 * Math.cos((a / 1.25) * (Math.PI / 2)) ** 0.7;
      peak.push([Math.sin(a) * out, Math.cos(a) * out]);
    }
    p.add(slab(peak, 0.005, 0.0022), 0x0a0a0e, 'lacquer', { at: [0, -0.064, 0.004], turn: [-Math.PI / 2 - 0.11, 0, 0] });
    const z = -0.19;
    p.add(ring(0.0072, 0.0026), gold, 'gold', { at: [0, 0.028, z] });
    p.add(bar(0.0058, 0.042, 0.005), gold, 'gold', { at: [0, 0, z] });
    p.add(bar(0.028, 0.005, 0.005), gold, 'gold', { at: [0, 0.013, z] });
    p.add(hose([[-0.02, -0.006, z], [-0.012, -0.02, z], [0, -0.024, z], [0.012, -0.02, z], [0.02, -0.006, z]], 0.0034, { along: 24, around: 8 }), gold, 'gold');
    for (const s of [-1, 1]) {
      p.add(slab([[-0.006, 0], [0.006, 0], [0, 0.012]], 0.004, 0.001), gold, 'gold', { at: [s * 0.0205, -0.008, z] });
      for (let i = 0; i < 7; i++) {
        const a = 0.5 + i * 0.3;
        p.add(blob(0.0048, 0.0105, 0.0028, null, 10), gold, 'gold', { at: [s * Math.sin(a) * 0.044, -0.002 - Math.cos(a) * 0.033, z + 0.005 + (s * Math.sin(a) * 0.044) ** 2 * 2.6], turn: [0, -s * Math.sin(a) * 0.3, s * (a + 0.9)] });
      }
    }
  },

  chips(p, y0) {
    const colors = [0x9c1424, 0x123a86, 0x141418, 0x10662c, 0x9c1424];
    colors.forEach((color, i) => {
      const x = (noise(i, 1, 1) - 0.5) * 0.014;
      const z = (noise(i, 2, 5) - 0.5) * 0.014;
      const turn = noise(i, 7, 3) * TAU;
      const spots = (v) => (Math.cos((Math.atan2(v.x - x, v.z - z) + turn) * 6) > 0.72 ? 0xf2ece0 : color);
      p.add(lathe([[0.0005, -0.012], [0.07, -0.012], [0.074, -0.008], [0.074, 0.008], [0.07, 0.012], [0.062, 0.012], [0.06, 0.0108], [0.0005, 0.0108]], { around: 144 }),
        (v) => (Math.hypot(v.x - x, v.z - z) > 0.06 ? spots(v) : color), 'lacquer', { at: [x, y0 + 0.0125 + i * 0.0248, z] });
    });
    const inlay = once('inlay', () => printed(picture(256, 256, (g) => {
      g.fillStyle = '#f2ece0';
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#9c1424';
      g.lineWidth = 12;
      g.setLineDash([22, 14]);
      g.beginPath();
      g.arc(128, 128, 112, 0, TAU);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 4;
      g.beginPath();
      g.arc(128, 128, 90, 0, TAU);
      g.stroke();
      g.fillStyle = '#1a1410';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 76px Georgia';
      g.fillText('500', 128, 134);
      g.font = 'bold 24px Georgia';
      g.fillText('CASINO', 128, 76);
    }), 0.35));
    const x = (noise(4, 1, 1) - 0.5) * 0.014;
    const z = (noise(4, 2, 5) - 0.5) * 0.014;
    p.extra(new THREE.CircleGeometry(0.056, 48), inlay, { at: [x, y0 + 0.0125 + 4 * 0.0248 + 0.0112, z], turn: [-Math.PI / 2, 0, Math.PI + 0.4] });
  },

  goldbar(p, y0) {
    const g = pillow(0.352, 0.092, 0.164, 0.011, 12);
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const k = at.getY(i) / 0.092 + 0.5;
      at.setXYZ(i, at.getX(i) * (1 - 0.13 * k), at.getY(i), at.getZ(i) * (1 - 0.2 * k));
    }
    g.computeVertexNormals();
    p.add(g, (v) => blend(0xf2c048, 0xffdc74, fbm(v, 14) * 1.4 - 0.2), 'gold', { at: [0, y0 + 0.046, 0] });
    const stamp = once('stamp', () => printed(picture(512, 224, (c, w, h) => {
      c.fillStyle = '#eabb48';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = c.fillStyle = '#7a5610';
      c.textAlign = 'center';
      c.lineWidth = 6;
      c.strokeRect(18, 18, w - 36, h - 36);
      c.font = 'bold 40px Georgia';
      c.fillText('SNOOTY MINT', w / 2, 70);
      c.font = 'bold 60px Georgia';
      c.fillText('999.9', w / 2, 134);
      c.font = '32px Georgia';
      c.fillText('FINE GOLD · 1 KILO', w / 2, 182);
    }), 0.3, 1));
    p.extra(new THREE.PlaneGeometry(0.25, 0.108), stamp, { at: [0, y0 + 0.0925, 0], turn: read });
  },

  crown(p) {
    const gold = 0xf8cc60;
    p.add(lathe([[0.108, -0.098], [0.124, -0.098], [0.127, -0.088], [0.123, -0.048], [0.128, -0.042], [0.124, -0.034], [0.11, -0.038], [0.108, -0.098]], { around: 96 }), gold, 'gold');
    for (const [y, r, n] of [[-0.092, 0.127, 52], [-0.039, 0.128, 52]]) {
      for (let i = 0; i < n; i++) p.add(ball(0.0058, 8), 0xf6eee0, 'pearl', { at: [Math.sin((i / n) * TAU) * r, y, Math.cos((i / n) * TAU) * r] });
    }
    const stones = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const big = i % 3 === 0;
      const tints = [RUBY, SAPPHIRE, EMERALD][i % 3];
      const stone = gem(big ? 0.0185 : 0.012, tints, { sides: big ? 8 : 6, depth: 0.5, crown: 0.55, squash: big ? 1.3 : 1 });
      place(stone, { turn: [Math.PI / 2, 0, 0] });
      place(stone, { at: [Math.sin(a) * 0.1262, -0.067, Math.cos(a) * 0.1262], turn: [0, a, 0] });
      stones.push(stone);
      if (big) p.add(ring(0.02, 0.0036, 24), gold, 'gold', { at: [Math.sin(a) * 0.127, -0.067, Math.cos(a) * 0.127], turn: [0, a, 0], size: [0.85, 1.2, 1] });
    }
    p.extra(cluster(stones), jewels(0x14040c));
    // Crosses and lilies stand round the rim.
    const cross = [[-0.007, 0], [0.007, 0], [0.005, 0.022], [0.024, 0.015], [0.024, 0.043], [0.006, 0.036], [0.012, 0.058], [-0.012, 0.058], [-0.006, 0.036], [-0.024, 0.043], [-0.024, 0.015], [-0.005, 0.022]];
    const lily = [[-0.006, 0], [0.006, 0], [0.008, 0.018], [0.02, 0.012], [0.032, 0.022], [0.028, 0.038], [0.018, 0.028], [0.009, 0.03], [0.011, 0.044], [0, 0.062], [-0.011, 0.044], [-0.009, 0.03], [-0.018, 0.028], [-0.028, 0.038], [-0.032, 0.022], [-0.02, 0.012], [-0.008, 0.018]];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      p.add(slab(i % 2 ? lily : cross, 0.008, 0.002), gold, 'gold', { at: [Math.sin(a) * 0.119, -0.036, Math.cos(a) * 0.119], turn: [0, a, 0] });
      p.add(ball(0.0062, 10), i % 2 ? 0xf6eee0 : 0xc0102c, i % 2 ? 'pearl' : 'lacquer', { at: [Math.sin(a) * 0.125, -0.008, Math.cos(a) * 0.125] });
    }
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const arch = new THREE.CatmullRomCurve3([[1, -0.035], [0.95, 0.03], [0.55, 0.066], [0, 0.052], [-0.55, 0.066], [-0.95, 0.03], [-1, -0.035]].map(([k, y]) => V(x * k * 0.118, y, z * k * 0.118)));
      p.add(hose(arch.getPoints(20), 0.0062, { along: 80, around: 10 }), gold, 'gold');
      for (let i = 1; i < 14; i++) p.add(ball(0.0042, 8), 0xf6eee0, 'pearl', { at: arch.getPointAt(i / 14).add(V(0, 0.0072, 0)).toArray() });
    }
    p.add(ball(0.017, 20), gold, 'gold', { at: [0, 0.073, 0] });
    p.add(bar(0.006, 0.034, 0.006), gold, 'gold', { at: [0, 0.103, 0] });
    p.add(bar(0.022, 0.006, 0.006), gold, 'gold', { at: [0, 0.107, 0] });
    p.add(blob(0.108, 0.082, 0.108, (d, v) => { if (v.y < 0) v.y *= 0.15; v.multiplyScalar(1 + 0.02 * Math.sin(Math.atan2(d.x, d.z) * 8)); }, 48), 0x6a0620, 'velvet', { at: [0, -0.05, 0] });
    p.add(lathe([[0.103, -0.11], [0.122, -0.11], [0.129, -0.104], [0.122, -0.097], [0.103, -0.097]], { around: 96, shape: (a, y) => 1 + 0.014 * (noise(a * 30, y * 300, 1) - 0.5) }), 0xf2efe6, 'cloth');
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      p.add(blob(0.0032, 0.0056, 0.0026, null, 8), 0x100c0c, 'velvet', { at: [Math.sin(a) * 0.129, -0.104, Math.cos(a) * 0.129], turn: [0, a, i % 2 ? 0.2 : -0.2] });
    }
  },

  painting(p, y0, [w, h, d]) {
    for (const [x, y, bw, bh] of [[0, h / 2 - 0.018, w, 0.036], [0, -h / 2 + 0.018, w, 0.036], [-w / 2 + 0.018, 0, 0.036, h - 0.072], [w / 2 - 0.018, 0, 0.036, h - 0.072]]) p.add(pillow(bw, bh, d * 0.85, 0.008, 6), 0x151210, 'lacquer', { at: [x, y, 0] });
    for (const [x, y, bw, bh] of [[0, h / 2 - 0.04, w - 0.072, 0.008], [0, -h / 2 + 0.04, w - 0.072, 0.008], [-w / 2 + 0.04, 0, 0.008, h - 0.088], [w / 2 - 0.04, 0, 0.008, h - 0.088]]) p.add(bar(bw, bh, 0.016), 0xf7cb60, 'gold', { at: [x, y, -d * 0.36] });
    const art = once('art', () => printed(picture(640, 480, (g) => {
      const random = (i) => noise(i * 7.13, i * 3.7, 2.2);
      g.fillStyle = '#e9e2d0';
      g.fillRect(0, 0, 640, 480);
      const palette = ['#b8231c', '#16469c', '#e0a012', '#14120f', '#3b7a5a', '#d8602a'];
      for (let i = 0; i < 260; i++) { // the ground, in dry strokes
        g.strokeStyle = `rgba(${i % 2 ? '120,104,80' : '255,252,240'},0.16)`;
        g.lineWidth = 6 + random(i) * 18;
        g.beginPath();
        const [x, y] = [random(i + 1) * 700 - 30, random(i + 2) * 520 - 20];
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 50, y + (random(i + 3) - 0.5) * 50, x + 100 * random(i + 4), y + (random(i + 5) - 0.5) * 40);
        g.stroke();
      }
      const patch = (color, points) => {
        g.fillStyle = color;
        g.beginPath();
        points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y));
        g.fill();
      };
      patch(palette[1], [[330, 190], [520, 150], [560, 360], [360, 390]]);
      patch(palette[2], [[90, 300], [260, 270], [230, 420], [70, 400]]);
      g.fillStyle = palette[0];
      g.beginPath();
      g.arc(200, 170, 96, 0, TAU);
      g.fill();
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        g.strokeStyle = palette[i % palette.length];
        g.lineWidth = i < 3 ? 16 : 5;
        g.beginPath();
        g.moveTo(random(i + 20) * 640, random(i + 30) * 480);
        g.bezierCurveTo(random(i + 40) * 640, random(i + 50) * 480, random(i + 60) * 640, random(i + 70) * 480, random(i + 80) * 640, random(i + 90) * 480);
        g.stroke();
      }
      for (let i = 0; i < 500; i++) {
        g.fillStyle = palette[i % palette.length];
        g.globalAlpha = 0.5;
        g.fillRect(random(i + 100) * 640, random(i + 200) * 480, 2 + random(i + 300) * 3, 2 + random(i + 400) * 3);
      }
      g.globalAlpha = 1;
    }), 0.45));
    p.extra(new THREE.PlaneGeometry(w - 0.072, h - 0.072), art, { at: [0, 0, -d * 0.3], turn: [0, Math.PI, 0] });
  },

  champagne(p, y0) {
    bottle(p, y0, { glassColor: 0x0d2614, foil: 0xf7cb60, label: ['CUVÉE', 'SNOOTY', 'Brut · 1924'], paper: '#efe6cf', ink: '#2a2008', champagne: true });
  },

  bottle(p, y0) {
    bottle(p, y0, { glassColor: 0x17301c, foil: 0x7a0c14, label: ['CHÂTEAU', 'RACOON', 'Vieilles Poubelles'], paper: '#f4eedc', ink: '#5a1216', champagne: false });
  },

  table(p, y0, [w, h]) {
    const r = w / 2;
    const top = y0 + h; // things rest here
    const cloth = [[0.0005, top], [r - 0.012, top], [r, top - 0.004], [r + 0.006, top - 0.018]];
    for (let i = 1; i <= 14; i++) cloth.push([r + 0.006 + i * 0.0012, top - 0.018 - i * 0.023]);
    // Folds that deepen towards the hem, no two the same.
    const folds = (a, y) => {
      const fall = step(0.012, 0.3, top - y);
      return 1 + fall * (0.085 * Math.sin(a * 13 + Math.sin(a * 3) * 1.6) + 0.03 * Math.sin(a * 29 + 1.3) - 0.02);
    };
    const linen = lathe(cloth, { around: 208, shape: folds });
    p.add(linen, 0xf2ede2, 'cloth');
    p.add(inside(linen), 0xcfc8bb, 'cloth');
    p.add(lathe([[0.0005, y0], [0.255, y0], [0.262, y0 + 0.014], [0.24, y0 + 0.03], [0.08, y0 + 0.052], [0.05, y0 + 0.09], [0.042, y0 + 0.14], [0.066, y0 + 0.2], [0.07, y0 + 0.23], [0.04, y0 + 0.3], [0.03, y0 + 0.42], [0.03, y0 + 0.68], [0.052, y0 + 0.74], [0.048, y0 + 0.78], [0.09, y0 + 0.87], [0.0005, y0 + 0.88]], { around: 56 }),
      (v) => blend(0x1c0c04, 0x4e2812, fbm(V(v.x * 5, v.y * 0.5, v.z * 5), 10) * 1.8 - 0.4), 'wood');
  },

  lobster(p, y0) {
    const shell = (v) => {
      const c = blend(0x6e0904, 0xd8361a, fbm(v, 38) * 1.9 - 0.45);
      return c.lerp(hex(0xf08a3a), step(0.66, 0.82, fbm(v, 95)) * 0.6);
    };
    const s9 = { size: [0.9, 0.9, 0.9] };
    const at = (x, y, z) => ({ at: [x * 0.9, y0 + y * 0.9, z * 0.9], ...s9 });
    const tube = (points, radius, options) => p.add(hose(points.map(([x, y, z]) => V(x * 0.9, y0 + y * 0.9, z * 0.9)), radius, options), shell, 'skinRoast');
    p.add(blob(0.062, 0.046, 0.102, (d, v) => {
      v.x *= 1 - 0.3 * step(0.2, 1, -d.z);
      v.addScaledVector(d, -0.004 * Math.exp(-(((d.z + 0.15) / 0.07) ** 2))); // the groove behind the head
    }, 56), shell, 'skinRoast', at(0, 0.056, -0.035));
    tube([[0, 0.078, -0.12], [0, 0.092, -0.155], [0, 0.096, -0.175]], (t) => 0.008 * (1 - t) + 0.0008, { along: 12, around: 8 });
    for (let i = 0; i < 6; i++) {
      const r = 0.056 - i * 0.0048;
      p.add(blob(r * 1.08, r * 0.7, 0.025, (d, v) => { if (v.y < -0.012) v.y = -0.012 + (v.y + 0.012) * 0.3; }, 36), shell, 'skinRoast', at(0, 0.05 - i * 0.0045, 0.07 + i * 0.03));
    }
    for (let k = -2; k <= 2; k++) {
      p.add(blob(0.02, 0.0045, 0.042, (d, v) => { v.x *= 0.55 + 0.45 * clamp01(d.z + 0.5); }, 20), shell, 'skinRoast',
        { at: [Math.sin(k * 0.42) * 0.038 * 0.9, y0 + 0.018 - Math.abs(k) * 0.001, (0.24 + Math.cos(k * 0.42) * 0.03) * 0.9], turn: [0, k * 0.42, 0], ...s9 });
    }
    for (const s of [-1, 1]) {
      tube([[s * 0.035, 0.04, -0.09], [s * 0.096, 0.052, -0.118], [s * 0.098, 0.044, -0.178]], (t) => 0.013 + 0.006 * Math.abs(Math.sin(t * Math.PI * 2)), { along: 24, around: 12 });
      p.add(blob(0.041, 0.027, 0.056, (d, v) => { v.x += s * 0.008 * step(0, 1, -d.z); }, 36), shell, 'skinRoast', { at: [s * 0.102 * 0.9, y0 + 0.046 * 0.9, -0.214 * 0.9], turn: [0, -s * 0.12, 0], ...s9 });
      tube([[s * 0.122, 0.048, -0.246], [s * 0.128, 0.048, -0.284], [s * 0.098, 0.048, -0.312]], (t) => 0.017 * (1 - t) + 0.0018, { along: 20, around: 12, flat: 0.75 });
      tube([[s * 0.087, 0.046, -0.252], [s * 0.082, 0.046, -0.282], [s * 0.09, 0.046, -0.302]], (t) => 0.0105 * (1 - t) + 0.0012, { along: 16, around: 10, flat: 0.75 });
      for (let k = 0; k < 4; k++) tube([[s * 0.042, 0.035, -0.05 + k * 0.036], [s * 0.1, 0.052, -0.038 + k * 0.047], [s * 0.132, 0.004, -0.02 + k * 0.058]], (t) => 0.0078 - 0.0058 * t, { along: 16, around: 8 });
      tube([[s * 0.014, 0.078, -0.13], [s * 0.08, 0.13, -0.2], [s * 0.155, 0.09, -0.09], [s * 0.168, 0.025, 0.08]], (t) => 0.0032 - 0.0022 * t, { along: 48, around: 6 });
      tube([[s * 0.022, 0.078, -0.105], [s * 0.028, 0.092, -0.128]], 0.0052, { along: 6, around: 8 });
      p.add(ball(0.0098, 14), 0x08060a, 'lacquer', at(s * 0.029, 0.096, -0.133));
    }
  },

  vase(p, y0) {
    const spline = new THREE.SplineCurve([[0.0005, 0], [0.095, 0], [0.104, 0.02], [0.158, 0.12], [0.17, 0.21], [0.14, 0.315], [0.072, 0.395], [0.058, 0.45], [0.07, 0.505], [0.098, 0.546]].map(([r, y]) => new THREE.Vector2(r, y)));
    const points = spline.getSpacedPoints(90).map((q) => [Math.max(0.0005, q.x), y0 + q.y]);
    const china = once('china', () => {
      const t = picture(2048, 1024, (g, w, h) => {
        g.fillStyle = '#eef1f4';
        g.fillRect(0, 0, w, h);
        const blue = '#163a86';
        g.strokeStyle = g.fillStyle = blue;
        const band = (y, tall) => { // a key pattern between two rules
          g.fillRect(0, y - tall / 2 - 8, w, 7);
          g.fillRect(0, y + tall / 2 + 1, w, 7);
          g.lineWidth = 7;
          for (let x = 0; x < w; x += tall * 1.6) {
            g.beginPath();
            g.moveTo(x, y + tall / 2 - 4);
            g.lineTo(x, y - tall / 2 + 4);
            g.lineTo(x + tall, y - tall / 2 + 4);
            g.lineTo(x + tall, y + tall / 5);
            g.lineTo(x + tall / 2, y + tall / 5);
            g.lineTo(x + tall / 2, y - tall / 8);
            g.stroke();
          }
        };
        band(h * 0.86, 40);
        band(h * 0.2, 34);
        const bloom = (x, y, r) => {
          for (let ring = 0; ring < 2; ring++) {
            for (let i = 0; i < 9 - ring * 3; i++) {
              const a = (i / (9 - ring * 3)) * TAU + ring;
              g.globalAlpha = ring ? 1 : 0.75;
              g.beginPath();
              g.ellipse(x + Math.cos(a) * r * (0.62 - ring * 0.3), y + Math.sin(a) * r * (0.62 - ring * 0.3), r * (0.4 - ring * 0.16), r * 0.19, a, 0, TAU);
              g.fill();
            }
          }
          g.globalAlpha = 1;
          g.beginPath();
          g.arc(x, y, r * 0.13, 0, TAU);
          g.fill();
        };
        for (let i = 0; i < 4; i++) {
          const x = i * (w / 4) + 180;
          const y = h * (i % 2 ? 0.55 : 0.47);
          g.lineWidth = 9;
          g.beginPath();
          g.moveTo(x - 260, h * 0.62);
          g.bezierCurveTo(x - 160, h * 0.36, x - 60, h * 0.72, x, y);
          g.bezierCurveTo(x + 70, y - 160, x + 190, y + 60, x + 250, h * 0.38);
          g.stroke();
          bloom(x, y, 110);
          bloom(x + 250, h * (i % 2 ? 0.34 : 0.66), 52);
          for (let k = 0; k < 16; k++) {
            g.globalAlpha = 0.8;
            g.beginPath();
            g.ellipse(x - 240 + k * 31, h * 0.54 + Math.sin(k * 2.2 + i) * 95, 25, 9, k * 1.3, 0, TAU);
            g.fill();
          }
          g.globalAlpha = 1;
        }
        for (let x = 0; x < w; x += 76) { // petals round the foot and neck
          for (const [y, tall] of [[h * 0.02, 90], [h * 0.93, -60]]) {
            g.beginPath();
            g.moveTo(x, y);
            g.quadraticCurveTo(x + 38, y + tall * 1.6, x + 70, y);
            g.fill();
          }
        }
      });
      t.wrapS = THREE.RepeatWrapping;
      return printed(t, 0.08);
    });
    p.extra(lathe(points, { around: 80 }), china);
    p.add(lathe([[0.092, y0 + 0.546], [0.06, y0 + 0.5], [0.048, y0 + 0.45], [0.062, y0 + 0.39], [0.0005, y0 + 0.37]], { around: 64 }), 0x1a2440, 'porcelain');
    p.add(ring(0.096, 0.0052, 72), 0xf7cb60, 'gold', { at: [0, y0 + 0.548, 0], turn: flat });
    p.add(ring(0.099, 0.0042, 72), 0xf7cb60, 'gold', { at: [0, y0 + 0.006, 0], turn: flat });
  },

  plate(p, y0) {
    const profile = [[0.0005, 0.006], [0.11, 0.006], [0.115, 0.001], [0.126, 0], [0.136, 0.006], [0.168, 0.032], [0.17, 0.037], [0.166, 0.04]];
    for (let r = 0.163; r >= 0.126; r -= 0.0037) profile.push([r, 0.016 + 0.022 * ((r - 0.126) / 0.04)]);
    for (let r = 0.122; r >= 0; r -= 0.0041) profile.push([Math.max(0.0005, r), r > 0.11 ? 0.0145 : 0.0135]);
    p.add(lathe(profile.map(([r, y]) => [r, y0 + y]), { around: 192 }), (v) => {
      const r = Math.hypot(v.x, v.z);
      const a = Math.atan2(v.x, v.z);
      if (r > 0.162) return 0xf7cb60;
      if (r > 0.143 && r < 0.155) return Math.cos(a * 36) > 0.3 ? 0x163a86 : 0xbcc8e0;
      if (r > 0.117 && r < 0.122) return 0x163a86;
      if (r < 0.012) return 0xf7cb60;
      if (r < 0.026 + 0.024 * Math.abs(Math.cos(a * 4))) return r < 0.022 ? 0x8aa0cc : 0x163a86;
      return 0xf4f4f0;
    }, 'porcelain');
  },

  bone(p) {
    const old = (v) => blend(0x8f7448, 0xe8dab8, fbm(v, 22) * 1.9 - 0.4);
    p.add(hose([[-0.25, 0, 0], [-0.1, 0.006, 0], [0.1, -0.006, 0], [0.25, 0, 0]], (t) => 0.027 + 0.018 * Math.abs(t * 2 - 1) ** 3, { along: 48, around: 20, flat: 0.92 }), old, 'bone');
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) p.add(blob(0.04, 0.038, 0.035, (d, v) => { v.addScaledVector(d, (fbm(v, 60) - 0.5) * 0.008); }, 28), old, 'bone', { at: [s * 0.268, k * 0.002, k * 0.024] });
      p.add(blob(0.055, 0.042, 0.047, (d, v) => { v.addScaledVector(d, (fbm(v, 50) - 0.5) * 0.01); }, 28), old, 'bone', { at: [s * 0.235, 0, 0] });
    }
  },

  sandbag(p, y0) {
    const burlap = (v) => blend(0x7a5e34, 0xbc9c66, fbm(v, 45) + (noise(v.x * 420, v.y * 420, v.z * 420) - 0.5) * 0.8 - 0.05);
    p.add(blob(0.128, 0.086, 0.102, (d, v) => {
      if (v.y < -0.045) v.y = -0.045 + (v.y + 0.045) * 0.25;
      v.addScaledVector(d, (fbm(v, 22) - 0.5) * 0.022);
    }, 56), burlap, 'cloth', { at: [-0.018, y0 + 0.078, 0] });
    p.add(hose([[0.075, y0 + 0.1, 0], [0.118, y0 + 0.133, 0], [0.14, y0 + 0.152, 0], [0.155, y0 + 0.178, 0]], (t) => 0.042 - 0.024 * step(0, 0.6, t) + 0.016 * step(0.75, 1, t), { along: 32, around: 24, lobes: (a, t) => 1 + 0.14 * Math.sin(a * 7) * t }), burlap, 'cloth');
    for (let k = 0; k < 3; k++) p.add(ring(0.022, 0.0042, 24), 0x5a4020, 'cloth', { at: [0.128 + k * 0.0052, y0 + 0.141 + k * 0.0048, 0], turn: [Math.PI / 2, 0.85, 0] });
    for (let i = -4; i <= 4; i++) p.add(bar(0.0042, 0.0032, 0.028), 0x4a3418, 'cloth', { at: [i * 0.022 - 0.022, y0 + 0.158 - i * i * 0.0021, 0], turn: [0, 0.25, -i * 0.11] });
  },
};

// A velvet cushion with a gold cord, for a stone to rest on.
function cushion(p, y0, color, size = 1) {
  p.add(pillow(0.175 * size, 0.052 * size, 0.175 * size, 0.022 * size, 10), color, 'velvet', { at: [0, y0 + 0.026 * size, 0] });
  const h = 0.0785 * size;
  const around = [[-h, -h + 0.02], [-h + 0.02, -h], [h - 0.02, -h], [h, -h + 0.02], [h, h - 0.02], [h - 0.02, h], [-h + 0.02, h], [-h, h - 0.02]].map(([x, z]) => V(x * 1.085, y0 + 0.027 * size, z * 1.085));
  p.add(hose(around, 0.0042 * size, { closed: true, along: 96, around: 10, lobes: (a, t) => 1 + 0.22 * Math.sin(a * 2 + t * 400) }), 0xf7cb60, 'gold');
}

function duckling(p, base, k, look) {
  const near = (d, x, y, z, spread) => Math.exp(-(1 - d.dot(V(x, y, z).normalize())) / spread);
  const at = (x, y, z) => ({ at: [x * k, base + y * k, z * k], size: [k, k, k] });
  p.add(blob(0.1, 0.08, 0.128, (d, v) => {
    const tail = near(d, 0, 0.45, 0.9, 0.05);
    v.y += 0.04 * tail;
    v.z += 0.028 * tail;
    v.x *= 1 - 0.5 * tail;
    v.addScaledVector(d, 0.008 * near(d, 0, -0.1, -1, 0.15));
    if (v.y < -0.058) v.y = -0.058 + (v.y + 0.058) * 0.25;
  }, 40), look.body, look.made, at(0, 0.064, 0.018));
  p.add(hose([[0, 0.085, -0.055], [0, 0.135, -0.08], [0, 0.18, -0.07]].map(([x, y, z]) => V(x, y, z)), (t) => 0.05 - 0.016 * t, { along: 24, around: 20 }), look.body, look.made, at(0, 0, 0));
  p.add(blob(0.058, 0.055, 0.064, (d, v) => { v.addScaledVector(d, 0.006 * (near(d, 0.8, -0.3, -0.5, 0.08) + near(d, -0.8, -0.3, -0.5, 0.08))); }, 32), look.body, look.made, at(0, 0.198, -0.072));
  p.add(blob(0.029, 0.0105, 0.044, (d, v) => { v.x *= 1 + 0.25 * step(0, 1, -d.z); v.y += 0.006 * step(0.3, 1, -d.z); }, 32), look.bill, look.made, at(0, 0.19, -0.136));
  p.add(blob(0.023, 0.007, 0.034, null, 24), look.bill, look.made, at(0, 0.177, -0.128));
  for (const s of [-1, 1]) {
    p.add(blob(0.024, 0.05, 0.09, (d, v) => {
      v.y *= 1 - 0.55 * step(0, 1, d.z);
      v.x += s * 0.0035 * Math.sin(d.y * 22) * step(-0.2, 0.6, d.z);
    }, 32), look.wing, look.made, { at: [s * 0.086 * k, base + 0.082 * k, 0.032 * k], turn: [-0.2, 0, 0], size: [k, k, k] });
    p.add(ball(0.0095, 16), look.eye, 'lacquer', at(s * 0.045, 0.213, -0.106));
    p.add(ball(0.0028, 8), 0xffffff, 'lacquer', at(s * 0.0485, 0.2165, -0.1145));
  }
}

function bottle(p, y0, look) {
  const profile = look.champagne
    ? [[0.0005, 0.022], [0.04, 0.004], [0.064, 0], [0.07, 0.012], [0.07, 0.2], [0.066, 0.232], [0.046, 0.272], [0.029, 0.31], [0.025, 0.362], [0.029, 0.372], [0.0005, 0.374]]
    : [[0.0005, 0.02], [0.038, 0.004], [0.064, 0], [0.069, 0.012], [0.069, 0.222], [0.064, 0.25], [0.032, 0.285], [0.024, 0.31], [0.023, 0.378], [0.027, 0.386], [0.0005, 0.388]];
  p.add(lathe(profile.map(([r, y]) => [r, y0 + y]), { around: 64 }), look.glassColor, 'porcelain');
  const top = look.champagne ? 0.388 : 0.4;
  p.add(lathe([[0.031, y0 + 0.296], [0.0272, y0 + 0.312], [0.0262, y0 + 0.362], [0.0312, y0 + 0.374], [0.03, y0 + top - 0.004], [0.0005, y0 + top]], { around: 64, shape: look.champagne ? (a, y) => 1 + 0.07 * (noise(a * 9, y * 160, 1) - 0.5) : null }), look.foil, look.champagne ? 'brass' : [0.3, 0.8, 5, 0]);
  if (look.champagne) {
    p.add(lathe([[0.022, y0 + 0.386], [0.027, y0 + 0.398], [0.02, y0 + 0.414], [0.0005, y0 + 0.417]]), 0xf7cb60, 'brass');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      p.add(hose([[Math.sin(a) * 0.031, y0 + 0.374, Math.cos(a) * 0.031], [Math.sin(a) * 0.029, y0 + 0.402, Math.cos(a) * 0.029], [Math.sin(a) * 0.006, y0 + 0.419, Math.cos(a) * 0.006]], 0.0016, { along: 16, around: 6 }), 0xe4e7ec, 'silver');
    }
    p.add(ring(0.0305, 0.0019, 32), 0xe4e7ec, 'silver', { at: [0, y0 + 0.376, 0], turn: flat });
  }
  const label = once(`label ${look.label[1]}`, () => {
    const t = picture(1024, 256, (g, w, h) => {
      g.fillStyle = look.paper;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = g.fillStyle = look.ink;
      g.textAlign = 'center';
      for (const x of [w * 0.5, 0, w]) {
        g.lineWidth = 4;
        g.strokeRect(x - 150, 16, 300, h - 32);
        g.font = '34px Georgia';
        g.fillText(look.label[0], x, 70);
        g.font = 'bold 56px Georgia';
        g.fillText(look.label[1], x, 148);
        g.font = 'italic 28px Georgia';
        g.fillText(look.label[2], x, 210);
      }
    });
    return printed(t, 0.7);
  });
  p.extra(lathe([[0.0712, y0 + 0.07], [0.0712, y0 + 0.17]], { around: 64 }), label);
}

// A tiny marble figure on a plinth: one of the guests, turned to stone.
let plinth = null;
function statuette(y0) {
  if (!plinth) {
    const p = new Piece();
    p.add(pillow(0.17, 0.066, 0.17, 0.006, 8), (v) => blend(0x17181c, 0x4a4c58, fbm(v, 30) * 1.6 - 0.35), 'porcelain', { at: [0, y0 + 0.033, 0] });
    p.add(pillow(0.135, 0.018, 0.135, 0.004, 6), 0xf7cb60, 'gold', { at: [0, y0 + 0.072, 0] });
    plinth = p.build();
  }
  const group = plinth.clone();
  loadPerson('guest1').then((template) => {
    const figure = makePerson('guest1', template, { kind: 'guest' });
    const scale = 0.46 / template.meta.height;
    figure.root.scale.setScalar(scale);
    figure.root.position.y = y0 + 0.081;
    figure.bone.hips.position.x += 0.02;
    figure.bone.hips.rotation.z = 0.04;
    figure.bone.thighR.rotation.z = -0.1;
    figure.bone.head.rotation.set(0.1, 0.35, -0.06);
    figure.bone.forearmR.rotateX(0.9);
    figure.root.traverse((m) => {
      if (!m.isMesh) return;
      m.material = marbled(m.material);
    });
    group.add(figure.root);
  }).catch(() => {});
  return group;
}

// White marble, veined, cut to the shape of whatever it replaces.
const stones = new WeakMap();
function marbled(original) {
  if (!stones.has(original)) {
    const m = new THREE.MeshStandardMaterial({ color: 0xf2efe8, map: original.map, alphaTest: original.alphaTest, side: original.side, roughness: 0.22 });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n varying vec3 vStone;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vStone = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vStone;
          float stoneHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float stoneNoise(vec3 p) {
            vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(stoneHash(i), stoneHash(i + vec3(1, 0, 0)), f.x), mix(stoneHash(i + vec3(0, 1, 0)), stoneHash(i + vec3(1, 1, 0)), f.x), f.y),
              mix(mix(stoneHash(i + vec3(0, 0, 1)), stoneHash(i + vec3(1, 0, 1)), f.x), mix(stoneHash(i + vec3(0, 1, 1)), stoneHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float swirl = stoneNoise(vStone * 5.0) + 0.5 * stoneNoise(vStone * 13.0);
          float vein = 1.0 - smoothstep(0.0, 0.09, abs(sin(vStone.y * 7.0 + vStone.x * 4.0 + swirl * 5.0)));
          diffuseColor.rgb = diffuse * (1.0 - 0.32 * vein * stoneNoise(vStone * 3.0)) * (0.93 + 0.07 * swirl);`);
    };
    m.customProgramCacheKey = () => 'marble';
    stones.set(original, m);
  }
  return stones.get(original);
}

// The waiter's silver salver and three glasses of champagne.
let served = null;
export function salver() {
  if (!served) {
    const p = new Piece();
    p.add(lathe([[0.0005, -0.012], [0.235, -0.012], [0.262, 0.012], [0.272, 0.028], [0.258, 0.03], [0.236, 0.012], [0.0005, 0.006]], { around: 72 }), 0xeceef0, 'silver');
    p.add(ring(0.268, 0.006, 96), 0xf6f7f9, 'silver', { at: [0, 0.027, 0], turn: flat });
    for (const [x, z] of [[-0.11, 0], [0.09, 0.085], [0.07, -0.11]]) {
      const at = [x, 0.006, z];
      p.extra(lathe([[0.0005, 0], [0.033, 0], [0.031, 0.004], [0.006, 0.009], [0.0032, 0.02], [0.0032, 0.072], [0.009, 0.084], [0.023, 0.108], [0.027, 0.14], [0.024, 0.19]], { around: 32 }), glass(0xf2f8fa, 0.2), { at });
      p.add(lathe([[0.0005, 0.086], [0.008, 0.088], [0.0215, 0.108], [0.0253, 0.14], [0.0243, 0.163], [0.0005, 0.163]], { around: 32 }), (v) => blend(0xc89018, 0xf6d468, (v.y - 0.09) * 11 + noise(v.x * 900, v.y * 500, v.z * 900) - 0.5), 'lacquer', { at });
    }
    served = p.build();
  }
  return served.clone();
}

// ------------------------------------------------------------------ making one
const built = new Map();
// A realistic stand-in for an item (null if it keeps its own look).
export function realItem(type) {
  const size = ITEMS[type]?.size;
  if (!size) return null;
  const y0 = -size[1] / 2;
  if (type === 'statuette') return statuette(y0);
  if (!BUILD[type]) return null;
  if (!built.has(type)) {
    const p = new Piece();
    BUILD[type](p, y0, size);
    built.set(type, p.build());
  }
  return built.get(type).clone(); // shares the shapes and materials
}
export const REAL_ITEMS = [...Object.keys(BUILD), 'statuette'];
