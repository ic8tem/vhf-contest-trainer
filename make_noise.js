// Generates the background noises into ./noise
const D = require('./dsp'); const fs = require('fs');
const SR = 16000, SEC = 30, N = SR * SEC;
fs.mkdirSync('noise', { recursive: true });

// 1) pure white noise
D.writeWav('noise/white.wav', D.setRms(D.white(N), 0.2), SR);

// 2) pink noise (reference)
D.writeWav('noise/pink.wav', D.setRms(D.pink(N), 0.2), SR);

// 3) SSB band noise: white noise through receiver passband 300-2800 Hz, slight hiss peak ~2 kHz
let ssb = D.chain(D.chain(D.white(N), 'hp', 300, SR, 4), 'lp', 2800, SR, 4);
ssb = D.filt(ssb, D.biquad('peak', 2000, SR, 1, 3));
D.writeWav('noise/ssb_band.wav', D.setRms(ssb, 0.15), SR);

// 4) AM background: wider band (~100-4500 Hz) noise, 50 Hz hum + harmonics,
//    slow fading (QSB), crackles (QRN static) and a faint heterodyne whistle.
let am = D.chain(D.chain(D.pink(N), 'hp', 100, SR, 2), 'lp', 4500, SR, 3);
am = D.setRms(am, 0.12);
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fade = 0.75 + 0.25 * Math.sin(2 * Math.PI * 0.13 * t) * Math.sin(2 * Math.PI * 0.031 * t + 1);
  const hum = 0.02 * Math.sin(2 * Math.PI * 50 * t) + 0.012 * Math.sin(2 * Math.PI * 100 * t) + 0.006 * Math.sin(2 * Math.PI * 150 * t);
  const het = 0.006 * Math.sin(2 * Math.PI * (1170 + 3 * Math.sin(2 * Math.PI * 0.2 * t)) * t);
  am[i] = am[i] * fade + hum + het;
}
// crackles: decaying bandpassed impulses, Poisson ~4/s
let imp = new Float32Array(N);
for (let i = 0; i < N; i++) if (D.rnd() < 4 / SR) { const a = (0.2 + 0.6 * D.rnd()) * (D.rnd() < .5 ? -1 : 1), L = Math.floor(SR * (0.002 + 0.02 * D.rnd()));
  for (let k = 0; k < L && i + k < N; k++) imp[i + k] += a * D.gauss() * Math.exp(-k / (L / 4)); }
imp = D.chain(imp, 'lp', 4000, SR, 2);
for (let i = 0; i < N; i++) am[i] += imp[i];
D.writeWav('noise/am_background.wav', D.normalize(am, 0.8), SR);
console.log('ok');
