import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gait, foot, hips, solveLeg, FOOT } from '../../js/ultra/gait.js';

const SPEEDS = [0.6, 1.15, 1.7, 2.4, 3.3, 3.8];
const near = (a, b, within, what) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} is not within ${within} of ${b}`);

test('a planted foot stays put on the ground while the body passes over it', () => {
  for (const speed of SPEEDS) {
    const g = gait(speed);
    for (const pivot of [-FOOT.heel, FOOT.toe]) {
      const held = [];
      for (let i = 0; i <= 200; i++) {
        const p = (i / 200) * g.duty * 0.999;
        const s = foot(p, g);
        if (pivot < 0 ? s.pitch <= 1e-6 : s.pitch >= -1e-6) continue; // not on that end of the foot
        const c = Math.cos(s.pitch);
        const n = Math.sin(s.pitch);
        const rf = -pivot; // the ankle, seen from the point on the ground
        const at = s.f - (rf * c - FOOT.ankle * n);
        const up = FOOT.ankle + s.u - (rf * n + FOOT.ankle * c);
        near(up, 0, 1e-9, `height at ${speed} m/s`);
        held.push(p * g.stride + at); // where it is in the world
      }
      assert.ok(held.length > 5);
      for (const x of held) near(x, held[0], 1e-9, `slide at ${speed} m/s`);
    }
  }
});

test('the stride joins up, with no jumps', () => {
  for (const speed of SPEEDS) {
    const g = gait(speed);
    let last = foot(0.9999, g);
    for (let p = 0; p < 1; p += 0.002) {
      const s = foot(p, g);
      near(s.f, last.f, 0.04, `forward at ${speed} m/s, ${p.toFixed(3)}`);
      near(s.u, last.u, 0.03, `height at ${speed} m/s, ${p.toFixed(3)}`);
      near(s.pitch, last.pitch, 0.08, `tip at ${speed} m/s, ${p.toFixed(3)}`);
      assert.ok(s.u > -0.02, 'a foot never goes through the floor');
      last = s;
    }
  }
});

test('walking keeps a foot down, running leaves the ground', () => {
  const down = (speed, p) => {
    const g = gait(speed);
    return foot(p, g).down || foot((p + 0.5) % 1, g).down;
  };
  const steps = Array.from({ length: 100 }, (_, i) => i / 100);
  assert.ok(steps.every((p) => down(1.15, p)));
  assert.ok(steps.some((p) => !down(3.3, p)));
  assert.ok(gait(3.3).stride > gait(1.15).stride);
  assert.ok(Math.abs(hips(0, gait(1.15)).twist) > 0);
});

test('the leg reaches where the foot should be, knee forward', () => {
  const [a, b] = [0.44, 0.42];
  for (let f = -0.5; f <= 0.5; f += 0.05) {
    for (let d = 0.35; d <= 0.85; d += 0.05) {
      const r = Math.hypot(f, d);
      if (r > (a + b) * 0.999 || r < 0.05) continue;
      const { thigh, shin } = solveLeg(f, d, a, b);
      near(a * Math.sin(thigh) + b * Math.sin(shin), f, 1e-6, 'forward');
      near(a * Math.cos(thigh) + b * Math.cos(shin), d, 1e-6, 'down');
      assert.ok(thigh - shin >= -1e-9, 'the knee bends the right way');
    }
  }
});
