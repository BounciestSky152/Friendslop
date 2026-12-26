// Rigid bodies for everything that can be knocked over (runs on the host only).
import { ITEMS } from '../items.js';

const STATIC = 0x0001;
const ITEM = 0x0002;
const KIN = 0x0004;
const HELD = 0x0008;
const groups = (member, filter) => (member << 16) | filter;
export const ITEM_GROUPS = groups(ITEM, STATIC | ITEM | KIN | HELD);
export const HELD_GROUPS = groups(HELD, STATIC | ITEM);

export function createWorld(R, solids) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const colliders = new Map(); // solid -> collider, so doors can open
  const fixed = (hx, hy, hz, x, y, z) =>
    world.createCollider(
      R.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setCollisionGroups(groups(STATIC, ITEM | HELD))
        .setFriction(0.8),
    );
  fixed(30, 0.5, 30, 0, -0.5, 0);
  for (const s of solids) {
    colliders.set(s, fixed((s.x1 - s.x0) / 2, (s.y1 - s.y0) / 2, (s.z1 - s.z0) / 2,
      (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2));
  }
  return { world, colliders };
}

export function addItemBody(R, world, type, x, y, z) {
  const def = ITEMS[type];
  const [w, h, d] = def.size;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setAngularDamping(0.6).setCcdEnabled(def.mass < 2),
  );
  const shape =
    def.shape === 'ball' ? R.ColliderDesc.ball(w / 2)
      : def.shape === 'cylinder' ? R.ColliderDesc.cylinder(h / 2, w / 2)
        : R.ColliderDesc.cuboid(w / 2, h / 2, d / 2);
  const collider = world.createCollider(
    shape
      .setMass(def.mass)
      .setFriction(0.75)
      .setRestitution(def.shape === 'ball' ? 0.75 : 0.12)
      .setCollisionGroups(ITEM_GROUPS),
    body,
  );
  return { body, collider };
}

// A shape the players/guests drag around that shoves items out of the way.
export class Pusher {
  constructor(R, world, shape) {
    this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -30, 0));
    world.createCollider(shape.setCollisionGroups(groups(KIN, ITEM)), this.body);
    this.active = false;
  }

  move(x, y, z) {
    if (this.active) this.body.setNextKinematicTranslation({ x, y, z });
    else this.body.setTranslation({ x, y, z }, true); // appear without flinging things
    this.active = true;
  }

  park() {
    if (!this.active) return;
    this.body.setTranslation({ x: 0, y: -30, z: 0 }, false);
    this.active = false;
  }
}
