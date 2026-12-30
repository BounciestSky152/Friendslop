// Glow: draw the scene into a high-range buffer, bleed whatever is brighter than
// white into its surroundings, then put it on screen.
import * as THREE from '../vendor/three.module.js';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const shader = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({
  vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra,
});

// Four taps around the pixel: a cheap blur on the way down.
const TAPS = `
  uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
  vec3 taps(float spread) {
    vec2 o = texel * spread;
    return 0.25 * (texture2D(map, vUv + vec2(-o.x, -o.y)).rgb + texture2D(map, vUv + vec2(o.x, -o.y)).rgb
      + texture2D(map, vUv + vec2(-o.x, o.y)).rgb + texture2D(map, vUv + vec2(o.x, o.y)).rgb);
  }`;

export class Bloom {
  // Needs to draw into buffers brighter than white.
  static supported(renderer) {
    return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  }

  constructor(renderer, { strength = 0.85, levels = 3 } = {}) {
    this.renderer = renderer;
    this.levels = levels;
    this.size = new THREE.Vector2();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    const texel = () => ({ value: new THREE.Vector2() });
    this.bright = shader(`${TAPS}
      void main() {
        vec3 c = min(taps(1.0), vec3(6.0));
        if (isnan(c.r + c.g + c.b)) c = vec3(0.0); // one bad pixel must not spread
        float peak = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(1.05, 1.9, peak), 1.0);
      }`, { map: { value: null }, texel: texel() });
    this.down = shader(`${TAPS} void main() { gl_FragColor = vec4(taps(1.0), 1.0); }`, { map: { value: null }, texel: texel() });
    this.up = shader(`${TAPS} void main() { gl_FragColor = vec4(taps(0.75), 1.0); }`, { map: { value: null }, texel: texel() },
      { blending: THREE.AdditiveBlending, transparent: true });
    this.final = shader(`
      uniform sampler2D base; uniform sampler2D halo; uniform float strength; varying vec2 vUv;
      void main() {
        gl_FragColor = vec4(texture2D(base, vUv).rgb + texture2D(halo, vUv).rgb * strength, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, { base: { value: null }, halo: { value: null }, strength: { value: strength / levels } });
    this.targets = null;
  }

  resize() {
    this.renderer.getDrawingBufferSize(this.size);
    const w = this.size.x;
    const h = this.size.y;
    if (this.targets && this.width === w && this.height === h) return;
    this.dispose();
    this.width = w;
    this.height = h;
    const make = (width, height, extra) => new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
      type: THREE.HalfFloatType, depthBuffer: false, ...extra,
    });
    this.targets = {
      scene: make(w, h, { samples: 4, depthBuffer: true }),
      mips: Array.from({ length: this.levels }, (_, i) => make(w >> (i + 1), h >> (i + 1))),
    };
  }

  pass(material, target, from) {
    if (from) {
      material.uniforms.map.value = from.texture;
      material.uniforms.texel.value.set(1 / from.width, 1 / from.height);
    }
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }

  // The glow around whatever in `full` is brighter than white.
  halo(full) {
    const r = this.renderer;
    this.resize();
    const { mips } = this.targets;
    this.pass(this.bright, mips[0], full);
    for (let i = 1; i < mips.length; i++) this.pass(this.down, mips[i], mips[i - 1]);
    r.autoClear = false;
    for (let i = mips.length - 1; i > 0; i--) this.pass(this.up, mips[i - 1], mips[i]);
    r.autoClear = true;
    return mips[0].texture;
  }

  render(scene, camera) {
    const r = this.renderer;
    this.resize();
    const full = this.targets.scene;
    r.setRenderTarget(full);
    r.render(scene, camera);
    this.final.uniforms.halo.value = this.halo(full);
    this.final.uniforms.base.value = full.texture;
    this.pass(this.final, null);
  }

  dispose() {
    if (!this.targets) return;
    this.targets.scene.dispose();
    this.targets.mips.forEach((t) => t.dispose());
    this.targets = null;
  }
}
