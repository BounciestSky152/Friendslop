// Juice: confetti and debris, dust, contact shadows, loot glints and the little
// symbols that pop up over people's heads.
import * as THREE from '../vendor/three.module.js';
import { canvasTexture, shadowMaterial } from './look.js';

const CONFETTI = [0xff5d8f, 0x49c6ff, 0xffd23f, 0x8ee05a, 0xc47bff, 0xffffff];
const CHUNKS = 420;
const PUFFS = 140;
const SHADOWS = 180;

// ------------------------------------------------------------------ symbols
function starPath(g, x, y, outer, inner, points = 5) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
}

const bubble = (g, fill) => {
  g.fillStyle = fill;
  g.strokeStyle = '#1b1024';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(64, 58, 48, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(48, 101);
  g.lineTo(64, 123);
  g.lineTo(80, 101);
  g.fill();
  g.stroke();
};

const letter = (g, text, color) => {
  g.fillStyle = color;
  g.font = '700 76px Fredoka, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 62);
};

const DRAW = {
  alert: (g) => { bubble(g, '#ff4d6d'); letter(g, '!', '#fff'); },
  hmm: (g) => { bubble(g, '#ffd23f'); letter(g, '?', '#2a1630'); },
  stink: (g) => { bubble(g, '#b7e36b'); letter(g, '~', '#2a4a12'); },
  dizzy: (g) => {
    g.lineWidth = 6;
    g.strokeStyle = '#1b1024';
    g.fillStyle = '#ffe14d';
    for (const [x, y, r] of [[30, 70, 22], [66, 40, 27], [101, 72, 20]]) {
      starPath(g, x, y, r, r * 0.45);
      g.stroke();
      g.fill();
    }
  },
  glint: (g) => {
    g.fillStyle = '#fff6c9';
    starPath(g, 64, 64, 62, 8, 4);
    g.fill();
  },
  drop: (g) => {
    g.fillStyle = '#7fd4ff';
    g.strokeStyle = '#1b1024';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(64, 12);
    g.bezierCurveTo(76, 46, 98, 62, 98, 86);
    g.arc(64, 86, 34, 0, Math.PI);
    g.bezierCurveTo(30, 62, 52, 46, 64, 12);
    g.fill();
    g.stroke();
  },
};

const materials = new Map();
export function symbol(kind, size) {
  if (!materials.has(kind)) {
    const map = canvasTexture(128, 128, DRAW[kind], { repeat: false });
    const extra = kind === 'glint' ? { blending: THREE.AdditiveBlending } : {};
    materials.set(kind, new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, ...extra }));
  }
  const sprite = new THREE.Sprite(materials.get(kind));
  sprite.scale.setScalar(size);
  return sprite;
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const instanced = (geometry, material, count) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    };
    this.chunks = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), CHUNKS);
    this.puffs = instanced(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xf1e6d6, transparent: true, opacity: 0.34, depthWrite: false }),
      PUFFS,
    );
    this.shadows = instanced(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shadowMaterial(0.46), SHADOWS);
    this.shadows.userData.fakeShade = true; // real shadows replace these in "ultra"
    this.shadows.renderOrder = 1;
    this.bits = [];
    this.dusts = [];
    this.floats = []; // sprites with a short life
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.used = 0;
  }

  // Cubes that tumble: crumbs, shards, sparks.
  burst(at, colors, count, force, { size = 0.05, gravity = 9, life = 0.9, up = 1 } = {}) {
    const list = Array.isArray(colors) ? colors : [colors];
    for (let i = 0; i < count && this.bits.length < CHUNKS; i++) {
      this.bits.push({
        x: at.x, y: at.y, z: at.z,
        vx: (Math.random() - 0.5) * force * 2,
        vy: Math.random() * force * up,
        vz: (Math.random() - 0.5) * force * 2,
        spin: Math.random() * 12 - 6,
        angle: Math.random() * 6,
        life: life * (0.6 + Math.random() * 0.8),
        size: size * (0.6 + Math.random() * 0.9),
        flat: gravity < 5,
        gravity,
        color: list[i % list.length],
      });
    }
  }

  confetti(at, count = 60) {
    this.burst({ x: at.x, y: at.y + 1.2, z: at.z }, CONFETTI, count, 2.6, { size: 0.055, gravity: 3.4, life: 1.8, up: 1.4 });
  }

  dust(at, size = 0.09, count = 3) {
    for (let i = 0; i < count && this.dusts.length < PUFFS; i++) {
      this.dusts.push({
        x: at.x + (Math.random() - 0.5) * size * 3,
        y: at.y + size * 0.5,
        z: at.z + (Math.random() - 0.5) * size * 3,
        vy: 0.2 + Math.random() * 0.35,
        age: 0,
        life: 0.45 + Math.random() * 0.3,
        size: size * (0.7 + Math.random() * 0.8),
      });
    }
  }

  // A symbol that rises and fades: glints on loot, sweat off a wobbling man.
  pop(kind, at, size, { life = 0.7, vx = 0, vy = 0.25, vz = 0, gravity = 0 } = {}) {
    const sprite = symbol(kind, size);
    sprite.position.set(at.x, at.y, at.z);
    this.scene.add(sprite);
    this.floats.push({ sprite, size, life, age: 0, vx, vy, vz, gravity, pulse: kind === 'glint' });
  }

  // Call once a frame, then `shadow` for everything that moves.
  clearShadows() {
    this.used = 0;
  }

  shadow(x, y, z, radius) {
    if (this.used >= SHADOWS || radius <= 0.01) return;
    this.dummy.position.set(x, y + 0.013, z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(radius, 1, radius);
    this.dummy.updateMatrix();
    this.shadows.setMatrixAt(this.used++, this.dummy.matrix);
  }

  update(dt) {
    this.shadows.count = this.used;
    this.shadows.instanceMatrix.needsUpdate = true;

    this.bits = this.bits.filter((b) => (b.life -= dt) > 0);
    this.bits.forEach((b, i) => {
      b.vy -= b.gravity * dt;
      // Paper flutters; heavier things just fall.
      if (b.flat) { b.vx *= 1 - dt * 1.4; b.vz *= 1 - dt * 1.4; b.vy = Math.max(b.vy, -0.9); }
      b.x += b.vx * dt;
      b.y = Math.max(0.02, b.y + b.vy * dt);
      b.z += b.vz * dt;
      if (b.y > 0.03) b.angle += b.spin * dt;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(b.angle, b.angle * 0.7, 0);
      const s = b.size * Math.min(1, b.life * 3);
      this.dummy.scale.set(s, b.flat ? s * 0.18 : s, s);
      this.dummy.updateMatrix();
      this.chunks.setMatrixAt(i, this.dummy.matrix);
      this.chunks.setColorAt(i, this.color.set(b.color));
    });
    this.chunks.count = this.bits.length;
    this.chunks.instanceMatrix.needsUpdate = true;
    if (this.chunks.instanceColor) this.chunks.instanceColor.needsUpdate = true;

    this.dusts = this.dusts.filter((d) => (d.age += dt) < d.life);
    this.dusts.forEach((d, i) => {
      d.y += d.vy * dt;
      const t = d.age / d.life;
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(d.size * Math.sin(Math.PI * Math.min(0.95, t * 0.8 + 0.15)));
      this.dummy.updateMatrix();
      this.puffs.setMatrixAt(i, this.dummy.matrix);
    });
    this.puffs.count = this.dusts.length;
    this.puffs.instanceMatrix.needsUpdate = true;

    this.floats = this.floats.filter((f) => {
      f.age += dt;
      if (f.age >= f.life) { this.scene.remove(f.sprite); return false; }
      f.vy -= f.gravity * dt;
      f.sprite.position.x += f.vx * dt;
      f.sprite.position.y += f.vy * dt;
      f.sprite.position.z += f.vz * dt;
      const t = f.age / f.life;
      f.sprite.scale.setScalar(f.size * (f.pulse ? Math.sin(Math.PI * t) : Math.min(1, t * 8) * Math.min(1, (1 - t) * 4)));
      return true;
    });
  }
}
