// Lighting for the "ultra" graphics: something for shiny things to reflect,
// lamps that cast soft shadows, and the mirror in a polished floor.
import * as THREE from '../../vendor/three.module.js';

// A warm room to be reflected: lamp shades overhead, a cool window, dim walls.
export function environment(renderer, theme) {
  const scene = new THREE.Scene();
  const flat = (color, power, side = THREE.DoubleSide) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side });
  const room = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), flat(theme.wall ?? 0x5a4a78, 0.16, THREE.BackSide));
  room.position.y = 2.6;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), flat(theme.wainscot ?? 0x4a3020, 0.22));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.3;
  scene.add(room, floor);
  const panel = (w, h, color, power, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(color, power));
    m.position.set(x, y, z);
    m.lookAt(0, 1.2, 0);
    scene.add(m);
  };
  theme.lamps.slice(0, 6).forEach(([, , , color], i) => {
    const a = (i / 6) * Math.PI * 2;
    panel(0.9, 0.9, color, 7, Math.cos(a) * 3.4, 4.8, Math.sin(a) * 3.4);
  });
  panel(2.6, 1.8, 0x7d9bff, 1.3, -5.9, 2.2, 0.8);
  panel(1.4, 2.4, 0xffc890, 0.7, 5.9, 1.6, -1.4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return target;
}

// Cartoon lamps come in candy colours; real bulbs are closer to warm white.
const BULB = new THREE.Color(0xffedd6);
export const bulb = (color) => new THREE.Color(color).lerp(BULB, 0.55);

// One downlight under every lamp. The building never moves, so their shadows
// are drawn once; people's shadows are traced live (see materials.js).
export function downlights(lamps) {
  return lamps.map(([x, y, z, color, power]) => {
    const light = new THREE.SpotLight(bulb(color), power * 2.6, 13, 1.34, 0.9, 1.5);
    light.position.set(x, y + 0.45, z);
    light.target.position.set(x, 0, z);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.radius = 5;
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.03;
    Object.assign(light.shadow.camera, { near: 0.35, far: 10 });
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    return light;
  });
}

// The scene seen from under the floor, for polished surfaces to show.
export class Mirror {
  constructor() {
    this.camera = new THREE.PerspectiveCamera();
    this.matrix = new THREE.Matrix4();
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
  }

  resize(width, height) {
    const w = Math.max(4, Math.round(width / 2));
    const h = Math.max(4, Math.round(height / 2));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
  }

  // The floor is the plane y = 0.
  render(renderer, scene, camera) {
    if (camera.position.y <= 0.02) return false;
    const v = this.camera;
    const at = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    v.position.set(at.x, -at.y, at.z);
    v.up.set(up.x, -up.y, up.z);
    v.lookAt(at.x + ahead.x, -(at.y + ahead.y), at.z + ahead.z);
    v.near = camera.near;
    v.far = camera.far;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);

    // Bend the near plane onto the floor, so nothing below it shows.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.002).applyMatrix4(v.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = v.projectionMatrix.elements;
    const q = new THREE.Vector4(
      (Math.sign(clip.x) + p[8]) / p[0],
      (Math.sign(clip.y) + p[9]) / p[5],
      -1,
      (1 + p[10]) / p[14],
    );
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1;
    p[14] = clip.w;

    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, v);
    renderer.setRenderTarget(before);
    return true;
  }

  dispose() {
    this.target.dispose();
  }
}
