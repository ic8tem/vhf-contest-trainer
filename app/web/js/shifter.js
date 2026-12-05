// AudioWorklet: SSB-style frequency shifter (Hilbert transform + complex mixing).
// The 'shift' parameter (Hz) follows the receiver tuning live: shift = station freq - VFO.
class Shifter extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'shift', defaultValue: 0, automationRate: 'k-rate' }]; }
  constructor() {
    super();
    const N = 127, M = (N - 1) / 2;
    this.M = M; this.N = N;
    // odd taps only (even ones are zero for a Hilbert FIR), Blackman window
    this.taps = []; this.idx = [];
    for (let n = 0; n < N; n++) { const k = n - M; if (k % 2) {
      const w = 0.42 + 0.5 * Math.cos(Math.PI * k / M) + 0.08 * Math.cos(2 * Math.PI * k / M);
      this.taps.push((2 / (Math.PI * k)) * w); this.idx.push(n); } }
    this.buf = new Float32Array(256); this.pos = 0; this.ph = 0;
  }
  process(inputs, outputs, params) {
    const inp = inputs[0][0], out = outputs[0][0];
    // once the transmission has ended (source disconnected) let the node die, otherwise
    // every over ever played keeps running and the audio thread slowly chokes
    if (!inp) return !this.started;
    this.started = true;
    if (!out) return true;
    const shift = params.shift[0];
    // a USB receiver hears nothing far outside its passband (also avoids aliasing at 16 kHz)
    if (shift < -2600 || shift > 3400) { out.fill(0); for (let i = 0; i < out.length; i++) { this.buf[this.pos] = inp ? inp[i] : 0; this.pos = (this.pos + 1) & 255; } return true; }
    const dph = 2 * Math.PI * shift / sampleRate, B = this.buf, mask = 255;
    for (let i = 0; i < out.length; i++) {
      B[this.pos] = inp ? inp[i] : 0;
      let q = 0; for (let j = 0; j < this.taps.length; j++) q += this.taps[j] * B[(this.pos - this.idx[j]) & mask];
      const xd = B[(this.pos - this.M) & mask];
      out[i] = xd * Math.cos(this.ph) - q * Math.sin(this.ph);
      this.ph += dph; if (this.ph > 6.283185307) this.ph -= 6.283185307; else if (this.ph < -6.283185307) this.ph += 6.283185307;
      this.pos = (this.pos + 1) & mask;
    }
    return true;
  }
}
registerProcessor('shifter', Shifter);

// Tap for the CW Skimmer: sends the receiver audio to the page in blocks, with the absolute frame
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4096); this.n = 0; this.f0 = 0; }
  process(inputs) {
    const inp = inputs[0] && inputs[0][0];
    if (!inp) return true;
    if (this.n === 0) this.f0 = currentFrame;
    this.buf.set(inp, this.n); this.n += inp.length;
    if (this.n + 128 > this.buf.length) { this.port.postMessage({ f: this.f0, d: this.buf.slice(0, this.n) }); this.n = 0; }
    return true;
  }
}
registerProcessor('tap', Tap);
