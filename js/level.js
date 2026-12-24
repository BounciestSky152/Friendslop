// The Pemberton residence: one handmade floor plan. All collision geometry is
// axis-aligned boxes, so movement and line of sight stay cheap and predictable.
import { rng } from './util.js';
import { ITEMS } from './items.js';

export const WALL_H = 3.3;
const T = 0.24;

export const BOUNDS = { minX: -12, maxX: 12, minZ: -18, maxZ: 16 };
export const FRONT_DOOR = { x: 0, z: 8, w: 2.4 };
export const EXIT_Z = 9.6; // walking south of this means you've left the party
export const CRATE = { x: -4.2, z: 7.2 }; // where caught raccoons end up
export const COAT_START = { x: 0, z: 13.2 };
export const DANCE_FLOOR = { minX: -2.6, maxX: 2.6, minZ: -5.6, maxZ: -0.6 };

export const ROOMS = [
  { name: 'Alley', minX: -10, maxX: 10, minZ: 8, maxZ: 16, floor: 0x3a3a46, outdoor: true },
  { name: 'Foyer', minX: -5, maxX: 5, minZ: 2, maxZ: 8, floor: 0x8d3b4a },
  { name: 'Ballroom', minX: -5, maxX: 5, minZ: -8, maxZ: 2, floor: 0xb8834f },
  { name: 'Dining Hall', minX: -12, maxX: -5, minZ: -8, maxZ: 8, floor: 0x2f6b57 },
  { name: 'Gallery', minX: 5, maxX: 12, minZ: -8, maxZ: 8, floor: 0x3d4f8a },
  { name: 'Kitchen', minX: -12, maxX: -2, minZ: -18, maxZ: -8, floor: 0xd9d2c0 },
  { name: 'Bathroom', minX: -2, maxX: 2, minZ: -12, maxZ: -8, floor: 0x7fc9c9 },
  { name: 'Pantry', minX: -2, maxX: 2, minZ: -18, maxZ: -12, floor: 0x8a6a48 },
  { name: 'Library', minX: 2, maxX: 12, minZ: -18, maxZ: -8, floor: 0x6b4a32 },
];

export function roomAt(x, z) {
  return ROOMS.find((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) || null;
}

const box = (x0, x1, z0, z1, h, kind, y0 = 0) => ({ x0, x1, z0, z1, y0, y1: y0 + h, kind });

// A straight wall from a to b along one axis, with doorways cut out of it.
function wall(solids, axis, at, a, b, gaps = [], h = WALL_H, kind = 'wall') {
  const seg = (from, to, height, y0 = 0) => {
    if (to - from < 0.01) return;
    solids.push(
      axis === 'x'
        ? box(from, to, at - T / 2, at + T / 2, height, kind, y0)
        : box(at - T / 2, at + T / 2, from, to, height, kind, y0),
    );
  };
  let cursor = a;
  for (const [g0, g1] of gaps) {
    seg(cursor, g0, h);
    if (h >= WALL_H) seg(g0, g1, h - 2.6, 2.6); // lintel over the doorway
    cursor = g1;
  }
  seg(cursor, b, h);
}

function staticSolids() {
  const s = [];
  // Shell of the house.
  wall(s, 'x', -18, -12, 12);
  wall(s, 'x', 8, -12, 12, [[-1.2, 1.2]]);
  wall(s, 'z', -12, -18, 8);
  wall(s, 'z', 12, -18, 8);
  // Inner walls.
  wall(s, 'z', -5, -8, 8, [[-4.2, -1.6], [3.8, 6.4]]);
  wall(s, 'z', 5, -8, 8, [[-4.2, -1.6], [3.8, 6.4]]);
  wall(s, 'x', 2, -5, 5, [[-2.2, 2.2]]);
  wall(s, 'x', -8, -12, 12, [[-9.6, -7.4], [-1.1, 1.1], [7.4, 9.6]]);
  wall(s, 'z', -2, -18, -8, [[-16.4, -14]]);
  wall(s, 'z', 2, -18, -8, [[-16.4, -14]]);
  wall(s, 'x', -12, -2, 2);
  // Alley fence.
  wall(s, 'z', -10, 8, 16, [], 2.4, 'fence');
  wall(s, 'z', 10, 8, 16, [], 2.4, 'fence');
  wall(s, 'x', 16, -10, 10, [], 2.4, 'fence');

  // Furniture you cannot move.
  s.push(box(-10.2, -8.8, -5, 3, 0.85, 'buffet'));
  s.push(box(-11.3, -4.2, -17.88, -17.1, 0.9, 'counter'));
  s.push(box(-8.2, -5.8, -13.6, -12.4, 0.9, 'island'));
  s.push(box(3.2, 7.2, -17.88, -17.3, 2.4, 'bookcase'));
  s.push(box(8, 11.6, -17.88, -17.3, 2.4, 'bookcase'));
  s.push(box(7.6, 9.8, -13.6, -12.5, 0.8, 'desk'));
  s.push(box(8.15, 8.85, -3.35, -2.65, 1.0, 'pedestal'));
  s.push(box(11.1, 11.88, -1, 2.6, 0.75, 'display'));
  s.push(box(-4.75, -2.9, -7.75, -6.1, 0.35, 'stage'));
  s.push(box(3.9, 4.85, 5.0, 6.4, 0.75, 'sidetable'));
  s.push(box(-1.85, -1.15, -11.85, -11.0, 0.55, 'toilet'));
  s.push(box(0.9, 1.88, -10.6, -9.6, 0.9, 'sink'));
  s.push(box(-9.8, -8.4, 14.3, 15.8, 1.2, 'dumpster'));
  return s;
}

// [item type, x, z, surface height]. A random subset appears each night.
const SPOTS = [
  // Buffet.
  ['turkey', -9.5, -4.2, 0.85], ['shrimp', -9.2, -3.3, 0.85], ['shrimp', -9.6, -2.9, 0.85],
  ['shrimp', -9.3, -2.5, 0.85], ['cheese', -9.5, -1.5, 0.85], ['cupcake', -9.2, -0.6, 0.85],
  ['cupcake', -9.7, -0.3, 0.85], ['cake', -9.5, 0.7, 0.85], ['punch', -9.1, 1.7, 0.85],
  ['punch', -9.5, 2.0, 0.85], ['spoon', -9.0, 2.5, 0.85], ['spoon', -9.0, -4.7, 0.85],
  ['candlestick', -9.9, 2.7, 0.85], ['plate', -9.0, -1.0, 0.85], ['plate', -9.9, -2.0, 0.85],
  // Kitchen.
  ['cheese', -10.2, -17.45, 0.9], ['bottle', -9.2, -17.5, 0.9], ['bottle', -8.8, -17.45, 0.9],
  ['plate', -7.2, -17.5, 0.9], ['cupcake', -5.6, -17.45, 0.9], ['turkey', -7.6, -13, 0.9],
  ['shrimp', -6.4, -13, 0.9], ['spoon', -6.9, -12.7, 0.9],
  // Gallery.
  ['diamond', 8.5, -3, 1.0], ['vase', 11.45, -0.5, 0.75], ['goldduck', 11.45, 0.8, 0.75],
  ['vase', 11.45, 2.1, 0.75], ['vase', 6.2, -7.2, 0],
  // Library.
  ['trophy', 8.1, -13.05, 0.8], ['wallet', 8.8, -13.1, 0.8], ['watch', 9.4, -13, 0.8],
  // Foyer, bathroom and pantry.
  ['wallet', 4.35, 5.4, 0.75], ['vase', 4.35, 6.0, 0.75], ['necklace', 1.35, -10.1, 0.9],
  ['cheese', -1.2, -17.3, 0], ['bottle', 1.3, -17.4, 0],
];

// Movable furniture with things balanced on top.
const TABLES = [
  [-3.9, 0.9, ['punch', 'cupcake']],
  [3.9, 0.9, ['punch', 'watch']],
  [3.9, -6.8, ['bottle', 'shrimp']],
  [-7.4, 6.2, ['punch', 'punch']],
  [7.6, 5.6, ['vase']],
];

const CHAIRS = [
  [-7.9, -4], [-7.9, -2.2], [-7.9, -0.4], [-7.9, 1.4], [-11.1, -3], [-11.1, -1], [-11.1, 1],
  [6.2, -13], [10.8, -12], [-10, -10.5],
];

export function buildLevel(seed) {
  const random = rng(seed);
  const items = [];
  const add = (type, x, z, base) => {
    items.push({ type, x, y: base + ITEMS[type].size[1] / 2 + 0.005, z });
  };
  for (const [type, x, z, base] of SPOTS) {
    const keep = ITEMS[type].kind !== 'loot' || type === 'diamond' || random() < 0.8;
    if (keep) add(type, x, z, base);
  }
  for (const [x, z, toppings] of TABLES) {
    add('table', x, z, 0);
    toppings.forEach((type, i) => add(type, x + (i - (toppings.length - 1) / 2) * 0.28, z, 0.96));
  }
  for (const [x, z] of CHAIRS) add('chair', x, z, 0);
  add('trashcan', -7.3, 15, 0);
  add('trashcan', 8.6, 14.8, 0);
  add('trashcan', 8.9, 9.4, 0);
  add('ball', -0.6, -3, 0.2);
  add('ball', 1.8, -5, 0.2);

  return { seed, solids: staticSolids(), items };
}

// Places guests like to stand around.
export const HANGOUTS = [
  [-2, -2], [2, -4], [-1, -6], [3, -1], [-3.4, -3], [0, 0], [2.6, -6.6],
  [-7, -5], [-7, 0], [-7.4, 4.5], [-10.5, 5.5],
  [7, 0], [10, -5], [7, -6], [9, 4],
  [6, -10], [4.2, -15], [10, -15],
  [-5, -11], [-10, -15],
  [-3, 4.5], [2.5, 6],
];
