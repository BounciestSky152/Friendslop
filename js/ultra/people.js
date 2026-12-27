// The realistic people of the "ultra" graphics: MakeHuman bodies, faces, hair
// and clothes (public domain; see assets/people/LICENSE.txt), skinned to a
// small skeleton and animated here. Built by scripts/people.py.
import * as THREE from '../../vendor/three.module.js';
import { teach, fur } from './materials.js';
import { SURFACES } from './surfaces.js';

const AT = new URL('../../assets/people/', import.meta.url);
const TYPES = { Float32Array, Int16Array, Int8Array, Uint16Array, Uint32Array, Uint8Array };
const SCALE = 1.06; // stand as tall as the rest of the party expects

// Which person stands in for a character.
export function personFor(kind, look, venue, name = '') {
  const woman = /Dolores|Olga/.test(name);
  if (kind === 'host') return venue;
  if (kind === 'waiter') return woman ? 'waitress' : 'waiter';
  if (kind === 'guard') return woman ? 'guardwoman' : 'guard';
  if (kind === 'control') return /Dunn/.test(name) ? 'officer1' : 'officer0';
  return `guest${look % 6}`; // even are men, odd women, like their cartoon selves
}

const textures = new Map();
function picture(file, colour) {
  if (!textures.has(file)) {
    const t = new THREE.TextureLoader().load(new URL(`textures/${file}`, AT).href);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    textures.set(file, t);
  }
  return textures.get(file);
}

function material(spec) {
  const m = new THREE.MeshStandardMaterial({
    map: picture(spec.map, true),
    normalMap: spec.normalMap ? picture(spec.normalMap, false) : null,
    color: spec.color || 0xffffff,
    roughness: spec.roughness,
    alphaTest: spec.alphaTest || 0,
    alphaToCoverage: !!spec.alphaTest,
    side: spec.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  const surface = { skin: 'skin', cloth: 'garment', leather: 'leather', hair: 'hair' }[spec.kind];
  m.envMapIntensity = spec.kind === 'eye' ? 1.8 : 1.45;
  if (!surface) return m;
  const [roughness, metalness, grain] = SURFACES[surface];
  return teach(m, { surface: new THREE.Vector4(roughness, metalness, grain, 0) });
}

function unpack(head, buffer, start) {
  const arrays = {};
  for (const a of head.arrays) arrays[a.name] = new TYPES[a.type](buffer, start + a.offset, a.length);
  const parts = head.meta.parts.map((part) => {
    const get = (key) => arrays[`${part.name}.${key}`];
    const q = get('position');
    const count = q.length / 3;
    const positions = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) positions[i] = (q[i] + 32765) * part.scale[i % 3] + part.offset[i % 3];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(get('normal'), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(get('uv'), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(get('bone'), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(get('weight'), 4, true));
    g.setIndex(new THREE.BufferAttribute(get('index'), 1));
    // Face shapes: blink, open the mouth, frown.
    g.morphAttributes.position = ['blink', 'talk', 'frown'].map((key) => {
      const out = new Float32Array(count * 3);
      if (part.moves.includes(key)) {
        const which = get(`${key}.index`);
        const by = get(key);
        for (let i = 0; i < which.length; i++) for (let k = 0; k < 3; k++) out[which[i] * 3 + k] = by[i * 3 + k] * 2e-5;
      }
      return new THREE.BufferAttribute(out, 3);
    });
    g.morphTargetsRelative = true;
    g.computeBoundingSphere();
    g.boundingSphere.radius *= 1.3; // limbs swing
    return { geometry: g, material: material(part.material), name: part.name };
  });
  return { meta: head.meta, parts };
}

const loaded = new Map();
export function loadPerson(id) {
  if (!loaded.has(id)) {
    loaded.set(id, (async () => {
      const response = await fetch(new URL(`${id}.bin`, AT));
      if (!response.ok) throw new Error(`no person ${id}`);
      const buffer = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const length = new DataView(buffer).getUint32(4, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length)));
      return unpack(head, buffer, 8 + length);
    })());
  }
  return loaded.get(id);
}

// ------------------------------------------------------------------ dressing
const cloth = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

// A peaked uniform cap that sits on this head.
function cap(meta, crown, band) {
  const [lo, hi] = meta.headBox;
  const r = (hi[0] - lo[0]) / 2 - 0.004;
  const g = new THREE.Group();
  const lathe = (points, color, roughness) => {
    const m = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 32), cloth(color, roughness));
    m.castShadow = true;
    g.add(m);
    return m;
  };
  lathe([[r * 1.02, 0], [r * 1.04, 0.032]], band, 0.5);
  lathe([[r * 1.03, 0.03], [r * 1.2, 0.062], [r * 1.12, 0.078], [r * 0.6, 0.088], [0.001, 0.09]], crown);
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.008, 32, 1, false, Math.PI * 0.6, Math.PI * 0.8), cloth(0x0b0b10, 0.2));
  peak.position.set(0, 0.004, -r * 0.45);
  peak.rotation.x = -0.14;
  g.add(peak);
  g.position.set((lo[0] + hi[0]) / 2, meta.headTop - 0.058, (lo[2] + hi[2]) / 2);
  return g;
}

function spectacles(meta) {
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: 0x8a6a2c, metalness: 1, roughness: 0.25 });
  const [x, y, z] = meta.eyes;
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0016, 8, 40), frame);
    rim.position.set(x + s * 0.032, y - 0.002, z - 0.024);
    g.add(rim);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0022, 0.0022), frame);
  bridge.position.set(x, y + 0.004, z - 0.024);
  g.add(bridge);
  return g;
}

// A full white beard, grown from the lower face.
function beard(skin, meta, color) {
  const g = skin.geometry;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const [, eyeY, eyeZ] = meta.eyes;
  const middle = (meta.headBox[0][2] + meta.headBox[1][2]) / 2;
  const chin = (i) => {
    const y = p.getY(i) - eyeY;
    const x = Math.abs(p.getX(i));
    return y < -0.042 && y > -0.135 && p.getZ(i) < middle - 0.01 && !(x < 0.028 && y > -0.082 && y < -0.066 && p.getZ(i) < eyeZ);
  };
  const keep = [];
  const index = g.index.array;
  for (let i = 0; i < index.length; i += 3) if (chin(index[i]) && chin(index[i + 1]) && chin(index[i + 2])) keep.push(index[i], index[i + 1], index[i + 2]);
  const shell = new THREE.BufferGeometry();
  const positions = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    positions[i * 3] = p.getX(i) + n.getX(i) * 0.004;
    positions[i * 3 + 1] = p.getY(i) + n.getY(i) * 0.004;
    positions[i * 3 + 2] = p.getZ(i) + n.getZ(i) * 0.004;
  }
  shell.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  for (const name of ['normal', 'skinIndex', 'skinWeight']) shell.setAttribute(name, g.attributes[name]);
  shell.setIndex(keep);
  shell.computeBoundingSphere();
  return { geometry: shell, color: new THREE.Color(color) };
}

// ------------------------------------------------------------------ one person
const X = new THREE.Vector3(1, 0, 0);
const DOWN = new THREE.Vector3();
const turnX = new THREE.Quaternion();

// An instance: shares geometry and materials, has its own skeleton.
export function makePerson(id, template, { kind }) {
  const { meta, parts } = template;
  const root = new THREE.Group();
  root.scale.setScalar(SCALE);
  const bones = meta.bones.map((b) => Object.assign(new THREE.Bone(), { name: b.name }));
  meta.bones.forEach((b, i) => {
    bones[i].position.fromArray(b.at);
    if (b.parent >= 0) {
      bones[i].position.sub(new THREE.Vector3().fromArray(meta.bones[b.parent].at));
      bones[b.parent].add(bones[i]);
    } else root.add(bones[i]);
  });
  const bone = Object.fromEntries(bones.map((b) => [b.name, b]));
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const meshes = [];
  const skin = (geometry, mat) => {
    const m = new THREE.SkinnedMesh(geometry, mat);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    m.bind(skeleton); // after adding, so the height scaling is part of the binding
    return m;
  };
  for (const part of parts) meshes.push(Object.assign(skin(part.geometry, part.material), { name: part.name }));
  if (id === 'cruise') {
    const flesh = meshes.find((m) => m.name === 'skin');
    const { geometry, color } = beard(flesh, meta, 0xe9e9ee);
    skin(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
    const coat = new THREE.InstancedMesh(geometry, fur(color, 'fur'), 14);
    bone.head.add(coat);
    coat.position.fromArray(meta.bones.find((b) => b.name === 'head').at).negate();
  }
  // Things worn on the head ride on the head bone.
  const headAt = new THREE.Vector3().fromArray(meta.bones.find((b) => b.name === 'head').at);
  const wear = (thing) => {
    thing.position.sub(headAt);
    bone.head.add(thing);
  };
  if (kind === 'guard') wear(cap(meta, 0x17213d, 0x0b0f1c));
  if (kind === 'control') wear(cap(meta, 0x565f2c, 0x2c3114));
  if (id === 'cruise') wear(cap(meta, 0xf1f1f4, 0x1b2f5c));
  if (id === 'museum') {
    const s = spectacles(meta);
    s.children.forEach((c) => c.position.sub(headAt));
    bone.head.add(...s.children);
  }

  // Arms hang from the shoulders rather than stick out as they were modelled.
  const rest = {};
  for (const side of ['L', 'R']) {
    const at = (name) => new THREE.Vector3().fromArray(meta.bones.find((b) => b.name === `${name}${side}`).at);
    const [shoulder, elbow, wrist] = ['upperarm', 'forearm', 'hand'].map(at);
    const out = Math.sign(shoulder.x);
    const upper = new THREE.Quaternion().setFromUnitVectors(elbow.clone().sub(shoulder).normalize(), DOWN.set(out * 0.13, -1, 0.03).normalize());
    const want = new THREE.Vector3(out * 0.06, -1, -0.12).normalize().applyQuaternion(upper.clone().invert());
    const fore = new THREE.Quaternion().setFromUnitVectors(wrist.clone().sub(elbow).normalize(), want);
    rest[side] = { upper, fore };
  }
  // Where the hands are, for trays, brooms and nets.
  const grips = { L: new THREE.Group(), R: new THREE.Group() };
  root.add(grips.L, grips.R);

  const faces = meshes.filter((m) => m.morphTargetInfluences);
  const face = (i, v) => { for (const m of faces) m.morphTargetInfluences[i] = v; };
  const bend = (b, angle, from) => {
    b.quaternion.setFromAxisAngle(X, angle);
    if (from) b.quaternion.multiply(from);
  };
  const hand = new THREE.Vector3();
  let phase = Math.random() * 6;
  const seed = Math.random() * 5;
  const hips = bone.hips.position.clone();

  const animate = (dt, { moving, state, talking, shaking, time, swing, angry }) => {
    phase += dt * moving * 4.6;
    const stride = Math.min(1, moving / 1.2);
    for (const [side, offset] of [['L', 0], ['R', Math.PI]]) {
      const s = Math.sin(phase + offset);
      const c = Math.cos(phase + offset);
      const thigh = s * 0.42 * stride;
      const knee = -Math.max(0, c) * 0.95 * stride - 0.03;
      bend(bone[`thigh${side}`], thigh);
      bend(bone[`shin${side}`], knee);
      bend(bone[`foot${side}`], -(thigh + knee) * 0.6);
      let arm = -s * 0.32 * stride;
      let elbow = 0.1 + Math.max(0, -s) * 0.35 * stride;
      if (kind === 'waiter' && side === 'L') [arm, elbow] = [0.15, 1.35];
      if (kind === 'control' && side === 'R') [arm, elbow] = [0.55, 0.8];
      if (side === 'R' && state === 3) [arm, elbow] = [2.1 - Math.max(0, swing) * 3.2 + Math.sin(time * 9) * 0.25, 0.35];
      else if (side === 'R' && shaking) [arm, elbow] = [0.45, 1.05 + Math.sin(time * 5) * 0.12];
      else if (angry && side === 'L') [arm, elbow] = [0.7, 1.2];
      bend(bone[`upperarm${side}`], arm, rest[side].upper);
      bend(bone[`forearm${side}`], elbow, rest[side].fore);
    }
    const breathe = Math.sin(time * 1.7 + seed * 3);
    bone.hips.position.copy(hips);
    bone.hips.position.y += Math.abs(Math.cos(phase)) * 0.018 * stride - 0.012 * stride;
    bone.hips.position.x += Math.sin(time * 0.5 + seed) * 0.008 * (1 - stride); // shifting weight
    bend(bone.spine, -0.05 * stride + breathe * 0.006);
    bend(bone.chest, breathe * 0.012);
    const glance = state === 0 ? Math.sin(time * 0.5 + seed * 3) * 0.4 : 0;
    bone.neck.rotation.set(0, glance * 0.45, 0);
    bone.head.rotation.set(talking ? Math.sin(time * 3.1) * 0.05 : 0, glance * 0.55, talking ? Math.sin(time * 2.3) * 0.05 : 0);
    const blink = (time + seed * 1.7) % 3.6;
    face(0, blink < 0.16 ? Math.sin((blink / 0.16) * Math.PI) : 0);
    face(1, talking ? 0.12 + Math.abs(Math.sin(time * 11)) * (0.35 + 0.25 * Math.sin(time * 23)) : angry ? 0.4 : 0);
    face(2, angry ? 1 : 0);

    root.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      bone[`hand${side}`].getWorldPosition(hand);
      grips[side].position.copy(root.worldToLocal(hand));
      grips[side].rotation.x = side === 'R' && state === 3 ? 0.4 - swing * 1.4 : 0;
    }
  };
  animate(0, { moving: 0, state: 0, talking: false, shaking: false, time: 0, swing: 0, angry: false });
  return { root, grips, animate };
}
