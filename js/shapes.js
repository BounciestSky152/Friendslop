// The building blocks of every model: smooth enough to read as solid things
// rather than facets, with softened edges that catch the light.
import * as THREE from '../vendor/three.module.js';
import { isTouch } from './device.js';

// Phones get a somewhat lighter mesh; everything else the smooth one.
const seg = (n) => Math.max(8, Math.round(n * (isTouch ? 0.66 : 1)));

const sphere = (w, h) => new THREE.SphereGeometry(1, seg(w), seg(h));
// Four grades of sphere, so tiny things do not cost what big ones do.
export const BALL = sphere(28, 20);
export const PEBBLE = sphere(20, 14);
export const MARBLE = sphere(14, 10);
export const BEAD = sphere(10, 7);
export const sphereFor = (r) => (r < 0.03 ? BEAD : r < 0.075 ? MARBLE : r < 0.17 ? PEBBLE : BALL);
export const TUBE = new THREE.CylinderGeometry(1, 1, 1, seg(22));
export const WIRE = new THREE.CylinderGeometry(1, 1, 1, 8);
export const CONE = new THREE.ConeGeometry(1, 1, seg(20), 2);
// Limbs: wider at the top, rounded off at both ends so no rim shows.
const limbShape = [[0.001, -0.5], [0.52, -0.49], [0.76, -0.43], [1, 0.42], [0.72, 0.488], [0.001, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
export const TAPER = new THREE.LatheGeometry(limbShape, seg(24));
export const RING = new THREE.TorusGeometry(1, 0.22, seg(10), seg(30));

// Rooms are seen from further off than faces are, and there is a lot of room:
// scenery is built from lighter versions of the same shapes.
export const SCENERY = new Map([
  [BALL, sphere(18, 13)],
  [PEBBLE, sphere(13, 9)],
  [MARBLE, sphere(10, 7)],
  [BEAD, sphere(7, 5)],
  [TUBE, new THREE.CylinderGeometry(1, 1, 1, seg(14))],
  [CONE, new THREE.ConeGeometry(1, 1, seg(14))],
  [RING, new THREE.TorusGeometry(1, 0.22, 8, seg(22))],
]);

// Loot gets looked at from closer than rooms do, and there are dozens of
// pieces in every level: somewhere between the two.
const HANDHELD = new Map([
  [BALL, sphere(20, 14)],
  [PEBBLE, sphere(16, 11)],
  [MARBLE, sphere(12, 9)],
  [BEAD, sphere(8, 6)],
  [TUBE, new THREE.CylinderGeometry(1, 1, 1, seg(18))],
  [CONE, new THREE.ConeGeometry(1, 1, seg(16))],
  [RING, new THREE.TorusGeometry(1, 0.22, 8, seg(22))],
]);
export const forHand = (geometry) => HANDHELD.get(geometry) ?? geometry;

const boxes = new Map();
// A box with rounded edges and corners; very thin ones are left square.
export function roundedBox(w, h, d) {
  const key = `${w.toFixed(3)} ${h.toFixed(3)} ${d.toFixed(3)}`;
  let g = boxes.get(key);
  if (g) return g;
  const thin = Math.min(w, h, d);
  if (thin < 0.035) {
    boxes.set(key, (g = new THREE.BoxGeometry(w, h, d)));
    return g;
  }
  const r = Math.min(0.032, thin * 0.32);
  const cells = 3; // across each face: bevel, flat, bevel
  g = new THREE.BoxGeometry(1, 1, 1, cells, cells, cells);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const inner = [w / 2 - r, h / 2 - r, d / 2 - r];
  const half = 0.5 / cells;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)];
    const sign = at.map(Math.sign);
    v.set(at[0] - sign[0] * half, at[1] - sign[1] * half, at[2] - sign[2] * half).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, sign[0] * inner[0] + v.x * r, sign[1] * inner[1] + v.y * r, sign[2] * inner[2] + v.z * r);
  }
  g.userData.size = [w, h, d];
  boxes.set(key, g);
  return g;
}

// What a piece of scenery is built from: lighter shapes, and square corners on
// anything too small for its bevel to show across a room.
export function forScenery(geometry) {
  const size = geometry.userData.size;
  if (!size || Math.max(...size) > 0.6) return SCENERY.get(geometry) ?? geometry;
  let plain = SCENERY.get(geometry);
  if (!plain) SCENERY.set(geometry, (plain = new THREE.BoxGeometry(...size)));
  return plain;
}

const turned = new Map();
// A shape turned on a lathe from a few (radius, height) points. `soft` runs a
// curve through them; leave it off for crisp steps.
export function lathed(points, soft = true, around = 32) {
  const key = `${points.join(';')} ${soft} ${around}`;
  let g = turned.get(key);
  if (g) return g;
  let outline = points.map(([r, y]) => new THREE.Vector2(r, y));
  if (soft) outline = new THREE.SplineCurve(outline).getPoints(points.length * 4).map((q) => q.set(Math.max(0, q.x), q.y));
  g = new THREE.LatheGeometry(outline, seg(around));
  turned.set(key, g);
  return g;
}
