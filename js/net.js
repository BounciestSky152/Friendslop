// Peer-to-peer rooms. The host's browser runs the game; everyone (including the
// host's own screen) talks to it through the same little message interface.
//
// Private rooms get a random 5-letter code. Public rooms are a handful of
// well-known addresses that anyone may knock on: the first one in hosts it.
const PREFIX = 'totally-one-guy-';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PUBLIC_SLOTS = 6;

export const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => LETTERS[b % LETTERS.length]).join('');

export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

const publicId = (slot) => `${PREFIX}public-${slot}`;

// `npm start` serves its own signalling server; static hosting uses PeerJS's free one.
async function peerOptions() {
  try {
    const res = await fetch('peerconfig.json', { cache: 'no-store' });
    if (res.ok && (await res.json()).local) {
      const secure = location.protocol === 'https:';
      return { host: location.hostname, port: Number(location.port) || (secure ? 443 : 80), path: '/peer', secure };
    }
  } catch {
    // Not served by server.js.
  }
  return {};
}

function openPeer(id, options) {
  return new Promise((resolve, reject) => {
    const peer = id ? new window.Peer(id, options) : new window.Peer(options);
    const fail = (err) => {
      clearTimeout(timer);
      peer.destroy();
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error('Could not reach the matchmaking server.')), 12000);
    peer.once('error', fail);
    peer.once('open', () => {
      clearTimeout(timer);
      peer.off('error', fail);
      // Later hiccups (calling a friend who just left, a blip at the matchmaker)
      // must not take the whole connection down with them.
      peer.on('error', (err) => console.warn('peer:', err.type || err.message));
      resolve(peer);
    });
  });
}

// A worker-backed interval keeps firing when the tab is in the background.
export function every(ms, fn) {
  const source = `setInterval(() => postMessage(0), ${Number(ms)})`;
  const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  worker.onmessage = fn;
  return () => worker.terminate();
}

// No heartbeat for this long means they're gone. Generous, because a slow
// machine can stall for a while when it first draws the house.
const SILENCE = 25000;

class Session {
  constructor(id) {
    this.id = id;
    this.peer = null;
    this.code = '';
    this.slot = 0; // public room number; 0 = private or solo
    this.handlers = {};
  }

  on(event, fn) {
    this.handlers[event] = fn;
  }

  emit(event, ...args) {
    this.handlers[event]?.(...args);
  }
}

export class HostSession extends Session {
  constructor(peer, code, slot = 0) {
    super(peer ? peer.id : 'solo');
    this.isHost = true;
    this.peer = peer;
    this.code = code;
    this.slot = slot;
    this.clients = new Map();
    this.banned = new Set(); // people the host threw out
    this.describe = null; // public rooms tell knockers what's inside
    peer?.on('connection', (conn) => this.accept(conn));
    peer?.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    this.stopPulse = peer && every(2000, () => {
      for (const [id, c] of this.clients) {
        if (performance.now() - c.seen > SILENCE) this.drop(id);
        else if (c.joined && c.fast.open) c.fast.send({ t: 'hb' });
      }
    });
  }

  accept(conn) {
    const id = conn.peer;
    const token = String(conn.metadata?.token || '').slice(0, 64);
    if (conn.label === 'probe') {
      // Somebody browsing the public rooms. Private rooms say nothing.
      conn.on('open', () => {
        if (!this.describe) { conn.close(); return; }
        conn.send({ t: 'info', ...this.describe(), banned: this.banned.has(token) });
        setTimeout(() => conn.close(), 1500);
      });
      return;
    }
    conn.on('open', () => {
      let c = this.clients.get(id);
      if (!c) this.clients.set(id, (c = {}));
      c.seen = performance.now();
      c[conn.label === 'fast' ? 'fast' : 'rel'] = conn;
      if (conn.label !== 'fast') Object.assign(c, { name: conn.metadata?.name, level: conn.metadata?.level, token });
      if (c.rel && c.fast && !c.joined) {
        const inside = [...this.clients.values()].filter((o) => o.joined).length;
        const refusal = this.banned.has(c.token) || this.banned.has(id) ? 'kicked' : inside >= 3 ? 'full' : '';
        if (refusal) {
          c.rel.send({ t: refusal });
          setTimeout(() => this.drop(id), 500);
          return;
        }
        c.joined = true;
        this.emit('join', id, c.name, c.level);
      }
    });
    conn.on('data', (msg) => {
      const c = this.clients.get(id);
      if (!c?.joined) return;
      c.seen = performance.now();
      if (msg?.t !== 'hb') this.emit('client-message', id, msg);
    });
    conn.on('close', () => this.drop(id));
    conn.on('error', () => this.drop(id));
  }

  drop(id) {
    const c = this.clients.get(id);
    if (!c) return;
    this.clients.delete(id);
    c.rel?.close();
    c.fast?.close();
    if (c.joined) this.emit('leave', id);
  }

  kick(id) {
    const c = this.clients.get(id);
    if (!c) return;
    this.banned.add(id);
    if (c.token) this.banned.add(c.token);
    if (c.rel?.open) c.rel.send({ t: 'kicked' });
    setTimeout(() => this.drop(id), 400);
  }

  send(id, msg, fast = false) {
    if (id === this.id) {
      const copy = structuredClone(msg);
      queueMicrotask(() => this.emit('message', copy));
      return;
    }
    const c = this.clients.get(id);
    const conn = c?.joined && (fast ? c.fast : c.rel);
    if (conn?.open) conn.send(msg);
  }

  broadcast(msg, fast = false) {
    this.send(this.id, msg);
    for (const id of this.clients.keys()) this.send(id, msg, fast);
  }

  toHost(msg) {
    const copy = structuredClone(msg);
    queueMicrotask(() => this.emit('client-message', this.id, copy));
  }

  close() {
    this.stopPulse?.();
    this.peer?.destroy();
  }
}

class GuestSession extends Session {
  constructor(peer, rel, fast, code, slot) {
    super(peer.id);
    this.isHost = false;
    this.peer = peer;
    this.rel = rel;
    this.fast = fast;
    this.code = code;
    this.slot = slot;
    // Hold messages until the game is ready to hear them.
    this.backlog = [];
    this.heard = performance.now();
    for (const conn of [rel, fast]) {
      conn.on('data', (msg) => {
        this.heard = performance.now();
        if (msg?.t === 'hb') return;
        if (this.handlers.message) this.emit('message', msg);
        else this.backlog.push(msg);
      });
      conn.on('close', () => this.emit('closed'));
    }
    this.stopPulse = every(2000, () => {
      this.toHost({ t: 'hb' }, true);
      if (performance.now() - this.heard > SILENCE) {
        this.stopPulse();
        this.emit('closed');
      }
    });
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  }

  on(event, fn) {
    super.on(event, fn);
    if (event === 'message') for (const msg of this.backlog.splice(0)) fn(msg);
  }

  toHost(msg, fast = false) {
    const conn = fast ? this.fast : this.rel;
    if (conn.open) conn.send(msg);
  }

  close() {
    this.stopPulse();
    this.peer.destroy();
  }
}

export async function hostRoom() {
  const options = await peerOptions();
  for (let attempt = 0; ; attempt++) {
    const code = randomCode();
    try {
      return new HostSession(await openPeer(PREFIX + code, options), code);
    } catch (err) {
      if (err.type !== 'unavailable-id' || attempt > 3) throw err;
    }
  }
}

export const soloRoom = () => new HostSession(null, '');

async function connectTo(hostId, metadata, { code = '', slot = 0, missing }) {
  const peer = await openPeer(null, await peerOptions());
  const connect = (label, reliable, serialization) =>
    peer.connect(hostId, { label, reliable, serialization, metadata });
  const rel = connect('rel', true, 'binary');
  const fast = connect('fast', false, 'json');
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The room did not answer.')), 15000);
      let open = 0;
      const ok = () => { if (++open === 2) { clearTimeout(timer); resolve(); } };
      rel.on('open', ok);
      fast.on('open', ok);
      peer.on('error', (err) => {
        if (err.type !== 'peer-unavailable') return;
        clearTimeout(timer);
        reject(new Error(missing));
      });
    });
  } catch (err) {
    peer.destroy();
    throw err;
  }
  return new GuestSession(peer, rel, fast, code, slot);
}

export const joinRoom = (code, name, token, level) =>
  connectTo(PREFIX + code, { name, token, level }, { code, missing: `No party with code ${code}.` });

// ------------------------------------------------------------------ public rooms
const tidy = (v, max) => String(v ?? '').slice(0, max);

// Asks every public room who is inside. `onRoom` hears each answer as it comes;
// ruling out an empty room takes the matchmaker a few seconds. With `settle`,
// give up on stragglers that long after finding somewhere with space.
export async function probePublic(token, { onRoom, settle = 0 } = {}) {
  const peer = await openPeer(null, await peerOptions());
  const rooms = Array.from({ length: PUBLIC_SLOTS }, (_, i) => ({ slot: i + 1, state: 'looking' }));
  return new Promise((resolve) => {
    let done = false;
    let early = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(limit);
      clearTimeout(early);
      peer.destroy();
      for (const room of rooms) if (room.state === 'looking') room.state = 'empty';
      resolve(rooms);
    };
    const report = (slot, data) => {
      const room = rooms[slot - 1];
      if (done || room?.state !== 'looking') return;
      Object.assign(room, data);
      onRoom?.(room);
      if (rooms.every((r) => r.state !== 'looking')) finish();
      else if (settle && room.state === 'open' && !early) early = setTimeout(finish, settle);
    };
    const limit = setTimeout(finish, 7500);
    peer.on('error', (err) => {
      const gone = err.type === 'peer-unavailable' && /public-(\d+)/.exec(err.message);
      if (gone) report(Number(gone[1]), { state: 'empty' });
    });
    for (const { slot } of rooms) {
      const conn = peer.connect(publicId(slot), { label: 'probe', serialization: 'json', reliable: true, metadata: { token } });
      conn.on('data', (msg) => {
        if (msg?.t !== 'info') return;
        const players = Number(msg.players) || 0;
        report(slot, {
          state: msg.banned ? 'banned' : players >= 4 ? 'full' : 'open',
          players,
          name: tidy(msg.name, 16),
          venue: tidy(msg.venue, 40),
          night: Number(msg.night) || 1,
          phase: tidy(msg.phase, 10),
        });
      });
    }
  });
}

// Walk into public room `slot`, or (slot 0) the busiest one with space. An
// empty room is opened by whoever gets there first.
export async function enterPublic({ name, token, level, slot = 0 }) {
  const skip = new Set();
  for (let attempt = 0; attempt < 4; attempt++) {
    const rooms = await probePublic(token, { settle: slot ? 0 : 1200 });
    const wanted = rooms.filter((r) => !skip.has(r.slot) && (!slot || r.slot === slot));
    const open = wanted.filter((r) => r.state === 'open').sort((a, b) => b.players - a.players)[0];
    if (open) {
      try {
        return await connectTo(publicId(open.slot), { name, token, level }, { slot: open.slot, missing: 'That room just closed.' });
      } catch {
        skip.add(open.slot);
        continue;
      }
    }
    const empty = wanted.find((r) => r.state === 'empty');
    if (!empty) break;
    try {
      return new HostSession(await openPeer(publicId(empty.slot), await peerOptions()), '', empty.slot);
    } catch (err) {
      if (err.type !== 'unavailable-id') throw err;
      // Somebody beat us to it (look again), or the address is stuck (move on).
      if (attempt > 0) skip.add(empty.slot);
    }
  }
  throw new Error(slot ? `Public room ${slot} is not available right now.` : 'Every public room is full. Try again in a minute.');
}
