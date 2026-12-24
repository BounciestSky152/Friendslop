// Microphone level (the "mouth" and the stealth meter) and proximity voice chat.
export class Voice {
  constructor(audio) {
    this.audio = audio;
    this.stream = null;
    this.level = 0;
    this.muted = false;
    this.floor = 0.012;
    this.links = new Map(); // peerId -> audio graph
    this.allowed = new Set(); // who is in our room
    this.waiting = new Map(); // calls from people we don't know (yet)
    this.blocked = new Set(); // people this player muted
    this.analyser = null;
    this.data = null;
    this.worklet = null;
    this.failed = '';
  }

  async init() {
    const ctx = this.audio.ctx;
    this.worklet = ctx.audioWorklet?.addModule(new URL('./pitch-worklet.js', import.meta.url)).then(() => true).catch(() => false);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        // No auto gain: whispering has to stay quieter than screaming.
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
    } catch {
      this.failed = 'No microphone: you can still play, with text chat and canned replies.';
      return false;
    }
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.data = new Float32Array(this.analyser.fftSize);
    ctx.createMediaStreamSource(this.stream).connect(this.analyser);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
  }

  // 0 = silent, ~0.3 = talking, 1 = screaming.
  sample(dt) {
    let raw = 0;
    if (this.analyser && !this.muted) {
      this.analyser.getFloatTimeDomainData(this.data);
      let sum = 0;
      for (const v of this.data) sum += v * v;
      const rms = Math.sqrt(sum / this.data.length);
      // Learn the room noise: fall fast, creep up slowly.
      this.floor = rms < this.floor ? rms : this.floor + (Math.min(rms, 0.03) - this.floor) * dt * 0.05;
      raw = Math.min(1, Math.max(0, rms - this.floor * 2.2 - 0.006) * 6.5);
    }
    this.level = raw > this.level ? raw : this.level + (raw - this.level) * Math.min(1, dt * 9);
    return this.level;
  }

  outgoing() {
    if (this.stream) return this.stream;
    this.silent ||= this.audio.ctx.createMediaStreamDestination().stream;
    return this.silent;
  }

  attach(peer) {
    if (!peer) return;
    this.peer = peer;
    peer.on('call', (call) => {
      // Anyone who knows our address can ring it, and public room addresses are
      // no secret. Only pick up for people the host says are in the room.
      this.waiting.get(call.peer)?.close();
      this.waiting.set(call.peer, call);
      setTimeout(() => {
        if (this.waiting.get(call.peer) !== call) return;
        this.waiting.delete(call.peer);
        call.close();
      }, 15000);
      this.admit();
    });
  }

  // The room's current members, from the host.
  allow(ids) {
    this.allowed = new Set(ids);
    this.admit();
  }

  admit() {
    for (const [id, call] of this.waiting) {
      if (!this.allowed.has(id)) continue;
      this.waiting.delete(id);
      call.answer(this.outgoing());
      this.wire(call);
    }
  }

  block(id, blocked) {
    if (blocked) this.blocked.add(id);
    else this.blocked.delete(id);
    const gain = this.links.get(id)?.nodes?.gain;
    if (gain) gain.gain.value = blocked ? 0 : 1;
  }

  call(id) {
    if (!this.peer || this.links.has(id)) return;
    const call = this.peer.call(id, this.outgoing());
    if (call) this.wire(call);
  }

  wire(call) {
    const id = call.peer;
    this.hangUp(id);
    const link = { call, nodes: null };
    this.links.set(id, link);
    call.on('stream', async (stream) => {
      if (link.nodes || this.links.get(id) !== link) return;
      link.nodes = {};
      const ctx = this.audio.ctx;
      // Chrome only feeds remote audio into WebAudio if an element also plays it.
      const element = new Audio();
      element.srcObject = stream;
      element.muted = true;
      element.play().catch(() => {});
      const source = ctx.createMediaStreamSource(stream);
      const shift = (await this.worklet) ? new AudioWorkletNode(ctx, 'squeak') : ctx.createGain();
      const muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = 18000;
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.6;
      panner.rolloffFactor = 1.4;
      const gain = ctx.createGain();
      gain.gain.value = this.blocked.has(id) ? 0 : 1;
      source.connect(shift).connect(muffle).connect(panner).connect(gain).connect(this.audio.voiceBus);
      link.nodes = { element, source, shift, muffle, panner, gain };
    });
    call.on('close', () => this.hangUp(id, call));
    call.on('error', () => this.hangUp(id, call));
  }

  hangUp(id, only) {
    const link = this.links.get(id);
    if (!link || (only && link.call !== only)) return;
    this.links.delete(id);
    link.nodes?.source?.disconnect();
    link.nodes?.gain?.disconnect();
    link.call.close();
  }

  // Place a friend's voice in the world.
  place(id, { x, y, z, squeaky, muffled }) {
    const n = this.links.get(id)?.nodes;
    if (!n?.panner) return;
    const t = this.audio.ctx.currentTime;
    n.panner.positionX.setTargetAtTime(x, t, 0.03);
    n.panner.positionY.setTargetAtTime(y, t, 0.03);
    n.panner.positionZ.setTargetAtTime(z, t, 0.03);
    n.muffle.frequency.setTargetAtTime(muffled ? 900 : 18000, t, 0.1);
    n.shift.parameters?.get('ratio').setTargetAtTime(squeaky ? 1.55 : 1, t, 0.02);
  }

  close() {
    for (const id of [...this.links.keys()]) this.hangUp(id);
    this.stream?.getTracks().forEach((t) => t.stop());
  }
}
