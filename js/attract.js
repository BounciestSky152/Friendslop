// The title screen: a live look into the party, with one very suspicious man.
import * as THREE from '../vendor/three.module.js';
import { buildLevel } from './level.js';
import { buildScene, updateStations, followShadows } from './scene.js';
import { Bloom } from './post.js';
import { Ultra } from './ultra/index.js';
import { makeGuy, poseGuy, makeRaccoon, makeNpc } from './models.js';
import { createBody, shoulder, torsoPoint } from './sim/body.js';
import { Effects } from './fx.js';
import { PLAYER_COLORS } from './config.js';
import { setOutlines } from './look.js';
import { isTouch } from './device.js';

export function startAttract(canvas, { ultra = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1 : 1.5));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const bloom = !isTouch && Bloom.supported(renderer) ? new Bloom(renderer) : null;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 140);
  const level = buildLevel('mansion', 4);
  const view = buildScene(level);
  const { scene, tiles, parts, animate, key } = view;
  key.castShadow = !isTouch;
  followShadows(key, 0, -2.5);
  const real = ultra && Ultra.supported(renderer) ? new Ultra(renderer) : null;
  real?.enter(view, level.venue.theme);
  if (real) {
    setOutlines(scene, false);
    // A still backdrop has to be redrawn once the people and pictures arrive.
    THREE.DefaultLoadingManager.onLoad = () => still && draw();
  }
  let time = 0;
  const draw = () => {
    if (real) return real.render(scene, camera, time);
    return bloom ? bloom.render(scene, camera) : renderer.render(scene, camera);
  };
  const fx = new Effects(scene);

  const guy = makeGuy();
  const body = createBody(0, -2.1, Math.PI); // facing the camera
  guy.position.set(body.x, 0, body.z);
  guy.rotation.y = body.heading;
  scene.add(guy);

  const crew = [[-0.95, -1.25, 2.5], [0.9, -1.55, -2.3], [1.5, -0.6, -1.7]].map(([x, z, yaw], i) => {
    const mesh = makeRaccoon(PLAYER_COLORS[i]);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(1.15);
    scene.add(mesh);
    return mesh;
  });
  const guests = [['host', -3.3, -3.2, -2.3], ['guest', 3.1, -3.6, 2.4], ['guest', -2.3, -6, 2.9], ['waiter', 2.2, -6.4, -3], ['guest', 3.8, -1.2, 1.9]]
    .map(([kind, x, z, yaw], i) => {
      const mesh = makeNpc(kind, i + 1, 'mansion');
      mesh.position.set(x, 0, z);
      mesh.rotation.y = yaw;
      scene.add(mesh);
      return mesh;
    });

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    // With room to spare, the menu sits on the right and the man on the left.
    if (innerWidth > 700 && innerWidth > innerHeight) camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.22, 0, innerWidth, innerHeight);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (still) draw();
  };
  let still = false; // set once we find the machine can't animate this smoothly
  addEventListener('resize', resize);
  resize();

  const local = (p) => {
    // World to the guy's own space (he faces +Z, so both axes flip).
    return [-(p.x - body.x), p.y, -(p.z - body.z)];
  };

  // Some people would rather the backdrop held still.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0;
  let last = 0;
  let slow = 0;
  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    if (now - last < 32) return; // half rate is plenty for a backdrop
    const dt = Math.min(0.05, (now - last) / 1000 || 0.033);
    // A menu that stutters is worse than a still picture behind it.
    if (last) slow = now - last > 90 ? slow + 1 : Math.max(0, slow - 1);
    if (slow >= 3 || (calm && time > 0.04)) {
      still = true;
      cancelAnimationFrame(frame);
    }
    last = now;
    time += dt;

    // Barely holding it together.
    body.lx = Math.sin(time * 1.7) * 0.17 + Math.sin(time * 4.1) * 0.03;
    body.lz = Math.sin(time * 1.1) * 0.07;
    const hand = (side) => {
      const s = side === 'left' ? -1 : 1;
      const wave = Math.sin(time * 2.4 + s) * 0.18;
      return torsoPoint(body, 1.05 + wave + (side === 'right' ? 0.25 : 0), s * 0.7, 0.2);
    };
    poseGuy(guy, {
      side: -body.lx, ahead: body.lz, hop: 0, phase: 0, speed: 0,
      headYaw: Math.sin(time * 0.8) * 0.45, headPitch: Math.sin(time * 1.3) * 0.12,
      shoulders: { left: local(shoulder(body, 'left')), right: local(shoulder(body, 'right')) },
      hands: { left: local(hand('left')), right: local(hand('right')) },
      tail: time % 7 > 4.5,
      mics: { head: Math.max(0, Math.sin(time * 6)) * (time % 5 < 1.6 ? 0.8 : 0), legs: time % 9 > 7.4 ? 0.5 : 0, arms: 0 },
    }, time);
    crew.forEach((mesh, i) => mesh.userData.animate(dt, { moving: 0, stun: false, time: time + i * 1.3, mic: time % (4 + i) < 0.6 ? 0.6 : 0 }));
    guests.forEach((mesh, i) => mesh.userData.animate(dt, {
      moving: 0, state: 0, talking: (time + i * 2) % 8 < 1.5, shaking: false, time: time + i, swing: 0, angry: false,
    }));

    const beat = Math.floor(time * 2.2);
    tiles.forEach((tile, i) => { tile.material.opacity = (i * 7 + beat) % 5 === 0 ? 0.95 : 0.35; });
    updateStations(parts, {}, time, dt);
    animate(time);

    fx.clearShadows();
    fx.shadow(body.x, 0, body.z, 0.66);
    for (const mesh of crew) fx.shadow(mesh.position.x, 0, mesh.position.z, 0.36);
    for (const mesh of guests) fx.shadow(mesh.position.x, 0, mesh.position.z, 0.46);
    if (Math.random() < dt * 1.2) fx.pop('drop', { x: body.x + 0.3, y: 2.25, z: body.z + 0.2 }, 0.13, { vx: 0.4, vy: 0.5, gravity: 2.6 });
    fx.update(dt);

    const sway = Math.sin(time * 0.17);
    camera.position.set(sway * 1.5, 1.95 + Math.sin(time * 0.23) * 0.1, 1.55);
    camera.lookAt(sway * 0.25, 1.22, -2.4);
    draw();
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('resize', resize);
    if (real) THREE.DefaultLoadingManager.onLoad = () => {};
    real?.leave();
    bloom?.dispose();
    key.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
