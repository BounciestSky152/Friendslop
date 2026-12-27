// Photographic-looking surfaces drawn by the graphics card: colour, bumps and
// gloss for floors, walls and the outdoors. Every one repeats without a seam.
import * as THREE from '../../vendor/three.module.js';

const COMMON = `
  uniform vec3 uA, uB, uC;
  uniform int uPass;
  uniform float uTile, uStep;
  varying vec2 vUv;
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p, vec2 period) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 a = mod(i, period), b = mod(i + 1.0, period);
    return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
  }
  // Layered noise over a tile that wraps: 'freq' counts cells across it.
  float fbm(vec2 uv, vec2 freq, int octaves) {
    float sum = 0.0, weight = 0.5, total = 0.0;
    for (int i = 0; i < 6; i++) {
      if (i >= octaves) break;
      sum += weight * noise(uv * freq, freq);
      total += weight;
      freq *= 2.0;
      weight *= 0.5;
    }
    return sum / total;
  }
  float edge(float x, float w) { return smoothstep(0.0, w, x) * smoothstep(0.0, w, 1.0 - x); }`;

// Each one says, for a point on the tile: its colour, its height in metres and
// how rough it is.
const KINDS = {
  planks: `
    float x = uv.x * 14.0, board = mod(floor(x), 14.0);
    float shift = hash(vec2(board, 3.1));
    float y = (uv.y + shift) * 2.0, piece = mod(floor(y), 2.0);
    float id = hash(vec2(board, piece) + 7.7);
    vec2 at = vec2(fract(x), fract(y));
    float warp = fbm(vec2(uv.x, uv.y + shift), vec2(28.0, 5.0), 4);
    float grain = fbm(vec2(uv.x + warp * 0.03 + id * 0.37, uv.y + shift), vec2(150.0, 7.0), 4);
    float ring = 0.5 + 0.5 * sin((at.x * 3.0 + warp * 8.0 + id * 20.0) * 6.2831);
    vec3 wood = mix(uB, uA, clamp(0.6 + (grain - 0.5) * 1.35 + (ring - 0.5) * 0.24, 0.0, 1.0));
    wood *= 0.76 + 0.46 * id;
    float seam = edge(at.x, 0.02) * edge(at.y, 0.003);
    colour = wood * mix(0.18, 1.0, seam);
    height = seam * 0.0018 + grain * 0.00035;
    rough = mix(0.8, 0.17 + 0.22 * grain + 0.12 * fbm(uv, vec2(5.0), 3), seam);`,
  marble: `
    vec2 t = uv * 4.0, cell = mod(floor(t), 4.0), at = fract(t);
    float checker = mod(cell.x + cell.y, 2.0), id = hash(cell + 1.3);
    float warp = fbm(uv, vec2(9.0), 5);
    float vein = abs(sin((uv.x * 5.0 + uv.y * 3.0 + warp * 5.0 + id * 9.0) * 3.14159));
    vein = pow(1.0 - vein, 9.0) + 0.5 * pow(1.0 - abs(2.0 * fbm(uv, vec2(17.0), 5) - 1.0), 14.0);
    float cloud = fbm(uv, vec2(11.0), 5);
    vec3 stone = (checker > 0.5 ? uA : uB) * (0.72 + 0.6 * cloud);
    stone = mix(stone, uC, clamp(vein, 0.0, 1.0) * 0.55);
    float grout = edge(at.x, 0.008) * edge(at.y, 0.008);
    colour = mix(uB * 0.3, stone, grout);
    height = grout * 0.0012;
    rough = mix(0.85, 0.06 + 0.1 * cloud + 0.05 * fbm(uv, vec2(64.0), 3), grout);`,
  carpet: `
    vec2 p = uv * 2.0, q = fract(p) - 0.5, r = fract(p + 0.5) - 0.5;
    float fibre = noise(uv * 620.0, vec2(620.0));
    float tuft = fbm(uv, vec2(120.0), 3);
    float diamond = abs(pow(abs(q.x) * 2.6, 0.75) + pow(abs(q.y) * 2.6, 0.75) - 1.0);
    float lines = 1.0 - smoothstep(0.05, 0.09, diamond);
    float angle = floor((atan(r.y, r.x) + 3.14159) / 1.0472);
    vec2 petal = vec2(cos(angle * 1.0472 - 2.618), sin(angle * 1.0472 - 2.618)) * 0.085;
    float flower = 1.0 - smoothstep(0.028, 0.038, length(r - petal));
    float heart = 1.0 - smoothstep(0.045, 0.055, length(r));
    vec3 pile = uA * (0.8 + 0.4 * tuft);
    pile = mix(pile, uB * (0.8 + 0.4 * tuft), max(lines, flower));
    pile = mix(pile, uC, heart);
    colour = pile * (0.62 + 0.76 * fibre);
    height = fibre * 0.0022 + tuft * 0.0016 + lines * 0.0007;
    rough = 0.98;`,
  cobble: `
    vec2 t = uv * 7.0, cell = floor(t), at = fract(t);
    float near = 9.0, next = 9.0, id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 n = vec2(float(i), float(j)), who = mod(cell + n, 7.0);
      vec2 spot = n + 0.2 + 0.6 * vec2(hash(who), hash(who + 9.2));
      float d = length(spot - at);
      if (d < near) { next = near; near = d; id = hash(who + 4.4); }
      else if (d < next) next = d;
    }
    float stone = smoothstep(0.02, 0.16, next - near);
    float speck = fbm(uv, vec2(60.0), 4);
    colour = mix(uB * 0.35, mix(uB, uA, id) * (0.7 + 0.6 * speck), stone);
    height = stone * (0.016 * (1.0 - near * 0.7)) + speck * 0.003;
    rough = mix(0.95, 0.6 + 0.25 * speck, stone);`,
  stripes: `
    float x = uv.x * 4.0, at = fract(x);
    float band = step(at, 0.375), pin = edge(clamp((at - 0.47) / 0.05, 0.0, 1.0), 0.3);
    vec2 d = vec2(at - 0.75, fract(uv.y * 4.0 + 0.25) - 0.5);
    float motif = 1.0 - smoothstep(0.1, 0.13, abs(d.x) + abs(d.y));
    float paper = fbm(uv, vec2(220.0), 3), age = fbm(uv, vec2(6.0), 4);
    colour = mix(uA, uB, band);
    colour = mix(colour, uA * 1.18, pin);
    colour = mix(colour, uC, motif);
    colour *= 0.9 + 0.14 * paper + 0.1 * age;
    height = band * 0.0004 + motif * 0.0006 + paper * 0.0003;
    rough = mix(0.82, 0.45, max(motif, pin)) + 0.1 * paper;`,
  velvet: `
    vec2 p = uv * 4.0;
    float a = abs(fract(p.x + p.y) - 0.5), b = abs(fract(p.x - p.y) - 0.5);
    float lattice = 1.0 - smoothstep(0.015, 0.03, min(a, b));
    vec2 k = fract(p + 0.5) - 0.5;
    float stud = 1.0 - smoothstep(0.045, 0.06, length(k));
    float nap = fbm(uv, vec2(300.0), 3), crush = fbm(uv, vec2(7.0), 4);
    colour = uA * (0.55 + 0.6 * crush + 0.3 * nap);
    colour = mix(colour, uB, max(lattice * 0.8, stud));
    height = lattice * 0.001 + stud * 0.002 + nap * 0.0005;
    rough = mix(0.95, 0.3, max(lattice, stud));`,
  panels: `
    float x = uv.x * 4.0, board = mod(floor(x), 4.0), at = fract(x);
    float id = hash(vec2(board, 2.0));
    float warp = fbm(uv, vec2(12.0, 3.0), 4);
    float grain = fbm(vec2(uv.x + warp * 0.05 + id, uv.y), vec2(90.0, 4.0), 4);
    float seam = edge(at, 0.04);
    colour = mix(uB, uA, clamp(0.5 + (grain - 0.5) * 2.4, 0.0, 1.0)) * (0.82 + 0.36 * id) * mix(0.35, 1.0, seam);
    height = seam * 0.004 + grain * 0.0004;
    rough = 0.3 + 0.3 * grain;`,
  stone: `
    float row = mod(floor(uv.y * 4.0), 2.0);
    vec2 t = vec2(uv.x * 2.0 + row * 0.5, uv.y * 4.0), at = fract(t);
    float id = hash(mod(floor(t), vec2(2.0, 4.0)) + 3.3);
    float speck = fbm(uv, vec2(48.0), 5), pit = fbm(uv, vec2(150.0), 3);
    float joint = edge(at.x, 0.012) * edge(at.y, 0.025);
    colour = mix(uB * 0.7, uA * (0.82 + 0.2 * id + 0.24 * speck), joint);
    height = joint * 0.005 + speck * 0.0025 + pit * 0.001;
    rough = 0.72 + 0.2 * pit;`,
  plaster: `
    float lump = fbm(uv, vec2(12.0), 5), grit = fbm(uv, vec2(180.0), 3);
    colour = uA * (0.9 + 0.12 * lump + 0.08 * grit);
    height = lump * 0.002 + grit * 0.0007;
    rough = 0.93;`,
  grass: `
    float patch_ = fbm(uv, vec2(10.0), 4);
    float blade = fbm(uv + patch_ * 0.02, vec2(260.0, 90.0), 3), tip = fbm(uv, vec2(420.0), 2);
    colour = mix(uB, uA, clamp(patch_ * 1.6 - 0.3 + (blade - 0.5), 0.0, 1.0)) * (0.4 + 1.3 * blade * tip);
    height = blade * 0.012 + tip * 0.004;
    rough = 0.86;`,
  water: `
    float swell = fbm(uv, vec2(6.0), 5), chop = fbm(uv + swell * 0.08, vec2(23.0), 4);
    colour = mix(uB, uA, swell);
    height = swell * 0.09 + chop * 0.02;
    rough = 0.05 + 0.08 * chop;`,
  pile: `
    float fibre = noise(uv * 400.0, vec2(400.0)), tuft = fbm(uv, vec2(80.0), 3);
    colour = vec3(0.7 + 0.6 * fibre);
    height = fibre * 0.003 + tuft * 0.002;
    rough = 0.98;`,
};

const fragment = (kind) => `
  ${COMMON}
  void surface(vec2 uv, out vec3 colour, out float height, out float rough) {${KINDS[kind]}
  }
  void main() {
    vec3 colour;
    float height, rough;
    if (uPass == 1) { // bumps: compare the heights either side
      float l, r, d, u, skip;
      surface(vUv - vec2(uStep, 0.0), colour, l, skip);
      surface(vUv + vec2(uStep, 0.0), colour, r, skip);
      surface(vUv - vec2(0.0, uStep), colour, d, skip);
      surface(vUv + vec2(0.0, uStep), colour, u, skip);
      vec3 n = normalize(vec3(-(r - l) / (2.0 * uStep * uTile), -(u - d) / (2.0 * uStep * uTile), 1.0));
      gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
      return;
    }
    surface(vUv, colour, height, rough);
    gl_FragColor = vec4(uPass == 0 ? colour : vec3(rough), 1.0);
  }`;

export class Painter {
  constructor(renderer, size = 1024) {
    this.renderer = renderer;
    this.size = size;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.done = new Map();
    this.shaders = new Map();
  }

  // { map, normalMap, roughnessMap } for one kind of surface in three colours,
  // `tile` metres to a repeat.
  paint(kind, [a, b = a, c = a], tile) {
    const key = `${kind} ${a.getHexString()} ${b.getHexString()} ${c.getHexString()} ${tile}`;
    if (this.done.has(key)) return this.done.get(key);
    if (!this.shaders.has(kind)) {
      this.shaders.set(kind, new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: fragment(kind),
        uniforms: { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uPass: { value: 0 }, uTile: { value: 1 }, uStep: { value: 1 } },
        depthTest: false,
        depthWrite: false,
      }));
    }
    const material = this.shaders.get(kind);
    const u = material.uniforms;
    u.uA.value.copy(a);
    u.uB.value.copy(b);
    u.uC.value.copy(c);
    u.uTile.value = tile;
    u.uStep.value = 1 / this.size;
    this.quad.material = material;
    const before = this.renderer.getRenderTarget();
    const targets = [0, 1, 2].map((pass) => {
      const target = new THREE.WebGLRenderTarget(this.size, this.size, {
        depthBuffer: false,
        colorSpace: pass === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        anisotropy: 8,
      });
      u.uPass.value = pass;
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.quad, this.camera);
      return target;
    });
    this.renderer.setRenderTarget(before);
    const [map, normalMap, roughnessMap] = targets.map((t) => t.texture);
    const set = { map, normalMap, roughnessMap, targets };
    this.done.set(key, set);
    return set;
  }

  dispose() {
    for (const { targets } of this.done.values()) targets.forEach((t) => t.dispose());
    this.done.clear();
  }
}
