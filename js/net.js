// Peer-to-peer rooms. The host's browser runs the game; everyone (including the
// host's own screen) talks to it through the same little message interface.
const PREFIX = 'totally-one-guy-';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => LETTERS[b % LETTERS.length]).join('');

export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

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
    const timer = setTimeout(() => { peer.destroy(); reject(new Error('Could not reach the matchmaking server.')); }, 12000);
    peer.once('open', () => { clearTimeout(timer); resolve(peer); });
    peer.once('error', (err) => { clearTimeout(timer); peer.destroy(); reject(err); });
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
  constructor(peer, code) {
    super(peer ? peer.id : 'solo');
    this.isHost = true;
    this.peer = peer;
    this.code = code;
    this.clients = new Map();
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
    conn.on('open', () => {
      let c = this.clients.get(id);
      if (!c) this.clients.set(id, (c = {}));
      c.seen = performance.now();
      c[conn.label === 'fast' ? 'fast' : 'rel'] = conn;
      if (conn.label !== 'fast') c.name = conn.metadata?.name;
      if (c.rel && c.fast && !c.joined) {
        if (this.clients.size > 3) {
          c.rel.send({ t: 'full' });
          setTimeout(() => this.drop(id), 500);
          return;
        }
        c.joined = true;
        this.emit('join', id, c.name);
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
  constructor(peer, rel, fast, code) {
    super(peer.id);
    this.isHost = false;
    this.peer = peer;
    this.rel = rel;
    this.fast = fast;
    this.code = code;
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

export async function joinRoom(code, name) {
  const peer = await openPeer(null, await peerOptions());
  const hostId = PREFIX + code;
  const connect = (label, reliable, serialization) =>
    peer.connect(hostId, { label, reliable, serialization, metadata: { name } });
  const rel = connect('rel', true, 'binary');
  const fast = connect('fast', false, 'json');
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The room did not answer. Check the code.')), 15000);
      let open = 0;
      const ok = () => { if (++open === 2) { clearTimeout(timer); resolve(); } };
      rel.on('open', ok);
      fast.on('open', ok);
      peer.on('error', (err) => {
        clearTimeout(timer);
        reject(err.type === 'peer-unavailable' ? new Error(`No party with code ${code}.`) : err);
      });
    });
  } catch (err) {
    peer.destroy();
    throw err;
  }
  return new GuestSession(peer, rel, fast, code);
}
