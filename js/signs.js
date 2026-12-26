// Where every painted sign hangs. Kept apart from the 3D code so a test can
// check that none of them pokes into a wall, a door frame or a moulding.
import { CRATE } from './level.js';

export const BOARD = 0.03; // how thick a sign is
const WALL = 0.235; // out from a wall's centre line: clear of door frames and mouldings
const FENCE = 0.21; // out from a fence's centre line: clear of its posts
export const FRAME_DEPTH = 0.2; // how far a door frame reaches either side of the wall
export const POST_DEPTH = 0.17; // the same for fence posts

const sign = (lines, at, w, h, rotY = 0, opts = {}, on = '') => ({ lines, at, w, h, rotY, opts, on });
const QUARTER = Math.PI / 2;
const dark = (size, extra) => ({ bg: '#17171c', size, ...extra });

// Signs every heist venue has: over the front door and in the alley.
const house = (venue) => [
  sign(venue.sign, [0, 2.96, 8 + WALL], 2.9, 0.84, 0, { width: 640, size: venue.sign[0].length > 22 ? 36 : 46 }),
  sign(['EXIT: the alley', 'walk the coat out to leave'], [-10 + FENCE, 1.7, 11], 2.6, 0.8, QUARTER, { bg: '#1c2a22', fg: '#d8ffd0', size: 40 }),
  sign(['HOW TO BE A MAN', '1. Everyone get in the coat', '2. Go inside', '3. Act natural'], [10 - FENCE, 1.55, 12], 2.6, 1.5, -QUARTER,
    { width: 640, height: 370, bg: '#f4efe6', fg: '#3a2a1a', size: 40 }),
  sign(['SNACKS'], [-8.38, 0.6, 15.05], 0.9, 0.3, QUARTER, { bg: '#2f6b4f', fg: '#e8f5d0', size: 90 }),
  sign(['ANIMAL CONTROL'], [CRATE.x, 0.92, CRATE.z - 0.4], 0.85, 0.2, Math.PI, { height: 120, size: 50 }),
];

const INSIDE = {
  mansion: [
    sign(['DANCE', '(anything goes)'], [0, 2.94, -8 + WALL], 2.4, 0.66, 0, { bg: '#2a1330', size: 52 }),
  ],
  museum: [
    sign(['EGYPT', 'mostly mummies'], [-8.5, 2.95, 2 + WALL], 1.8, 0.6, 0, { size: 46 }),
    sign(['GEMS & IDOLS'], [8.5, 2.95, -6 + WALL], 1.8, 0.45, 0, { size: 52 }),
    sign(['CAFÉ'], [0, 2.95, -12 + WALL], 1.2, 0.45, 0, { size: 60 }),
    sign(['PLEASE DO NOT TOUCH'], [0, 0.25, -3.67], 1.5, 0.24, 0, { height: 90, size: 40 }),
    sign(['DO NOT REMOVE', 'PRESSURE PLATE'], [8.5, 0.52, -13.72], 0.5, 0.24, 0, { height: 240, size: 52 }, 'idolstand'),
  ],
  cruise: [
    sign(['BRIDGE', 'crew only'], [0, 2.95, -10 + WALL], 1.6, 0.55, 0, { size: 46, bg: '#1b2f5c' }),
  ],
  casino: [
    ...[-9.2, -3, 10].map((x) => sign(['★ JACKPOT ★'], [x, 2.6, -8 + WALL], 1.8, 0.5, 0, { bg: '#3a0d4a', size: 56 })),
    sign(['THE VAULT', 'two buttons, one door'], [4 - WALL, 2.95, -13], 2.2, 0.6, -QUARTER, dark(44)),
    sign(['SLOTS $20'], [6.5, 2.5, -8 + WALL], 2.6, 0.45, 0, { bg: '#c0293c', size: 60 }),
    ...[[-10.9, -17.0], [4.9, -10.0]].map(([x, z]) => sign(['VAULT BUTTON', 'must stay pressed'], [x, 1.2, z - 0.56], 0.9, 0.42, 0, dark(52, { height: 240 }))),
    sign(['CAMERAS', 'press E'], [-1.42, 1.25, -17.68], 0.7, 0.34, 0, dark(62, { height: 240 })),
  ],
};

export const signsFor = (venue) => [...house(venue), ...(INSIDE[venue.id] || [])];

// A sign's bounding box, for checking it against the building.
export function signBox({ at: [x, y, z], w, h, rotY }) {
  const across = Math.abs(Math.sin(rotY)) > 0.5 ? [BOARD, w] : [w, BOARD];
  return { x0: x - across[0] / 2, x1: x + across[0] / 2, y0: y - h / 2, y1: y + h / 2, z0: z - across[1] / 2, z1: z + across[1] / 2 };
}

// Everything that sticks out of the walls: the collision boxes plus the door
// frames, ceiling mouldings and fence posts that are only there to be looked at.
export function obstacles(solids) {
  const out = [...solids];
  for (const s of solids) {
    const alongX = s.x1 - s.x0 > s.z1 - s.z0;
    const x = (s.x0 + s.x1) / 2;
    const z = (s.z0 + s.z1) / 2;
    const length = alongX ? s.x1 - s.x0 : s.z1 - s.z0;
    const slab = (half, deep, y0, y1, at = 0) => (alongX
      ? { x0: x + at - half, x1: x + at + half, y0, y1, z0: z - deep, z1: z + deep, kind: 'trim' }
      : { x0: x - deep, x1: x + deep, y0, y1, z0: z + at - half, z1: z + at + half, kind: 'trim' });
    if (s.kind === 'wall') {
      out.push({ x0: s.x0 - 0.04, x1: s.x1 + 0.04, y0: 3.18, y1: 3.3, z0: s.z0 - 0.04, z1: s.z1 + 0.04, kind: 'trim' });
      // The frame round a doorway, hung off the wall above it.
      if (s.y0 > 0 && length <= 6) {
        out.push(slab(length / 2 + 0.18, FRAME_DEPTH, 2.59, 2.78));
        for (const side of [-1, 1]) out.push(slab(0.09, FRAME_DEPTH, 0, 2.64, side * (length / 2 + 0.02)));
      }
    } else if (s.kind === 'fence') {
      for (let t = 0.5; t < length; t += 2.2) out.push(slab(0.11, POST_DEPTH, s.y0, s.y1, t - length / 2));
    }
  }
  return out;
}
