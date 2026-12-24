// The mansion, the alley and the lights.
import * as THREE from '../vendor/three.module.js';
import { CRATE, WALL_H } from './level.js';
import { box, tube, ball, cone, mat, flat, bakeStatic, stretch } from './models.js';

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
    if (room.style === 'check') {
      g.fillRect(0, 0, 64, 64);
      g.fillRect(64, 64, 64, 64);
    } else if (room.style === 'gravel') {
      for (let i = 0; i < 90; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 5, 3);
    } else if (room.style === 'planks') {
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
      // A piano somebody really should play.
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
    case 'trex':
      box(root, 0x6b6f7a, [x, h / 2, z], [w, h, d]);
      box(root, 0xb9a26a, [x, h - 0.02, z], [w + 0.08, 0.05, d + 0.08]);
      sign(root, ['PLEASE DO NOT TOUCH'], [x, h / 2, s.z1 + 0.015], 1.5, 0.24, 0, { height: 90, size: 40 });
      break;
    case 'bench':
      box(root, 0x6b3b3b, [x, h - 0.06, z], [w, 0.12, d]);
      for (const cx of [s.x0 + 0.1, s.x1 - 0.1]) for (const cz of [s.z0 + 0.1, s.z1 - 0.1]) box(root, 0x2b2a33, [cx, (h - 0.1) / 2, cz], [0.08, h - 0.1, 0.08]);
      break;
    case 'sarcophagus':
      box(root, 0xc9973c, [x, h / 2, z], [w, h, d]);
      ball(root, 0xffc93c, [x, h, z - d * 0.3], 0.34, [1, 0.35, 1]);
      for (let k = 0; k < 4; k++) box(root, 0x1b4f9c, [x, h + 0.01, z + k * 0.28 - 0.2], [w * 0.8, 0.02, 0.1]);
      break;
    case 'plinth':
    case 'idolstand':
      box(root, 0xe8e4f0, [x, h / 2, z], [w * 0.75, h - 0.1, d * 0.75]);
      box(root, s.kind === 'idolstand' ? 0xd9a93c : 0x9a96a6, [x, h - 0.04, z], [w, 0.08, d]);
      box(root, 0x9a96a6, [x, 0.05, z], [w, 0.1, d]);
      if (s.kind === 'idolstand') sign(root, ['DO NOT REMOVE', 'PRESSURE PLATE'], [x, h * 0.55, s.z1 - d * 0.11], 0.5, 0.24, 0, { height: 240, size: 52 });
      break;
    case 'bar':
      box(root, 0x4a2f1c, [x, (h - 0.08) / 2, z], [w, h - 0.08, d]);
      box(root, 0xd9a93c, [x, h - 0.04, z], [w + 0.08, 0.08, d + 0.08]);
      for (let k = s.z0 + 0.3; k < s.z1; k += 0.5) box(root, 0x2b1c10, [s.x0 < 0 ? s.x1 + 0.01 : s.x0 - 0.01, h * 0.45, k], [0.03, h * 0.6, 0.3]);
      break;
    case 'piano':
      box(root, 0x17171c, [x, h - 0.28, z - 0.08], [w, 0.56, d - 0.16]);
      box(root, 0xfdfbf4, [x, h - 0.02, s.z1 - 0.08], [w - 0.15, 0.06, 0.16]);
      for (let k = 0; k < 9; k++) box(root, 0x17171c, [s.x0 + 0.2 + k * 0.15, h + 0.015, s.z1 - 0.11], [0.05, 0.02, 0.09]);
      for (const px of [s.x0 + 0.12, s.x1 - 0.12]) box(root, 0x17171c, [px, 0.18, z], [0.1, 0.36, 0.1]);
      break;
    case 'bed':
      box(root, 0x6b4226, [x, h * 0.3, z], [w, h * 0.6, d]);
      box(root, 0xbfd8ef, [x, h - 0.1, z + 0.1], [w - 0.08, 0.2, d - 0.3]);
      box(root, 0xfdfbf4, [x, h + 0.02, s.z0 + 0.35], [w - 0.3, 0.12, 0.4]);
      box(root, 0x4a2f1c, [x, h * 0.9, s.z0 + 0.06], [w, h * 1.4, 0.1]);
      break;
    case 'wheelpost':
      box(root, 0x6b4226, [x, h / 2, z], [w, h, d]);
      break;
    case 'crate':
      box(root, 0x9a7a4a, [x, h / 2, z], [w, h, d]);
      for (const k of [0.04, h - 0.04]) box(root, 0x6b4a2a, [x, k, z], [w + 0.04, 0.07, d + 0.04]);
      break;
    case 'slot':
      box(root, 0xc0293c, [x, h / 2, z], [w, h, d]);
      box(root, 0xffc62e, [x, h + 0.08, z], [w + 0.06, 0.16, d + 0.02]);
      box(root, 0x17171c, [x, 1.66, s.z1 + 0.005], [w - 0.12, 0.34, 0.02]);
      box(root, 0x9a96a6, [s.x1 + 0.05, 1.1, z + 0.2], [0.05, 0.4, 0.05]);
      ball(root, 0xff4d6d, [s.x1 + 0.05, 1.34, z + 0.2], 0.07);
      break;
    case 'roulette': {
      box(root, 0x1f6b40, [x, h - 0.05, z], [w, 0.1, d]);
      box(root, 0x4a2f1c, [x, (h - 0.1) / 2, z], [w * 0.5, h - 0.1, d * 0.4]);
      tube(root, 0x4a2f1c, [s.x0 + 0.55, h + 0.04, z], 0.42, 0.08);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        box(root, k % 2 ? 0xc0293c : 0x17171c, [s.x0 + 0.55 + Math.cos(a) * 0.3, h + 0.085, z + Math.sin(a) * 0.3], [0.09, 0.012, 0.09]);
      }
      break;
    }
    case 'poker':
      box(root, 0x1f6b40, [x, h - 0.05, z], [w, 0.1, d]);
      box(root, 0x4a2f1c, [x, h - 0.1, z], [w + 0.12, 0.08, d + 0.12]);
      tube(root, 0x4a2f1c, [x, (h - 0.14) / 2, z], 0.18, h - 0.14);
      break;
    case 'sofa':
      box(root, 0x7a1f4f, [x, h / 2, z], [w, h, d]);
      box(root, 0x5e1540, [s.x1 - 0.12, h + 0.28, z], [0.24, 0.56, d]);
      break;
    default:
      box(root, 0x888888, [x, h / 2, z], [w, h, d]);
  }
}

// Decorations that only exist in one venue.
const DECOR = {
  mansion(root) {
    painting(root, -11.85, 1.9, -6, Math.PI / 2, 0);
    painting(root, -11.85, 1.9, 0, Math.PI / 2, 1, 1.6, 1.0);
    painting(root, 11.85, 2.0, -5.5, -Math.PI / 2, 2);
    painting(root, 11.85, 2.0, 0.8, -Math.PI / 2, 3, 1.5, 1.1);
    painting(root, 11.85, 2.0, 5, -Math.PI / 2, 4);
    painting(root, -3.4, 1.9, -7.85, 0, 1);
    painting(root, 3.4, 1.9, -7.85, 0, 3);
    painting(root, 5.15, 1.9, 0, Math.PI / 2, 2);
    painting(root, -5.15, 1.9, 0, -Math.PI / 2, 4);
    sign(root, ['DANCE', '(anything goes)'], [0, 2.75, -7.86], 2.4, 0.75, 0, { bg: '#2a1330', size: 52 });
  },
  museum(root) {
    for (const [x, z, r, i] of [[11.85, -4, -Math.PI / 2, 0], [11.85, 0, -Math.PI / 2, 2], [8.5, -5.85, 0, 4], [-4.85, 0, Math.PI / 2, 1], [4.85, -9, -Math.PI / 2, 3]]) painting(root, x, 2.0, z, r, i);
    for (const x of [-11.6, -5.4]) for (const z of [-6, -16]) {
      tube(root, 0xc9a35a, [x, 1.6, z], 0.24, 3.2);
      box(root, 0xd9b45b, [x, 3.15, z], [0.62, 0.18, 0.62]);
    }
    // Velvet ropes around the idol.
    for (const [x, z] of [[7.6, -13.1], [9.4, -13.1], [7.6, -14.9], [9.4, -14.9]]) {
      tube(root, 0xd9a93c, [x, 0.45, z], 0.035, 0.9);
      ball(root, 0xd9a93c, [x, 0.93, z], 0.06);
    }
    sign(root, ['EGYPT', 'mostly mummies'], [-8.5, 2.95, 2.14], 1.8, 0.6, 0, { size: 46 });
    sign(root, ['GEMS & IDOLS'], [8.5, 2.95, -5.86], 1.8, 0.45, 0, { size: 52 });
    sign(root, ['CAFÉ'], [0, 2.95, -11.86], 1.2, 0.45, 0, { size: 60 });
  },
  cruise(root) {
    for (let x = -10; x <= 10; x += 4) {
      for (const [z, r] of [[-17.86, 0]]) {
        tube(root, 0xc9973c, [x, 1.8, z], 0.42, 0.06).rotation.x = Math.PI / 2;
        tube(root, 0x2a6fb0, [x, 1.8, z + 0.02], 0.33, 0.06).rotation.x = Math.PI / 2;
      }
    }
    for (const x of [-4.5, 4.5]) {
      tube(root, 0xff5d3d, [x, 1.5, 2.16], 0.34, 0.08).rotation.x = Math.PI / 2;
      tube(root, 0xf2f0ea, [x, 1.5, 2.18], 0.18, 0.08).rotation.x = Math.PI / 2;
    }
    // Funnels up top.
    for (const x of [-6, 6]) {
      tube(root, 0xc0293c, [x, 5, -6], 1, 3);
      tube(root, 0x17171c, [x, 6.6, -6], 1.05, 0.4);
    }
    sign(root, ['BRIDGE', 'crew only'], [0, 2.95, -9.86], 1.6, 0.55, 0, { size: 46, bg: '#1b2f5c' });
  },
  casino(root) {
    for (const [x, z] of [[-9, -7.86], [-3, -7.86], [10, -7.86]]) sign(root, ['★ JACKPOT ★'], [x, 2.6, z], 2.0, 0.55, 0, { bg: '#3a0d4a', size: 56 });
    sign(root, ['THE VAULT', 'two buttons, one door'], [3.86, 2.95, -13], 2.2, 0.6, -Math.PI / 2, { bg: '#17171c', size: 44 });
    sign(root, ['SLOTS $20'], [6.5, 2.5, -7.82], 2.6, 0.45, 0, { bg: '#c0293c', size: 60 });
    for (let i = 0; i < 40; i++) {
      const bulb = ball(root, 0xffd23f, [-11.5 + i * 0.59, 3.12, 1.82], 0.05);
      bulb.material = lit(i % 2 ? 0xfff2c0 : 0xff6ad5);
    }
    painting(root, -11.85, 2.0, -3, Math.PI / 2, 2);
    painting(root, -11.85, 2.0, -15, Math.PI / 2, 4);
  },
};

const REELS = ['7', '★', 'BAR', '$', '♦'];

// Things that move or switch on and off: kept out of the merged static mesh.
function buildStations(scene, level) {
  const parts = { lasers: [], cameras: [], reels: [], trex: null, door: null, wheel: null, buttons: [] };
  const faces = REELS.map((t) => canvasTexture(64, 64, (g) => {
    g.fillStyle = '#fdfbf4';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = t === '7' ? '#c0293c' : '#2a1630';
    g.font = `bold ${t.length > 1 ? 24 : 44}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, 32, 34);
  })).map((map) => new THREE.MeshBasicMaterial({ map }));
  parts.faces = faces;

  for (const s of level.venue.stations) {
    if (s.type === 'laser') {
      const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.035, 0.035), new THREE.MeshBasicMaterial({ color: 0xff2030 }));
      beam.position.set((s.x0 + s.x1) / 2, 0.22, (s.z0 + s.z1) / 2);
      beam.rotation.y = -Math.atan2(s.z1 - s.z0, s.x1 - s.x0);
      scene.add(beam);
      for (const [x, z] of [[s.x0, s.z0], [s.x1, s.z1]]) box(scene, 0x2b2a33, [x, 0.22, z], [0.14, 0.14, 0.14]);
      parts.lasers.push(beam);
    } else if (s.type === 'camera') {
      const head = new THREE.Group();
      head.position.set(s.x, 2.85, s.z);
      box(head, 0x2b2a33, [0, 0, -0.14], [0.2, 0.18, 0.36]);
      const eye = ball(head, 0xff2030, [0, 0, -0.34], 0.055);
      eye.material = flat(0xff2030);
      // The patch of floor it can see.
      const cone = new THREE.Mesh(
        new THREE.CircleGeometry(s.range, 20, Math.PI / 2 - 0.42, 0.84),
        new THREE.MeshBasicMaterial({ color: 0xff3040, transparent: true, opacity: 0.13, depthWrite: false }),
      );
      cone.rotation.x = -Math.PI / 2;
      cone.position.y = -2.83;
      head.add(cone);
      scene.add(head);
      parts.cameras.push({ head, eye, cone });
    } else if (s.type === 'slot') {
      parts.reels.push([-0.2, 0, 0.2].map((dx) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.24), faces[0]);
        m.position.set(s.x + dx, 1.66, s.z - 0.06);
        scene.add(m);
        return m;
      }));
    } else if (s.type === 'wheel') {
      const wheel = new THREE.Group();
      wheel.position.set(s.x, s.y, s.z - 0.04);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 24), mat(0x8a5a2a));
      wheel.add(rim);
      for (let i = 0; i < 4; i++) box(wheel, 0x8a5a2a, [0, 0, 0], [0.86, 0.05, 0.05]).rotation.z = (i / 4) * Math.PI;
      ball(wheel, 0xc9973c, [0, 0, 0.02], 0.09);
      scene.add(wheel);
      parts.wheel = wheel;
    } else if (s.type === 'trex') {
      parts.trex = skeleton(scene, s.x, s.z);
    } else if (s.type === 'vault') {
      for (const [x, z] of s.buttons) {
        box(scene, 0x6b6f7a, [x, 0.02, z], [0.9, 0.04, 0.9]);
        const cap = tube(scene, 0xff4d6d, [x, 0.07, z], 0.3, 0.07);
        parts.buttons.push(cap);
        const post = z - 0.6;
        tube(scene, 0x2b2a33, [x, 0.5, post], 0.03, 1);
        sign(scene, ['VAULT BUTTON', 'must stay pressed'], [x, 1.2, post + 0.04], 0.9, 0.42, 0, { height: 240, size: 52, bg: '#17171c' });
      }
      const solid = level.solids.find((q) => q.kind === 'vaultdoor');
      const door = new THREE.Group();
      door.position.set((solid.x0 + solid.x1) / 2, 0, (solid.z0 + solid.z1) / 2);
      box(door, 0x8b8f99, [0, 1.3, 0], [0.28, 2.6, 2.4]);
      tube(door, 0xd5dae6, [-0.18, 1.3, 0], 0.45, 0.08).rotation.z = Math.PI / 2;
      for (let i = 0; i < 3; i++) box(door, 0x4a4e58, [-0.24, 1.3, 0], [0.05, 0.08, 0.9]).rotation.x = (i / 3) * Math.PI;
      scene.add(door);
      parts.door = door;
    } else if (s.type === 'breaker') {
      box(scene, 0x6b6f7a, [s.x, 0.6, s.z - 0.38], [0.6, 0.8, 0.14]);
      box(scene, 0xffc62e, [s.x, 0.66, s.z - 0.29], [0.09, 0.3, 0.07]);
      sign(scene, ['CAMERAS', 'press E'], [s.x, 1.25, s.z - 0.3], 0.7, 0.34, 0, { height: 240, size: 62, bg: '#17171c' });
    }
  }
  return parts;
}

function skeleton(scene, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0.5, z);
  g.rotation.y = -Math.PI / 2; // side-on to anyone walking in
  const bone = 0xece2c6;
  const rod = (a, b, r = 0.07) => {
    const m = tube(g, bone, [0, 0, 0], r, 1);
    stretch(m, new THREE.Vector3(...a), new THREE.Vector3(...b), r);
    return m;
  };
  for (const s of [-1, 1]) {
    rod([s * 0.35, 0, 0.35], [s * 0.4, 0.75, 0.05], 0.09);
    rod([s * 0.4, 0.75, 0.05], [s * 0.2, 1.35, 0.4], 0.1);
    rod([s * 0.18, 1.55, -0.35], [s * 0.3, 1.25, -0.75], 0.04);
  }
  rod([0, 1.4, 0.45], [0, 1.75, -0.45], 0.11); // spine
  rod([0, 1.75, -0.45], [0, 2.35, -0.85], 0.09); // neck
  rod([0, 1.4, 0.45], [0, 1.0, 1.35], 0.07); // tail
  rod([0, 1.0, 1.35], [0, 0.95, 1.8], 0.045);
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.34 - i * 0.04, 0.03, 6, 14, Math.PI * 1.5), mat(bone));
    rib.position.set(0, 1.4 + i * 0.09, 0.25 - i * 0.22);
    rib.rotation.z = -Math.PI / 4 + Math.PI;
    g.add(rib);
  }
  box(g, bone, [0, 2.45, -1.08], [0.44, 0.34, 0.6]);
  box(g, bone, [0, 2.22, -1.16], [0.36, 0.09, 0.52]).rotation.x = 0.22;
  for (const s of [-1, 1]) ball(g, 0x17171c, [s * 0.22, 2.53, -1.02], 0.07);
  for (let i = -2; i <= 2; i++) cone(g, 0xffffff, [i * 0.08, 2.27, -1.34], 0.028, 0.09).rotation.x = Math.PI;
  scene.add(g);
  return g;
}

// Apply the host's view of every contraption.
export function updateStations(parts, st, time, dt) {
  parts.lasers.forEach((beam, i) => { beam.visible = !!st.las?.[i]; });
  parts.cameras.forEach((c, i) => {
    c.head.rotation.y = st.cam?.[i] ?? 0;
    c.cone.visible = !st.off;
    c.eye.visible = !st.off && Math.sin(time * 6) > -0.4;
  });
  parts.reels.forEach((reels, i) => {
    const data = st.slots?.[i];
    if (!data) return;
    const spinning = data[3];
    reels.forEach((m, k) => {
      m.material = parts.faces[spinning ? Math.floor(time * 14 + k * 2) % parts.faces.length : data[k] % parts.faces.length];
    });
  });
  if (parts.trex) parts.trex.visible = !st.trex;
  if (parts.door) parts.door.position.y += ((st.vault ? 2.55 : 0) - parts.door.position.y) * Math.min(1, dt * 5);
  for (const cap of parts.buttons) cap.position.y = st.vault ? 0.045 : 0.07;
  if (parts.wheel) parts.wheel.rotation.z = st.wheel || 0;
}

export function buildScene(level) {
  const { venue } = level;
  const theme = venue.theme;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.sky);
  scene.fog = new THREE.Fog(theme.sky, 26, 55);
  const root = new THREE.Group();
  scene.add(root);

  for (const room of level.rooms) {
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
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshToonMaterial({ color: theme.ceiling, emissive: 0x2a2030 }));
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(floor.position.x, WALL_H, floor.position.z);
      root.add(ceiling);
    }
  }
  // Whatever is outside: a lawn, or the open sea.
  const sea = venue.id === 'cruise';
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat(sea ? 0x17557f : 0x1c2a22));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, sea ? -0.06 : -0.02, 0);
  root.add(ground);

  for (const s of level.solids) {
    const w = s.x1 - s.x0;
    const d = s.z1 - s.z0;
    const x = (s.x0 + s.x1) / 2;
    const z = (s.z0 + s.z1) / 2;
    if (s.kind === 'wall') {
      box(root, theme.wall, [x, (s.y0 + s.y1) / 2, z], [w, s.y1 - s.y0, d]);
      if (s.y0 === 0) {
        box(root, theme.wainscot, [x, 0.5, z], [w + 0.05, 1.0, d + 0.05]);
        box(root, theme.trim, [x, 1.02, z], [w + 0.08, 0.05, d + 0.08]);
      }
      box(root, 0xfff4dc, [x, WALL_H - 0.06, z], [w + 0.07, 0.1, d + 0.07]);
    } else if (s.kind === 'fence') {
      box(root, sea ? 0xf2f0ea : 0x6a3f35, [x, s.y1 / 2, z], [w, s.y1, d]);
      box(root, 0x8a8580, [x, s.y1 + 0.05, z], [w + 0.1, 0.12, d + 0.1]);
    } else if (s.kind !== 'vaultdoor') {
      furniture(root, s);
    }
  }
  DECOR[venue.id]?.(root);

  // Dance floor.
  const cols = [0xff5d8f, 0x49b6ff, 0xffd23f, 0x7be04a];
  const tiles = [];
  if (venue.dance) {
    const f = venue.dance;
    const tw = (f.maxX - f.minX) / 5;
    const td = (f.maxZ - f.minZ) / 5;
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        const m = box(root, 0, [f.minX + (i + 0.5) * tw, 0.006, f.minZ + (j + 0.5) * td], [tw - 0.05, 0.012, td - 0.05]);
        m.material = new THREE.MeshBasicMaterial({ color: cols[(i + j) % 4], transparent: true, opacity: 0.55 });
        m.userData.keep = true; // they flash
        tiles.push(m);
      }
    }
  }

  // Front of the house.
  sign(root, venue.sign, [0, 2.95, 8.14], 2.9, 0.9, 0, { width: 640, size: venue.sign[0].length > 22 ? 36 : 46 });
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
  for (const [cx, cz] of theme.chandeliers) {
    tube(root, 0xd9a93c, [cx, WALL_H - 0.2, cz], 0.02, 0.4);
    cone(root, 0xd9a93c, [cx, WALL_H - 0.45, cz], 0.42, 0.2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ball(root, 0xfff2c0, [cx + Math.cos(a) * 0.36, WALL_H - 0.56, cz + Math.sin(a) * 0.36], 0.06).material = lit(0xfff2c0);
    }
  }
  const lights = [new THREE.HemisphereLight(0xfff0dc, 0x4a3a66, 1.3)];
  for (const [x, y, z, color, power] of theme.lamps) {
    const l = new THREE.PointLight(color, power, 13, 1.6);
    l.position.set(x, y, z);
    lights.push(l);
  }
  const sun = new THREE.DirectionalLight(0xaabfff, 0.7);
  sun.position.set(10, 18, 14);
  lights.push(sun);
  for (const l of lights) {
    l.userData.power = l.intensity;
    scene.add(l);
  }

  bakeStatic(root);
  return { scene, tiles, lights, parts: buildStations(scene, level) };
}
