// Every sound is synthesised, so the game ships without a single audio file.
export class AudioEngine {
  constructor() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    const bus = (level) => {
      const g = this.ctx.createGain();
      g.gain.value = level;
      g.connect(this.master);
      return g;
    };
    this.sfx = bus(0.7);
    this.music = bus(0.16);
    this.voiceBus = bus(1.3);
    this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.mood = '';
    this.beat = 0;
    this.nextBeat = 0;
  }

  resume() {
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  listen(pos, dir) {
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(dir.x, t, 0.02);
      l.forwardY.setTargetAtTime(dir.y, t, 0.02);
      l.forwardZ.setTargetAtTime(dir.z, t, 0.02);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0);
    }
  }

  output(at, volume) {
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    if (!at) {
      gain.connect(this.sfx);
      return gain;
    }
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.refDistance = 2;
    p.rolloffFactor = 1.1;
    p.positionX.value = at.x;
    p.positionY.value = at.y ?? 1;
    p.positionZ.value = at.z;
    gain.connect(p).connect(this.sfx);
    return gain;
  }

  tone(out, { type = 'sine', from, to = from, start = 0, dur = 0.2, vol = 0.4, attack = 0.005 }) {
    const t = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise(out, { start = 0, dur = 0.2, vol = 0.4, type = 'lowpass', freq = 1000, to = freq, q = 1 }) {
    const t = this.ctx.currentTime + start;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // Nonsense speech: a buzzy tone hopping between vowel filters.
  babble(text, at, pitch = 160, volume = 0.8) {
    const out = this.output(at, volume);
    const syllables = Math.min(16, Math.max(2, Math.round(text.length / 3)));
    for (let i = 0; i < syllables; i++) {
      const t = this.ctx.currentTime + i * 0.11;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(pitch * (0.85 + Math.random() * 0.4), t);
      osc.frequency.linearRampToValueAtTime(pitch * (0.8 + Math.random() * 0.45), t + 0.09);
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 5;
      f.frequency.value = [500, 800, 1100, 1500, 2100][Math.floor(Math.random() * 5)];
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.7, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      osc.connect(f).connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  play(name, at = null, volume = 1) {
    if (this.ctx.state !== 'running') return;
    const o = this.output(at, volume);
    const T = (opts) => this.tone(o, opts);
    const N = (opts) => this.noise(o, opts);
    const notes = (list, type, step, dur, vol = 0.3) =>
      list.forEach((f, i) => T({ type, from: f, start: i * step, dur, vol }));
    switch (name) {
      case 'step': N({ dur: 0.07, freq: 500, vol: 0.25 }); break;
      case 'thud': N({ dur: 0.18, freq: 350, vol: 0.7 }); T({ from: 110, to: 50, dur: 0.18, vol: 0.5 }); break;
      case 'smash':
        N({ dur: 0.35, type: 'highpass', freq: 2500, vol: 0.6 });
        for (let i = 0; i < 9; i++) T({ type: 'triangle', from: 1400 + Math.random() * 3800, start: Math.random() * 0.22, dur: 0.12, vol: 0.14 });
        break;
      case 'splat': N({ dur: 0.3, freq: 1400, to: 150, vol: 0.9 }); break;
      case 'pocket': notes([988, 1319], 'square', 0.08, 0.14, 0.18); N({ dur: 0.1, type: 'highpass', freq: 5000, vol: 0.2 }); break;
      case 'chomp': for (let i = 0; i < 3; i++) N({ start: i * 0.11, dur: 0.07, type: 'bandpass', freq: 1200 - i * 200, vol: 0.9, q: 2 }); break;
      case 'bite': N({ dur: 0.05, type: 'bandpass', freq: 2000, vol: 0.5 }); break;
      case 'grab': T({ from: 300, to: 700, dur: 0.08, vol: 0.3 }); break;
      case 'swipe': N({ dur: 0.18, type: 'bandpass', freq: 500, to: 3000, vol: 0.5, q: 2 }); break;
      case 'bonk': T({ type: 'square', from: 220, to: 90, dur: 0.14, vol: 0.35 }); N({ dur: 0.08, freq: 900, vol: 0.5 }); break;
      case 'fall':
        T({ type: 'triangle', from: 1100, to: 180, dur: 0.55, vol: 0.35 });
        for (let i = 0; i < 6; i++) N({ start: 0.5 + i * 0.07 + Math.random() * 0.04, dur: 0.16, freq: 600 + Math.random() * 900, vol: 0.55 });
        this.play('chitter', at, volume);
        break;
      case 'stand': T({ type: 'triangle', from: 220, to: 880, dur: 0.4, vol: 0.3 }); notes([523, 659, 784], 'square', 0.1, 0.16, 0.12); break;
      case 'climb': T({ type: 'triangle', from: 500, to: 900, dur: 0.12, vol: 0.3 }); N({ dur: 0.2, freq: 2500, vol: 0.25 }); break;
      case 'chitter':
        for (let i = 0; i < 6; i++) T({ type: 'square', from: 1200 + Math.random() * 900, to: 900 + Math.random() * 600, start: i * 0.06, dur: 0.05, vol: 0.1 });
        break;
      case 'wobble': T({ type: 'sine', from: 500, to: 800, dur: 0.18, vol: 0.2 }); T({ type: 'sine', from: 800, to: 450, start: 0.18, dur: 0.22, vol: 0.2 }); break;
      case 'gasp': N({ dur: 0.45, type: 'bandpass', freq: 600, to: 2200, vol: 0.5, q: 3 }); break;
      case 'scratch':
        N({ dur: 0.16, type: 'bandpass', freq: 3500, to: 400, vol: 1, q: 4 });
        N({ start: 0.18, dur: 0.22, type: 'bandpass', freq: 500, to: 2800, vol: 0.9, q: 4 });
        for (let i = 0; i < 6; i++) T({ type: 'sawtooth', from: 600, to: 900, start: 0.5 + i * 0.25, dur: 0.22, vol: 0.14 });
        break;
      case 'task': notes([784, 988, 1175, 1568], 'triangle', 0.07, 0.2); break;
      case 'boing': T({ type: 'sine', from: 180, to: 520, dur: 0.1, vol: 0.4 }); T({ type: 'sine', from: 520, to: 200, start: 0.1, dur: 0.25, vol: 0.35 }); break;
      case 'clench': T({ type: 'sine', from: 900, to: 1400, dur: 0.1, vol: 0.25 }); break;
      case 'swat': N({ dur: 0.12, type: 'highpass', freq: 900, vol: 0.9 }); T({ type: 'square', from: 180, to: 60, dur: 0.12, vol: 0.3 }); break;
      case 'caught': notes([392, 370, 349], 'sawtooth', 0.3, 0.3, 0.16); T({ type: 'sawtooth', from: 330, to: 240, start: 0.9, dur: 0.7, vol: 0.16 }); break;
      case 'freed': notes([392, 523, 659, 784], 'square', 0.08, 0.18, 0.14); break;
      case 'start': notes([523, 784], 'sine', 0.15, 0.5, 0.25); break;
      case 'tick': T({ type: 'square', from: 1500, dur: 0.04, vol: 0.12 }); break;
      case 'win': notes([523, 659, 784, 1047, 784, 1047], 'square', 0.13, 0.22, 0.18); break;
      case 'lose': notes([294, 277, 262], 'sawtooth', 0.32, 0.34, 0.18); T({ type: 'sawtooth', from: 247, to: 170, start: 0.96, dur: 0.8, vol: 0.18 }); break;
      case 'click': T({ type: 'square', from: 800, dur: 0.03, vol: 0.1 }); break;
      case 'collapse':
        for (let i = 0; i < 16; i++) {
          N({ start: Math.random() * 0.7, dur: 0.14, type: 'bandpass', freq: 500 + Math.random() * 1400, vol: 0.8, q: 3 });
          T({ type: 'triangle', from: 250 + Math.random() * 500, to: 120, start: Math.random() * 0.8, dur: 0.1, vol: 0.2 });
        }
        break;
      case 'fanfare': notes([523, 523, 523, 698, 880], 'square', 0.11, 0.18, 0.16); break;
      case 'blackout': T({ type: 'sawtooth', from: 400, to: 30, dur: 0.8, vol: 0.3 }); N({ dur: 0.1, freq: 3000, vol: 0.4 }); break;
      case 'shutter': N({ dur: 0.04, type: 'highpass', freq: 3000, vol: 0.9 }); N({ start: 0.09, dur: 0.05, type: 'highpass', freq: 2000, vol: 0.7 }); break;
      case 'clink': notes([2093, 2637, 3136], 'sine', 0.05, 0.4, 0.14); break;
      case 'squeak': notes([2200, 2600, 2100, 2700], 'square', 0.07, 0.06, 0.08); break;
      case 'stink': N({ dur: 1.1, freq: 300, to: 90, vol: 0.9, q: 6 }); T({ type: 'sawtooth', from: 110, to: 55, dur: 0.7, vol: 0.35 }); break;
      case 'slip': T({ type: 'sine', from: 300, to: 1500, dur: 0.35, vol: 0.3 }); N({ start: 0.4, dur: 0.25, freq: 300, vol: 0.9 }); break;
      case 'applause':
        for (let i = 0; i < 55; i++) N({ start: Math.random() * 1.2, dur: 0.035, type: 'bandpass', freq: 900 + Math.random() * 1600, vol: 0.3 });
        break;
      case 'spin': for (let i = 0; i < 12; i++) T({ type: 'square', from: 600 + (i % 3) * 200, start: i * 0.11, dur: 0.04, vol: 0.09 }); break;
      case 'jackpot': notes([784, 988, 1175, 1568, 1175, 1568, 1976, 2349], 'square', 0.09, 0.16, 0.18); break;
      case 'wave': N({ dur: 2.4, freq: 200, to: 1400, vol: 0.8, q: 0.7 }); T({ type: 'sine', from: 70, to: 40, dur: 2, vol: 0.5 }); break;
      case 'alarm': for (let i = 0; i < 6; i++) T({ type: 'square', from: i % 2 ? 660 : 880, start: i * 0.22, dur: 0.2, vol: 0.16 }); break;
      default: break;
    }
  }

  // One key on the piano.
  note(index, at) {
    if (this.ctx.state !== 'running') return;
    const scale = [262, 294, 330, 349, 392, 440, 494, 523];
    const out = this.output(at, 1);
    const f = scale[index % scale.length];
    this.tone(out, { type: 'triangle', from: f, dur: 0.6, vol: 0.45 });
    this.tone(out, { type: 'sine', from: f * 2, dur: 0.3, vol: 0.15 });
  }

  setMood(mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.beat = 0;
    this.nextBeat = this.ctx.currentTime + 0.1;
  }

  // Call every frame: schedules the lounge band a fraction of a second ahead.
  update() {
    if (this.ctx.state !== 'running' || !this.mood) return;
    const panic = this.mood === 'panic';
    const length = panic ? 0.17 : 0.27;
    if (this.nextBeat < this.ctx.currentTime) this.nextBeat = this.ctx.currentTime + 0.05;
    while (this.nextBeat < this.ctx.currentTime + 0.25) {
      const i = this.beat++;
      const start = this.nextBeat - this.ctx.currentTime + (i % 2 ? length * 0.18 : 0); // swing
      this.nextBeat += length;
      const hz = (n) => 440 * 2 ** ((n - 69) / 12);
      const bass = panic ? [40, 40, 41, 41, 40, 40, 46, 45] : [41, 45, 48, 45, 46, 50, 53, 50, 43, 46, 50, 46, 48, 52, 55, 52];
      const chords = panic ? [[64, 70], [65, 71]] : [[65, 69, 72, 76], [65, 70, 74, 77], [67, 70, 74, 77], [67, 70, 72, 76]];
      const quiet = this.mood === 'alley';
      if (i % 2 === 0) this.tone(this.music, { type: 'triangle', from: hz(bass[(i / 2) % bass.length]), start, dur: length * 1.7, vol: quiet ? 0.35 : 0.7 });
      if (quiet) continue;
      this.noise(this.music, { start, dur: i % 4 === 2 ? 0.14 : 0.05, type: 'highpass', freq: 6000, vol: i % 4 === 2 ? 0.35 : 0.15 });
      if (i % 8 === 3 || i % 8 === 6) {
        for (const n of chords[Math.floor(i / 8) % chords.length]) {
          this.tone(this.music, { type: panic ? 'sawtooth' : 'sine', from: hz(n), start, dur: 0.22, vol: panic ? 0.1 : 0.22 });
        }
      }
      if (!panic && i % 32 >= 16 && [0, 3, 4, 6].includes(i % 8)) {
        const lead = [77, 76, 72, 74, 69, 72, 74, 76];
        this.tone(this.music, { type: 'sine', from: hz(lead[(i * 3) % lead.length]), start, dur: 0.3, vol: 0.25, attack: 0.03 });
      }
    }
  }
}
