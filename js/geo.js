// Tiny geometry helpers over the level's axis-aligned boxes.

// Push a vertical cylinder out of every box it overlaps. `feet`/`head` decide
// which boxes are in the way; anything below `feet + step` is stepped over.
export function collideCircle(solids, x, z, r, feet = 0, head = 1.8, step = 0.36) {
  let hit = null;
  for (let pass = 0; pass < 2; pass++) {
    for (const b of solids) {
      if (b.y1 <= feet + step || b.y0 >= head) continue;
      const cx = x < b.x0 ? b.x0 : x > b.x1 ? b.x1 : x;
      const cz = z < b.z0 ? b.z0 : z > b.z1 ? b.z1 : z;
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let nx;
      let nz;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        nx = dx / d;
        nz = dz / d;
        x = cx + nx * r;
        z = cz + nz * r;
      } else {
        // Centre is inside the box: leave by the nearest face.
        const faces = [
          [x - b.x0, -1, 0], [b.x1 - x, 1, 0], [z - b.z0, 0, -1], [b.z1 - z, 0, 1],
        ].sort((a, c) => a[0] - c[0]);
        [, nx, nz] = faces[0];
        if (nx) x = nx < 0 ? b.x0 - r : b.x1 + r;
        else z = nz < 0 ? b.z0 - r : b.z1 + r;
      }
      hit = { nx, nz };
    }
  }
  return { x, z, hit };
}

// Highest surface under a circle that is no higher than `feet`.
export function groundHeight(solids, x, z, r, feet) {
  let ground = 0;
  for (const b of solids) {
    if (b.y1 > feet + 0.001 || b.y1 <= ground) continue;
    if (x + r * 0.6 < b.x0 || x - r * 0.6 > b.x1 || z + r * 0.6 < b.z0 || z - r * 0.6 > b.z1) continue;
    ground = b.y1;
  }
  return ground;
}

// First fraction (0..1) along the segment at which it enters a box, or 1.
export function segmentHit(solids, ax, ay, az, bx, by, bz, pad = 0) {
  let best = 1;
  const d = [bx - ax, by - ay, bz - az];
  const o = [ax, ay, az];
  for (const s of solids) {
    const lo = [s.x0 - pad, s.y0 - pad, s.z0 - pad];
    const hi = [s.x1 + pad, s.y1 + pad, s.z1 + pad];
    let t0 = 0;
    let t1 = best;
    let miss = false;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) {
        if (o[i] < lo[i] || o[i] > hi[i]) { miss = true; break; }
        continue;
      }
      let a = (lo[i] - o[i]) / d[i];
      let b = (hi[i] - o[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) { miss = true; break; }
    }
    if (!miss && t0 < best) best = t0;
  }
  return best;
}

export const canSee = (solids, ax, ay, az, bx, by, bz) =>
  segmentHit(solids, ax, ay, az, bx, by, bz) >= 0.999;
