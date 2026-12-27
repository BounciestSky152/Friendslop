// How a body walks and runs: where each foot is through a stride, how the hips
// ride over it, and the leg angles that put the foot there. Plain arithmetic,
// so it can be tested without a screen.
//
// `f` is forward, `u` is up, `d` is down, all in metres. Angles are measured
// from straight down and are positive forwards.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// `duty`: the share of a stride each foot spends on the ground (under half
// means both are sometimes in the air). `heel` and `toe`: how far the foot
// tips as it lands and as it leaves.
const WALK = { duty: 0.62, lift: 0.075, bob: 0.018, crouch: 0.012, sway: 0.022, twist: 0.085, roll: 0.04, heel: 0.3, toe: 0.62, elbow: 0.16, bend: 0.24 };
const RUN = { duty: 0.36, lift: 0.27, bob: 0.042, crouch: 0.065, sway: 0.01, twist: 0.13, roll: 0.03, heel: 0.1, toe: 0.7, elbow: 1.45, bend: 0.25 };

// The style of walking or running for a speed (m/s) and a length of leg.
export function gait(speed, leg = 0.86) {
  const run = smooth(2.1, 2.9, speed);
  const k = leg / 0.86;
  const out = { run };
  for (const key of Object.keys(WALK)) out[key] = lerp(WALK[key], RUN[key], run);
  // Faster means longer steps as well as quicker ones.
  out.stride = lerp(clamp(0.72 + 0.52 * speed, 0.75, 1.9), 1.3 + 0.3 * speed, run) * k;
  out.lift *= k;
  out.crouch *= k;
  out.bob *= k;
  out.lean = lerp(0.02 + 0.018 * speed, 0.19, run);
  out.arm = lerp(0.18 + 0.13 * Math.min(speed, 2), 0.8, run);
  return out;
}

// A smooth line through [time, value] keys.
function through(keys, t) {
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  const [a, va] = keys[i - 1];
  const [b, vb] = keys[i];
  return lerp(va, vb, smooth(a, b, t));
}

export const FOOT = { ankle: 0.08, toe: 0.13, heel: 0.05 }; // ankle height; ball and heel from the ankle

// How the ankle moves when the foot tips by `pitch` about a point on the ground
// `pivot` ahead of it (behind, if negative).
function rock(pivot, pitch, ankle) {
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  return [-pivot * c - ankle * s + pivot, -pivot * s + ankle * c - ankle];
}

// One foot, `p` (0 to 1) of the way through its stride; 0 is the heel landing.
// f: ankle forward of where it stands; u: ankle raised; pitch: + is toes up.
export function foot(p, g, size = FOOT) {
  const s = g.duty;
  const half = (s * g.stride) / 2;
  const pitch = through([
    [0, g.heel], [0.16 * s, 0], [0.6 * s, 0], [s, -g.toe],
    [s + 0.35 * (1 - s), -0.3 * g.toe], [s + 0.75 * (1 - s), 0.08], [1, g.heel],
  ], p);
  if (p < s) {
    // Planted: the foot goes back exactly as fast as the body goes forward.
    const [f, u] = rock(pitch > 0 ? -size.heel : size.toe, pitch, size.ankle);
    return { f: half - p * g.stride + f, u, pitch, down: true };
  }
  // Swinging through, leaving and arriving at ground speed.
  const t = (p - s) / (1 - s);
  const m = -g.stride * (1 - s) * (1 - 0.65 * g.run);
  const t2 = t * t;
  const t3 = t2 * t;
  const along = (2 * t3 - 3 * t2 + 1) * -half + (t3 - 2 * t2 + t) * m + (-2 * t3 + 3 * t2) * half + (t3 - t2) * m;
  const from = rock(size.toe, -g.toe, size.ankle);
  const to = rock(-size.heel, g.heel, size.ankle);
  const w = t2 * (3 - 2 * t);
  return { f: along + lerp(from[0], to[0], w), u: lerp(from[1], to[1], w) + g.lift * Math.sin(Math.PI * t ** 0.8), pitch, down: false };
}

// The hips over a stride (p: the left foot's). sway and roll are positive
// towards the left, twist brings the left hip forward.
export function hips(p, g) {
  const low = lerp(0.05, g.duty / 2, g.run); // when the body is lowest
  const left = Math.sin(2 * Math.PI * (p - g.duty / 2 + 0.25));
  return { bob: -g.bob * Math.cos(4 * Math.PI * (p - low)), sway: g.sway * left, roll: g.roll * left, twist: g.twist * Math.cos(2 * Math.PI * p) };
}

// Thigh and shin angles that put the ankle `f` ahead of and `d` below the hip,
// with the knee in front.
export function solveLeg(f, d, thigh, shin) {
  const r = clamp(Math.hypot(f, d), Math.abs(thigh - shin) + 1e-4, (thigh + shin) * 0.9995);
  const aim = Math.atan2(f, d);
  const a = aim + Math.acos(clamp((thigh * thigh + r * r - shin * shin) / (2 * thigh * r), -1, 1));
  return { thigh: a, shin: Math.atan2(r * Math.sin(aim) - thigh * Math.sin(a), r * Math.cos(aim) - thigh * Math.cos(a)) };
}
