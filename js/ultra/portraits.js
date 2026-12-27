// Oil portraits for the walls: somebody from the cast is posed against a
// painted backdrop, photographed by the graphics card and brushed over, then
// hung in a carved gilt frame.
import * as THREE from '../../vendor/three.module.js';
import { shader } from '../post.js';
import { teach, textured } from './materials.js';
import { SURFACES } from './surfaces.js';
import { loadPerson, makePerson } from './people.js';

// Who hangs where: the host first, then friends of the house.
const SITTERS = {
  mansion: ['mansion', 'guest1', 'guest2', 'guest3', 'guest4'],
  museum: ['museum', 'guest3', 'guest0', 'guest5', 'guest2'],
  cruise: ['cruise', 'guest1', 'guest4', 'guest5', 'guest0'],
  casino: ['casino', 'guest3', 'guest2', 'guest1', 'guest4'],
};
export const sitter = (venue, i) => (SITTERS[venue] || SITTERS.mansion)[i % 5];

// Backdrop colours: the wall of the studio, and the drape.
const SCHEMES = [
  [0x2c3b3a, 0x6e1420], [0x3b2718, 0x1d3a2a], [0x252a40, 0x7a4a18], [0x33231f, 0x3a1650], [0x2a2f22, 0x6b1b14],
];

const BACKDROP = `
  uniform vec3 wall; uniform vec3 drape; uniform float side; uniform float seed; uniform float scene; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1) + 0.15 * noise(p * 4.3); }
  void main() {
    vec2 uv = vec2(side > 0.0 ? vUv.x : 1.0 - vUv.x, vUv.y);
    // A glow behind the shoulders on a mottled wall.
    float glow = exp(-6.0 * dot(uv - vec2(0.46, 0.62), uv - vec2(0.46, 0.62)));
    vec3 colour = wall * (0.35 + 0.9 * glow) * (0.65 + 0.7 * fbm(uv * 7.0 + seed));
    // Far off, through an opening: an evening sky over hills.
    float open = smoothstep(0.7, 0.72, uv.x) * smoothstep(0.34, 0.36, uv.y) * smoothstep(0.93, 0.91, uv.y) * step(scene, 0.5);
    if (open > 0.0) {
      float hill = 0.5 + 0.09 * fbm(vec2(uv.x * 7.0, seed)) + 0.05 * sin(uv.x * 11.0 + seed);
      vec3 sky = mix(vec3(0.75, 0.42, 0.2), vec3(0.09, 0.17, 0.3), smoothstep(hill, 0.92, uv.y));
      sky += 0.14 * smoothstep(0.55, 0.8, fbm(uv * vec2(6.0, 14.0) + seed));
      vec3 land = mix(vec3(0.02, 0.04, 0.03), vec3(0.09, 0.11, 0.06), fbm(uv * 18.0));
      colour = mix(colour, uv.y > hill ? sky : land, open);
    }
    colour *= 1.0 - 0.8 * smoothstep(0.035, 0.0, abs(uv.x - 0.71)) * step(0.34, uv.y) * step(scene, 0.5); // the jamb
    if (scene > 0.5 && scene < 1.5) { // a library: shelves of old books
      vec2 at = vec2(uv.x * 26.0, uv.y * 4.0 + 0.3);
      float shelf = step(0.7, uv.x) * step(0.08, fract(at.y));
      vec3 spine = mix(vec3(0.16, 0.03, 0.02), vec3(0.04, 0.07, 0.04), hash(vec2(floor(at.x), floor(at.y))));
      spine += vec3(0.22, 0.14, 0.03) * step(0.62, fract(at.y)) * step(fract(at.y), 0.66);
      spine *= 0.35 + 0.65 * sin(3.1416 * fract(at.x));
      float tall = step(fract(at.y), 0.72 + 0.2 * hash(vec2(floor(at.x), 3.0)));
      colour = mix(colour, spine * tall * 0.8, shelf);
    } else if (scene > 1.5) { // a stone column
      float x = (uv.x - 0.83) / 0.085;
      float round_ = sqrt(max(0.0, 1.0 - x * x));
      float flute = 0.82 + 0.18 * cos(x * 16.0);
      colour = mix(colour, vec3(0.3, 0.25, 0.19) * (0.2 + 0.85 * round_) * flute * (0.8 + 0.4 * fbm(uv * vec2(30.0, 8.0))), step(abs(x), 1.0));
    }
    // A heavy drape drawn back on the other side.
    float edge = 0.2 + 0.1 * pow(abs(uv.y - 0.38), 1.3) * 2.6;
    float cloth = smoothstep(edge + 0.01, edge - 0.01, uv.x);
    float fold = sin((uv.x / max(edge, 0.05)) * 17.0 + fbm(uv * 3.0 + seed) * 4.0);
    colour = mix(colour, drape * (0.62 + 0.28 * fold + 0.3 * fbm(uv * vec2(30.0, 5.0))) * (0.45 + 0.65 * uv.y), cloth);
    gl_FragColor = vec4(max(colour, 0.0), 1.0);
  }`;

// The brush: each dab takes the calmest colour around it (a Kuwahara filter),
// over the weave of a canvas and under old varnish.
const BRUSH = `
  uniform sampler2D map; uniform vec2 texel; uniform float seed; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec3 tone(vec3 x) { x *= 1.2; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  void main() {
    vec2 px = vUv / texel;
    // Strokes wander a little.
    vec2 uv = vUv + (vec2(noise(px / 9.0 + seed), noise(px / 9.0 + seed + 17.0)) - 0.5) * texel * 4.0;
    vec3 best = vec3(0.0);
    float calm = 1e9;
    for (int q = 0; q < 4; q++) {
      vec2 way = vec2(q == 0 || q == 2 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0);
      vec3 sum = vec3(0.0), sq = vec3(0.0);
      for (int x = 0; x <= 3; x++) for (int y = 0; y <= 3; y++) {
        vec3 c = tone(texture2D(map, uv + way * vec2(x, y) * texel).rgb);
        sum += c; sq += c * c;
      }
      sum /= 16.0;
      vec3 spread = sq / 16.0 - sum * sum;
      float v = spread.r + spread.g + spread.b;
      if (v < calm) { calm = v; best = sum; }
    }
    vec3 colour = best;
    // Impasto: ridges of paint catch the light, mostly on the bright parts.
    float ridge = noise(vec2(px.x / 2.0 + noise(px / 23.0) * 9.0, px.y / 7.0)) - noise(vec2(px.x / 2.0 + noise(px / 23.0) * 9.0 + 0.8, px.y / 7.0));
    colour *= 1.0 + ridge * 0.16;
    float weave = sin(px.x * 1.9) * sin(px.y * 1.9);
    colour *= 1.0 + weave * 0.045 + (hash(px) - 0.5) * 0.05;
    colour *= vec3(1.02, 0.99, 0.91); // varnish, yellowing
    colour *= 1.0 - 0.45 * pow(length((vUv - 0.5) * vec2(1.15, 1.0)), 2.4);
    colour = mix(colour, sqrt(colour), 0.28); // the room's film curve goes over it again
    gl_FragColor = vec4(colour, 1.0);
  }`;

export class Studio {
  constructor(renderer) {
    this.renderer = renderer;
    this.done = new Map();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.brush = shader(BRUSH, { map: { value: null }, texel: { value: new THREE.Vector2() }, seed: { value: 0 } });
    this.targets = [];
    this.gone = false;
  }

  // A promise of the painting of `id`, in a frame `aspect` wide for its height.
  portrait(id, aspect, i, environment) {
    const key = `${id} ${aspect.toFixed(2)} ${i}`;
    if (!this.done.has(key)) {
      this.done.set(key, loadPerson(id).then(async (template) => {
        // The sitter is only ready once their skin and clothes have arrived.
        await Promise.all(template.parts.flatMap(({ material }) => [material.map, material.normalMap]).filter(Boolean).map((t) => t.userData.ready));
        return this.gone ? null : this.paint(id, template, aspect, i, environment);
      }));
    }
    return this.done.get(key);
  }

  paint(id, template, aspect, i, environment) {
    const height = 512;
    const width = Math.round(height * aspect);
    const [wall, drape] = SCHEMES[i % SCHEMES.length];
    const side = i % 2 ? -1 : 1;
    const scene = new THREE.Scene();
    const sitterNow = makePerson(id, template, { kind: id === 'mansion' || id === 'museum' || id === 'cruise' || id === 'casino' ? 'host' : 'guest' });
    const { root, bone } = sitterNow;
    sitterNow.animate(0, { moving: 0, state: 1, talking: false, shaking: false, time: 0.4, swing: 0, angry: false });
    const turn = side * 0.5; // three quarters, eyes back to the painter
    root.rotation.y = turn;
    bone.neck.rotation.y -= turn * 0.35;
    bone.head.rotation.y -= turn * 0.4;
    bone.head.rotation.z += side * 0.04;
    scene.add(root);
    root.updateMatrixWorld(true);
    const eye = bone.head.getWorldPosition(new THREE.Vector3());

    const camera = new THREE.PerspectiveCamera(20, aspect, 0.1, 20);
    const aim = new THREE.Vector3(eye.x + side * 0.05 * aspect, eye.y - 0.125, 0);
    camera.position.set(aim.x, aim.y + 0.05, -1.85);
    camera.lookAt(aim);
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shader(BACKDROP, {
      wall: { value: new THREE.Color(wall) }, drape: { value: new THREE.Color(drape) }, side: { value: side }, seed: { value: i * 7.3 + id.length }, scene: { value: [0, 1, 0, 2, 1][i % 5] },
    }, { depthTest: true, depthWrite: true }));
    backdrop.material.vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    // Big enough to fill the view from where it hangs, behind the sitter.
    const far = 1.85 + 1.2;
    const tall = 2 * far * Math.tan(THREE.MathUtils.degToRad(10));
    backdrop.scale.set(tall * aspect, tall, 1);
    backdrop.position.copy(camera.position).addScaledVector(aim.clone().sub(camera.position).normalize(), far);
    backdrop.lookAt(camera.position);
    scene.add(backdrop);

    const key = new THREE.DirectionalLight(0xffeeda, 3.4);
    key.position.set(eye.x + side * 1.3, eye.y + 0.9, -1.3);
    key.target.position.copy(eye);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.01;
    Object.assign(key.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.9, near: 0.1, far: 5 });
    const rim = new THREE.DirectionalLight(0xffdcb4, 1.2);
    rim.position.set(eye.x - side * 1.5, eye.y + 0.7, 1.2);
    rim.target.position.copy(eye);
    scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight(0x8d95b8, 0x3b2a1c, 0.55));
    scene.environment = environment;
    scene.environmentIntensity = 0.25;

    const r = this.renderer;
    const before = r.getRenderTarget();
    const photo = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
    r.setRenderTarget(photo);
    r.clear();
    r.render(scene, camera);
    const canvas = new THREE.WebGLRenderTarget(width, height, {
      depthBuffer: false, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8,
    });
    this.brush.uniforms.map.value = photo.texture;
    this.brush.uniforms.texel.value.set(1 / width, 1 / height);
    this.brush.uniforms.seed.value = i * 3.1;
    this.quad.material = this.brush;
    r.setRenderTarget(canvas);
    r.render(this.quad, this.camera);
    r.setRenderTarget(before);

    photo.dispose();
    key.shadow.dispose();
    backdrop.geometry.dispose();
    backdrop.material.dispose();
    root.traverse((o) => o.skeleton?.dispose());
    this.targets.push(canvas);
    return canvas.texture;
  }

  dispose() {
    this.gone = true;
    this.targets.forEach((t) => t.dispose());
    this.targets = [];
    this.done.clear();
    this.brush.dispose();
    this.quad.geometry.dispose();
  }
}

// ------------------------------------------------------------------ frames
// The moulding's cross section: [out from the picture, forward from the wall].
const PROFILE = [
  [-0.012, 0.096], [-0.004, 0.112], [0.01, 0.119], [0.021, 0.106], [0.031, 0.108], [0.047, 0.13], [0.07, 0.138],
  [0.092, 0.124], [0.099, 0.103], [0.11, 0.11], [0.126, 0.119], [0.141, 0.106], [0.149, 0.08], [0.151, -0.02],
];

// The profile run round a w by h rectangle, mitred at the corners.
function moulding(w, h) {
  const position = [];
  const index = [];
  const corner = (k, o) => [[-1, 1], [1, 1], [1, -1], [-1, -1]][k % 4].map((s, axis) => s * ((axis ? h : w) / 2 + o));
  for (let side = 0; side < 4; side++) {
    const base = position.length / 3;
    for (const [o, z] of PROFILE) position.push(...corner(side, o), z, ...corner(side + 1, o), z);
    for (let i = 0; i + 1 < PROFILE.length; i++) {
      const a = base + i * 2;
      index.push(a, a + 3, a + 1, a, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Carved beading along a ridge of the frame.
function beads(w, h, out, z, radius, gap, material) {
  const [a, b] = [w / 2 + out, h / 2 + out];
  const places = [];
  for (const [x0, y0, x1, y1] of [[-a, b, a, b], [a, b, a, -b], [a, -b, -a, -b], [-a, -b, -a, b]]) {
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / gap);
    for (let i = 0; i < n; i++) places.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  }
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 6, 4), material, places.length);
  const m = new THREE.Matrix4();
  places.forEach(([x, y], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y, z)));
  mesh.computeBoundingSphere();
  return mesh;
}

let parts = null;
function shared() {
  if (!parts) {
    const metal = (color, roughness) => teach(new THREE.MeshStandardMaterial({ color, metalness: 1, roughness }), { surface: new THREE.Vector4(roughness, 1, SURFACES.gold[2], 0) });
    const blank = new THREE.DataTexture(new Uint8Array([46, 30, 20, 255]), 1, 1);
    blank.colorSpace = THREE.SRGBColorSpace;
    blank.needsUpdate = true;
    parts = {
      gilt: metal(0xeabc5c, 0.34),
      dark: metal(0x96702e, 0.42),
      brass: metal(0xf0ca7a, 0.22),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(2.4) }),
      blank,
      frames: new Map(),
    };
  }
  return parts;
}

// A framed picture to stand w by h on a wall, facing +z. `show(texture)` puts
// the painting in; `lamp` hangs a little picture light over it.
export function framed(w, h, lamp) {
  const p = shared();
  const group = new THREE.Group();
  const key = `${w} ${h}`;
  if (!p.frames.has(key)) p.frames.set(key, moulding(w, h));
  const frame = new THREE.Mesh(p.frames.get(key), p.gilt);
  frame.castShadow = frame.receiveShadow = true;
  frame.userData.static = true;
  group.add(frame, beads(w, h, 0.0245, 0.108, 0.0065, 0.019, p.dark), beads(w, h, 0.07, 0.137, 0.008, 0.03, p.gilt), beads(w, h, 0.126, 0.118, 0.005, 0.014, p.dark));
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const rosette = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 10), p.gilt);
      rosette.scale.set(1, 1, 0.55);
      rosette.position.set(sx * (w / 2 + 0.07), sy * (h / 2 + 0.07), 0.132);
      group.add(rosette);
    }
  }
  const material = textured({ map: p.blank });
  material.roughness = 0.46;
  material.emissive.set(0xffffff);
  material.emissiveMap = p.blank;
  material.emissiveIntensity = lamp ? 0.16 : 0.07; // lit from above
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  canvas.position.z = 0.097;
  canvas.receiveShadow = true;
  group.add(canvas);
  if (lamp) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, w * 0.42, 16), p.brass);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, h / 2 + 0.22, 0.2);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 0.006, 0.022), p.lamp);
    glow.position.set(0, h / 2 + 0.196, 0.2);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 8), p.brass);
    arm.rotation.x = Math.PI / 2 - 0.35;
    arm.position.set(0, h / 2 + 0.19, 0.11);
    group.add(bar, glow, arm);
  }
  group.userData.show = (texture) => { material.map = material.emissiveMap = texture; };
  group.userData.drop = () => {
    group.traverse((m) => {
      if (!m.isMesh) return;
      if (m.isInstancedMesh) m.dispose();
      if (m !== frame) m.geometry.dispose(); // the moulding is shared
    });
    material.dispose();
  };
  return group;
}
