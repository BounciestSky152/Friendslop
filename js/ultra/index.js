// The "ultra" graphics: everything the game built for the cartoon look is
// re-dressed in physically based materials and lit like a film set. Switching
// back undoes it all.
import * as THREE from '../../vendor/three.module.js';
import { Bloom } from '../post.js';
import { painted, solid, textured, fur, shared, MAX_CAPSULES, FUR_LAYERS } from './materials.js';
import { Painter } from './textures.js';
import { environment, downlights, bulb, Mirror } from './lights.js';
import { Pipeline } from './pipeline.js';
import { SURFACES, surfaceFor } from './surfaces.js';
import { loadPerson, makePerson } from './people.js';
import { Studio, framed, sitter } from './portraits.js';
import { realItem, salver } from './items.js';
import { realPlant } from './garden.js';
import { realGadget } from './gizmos.js';

const GOLD = new THREE.Color(0xd9a93c);
const WHITE = new THREE.Color(0xffffff);

export class Ultra {
  static supported(renderer) {
    return Bloom.supported(renderer);
  }

  constructor(renderer, { textureSize = 1024 } = {}) {
    this.renderer = renderer;
    this.pipeline = new Pipeline(renderer);
    this.painter = new Painter(renderer, textureSize);
    this.mirror = new Mirror();
    this.view = null;
    this.spots = [];
    this.undo = [];
    this.seen = new WeakSet();
    this.visit = 0; // which enter() a late-loading model belongs to
    this.buffer = new THREE.Vector2();
    this.a = new THREE.Vector3();
  }

  // `view` is what the scene builder returned ({ scene, lights }), `theme` the venue's.
  enter(view, theme) {
    if (this.view === view) return;
    this.leave();
    this.view = view;
    const r = this.renderer;
    this.was = { toneMapping: r.toneMapping, exposure: r.toneMappingExposure };
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = theme.exposure ?? 1.05;
    this.env = environment(r, theme);
    view.scene.environment = this.env.texture;
    view.scene.environmentIntensity = 0.65;
    // The cartoon lights step back to being fill; the new downlights lead.
    for (const light of view.lights) {
      const share = light.isPointLight ? 0.55 : light.isHemisphereLight ? 0.5 : 0.7;
      light.userData.cartoon = light.userData.power;
      light.userData.power *= share;
      light.intensity *= share;
      if (light.isPointLight) {
        const candy = light.color.clone();
        light.color.copy(bulb(candy));
        this.undo.push(() => light.color.copy(candy));
      }
    }
    this.spots = downlights(theme.lamps);
    for (const spot of this.spots) {
      spot.userData.power = spot.intensity;
      view.lights.push(spot); // so power cuts dim them too
      view.scene.add(spot, spot.target);
    }
    this.studio = new Studio(r);
    this.small = new Set(); // detail too fine to show in the floor's reflections
    this.gloss = [];
    this.water = null;
    this.stale = true; // the downlights' shadows still have to be drawn
  }

  leave() {
    if (!this.view) return;
    this.visit++;
    for (let i = this.undo.length - 1; i >= 0; i--) this.undo[i]();
    this.undo = [];
    this.seen = new WeakSet();
    const { scene, lights } = this.view;
    scene.environment = null;
    for (const spot of this.spots) {
      lights.splice(lights.indexOf(spot), 1);
      scene.remove(spot, spot.target);
      spot.dispose();
    }
    this.spots = [];
    for (const light of lights) {
      if (light.userData.cartoon === undefined) continue;
      light.intensity *= light.userData.cartoon / (light.userData.power || 1);
      light.userData.power = light.userData.cartoon;
      delete light.userData.cartoon;
    }
    this.env.dispose();
    this.studio.dispose();
    this.pipeline.dispose();
    this.painter.dispose();
    shared.uCaps.value = shared.uMirrorOn.value = 0;
    this.renderer.toneMapping = this.was.toneMapping;
    this.renderer.toneMappingExposure = this.was.exposure;
    this.view = null;
  }

  // Change one property, remembering how to put it back.
  set(object, key, value) {
    const before = object[key];
    object[key] = value;
    this.undo.push(() => { object[key] = before; });
  }

  // Swap a cartoon person for a real one once their model has arrived.
  realize(o) {
    const { id, kind } = o.userData.person;
    const visit = this.visit;
    loadPerson(id).then((template) => {
      if (visit !== this.visit || !o.parent) return;
      const person = makePerson(id, template, { kind });
      person.root.traverse((m) => this.seen.add(m)); // already realistic
      // What they were holding goes into the real hands.
      const props = o.userData.props || {};
      for (const [name, side] of [['net', 'R'], ['broom', 'R'], ['tray', 'L']]) {
        const prop = props[name];
        if (!prop) continue;
        const home = prop.parent;
        const at = prop.position.clone();
        const turned = prop.rotation.clone();
        person.grips[side].add(prop);
        prop.position.set(0, 0, 0);
        prop.rotation.set(0, 0, 0);
        this.undo.push(() => {
          home.add(prop);
          prop.position.copy(at);
          prop.rotation.copy(turned);
        });
        if (name === 'tray') { // proper silver and crystal
          for (const child of prop.children) this.set(child, 'visible', false);
          const served = salver();
          served.traverse((m) => this.seen.add(m));
          prop.add(served);
          this.undo.push(() => prop.remove(served));
        }
      }
      for (const child of o.children) if (!child.isSprite) this.set(child, 'visible', false);
      person.root.userData.realPerson = true;
      o.add(person.root);
      const cartoon = o.userData.animate;
      o.userData.animate = (dt, pose) => {
        cartoon(dt, pose);
        person.animate(dt, pose);
      };
      this.undo.push(() => {
        o.userData.animate = cartoon;
        o.remove(person.root);
      });
    }).catch((e) => console.warn('realistic person missing:', e.message));
  }

  // A detailed version of a piece of loot or food, in place of the cartoon one.
  swap(o) {
    const real = realItem(o.userData.item);
    if (!real) return;
    real.traverse((m) => this.seen.add(m));
    for (const child of o.children) if (!child.isSprite) this.set(child, 'visible', false);
    o.add(real);
    this.small.add(real);
    this.undo.push(() => {
      this.small.delete(real);
      o.remove(real);
    });
  }

  // Real leaves in real pots where the cartoon plants stood.
  replant(o) {
    const garden = new THREE.Group();
    for (const [[x, z], i] of o.userData.plants) {
      const plant = realPlant(i);
      plant.position.set(x, 0, z);
      plant.rotation.y = i * 1.9;
      garden.add(plant);
    }
    garden.traverse((m) => {
      this.seen.add(m);
      if (m.isMesh) m.userData.static = true; // the downlights draw their shadows once
    });
    for (const child of o.children) this.set(child, 'visible', false);
    o.add(garden);
    this.undo.push(() => o.remove(garden));
  }

  // A Black Market gadget for real, on a counter or out in the room.
  rig(o) {
    const real = realGadget(o.userData.gadget);
    if (!real) return;
    o.traverse((m) => { if (m.isMesh) this.set(m, 'visible', false); });
    const parts = [[o, real.body], [o.userData.key, real.key]].filter(([home, part]) => home && part);
    for (const [home, part] of parts) {
      part.traverse((m) => this.seen.add(m));
      home.add(part);
      this.small.add(part);
      this.undo.push(() => {
        this.small.delete(part);
        home.remove(part);
      });
    }
    const furry = []; // listed first: a coat of fur is itself a mesh with a surface
    real.body.traverse((m) => { if (m.isMesh && m.geometry.attributes.surface) furry.push(m); });
    for (const m of furry) this.grow(m);
  }

  // An oil painting in a gilt frame, over the cartoon one.
  hang(o) {
    const { i, w, h, venue } = o.userData.portrait;
    const picture = framed(w, h, venue === 'mansion' || venue === 'museum');
    picture.traverse((m) => {
      this.seen.add(m);
      if (m.isInstancedMesh) this.small.add(m);
    });
    o.add(picture);
    this.undo.push(() => {
      picture.traverse((m) => this.small.delete(m));
      o.remove(picture);
      picture.userData.drop();
    });
    const visit = this.visit;
    this.studio.portrait(sitter(venue, i), w / h, i, this.env.texture)
      .then((texture) => { if (texture && visit === this.visit) picture.userData.show(texture); })
      .catch((e) => console.warn('portrait missing:', e.message));
  }

  dress(o) {
    if (this.seen.has(o)) return;
    this.seen.add(o);
    const u = o.userData;
    if (u.person) this.realize(o);
    if (u.portrait) this.hang(o);
    if (u.item) this.swap(o);
    if (u.plants) this.replant(o);
    if (u.gadget) this.rig(o);
    if (u.style) this.set(o, 'visible', u.style === 'real');
    if (u.outline || u.fakeShade) this.set(o, 'visible', false);
    if (u.dance) { // the dance floor: lit glass rather than paint
      const glass = new THREE.MeshStandardMaterial({ color: o.material.color, emissive: o.material.color, emissiveIntensity: 0.3, roughness: 0.08, transparent: true, depthWrite: false });
      const paint = o.material;
      glass.opacity = paint.opacity;
      o.material = glass;
      this.undo.push(() => { paint.opacity = glass.opacity; o.material = paint; glass.dispose(); });
    }
    if (u.real?.scale) {
      const before = o.scale.clone();
      o.scale.multiply(new THREE.Vector3(...u.real.scale));
      this.undo.push(() => o.scale.copy(before));
    }
    if (u.real?.position) {
      const before = o.position.clone();
      o.position.set(...u.real.position);
      this.undo.push(() => o.position.copy(before));
    }
    if (o.isSprite) { // the real glow effect takes over from the painted one
      const before = o.scale.clone();
      o.scale.multiplyScalar(0.5);
      this.undo.push(() => o.scale.copy(before));
    }
    if (o.isMesh && !u.outline && !u.fakeShade && !u.fur) this.reskin(o);
  }

  reskin(o) {
    const m = o.material;
    if (Array.isArray(m) || !(m.isMeshToonMaterial || m.isMeshPhongMaterial)) return;
    const u = o.userData;
    let next;
    if (u.ultra || m.map) next = this.surface(o, m);
    else if (m.vertexColors) next = o.geometry.attributes.surface ? painted(!!u.static) : this.plaster(o);
    else if (m.isMeshPhongMaterial) next = solid(m.color, 'glossy', { flat: m.flatShading });
    else next = solid(m.color, u.surface || surfaceFor(m.color.getHex()), { side: m.side });
    if (!next) return;
    this.set(o, 'material', next);
    this.set(o, 'receiveShadow', true);
    this.grow(o, m.color);
  }

  // Stretch a plane's texture coordinates so a tile is `tile` metres.
  tiled(o, tile) {
    const { width, height } = o.geometry.parameters;
    const geometry = o.geometry.clone();
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * width) / tile, (uv.getY(i) * height) / tile);
    this.set(o, 'geometry', geometry);
    this.undo.push(() => geometry.dispose());
  }

  plaster(o) {
    this.tiled(o, 2);
    const set = this.painter.paint('plaster', [new THREE.Color(0xcfc6c0)], 2);
    const material = textured({ ...set, vertexColors: true, shadows: false });
    material.emissive.set(0x161009); // bounce from the lit room below
    return this.keep(material);
  }

  // Materials made for one level are thrown away with it.
  keep(material) {
    this.undo.push(() => material.dispose());
    return material;
  }

  // Floors, walls, rugs, lawn and sea.
  surface(o, m) {
    const tag = o.userData.ultra || m.map?.userData.ultra;
    if (!tag) return null;
    const base = new THREE.Color(tag.color ?? 0x888888);
    const k = (f) => base.clone().multiplyScalar(f);
    const vertexColors = m.vertexColors;
    const floor = (kind, colors, gloss) => {
      this.tiled(o, 2.2);
      const set = this.painter.paint(kind, colors, 2.2);
      if (gloss) this.gloss.push(o);
      return this.keep(textured({ ...set, gloss }));
    };
    const wall = (kind, colors) => this.keep(textured({ ...this.painter.paint(kind, colors, 1.6), vertexColors }));
    switch (tag.kind) {
      case 'planks': return floor('planks', [k(1.2), k(0.42)], 0.55);
      case 'check': return floor('marble', [k(1.15), k(0.5), k(0.4).lerp(WHITE, 0.55)], 0.85);
      case 'gravel': return floor('cobble', [k(1.25), k(0.7)], 0);
      case 'carpet': return floor('carpet', [k(0.95), k(1.75), k(0.5)], 0);
      case 'stripes': return wall('stripes', [base, k(0.84), k(0.62)]);
      case 'velvet': return wall('velvet', [base, GOLD]);
      case 'panels': return wall('panels', [k(1.05), k(0.6)]);
      case 'stone': return wall('stone', [base, k(0.8)]);
      case 'rug': {
        const pile = this.painter.paint('pile', [WHITE], 0.6);
        pile.normalMap.repeat.set(4, 4);
        return this.keep(textured({ map: m.map, normalMap: pile.normalMap }));
      }
      case 'grass': {
        this.tiled(o, 2.5);
        return this.keep(textured({ ...this.painter.paint('grass', [k(2.1), k(0.8)], 2.5), shadows: false }));
      }
      case 'water': {
        const set = this.painter.paint('water', [new THREE.Color(0x0c2a44), new THREE.Color(0x04111f)], 8);
        for (const t of [set.map, set.normalMap, set.roughnessMap]) t.repeat.set(16, 16);
        this.water = { from: m.map, to: set.normalMap };
        return this.keep(textured({ ...set, shadows: false }));
      }
      default: return null;
    }
  }

  // Just the triangles of a merged mesh that have something growing on them.
  furred(geometry) {
    if (geometry.userData.furred !== undefined) return geometry.userData.furred;
    const corners = geometry.attributes.surface;
    const index = geometry.index.array;
    const keep = [];
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
      if (corners.getW(a) > 0.004 || corners.getW(b) > 0.004 || corners.getW(c) > 0.004) keep.push(a, b, c);
    }
    let out = null;
    if (keep.length) {
      out = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'color', 'surface']) out.setAttribute(name, geometry.attributes[name]);
      out.setIndex(keep);
      out.computeBoundingSphere();
    }
    geometry.userData.furred = out;
    return out;
  }

  // A coat of fur on anything that should have one.
  grow(o, color) {
    let geometry = o.geometry;
    let material = null;
    if (geometry.attributes.surface) {
      geometry = this.furred(geometry);
      if (geometry) material = fur(null, null);
    } else if (SURFACES[o.userData.surface]?.[3] > 0.004) material = fur(color, o.userData.surface);
    if (!material) return;
    const coat = new THREE.InstancedMesh(geometry, material, FUR_LAYERS);
    coat.userData.fur = coat.userData.keep = true;
    coat.receiveShadow = true;
    coat.raycast = () => {};
    o.add(coat);
    this.seen.add(coat);
    this.undo.push(() => { o.remove(coat); coat.dispose(); });
  }

  // Tell the materials where the characters are, for their traced shadows.
  capsules(scene, camera) {
    const near = scene.children.filter((o) => o.visible && o.userData.capsule)
      .sort((p, q) => p.position.distanceToSquared(camera.position) - q.position.distanceToSquared(camera.position))
      .slice(0, MAX_CAPSULES);
    near.forEach((o, i) => {
      const [a, b, radius] = o.userData.capsule;
      o.updateWorldMatrix(false, false);
      const put = (target, [x, y, z], w) => {
        this.a.set(x, y, z).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        target.set(this.a.x, this.a.y, this.a.z, w);
      };
      put(shared.uCapA.value[i], a, radius);
      put(shared.uCapB.value[i], b, 0);
    });
    shared.uCaps.value = near.length;
  }

  render(scene, camera, time) {
    const r = this.renderer;
    scene.traverse((o) => this.dress(o)); // anything new since the last frame
    if (this.water) this.water.to.offset.copy(this.water.from.offset).multiplyScalar(0.6);
    camera.updateMatrixWorld();

    // The downlights only ever draw the building.
    const moved = [];
    if (this.stale) {
      scene.traverse((o) => {
        if (o.isMesh && o.castShadow && !o.userData.static) { o.castShadow = false; moved.push(o); }
      });
    }

    r.getDrawingBufferSize(this.buffer);
    shared.uCaps.value = shared.uMirrorOn.value = 0;
    let mirrored = false;
    if (this.gloss.length) {
      this.mirror.resize(this.buffer.x, this.buffer.y);
      for (const floor of this.gloss) floor.visible = false;
      for (const o of this.small) o.visible = false;
      mirrored = this.mirror.render(r, scene, camera);
      for (const floor of this.gloss) floor.visible = true;
      for (const o of this.small) o.visible = true;
      // The shadow maps are drawn now: the main picture can reuse them.
      r.shadowMap.autoUpdate = false;
    }
    this.capsules(scene, camera);
    shared.uMirror.value = this.mirror.target.texture;
    shared.uMirrorMatrix.value.copy(this.mirror.matrix);
    shared.uMirrorOn.value = mirrored ? 1 : 0;
    this.pipeline.render(scene, camera, time);
    r.shadowMap.autoUpdate = true;
    // Anything drawn after this (the security camera) has a different viewpoint.
    shared.uCaps.value = shared.uMirrorOn.value = 0;

    if (this.stale) {
      for (const o of moved) o.castShadow = true;
      this.stale = false;
    }
  }
}
