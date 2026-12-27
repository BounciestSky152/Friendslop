// Turns the realistic scene into the final picture: contact shading where
// things meet, glow from lamps, then a filmic grade.
import * as THREE from '../../vendor/three.module.js';
import { Bloom, shader } from '../post.js';

// How much of the sky each pixel can see, worked out from the depth buffer.
const AMBIENT = `
  uniform sampler2D tDepth;
  uniform mat4 uProjection, uInverse;
  varying vec2 vUv;
  vec3 at(vec2 uv) {
    vec4 p = uInverse * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  void main() {
    vec3 p = at(vUv);
    vec3 across = cross(dFdx(p), dFdy(p));
    if (p.z < -45.0 || dot(across, across) < 1e-20) { gl_FragColor = vec4(1.0); return; }
    vec3 n = normalize(across);
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
    const float radius = 0.55;
    vec2 reach = min(vec2(0.12), radius * 0.5 * vec2(uProjection[0][0], uProjection[1][1]) / -p.z);
    float hidden = 0.0;
    for (int i = 0; i < 16; i++) {
      float t = (float(i) + 0.5) / 16.0;
      float a = turn + float(i) * 2.39996;
      vec3 v = at(vUv + vec2(cos(a), sin(a)) * reach * sqrt(t)) - p;
      float d2 = dot(v, v);
      float near = max(radius * radius - d2, 0.0) / (radius * radius);
      hidden += near * near * near * max((dot(v, n) - 0.012) / (d2 + 0.015), 0.0);
    }
    gl_FragColor = vec4(vec3(clamp(1.0 - hidden * 0.085, 0.0, 1.0)), 1.0);
  }`;

// Smooth away the sampling noise without bleeding across edges.
const SMOOTH = `
  uniform sampler2D tAmbient, tDepth;
  uniform vec2 uTexel;
  uniform mat4 uInverse;
  varying vec2 vUv;
  float depthAt(vec2 uv) {
    vec4 p = uInverse * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
    return p.z / p.w;
  }
  void main() {
    float z = depthAt(vUv), sum = 0.0, total = 0.0;
    for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) {
      vec2 uv = vUv + (vec2(float(x), float(y)) + 0.5) * uTexel;
      float w = max(0.001, 1.0 - abs(depthAt(uv) - z) * 4.0);
      sum += texture2D(tAmbient, uv).r * w;
      total += w;
    }
    gl_FragColor = vec4(vec3(sum / total), 1.0);
  }`;

const GRADE = `
  uniform sampler2D tColor, tAmbient, tHalo;
  uniform vec2 uTexel;
  uniform float uTime;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 colour = texture2D(tColor, vUv).rgb;
    if (isnan(colour.r + colour.g + colour.b)) colour = vec3(0.0);
    // Crisp up fine detail a little.
    vec3 around = 0.25 * (texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb
      + texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb);
    colour = max(colour + clamp(colour - around, -0.15, 0.15) * 0.45, 0.0);
    float open = texture2D(tAmbient, vUv).r;
    colour *= mix(1.0, open, 0.9 * (1.0 - smoothstep(1.0, 3.0, max(colour.r, max(colour.g, colour.b)))));
    colour += texture2D(tHalo, vUv).rgb * 0.14;
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 c = gl_FragColor.rgb;
    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(grey), c, 1.06);                       // a touch richer
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);          // and punchier
    vec2 d = vUv - 0.5;
    c *= 1.0 - 0.42 * pow(dot(d, d) * 2.0, 1.6);        // lens falloff
    c += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.02; // film grain
    gl_FragColor = vec4(c, 1.0);
  }`;

export class Pipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.bloom = new Bloom(renderer, { strength: 1, levels: 5 });
    this.size = new THREE.Vector2();
    this.ambient = shader(AMBIENT, { tDepth: { value: null }, uProjection: { value: new THREE.Matrix4() }, uInverse: { value: new THREE.Matrix4() } });
    this.smooth = shader(SMOOTH, { tAmbient: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uInverse: { value: new THREE.Matrix4() } });
    this.grade = shader(GRADE, { tColor: { value: null }, tAmbient: { value: null }, tHalo: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 } });
    this.targets = null;
  }

  resize() {
    this.renderer.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (this.targets && this.width === w && this.height === h) return;
    this.disposeTargets();
    this.width = w;
    this.height = h;
    const full = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    full.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const half = () => new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), { depthBuffer: false });
    this.targets = { full, ambient: half(), smoothed: half() };
  }

  render(scene, camera, time) {
    const r = this.renderer;
    this.resize();
    const { full, ambient, smoothed } = this.targets;
    r.setRenderTarget(full);
    r.render(scene, camera);

    const a = this.ambient.uniforms;
    a.tDepth.value = full.depthTexture;
    a.uProjection.value.copy(camera.projectionMatrix);
    a.uInverse.value.copy(camera.projectionMatrixInverse);
    this.bloom.pass(this.ambient, ambient);
    const s = this.smooth.uniforms;
    s.tAmbient.value = ambient.texture;
    s.tDepth.value = full.depthTexture;
    s.uTexel.value.set(1 / ambient.width, 1 / ambient.height);
    s.uInverse.value.copy(camera.projectionMatrixInverse);
    this.bloom.pass(this.smooth, smoothed);

    const g = this.grade.uniforms;
    g.tHalo.value = this.bloom.halo(full);
    g.tColor.value = full.texture;
    g.tAmbient.value = smoothed.texture;
    g.uTexel.value.set(1 / full.width, 1 / full.height);
    g.uTime.value = time % 61;
    this.bloom.pass(this.grade, null);
  }

  disposeTargets() {
    if (!this.targets) return;
    this.targets.full.depthTexture.dispose();
    Object.values(this.targets).forEach((t) => t.dispose());
    this.targets = null;
  }

  dispose() {
    this.disposeTargets();
    this.bloom.dispose();
  }
}
