// What every venue shares: the footprint, the alley outside and the front door.
// All collision geometry is axis-aligned boxes, so movement and line of sight
// stay cheap and predictable.
export const WALL_H = 3.3;
const T = 0.24;

export const BOUNDS = { minX: -12, maxX: 12, minZ: -18, maxZ: 16 };
export const FRONT_DOOR = { x: 0, z: 8, w: 2.4 };
export const EXIT_Z = 9.6; // walking south of this means you've left the party
export const CRATE = { x: -4.2, z: 7.2 }; // where caught raccoons end up
export const COAT_START = { x: 0, z: 13.2 };

export const ALLEY = { name: 'Alley', minX: -10, maxX: 10, minZ: 8, maxZ: 16, floor: 0x595672, style: 'gravel', outdoor: true };

export const box = (x0, x1, z0, z1, h, kind, y0 = 0) => ({ x0, x1, z0, z1, y0, y1: y0 + h, kind });

// A straight wall from a to b along one axis, with doorways cut out of it.
export function wall(solids, axis, at, a, b, gaps = [], h = WALL_H, kind = 'wall') {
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

export function shell(s) {
  wall(s, 'x', -18, -12, 12);
  wall(s, 'x', 8, -12, 12, [[-1.2, 1.2]]);
  wall(s, 'z', -12, -18, 8);
  wall(s, 'z', 12, -18, 8);
  wall(s, 'z', -10, 8, 16, [], 2.4, 'fence');
  wall(s, 'z', 10, 8, 16, [], 2.4, 'fence');
  wall(s, 'x', 16, -10, 10, [], 2.4, 'fence');
  s.push(box(-9.8, -8.4, 14.3, 15.8, 1.2, 'dumpster'));
}
