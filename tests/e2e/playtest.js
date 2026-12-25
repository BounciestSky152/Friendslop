// Four real browsers, one party, over real WebRTC. Needs Playwright + Chromium.
//   npm run test:e2e
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8123;
const URL_ = `http://localhost:${PORT}`;
const OUT = 'tests/e2e/out';
mkdirSync(OUT, { recursive: true });

const server = spawn('node', ['server.js'], { env: { ...process.env, PORT }, stdio: 'ignore' });
const browser = await chromium.launch({
  args: [
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
  ],
});

const errors = [];
const pages = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(name) {
  const context = await browser.newContext({ viewport: { width: 860, height: 540 }, permissions: ['microphone'], reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(90000); // software rendering, four at once
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL_);
  await page.fill('#name', name);
  pages.push(page);
  return page;
}

// Keep the fake microphone's beeping out of the suspicion meter.
const mute = (page) => page.evaluate(() => window.onguy.voice.setMuted(true));
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const inGame = (page) => page.waitForFunction(() => window.onguy?.client.snap, null, { timeout: 90000 });
const press = (page, code, type = 'down') => page.evaluate(([t, c]) => window.onguy.client.onKey(t, c), [type, code]);
// Wait for real rendered frames rather than wall-clock time: software GL is slow.
const frames = (page, n = 3) => page.evaluate((count) => new Promise((done) => {
  const step = () => (--count <= 0 ? done() : requestAnimationFrame(step));
  requestAnimationFrame(step);
}), n);
// Turn this player's view until the crosshair is on an item.
const aimAt = async (page, id) => {
  for (let i = 0; i < 4; i++) {
    await page.evaluate((itemId) => {
      const c = window.onguy.client;
      const at = c.items.get(itemId).mesh.position;
      const eye = c.camera.position;
      const yaw = Math.atan2(-(at.x - eye.x), -(at.z - eye.z));
      c.look.rel = Math.atan2(Math.sin(yaw - c.body.heading), Math.cos(yaw - c.body.heading));
      const want = Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
      c.look.pitch += want - c.camera.rotation.x;
    }, id);
    await frames(page);
  }
  await sleep(300); // let the aim reach the host
};
// Click on an item and check the host agrees it is in that paw.
const grabItem = async (page, host, side, id) => {
  await aimAt(page, id);
  await press(page, 'Mouse0');
  try {
    await host.waitForFunction(([s, i]) => window.onguy.game.held[s] === i, [side, id], { timeout: 8000 });
  } catch (err) {
    console.log(await host.evaluate(async ([s, i]) => {
      const { handWorld, fromLocal } = await import('/js/sim/body.js');
      const g = window.onguy.game;
      const p = g.owner(s);
      return JSON.stringify({ item: g.items.get(i)?.body.translation(), hand: handWorld(g.guy, s), aim: p?.input.aim && fromLocal(g.guy, p.input.aim), guy: [g.guy.x, g.guy.z, g.guy.heading] });
    }, [side, id]));
    throw err;
  }
};
const tap = async (page, key, ms = 90) => {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
};

try {
  await sleep(800);
  const host = await open('Bandit');
  await shot(host, '01-menu');
  await host.click('#host');
  await inGame(host);
  const code = await host.textContent('#invite-code');
  console.log('party code', code);

  const guests = [];
  for (const name of ['Trashley', 'Noodle', 'Waffles']) {
    const page = await open(name);
    await page.fill('#code', code);
    await page.click('#join');
    await inGame(page);
    guests.push(page);
  }
  const all = [host, ...guests];
  for (const p of all) await mute(p);
  await sleep(1500);
  await shot(guests[0], '02-alley-raccoon');

  // Voice: everyone should have a connected audio graph to the other three.
  for (const p of all) {
    await p.waitForFunction(
      () => [...window.onguy.voice.links.values()].filter((l) => l.nodes?.panner).length === 3,
      null, { timeout: 20000 },
    );
  }
  console.log('voice mesh connected');

  // Scamper to the coat and climb in, in order.
  for (const [i, p] of all.entries()) {
    const id = await p.evaluate(() => {
      const { client } = window.onguy;
      client.rac.place(client.snap.cp[0] + 0.4, 0, client.snap.cp[1] + 0.3, [0, 0, 0]);
      return client.me;
    });
    // Wait until the host has heard about the new position before pressing E.
    await host.waitForFunction((who) => {
      const g = window.onguy.game;
      const r = g.players.get(who).rac;
      return Math.hypot(r.x - g.coatPos.x, r.z - g.coatPos.z) < 1;
    }, id, { timeout: 10000 });
    await tap(p, 'e');
    await host.waitForFunction((n) => window.onguy.game.coat.length === n || window.onguy.game.guy, i + 1, { timeout: 10000 });
  }
  await host.waitForFunction(() => window.onguy.game.guy, null, { timeout: 8000 });
  await sleep(1200);
  const roles = await host.evaluate(() => window.onguy.game.coat.map((id) => window.onguy.game.rolesOf(id).join('+')));
  assert.deepEqual(roles, ['legs', 'left', 'right', 'head']);
  console.log('the guy stands; roles', roles.join(', '));
  await shot(all[0], '03-legs-view');
  await shot(all[1], '04-left-arm-view');
  await shot(all[3], '05-head-view');
  for (const p of all) assert.equal(await p.isVisible('#balance'), true, 'everyone in the coat sees the balance gauge');

  // The legs walk the guy through the front door.
  await all[0].keyboard.down('w');
  await host.waitForFunction(() => window.onguy.game.phase !== 'alley' || !window.onguy.game.guy, null, { timeout: 90000 });
  await sleep(1200);
  await all[0].keyboard.up('w');
  await sleep(1200);
  const state = await host.evaluate(() => {
    const g = window.onguy.game;
    return { phase: g.phase, z: g.guy?.z, susp: g.susp };
  });
  console.log('after walking in:', state);
  assert.equal(state.phase, 'party');
  await shot(all[3], '06-head-inside');
  await shot(all[0], '07-legs-inside');

  // Teleport the guy to the buffet for arm tests and pretty pictures.
  await host.evaluate(() => {
    const g = window.onguy.game;
    if (!g.guy) g.stand();
    Object.assign(g.guy, { x: -7.9, z: -2.9, heading: Math.PI / 2, vx: 0, vz: 0, lx: 0, lz: 0, wx: 0, wz: 0, age: 0 });
  });
  await sleep(1500);
  for (const p of [all[1], all[3]]) await p.evaluate(() => { window.onguy.client.look.pitch = -0.7; window.onguy.client.look.rel = 0; });
  await sleep(1200);
  await shot(all[1], '08-arm-at-buffet');
  await shot(all[3], '09-head-at-buffet');

  // Real arm play: aim, grab, feed the head.
  const stand = () => host.evaluate(() => {
    const g = window.onguy.game;
    if (!g.guy) g.stand();
    Object.assign(g.guy, { x: -8.42, z: -2.9, heading: Math.PI / 2, vx: 0, vz: 0, lx: 0, lz: 0, wx: 0, wz: 0, age: 0 });
    g.susp = 0;
  });
  await stand();
  await sleep(800);
  const shrimp = await host.evaluate(() => {
    const items = [...window.onguy.game.items.values()].filter((i) => i.type === 'shrimp');
    const d = (i) => Math.hypot(i.body.translation().x + 9.2, i.body.translation().z + 2.9);
    return items.sort((a, b) => d(a) - d(b))[0].id;
  });
  await aimAt(all[1], shrimp);
  await shot(all[1], '08b-aiming-at-shrimp');
  await grabItem(all[1], host, 'left', shrimp);
  console.log('left arm grabbed a shrimp');
  await all[1].keyboard.down('f');
  await all[3].waitForFunction(() => document.getElementById('warnings').textContent.includes('SNACK'), null, { timeout: 8000 });
  await shot(all[3], '09b-snack-incoming');
  await press(all[3], 'KeyE');
  await host.waitForFunction(() => window.onguy.game.eaten === 12, null, { timeout: 8000 });
  await all[1].keyboard.up('f');
  await press(all[1], 'Mouse0', 'up');
  console.log('head ate it (+$12)');

  // The other arm pockets a wallet.
  await stand();
  const wallet = await host.evaluate(() => {
    const g = window.onguy.game;
    const item = [...g.items.values()].find((i) => i.type === 'wallet');
    item.body.setTranslation({ x: -9.15, y: 0.92, z: -3.05 }, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    return item.id;
  });
  await sleep(800);
  await grabItem(all[2], host, 'right', wallet);
  await press(all[2], 'KeyF');
  await host.waitForFunction(() => window.onguy.game.stash >= 60, null, { timeout: 8000 });
  await press(all[2], 'Mouse0', 'up');
  console.log('right arm pocketed a wallet (+$60)');

  // Small talk: a guest asks, the head answers.
  await stand();
  await host.evaluate(async () => {
    const g = window.onguy.game;
    const { startTalk } = await import('/js/sim/npc.js');
    const n = g.npcs.find((q) => q.kind === 'guest');
    Object.assign(n, { x: -7.2, z: -2.9, path: [] });
    if (g.talker) g.talker = null;
    startTalk(g, n, 'chat');
  });
  await all[3].waitForSelector('#prompt:not([hidden])', { timeout: 10000 });
  await sleep(400);
  await shot(all[3], '09c-small-talk');
  await press(all[3], 'Digit1');
  await host.waitForFunction(() => !window.onguy.game.prompt, null, { timeout: 8000 });
  console.log('survived a conversation');

  // Knock it over and check everyone spills out.
  await host.evaluate(() => { const g = window.onguy.game; if (g.guy) { g.guy.age = 5; g.guy.lx = 1; } });
  await sleep(900);
  await shot(all[2], '10-spilled');
  const spilled = await host.evaluate(() => [...window.onguy.game.players.values()].filter((p) => !p.inCoat).length);
  assert.equal(spilled, 4);
  console.log('spilled into four raccoons');
  await sleep(1500);
  await shot(all[1], '11-raccoon-inside');

  // Bust everyone and run out the clock.
  await host.evaluate(() => {
    const g = window.onguy.game;
    g.campaign.bank = 1000; // something to fight over afterwards
    g.suspect(1000, 'testing');
  });
  await sleep(2500);
  await shot(all[0], '12-panic');
  await host.evaluate(() => { window.onguy.game.panicT = 0.5; });
  for (const p of all) await p.waitForSelector('#results:not([hidden])', { timeout: 10000 });
  await shot(host, '13-results');
  await shot(guests[0], '14-results-guest');

  // A guest spends the crew's money, and everybody sees it.
  await guests[0].click('#tab-upgrades');
  await guests[0].click('#buy-upgrade-spine');
  await host.waitForFunction(() => window.onguy.game.campaign.upgrades.spine === 1, null, { timeout: 15000 });
  await guests[1].waitForFunction(() => window.onguy.client.campaign.upgrades.spine === 1, null, { timeout: 15000 });
  await guests[1].click('#tab-gadgets');
  await guests[1].click('#buy-gadget-banana');
  await host.waitForFunction(() => window.onguy.game.campaign.gadgets.banana === 3, null, { timeout: 15000 });
  await shot(guests[1], '14b-guest-shopping');
  console.log('guests can shop');

  // Next round: a different venue for everyone.
  await host.click('#tab-report');
  await host.click('#gig-cruise');
  await host.click('#next');
  for (const p of all) {
    await p.waitForFunction(
      () => window.onguy.client.level?.venue.id === 'cruise' && window.onguy.client.snap?.ph === 'alley',
      null, { timeout: 90000 },
    );
  }
  await shot(guests[0], '14c-cruise-guest');
  console.log('everyone boarded the S.S. Snooty');

  // Someone leaving doesn't break the party.
  await guests[2].context().close();
  await host.waitForFunction(() => window.onguy.game.players.size === 3, null, { timeout: 90000 });
  console.log('a raccoon left cleanly');

  const fps = await host.evaluate(
    () => new Promise((done) => {
      let n = 0;
      const t0 = performance.now();
      const step = () => { if (++n === 20) done((20 / (performance.now() - t0)) * 1000); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }),
  );
  const draws = await host.evaluate(() => window.onguy.client.renderer.info.render.calls);
  console.log(`host with 3 clients, software GL: ${fps.toFixed(1)} fps, ${draws} draw calls`);
  for (const p of all.slice(0, 3)) await p.context().close();

  // Practice mode: one raccoon, the whole guy, no networking.
  const solo = await open('Solo');
  await solo.click('#solo');
  await inGame(solo);
  await mute(solo);
  await solo.evaluate(() => { const c = window.onguy.client; c.rac.place(c.snap.cp[0] + 0.4, 0, c.snap.cp[1], [0, 0, 0]); });
  await solo.waitForFunction(() => {
    const g = window.onguy.game;
    const r = [...g.players.values()][0].rac;
    return Math.hypot(r.x - g.coatPos.x, r.z - g.coatPos.z) < 1;
  }, null, { timeout: 10000 });
  await tap(solo, 'e');
  await solo.waitForFunction(() => window.onguy.game.guy, null, { timeout: 10000 });
  const z0 = await solo.evaluate(() => window.onguy.game.guy.z);
  await solo.keyboard.down('w');
  await solo.waitForFunction((z) => window.onguy.game.guy && window.onguy.game.guy.z < z - 1, z0, { timeout: 30000 });
  await solo.keyboard.up('w');
  await sleep(500);
  await shot(solo, '15-solo');
  console.log('solo practice works');
  await solo.context().close();
} catch (err) {
  console.error('PLAYTEST FAILED:', err.message);
  console.error(await pages[0]?.evaluate(() => JSON.stringify({
    players: window.onguy?.game?.players.size, coat: window.onguy?.game?.coat.length, phase: window.onguy?.game?.phase,
  })).catch(() => 'no game state'));
  for (const [i, p] of pages.entries()) await p.screenshot({ path: `${OUT}/fail-${i}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (errors.length) {
    console.log('browser errors:\n  ' + [...new Set(errors)].slice(0, 25).join('\n  '));
    process.exitCode = 1;
  }
  await browser.close();
  server.kill();
}
