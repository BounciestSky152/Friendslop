// Physically based materials for the "ultra" graphics. Fine detail is worked
// out per pixel from where the point is, so there are no image files to load.
import * as THREE from '../../vendor/three.module.js';
import { SURFACES } from './surfaces.js';

export const MAX_CAPSULES = 16;
export const FUR_LAYERS = 16;

// Uniforms every realistic material shares, filled in once per frame.
export const shared = {
  uCapA: { value: Array.from({ length: MAX_CAPSULES }, () => new THREE.Vector4()) },
  uCapB: { value: Array.from({ length: MAX_CAPSULES }, () => new THREE.Vector4()) },
  uCaps: { value: 0 },
  uMirror: { value: null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorOn: { value: 0 },
};

const NOISE = `
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;

// For each kind of surface: a colour multiplier, a bump height in metres and a
// change in roughness. Detail fades out once it is smaller than a pixel.
const GRAIN = `
  float seen(vec3 p, float size) { return 1.0 - smoothstep(0.3, 1.1, length(fwidth(p)) / size); }
  vec3 grainOf(int kind, vec3 p) {
    if (kind == 1) { // skin: pores and mottling
      float n = vnoise(p * 260.0), m = vnoise(p * 24.0);
      return vec3(0.93 + 0.14 * m, (n - 0.5) * 0.0005 * seen(p, 0.004), (n - 0.5) * 0.16);
    }
    if (kind == 2) { // fur under the strands
      float n = vnoise(p * 180.0), m = vnoise(p * 34.0);
      return vec3(0.6 + 0.45 * n + 0.35 * m, (n - 0.5) * 0.0025 * seen(p, 0.0055), 0.0);
    }
    if (kind == 3) { // cloth: a weave and a slight slub
      float s = 0.0035, fade = seen(p, s);
      float weave = sin(p.x * 1800.0) * sin(p.y * 1800.0) + sin(p.z * 1800.0) * sin(p.y * 1800.0);
      float slub = vnoise(vec3(p.x * 40.0, p.y * 160.0, p.z * 40.0)), fold = vnoise(p * vec3(11.0, 5.0, 11.0)), crease = vnoise(p * vec3(26.0, 12.0, 26.0));
      return vec3(0.82 + 0.14 * slub + 0.2 * fold + 0.07 * weave * fade, weave * 0.00022 * fade + (fold - 0.5) * 0.013 + (crease - 0.5) * 0.0045, 0.0);
    }
    if (kind == 4) { // wood: grain and growth rings
      float n = vnoise(vec3(p.x * 6.0, p.y * 55.0, p.z * 55.0));
      float ring = sin((p.y + p.z) * 140.0 + n * 14.0);
      return vec3(0.72 + 0.5 * n + 0.1 * ring * seen(p, 0.02), n * 0.0005, (n - 0.5) * 0.3);
    }
    if (kind == 5) { // metal: smudged polish
      float n = vnoise(p * 22.0), m = vnoise(p * 190.0);
      return vec3(0.94 + 0.12 * n, (m - 0.5) * 0.00012, (n - 0.5) * 0.24);
    }
    if (kind == 6) return vec3(0.98 + 0.04 * vnoise(p * 30.0), 0.0, (vnoise(p * 18.0) - 0.5) * 0.1);
    if (kind == 8) { // hair: streaks
      float n = vnoise(vec3(p.x * 420.0, p.y * 30.0, p.z * 420.0)), m = vnoise(p * 45.0);
      return vec3(0.6 + 0.6 * n + 0.2 * m, (n - 0.5) * 0.0016 * seen(p, 0.0025), (n - 0.5) * 0.35);
    }
    if (kind == 9) { // leather: creased cells
      float n = vnoise(p * 150.0), m = vnoise(p * 30.0);
      return vec3(0.9 + 0.2 * m, (n - 0.5) * 0.0009 * seen(p, 0.0065) + (m - 0.5) * 0.0016, (n - 0.5) * 0.2);
    }
    if (kind == 10) { // food: lumpy and glistening in places
      float n = vnoise(p * 45.0), m = vnoise(p * 170.0);
      return vec3(0.78 + 0.34 * n + 0.1 * m, (n - 0.5) * 0.0035 + (m - 0.5) * 0.0007, (m - 0.5) * 0.45);
    }
    if (kind == 11) { float n = vnoise(p * 32.0); return vec3(0.6 + 0.8 * n, (n - 0.5) * 0.006, 0.0); }
    if (kind == 12) { // stone
      float n = vnoise(p * 9.0), m = vnoise(p * 110.0);
      return vec3(0.78 + 0.3 * n + 0.14 * m, (m - 0.5) * 0.0014 * seen(p, 0.009), (m - 0.5) * 0.2);
    }
    if (kind == 13) { // tailored cloth: just the weave
      float weave = sin(p.x * 2100.0) * sin(p.y * 2100.0) + sin(p.z * 2100.0) * sin(p.y * 2100.0);
      float fade = seen(p, 0.003);
      return vec3(0.96 + 0.08 * vnoise(p * 60.0) + 0.05 * weave * fade, weave * 0.00016 * fade, 0.0);
    }
    if (kind == 7) return vec3(1.0, 0.0, 0.0);
    float n = vnoise(p * 7.0), m = vnoise(p * 90.0);
    return vec3(0.95 + 0.06 * n + 0.04 * m, (m - 0.5) * 0.0003 * seen(p, 0.011), (n - 0.5) * 0.18);
  }
  // Bend the normal by a height field, using how both change across the pixel.
  vec3 bumped(vec3 at, vec3 n, float height) {
    vec3 sx = dFdx(at), sy = dFdy(at);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
    vec3 m = abs(det) * n - grad;
    return dot(m, m) > 1e-24 ? normalize(m) : n; // flat slivers have no slope
  }`;

// Ray traced soft shadows: a ray from this pixel to the lamp is tested against
// a capsule standing in for each character. The penumbra widens with distance.
const CAPSULES = `
  uniform vec4 uCapA[${MAX_CAPSULES}];
  uniform vec4 uCapB[${MAX_CAPSULES}];
  uniform int uCaps;
  float tracedShadow(vec3 p, vec3 lamp) {
    vec3 rd = lamp - p;
    float reach = length(rd);
    rd /= reach;
    float light = 1.0;
    for (int i = 0; i < ${MAX_CAPSULES}; i++) {
      if (i >= uCaps) break;
      vec3 a = uCapA[i].xyz, ba = uCapB[i].xyz - a, oa = p - a;
      float radius = uCapA[i].w;
      float baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa);
      float s = clamp((baoa - rdoa * bard) / max(baba - bard * bard, 1e-5), 0.0, 1.0);
      float t = clamp(dot(a + ba * s - p, rd), 0.0, reach);
      vec3 q = p + rd * t;
      vec3 c = a + ba * clamp(dot(q - a, ba) / baba, 0.0, 1.0);
      float miss = length(q - c) - radius;
      float soft = 0.035 + 0.16 * t;
      light *= mix(1.0, smoothstep(-soft, soft, miss), 0.9);
    }
    return light;
  }`;

const spotChunk = () => THREE.ShaderChunk.lights_fragment_begin.replace(
  'getSpotLightInfo( spotLight, geometryPosition, directLight );',
  'getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.color *= tracedShadow( geometryPosition, spotLight.position );',
);

// Teach a standard material the extras. `attribute`: what each corner is made
// of comes with the geometry, otherwise `surface` says it for the whole mesh.
// `grain`: procedural detail. `shadows`: traced character shadows.
// `mirror`: a glossy floor's reflections.
export function teach(material, { attribute = false, surface = null, grain = true, shadows = false, mirror = 0 }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uSurface: { value: surface || new THREE.Vector4() }, uGloss: { value: mirror } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${attribute ? 'attribute vec4 surface;' : 'uniform vec4 uSurface;'}
        varying vec4 vSurface;
        varying vec3 vGrain;
        ${mirror ? 'uniform mat4 uMirrorMatrix; varying vec4 vMirror;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurface = ${attribute ? 'surface' : 'uSurface'};
        vGrain = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        ${mirror ? 'vMirror = uMirrorMatrix * modelMatrix * vec4(transformed, 1.0);' : ''}`);
    let fragment = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vSurface;
        varying vec3 vGrain;
        ${NOISE}
        ${grain ? GRAIN : ''}
        ${shadows ? CAPSULES : ''}
        ${mirror ? 'uniform sampler2D uMirror; uniform float uMirrorOn; uniform float uGloss; varying vec4 vMirror;' : ''}`);
    if (grain) {
      fragment = fragment
        .replace('#include <color_fragment>', `#include <color_fragment>
          int kind = int(vSurface.z + 0.5);
          vec3 grain = grainOf(kind, vGrain);
          diffuseColor.rgb *= grain.x;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(vSurface.x + grain.z, 0.025, 1.0);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          metalnessFactor = vSurface.y;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = bumped(-vViewPosition, normal, grain.y);`)
        .replace('#include <opaque_fragment>', `
          float edge = pow(1.0 - saturate(dot(geometryViewDir, normal)), 3.0);
          // Fibres catch the light at grazing angles; skin glows warm from within.
          if (kind == 3 || kind == 2 || kind == 8) outgoingLight += outgoingLight * edge * 1.1;
          if (kind == 13) outgoingLight += outgoingLight * edge * 0.5;
          if (kind == 1) outgoingLight += diffuseColor.rgb * vec3(0.07, 0.018, 0.008) * (0.6 + edge * 2.0);
          #include <opaque_fragment>`);
    }
    if (shadows) fragment = fragment.replace('#include <lights_fragment_begin>', spotChunk());
    if (mirror) {
      fragment = fragment.replace('#include <opaque_fragment>', `
        if (uMirrorOn > 0.5) {
          vec2 at = vMirror.xy / vMirror.w + (normal.xy - nonPerturbedNormal.xy) * 0.035;
          vec3 seenThere = textureLod(uMirror, at, roughnessFactor * 7.0).rgb;
          float fresnel = 0.035 + 0.965 * pow(1.0 - saturate(dot(geometryViewDir, nonPerturbedNormal)), 4.0);
          float gloss = 1.0 - smoothstep(0.15, 0.75, roughnessFactor);
          outgoingLight += seenThere * fresnel * gloss * uGloss;
        }
        #include <opaque_fragment>`);
    }
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `ultra ${attribute}${grain}${shadows}${mirror > 0}`;
  return material;
}

const vec4 = (name) => new THREE.Vector4(...SURFACES[name]);
const cache = new Map();
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// Merged meshes: colour and surface come per corner. Scenery also catches the
// characters' traced shadows.
export const painted = (scenery) => once(`painted ${scenery}`, () => teach(
  new THREE.MeshStandardMaterial({ vertexColors: true }), { attribute: true, shadows: scenery },
));

// A mesh of one colour.
export const solid = (color, name, { flat = false, side = THREE.FrontSide } = {}) => once(`solid ${color.getHexString()} ${name} ${flat} ${side}`, () => teach(
  new THREE.MeshStandardMaterial({ color, flatShading: flat, side }), { surface: vec4(name) },
));

// A textured floor, wall or rug. `gloss` turns on floor reflections.
export function textured({ map, normalMap = null, roughnessMap = null, color = 0xffffff, vertexColors = false, gloss = 0, shadows = true, normalScale = 1 }) {
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, color, vertexColors, roughness: roughnessMap ? 1 : 0.9, metalness: 0 });
  material.normalScale.setScalar(normalScale);
  return teach(material, { grain: false, shadows, mirror: gloss });
}

// Fur: the same mesh drawn in thin layers further and further out, each keeping
// only the strands that reach that far.
function furMaterial(color, surface) {
  const attribute = !surface;
  const material = new THREE.MeshStandardMaterial({ color, vertexColors: attribute, roughness: 0.9, alphaToCoverage: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSurface = { value: surface || new THREE.Vector4() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${attribute ? 'attribute vec4 surface;' : 'uniform vec4 uSurface;'}
        varying float vLayer;
        varying float vLength;
        varying vec3 vGrain;`)
      .replace('#include <project_vertex>', `
        float layer = (float(gl_InstanceID) + 1.0) / ${FUR_LAYERS}.0;
        float length_ = ${attribute ? 'surface' : 'uSurface'}.w;
        vLayer = layer;
        vLength = length_;
        vGrain = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += normalize(normalMatrix * objectNormal) * length_ * layer;
        mvPosition.xyz += (viewMatrix * vec4(0.0, -length_ * layer * layer * 0.55, 0.0, 0.0)).xyz; // droop
        gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vLayer;
        varying float vLength;
        varying vec3 vGrain;
        ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vLength < 0.004) discard;
        vec3 cells = vGrain * 330.0;
        vec3 cell = floor(cells);
        vec3 off = fract(cells) - 0.5;
        float reach = 0.3 + 0.7 * hash13(cell);
        if (vLayer > reach) discard;
        float width = 0.6 * (1.0 - vLayer / reach) + 0.07;
        float cover = 1.0 - smoothstep(width * 0.7, width, dot(off, off));
        if (cover < 0.05) discard;
        diffuseColor.a = cover;
        // Dark at the root, pale at the tip, and no two strands quite alike.
        diffuseColor.rgb *= mix(0.45, 1.45, vLayer) * (0.75 + 0.5 * hash13(cell + 11.0));`);
  };
  material.customProgramCacheKey = () => `ultra fur ${attribute}`;
  return material;
}

export const fur = (color, name) => once(`fur ${color?.getHexString?.()} ${name}`, () => furMaterial(color || new THREE.Color(1, 1, 1), name ? vec4(name) : null));
