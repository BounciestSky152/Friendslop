// The Black Market's gadgets, for real: a banana skin, a furry wind-up mouse
// with a brass key, and a stink bomb's fumes over its broken bottle.
import * as THREE from '../../vendor/three.module.js';
import { Piece, V, TAU, blend, noise, fbm, step, lathe, blob, ball, hose, slab, blade, inside, picture } from './craft.js';

function banana(p) {
  // Ripe yellow with ridges, freckles and bruises; green at the stalk end.
  const speckled = (t, v, seed) => {
    const c = blend(0xdc9e08, 0xf8d030, fbm(V(t * 5, v * 1.3, seed), 1.9) * 1.8 - 0.35);
    if (Math.abs(Math.abs(v) - 0.5) < 0.07) c.multiplyScalar(0.8); // the ridges
    const freckle = noise(t * 23 + seed * 7, v * 5.3 + t * 3, 3) * noise(t * 61, v * 13 + seed, 9);
    c.lerp(new THREE.Color(0x4a2a06), step(0.42, 0.62, freckle) * 0.85);
    c.lerp(new THREE.Color(0x6a4408), step(0.62, 0.85, noise(t * 6 + seed * 3, v * 2, 5)) * 0.45);
    if (t < 0.18) c.lerp(new THREE.Color(0x9aa82c), 1 - t / 0.18);
    if (t > 0.9) c.lerp(new THREE.Color(0x2c1a06), (t - 0.9) / 0.1);
    return c;
  };
  // Cream pith, stringy along its length.
  const pith = (t, v, seed) => {
    const c = blend(0xd9b866, 0xf6e6ac, noise(v * 11 + seed, t * 2.5, 1) * 1.5 - 0.25);
    if (noise(v * 17 + seed * 5, t * 1.6, 4) > 0.68) c.multiplyScalar(0.86);
    if (t > 0.86) c.lerp(new THREE.Color(0x8a6a22), (t - 0.86) / 0.14);
    return c;
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4 + (noise(i, 2, 8) - 0.5) * 0.35;
    const out = V(Math.cos(a), 0, Math.sin(a));
    const at = (r, y, bend = 0) => out.clone().multiplyScalar(r).add(V(-out.z * bend, y, out.x * bend));
    const long = 0.215 + 0.035 * noise(i, 4, 4);
    const bend = (noise(i, 9, 1) - 0.5) * 0.07;
    // Two flaps lie skin up, two have flopped over to show the pith.
    const over = i % 2 === 1;
    const path = [at(0.004, 0.066), at(long * 0.25, 0.06), at(long * 0.52, 0.02, bend * 0.5), at(long * 0.8, 0.008, bend), at(long, over ? 0.008 : 0.018, bend * 1.4)];
    const width = (t) => 0.048 * Math.sin(Math.PI * (0.1 + 0.86 * t)) ** 0.8 + 0.002;
    const shape = { along: 40, across: 12, cup: over ? 0.36 : -0.36 };
    const up = blade(path, width, { ...shape, paint: (t, v) => (over ? pith(t, v, i) : speckled(t, v, i)) });
    const under = inside(blade(path, width, { ...shape, lift: -0.006, paint: (t, v) => (over ? speckled(t, v, i) : pith(t, v, i)) }));
    p.add(up, null, over ? [0.6, 0, 0, 0] : [0.34, 0, 6, 0]);
    p.add(under, null, over ? [0.34, 0, 6, 0] : [0.6, 0, 0, 0]);
  }
  p.add(hose([[0, 0.055, 0], [0.002, 0.088, 0.001], [0.012, 0.112, 0.004], [0.022, 0.124, 0.007]], (t) => 0.02 - 0.012 * step(0, 0.6, t), { along: 20, around: 10, lobes: (a) => 1 + 0.08 * Math.cos(a * 5) }),
    (v) => blend(0xc9a018, 0x4a3408, (v.y - 0.075) * 24), [0.5, 0, 0, 0]);
}

const BRASS = [0.22, 1, 5, 0];
const FUR = [0.85, 0, 2, 0.0085];
const NAKED = [0.48, 0, 1, 0];

function mouse(p) {
  const coat = (v, n) => {
    const c = blend(0x6c6670, 0x9a949e, fbm(v, 60) * 1.7 - 0.35);
    return n.y < -0.25 || v.y < 0.052 ? c.lerp(new THREE.Color(0xd8d2d0), 0.65) : c;
  };
  p.add(blob(0.076, 0.069, 0.122, (d, v) => {
    const front = step(0.15, 1, -d.z);
    v.x *= 1 - 0.58 * front;
    v.y *= 1 - 0.46 * front;
    v.y -= 0.014 * front;
    v.y += 0.012 * Math.exp(-(((d.z - 0.45) / 0.4) ** 2)) * Math.max(0, d.y); // haunches
    if (v.y < -0.045) v.y = -0.045 + (v.y + 0.045) * 0.3;
  }, 48), coat, FUR, { at: [0, 0.082, 0.004] });
  const pink = (v) => blend(0xc97a86, 0xe8a8ae, fbm(v, 90) * 1.6 - 0.3);
  p.add(ball(0.0105, 14), 0xd87888, [0.18, 0, 6, 0], { at: [0, 0.067, -0.119] });
  for (const s of [-1, 1]) {
    p.add(ball(0.0118, 18), 0x08060a, [0.03, 0, 7, 0], { at: [s * 0.0315, 0.101, -0.079] });
    p.add(ball(0.0028, 8), 0xffffff, [0.1, 0, 6, 0], { at: [s * 0.0355, 0.106, -0.0885] });
    const ear = blob(0.033, 0.036, 0.0065, (d, v) => { v.z += (d.x * d.x + d.y * d.y) * 0.011; v.z -= 0.006; }, 28);
    p.add(ear, (v) => blend(0x7c7682, 0x8c8690, (v.y - 0.13) * 20), [0.8, 0, 3, 0], { at: [s * 0.048, 0.149, -0.043], turn: [-0.12, -s * 0.34, -s * 0.28] });
    p.add(blob(0.0235, 0.027, 0.0028, (d, v) => { v.z += (d.x * d.x + d.y * d.y) * 0.008; }, 24), pink, NAKED, { at: [s * 0.0462, 0.148, -0.0562], turn: [-0.12, -s * 0.34, -s * 0.28] });
    for (let k = -1; k <= 1; k++) {
      p.add(hose([[s * 0.012, 0.064 + k * 0.004, -0.113], [s * 0.052, 0.068 + k * 0.012, -0.121], [s * 0.098, 0.062 + k * 0.022, -0.104]], (t) => 0.0011 * (1 - t) + 0.0004, { along: 14, around: 5 }), 0xe8e4de, [0.5, 0, 8, 0]);
    }
    for (const [x, z] of [[0.047, -0.056], [0.056, 0.074]]) {
      p.add(blob(0.0125, 0.008, 0.019, null, 14), pink, NAKED, { at: [s * x, 0.01, z] });
      for (const k of [-1, 0, 1]) p.add(hose([[s * x + k * 0.006, 0.009, z - 0.012], [s * x + k * 0.0095, 0.004, z - 0.029]], (t) => 0.0032 * (1 - t) + 0.0012, { along: 5, around: 6 }), pink, NAKED);
    }
    // The toy's wheels, half hidden under the fur.
    p.add(new THREE.CylinderGeometry(0.021, 0.021, 0.012, 24), 0x141418, [0.55, 0, 9, 0], { at: [s * 0.056, 0.022, 0.026], turn: [0, 0, Math.PI / 2] });
    p.add(disc(0.008), 0xf7cb60, BRASS, { at: [s * 0.0632, 0.022, 0.026], turn: [0, 0, Math.PI / 2] });
  }
  p.add(hose([[0, 0.055, 0.118], [0.018, 0.022, 0.166], [-0.014, 0.008, 0.226], [0.018, 0.008, 0.292], [0.052, 0.011, 0.33]], (t) => 0.0105 * (1 - t) + 0.0022, { along: 90, around: 10, lobes: (a, t) => 1 + 0.07 * Math.sin(t * 260) }), pink, NAKED);
}
const disc = (r) => lathe([[0.0005, -0.002], [r, -0.002], [r, 0.002], [0.0005, 0.002]], { around: 24 });

// The key that winds it, about its own spindle.
function key(p) {
  p.add(hose([[0, -0.04, 0], [0, 0.002, 0]], 0.006, { along: 4, around: 10 }), 0xf7cb60, BRASS);
  p.add(disc(0.013), 0xf7cb60, BRASS, { at: [0, -0.028, 0] });
  for (const s of [-1, 1]) {
    p.add(new THREE.TorusGeometry(0.022, 0.0058, 10, 36), 0xf7cb60, BRASS, { at: [s * 0.026, 0.017, 0], size: [1.15, 1, 1] });
  }
  p.add(ball(0.0085, 12), 0xf7cb60, BRASS, { at: [0, 0.008, 0] });
}

// Soft green fumes: many overlapping puffs of smoke.
let smoke = null;
function puffs() {
  if (!smoke) {
    const map = picture(128, 128, (g) => {
      const image = g.createImageData(128, 128);
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const d = Math.hypot(x - 64, y - 64) / 64;
          const wisps = fbm(V(x / 20, y / 20, 0.5), 1);
          const alpha = Math.max(0, 1 - d * d) ** 1.4 * Math.max(0, wisps * 1.9 - 0.4);
          image.data.set([255, 255, 255, Math.min(255, alpha * 255)], (y * 128 + x) * 4);
        }
      }
      g.putImageData(image, 0, 0);
    });
    smoke = [[0x8ea632, 0.42, 0.2], [0xb4c04a, 0.34, 2.3], [0x6e8a26, 0.3, 4.1]].map(([color, opacity, rotation]) => new THREE.SpriteMaterial({ map, color, opacity, rotation, transparent: true, depthWrite: false }));
  }
  return smoke;
}

// The bottle it came in: a puddle, the foot of the glass, its cork and shards.
function vial(p) {
  p.add(lathe([[0.0005, 0.002], [0.13, 0.002], [0.155, 0.0035]], { around: 40, shape: (a) => 0.7 + 0.6 * noise(Math.sin(a) * 2 + 3, Math.cos(a) * 2 + 3, 1) }), 0x5c7412, [0.08, 0, 6, 0]);
  p.add(lathe([[0.001, 0], [0.042, 0], [0.047, 0.008], [0.044, 0.03]], { around: 32, shape: (a, y) => (y > 0.02 ? 0.86 + 0.28 * noise(a * 4, 1, 1) : 1) }), 0x2e5a30, [0.06, 0.2, 6, 0]);
  p.add(hose([[0.1, 0.012, 0.045], [0.136, 0.012, 0.062]], 0.0125, { along: 3, around: 12 }), 0xa87a48, [0.8, 0, 4, 0]);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.7;
    const r = 0.055 + 0.09 * noise(i, 3, 2);
    p.add(slab([[0, 0], [0.028 * noise(i, 1, 9) + 0.012, 0.004], [0.008, 0.02 + 0.018 * noise(i, 6, 2)]], 0.0022, 0), i % 3 ? 0x6aa070 : 0x9ac8a0, [0.05, 0.35, 6, 0], { at: [Math.cos(a) * r, 0.006, Math.sin(a) * r], turn: [-Math.PI / 2 + (noise(i, 8, 8) - 0.5) * 0.5, 0, a] });
  }
}

function stink() {
  const group = new THREE.Group();
  const materials = puffs();
  for (let i = 0; i < 48; i++) {
    const a = i * 2.39996;
    const r = 1.85 * Math.sqrt((i + 0.5) / 48);
    const sprite = new THREE.Sprite(materials[i % materials.length]);
    const wide = 0.72 + 0.6 * noise(i, 5, 5);
    // Each puff fades out before it reaches the floor.
    sprite.position.set(Math.cos(a) * r, wide * 0.44 + (i % 4) * 0.24 * (1 - r * 0.3), Math.sin(a) * r);
    sprite.scale.setScalar(wide);
    group.add(sprite);
  }
  group.add(weld('vial', vial));
  return group;
}

const built = new Map();
const weld = (key_, make) => {
  if (!built.has(key_)) {
    const p = new Piece();
    make(p);
    built.set(key_, p.build());
  }
  return built.get(key_).clone(); // shares the shapes and materials
};

// { body, key } for a gadget: the key, if any, goes on the part that turns.
export function realGadget(type) {
  if (type === 'banana') return { body: weld('banana', banana), key: null };
  if (type === 'mouse') return { body: weld('mouse', mouse), key: weld('key', key) };
  if (type === 'stink') return { body: stink(), key: null };
  return null;
}
