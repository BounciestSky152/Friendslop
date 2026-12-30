// The shared body: feet you steer, a torso that behaves like a barely balanced
// inverted pendulum, and two floppy arms. Pure maths so it can be unit tested.
import { CFG } from '../config.js';
import { collideCircle } from '../geo.js';
import { clamp } from '../util.js';

const G = CFG.guy;
export const SIDES = ['left', 'right'];
const SIGN = { left: -1, right: 1 };

export const forward = (h) => ({ x: -Math.sin(h), z: -Math.cos(h) });
export const rightOf = (h) => ({ x: Math.cos(h), z: -Math.sin(h) });

export function createBody(x, z, heading = 0) {
  const hand = (side) => ({ x: SIGN[side] * 0.45, y: 0.95, z: 0, vx: 0, vy: 0, vz: 0, speed: 0 });
  return {
    x, z, heading, vx: 0, vz: 0,
    lx: 0, lz: 0, wx: 0, wz: 0, // lean (world axes, radians) and lean velocity
    gust: { x: 0, z: 0, tx: 0, tz: 0, t: 0 },
    hop: 0, hopV: 0, phase: 0, age: 0,
    head: { yaw: 0, pitch: 0 },
    hands: { left: hand('left'), right: hand('right') }, // x/z relative to the feet
  };
}

export const leanAmount = (b) => Math.hypot(b.lx, b.lz);

// A point `height` up the torso, displaced by the current lean.
export function torsoPoint(b, height, side = 0, ahead = 0) {
  const f = forward(b.heading);
  const r = rightOf(b.heading);
  return {
    x: b.x + r.x * side + f.x * ahead + b.lx * height * 0.9,
    y: height * Math.cos(Math.min(leanAmount(b), 1.2)) + b.hop,
    z: b.z + r.z * side + f.z * ahead + b.lz * height * 0.9,
  };
}
export const shoulder = (b, side) => torsoPoint(b, G.shoulderY, SIGN[side] * G.shoulderX);
export const mouth = (b) => torsoPoint(b, G.mouthY, 0, 0.24);
export const eyes = (b) => torsoPoint(b, G.eyeY, 0, 0.12);
export const handWorld = (b, side) => ({
  x: b.x + b.hands[side].x,
  y: b.hands[side].y,
  z: b.z + b.hands[side].z,
});

// Body-relative <-> world, used to send arm aim over the network.
export function toLocal(b, p) {
  const f = forward(b.heading);
  const r = rightOf(b.heading);
  const dx = p.x - b.x;
  const dz = p.z - b.z;
  return [dx * r.x + dz * r.z, p.y, dx * f.x + dz * f.z];
}
export function fromLocal(b, [side, y, ahead]) {
  const f = forward(b.heading);
  const r = rightOf(b.heading);
  return { x: b.x + r.x * side + f.x * ahead, y, z: b.z + r.z * side + f.z * ahead };
}

export function kick(b, x, z) {
  b.wx += x;
  b.wz += z;
}

// Walls stop a paw; tables and counters are something to rest it on.
function restHand(b, hand, solids) {
  const free = collideCircle(solids.filter((s) => s.y1 > 1.4), b.x + hand.x, b.z + hand.z, 0.07, hand.y - 0.07, hand.y + 0.07, 0);
  hand.x = free.x - b.x;
  hand.z = free.z - b.z;
  for (const s of solids) {
    if (s.y1 > 1.4 || hand.y >= s.y1 + 0.04) continue;
    if (free.x < s.x0 || free.x > s.x1 || free.z < s.z0 || free.z > s.z1) continue;
    hand.y = s.y1 + 0.04;
    hand.vy = Math.max(0, hand.vy);
  }
}

/**
 * input: { walk, turn, run, hop, lean: {x, y}, leanYaw, arms: {left, right} }
 *   arms.* = world-space target point, or null to let the arm dangle
 * load: mass held by each hand. wobble: scales random swaying.
 */
export function stepBody(b, dt, input, solids, load = {}, random = Math.random, wobble = 1, mods = {}, push = null) {
  const events = { fell: false, bump: 0, landed: false };
  const quick = mods.speed || 1;
  const reach = G.reachMax + (mods.reach || 0);
  b.age += dt;

  // Feet. Turning eases in and out rather than snapping.
  b.spin = (b.spin || 0) + (input.turn * G.turn - (b.spin || 0)) * Math.min(1, dt * G.turnSharpness);
  b.heading += b.spin * dt;
  const f = forward(b.heading);
  const speed = quick * (input.walk > 0 ? input.walk * (input.run ? G.run : G.walk) : input.walk * G.back);
  const px = b.vx;
  const pz = b.vz;
  let dvx = f.x * speed - b.vx;
  let dvz = f.z * speed - b.vz;
  const dv = Math.hypot(dvx, dvz);
  const max = G.accel * dt;
  if (dv > max) { dvx *= max / dv; dvz *= max / dv; }
  b.vx += dvx;
  b.vz += dvz;

  const moved = collideCircle(solids, b.x + b.vx * dt, b.z + b.vz * dt, G.radius, 0, 2.2);
  if (moved.hit) {
    const into = -(b.vx * moved.hit.nx + b.vz * moved.hit.nz);
    if (into > 0) {
      b.vx += moved.hit.nx * into;
      b.vz += moved.hit.nz * into;
      if (into > 0.9) {
        events.bump = into;
        kick(b, -moved.hit.nx * into * 0.75, -moved.hit.nz * into * 0.75);
      }
    }
  }
  b.x = moved.x;
  b.z = moved.z;
  b.phase += Math.hypot(b.vx, b.vz) * dt * 4.2;

  // The torso lags behind whatever the feet just did.
  kick(b, -(b.vx - px) * 0.25, -(b.vz - pz) * 0.25);

  // Little hop: fun, and a terrible idea.
  if (input.hop && b.hop === 0) b.hopV = 2.7;
  if (b.hopV !== 0 || b.hop > 0) {
    b.hopV -= 13 * dt;
    b.hop += b.hopV * dt;
    if (b.hop <= 0) {
      b.hop = 0;
      b.hopV = 0;
      events.landed = true;
      const a = random() * Math.PI * 2;
      kick(b, Math.cos(a) * 0.9, Math.sin(a) * 0.9);
    }
  }

  // Random sway, rougher the faster you go.
  const gust = b.gust;
  gust.t -= dt;
  if (gust.t <= 0) {
    gust.t = 0.25 + random() * 0.45;
    const moving = Math.hypot(b.vx, b.vz);
    const size = (0.18 + moving * 0.48) * wobble * (0.4 + random() * 0.6);
    const a = random() * Math.PI * 2;
    gust.tx = Math.cos(a) * size;
    gust.tz = Math.sin(a) * size;
  }
  gust.x += (gust.tx - gust.x) * Math.min(1, dt * 6);
  gust.z += (gust.tz - gust.z) * Math.min(1, dt * 6);

  const muscle = G.stiffness + (mods.stiffness || 0) - G.topple;
  let ax = gust.x - muscle * b.lx - G.damping * b.wx;
  let az = gust.z - muscle * b.lz - G.damping * b.wz;
  // Something outside is shoving (a rocking ship, say).
  if (push) {
    ax += push.x;
    az += push.z;
  }

  // Head counter-lean, relative to where the head is looking.
  if (input.lean && (input.lean.x || input.lean.y)) {
    const yaw = input.leanYaw ?? b.heading;
    const lf = forward(yaw);
    const lr = rightOf(yaw);
    const strength = G.leanInput * (mods.lean || 1);
    ax += (lr.x * input.lean.x + lf.x * input.lean.y) * strength;
    az += (lr.z * input.lean.x + lf.z * input.lean.y) * strength;
  }

  // Arms: spring toward their targets; outstretched weight drags the torso.
  for (const side of SIDES) {
    const hand = b.hands[side];
    const s = shoulder(b, side);
    let target = input.arms?.[side];
    if (!target) {
      // Dangle and swing with the walk.
      const swing = Math.sin(b.phase) * 0.22 * SIGN[side] * Math.min(1, Math.hypot(b.vx, b.vz));
      target = torsoPoint(b, 0.82, SIGN[side] * 0.52, swing);
    }
    let tx = target.x - s.x;
    let ty = target.y - s.y;
    let tz = target.z - s.z;
    const d = Math.hypot(tx, ty, tz);
    if (d > reach) { tx *= reach / d; ty *= reach / d; tz *= reach / d; }
    const goal = { x: s.x + tx - b.x, y: clamp(s.y + ty, 0.06, 2.5), z: s.z + tz - b.z };
    const stiff = 90 / (1 + (load[side] || 0) * 0.06);
    hand.vx += ((goal.x - hand.x) * stiff - hand.vx * 13) * dt;
    hand.vy += ((goal.y - hand.y) * stiff - hand.vy * 13) * dt;
    hand.vz += ((goal.z - hand.z) * stiff - hand.vz * 13) * dt;
    hand.x += hand.vx * dt;
    hand.y += hand.vy * dt;
    hand.z += hand.vz * dt;
    hand.speed = Math.hypot(hand.vx, hand.vy, hand.vz);
    restHand(b, hand, solids);

    const pull = 0.22 + (load[side] || 0) * 0.15;
    const ox = b.x + hand.x - (b.x + b.lx * G.shoulderY * 0.9);
    const oz = b.z + hand.z - (b.z + b.lz * G.shoulderY * 0.9);
    ax += ox * pull;
    az += oz * pull;
  }

  b.wx += ax * dt;
  b.wz += az * dt;
  b.lx += b.wx * dt;
  b.lz += b.wz * dt;
  // A moment of grace right after standing up.
  if (b.age < 1.5) {
    const lean = leanAmount(b);
    if (lean > 0.3) { b.lx *= 0.3 / lean; b.lz *= 0.3 / lean; b.wx *= 0.8; b.wz *= 0.8; }
  }
  events.fell = leanAmount(b) > G.fallAt;
  return events;
}
