// The art style in one place: soft toon shading, ink outlines, contact shadows
// and glows. Everything is generated; there are no image files to load.
import * as THREE from '../vendor/three.module.js';

export const FONT = 'Fredoka, ui-rounded, "Trebuchet MS", sans-serif';

// Soft bands instead of hard cel steps. Plenty of texels with no filtering:
// it is read once per light for every pixel.
const RAMP = [106, 132, 180, 220, 244, 255];
const texels = Uint8Array.from({ length: 48 }, (_, i) => {
  const at = (i / 47) * (RAMP.length - 1);
  const lo = Math.floor(at);
  return Math.round(RAMP[lo] + (RAMP[Math.min(lo + 1, RAMP.length - 1)] - RAMP[lo]) * (at - lo));
});
const gradient = new THREE.DataTexture(texels, texels.length, 1, THREE.RedFormat);
gradient.magFilter = gradient.minFilter = THREE.NearestFilter;
gradient.needsUpdate = true;

export const toon = (options = {}) => new THREE.MeshToonMaterial({ gradientMap: gradient, ...options });

const flatColors = new Map();
// One material per colour. `paint` marks it as safe to fold into vertex colours.
export function mat(color, extra) {
  if (extra) return toon({ color, ...extra });
  if (!flatColors.has(color)) {
    const m = toon({ color });
    m.userData.paint = true;
    flatColors.set(color, m);
  }
  return flatColors.get(color);
}

// Everything painted a solid colour shares these two, so a whole character
// can be a handful of draw calls.
export const PAINT = toon({ vertexColors: true });
// Characters get a cool rim of light around their silhouette, and a soft sheen
// from the key light that rounds them out.
export const PAINT_RIM = toon({ vertexColors: true });
PAINT_RIM.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    vec3 toEye = normalize(vViewPosition);
    float rim = pow(1.0 - saturate(dot(toEye, normal)), 2.4);
    outgoingLight += rim * (diffuseColor.rgb * 0.55 + vec3(0.05, 0.06, 0.11));
    #if NUM_DIR_LIGHTS > 0
      float sheen = pow(saturate(dot(normal, normalize(directionalLights[0].direction + toEye))), 22.0);
      outgoingLight += sheen * directionalLights[0].color * 0.04;
    #endif
    #include <opaque_fragment>`);
};
PAINT_RIM.customProgramCacheKey = () => 'paint-rim';

// ------------------------------------------------------------------ outlines
// An inverted hull: the back faces of a slightly larger copy, in dark ink.
function ink(thickness) {
  const material = new THREE.MeshBasicMaterial({ color: 0x1b1024, side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.thickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec3 outlineNormal;\nuniform float thickness;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
        // Stay readable at a distance without getting fat up close.
        float reach = clamp(-mvPosition.z * 0.22, 0.7, 2.0);
        mvPosition.xyz += normalize(normalMatrix * outlineNormal) * thickness * reach;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => 'ink';
  return material;
}
const INK = { thin: ink(0.009), bold: ink(0.014) };

// Outlines need one normal per corner, or boxes split apart at the edges.
function smoothNormals(geometry) {
  if (geometry.attributes.outlineNormal) return;
  const p = geometry.attributes.position;
  const n = geometry.attributes.normal;
  const sums = new Map();
  const keys = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
    keys.push(key);
    let s = sums.get(key);
    if (!s) sums.set(key, (s = new THREE.Vector3()));
    s.x += n.getX(i);
    s.y += n.getY(i);
    s.z += n.getZ(i);
  }
  const out = new Float32Array(p.count * 3);
  keys.forEach((key, i) => {
    const s = sums.get(key);
    const length = s.length() || 1;
    out.set([s.x / length, s.y / length, s.z / length], i * 3);
  });
  geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
}

export function outline(mesh, weight = 'thin', geometry = mesh.geometry) {
  smoothNormals(geometry);
  const line = new THREE.Mesh(geometry, INK[weight]);
  line.userData.keep = line.userData.outline = true;
  line.raycast = () => {};
  mesh.add(line);
  return mesh;
}

export const setOutlines = (scene, on) => scene.traverse((o) => { if (o.userData.outline) o.visible = on; });

// ------------------------------------------------------------------ textures
export function canvasTexture(w, h, draw, { repeat = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const radial = (stops) => canvasTexture(64, 64, (g) => {
  const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  g.fillStyle = fill;
  g.fillRect(0, 0, 64, 64);
}, { repeat: false });

let blob = null;
let halo = null;

// A soft dark disc to sit things on the ground.
export function shadowMaterial(opacity = 0.42) {
  blob ||= radial([[0, 'rgba(0,0,0,1)'], [0.55, 'rgba(0,0,0,0.65)'], [1, 'rgba(0,0,0,0)']]);
  return new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

const halos = new Map();
// A pool of light around a lamp: fake bloom that costs one sprite.
export function glow(color, size, opacity = 0.5) {
  halo ||= radial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]);
  const key = `${color}|${opacity}`;
  if (!halos.has(key)) {
    halos.set(key, new THREE.SpriteMaterial({ map: halo, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  }
  const sprite = new THREE.Sprite(halos.get(key));
  sprite.scale.setScalar(size);
  return sprite;
}
