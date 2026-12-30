export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const round = (v, p = 100) => Math.round(v * p) / p;

export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export const lerpAngle = (a, b, t) => a + angleDiff(a, b) * t;

// Moves evenly from one network update to the next, rather than lurching at each
// new one and coasting to a halt before the following one. `angles` are the
// indexes that wrap around.
export class Glide {
  constructor(angles = []) {
    this.angles = angles;
    this.from = null;
    this.to = null;
    this.at = 0;
    this.span = 0.05;
  }

  aim(values, now, span) {
    this.from = this.sample(now) || values.slice();
    this.to = values.slice();
    this.at = now;
    this.span = span;
  }

  sample(now) {
    if (!this.to) return null;
    const k = clamp((now - this.at) / this.span, 0, 1);
    return this.to.map((v, i) => this.from[i] + (this.angles.includes(i) ? angleDiff(this.from[i], v) : v - this.from[i]) * k);
  }
}

// Small seeded generator so every player builds the identical house.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (n) => Math.floor(next() * n);
  next.pick = (arr) => arr[next.int(arr.length)];
  next.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = next.int(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  return next;
}

// Rotate a local (x, z) offset by yaw around +Y.
export function rotXZ(x, z, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x * c + z * s, -x * s + z * c];
}

// Forward vector for a camera with the given yaw/pitch (yaw 0 looks down -Z).
export function lookDir(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
}
