// The venues: walls, floors, furniture, decorations, sky and lights.
import * as THREE from '../vendor/three.module.js';
import { CRATE, WALL_H } from './level.js';
import { signsFor, BOARD } from './signs.js';
import { box, tube, ball, cone, bake, bakeStatic, stretch, flat } from './models.js';
import { mat, toon, glow, canvasTexture, FONT } from './look.js';
import { rng } from './util.js';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const shade = (n, k) => new THREE.Color(n).multiplyScalar(k).getHex();
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

const glowing = new Map();
export const lit = (color) => {
  if (!glowing.has(color)) {
    const m = flat(color);
    m.color.multiplyScalar(1.9);
    glowing.set(color, m);
  }
  return glowing.get(color);
};

// How each venue is dressed. Gameplay lives in js/venues/.
const DRESSING = {
  mansion: {
    paper: 'stripes', curtain: 0x8e2d46,
    windows: [[-11.86, -13, 1], [-11.86, -3, 1], [-11.86, 5.5, 1], [11.86, -13, -1], [0, -17.86, 0]],
    rugs: [[0, 5, 2.8, 4.6, '#8e2d46', '#e0b45c'], [7, -14.8, 4.4, 2.8, '#27513f', '#d9c48a'], [0, -10, 1.7, 1.1, '#2f6f8f', '#f4efe6']],
    strings: [[-4.86, -7.8, -4.86, 1.8], [4.86, -7.8, 4.86, 1.8], [-11.86, -7.8, -11.86, 7.8]],
    balloons: [[-4.5, 1.5], [4.5, 1.5], [4.5, 7.4], [11.4, 7.4], [-11.4, 7.4]],
    plants: [[-11.45, -7.5], [11.45, -7.5], [4.5, -7.45], [11.45, -8.55], [-2.55, -8.55]],
  },
  museum: {
    paper: 'stone', curtain: 0x2f4a6b,
    windows: [[-11.86, -8, 1], [-11.86, 5, 1], [11.86, 5, -1], [11.86, -15.5, -1]],
    rugs: [[0, 5, 2.6, 5.4, '#7a1f2e', '#d9a93c'], [8.5, -2.6, 3.8, 3, '#3a2f5c', '#d9c48a']],
    strings: [[-11.8, 7.84, -1.8, 7.84], [1.8, 7.84, 11.8, 7.84]],
    balloons: [[-11.4, 7.4], [11.4, 7.4]],
    plants: [[-11.45, 1.45], [11.45, 1.45], [-4.55, 1.45], [4.55, 1.45], [-4.55, -11.45]],
  },
  cruise: {
    paper: 'panels', curtain: 0x24466b,
    portholes: [[-11.86, -7, 1], [-11.86, -1.5, 1], [11.86, -5, -1], [11.86, -14.5, -1], [-11.86, -15, 1], [-11.86, 5, 1], [11.86, 5, -1]],
    rugs: [[-8, -14, 3.6, 2.6, '#24466b', '#f2f0ea'], [0, -13, 3, 2.4, '#7a1f2e', '#e0b45c']],
    strings: [[-11.8, 7.84, -1.8, 7.84], [1.8, 7.84, 11.8, 7.84], [-11.8, 2.16, -9, 2.16], [-5.8, 2.16, -1.7, 2.16], [-11.86, -9.8, -11.86, 1.8]],
    balloons: [[-11.4, 2.6], [11.4, 2.6], [3.45, 1.45]],
    plants: [[-11.45, 1.45], [3.45, -9.45], [-11.45, -9.45]],
  },
  casino: {
    paper: 'velvet', curtain: 0x4a1d5c,
    neon: [[-11.86, -7.8, -11.86, 1.8, 0xff4fc3], [11.86, -7.8, 11.86, 1.8, 0x49d6ff], [-11.8, 7.84, -6.2, 7.84, 0x49d6ff], [6.2, 7.84, 11.8, 7.84, 0xff4fc3], [-11.86, -17.8, -11.86, -8.2, 0x7bff8a]],
    rugs: [[0, 5, 4.4, 4.8, '#3a1054', '#ffc62e']],
    balloons: [[-5.45, 2.6], [5.45, 2.6], [-11.4, 1.4]],
    plants: [[-11.45, -7.5], [11.45, 1.45], [-5.5, 7.5], [5.5, 7.5]],
  },
};

// ------------------------------------------------------------------ textures
// Painted once per page and reused between nights.
const cache = new Map();
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
// Note on a texture what it is a picture of, for the realistic graphics.
const picture = (texture, kind, color) => Object.assign(texture, { userData: { ultra: { kind, color } } });

export function floorTexture(room) {
  return once(`floor-${room.floor}-${room.style}`, () => picture(canvasTexture(256, 256, (g) => {
    const random = rng(room.floor + 7);
    const tone = (k) => hex(shade(room.floor, k));
    g.fillStyle = tone(1);
    g.fillRect(0, 0, 256, 256);
    if (room.style === 'planks') {
      for (let x = 0; x < 256; x += 32) {
        for (let y = -((x * 5) % 128); y < 256; y += 128) {
          g.fillStyle = tone(0.88 + random() * 0.24);
          g.fillRect(x, y, 32, 128);
          g.strokeStyle = tone(0.78);
          g.lineWidth = 1;
          for (let k = 0; k < 4; k++) {
            const gx = x + 4 + random() * 24;
            g.beginPath();
            g.moveTo(gx, y + random() * 40);
            g.bezierCurveTo(gx + 3, y + 50, gx - 3, y + 80, gx + 1, y + 90 + random() * 36);
            g.stroke();
          }
          g.fillStyle = tone(0.62);
          g.fillRect(x, y, 32, 2);
          for (const nail of [8, 24]) g.fillRect(x + nail, y + 6, 2, 2);
        }
        g.fillStyle = tone(0.62);
        g.fillRect(x, 0, 2, 256);
      }
    } else if (room.style === 'check') {
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          g.fillStyle = tone(((x + y) % 2 ? 0.8 : 1.04) + random() * 0.06);
          g.fillRect(x * 64, y * 64, 64, 64);
          g.strokeStyle = 'rgba(255,255,255,0.22)';
          g.lineWidth = 1.5;
          g.beginPath();
          const sx = x * 64 + random() * 64;
          g.moveTo(sx, y * 64);
          g.quadraticCurveTo(x * 64 + random() * 64, y * 64 + 32, x * 64 + random() * 64, y * 64 + 64);
          g.stroke();
          g.fillStyle = 'rgba(255,255,255,0.35)';
          g.fillRect(x * 64 + 3, y * 64 + 3, 58, 2);
        }
      }
      g.fillStyle = tone(0.6);
      for (let k = 0; k <= 256; k += 64) {
        g.fillRect(k - 1, 0, 3, 256);
        g.fillRect(0, k - 1, 256, 3);
      }
    } else if (room.style === 'gravel') {
      g.fillStyle = tone(0.62);
      g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        for (let x = (y / 32) % 2 ? -20 : 0; x < 256; x += 42) {
          g.fillStyle = tone(0.85 + random() * 0.35);
          g.beginPath();
          g.roundRect(x + 2 + random() * 3, y + 2 + random() * 3, 36, 26, 11);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.08)';
          g.fillRect(x + 9, y + 6, 20, 4);
        }
      }
    } else {
      // Fancy carpet: a damask of diamonds and rosettes over a woven speckle.
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = tone(0.86 + random() * 0.26);
        g.fillRect(random() * 256, random() * 256, 2, 2);
      }
      for (let x = 0; x <= 256; x += 128) {
        for (let y = 0; y <= 128 * 2; y += 128) {
          g.strokeStyle = tone(1.28);
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(x, y - 52);
          g.quadraticCurveTo(x + 16, y - 16, x + 52, y);
          g.quadraticCurveTo(x + 16, y + 16, x, y + 52);
          g.quadraticCurveTo(x - 16, y + 16, x - 52, y);
          g.quadraticCurveTo(x - 16, y - 16, x, y - 52);
          g.stroke();
          g.fillStyle = tone(0.74);
          g.beginPath();
          g.arc(x + 64, y + 64, 15, 0, 7);
          g.fill();
          for (let k = 0; k < 6; k++) {
            g.fillStyle = tone(1.22);
            g.beginPath();
            g.arc(x + 64 + Math.cos(k) * 11, y + 64 + Math.sin(k) * 11, 4, 0, 7);
            g.fill();
          }
        }
      }
    }
  }), room.style || 'carpet', room.floor));
}

function wallTexture(kind, color) {
  return once(`wall-${kind}-${color}`, () => picture(canvasTexture(256, 256, (g) => {
    const random = rng(color + 3);
    const tone = (k) => hex(shade(color, k));
    g.fillStyle = tone(1);
    g.fillRect(0, 0, 256, 256);
    if (kind === 'stripes') {
      for (let x = 0; x < 256; x += 64) {
        g.fillStyle = tone(0.9);
        g.fillRect(x, 0, 24, 256);
        g.fillStyle = tone(1.08);
        g.fillRect(x + 30, 0, 3, 256);
        g.fillStyle = tone(0.82);
        for (let y = 16; y < 256; y += 64) {
          g.save();
          g.translate(x + 48, y);
          g.rotate(Math.PI / 4);
          g.fillRect(-5, -5, 10, 10);
          g.restore();
        }
      }
    } else if (kind === 'velvet') {
      g.strokeStyle = 'rgba(255,198,46,0.42)';
      g.lineWidth = 3;
      for (let k = -256; k <= 512; k += 64) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k + 256, 256);
        g.moveTo(k, 256);
        g.lineTo(k + 256, 0);
        g.stroke();
      }
      g.fillStyle = 'rgba(255,214,110,0.65)';
      for (let x = 0; x <= 256; x += 64) for (let y = 0; y <= 256; y += 64) g.fillRect(x - 3, y - 3, 6, 6);
    } else if (kind === 'panels') {
      for (let x = 0; x < 256; x += 64) {
        g.fillStyle = tone(0.9);
        g.fillRect(x + 32, 0, 32, 256);
        g.fillStyle = tone(0.68);
        g.fillRect(x, 0, 4, 256);
        g.fillStyle = '#ffffff';
        g.fillRect(x + 3, 0, 2, 256);
        g.fillStyle = tone(0.72);
        for (let y = 12; y < 256; y += 48) {
          g.beginPath();
          g.arc(x + 10, y, 3, 0, 7);
          g.fill();
        }
      }
    } else {
      // Dressed stone.
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = tone(0.93 + random() * 0.12);
        g.fillRect(random() * 256, random() * 256, 3, 3);
      }
      g.fillStyle = tone(0.84);
      for (let y = 0; y < 256; y += 64) {
        g.fillRect(0, y, 256, 2);
        for (let x = (y / 64) % 2 ? 64 : 0; x < 256; x += 128) g.fillRect(x, y, 2, 64);
      }
    }
  }), ['stripes', 'velvet', 'panels'].includes(kind) ? kind : 'stone', color));
}

const gradientStrip = () => once('ao-strip', () => canvasTexture(4, 64, (g) => {
  const fill = g.createLinearGradient(0, 64, 0, 0);
  fill.addColorStop(0, 'rgba(10,0,20,0.55)');
  fill.addColorStop(0.35, 'rgba(10,0,20,0.22)');
  fill.addColorStop(1, 'rgba(10,0,20,0)');
  g.fillStyle = fill;
  g.fillRect(0, 0, 4, 64);
}, { repeat: false }));

const softSquare = () => once('ao-square', () => canvasTexture(64, 64, (g) => {
  g.shadowColor = 'rgba(10,0,20,0.7)';
  g.shadowBlur = 11;
  g.shadowOffsetX = 128;
  g.fillRect(-117, 11, 42, 42);
}, { repeat: false }));

export function textSprite(lines, { width = 512, height = 160, bg = '#2a1330', fg = '#ffe9a8', size = 56 } = {}) {
  return canvasTexture(width, height, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, width, height);
    const shine = g.createLinearGradient(0, 0, 0, height);
    shine.addColorStop(0, 'rgba(255,255,255,0.16)');
    shine.addColorStop(0.5, 'rgba(255,255,255,0)');
    shine.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = shine;
    g.fillRect(0, 0, width, height);
    g.strokeStyle = fg;
    g.lineWidth = 9;
    g.beginPath();
    g.roundRect(9, 9, width - 18, height - 18, 18);
    g.stroke();
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowOffsetY = 4;
    g.font = `600 ${size}px ${FONT}`;
    lines.forEach((l, i) => g.fillText(l, width / 2, height / 2 + (i - (lines.length - 1) / 2) * size * 1.12, width - 44));
  });
}

export function hang(parent, { lines, at: [x, y, z], w, h, rotY = 0, opts }) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  box(g, 0x3a2418, [0, 0, 0], [w + 0.07, h + 0.07, BOARD * 0.8]);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textSprite(lines, opts) }));
  face.position.z = BOARD / 2 + 0.001;
  face.userData.keep = true;
  g.add(face);
  parent.add(g);
  return face;
}

const PICTURES = [0x3f6f8f, 0x8f5a3f, 0x5b7a4a, 0x7a4a72, 0x9a7a35];

function painting(parent, x, y, z, rotY, i, w = 1.1, h = 0.8) {
  const g = new THREE.Group();
  g.userData.portrait = { i, w, h, venue: parent.userData.venue }; // for the realistic graphics
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  box(g, 0x8a6420, [0, 0, -0.005], [w + 0.24, h + 0.24, 0.045]);
  box(g, 0xe8c25a, [0, 0, 0.005], [w + 0.14, h + 0.14, 0.05]);
  box(g, PICTURES[i % PICTURES.length], [0, 0, 0.03], [w, h, 0.02]);
  box(g, shade(PICTURES[i % PICTURES.length], 0.7), [0, -h * 0.3, 0.035], [w, h * 0.4, 0.015]);
  // A distinguished portrait of somebody round.
  ball(g, 0xf2c9a0, [0, 0.07, 0.04], 0.14, [1, 1.15, 0.2]);
  ball(g, 0x3a2418, [0, 0.19, 0.045], 0.13, [1.1, 0.6, 0.2]);
  ball(g, 0x2a2333, [0, -0.2, 0.04], 0.24, [1.1, 0.75, 0.15]);
  ball(g, 0xf4efe6, [0, -0.07, 0.07], 0.05, [1.2, 1, 0.2]);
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
      // A scalloped hem and a gold runner.
      box(root, 0xd8b98a, [x, h + 0.003, z], [w * 0.16, 0.006, d - 0.1]);
      for (let k = s.z0 + 0.2; k < s.z1; k += 0.4) {
        for (const side of [s.x0 + 0.01, s.x1 - 0.01]) ball(root, 0x9b2f4f, [side, h - 0.52, k], 0.19, [0.12, 0.55, 1]);
      }
      for (const cz of [s.z0 + 0.15, s.z1 - 0.15]) box(root, 0x3a2a1a, [x, (h - 0.5) / 2, cz], [w - 0.2, h - 0.5, 0.1]);
      break;
    }
    case 'counter':
    case 'island':
      box(root, 0x6fa8a0, [x, (h - 0.08) / 2, z], [w - 0.06, h - 0.08, d - 0.06]);
      box(root, 0x3c3a40, [x, h - 0.04, z], [w, 0.08, d]);
      for (let i = s.x0 + 0.5; i < s.x1; i += 0.9) {
        box(root, 0x5c8f88, [i, (h - 0.08) / 2, s.z1 - 0.025], [0.78, h - 0.3, 0.02]);
        box(root, 0xd9d2c0, [i, h - 0.25, z + d / 2], [0.2, 0.04, 0.04]);
      }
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
      for (const k of [-0.45, 0, 0.45]) box(root, 0x265a42, [x + k, h / 2, s.z1 + 0.012], [0.07, h - 0.16, 0.02]);
      break;
    case 'trex':
      box(root, 0x6b6f7a, [x, h / 2, z], [w, h, d]);
      box(root, 0xb9a26a, [x, h - 0.02, z], [w + 0.08, 0.05, d + 0.08]);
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
  },
  cruise(root) {
    for (let x = -10; x <= 10; x += 4) porthole(root, null, [x, -17.86, 0]);
    for (const x of [-4.5, 4.5]) {
      tube(root, 0xff5d3d, [x, 1.5, 2.16], 0.34, 0.08).rotation.x = Math.PI / 2;
      tube(root, 0xf2f0ea, [x, 1.5, 2.18], 0.18, 0.08).rotation.x = Math.PI / 2;
    }
    // Funnels up top.
    for (const x of [-6, 6]) {
      tube(root, 0xc0293c, [x, 5, -6], 1, 3);
      tube(root, 0x17171c, [x, 6.6, -6], 1.05, 0.4);
    }
  },
  casino(root) {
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
    g.font = `700 ${t.length > 1 ? 24 : 44}px ${FONT}`;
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
      const haze = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.16), new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.add(haze);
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
      scene.add(bake(wheel));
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
      }
      const solid = level.solids.find((q) => q.kind === 'vaultdoor');
      const door = new THREE.Group();
      door.position.set((solid.x0 + solid.x1) / 2, 0, (solid.z0 + solid.z1) / 2);
      box(door, 0x8b8f99, [0, 1.3, 0], [0.28, 2.6, 2.4]);
      tube(door, 0xd5dae6, [-0.18, 1.3, 0], 0.45, 0.08).rotation.z = Math.PI / 2;
      for (let i = 0; i < 3; i++) box(door, 0x4a4e58, [-0.24, 1.3, 0], [0.05, 0.08, 0.9]).rotation.x = (i / 3) * Math.PI;
      scene.add(bake(door));
      parts.door = door;
    } else if (s.type === 'breaker') {
      box(scene, 0x6b6f7a, [s.x, 0.6, s.z - 0.38], [0.6, 0.8, 0.14]);
      box(scene, 0xffc62e, [s.x, 0.66, s.z - 0.29], [0.09, 0.3, 0.07]);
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
  scene.add(bake(g));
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


// ------------------------------------------------------------------ the shell
// A wall box whose wallpaper lines up across segments, darkened near the floor
// and ceiling so corners read as corners.
function wallMesh(s, material) {
  const geometry = new THREE.BoxGeometry(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0, 1, 8, 1);
  geometry.translate((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2);
  const p = geometry.attributes.position;
  const n = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i);
    uv.setXY(i, u / 1.6, p.getY(i) / 1.6);
    const y = p.getY(i);
    const k = 1 - 0.34 * smooth(1 - (y - 1) / 0.8) - 0.22 * smooth((y - 2.45) / 0.85);
    colors.set([k, k, k], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, material);
}

// Flat textured patches on the floor, merged into one mesh.
function decals(root, quads, map) {
  if (!quads.length) return;
  const position = [];
  const uv = [];
  const index = [];
  quads.forEach((corners, i) => {
    for (const [x, y, z, u, v] of corners) {
      position.push(x, y, z);
      uv.push(u, v);
    }
    const b = i * 4;
    index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.keep = mesh.userData.fakeShade = true;
  mesh.renderOrder = 1;
  root.add(mesh);
}

// Soft shadow where walls meet the floor, and under the furniture.
function groundShading(root, solids) {
  const strips = [];
  const squares = [];
  const y = 0.004;
  const reach = 0.6;
  for (const s of solids) {
    if (s.y0 > 0.1 || s.kind === 'vaultdoor') continue;
    if (s.kind === 'wall' || s.kind === 'fence') {
      const alongX = s.x1 - s.x0 > s.z1 - s.z0;
      for (const side of [-1, 1]) {
        if (alongX) {
          const near = side < 0 ? s.z0 : s.z1;
          strips.push([[s.x0, y, near, 0, 0], [s.x1, y, near, 1, 0], [s.x0, y, near + side * reach, 0, 1], [s.x1, y, near + side * reach, 1, 1]]);
        } else {
          const near = side < 0 ? s.x0 : s.x1;
          strips.push([[near, y, s.z0, 0, 0], [near, y, s.z1, 1, 0], [near + side * reach, y, s.z0, 0, 1], [near + side * reach, y, s.z1, 1, 1]]);
        }
      }
    } else {
      const pad = 0.28;
      squares.push([[s.x0 - pad, 0.006, s.z0 - pad, 0, 0], [s.x1 + pad, 0.006, s.z0 - pad, 1, 0], [s.x0 - pad, 0.006, s.z1 + pad, 0, 1], [s.x1 + pad, 0.006, s.z1 + pad, 1, 1]]);
    }
  }
  decals(root, strips, gradientStrip());
  decals(root, squares, softSquare());
}

function doorFrame(root, lintel, color) {
  const alongX = lintel.x1 - lintel.x0 > lintel.z1 - lintel.z0;
  const length = alongX ? lintel.x1 - lintel.x0 : lintel.z1 - lintel.z0;
  if (length > 6) return; // a wide opening, not a doorway
  const g = new THREE.Group();
  g.position.set((lintel.x0 + lintel.x1) / 2, 0, (lintel.z0 + lintel.z1) / 2);
  g.rotation.y = alongX ? 0 : Math.PI / 2;
  for (const s of [-1, 1]) {
    box(g, color, [s * (length / 2 + 0.02), 1.32, 0], [0.13, 2.64, 0.36]);
    box(g, shade(color, 1.35), [s * (length / 2 + 0.02), 0.09, 0], [0.18, 0.18, 0.4]);
  }
  box(g, color, [0, 2.66, 0], [length + 0.24, 0.14, 0.38]);
  box(g, shade(color, 1.35), [0, 2.75, 0], [length + 0.36, 0.06, 0.4]);
  root.add(g);
}

const nightSky = () => once('window-night', () => canvasTexture(128, 160, (g) => {
  const fill = g.createLinearGradient(0, 0, 0, 160);
  fill.addColorStop(0, '#111a4a');
  fill.addColorStop(1, '#5a3f86');
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 160);
  const random = rng(11);
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 40; i++) g.fillRect(random() * 128, random() * 110, 1.5, 1.5);
  g.fillStyle = '#fdf4cf';
  g.beginPath();
  g.arc(92, 34, 15, 0, 7);
  g.fill();
  g.fillStyle = '#1c1538';
  for (let x = 0; x < 128; x += 18) g.fillRect(x, 130 - random() * 22, 18, 60);
  g.fillStyle = '#ffd97a';
  for (let i = 0; i < 14; i++) g.fillRect(random() * 124, 136 + random() * 20, 3, 4);
}, { repeat: false }));

// facing: +1 looks toward +X, -1 toward -X, 0 toward +Z.
const turn = (facing) => (facing * Math.PI) / 2;

function nightWindow(root, glows, [x, z, facing], curtain) {
  const g = new THREE.Group();
  g.position.set(x, 1.8, z);
  g.rotation.y = turn(facing);
  box(g, 0xf4efe0, [0, 0, 0], [1.22, 1.46, 0.07]);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.3), once('window-mat', () => new THREE.MeshBasicMaterial({ map: nightSky() })));
  glass.position.z = 0.04;
  g.add(glass);
  box(g, 0xf4efe0, [0, 0, 0.05], [0.05, 1.3, 0.02]);
  box(g, 0xf4efe0, [0, 0.12, 0.05], [1.06, 0.05, 0.02]);
  box(g, 0xd9cfb8, [0, -0.76, 0.07], [1.36, 0.08, 0.16]);
  tube(g, 0xd9a93c, [0, 0.86, 0.1], 0.025, 1.9).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    ball(g, 0xd9a93c, [s * 0.96, 0.86, 0.1], 0.05);
    for (let k = 0; k < 3; k++) tube(g, shade(curtain, 1 - (k % 2) * 0.2), [s * (0.66 + k * 0.1), 0, 0.1], 0.062, 1.68);
    box(g, 0xd9a93c, [s * 0.76, -0.3, 0.17], [0.34, 0.07, 0.03]);
  }
  const halo = glow(0x7f9bff, 1.7, 0.16);
  halo.position.set(x, 1.8, z).add(new THREE.Vector3(Math.sin(turn(facing)) * 0.25, 0, Math.cos(turn(facing)) * 0.25));
  glows.add(halo);
  root.add(g);
}

function porthole(root, glows, [x, z, facing]) {
  const g = new THREE.Group();
  g.position.set(x, 1.8, z);
  g.rotation.y = turn(facing);
  tube(g, 0xc9973c, [0, 0, 0], 0.46, 0.08).rotation.x = Math.PI / 2;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.34, 28), once('window-mat', () => new THREE.MeshBasicMaterial({ map: nightSky() })));
  glass.position.z = 0.05;
  g.add(glass);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ball(g, 0x8a6420, [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.045], 0.028);
  }
  root.add(g);
}

export function rug(root, [x, z, w, d, base, trim]) {
  const map = once(`rug-${base}-${trim}-${w}-${d}`, () => picture(canvasTexture(256, 256, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = trim;
    for (const [inset, weight] of [[8, 9], [28, 3]]) {
      g.lineWidth = weight;
      g.strokeRect(inset, inset, 256 - inset * 2, 256 - inset * 2);
    }
    g.fillStyle = trim;
    for (let k = 44; k < 220; k += 24) {
      for (const [px, py] of [[k, 18], [k, 238], [18, k], [238, k]]) g.fillRect(px - 3, py - 3, 6, 6);
    }
    g.lineWidth = 5;
    for (const r of [56, 36]) {
      g.beginPath();
      g.moveTo(128, 128 - r);
      g.lineTo(128 + r, 128);
      g.lineTo(128, 128 + r);
      g.lineTo(128 - r, 128);
      g.closePath();
      g.stroke();
    }
    g.beginPath();
    g.arc(128, 128, 13, 0, 7);
    g.fill();
  }, { repeat: false }), 'rug', 0xffffff));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), toon({ map }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.0085, z);
  m.userData.keep = true;
  m.receiveShadow = true;
  root.add(m);
}

// A sagging string of party bulbs between two points.
export function fairyLights(root, [x0, z0, x1, z1]) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const spans = Math.max(1, Math.round(length / 2.4));
  const at = (t) => {
    const k = (t * spans) % 1;
    return new THREE.Vector3(x0 + (x1 - x0) * t, 3.02 - Math.sin(k * Math.PI) * 0.2, z0 + (z1 - z0) * t);
  };
  const bulbs = [0xffd76a, 0xff6f9c, 0x74d8ff, 0x9dff8a];
  const count = Math.round(length / 0.4);
  for (let i = 0; i <= count; i++) {
    const p = at(Math.min(0.999, i / count));
    const b = ball(root, 0xffffff, [p.x, p.y - 0.04, p.z], 0.038, [1, 1.35, 1]);
    b.material = lit(bulbs[i % bulbs.length]);
    if (i < count) stretch(tube(root, 0x1c1424, [0, 0, 0], 0.006, 1), p, at(Math.min(0.999, (i + 1) / count)), 0.006);
  }
}

function neonTube(root, glows, [x0, z0, x1, z1, color]) {
  const m = tube(root, 0xffffff, [0, 0, 0], 0.03, 1);
  stretch(m, new THREE.Vector3(x0, 2.88, z0), new THREE.Vector3(x1, 2.88, z1), 0.03);
  m.material = lit(color);
  const length = Math.hypot(x1 - x0, z1 - z0);
  for (let t = 0.5 / length; t < 1; t += 1.4 / length) {
    const halo = glow(color, 1.3, 0.2);
    halo.position.set(x0 + (x1 - x0) * t, 2.88, z0 + (z1 - z0) * t);
    glows.add(halo);
  }
}

function balloons(root, [x, z], i) {
  const colors = [0xff5d8f, 0x49c6ff, 0xffd23f, 0x8ee05a, 0xc47bff];
  [[0, 2.34, 0], [0.19, 1.98, 0.08], [-0.17, 2.08, -0.07]].forEach(([dx, y, dz], k) => {
    const color = colors[(i + k * 2) % colors.length];
    ball(root, color, [x + dx, y, z + dz], 0.19, [1, 1.22, 1]);
    cone(root, color, [x + dx, y - 0.25, z + dz], 0.045, 0.06);
    stretch(tube(root, 0xd9d4e0, [0, 0, 0], 0.005, 1), new THREE.Vector3(x, 0.06, z), new THREE.Vector3(x + dx, y - 0.27, z + dz), 0.005);
  });
  box(root, 0xd9a93c, [x, 0.05, z], [0.14, 0.1, 0.14]);
}

export function plant(root, [x, z], i) {
  const random = rng(i * 31 + 5);
  tube(root, 0xb8623e, [x, 0.2, z], 0.2, 0.4);
  tube(root, 0xd9774e, [x, 0.42, z], 0.24, 0.07);
  tube(root, 0x3a2418, [x, 0.455, z], 0.2, 0.02);
  for (let k = 0; k < 11; k++) {
    const a = k * 2.4;
    const lean = 0.2 + random() * 0.6;
    const leaf = ball(root, k % 3 ? 0x3f9a4d : 0x62bd5a, [x + Math.cos(a) * lean * 0.34, 0.68 + random() * 0.55, z + Math.sin(a) * lean * 0.34], 0.17, [0.42, 1.35, 0.16]);
    leaf.rotation.set(Math.sin(a) * lean, -a, -Math.cos(a) * lean);
  }
}

// A room's potted plants, on their own so the realistic graphics can swap them.
export function greenery(scene, plants) {
  const group = new THREE.Group();
  for (const [at, i] of plants) plant(group, at, i);
  bakeStatic(group, { ink: 'thin', casts: true });
  group.userData.plants = plants;
  scene.add(group);
}

// ------------------------------------------------------------------ outdoors
export function sky(root, color) {
  const geometry = new THREE.SphereGeometry(70, 32, 20);
  const p = geometry.attributes.position;
  const horizon = new THREE.Color(color).lerp(new THREE.Color(0x8a4f9e), 0.55);
  const top = new THREE.Color(color).multiplyScalar(0.45);
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.copy(horizon).lerp(top, smooth(p.getY(i) / 40));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = 6; // after everything solid: only what's left gets painted
  dome.userData.keep = true;
  root.add(dome);

  const random = rng(77);
  for (const [count, size] of [[420, 0.16], [90, 0.34]]) {
    const points = [];
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const up = 0.12 + random() * 0.88;
      const flatness = Math.sqrt(1 - up * up);
      points.push(Math.cos(a) * flatness * 64, up * 64, Math.sin(a) * flatness * 64);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff6dc, size, fog: false, transparent: true, opacity: 0.9 })));
  }
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.3, 24, 18), new THREE.MeshBasicMaterial({ color: 0xfdf3cc, fog: false }));
  moon.position.set(19, 27, 41);
  moon.userData.keep = true;
  root.add(moon);
  for (const [dx, dy, r] of [[-0.7, 0.4, 0.55], [0.6, -0.5, 0.4], [0.3, 0.8, 0.28]]) {
    const crater = new THREE.Mesh(new THREE.CircleGeometry(r, 16), new THREE.MeshBasicMaterial({ color: 0xe6d9a8, fog: false }));
    crater.position.set(19 + dx, 27 + dy, 41 - 2.35);
    crater.rotation.y = Math.PI;
    crater.userData.keep = true;
    root.add(crater);
  }
  const halo = glow(0xfff0c0, 15, 0.3);
  halo.material = halo.material.clone();
  halo.material.fog = false;
  halo.position.set(19, 27, 39);
  root.add(halo);
}

// Lit-up buildings beyond the fence, and pines around the lawn.
export function town(root) {
  const windows = once('skyline', () => canvasTexture(128, 256, (g) => {
    const random = rng(5);
    g.fillStyle = '#1d1a3c';
    g.fillRect(0, 0, 128, 256);
    for (let x = 10; x < 118; x += 27) {
      for (let y = 14; y < 250; y += 30) {
        g.fillStyle = random() < 0.38 ? (random() < 0.5 ? '#ffd97a' : '#ffb35c') : '#2b2956';
        g.fillRect(x, y, 14, 17);
      }
    }
  }));
  const material = once('skyline-mat', () => new THREE.MeshBasicMaterial({ map: windows }));
  const random = rng(9);
  const block = (x, z, w, h, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    const uv = m.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.max(w, d)) / 4.5, (uv.getY(i) * h) / 9);
    m.position.set(x, h / 2 - 0.1, z);
    root.add(m);
    box(root, 0x14112c, [x, h - 0.05, z], [w + 0.3, 0.25, d + 0.3]);
  };
  for (let x = -38; x <= 38; x += 7.5) block(x + random() * 2, 34 + random() * 8, 4.5 + random() * 2, 5 + random() * 11, 4);
  for (const side of [-1, 1]) {
    for (let z = -20; z <= 26; z += 8) block(side * (27 + random() * 6), z, 4, 4 + random() * 9, 4.5);
    for (let z = -16; z <= 18; z += 4.2) {
      const x = side * (14.2 + random() * 3.5);
      const h = 2.2 + random() * 1.8;
      tube(root, 0x4a2f1c, [x, 0.3, z], 0.14, 0.6);
      for (let k = 0; k < 3; k++) cone(root, k % 2 ? 0x24543f : 0x2c6449, [x, 0.8 + k * h * 0.24, z], 0.95 - k * 0.2, h * 0.45);
    }
  }
}

function ocean(root) {
  const map = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#165b86';
    g.fillRect(0, 0, 128, 128);
    const random = rng(21);
    g.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const x = random() * 128;
      const y = random() * 128;
      g.strokeStyle = random() < 0.3 ? 'rgba(210,240,255,0.5)' : 'rgba(90,170,215,0.45)';
      g.lineWidth = 1.5 + random() * 1.5;
      g.beginPath();
      g.arc(x, y, 6 + random() * 7, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
    }
  });
  map.repeat.set(30, 30);
  picture(map, 'water', 0x165b86);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), toon({ map }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.3;
  sea.userData.keep = true;
  sea.renderOrder = 5;
  root.add(sea);
  return map;
}

// A soft, nearly overhead light whose shadows ground everything. It tags along
// with whoever is looking, so a small shadow map stays sharp.
export const KEY_OFFSET = new THREE.Vector3(3.5, 14, 5);
export function keyLight(color = 0xe6e2ff, power = 2.3) {
  const light = new THREE.DirectionalLight(color, power);
  light.position.copy(KEY_OFFSET);
  light.shadow.mapSize.set(1536, 1536);
  Object.assign(light.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 4, far: 30 });
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = 0.025;
  light.shadow.radius = 3;
  return light;
}

export function followShadows(light, x, z) {
  // Move in texel steps so shadow edges don't shimmer.
  const step = 18 / 1536;
  const sx = Math.round(x / step) * step;
  const sz = Math.round(z / step) * step;
  light.target.position.set(sx, 0, sz);
  light.position.copy(light.target.position).add(KEY_OFFSET);
  light.target.updateMatrixWorld();
}

export function buildScene(level) {
  const { venue } = level;
  const theme = venue.theme;
  const look = DRESSING[venue.id];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.sky);
  scene.fog = new THREE.Fog(new THREE.Color(theme.sky).lerp(new THREE.Color(0x8a4f9e), 0.4), 30, 66);
  const shell = new THREE.Group(); // walls, floors, sky: no outlines
  const props = new THREE.Group(); // furniture and decorations: outlined
  const glows = new THREE.Group(); // light halos: off in a power cut
  scene.add(shell, props, glows);

  const ceilingMaterial = toon({ color: theme.ceiling, emissive: 0x2a2030, vertexColors: true });
  for (const room of level.rooms) {
    const w = room.maxX - room.minX;
    const d = room.maxZ - room.minZ;
    const map = floorTexture(room).clone();
    map.repeat.set(w / 2.2, d / 2.2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), toon({ map }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((room.minX + room.maxX) / 2, 0, (room.minZ + room.maxZ) / 2);
    floor.receiveShadow = true;
    floor.userData.keep = true;
    shell.add(floor);
    if (!room.outdoor) {
      // Single-sided, so cameras above the ceiling can peek in like a dollhouse.
      const geometry = new THREE.PlaneGeometry(w, d, 8, 8);
      const p = geometry.attributes.position;
      const colors = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const edge = Math.min(w / 2 - Math.abs(p.getX(i)), d / 2 - Math.abs(p.getY(i)));
        const k = 0.66 + 0.34 * smooth(edge / 1.3);
        colors.set([k, k, k], i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const ceiling = new THREE.Mesh(geometry, ceilingMaterial);
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(floor.position.x, WALL_H, floor.position.z);
      ceiling.userData.keep = true;
      shell.add(ceiling);
    }
  }

  // Whatever is outside: a lawn and a town, or the open sea.
  const atSea = venue.id === 'cruise';
  let waves = null;
  if (atSea) waves = ocean(shell);
  else {
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), mat(0x1f3a30));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.02;
    lawn.userData.keep = true;
    lawn.userData.ultra = { kind: 'grass', color: 0x1f3a30 };
    lawn.renderOrder = 5;
    shell.add(lawn);
    town(shell);
  }
  sky(shell, theme.sky);

  const paper = toon({ map: wallTexture(look.paper, theme.wall), vertexColors: true });
  const frame = shade(theme.wainscot, 0.72);
  for (const s of level.solids) {
    const w = s.x1 - s.x0;
    const d = s.z1 - s.z0;
    const x = (s.x0 + s.x1) / 2;
    const z = (s.z0 + s.z1) / 2;
    if (s.kind === 'wall') {
      shell.add(wallMesh(s, paper));
      if (s.y0 === 0) {
        box(shell, theme.wainscot, [x, 0.53, z], [w + 0.05, 0.94, d + 0.05]);
        box(shell, shade(theme.wainscot, 0.55), [x, 0.075, z], [w + 0.09, 0.15, d + 0.09]);
        box(shell, theme.trim, [x, 1.02, z], [w + 0.09, 0.055, d + 0.09]);
        // Raised panels on the wainscot.
        const alongX = w > d;
        const length = alongX ? w : d;
        const panels = Math.max(1, Math.floor(length / 0.9));
        for (let i = 0; i < panels; i++) {
          const at = -length / 2 + ((i + 0.5) * length) / panels;
          const size = length / panels - 0.2;
          if (size < 0.2) continue;
          box(shell, shade(theme.wainscot, 1.22), alongX ? [x + at, 0.56, z] : [x, 0.56, z + at],
            alongX ? [size, 0.56, d + 0.075] : [w + 0.075, 0.56, size]);
          box(shell, theme.wainscot, alongX ? [x + at, 0.56, z] : [x, 0.56, z + at],
            alongX ? [size - 0.09, 0.47, d + 0.09] : [w + 0.09, 0.47, size - 0.09]);
        }
      } else {
        doorFrame(props, s, frame);
      }
      box(shell, 0xfff4dc, [x, WALL_H - 0.06, z], [w + 0.08, 0.12, d + 0.08]);
      box(shell, theme.trim, [x, WALL_H - 0.14, z], [w + 0.05, 0.035, d + 0.05]);
    } else if (s.kind === 'fence') {
      box(props, atSea ? 0xf2f0ea : 0x6a3f35, [x, s.y1 / 2, z], [w, s.y1, d]);
      box(props, atSea ? 0xc9973c : 0x8a8580, [x, s.y1 + 0.05, z], [w + 0.12, 0.12, d + 0.12]);
      const alongX = w > d;
      for (let t = 0.5; t < (alongX ? w : d); t += 2.2) {
        box(props, atSea ? 0xd9d4c8 : 0x54302a, alongX ? [s.x0 + t, s.y1 / 2, z] : [x, s.y1 / 2, s.z0 + t], alongX ? [0.22, s.y1, d + 0.1] : [w + 0.1, s.y1, 0.22]);
      }
    } else if (s.kind !== 'vaultdoor') {
      furniture(props, s);
    }
  }
  groundShading(shell, level.solids);
  props.userData.venue = venue.id;
  DECOR[venue.id]?.(props);
  for (const w of look.windows || []) nightWindow(props, glows, w, look.curtain);
  for (const w of look.portholes || []) porthole(props, glows, w);
  for (const r of look.rugs || []) rug(shell, r);
  for (const s of look.strings || []) fairyLights(props, s);
  for (const n of look.neon || []) neonTube(props, glows, n);
  (look.balloons || []).forEach((at, i) => balloons(props, at, i));
  greenery(scene, (look.plants || []).map((at, i) => [at, i]));

  // Dance floor.
  const cols = [0xff5d8f, 0x49b6ff, 0xffd23f, 0x7be04a];
  const tiles = [];
  if (venue.dance) {
    const f = venue.dance;
    const tw = (f.maxX - f.minX) / 5;
    const td = (f.maxZ - f.minZ) / 5;
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        const m = box(shell, 0, [f.minX + (i + 0.5) * tw, 0.008, f.minZ + (j + 0.5) * td], [tw - 0.05, 0.012, td - 0.05]);
        m.material = new THREE.MeshBasicMaterial({ color: cols[(i + j) % 4], transparent: true, opacity: 0.55, depthWrite: false });
        m.userData.keep = m.userData.dance = true; // they flash
        m.renderOrder = 2;
        tiles.push(m);
      }
    }
  }

  // Front of the house.
  for (const spec of signsFor(venue)) hang(props, spec);
  for (const s of [-1, 1]) {
    box(props, 0x3a2a1a, [s * 1.27, 1.3, 8], [0.16, 2.6, 0.36]);
    ball(props, 0xffe9a8, [s * 1.7, 2.2, 8.24], 0.11).material = lit(0xffe9a8);
    box(props, 0x3a2a1a, [s * 1.7, 2.36, 8.2], [0.2, 0.05, 0.16]);
    box(props, 0x22304f, [s * 4.4, 1.8, 8.14], [1.6, 1.3, 0.04]).material = lit(0xffd98a);
    box(props, 0x3a2a1a, [s * 4.4, 1.8, 8.17], [0.07, 1.3, 0.03]);
    box(props, 0x3a2a1a, [s * 4.4, 1.8, 8.17], [1.6, 0.07, 0.03]);
    box(props, 0xf4efe0, [s * 4.4, 1.1, 8.18], [1.8, 0.09, 0.14]);
    box(props, 0xf4efe0, [s * 4.4, 2.49, 8.16], [1.76, 0.09, 0.09]);
    for (const [at, color, size] of [[[s * 1.7, 2.2, 8.4], 0xffd98a, 1.5], [[s * 4.4, 1.8, 8.45], 0xffc870, 2.3]]) {
      const halo = glow(color, size, 0.33);
      halo.position.set(...at);
      glows.add(halo);
    }
    // Topiaries either side of the door.
    tube(props, 0xb8623e, [s * 2.45, 0.22, 8.55], 0.19, 0.44);
    for (let k = 0; k < 3; k++) ball(props, 0x3f8a4a, [s * 2.45, 0.66 + k * 0.33, 8.55], 0.25 - k * 0.055);
  }
  box(props, 0xa82f45, [0, 0.008, 9.4], [2.2, 0.016, 2.8]);
  for (const s of [-1, 1]) box(props, 0xe8c25a, [s * 1.02, 0.018, 9.4], [0.08, 0.008, 2.8]);
  // Streetlamp.
  tube(props, 0x22222a, [-7, 1.7, 9.2], 0.07, 3.4);
  tube(props, 0x22222a, [-7, 0.1, 9.2], 0.17, 0.2);
  ball(props, 0xffe9a8, [-7, 3.45, 9.2], 0.2).material = lit(0xfff2c0);
  cone(props, 0x22222a, [-7, 3.68, 9.2], 0.3, 0.2);
  const streetGlow = glow(0xffe2a0, 2.6, 0.55);
  streetGlow.position.set(-7, 3.45, 9.2);
  glows.add(streetGlow);

  // The crate of shame.
  const crate = new THREE.Group();
  crate.position.set(CRATE.x, 0, CRATE.z);
  box(crate, 0x8a6a48, [0, 0.03, 0], [0.9, 0.06, 0.8]);
  box(crate, 0x8a6a48, [0, 0.72, 0], [0.9, 0.06, 0.8]);
  for (let i = -4; i <= 4; i++) {
    tube(crate, 0x8b8f99, [i * 0.1, 0.37, -0.37], 0.012, 0.66);
    tube(crate, 0x8b8f99, [i * 0.1, 0.37, 0.37], 0.012, 0.66);
  }
  props.add(crate);

  // Chandeliers and a fixed set of lamps (constant count, so no shader hitches).
  for (const [cx, cz] of theme.chandeliers) {
    tube(props, 0xd9a93c, [cx, WALL_H - 0.2, cz], 0.02, 0.4);
    cone(props, 0xd9a93c, [cx, WALL_H - 0.45, cz], 0.42, 0.2);
    ball(props, 0xd9a93c, [cx, WALL_H - 0.6, cz], 0.07);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ball(props, 0xfff2c0, [cx + Math.cos(a) * 0.38, WALL_H - 0.55, cz + Math.sin(a) * 0.38], 0.055, [1, 1.3, 1]).material = lit(0xfff2c0);
      ball(props, 0xdff4ff, [cx + Math.cos(a + 0.4) * 0.27, WALL_H - 0.72, cz + Math.sin(a + 0.4) * 0.27], 0.028, [1, 1.7, 1]).material = lit(0xdff4ff);
    }
    const halo = glow(0xffe0a0, 2.3, 0.45);
    halo.position.set(cx, WALL_H - 0.55, cz);
    glows.add(halo);
  }
  const lights = [new THREE.HemisphereLight(0xfff0dc, 0x3f2668, 0.66)];
  for (const [x, y, z, color, power] of theme.lamps) {
    const l = new THREE.PointLight(color, power * 1.15, 12, 1.55);
    l.position.set(x, y, z);
    lights.push(l);
  }
  const key = keyLight();
  lights.push(key);
  for (const l of lights) {
    l.userData.power = l.intensity;
    scene.add(l);
  }

  bakeStatic(shell);
  bakeStatic(props, { ink: 'thin', casts: true });
  const parts = buildStations(scene, level);
  parts.glows = glows;
  // Small signs of life: rolling water.
  const animate = (time) => {
    if (waves) waves.offset.set(Math.sin(time * 0.35) * 0.12, time * 0.05);
  };
  scene.add(key.target);
  return { scene, tiles, lights, parts, animate, key };
}
