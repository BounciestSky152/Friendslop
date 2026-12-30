// The yard out the back: where the raccoons shop, dress up, take quests and
// pile into the pipe for the next job.
import * as THREE from '../vendor/three.module.js';
import { box, tube, ball, cone, bakeStatic, makeRaccoon, makeGadget, stretch } from './models.js';
import { mat, toon, glow } from './look.js';
import { hang, lit, floorTexture, fairyLights, greenery, rug, sky, town, keyLight } from './scene.js';
import { COATS, HATS } from './progress.js';
import { venueById } from './venues/index.js';

const sign = (parent, lines, at, w, h, rotY = 0, opts = {}) => hang(parent, { lines, at, w, h, rotY, opts });

// A patchwork of salvaged panels.
function fence(root, s) {
  const alongX = s.x1 - s.x0 > s.z1 - s.z0;
  const length = alongX ? s.x1 - s.x0 : s.z1 - s.z0;
  const colors = [0x7a5a8a, 0x4f7a72, 0x8a5a4a, 0x5a6a92, 0x8a7a4a, 0x6a4a6a];
  const x = (s.x0 + s.x1) / 2;
  const z = (s.z0 + s.z1) / 2;
  for (let t = 0, i = Math.floor(Math.abs(x + z * 3)); t < length - 0.05; i++) {
    const w = Math.min(length - t, 0.9 + ((i * 7) % 5) * 0.18);
    const h = s.y1 - ((i * 5) % 4) * 0.09;
    const at = -length / 2 + t + w / 2;
    box(root, colors[i % colors.length], alongX ? [x + at, h / 2, z] : [x, h / 2, z + at], alongX ? [w - 0.03, h, 0.18] : [0.18, h, w - 0.03]);
    for (const y of [0.3, h - 0.25]) {
      box(root, 0x3a2a2a, alongX ? [x + at, y, z] : [x, y, z + at], alongX ? [w - 0.03, 0.07, 0.21] : [0.21, 0.07, w - 0.03]);
    }
    t += w;
  }
}

function pad(root, { x, z }, color, r = 0.55) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(r - 0.09, r, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.03, z);
  ring.userData.keep = true;
  root.add(ring);
  return ring;
}

function workbench(root, s) {
  const x = (s.x0 + s.x1) / 2;
  const w = s.x1 - s.x0;
  box(root, 0x8a5a32, [x, s.y1 - 0.06, (s.z0 + s.z1) / 2], [w, 0.12, s.z1 - s.z0]);
  for (const lx of [s.x0 + 0.1, s.x1 - 0.1]) box(root, 0x5a3a20, [lx, s.y1 / 2, (s.z0 + s.z1) / 2], [0.14, s.y1, 0.6]);
  // A pegboard of borrowed tools.
  box(root, 0x3f5f6f, [x, 1.55, s.z0 - 0.1], [w, 1.3, 0.08]);
  for (let i = 0; i < 6; i++) {
    const tx = s.x0 + 0.3 + i * 0.44;
    tube(root, 0x9a96a6, [tx, 1.5, s.z0 - 0.02], 0.028, 0.45).rotation.z = i % 2 ? 0.2 : -0.15;
    if (i % 3 === 0) box(root, 0x6a6674, [tx, 1.74, s.z0 - 0.02], [0.2, 0.1, 0.08]);
    else if (i % 3 === 1) tube(root, 0xc0392b, [tx, 1.28, s.z0 - 0.02], 0.045, 0.18);
    else ball(root, 0x9a96a6, [tx, 1.74, s.z0 - 0.02], 0.085, [1, 1, 0.4]);
  }
  box(root, 0xc0392b, [s.x0 + 0.45, s.y1 + 0.1, s.z0 + 0.4], [0.5, 0.2, 0.3]);
  tube(root, 0xffd23f, [s.x1 - 0.5, s.y1 + 0.09, s.z0 + 0.45], 0.1, 0.18);
}

function stall(root, s) {
  const x = (s.x0 + s.x1) / 2;
  const z = (s.z0 + s.z1) / 2;
  const w = s.x1 - s.x0;
  box(root, 0x5a3a5a, [x, s.y1 / 2, z], [w, s.y1, s.z1 - s.z0]);
  box(root, 0x8a5a32, [x, s.y1 + 0.03, z], [w + 0.1, 0.08, s.z1 - s.z0 + 0.1]);
  for (const px of [s.x0, s.x1]) tube(root, 0x5a3a20, [px, 1.25, s.z0 + 0.05], 0.05, 2.5);
  for (let i = 0; i < 9; i++) {
    const at = s.x0 + (i + 0.5) * (w / 9);
    box(root, i % 2 ? 0xf2ead8 : 0xc0293c, [at, 2.45, s.z0 + 0.35], [w / 9, 0.06, 0.9]).rotation.x = 0.22;
    ball(root, i % 2 ? 0xf2ead8 : 0xc0293c, [at, 2.33, s.z0 + 0.78], w / 19, [1, 0.8, 0.2]);
  }
  for (const [dx, k] of [[-0.8, 0], [0.75, 1]]) box(root, 0x9a7a4a, [x + dx, 0.2 + k * 0.02, s.z1 + 0.25], [0.45, 0.4, 0.4]);
}

function wardrobe(root, s) {
  const x = (s.x0 + s.x1) / 2;
  for (const z of [s.z0 + 0.08, s.z1 - 0.08]) tube(root, 0x5a3a20, [x, s.y1 / 2, z], 0.05, s.y1);
  tube(root, 0xd9a93c, [x, s.y1, (s.z0 + s.z1) / 2], 0.035, s.z1 - s.z0).rotation.x = Math.PI / 2;
  Object.values(COATS).forEach((coat, i) => {
    const z = s.z0 + 0.35 + i * 0.42;
    cone(root, coat.color, [x, s.y1 - 0.55, z], 0.24, 0.9).scale.z = 0.14;
    ball(root, coat.color, [x, s.y1 - 0.16, z], 0.12, [0.8, 0.7, 0.9]);
  });
  // Hat boxes and a mirror.
  Object.keys(HATS).slice(0, 3).forEach((_, i) => tube(root, [0x8e2d46, 0x2f6b8f, 0xd9a93c][i], [x + 0.55, 0.14 + i * 0.27, s.z1 + 0.25], 0.26 - i * 0.04, 0.26));
  box(root, 0xd9a93c, [s.x0 + 0.1, 1.15, s.z0 - 0.75], [0.08, 1.8, 0.9]);
  box(root, 0x6f93b0, [s.x0 + 0.15, 1.15, s.z0 - 0.75], [0.02, 1.6, 0.72]);
}

function throne(root, s) {
  const x = (s.x0 + s.x1) / 2;
  const z = (s.z0 + s.z1) / 2;
  const tyre = (y, dx, dz, flatOnGround) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.13, 8, 18), mat(0x23232b));
    t.position.set(x + dx, y, z + dz);
    if (flatOnGround) t.rotation.x = Math.PI / 2;
    else t.rotation.y = Math.PI / 2;
    root.add(t);
  };
  for (const dz of [-0.45, 0.45]) tyre(0.14, 0, dz, true);
  box(root, 0x6a2a4a, [x, s.y1 - 0.05, z], [s.x1 - s.x0, 0.1, s.z1 - s.z0]);
  for (const dz of [-0.55, 0, 0.55]) tyre(0.95, 0.4, dz, false);
  tyre(1.55, 0.4, 0, false);
  for (const dz of [-0.85, 0.85]) {
    tube(root, 0x5a3a20, [x - 0.2, 0.8, z + dz], 0.04, 1.6);
    ball(root, 0xffd98a, [x - 0.2, 1.7, z + dz], 0.11).material = lit(0xffd98a);
  }
}

function crate(root, s) {
  const x = (s.x0 + s.x1) / 2;
  const z = (s.z0 + s.z1) / 2;
  box(root, 0x9a7a4a, [x, s.y1 / 2, z], [s.x1 - s.x0, s.y1, s.z1 - s.z0]);
  box(root, 0x6b4a2a, [x, s.y1 - 0.03, z], [s.x1 - s.x0 + 0.05, 0.07, s.z1 - s.z0 + 0.05]);
}

function sofa(root, s) {
  const x = (s.x0 + s.x1) / 2;
  const z = (s.z0 + s.z1) / 2;
  const w = s.x1 - s.x0;
  box(root, 0x3f8a6a, [x, s.y1 / 2, z], [w, s.y1, s.z1 - s.z0]);
  box(root, 0x2f6b52, [x, s.y1 + 0.2, s.z1 - 0.1], [w, 0.4, 0.2]);
  for (const dx of [-1, 1]) box(root, 0x2f6b52, [x + dx * (w / 2 - 0.08), s.y1 + 0.08, z], [0.16, 0.16, s.z1 - s.z0]);
  box(root, 0xffd23f, [x - w / 4, s.y1 + 0.13, z + 0.1], [0.36, 0.26, 0.14]).rotation.z = 0.25;
}

const FURNITURE = { fence, workbench, stall, rack: wardrobe, throne, sofa, crate };

// The getaway pipe: everybody in.
function pipe(root, glows, at) {
  const z = at.z + 1.34; // flat against the back fence
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.16, 12, 32), mat(0x4f7a72));
  mouth.position.set(at.x, 0.86, z - 0.1);
  root.add(mouth);
  const dark = new THREE.Mesh(new THREE.CircleGeometry(0.82, 32), new THREE.MeshBasicMaterial({ color: 0x07040c }));
  dark.position.set(at.x, 0.86, z - 0.06);
  dark.rotation.y = Math.PI;
  dark.userData.keep = true;
  root.add(dark);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ball(root, 0x2a4a44, [at.x + Math.cos(a) * 0.82, 0.86 + Math.sin(a) * 0.82, z - 0.25], 0.045);
  }
  const halo = glow(0x8dff9a, 2.2, 0.3);
  halo.position.set(at.x, 0.9, z - 0.3);
  glows.add(halo);
}

export function buildClubhouse(level, campaign) {
  const { venue } = level;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(venue.theme.sky);
  scene.fog = new THREE.Fog(new THREE.Color(venue.theme.sky).lerp(new THREE.Color(0x8a4f9e), 0.4), 30, 66);
  const shell = new THREE.Group();
  const props = new THREE.Group();
  const glows = new THREE.Group();
  scene.add(shell, props, glows);

  const room = venue.rooms[0];
  const map = floorTexture(room).clone();
  map.repeat.set((room.maxX - room.minX) / 2.2, (room.maxZ - room.minZ) / 2.2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.maxX - room.minX, room.maxZ - room.minZ), toon({ map }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData.keep = true;
  shell.add(floor);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), mat(0x1f3a30));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.02;
  lawn.userData.keep = true;
  lawn.userData.ultra = { kind: 'grass', color: 0x1f3a30 };
  lawn.renderOrder = 5;
  shell.add(lawn);
  town(shell);
  sky(shell, venue.theme.sky);
  rug(shell, [0, 0, 4.2, 3.2, '#5a2a6a', '#ffc62e']);

  for (const s of level.solids) FURNITURE[s.kind]?.(props, s);

  const { posts } = venue;
  for (const [id, color] of [['bench', 0xffc62e], ['market', 0xff6f9c], ['wardrobe', 0x74d8ff], ['quests', 0xc47bff]]) pad(shell, posts[id], color);
  const exitPad = pad(shell, posts.exit, 0x8dff9a, posts.exit.radius);
  pipe(props, glows, posts.exit);

  sign(props, ['THE BENCH', 'upgrades'], [-4.8, 2.5, -5.66], 2.0, 0.55, 0, { bg: '#2a3f4f', size: 52 });
  sign(props, ['BLACK MARKET', 'one use, no refunds'], [4.8, 2.82, -5.6], 2.2, 0.55, 0, { bg: '#4a1030', size: 48 });
  sign(props, ['DRESS-UP'], [-6.82, 2.2, 1.6], 1.7, 0.42, Math.PI / 2, { bg: '#1b3f5c', size: 64 });
  sign(props, ['QUESTS', 'done tonight or never'], [6.82, 2.3, 1.7], 2.0, 0.55, -Math.PI / 2, { bg: '#3a1a6a', size: 50 });
  sign(props, ['PILE IN', 'everyone = go'], [posts.exit.x, 2.18, 5.56], 1.7, 0.55, Math.PI, { bg: '#1c3a22', fg: '#d8ffd0', size: 52 });
  // Tonight's job, pinned up where nobody can miss it.
  const gig = venueById(campaign.venue);
  box(props, 0x8a5a32, [0, 1.6, -5.86], [3.5, 1.9, 0.08]);
  sign(props, [`NIGHT ${campaign.night}: TONIGHT’S JOB`, gig.name.toUpperCase()], [0, 1.95, -5.79], 3.2, 0.9, 0,
    { width: 640, height: 180, bg: '#f4efe6', fg: '#3a1a2a', size: 40 });
  for (const [dx, dy, color] of [[-1.3, 1.02, 0xffd23f], [-0.45, 0.98, 0xff6f9c], [0.5, 1.05, 0x74d8ff], [1.3, 1, 0x9dff8a]]) {
    box(props, color, [dx, dy, -5.8], [0.5, 0.42, 0.02]).rotation.z = dx * 0.07;
    ball(props, 0xc0293c, [dx, dy + 0.17, -5.77], 0.035);
  }

  // Goods on the counter and a shifty shopkeeper.
  ['banana', 'mouse', 'banana'].forEach((type, i) => {
    const item = makeGadget(type);
    item.position.set(4.05 + i * 0.75, 0.97, -5.15);
    scene.add(item); // on its own, so the realistic graphics can swap it
  });
  const extras = [[4.8, 0.9, -5.55, Math.PI, 'shades', 0x2b2a33], [5.55, 0.55, 1.7, Math.PI / 2, 'wizard', 0x8a2be2]].map(
    ([x, y, z, yaw, flair, color], i) => {
      const mesh = makeRaccoon(color, flair);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      mesh.scale.setScalar(i ? 1.55 : 1.25);
      scene.add(mesh);
      return mesh;
    },
  );

  fairyLights(props, [-6.9, -5.8, 6.9, -5.8]);
  fairyLights(props, [-6.9, -5.8, -6.9, 5.8]);
  fairyLights(props, [6.9, -5.8, 6.9, 5.8]);
  greenery(scene, [[[-6.4, -5.3], 1], [[6.4, -5.3], 2], [[-6.4, 5.3], 3], [[6.4, 5.3], 4]]);
  // Washing, strung up along the side fence.
  for (const z of [-4.6, -0.9]) tube(props, 0x5a3a20, [-6.7, 1.4, z], 0.05, 2.8);
  stretch(tube(props, 0x1c1424, [0, 0, 0], 0.01, 1), new THREE.Vector3(-6.7, 2.75, -4.6), new THREE.Vector3(-6.7, 2.75, -0.9), 0.01);
  [[-3.9, 0xe4e2dc], [-2.9, 0xc0293c], [-1.8, 0x37a7ff]].forEach(([z, color], i) => {
    box(props, color, [-6.7, 2.48 - (i % 2) * 0.04, z], [0.03, 0.45, 0.5]).rotation.x = (i - 1) * 0.05;
    for (const s of [-1, 1]) box(props, color, [-6.7, 2.63, z + s * 0.3], [0.03, 0.15, 0.17]).rotation.x = s * 0.4;
  });

  const lights = [new THREE.HemisphereLight(0xfff0dc, 0x3f2668, 0.72)];
  for (const [x, y, z, color, power] of venue.theme.lamps) {
    const l = new THREE.PointLight(color, power * 1.0, 10, 1.6);
    l.position.set(x, y, z);
    lights.push(l);
    const halo = glow(color, 1.1, 0.35);
    halo.position.set(x, y + 0.1, z);
    glows.add(halo);
  }
  const key = keyLight(0xd8d4ff, 2.1);
  lights.push(key);
  for (const l of lights) {
    l.userData.power = l.intensity;
    scene.add(l);
  }
  scene.add(key.target);

  bakeStatic(shell);
  bakeStatic(props, { ink: 'thin', casts: true });
  const animate = (time, dt = 0.016) => {
    extras.forEach((mesh, i) => mesh.userData.animate(dt, { moving: 0, stun: false, time: time + i * 2, mic: (time + i * 3) % 7 < 0.7 ? 0.5 : 0 }));
    exitPad.material.opacity = 0.55 + Math.sin(time * 3) * 0.3;
  };
  const parts = { lasers: [], cameras: [], reels: [], trex: null, door: null, wheel: null, buttons: [], glows };
  return { scene, tiles: [], lights, parts, animate, key };
}
