// Grid A* for the humans.
import { BOUNDS } from './level.js';

const CELL = 0.4;

export function buildNav(solids, radius = 0.34) {
  const cols = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / CELL);
  const rows = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / CELL);
  const blocked = new Uint8Array(cols * rows);
  for (const b of solids) {
    if (b.y0 >= 1.8) continue; // lintels
    const i0 = Math.max(0, Math.floor((b.x0 - radius - BOUNDS.minX) / CELL));
    const i1 = Math.min(cols - 1, Math.floor((b.x1 + radius - BOUNDS.minX) / CELL));
    const j0 = Math.max(0, Math.floor((b.z0 - radius - BOUNDS.minZ) / CELL));
    const j1 = Math.min(rows - 1, Math.floor((b.z1 + radius - BOUNDS.minZ) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = BOUNDS.minX + (i + 0.5) * CELL;
        const z = BOUNDS.minZ + (j + 0.5) * CELL;
        if (x > b.x0 - radius && x < b.x1 + radius && z > b.z0 - radius && z < b.z1 + radius) {
          blocked[j * cols + i] = 1;
        }
      }
    }
  }
  return { cols, rows, blocked };
}

const toCell = (nav, x, z) => {
  const i = Math.min(nav.cols - 1, Math.max(0, Math.floor((x - BOUNDS.minX) / CELL)));
  const j = Math.min(nav.rows - 1, Math.max(0, Math.floor((z - BOUNDS.minZ) / CELL)));
  return j * nav.cols + i;
};
const toPoint = (nav, c) => [
  BOUNDS.minX + ((c % nav.cols) + 0.5) * CELL,
  BOUNDS.minZ + (Math.floor(c / nav.cols) + 0.5) * CELL,
];

function nearestFree(nav, c) {
  if (!nav.blocked[c]) return c;
  const ci = c % nav.cols;
  const cj = Math.floor(c / nav.cols);
  for (let r = 1; r < 8; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= nav.cols || j >= nav.rows) continue;
        if (!nav.blocked[j * nav.cols + i]) return j * nav.cols + i;
      }
    }
  }
  return c;
}

function clearLine(nav, a, b) {
  const [ax, az] = toPoint(nav, a);
  const [bx, bz] = toPoint(nav, b);
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    if (nav.blocked[toCell(nav, ax + (bx - ax) * t, az + (bz - az) * t)]) return false;
  }
  return true;
}

// Returns a list of [x, z] waypoints (excluding the start), or [] if unreachable.
export function findPath(nav, ax, az, bx, bz) {
  const start = nearestFree(nav, toCell(nav, ax, az));
  const goal = nearestFree(nav, toCell(nav, bx, bz));
  const n = nav.cols * nav.rows;
  const g = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const open = [[0, start]]; // binary heap of [f, cell]
  const push = (f, c) => {
    let i = open.push([f, c]) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p][0] <= open[i][0]) break;
      [open[p], open[i]] = [open[i], open[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = open[0];
    const last = open.pop();
    if (open.length) {
      open[0] = last;
      let i = 0;
      for (;;) {
        let m = i;
        const l = i * 2 + 1;
        if (l < open.length && open[l][0] < open[m][0]) m = l;
        if (l + 1 < open.length && open[l + 1][0] < open[m][0]) m = l + 1;
        if (m === i) break;
        [open[m], open[i]] = [open[i], open[m]];
        i = m;
      }
    }
    return top[1];
  };
  const h = (c) => Math.hypot((c % nav.cols) - (goal % nav.cols), Math.floor(c / nav.cols) - Math.floor(goal / nav.cols));

  g[start] = 0;
  while (open.length) {
    const c = pop();
    if (c === goal) break;
    if (closed[c]) continue;
    closed[c] = 1;
    const ci = c % nav.cols;
    const cj = Math.floor(c / nav.cols);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= nav.cols || j >= nav.rows) continue;
        const next = j * nav.cols + i;
        if (nav.blocked[next] || closed[next]) continue;
        // No squeezing diagonally past corners.
        if (di && dj && (nav.blocked[cj * nav.cols + i] || nav.blocked[j * nav.cols + ci])) continue;
        const cost = g[c] + (di && dj ? 1.414 : 1);
        if (cost >= g[next]) continue;
        g[next] = cost;
        from[next] = c;
        push(cost + h(next), next);
      }
    }
  }
  if (goal !== start && from[goal] < 0) return [];
  const cells = [];
  for (let c = goal; c !== start && c >= 0; c = from[c]) cells.push(c);
  cells.reverse();
  // Straighten the path.
  const out = [];
  let anchor = start;
  for (let i = 0; i < cells.length; i++) {
    if (i === cells.length - 1 || !clearLine(nav, anchor, cells[i + 1])) {
      out.push(toPoint(nav, cells[i]));
      anchor = cells[i];
    }
  }
  return out;
}
