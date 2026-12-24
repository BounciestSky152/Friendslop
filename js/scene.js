// The mansion, the alley and the lights.
import * as THREE from '../vendor/three.module.js';
import { ROOMS, DANCE_FLOOR, CRATE, WALL_H } from './level.js';
import { box, tube, ball, cone, mat, flat, bakeStatic } from './models.js';

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const glow = new Map();
const lit = (color) => {
  if (!glow.has(color)) glow.set(color, flat(color));
  return glow.get(color);
};
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const shade = (n, k) => new THREE.Color(n).multiplyScalar(k).getHex();

function floorTexture(room) {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = hex(room.floor);
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = hex(shade(room.floor, 0.82));
    if (['Kitchen', 'Bathroom', 'Gallery'].includes(room.name)) {
      g.fillRect(0, 0, 64, 64);
      g.fillRect(64, 64, 64, 64);
    } else if (room.name === 'Alley') {
      for (let i = 0; i < 90; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 5, 3);
    } else if (['Ballroom', 'Pantry', 'Library'].includes(room.name)) {
      for (let x = 0; x < 128; x += 32) {
        g.fillRect(x, 0, 2, 128);
        g.fillRect(x, (x * 3) % 128, 32, 2);
      }
    } else {
      for (let x = 0; x <= 128; x += 64) {
        for (let y = 0; y <= 128; y += 64) {
          g.beginPath();
          g.arc(x, y, 14, 0, 7);
          g.fill();
          g.beginPath();
          g.arc(x + 32, y + 32, 8, 0, 7);
          g.fill();
        }
      }
    }
  });
}

export function textSprite(lines, { width = 512, height = 160, bg = '#2a1330', fg = '#ffe9a8', size = 56 } = {}) {
  return canvasTexture(width, height, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, width, height);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(8, 8, width - 16, height - 16);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${size}px Georgia, serif`;
    lines.forEach((l, i) => g.fillText(l, width / 2, height / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  });
}

function sign(parent, lines, [x, y, z], w, h, rotY = 0, opts) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textSprite(lines, opts) }));
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  parent.add(m);
  return m;
}

const PICTURES = [0x3f6f8f, 0x8f5a3f, 0x5b7a4a, 0x7a4a72, 0x9a7a35];

function painting(parent, x, y, z, rotY, i, w = 1.1, h = 0.8) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  box(g, 0xd9a93c, [0, 0, 0], [w + 0.14, h + 0.14, 0.05]);
  box(g, PICTURES[i % PICTURES.length], [0, 0, 0.03], [w, h, 0.02]);
  // A distinguished portrait of somebody round.
  ball(g, 0xf2c9a0, [0, 0.07, 0.04], 0.14, [1, 1.15, 0.2]);
  ball(g, 0x2a2333, [0, -0.2, 0.04], 0.24, [1.1, 0.75, 0.15]);
  for (const s of [-1, 1]) ball(g, 0x17171c, [s * 0.05, 0.1, 0.075], 0.018);
  parent.add(g);
}

function furniture(root, s) {
  const w = s.x1 - s.x0;
  const d = s.z1 - s.z0;
  const h = s.y1 - s.y0;
  const x = (s.x0 + s.x1) / 2;
  const z = (s.z0 + s.z1) / 2;
  switch (s.kind) {
    case 'buffet': {
      box(root, 0xf4f0e6, [x, h - 0.04, z], [w, 0.08, d]);
      box(root, 0x9b2f4f, [x, h - 0.3, z], [w - 0.02, 0.45, d - 0.02]);
      for (const cz of [s.z0 + 0.15, s.z1 - 0.15]) box(root, 0x3a2a1a, [x, (h - 0.5) / 2, cz], [w - 0.2, h - 0.5, 0.1]);
      break;
    }
    case 'counter':
    case 'island':
      box(root, 0x6fa8a0, [x, (h - 0.08) / 2, z], [w - 0.06, h - 0.08, d - 0.06]);
      box(root, 0x3c3a40, [x, h - 0.04, z], [w, 0.08, d]);
      for (let i = s.x0 + 0.5; i < s.x1; i += 0.9) box(root, 0xd9d2c0, [i, h - 0.25, z + d / 2], [0.2, 0.04, 0.04]);
      break;
    case 'bookcase': {
      box(root, 0x4a2f1c, [x, h / 2, z], [w, h, d]);
      const colors = [0xb03a48, 0x2f6b8f, 0x4f7a3a, 0xc99a2e, 0x6a4c93, 0xd9d2c0];
      let k = 0;
      for (let row = 0; row < 4; row++) {
        for (let bx = s.x0 + 0.15; bx < s.x1 - 0.1; bx += 0.14, k++) {
          box(root, colors[(k * 7) % colors.length], [bx, 0.3 + row * 0.56, s.z1], [0.1, 0.32 + ((k * 13) % 5) * 0.025, 0.06]);
        }
      }
      break;
    }
    case 'desk':
    case 'sidetable':
    case 'display':
      box(root, 0x6b4226, [x, h - 0.05, z], [w, 0.1, d]);
      for (const cx of [s.x0 + 0.08, s.x1 - 0.08]) for (const cz of [s.z0 + 0.08, s.z1 - 0.08]) box(root, 0x4a2f1c, [cx, (h - 0.1) / 2, cz], [0.1, h - 0.1, 0.1]);
      break;
    case 'pedestal':
      tube(root, 0xe8e4f0, [x, h / 2, z], w * 0.4, h - 0.1);
      box(root, 0xd9a93c, [x, h - 0.04, z], [w, 0.08, d]);
      box(root, 0xd9a93c, [x, 0.05, z], [w, 0.1, d]);
      // Velvet ropes.
      for (const [rx, rz] of [[-1.1, -1.1], [1.1, -1.1], [1.1, 1.1], [-1.1, 1.1]]) {
        tube(root, 0xd9a93c, [x + rx, 0.45, z + rz], 0.035, 0.9);
        ball(root, 0xd9a93c, [x + rx, 0.93, z + rz], 0.06);
      }
      break;
    case 'stage':
      box(root, 0x3a1f2a, [x, h / 2, z], [w, h, d]);
      // A piano nobody is playing.
      box(root, 0x17171c, [x - 0.2, h + 0.62, z - 0.3], [1.3, 0.5, 0.75]);
      box(root, 0xfdfbf4, [x - 0.2, h + 0.55, z + 0.12], [1.15, 0.06, 0.14]);
      for (const px of [-0.7, 0.3]) box(root, 0x17171c, [x + px, h + 0.2, z - 0.1], [0.1, 0.4, 0.1]);
      break;
    case 'toilet':
      tube(root, 0xf4f4f8, [x, 0.22, z + 0.05], 0.27, 0.44);
      box(root, 0xf4f4f8, [x, 0.6, s.z0 + 0.12], [0.55, 0.45, 0.2]);
      break;
    case 'sink':
      box(root, 0xf4f4f8, [x, h - 0.08, z], [w, 0.16, d]);
      tube(root, 0xd5dae6, [x, (h - 0.16) / 2, z], 0.1, h - 0.16);
      box(root, 0xbfe6f2, [s.x1 + 0.08, 1.7, z], [0.03, 0.8, 0.7]);
      break;
    case 'dumpster':
      box(root, 0x2f6b4f, [x, h / 2, z], [w, h, d]);
      box(root, 0x1f4a36, [x, h + 0.06, z - 0.15], [w + 0.1, 0.1, d * 0.8]).rotation.x = -0.12;
      sign(root, ['SNACKS'], [x + w / 2 + 0.01, h / 2, z], 0.9, 0.3, Math.PI / 2, { bg: '#2f6b4f', fg: '#e8f5d0', size: 90 });
      break;
    default:
      box(root, 0x888888, [x, h / 2, z], [w, h, d]);
  }
}

export function buildScene(level) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141433);
  scene.fog = new THREE.Fog(0x141433, 26, 55);
  const root = new THREE.Group();
  scene.add(root);

  for (const room of ROOMS) {
    const w = room.maxX - room.minX;
    const d = room.maxZ - room.minZ;
    const tex = floorTexture(room);
    tex.repeat.set(w / 1.6, d / 1.6);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshToonMaterial({ map: tex }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((room.minX + room.maxX) / 2, 0, (room.minZ + room.maxZ) / 2);
    floor.receiveShadow = true;
    root.add(floor);
    if (!room.outdoor) {
      // Single-sided, so cameras above the ceiling can peek in like a dollhouse.
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshToonMaterial({ color: 0x8f7f95, emissive: 0x2a2030 }));
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(floor.position.x, WALL_H, floor.position.z);
      root.add(ceiling);
    }
  }
  const street = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat(0x1c2a22));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, -0.02, 0);
  root.add(street);

  for (const s of level.solids) {
    const w = s.x1 - s.x0;
    const d = s.z1 - s.z0;
    const x = (s.x0 + s.x1) / 2;
    const z = (s.z0 + s.z1) / 2;
    if (s.kind === 'wall') {
      box(root, 0xe8d5b0, [x, (s.y0 + s.y1) / 2, z], [w, s.y1 - s.y0, d]);
      if (s.y0 === 0) {
        box(root, 0x6b3b3b, [x, 0.5, z], [w + 0.05, 1.0, d + 0.05]);
        box(root, 0xd9a93c, [x, 1.02, z], [w + 0.08, 0.05, d + 0.08]);
      }
      box(root, 0xfff4dc, [x, WALL_H - 0.06, z], [w + 0.07, 0.1, d + 0.07]);
    } else if (s.kind === 'fence') {
      box(root, 0x6a3f35, [x, s.y1 / 2, z], [w, s.y1, d]);
      box(root, 0x8a8580, [x, s.y1 + 0.05, z], [w + 0.1, 0.12, d + 0.1]);
    } else {
      furniture(root, s);
    }
  }

  // Art.
  painting(root, -11.85, 1.9, -6, Math.PI / 2, 0);
  painting(root, -11.85, 1.9, 0, Math.PI / 2, 1, 1.6, 1.0);
  painting(root, 11.85, 2.0, -5.5, -Math.PI / 2, 2);
  painting(root, 11.85, 2.0, 0.8, -Math.PI / 2, 3, 1.5, 1.1);
  painting(root, 11.85, 2.0, 5, -Math.PI / 2, 4);
  painting(root, -3.4, 1.9, -7.85, 0, 1);
  painting(root, 3.4, 1.9, -7.85, 0, 3);
  painting(root, 5.15, 1.9, 0, Math.PI / 2, 2);
  painting(root, -5.15, 1.9, 0, -Math.PI / 2, 4);

  // Dance floor.
  const cols = [0xff5d8f, 0x49b6ff, 0xffd23f, 0x7be04a];
  const tiles = [];
  const tw = (DANCE_FLOOR.maxX - DANCE_FLOOR.minX) / 5;
  const td = (DANCE_FLOOR.maxZ - DANCE_FLOOR.minZ) / 5;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const m = box(root, 0, [DANCE_FLOOR.minX + (i + 0.5) * tw, 0.006, DANCE_FLOOR.minZ + (j + 0.5) * td], [tw - 0.05, 0.012, td - 0.05]);
      m.material = new THREE.MeshBasicMaterial({ color: cols[(i + j) % 4], transparent: true, opacity: 0.55 });
      m.userData.keep = true; // they flash
      tiles.push(m);
    }
  }
  sign(root, ['DANCE', '(anything goes)'], [0, 2.75, -7.86], 2.4, 0.75, 0, { bg: '#2a1330', size: 52 });

  // Front of the house.
  sign(root, ['THE PEMBERTON SOIRÉE', 'HUMANS ONLY'], [0, 2.95, 8.14], 2.9, 0.9, 0, { width: 640, size: 46 });
  for (const s of [-1, 1]) {
    box(root, 0x3a2a1a, [s * 1.27, 1.3, 8], [0.14, 2.6, 0.34]);
    ball(root, 0xffe9a8, [s * 1.7, 2.2, 8.22], 0.11).material = lit(0xffe9a8);
    box(root, 0x22304f, [s * 4.4, 1.8, 8.14], [1.6, 1.3, 0.04]).material = lit(0xffd98a);
    box(root, 0x3a2a1a, [s * 4.4, 1.8, 8.17], [0.07, 1.3, 0.03]);
    box(root, 0x3a2a1a, [s * 4.4, 1.8, 8.17], [1.6, 0.07, 0.03]);
  }
  box(root, 0xa82f45, [0, 0.008, 9.4], [2.2, 0.016, 2.8]);
  sign(root, ['EXIT: the alley', 'walk the coat out to leave'], [-9.86, 1.7, 11], 2.6, 0.8, Math.PI / 2, { bg: '#1c2a22', fg: '#d8ffd0', size: 40 });
  sign(root, ['HOW TO BE A MAN', '1. Everyone get in the coat', '2. Go inside', '3. Act natural'], [9.86, 1.55, 12], 2.6, 1.5, -Math.PI / 2, { width: 640, height: 370, bg: '#f4efe6', fg: '#3a2a1a', size: 40 });
  // Streetlamp, moon and stars.
  tube(root, 0x22222a, [-7, 1.7, 9.2], 0.07, 3.4);
  ball(root, 0xffe9a8, [-7, 3.45, 9.2], 0.2).material = lit(0xfff2c0);
  ball(root, 0xffffff, [14, 20, 30], 1.6).material = new THREE.MeshBasicMaterial({ color: 0xfdf6d8, fog: false });
  const stars = [];
  for (let i = 0; i < 250; i++) {
    const a = i * 2.4;
    const r = 35 + (i % 17);
    stars.push(Math.cos(a) * r, 12 + ((i * 7) % 23), Math.sin(a) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  root.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, fog: false })));

  // The crate of shame.
  const crate = new THREE.Group();
  crate.position.set(CRATE.x, 0, CRATE.z);
  box(crate, 0x8a6a48, [0, 0.03, 0], [0.9, 0.06, 0.8]);
  box(crate, 0x8a6a48, [0, 0.72, 0], [0.9, 0.06, 0.8]);
  for (let i = -4; i <= 4; i++) {
    tube(crate, 0x8b8f99, [i * 0.1, 0.37, -0.37], 0.012, 0.66);
    tube(crate, 0x8b8f99, [i * 0.1, 0.37, 0.37], 0.012, 0.66);
  }
  sign(crate, ['ANIMAL CONTROL'], [0, 0.92, -0.38], 0.85, 0.2, Math.PI, { height: 120, size: 50 });
  root.add(crate);

  // Chandeliers and a fixed set of lamps (constant count, so no shader hitches).
  for (const [cx, cz] of [[0, -3], [-8.5, 0], [8.5, 0], [0, 5]]) {
    tube(root, 0xd9a93c, [cx, WALL_H - 0.2, cz], 0.02, 0.4);
    cone(root, 0xd9a93c, [cx, WALL_H - 0.45, cz], 0.42, 0.2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ball(root, 0xfff2c0, [cx + Math.cos(a) * 0.36, WALL_H - 0.56, cz + Math.sin(a) * 0.36], 0.06).material = lit(0xfff2c0);
    }
  }
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x4a3a66, 1.3));
  const lamp = (x, y, z, color, power, range = 13) => {
    const l = new THREE.PointLight(color, power, range, 1.6);
    l.position.set(x, y, z);
    scene.add(l);
  };
  lamp(0, 2.6, -3, 0xffd9a0, 11);
  lamp(-8.5, 2.6, 0, 0xffc890, 8);
  lamp(8.5, 2.6, -2, 0xcfe0ff, 9);
  lamp(0, 2.6, 5, 0xffd9a0, 8);
  lamp(-7, 2.7, -13, 0xf0f6ff, 11);
  lamp(7, 2.7, -13, 0xffb870, 11);
  lamp(-7, 3.2, 10.5, 0xffe2a0, 16);
  const sun = new THREE.DirectionalLight(0xaabfff, 0.7);
  sun.position.set(10, 18, 14);
  scene.add(sun);

  bakeStatic(root);
  return { scene, tiles };
}
