// One browser, solo mode: visit every venue, click through the black market,
// trigger the contraptions and take pictures of it all.
//   node tests/e2e/tour.js
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8124;
const OUT = 'tests/e2e/out';
mkdirSync(OUT, { recursive: true });

const server = spawn('node', ['server.js'], { env: { ...process.env, PORT }, stdio: 'ignore' });
const browser = await chromium.launch({
  args: [
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

const context = await browser.newContext({ viewport: { width: 1100, height: 650 }, permissions: ['microphone'] });
const page = await context.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const shot = async (name) => {
  const t = Date.now();
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 90000 });
  if (process.env.TOUR_TIMING) console.log(name, Date.now() - t, 'ms', await page.evaluate(() => window.onguy?.client.quality || ''));
};
const frames = (n = 3) => page.evaluate((count) => new Promise((done) => {
  let left = count;
  const next = () => (--left <= 0 ? done() : requestAnimationFrame(next));
  requestAnimationFrame(next);
}), n);
const settle = async (ms = 900) => { await sleep(ms); await frames(3); };
const venueNow = (id) => page.waitForFunction(
  (v) => window.onguy?.client.level?.venue.id === v && window.onguy.client.snap, id, { timeout: 30000 },
);

async function climb() {
  await page.evaluate(() => {
    const c = window.onguy.client;
    c.rac.place(c.snap.cp[0] + 0.4, 0, c.snap.cp[1], [0, 0, 0]);
  });
  await page.waitForFunction(() => {
    const g = window.onguy.game;
    const r = [...g.players.values()][0].rac;
    return Math.hypot(r.x - g.coatPos.x, r.z - g.coatPos.z) < 1;
  }, null, { timeout: 15000 });
  await page.evaluate(() => window.onguy.client.onKey('down', 'KeyE'));
  await page.waitForFunction(() => window.onguy.game.guy, null, { timeout: 15000 });
}

// Put the guy somewhere, upright and calm, and point the view.
async function stand(x, z, heading = 0, pitch = -0.15) {
  await page.evaluate(([px, pz, h, p]) => {
    const { game, client } = window.onguy;
    if (!game.guy) {
      const me = [...game.players.values()][0];
      if (!me.inCoat) game.climbIn(me);
      game.stand();
    }
    Object.assign(game.guy, { x: px, z: pz, heading: h, vx: 0, vz: 0, lx: 0, lz: 0, wx: 0, wz: 0, age: 0 });
    game.susp = 0;
    game.greeted = true;
    game.chatGap = 1e9;
    game.eventWait = 1e9;
    game.time = 280;
    client.look.rel = 0;
    client.look.pitch = p;
  }, [x, z, heading, pitch]);
  await settle();
}

try {
  await sleep(800);
  await page.goto(`http://localhost:${PORT}`);
  await page.evaluate(() => localStorage.setItem('onguy.campaign', JSON.stringify({ night: 3, bank: 5000, venue: 'mansion' })));
  await page.reload();
  assert.equal(await page.textContent('#campaign'), 'Level 1 · $5000 in the crew stash');
  await shot('20-menu');
  await page.click('#solo');
  await venueNow('clubhouse');
  assert.equal(await page.textContent('#night'), 'Night 1', 'a new game starts at night 1');
  await page.evaluate(() => {
    const { game, voice } = window.onguy;
    voice.setMuted(true);
    Object.assign(game.campaign, { offers: ['spine', 'alibi', 'silver'], quests: ['snacks', 'slapstick', 'talker', 'greedy'] });
    game.profile([...game.players.values()][0]).points = 6;
    game.io.broadcast({ t: 'ev', e: 'campaign', campaign: game.publicCampaign(), by: 'test', label: '', bought: false });
  });
  await settle();
  await shot('21-clubhouse');

  // Walk up to each counter and do business.
  const counter = async (x, z) => {
    await page.evaluate(([px, pz]) => window.onguy.client.rac.place(px, 0, pz, [0, 0, 0]), [x, z]);
    await settle(500);
    await page.evaluate(() => window.onguy.client.onKey('down', 'KeyE'));
    await page.waitForSelector('#results:not([hidden])');
  };
  // A counter sells its own goods and nothing else.
  const sells = async (...kinds) => assert.deepEqual(await page.evaluate(() => [
    ...new Set([...document.querySelectorAll('#results [id^="buy-"]')].map((b) => b.id.split('-')[1])),
  ]), kinds);
  await counter(-4.8, -3.8);
  await sells('upgrade');
  await shot('21b-bench');
  await page.click('#buy-upgrade-spine');
  await page.waitForSelector('#buy-upgrade-spine', { state: 'detached' });
  await page.click('#close');

  await counter(4.8, -3.8);
  await sells('gadget');
  for (const id of ['banana', 'mouse', 'stink']) await page.click(`#buy-gadget-${id}`);
  await page.waitForFunction(() => window.onguy.client.mine.pockets.length === 3);
  await page.waitForSelector('#buy-gadget-banana', { state: 'detached' });
  await shot('21c-market');
  await page.click('#close');

  await counter(4.6, 1.7);
  await sells('quest', 'flair');
  await page.click('#buy-quest-snacks');
  await page.click('#buy-flair-shades');
  await page.waitForFunction(() => window.onguy.client.mine.quests.length === 1 && window.onguy.client.mine.worn === 'shades');
  await shot('21d-quests');
  await page.click('#close');

  await counter(-5.0, 1.6);
  await sells('hat', 'coat');
  await page.click('#buy-hat-crown');
  await page.click('#buy-coat-pink');
  await settle(400);
  await shot('22-wardrobe');
  await page.click('#close');
  const campaign = await page.evaluate(() => JSON.parse(localStorage.getItem('onguy.campaign')));
  assert.equal(campaign.upgrades.spine, 1);
  assert.equal(campaign.hat, 'crown');
  const [pockets] = Object.values(campaign.crew);
  assert.deepEqual([pockets.pockets.length, pockets.worn, pockets.points], [3, 'shades', 3]);
  assert.ok(campaign.bank < 5000);
  console.log('clubhouse purchases saved, stash now', campaign.bank);
  await page.evaluate(() => window.onguy.client.rac.place(1, 0, 0.4, [0, 0, 0]));
  await settle();
  await shot('22b-own-raccoon');

  // The gig is random; the tour asks nicely.
  const depart = async (venue) => {
    await page.evaluate((v) => {
      window.onguy.game.campaign.venue = v;
      window.onguy.client.rac.place(0, 0, 4.5, [0, 0, 0]);
    }, venue);
    await page.waitForFunction(() => {
      const r = [...window.onguy.game.players.values()][0].rac;
      return window.onguy.game.phase !== 'club' || Math.hypot(r.x, r.z - 4.5) < 1;
    });
    await page.evaluate(() => window.onguy.client.onKey('down', 'KeyE'));
    await venueNow(venue);
  };

  // ---- museum
  await depart('museum');
  await climb();
  await settle();
  await shot('23-museum-door-new-outfit');
  await stand(0, 0.8, 0, 0.05);
  await shot('24-museum-trex');
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.onguy.game.features.find((f) => f.type === 'trex').down, null, { timeout: 30000 });
  await page.keyboard.up('w');
  await settle(500);
  await shot('25-museum-trex-collapsed');
  console.log('T-Rex demolished');
  await stand(8.5, -8.6, 0, -0.35);
  await shot('26-museum-lasers-idol');

  // ---- cruise (host jumps straight there by finishing the night)
  const travel = async (venue, picture) => {
    await page.evaluate(() => window.onguy.game.finish('time'));
    await page.waitForSelector('#results:not([hidden])');
    if (picture) await shot(picture);
    await page.click('#next');
    await venueNow('clubhouse');
    await depart(venue);
    await climb();
  };
  await page.evaluate(() => { window.onguy.game.stash = 2000; });
  await travel('cruise', '27-results');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('onguy.level'))), 2);
  assert.equal(await page.textContent('#level'), 'Lv 2');
  console.log('a good night raised the level');
  await stand(1.5, 1.2, Math.PI / 4, -0.2);
  await shot('28-cruise-saloon');
  await page.evaluate(() => { window.onguy.game.rock.next = 0.1; });
  await sleep(900);
  await shot('29-cruise-big-wave');
  await stand(0, -12.8, 0, -0.1);
  await shot('30-cruise-bridge');

  // ---- casino
  await travel('casino');
  await stand(1, 0.5, -0.5, -0.15);
  await shot('31-casino-floor');
  await stand(6.5, -6.3, 0, -0.1);
  await page.evaluate(() => { window.onguy.game.stash = 100; });
  const spins = await page.evaluate(() => {
    const { game } = window.onguy;
    const slot = game.features.filter((f) => f.type === 'slot')[1];
    const before = game.stash;
    // Put the paw on the lever and pull.
    Object.assign(game.guy.hands.right, { x: slot.x - game.guy.x, y: slot.y, z: slot.z - game.guy.z, vx: 0, vy: 0, vz: 0 });
    game.grip.right = true;
    game.tick(1 / 60);
    game.grip.right = false;
    return { before, after: game.stash, spinning: slot.spin > 0 };
  });
  assert.equal(spins.spinning, true);
  await sleep(500);
  await shot('32-casino-slots');
  await page.evaluate(() => { window.onguy.game.spawnItem('chair', -10.9, 0.5, -17); });
  await page.waitForFunction(() => window.onguy.client.snap.st.vault === 1, null, { timeout: 20000 });
  await stand(1, -13, -Math.PI / 2, -0.15);
  await settle(1200);
  await shot('33-casino-vault-open');
  console.log('vault opened');

  // ---- party games and gadgets, back at the mansion
  await travel('mansion');
  await stand(0, 0.5, 0, -0.2);
  const event = async (id, name, wait = 700) => {
    await page.evaluate(async (which) => {
      const { startEvent } = await import('/js/sim/events.js');
      window.onguy.game.phase = 'party';
      startEvent(window.onguy.game, which);
    }, id);
    await sleep(wait);
    await frames(3);
    await shot(name);
    await page.evaluate(() => { window.onguy.game.event = null; });
  };
  await event('statues', '34-musical-statues');
  await event('blackout', '35-power-cut', 1800);
  await page.evaluate(() => window.onguy.client.onKey('down', 'KeyZ'));
  await page.waitForFunction(() => window.onguy.game.gadgets.length === 1, null, { timeout: 15000 });
  await page.waitForFunction(() => window.onguy.client.mine.pockets.length === 2);
  await stand(0, -0.9, 0, -0.75);
  await shot('36-banana');
  console.log('party games and gadgets shown');

  // A guest asks something; the head picks a reply.
  await stand(0, -0.9, 0, -0.1);
  await page.evaluate(async () => {
    const { startTalk } = await import('/js/sim/npc.js');
    const g = window.onguy.game;
    const n = g.npcs.find((q) => q.kind === 'guest');
    Object.assign(n, { x: 0, z: -2.3, path: [] });
    g.phase = 'party';
    startTalk(g, n, 'chat');
  });
  await page.waitForSelector('#dialog:not([hidden])', { timeout: 30000 });
  assert.equal(await page.locator('#dialog-options button').count(), 4);
  await shot('37-conversation');
  await page.click('#dialog-options button:nth-child(2)');
  await page.waitForFunction(() => !window.onguy.game.prompt, null, { timeout: 30000 });
  console.log('answered a guest in words');

  // Hopping out of the coat.
  await page.evaluate(() => window.onguy.client.onKey('down', 'KeyG'));
  await page.waitForFunction(() => window.onguy.game.coat.length === 0, null, { timeout: 15000 });
  console.log('hopped out of the guy');

  // Every message the host can send, fired at the screen once.
  const fired = await page.evaluate(() => {
    const { client } = window.onguy;
    const at = { x: 0, y: 1, z: -2 };
    const npc = client.npcs[0].id;
    const events = [
      { e: 'say', id: npc, text: 'Hello', dur: 1 }, { e: 'guysay', text: 'Yes', ...at },
      { e: 'chat', id: client.me, name: 'me', text: 'hi' }, { e: 'pocket', value: 5, ...at },
      { e: 'chomp', got: true, value: 5, ...at }, { e: 'grab', ...at }, { e: 'thud', power: 1, ...at },
      { e: 'smash', type: 'vase', ...at }, { e: 'stand', ...at }, { e: 'climb', ...at }, { e: 'bonk', ...at },
      { e: 'land', ...at }, { e: 'tail' }, { e: 'clench' }, { e: 'swipe', id: client.me }, { e: 'swat', npc },
      { e: 'start' }, { e: 'bust' }, { e: 'task', text: 'x', value: 1 }, { e: 'caught', name: 'me' },
      { e: 'freed', name: 'me', ...at }, { e: 'toast', text: 'x' }, { e: 'party', id: 'photo' },
      { e: 'partyEnd', id: 'photo', ok: true }, { e: 'partyEnd', id: 'toast', ok: false }, { e: 'flash' },
      { e: 'cheers', ...at }, { e: 'slip', ...at }, { e: 'note', note: 3, ...at }, { e: 'applause', ...at },
      { e: 'spin', ...at }, { e: 'slotwin', win: 150, ...at }, { e: 'slotwin', win: 0, ...at },
      { e: 'wave', dir: 1 }, { e: 'alarm', ...at }, { e: 'vault', open: true, ...at }, { e: 'breaker', name: 'me', ...at },
      { e: 'gadget', type: 'banana', name: 'me', ...at }, { e: 'gadget', type: 'stink', name: 'me', ...at },
      { e: 'campaign', campaign: client.campaign, by: 'me', label: 'x', bought: true },
      { e: 'control', npcs: [] }, { e: 'alibi' }, { e: 'quest', text: 'x', points: 2 },
      { e: 'fall', ...at },
    ];
    for (const m of events) client.onEvent({ t: 'ev', ...m });
    return events.length;
  });
  await settle(400);
  console.log('fired', fired, 'event types without complaint');

  const fpsInfo = await page.evaluate(() => ({ calls: window.onguy.client.renderer.info.render.calls }));
  console.log('draw calls', fpsInfo.calls);

  // "Ultra": the same party in realistic materials, with real people, and back.
  // Software rendering is very slow at it, hence the long waits.
  const objects = () => page.evaluate(() => { let n = 0; window.onguy.client.scene.traverse((o) => { if (o.isMesh) n++; }); return n; });
  await page.evaluate(() => { window.onguy.client.pace = () => {}; });
  const before = await objects();
  await page.evaluate(() => window.onguy.client.setQuality('ultra'));
  await page.waitForFunction(() => window.onguy.client.npcs.length > 0 && window.onguy.client.npcs.every(
    (n) => n.mesh.children.some((c) => c.userData.realPerson),
  ), null, { timeout: 300000 });
  await frames(2);
  await page.screenshot({ path: `${OUT}/38-ultra.png`, timeout: 300000 });
  console.log('ultra: everyone at the party is a real person');
  await page.evaluate(() => window.onguy.client.setQuality('best'));
  await frames(2);
  assert.equal(await page.evaluate(() => window.onguy.client.npcs.some((n) => n.mesh.children.some((c) => c.userData.realPerson))), false);
  assert.ok((await objects()) <= before + 5, 'leaving ultra takes its meshes with it');
  console.log('and back to the cartoon');
} catch (err) {
  console.error('TOUR FAILED:', err.message);
  await shot('tour-fail').catch(() => {});
  process.exitCode = 1;
} finally {
  if (errors.length) {
    console.log('browser errors:\n  ' + [...new Set(errors)].slice(0, 25).join('\n  '));
    process.exitCode = 1;
  }
  await browser.close();
  server.kill();
}
