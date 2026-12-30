// Real house plants in real pots, for where the cartoon ones stand: a fiddle
// leaf fig, a swiss cheese plant, a palm and a snake plant.
import * as THREE from '../../vendor/three.module.js';
import { teach } from './materials.js';
import { Piece, V, TAU, blend, noise, fbm, clamp01, step, lathe, ball, hose, blade } from './craft.js';

// Leaves are seen from both sides.
let foliage = null;
const leafy = () => {
  if (!foliage) foliage = teach(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), { attribute: true });
  return foliage;
};
const WAXY = [0.36, 0, 6, 0]; // glossy leaf skin

// The same plant always grows the same way.
function chance(seed) {
  let n = seed;
  return () => {
    n = (n * 16807 + 11) % 2147483647;
    return n / 2147483647;
  };
}

// A broad leaf's colour: deep green, paler along the midrib and side veins.
const veined = (dark, light, vein, ribs, seed) => (t, v) => {
  const c = blend(dark, light, fbm(V(t * 3, v * 2, seed), 1.7) * 1.8 - 0.4);
  const rib = Math.abs(v) < 0.07 ? 1 : Math.abs(Math.sin((t * ribs - Math.abs(v) * 1.6) * Math.PI)) < 0.11 ? 0.55 : 0;
  if (rib) c.lerp(new THREE.Color(vein), rib * (1 - 0.5 * t));
  return c;
};

const PLANTS = {
  // Fiddle leaf fig: a slim trunk and big violin-shaped leaves.
  fig(leaves, stems, random) {
    const trunk = [[0, 0.4, 0], [0.014, 0.68, 0.008], [-0.008, 0.95, -0.006], [0.006, 1.22, 0.002]].map((p) => V(...p));
    const bark = (v) => blend(0x3d2a17, 0x7a6448, fbm(V(v.x, v.y * 0.3, v.z), 60) * 1.8 - 0.4);
    stems.add(hose(trunk, (t) => 0.022 - 0.012 * t, { along: 32, around: 10 }), bark, 'wood');
    const spine = new THREE.CatmullRomCurve3(trunk);
    for (let k = 0; k < 30; k++) {
      const h = k / 29;
      const from = spine.getPointAt(0.22 + 0.78 * h);
      const a = k * 2.39996 + random() * 0.4;
      const rise = -0.05 + 1.1 * h * h + random() * 0.25;
      const way = V(Math.sin(a), rise, Math.cos(a)).normalize();
      const long = 0.2 + 0.07 * random() - 0.04 * h;
      const stalk = from.clone().addScaledVector(way, 0.05);
      stems.add(hose([from, stalk], 0.0045, { along: 4, around: 5 }), 0x4a5a20, 'wood');
      const path = [stalk, stalk.clone().addScaledVector(way, long * 0.5).add(V(0, 0.018, 0)), stalk.clone().addScaledVector(way, long).add(V(0, -0.028 - 0.03 * random(), 0))];
      const across = V(Math.cos(a), (random() - 0.5) * 0.5, -Math.sin(a));
      const wide = long * 0.34;
      leaves.add(blade(path, (t) => wide * Math.sin(Math.PI * Math.min(1, t ** 0.75 * 0.96 + 0.04)) ** 0.8 * (1 - 0.24 * Math.exp(-(((t - 0.3) / 0.13) ** 2))), {
        along: 12, across: 6, side: () => across, cup: 0.2, paint: veined(0x1b4418, 0x41772a, 0x9ab864, 6, k),
      }), null, WAXY);
    }
  },

  // Swiss cheese plant: heart-shaped leaves, split to the middle, on long stalks.
  monstera(leaves, stems, random) {
    for (let k = 0; k < 10; k++) {
      const a = k * 2.39996 + random() * 0.5;
      const out = V(Math.sin(a), 0, Math.cos(a));
      const high = 0.66 + (k % 4) * 0.13 + random() * 0.08;
      const end = out.clone().multiplyScalar(0.1 + random() * 0.07).setY(high);
      stems.add(hose([out.clone().multiplyScalar(0.03).setY(0.41), out.clone().multiplyScalar(0.05).setY((high + 0.41) * 0.58), end], (t) => 0.01 - 0.004 * t, { along: 20, around: 7 }), 0x3c6a24, 'plain');
      const long = 0.2 + 0.06 * random();
      const path = [end, end.clone().addScaledVector(out, long * 0.55).add(V(0, 0.028, 0)), end.clone().addScaledVector(out, long).add(V(0, -0.085, 0))];
      const across = V(out.z, (random() - 0.5) * 0.35, -out.x);
      const wide = long * 0.56;
      const splits = [0.34, 0.52, 0.7];
      leaves.add(blade(path, (t) => wide * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.13)) ** 0.62, {
        along: 34, across: 10, side: () => across, cup: 0.14, paint: veined(0x17451d, 0x2e7630, 0x86b45a, 5, k + 7),
        notch: k % 4 === 3 ? null : (t) => Math.max(...splits.map((s) => 1 - step(0.012, 0.045, Math.abs(t - s - 0.02 * Math.sin(k + s * 9))))),
      }), null, WAXY);
    }
  },

  // A palm: arching fronds of narrow leaflets.
  palm(leaves, stems, random) {
    const up = V(0, 1, 0);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * TAU + random() * 0.4;
      const out = V(Math.sin(a), 0, Math.cos(a));
      const lift = random();
      const reach = 0.26 + 0.07 * random();
      const points = [V(0, 0.4, 0), out.clone().multiplyScalar(0.035).setY(0.78 + 0.2 * lift), out.clone().multiplyScalar(reach * 0.6).setY(1.06 + 0.34 * lift), out.clone().multiplyScalar(reach).setY(0.93 + 0.28 * lift)];
      stems.add(hose(points, (t) => 0.0085 - 0.0068 * t, { along: 24, around: 6 }), 0x6a8a30, 'plain');
      const rachis = new THREE.CatmullRomCurve3(points);
      for (let j = 0; j < 17; j++) {
        const t = 0.34 + (j / 16) * 0.65;
        const from = rachis.getPointAt(t);
        const ahead = rachis.getTangentAt(t);
        const sideways = new THREE.Vector3().crossVectors(ahead, up).normalize();
        for (const s of [-1, 1]) {
          const way = sideways.clone().multiplyScalar(s * 0.7).addScaledVector(ahead, 0.7).addScaledVector(up, -0.16).normalize();
          const long = 0.185 - 0.1 * t + 0.02 * random();
          const path = [from, from.clone().addScaledVector(way, long * 0.55), from.clone().addScaledVector(way, long).add(V(0, -0.04, 0))];
          const across = new THREE.Vector3().crossVectors(way, up).normalize();
          leaves.add(blade(path, (u) => 0.0105 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)), {
            along: 6, across: 2, side: () => across, cup: 0.5,
            paint: (u, v) => blend(0x255a20, 0x6aa63e, (v === 0 ? 0.55 : 0) + u * 0.35 + noise(k * 3, j, s) * 0.4),
          }), null, WAXY);
        }
      }
    }
  },

  // Snake plant: stiff upright swords, banded, with yellow edges.
  snake(leaves, stems, random) {
    for (let k = 0; k < 17; k++) {
      const a = k * 2.39996;
      const r = 0.02 + 0.1 * Math.sqrt((k + 0.5) / 17);
      const from = V(Math.sin(a) * r, 0.39, Math.cos(a) * r);
      const tall = 0.72 - r * 2.4 + 0.2 * random();
      const lean = V(Math.sin(a) * (0.04 + r * 0.7), 0, Math.cos(a) * (0.04 + r * 0.7));
      const path = [from, from.clone().addScaledVector(lean, 0.3).add(V(0, tall * 0.55, 0)), from.clone().add(lean).add(V(0, tall, 0))];
      const yaw = a + (random() - 0.5);
      const twist = (random() - 0.5) * 1.6;
      leaves.add(blade(path, (t) => 0.033 * (1 - 0.2 * t) * (0.55 + 0.45 * step(0, 0.3, t)) * (t > 0.78 ? Math.max(0.04, (1 - t) / 0.22) : 1), {
        along: 22, across: 8, side: (t) => V(Math.cos(yaw + twist * t), 0, -Math.sin(yaw + twist * t)), cup: 0.55,
        paint: (t, v) => {
          if (Math.abs(v) > 0.74) return blend(0xb89c30, 0xdcc45c, noise(t * 9, k, 1));
          const band = Math.sin(t * tall * 110 + noise(v * 3 + k, t * 14, 2) * 5);
          return blend(0x1c3c1c, 0x8aa87c, clamp01(band * 1.4 - 0.2) * (0.5 + 0.5 * noise(v * 9, t * 40, k)));
        },
      }), null, WAXY);
    }
  },
};

// Three kinds of pot.
const POTS = [
  (p) => { // terracotta
    p.add(lathe([[0.0005, 0], [0.155, 0], [0.166, 0.012], [0.205, 0.352], [0.232, 0.36], [0.237, 0.43], [0.225, 0.442], [0.207, 0.438], [0.2, 0.392]], { around: 56 }),
      (v) => blend(0x9a4a28, 0xcc7a4e, fbm(v, 24) * 1.7 - 0.35), 'stone');
  },
  (p) => { // white glaze with a gold band
    p.add(lathe([[0.0005, 0], [0.128, 0], [0.142, 0.02], [0.216, 0.14], [0.236, 0.255], [0.212, 0.375], [0.205, 0.41], [0.224, 0.428], [0.216, 0.442], [0.2, 0.432], [0.196, 0.39]], { around: 56 }), 0xefece4, 'porcelain');
    p.add(new THREE.TorusGeometry(0.2075, 0.0065, 8, 72), 0xf7cb60, 'gold', { at: [0, 0.405, 0], turn: [Math.PI / 2, 0, 0] });
  },
  (p) => { // ribbed blue glaze
    p.add(lathe([[0.0005, 0], [0.178, 0], [0.192, 0.012], [0.214, 0.4], [0.228, 0.412], [0.226, 0.44], [0.204, 0.442], [0.2, 0.392]], { around: 160, shape: (a, y) => 1 + 0.022 * Math.cos(a * 32) * step(0.012, 0.05, y) * (1 - step(0.37, 0.4, y)) }),
      (v) => blend(0x0f2e40, 0x24607a, fbm(v, 14) * 1.6 - 0.3), 'porcelain');
  },
];

const grown = new Map();
const KINDS = Object.keys(PLANTS);
// The i-th plant of a room, standing on the floor at the origin.
export function realPlant(i) {
  const kind = KINDS[i % KINDS.length];
  const pot = (i + (i >> 2)) % POTS.length;
  const key = `${kind} ${pot}`;
  if (!grown.has(key)) {
    const random = chance(31 + i);
    const stems = new Piece();
    const leaves = new Piece(leafy());
    POTS[pot](stems);
    // Soil and a scatter of pebbles.
    stems.add(lathe([[0.0005, 0.414], [0.11, 0.412], [0.203, 0.4]], { around: 48, shape: (a, y) => 1 + 0.02 * noise(a * 9, y * 40, 1) }), (v) => blend(0x1a0f08, 0x3c2614, noise(v.x * 90, v.z * 90, 1)), 'stone');
    for (let k = 0; k < 40; k++) {
      const a = random() * TAU;
      const r = 0.05 + 0.14 * Math.sqrt(random());
      stems.add(ball(0.006 + 0.008 * random(), 6), blend(0x4a3a2a, 0x9a8a72, random()).getHex(), 'stone', { at: [Math.sin(a) * r, 0.414, Math.cos(a) * r], size: [1, 0.6, 1] });
    }
    PLANTS[kind](leaves, stems, random);
    const group = stems.build();
    group.add(...leaves.build().children);
    grown.set(key, group);
  }
  return grown.get(key).clone(); // shares the shapes and materials
}
