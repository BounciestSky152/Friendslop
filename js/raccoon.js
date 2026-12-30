// Your own raccoon. Simulated locally so it feels snappy.
import { CFG } from './config.js';
import { collideCircle, groundHeight } from './geo.js';
import { lerpAngle } from './util.js';

const R = CFG.raccoon;

export class Raccoon {
  constructor() {
    this.pos = { x: 0, y: 0, z: 12 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.grounded = true;
    this.stun = 0;
    this.coyote = 0; // still counts as on the ground just after stepping off
    this.wanted = 0; // a jump pressed just before landing still happens
    this.held = false;
  }

  place(x, y, z, [vx = 0, vy = 0, vz = 0] = []) {
    Object.assign(this.pos, { x, y, z });
    Object.assign(this.vel, { x: vx, y: vy, z: vz });
    if (vy > 4) this.stun = 0.8; // that one hurt
    this.grounded = false;
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  update(dt, move, camYaw, solids, speedScale = 1, boost = 1) {
    this.stun = Math.max(0, this.stun - dt);
    const controlled = this.stun === 0;
    let mx = 0;
    let mz = 0;
    if (controlled) {
      const fx = -Math.sin(camYaw);
      const fz = -Math.cos(camYaw);
      mx = fx * move.fwd - fz * move.strafe;
      mz = fz * move.fwd + fx * move.strafe;
      const len = Math.hypot(mx, mz);
      if (len > 1) { mx /= len; mz /= len; }
    }
    const top = (move.run ? R.run : R.walk) * speedScale * boost;
    const grip = Math.min(1, dt * (controlled ? (this.grounded ? 16 : 5) : 0.8));
    this.vel.x += (mx * top - this.vel.x) * grip;
    this.vel.z += (mz * top - this.vel.z) * grip;
    this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    this.wanted = move.jump && !this.held ? 0.12 : this.wanted - dt;
    this.held = move.jump;
    if (controlled && (move.jump || this.wanted > 0) && this.coyote > 0) {
      this.vel.y = R.jump * (speedScale < 1 ? 0.6 : Math.sqrt(boost));
      this.grounded = false;
      this.coyote = this.wanted = 0;
    }
    this.vel.y -= 17 * dt;

    const p = this.pos;
    const moved = collideCircle(solids, p.x + this.vel.x * dt, p.z + this.vel.z * dt, R.radius, p.y, p.y + 0.5, 0.18);
    p.x = moved.x;
    p.z = moved.z;
    const ground = groundHeight(solids, p.x, p.z, R.radius, p.y + 0.19);
    p.y += this.vel.y * dt;
    if (p.y <= ground) {
      p.y = ground;
      this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    if (Math.hypot(mx, mz) > 0.1) this.yaw = lerpAngle(this.yaw, Math.atan2(-mx, -mz), Math.min(1, dt * 14));
  }
}
