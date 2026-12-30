// Two crossfaded delay taps sweeping at a different rate than the input: a
// cheap, pleasantly terrible pitch shifter for raccoon voices.
class Squeak extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.5, maxValue: 2, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.buf = new Float32Array(8192);
    this.w = 0;
    this.phase = 0;
  }

  read(delay) {
    const at = (this.w - delay + 8192 * 2) % 8192;
    const i = Math.floor(at);
    const f = at - i;
    return this.buf[i] * (1 - f) + this.buf[(i + 1) % 8192] * f;
  }

  process(inputs, outputs, params) {
    const input = inputs[0][0];
    const output = outputs[0];
    if (!output?.length) return true;
    const out = output[0];
    const ratio = params.ratio[0];
    const size = sampleRate * 0.03;
    for (let i = 0; i < out.length; i++) {
      const sample = input ? input[i] : 0;
      this.buf[this.w] = sample;
      if (Math.abs(ratio - 1) < 0.01) {
        out[i] = sample;
      } else {
        this.phase = (this.phase + (1 - ratio) / size + 1) % 1;
        const other = (this.phase + 0.5) % 1;
        out[i] =
          this.read(this.phase * size + 2) * Math.sin(Math.PI * this.phase) +
          this.read(other * size + 2) * Math.sin(Math.PI * other);
      }
      this.w = (this.w + 1) % 8192;
    }
    for (let c = 1; c < output.length; c++) output[c].set(out);
    return true;
  }
}
registerProcessor('squeak', Squeak);
