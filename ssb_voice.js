// node ssb_voice.js <in.wav> <out.wav> [maleFactor=0.80] [snrDb=14] [noise=noise/ssb_band.wav]
// male-ize (resample down: lowers F0 and formants together), SSB processing, noise mix.
const D = require('./dsp');
const [inp, out, mf = '0.80', snr = '14', noiseFile = 'noise/ssb_band.wav'] = process.argv.slice(2);
let { sr, x } = D.readWav(inp);

// 1) Male voice: play at 0.80x speed -> F0 ~200Hz -> ~160Hz and formants -20% (typical M/F ratio)
x = D.resample(x, parseFloat(mf));

// 2) SSB transmitter chain: bass suppression + steep passband 300-2800 Hz
x = D.chain(x, 'hp', 300, sr, 4);                    // 48 dB/oct low cut
x = D.filt(x, D.biquad('lowshelf', 600, sr, 0.7, -8)); // extra bass suppression
x = D.filt(x, D.biquad('peak', 1800, sr, 1.2, 5));     // presence boost (ham mic / EQ)
x = D.chain(x, 'lp', 2800, sr, 6);                   // crystal filter-like 2.8 kHz cut

// 3) speech processor: compression + soft clip, then refilter (clipping adds harmonics)
const env = new Float32Array(x.length); let e = 0;
for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); e = a > e ? e + 0.2 * (a - e) : e * 0.9995; env[i] = e; }
let pk = 0; for (const v of env) pk = Math.max(pk, v);
for (let i = 0; i < x.length; i++) { const g = Math.pow((env[i] + 0.02 * pk) / pk, -0.5); x[i] = Math.tanh(1.5 * x[i] * g / 3) ; }
x = D.chain(D.chain(x, 'hp', 300, sr, 2), 'lp', 2800, sr, 4);
x = D.normalize(x, 0.7);

// 4) noise mix with lead-in/out, slow QSB on the signal
const pad = Math.floor(sr * 0.8), n = x.length + 2 * pad;
let nz = D.readWav(noiseFile).x; const nn = new Float32Array(n); for (let i = 0; i < n; i++) nn[i] = nz[i % nz.length];
const sigRms = D.rms(x), noiseRms = sigRms / Math.pow(10, parseFloat(snr) / 20);
const nm = D.setRms(nn, noiseRms), y = new Float32Array(n);
for (let i = 0; i < n; i++) {
  const t = i / sr, qsb = 0.85 + 0.15 * Math.sin(2 * Math.PI * 0.35 * t);
  const s = (i >= pad && i < pad + x.length) ? x[i - pad] * qsb : 0;
  y[i] = s + nm[i];
}
// receiver AGC-ish final limiter
D.writeWav(out, D.normalize(y.map(v => Math.tanh(v * 1.2)), 0.85), sr);
console.log('written', out, (n / sr).toFixed(1) + 's');
