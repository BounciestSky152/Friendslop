// Public rooms with real browsers: finding, joining, muting, removing, and
// what a stranger who only knows the room's address can (not) do.
//   node tests/e2e/public.js
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8125;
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
const pages = [];

async function open(name, campaign) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 650 }, permissions: ['microphone'], reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL_);
  if (campaign) {
    await page.evaluate((c) => localStorage.setItem('onguy.campaign', JSON.stringify(c)), campaign);
    await page.reload();
  }
  await page.fill('#name', name);
  pages.push(page);
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const inGame = (page) => page.waitForFunction(() => window.onguy?.client.snap, null, { timeout: 90000 });
const mute = (page) => page.evaluate(() => window.onguy.voice.setMuted(true));
const roomState = (page, slot, state) => page.waitForSelector(`#rooms .room:nth-child(${slot})[data-state="${state}"]`, { timeout: 20000 });
const links = (page, n) => page.waitForFunction(
  (count) => [...window.onguy.voice.links.values()].filter((l) => l.nodes?.panner).length === count,
  n, { timeout: 90000 },
);
async function openPause(page) {
  await page.keyboard.press('Escape');
  await sleep(400);
  if (await page.isHidden('#pause')) await page.keyboard.press('Escape');
  await page.waitForSelector('#pause:not([hidden])', { timeout: 10000 });
}

try {
  await sleep(800);

  // The first one in finds six empty rooms and opens one.
  const host = await open('Bandit', { night: 4, bank: 5000, venue: 'cruise' });
  await host.click('#public');
  await roomState(host, 6, 'empty');
  await shot(host, '40-rooms-empty');
  await host.click('#quick');
  await inGame(host);
  await mute(host);
  const opened = await host.evaluate(() => ({
    slot: window.onguy.session.slot, isHost: window.onguy.session.isHost, open: window.onguy.game.open,
    bank: window.onguy.game.campaign.bank, night: window.onguy.game.night, venue: window.onguy.game.level.venue.id,
    saved: JSON.parse(localStorage.getItem('onguy.campaign')),
  }));
  assert.deepEqual([opened.slot, opened.isHost, opened.open], [1, true, true]);
  assert.deepEqual([opened.bank, opened.night, opened.venue], [0, 1, 'clubhouse']);
  assert.equal(opened.saved.bank, 5000, 'a public room must not touch your own savings');
  console.log('opened public room 1 with a fresh stash');

  // The next one sees it and quick-joins.
  const second = await open('Trashley');
  await second.click('#public');
  await roomState(second, 1, 'open');
  await shot(second, '41-rooms-one-open');
  assert.match(await second.textContent('#rooms .room:nth-child(1) small'), /Bandit.s party · 1\/4/);
  await second.click('#quick');
  await inGame(second);
  await mute(second);
  assert.equal(await second.evaluate(() => window.onguy.session.slot), 1);
  console.log('a stranger quick-joined it');

  // A third picks it from the list.
  const third = await open('Noodle');
  await third.click('#public');
  await roomState(third, 1, 'open');
  await third.click('#room-1');
  await inGame(third);
  await mute(third);
  for (const p of [host, second, third]) await links(p, 2);
  console.log('three strangers, voice connected');

  // Knowing the address is not enough to listen in.
  const lurker = await open('Lurker');
  const heard = await lurker.evaluate(async (port) => {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    const peer = new window.Peer({ host: 'localhost', port, path: '/peer', secure: false });
    await new Promise((r) => peer.on('open', r));
    const call = peer.call('totally-one-guy-public-1', mic);
    let got = false;
    call.on('stream', () => { got = true; });
    await new Promise((r) => setTimeout(r, 8000));
    peer.destroy();
    return got;
  }, PORT);
  assert.equal(heard, false, 'an outsider must not receive the host microphone');
  console.log('an outsider calling the room hears nothing');

  // A failed call used to take the whole connection down.
  await second.evaluate(() => {
    const { session, voice } = window.onguy;
    session.peer.call('totally-one-guy-nobody-here', voice.outgoing());
  });
  await sleep(7500);
  const before = await second.evaluate(() => window.onguy.client.snap.s);
  await sleep(1500);
  assert.ok(await second.evaluate((s) => !window.onguy.session.peer.destroyed && window.onguy.client.snap.s > s, before));
  console.log('a dead call no longer disconnects anybody');

  // Muting is personal.
  await openPause(second);
  await second.locator('.mate', { hasText: 'Bandit' }).locator('button[data-act="mute"]').click();
  assert.equal(await second.evaluate(() => {
    const { voice, session } = window.onguy;
    const hostId = [...voice.blocked][0];
    return voice.blocked.size === 1 && hostId !== session.id && voice.links.get(hostId).nodes.gain.gain.value === 0;
  }), true);
  await shot(second, '42-mute-list');
  console.log('muted a player');

  // The host can show someone the door, and it stays shut.
  await openPause(host);
  await shot(host, '43-host-controls');
  await host.locator('.mate', { hasText: 'Noodle' }).locator('button[data-act="kick"]').click();
  await third.waitForSelector('#gameover:not([hidden])', { timeout: 15000 });
  assert.match(await third.textContent('#gameover-text'), /removed/);
  assert.equal(await third.isHidden('#rejoin'), true);
  await host.waitForFunction(() => window.onguy.game.players.size === 2, null, { timeout: 15000 });
  await third.click('#gameover-back');
  await third.click('#public');
  await roomState(third, 1, 'banned');
  console.log('removed a player, who now sees the door locked');

  // When the host leaves, the rest can carry the room on.
  await host.close();
  await second.waitForSelector('#gameover:not([hidden])', { timeout: 40000 });
  await second.click('#rejoin');
  await inGame(second);
  assert.deepEqual(
    await second.evaluate(() => [window.onguy.session.slot, window.onguy.session.isHost]), [1, true],
  );
  await shot(second, '44-took-over');
  console.log('the next player reopened the room');
} catch (err) {
  console.error('PUBLIC ROOM TEST FAILED:', err.message);
  for (const [i, p] of pages.entries()) await p.screenshot({ path: `${OUT}/public-fail-${i}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (errors.length) {
    console.log('browser errors:\n  ' + [...new Set(errors)].slice(0, 25).join('\n  '));
    process.exitCode = 1;
  }
  await browser.close();
  server.kill();
}
