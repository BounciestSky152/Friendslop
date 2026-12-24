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

const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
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
  assert.match(await page.textContent('#campaign'), /Night 3 · \$5000/);
  await shot('20-menu');
  await page.click('#solo');
  await venueNow('mansion');
  await page.evaluate(() => window.onguy.voice.setMuted(true));

  // The black market, from the alley.
  await page.evaluate(() => window.onguy.client.onKey('down', 'KeyB'));
  await page.waitForSelector('#results:not([hidden])');
  await shot('21-shop-upgrades');
  await page.click('#buy-upgrade-spine');
  await page.click('#tab-gadgets');
  await page.click('#buy-gadget-banana');
  await page.click('#buy-gadget-mouse');
  await page.click('#buy-gadget-stink');
  await page.click('#tab-wardrobe');
  await page.click('#buy-hat-crown');
  await page.click('#buy-coat-pink');
  await settle(400);
  await shot('22-shop-wardrobe');
  const campaign = await page.evaluate(() => JSON.parse(localStorage.getItem('onguy.campaign')));
  assert.equal(campaign.upgrades.spine, 1);
  assert.equal(campaign.hat, 'crown');
  assert.equal(campaign.gadgets.banana, 3);
  assert.ok(campaign.bank < 5000);
  console.log('shop purchases saved, stash now', campaign.bank);

  // ---- museum
  await page.click('#gig-museum');
  await page.click('#next');
  await venueNow('museum');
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
  const travel = async (venue) => {
    await page.evaluate(() => window.onguy.game.finish('time'));
    await page.waitForSelector('#results:not([hidden])');
    await page.click(`#gig-${venue}`);
    await page.click('#next');
    await venueNow(venue);
    await climb();
  };
  await page.evaluate(() => window.onguy.game.finish('time'));
  await page.waitForSelector('#results:not([hidden])');
  await shot('27-results');
  await page.click('#gig-cruise');
  await page.click('#next');
  await venueNow('cruise');
  await climb();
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
  await stand(0, -0.9, 0, -0.75);
  await shot('36-banana');
  console.log('party games and gadgets shown');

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
      { e: 'spin', ...at }, { e: 'slotwin', win: 300, ...at }, { e: 'slotwin', win: 0, ...at },
      { e: 'wave', dir: 1 }, { e: 'alarm', ...at }, { e: 'vault', open: true, ...at }, { e: 'breaker', name: 'me', ...at },
      { e: 'gadget', type: 'banana', name: 'me', inv: {}, ...at }, { e: 'gadget', type: 'stink', name: 'me', inv: {}, ...at },
      { e: 'campaign', campaign: client.campaign, by: 'me', label: 'x', bought: true },
      { e: 'fall', ...at },
    ];
    for (const m of events) client.onEvent({ t: 'ev', ...m });
    return events.length;
  });
  await settle(400);
  console.log('fired', fired, 'event types without complaint');

  const fpsInfo = await page.evaluate(() => ({ calls: window.onguy.client.renderer.info.render.calls }));
  console.log('draw calls', fpsInfo.calls);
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
