// Plays with fingers only: an emulated phone on its side (Chrome engine, not
// real Safari), then a phone joining a desktop host.
//   node tests/e2e/phone.js
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const PORT = 8126;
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

async function open(name, options) {
  const context = await browser.newContext({ ...options, permissions: ['microphone'], reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL_);
  page.cdp = await context.newCDPSession(page);
  return page;
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const frames = (page, n = 3) => page.evaluate((count) => new Promise((done) => {
  let left = count;
  const next = () => (--left <= 0 ? done() : requestAnimationFrame(next));
  requestAnimationFrame(next);
}), n);
const inGame = (page) => page.waitForFunction(() => window.onguy?.client.snap, null, { timeout: 90000 });
const key = (page, id) => page.locator(`#touch button[data-id="${id}"]`);
const tapKey = async (page, id) => {
  await key(page, id).waitFor({ timeout: 20000 });
  await key(page, id).tap();
  await frames(page, 2);
};
const touch = (page, type, points) => page.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
// Put a thumb down, slide it, keep it there until `until` is true, lift it.
async function thumb(page, from, by, until) {
  await touch(page, 'touchStart', [{ x: from.x, y: from.y, id: 1 }]);
  for (let i = 1; i <= 4; i++) {
    await touch(page, 'touchMove', [{ x: from.x + (by.x * i) / 4, y: from.y + (by.y * i) / 4, id: 1 }]);
  }
  if (until) await until();
  await touch(page, 'touchEnd', []);
  await frames(page, 2);
}
const aimAt = async (page, id) => {
  for (let i = 0; i < 4; i++) {
    await page.evaluate((itemId) => {
      const c = window.onguy.client;
      const at = c.items.get(itemId).mesh.position;
      const eye = c.camera.position;
      const yaw = Math.atan2(-(at.x - eye.x), -(at.z - eye.z));
      c.look.rel = Math.atan2(Math.sin(yaw - c.body.heading), Math.cos(yaw - c.body.heading));
      c.look.pitch += Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z)) - c.camera.rotation.x;
    }, id);
    await frames(page);
  }
  await sleep(300);
};
// Nothing important may be off screen or on top of another control.
const layout = (page) => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('#touch button, #topleft, #topcenter, #invite, #balance, #mic, #rolecard, #dialog, #spectate')]
    .filter((e) => !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0)
    .map((e) => ({ name: e.dataset?.id || e.id, r: e.getBoundingClientRect() }));
  const off = boxes.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map((b) => b.name);
  const clash = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r;
      const b = boxes[j].r;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 6 && h > 6) clash.push(`${boxes[i].name}/${boxes[j].name}`);
    }
  }
  return { off, clash };
});

try {
  await sleep(800);
  const phone = await open('phone', devices['iPhone 13 landscape']);
  const { width, height } = phone.viewportSize();
  const left = { x: width * 0.18, y: height * 0.68 };
  await shot(phone, '50-phone-menu');
  assert.equal(await phone.isVisible('#ios-tip'), true);
  await phone.tap('#solo');
  await inGame(phone);
  await phone.evaluate(() => window.onguy.voice.setMuted(true));
  await frames(phone, 4);
  assert.equal(await phone.isHidden('#click-hint'), true);
  await key(phone, 'menu').waitFor({ timeout: 20000 });
  await shot(phone, '51-phone-raccoon');
  console.log('raccoon layout', await layout(phone));

  // Held upright, the game asks to be turned.
  await phone.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await phone.setViewportSize({ width: height, height: width });
  await frames(phone);
  assert.equal(await phone.isVisible('#rotate'), true);
  await shot(phone, '52-phone-portrait');
  await phone.setViewportSize({ width, height });
  await frames(phone);
  assert.equal(await phone.isHidden('#rotate'), true);

  // Shop, menu and chat by touch: walk up to the market stall and tap it.
  await phone.evaluate(() => {
    const g = window.onguy.game;
    g.campaign.bank = 200;
    g.io.broadcast({ t: 'ev', e: 'campaign', campaign: g.publicCampaign(), by: 'test', label: '', bought: false });
    window.onguy.client.rac.place(4.8, 0, -3.8, [0, 0, 0]);
  });
  await key(phone, 'use').filter({ hasText: 'Market' }).waitFor({ timeout: 40000 });
  await tapKey(phone, 'use');
  await phone.waitForSelector('#results:not([hidden])');
  await phone.locator('#buy-gadget-banana').tap();
  await phone.waitForFunction(() => window.onguy.client.mine.pockets.length === 1);
  await shot(phone, '53-phone-shop');
  await phone.locator('#results #close').scrollIntoViewIfNeeded();
  await phone.locator('#results #close').tap();
  await phone.waitForSelector('#results', { state: 'hidden' });
  await tapKey(phone, 'menu');
  await phone.waitForSelector('#pause:not([hidden])');
  await shot(phone, '54-phone-pause');
  await phone.locator('#resume').scrollIntoViewIfNeeded();
  await phone.locator('#resume').tap();
  await phone.waitForSelector('#pause', { state: 'hidden' });
  await tapKey(phone, 'chat');
  await phone.fill('#chat', 'hi from a phone');
  await phone.press('#chat', 'Enter');
  await phone.waitForFunction(() => document.getElementById('chatlog').textContent.includes('hi from a phone'));
  console.log('shop, menu and chat work by touch');

  // Off to work: into the pipe.
  await phone.evaluate(() => {
    window.onguy.game.campaign.venue = 'mansion';
    window.onguy.client.rac.place(0, 0, 4.5, [0, 0, 0]);
  });
  await phone.waitForFunction(() => window.onguy.client.level.venue.id === 'mansion' && window.onguy.client.snap?.ph === 'alley', null, { timeout: 60000 });
  console.log('left the clubhouse by thumb');

  // Walk to the coat with the stick: spawn is up and to the left of it.
  await frames(phone);
  const start = await phone.evaluate(() => ({ ...window.onguy.client.rac.pos }));
  const coat = await phone.evaluate(() => window.onguy.client.snap.cp);
  const dx = coat[0] - start.x;
  const dz = coat[1] - start.z;
  const len = Math.hypot(dx, dz);
  await thumb(phone, left, { x: (dx / len) * 55, y: (dz / len) * 55 }, async () => {
    await key(phone, 'use').filter({ hasText: 'Climb in' }).waitFor({ timeout: 40000 });
  });
  await tapKey(phone, 'use');
  await phone.waitForFunction(() => window.onguy.game.guy, null, { timeout: 20000 });
  console.log('walked to the coat and climbed in with a thumb');

  await frames(phone, 4);
  await shot(phone, '55-phone-guy');
  console.log('whole-guy layout', await layout(phone));
  const z0 = await phone.evaluate(() => window.onguy.game.guy.z);
  await thumb(phone, left, { x: 0, y: -55 }, () => phone.waitForFunction(
    (z) => window.onguy.game.guy.z < z - 1.5, z0, { timeout: 40000 },
  ));
  console.log('the stick walks the guy');
  assert.equal(await phone.evaluate(() => window.onguy.client.input.keys.size), 0, 'letting go releases every key');

  // Drag the other side to look around.
  const before = await phone.evaluate(() => window.onguy.client.look.rel);
  await thumb(phone, { x: width * 0.65, y: height * 0.45 }, { x: -90, y: 0 });
  assert.ok(await phone.evaluate((b) => window.onguy.client.look.rel > b + 0.3, before), 'dragging left turns the view left');

  // Grab, feed, bite, pocket.
  const set = () => phone.evaluate(() => {
    const g = window.onguy.game;
    if (!g.guy) g.stand();
    Object.assign(g.guy, { x: -8.42, z: -2.9, heading: Math.PI / 2, vx: 0, vz: 0, lx: 0, lz: 0, wx: 0, wz: 0, age: 0 });
    g.phase = 'party'; g.susp = 0; g.greeted = true; g.chatGap = 1e9; g.eventWait = 1e9; g.tailT = 1e9;
  });
  await set();
  await sleep(700);
  const shrimp = await phone.evaluate(() => {
    const items = [...window.onguy.game.items.values()].filter((i) => i.type === 'shrimp');
    const d = (i) => Math.hypot(i.body.translation().x + 9.2, i.body.translation().z + 2.9);
    return items.sort((a, b) => d(a) - d(b))[0].id;
  });
  assert.equal(await phone.isVisible('#balance'), true, 'the balance gauge should show while standing');
  await aimAt(phone, shrimp);
  await tapKey(phone, 'grabL');
  await phone.waitForFunction((id) => window.onguy.game.held.left === id, shrimp, { timeout: 20000 });
  assert.equal((await key(phone, 'grabL').textContent()).trim(), 'Let go L');
  await tapKey(phone, 'feed');
  await phone.waitForFunction(() => document.getElementById('warnings').textContent.includes('Tap Bite'), null, { timeout: 20000 });
  await shot(phone, '56-phone-snack');
  console.log('holding-a-snack layout', await layout(phone));
  await tapKey(phone, 'bite');
  await phone.waitForFunction(() => window.onguy.game.eaten === 8, null, { timeout: 20000 });
  await tapKey(phone, 'grabL');
  console.log('grabbed, fed and ate by touch');

  await set();
  const wallet = await phone.evaluate(() => {
    const g = window.onguy.game;
    const item = [...g.items.values()].find((i) => i.type === 'wallet');
    item.body.setTranslation({ x: -9.15, y: 0.92, z: -3.05 }, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    return item.id;
  });
  await sleep(800);
  await aimAt(phone, wallet);
  await tapKey(phone, 'grabR');
  await phone.waitForFunction((id) => window.onguy.game.held.right === id, wallet, { timeout: 20000 });
  await tapKey(phone, 'pocket');
  await phone.waitForFunction(() => window.onguy.game.stash >= 38, null, { timeout: 20000 });
  console.log('pocketed a wallet by touch');

  // A guest asks; a thumb picks the answer.
  await set();
  await phone.evaluate(async () => {
    const { startTalk } = await import('/js/sim/npc.js');
    const g = window.onguy.game;
    const n = g.npcs.find((q) => q.kind === 'guest');
    Object.assign(n, { x: -9.9 + 2.8, z: -2.9, path: [] });
    startTalk(g, n, 'chat');
  });
  await phone.waitForSelector('#dialog:not([hidden])', { timeout: 30000 });
  await frames(phone, 4);
  await shot(phone, '58-phone-conversation');
  console.log('conversation layout', await layout(phone));
  await phone.locator('#dialog-options button').first().tap();
  await phone.waitForFunction(() => !window.onguy.game.prompt, null, { timeout: 30000 });
  console.log('answered by touch');
  await phone.context().close();

  // A phone joins a desktop host.
  const desk = await open('desk', { viewport: { width: 1000, height: 650 } });
  await desk.fill('#name', 'Desk');
  await desk.click('#host');
  await inGame(desk);
  await desk.evaluate(() => window.onguy.voice.setMuted(true));
  const code = await desk.textContent('#invite-code');
  const guest = await open('guest', devices['Pixel 7 landscape']);
  await guest.fill('#name', 'Thumbs');
  await guest.fill('#code', code);
  await guest.locator('#join').scrollIntoViewIfNeeded();
  await guest.locator('#join').tap();
  await inGame(guest);
  await guest.evaluate(() => window.onguy.voice.setMuted(true));
  await desk.evaluate(() => { window.onguy.game.campaign.venue = 'mansion'; window.onguy.game.startHeist(); });
  await guest.waitForFunction(() => window.onguy.client.level.venue.id === 'mansion' && window.onguy.client.snap?.ph === 'alley', null, { timeout: 60000 });
  for (const p of [desk, guest]) {
    await p.waitForFunction(() => [...window.onguy.voice.links.values()].filter((l) => l.nodes?.panner).length === 1, null, { timeout: 30000 });
  }
  assert.equal(await desk.evaluate(() => !!document.querySelector('#touch button')), false, 'desktops get no touch buttons');
  await guest.evaluate(() => {
    const { client } = window.onguy;
    client.rac.place(client.snap.cp[0] + 0.4, 0, client.snap.cp[1], [0, 0, 0]);
  });
  await key(guest, 'use').filter({ hasText: 'Climb in' }).waitFor({ timeout: 20000 });
  await sleep(500);
  await tapKey(guest, 'use');
  await desk.waitForFunction(() => window.onguy.game.coat.length === 1, null, { timeout: 20000 });
  await shot(guest, '57-phone-guest-in-coat');
  console.log('a phone joined a desktop host and climbed into the coat');

  // Crated, the phone can watch the host.
  await tapKey(guest, 'bail');
  await desk.waitForFunction(() => window.onguy.game.coat.length === 0, null, { timeout: 20000 });
  await desk.evaluate(() => {
    const g = window.onguy.game;
    g.phase = 'party';
    for (const n of g.npcs) Object.assign(n, { cooldown: 1e9 });
    const id = [...g.players.keys()][1];
    const guard = g.npcs.find((n) => n.kind === 'guard');
    for (let i = 0; i < 2; i++) { g.players.get(id).stun = 0; g.swat(guard, id); }
  });
  await guest.locator('#spec-start').waitFor({ timeout: 30000 });
  await guest.locator('#spec-start').tap();
  await guest.waitForFunction(() => window.onguy.client.mode === 'spectate', null, { timeout: 30000 });
  await frames(guest, 4);
  await shot(guest, '59-phone-spectating');
  console.log('spectating layout', await layout(guest));
  await guest.locator('#spec-back').tap();
  await guest.waitForFunction(() => !window.onguy.client.spectating);
  console.log('a crated phone watched the others');
} catch (err) {
  console.error('PHONE TEST FAILED:', err.message);
  process.exitCode = 1;
  for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${OUT}/phone-fail-${i}.png` }).catch(() => {});
} finally {
  if (errors.length) {
    console.log('browser errors:\n  ' + [...new Set(errors)].slice(0, 25).join('\n  '));
    process.exitCode = 1;
  }
  await browser.close();
  server.kill();
}
