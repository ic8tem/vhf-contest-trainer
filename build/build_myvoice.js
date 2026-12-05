// My own voice for my transmissions: WAV files named after what they say -> voices/my_voice.bin + an entry in voices/index.json
//   node build/build_myvoice.js [folder]      (default tools/myvoice)
// Names: A..Z, 0..9, 59, IS-OK (okay), PSE-RPT-NR, and optionally CQ, QRZ, TU, TNX, NR, LOC, AGN, PSE, QSL, ROGER, SLASH, PORT, CORR, YOUARE, MYCALL.
// Any WAV (mono/stereo, 16 bit, any rate). Silence at the ends is trimmed, level normalized, resampled to 8 kHz.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), DIR = process.argv[2] || path.join(ROOT, 'tools', 'myvoice');
const OUT_SR = 8000, ID = 'my_voice';
const NAME = { '59': ['P_59'], 'IS-OK': ['P_QSL', 'P_ROGER', 'P_YES'], 'PSE-RPT-NR': ['X_PSE_RPT_NR'], CQ: ['P_CQ'], QRZ: ['P_QRZ'], TU: ['P_TU'], TNX: ['P_TNX'],
  NR: ['P_NUMBER'], LOC: ['P_LOCATOR'], AGN: ['P_AGAIN'], PSE: ['P_PSE'], QSL: ['P_QSL'], ROGER: ['P_ROGER'], SLASH: ['P_SLASH'], PORT: ['P_PORT'],
  CORR: ['P_CORR'], YOUARE: ['P_YOUARE'], MYCALL: ['P_MYCALL'], THANK: ['P_TNX'], STROKE: ['P_SLASH#2'],
  // whole CQ with my call (used only when MY CALL is the one recorded): short for the run, long now and then
  'CQTEST-CORTO': ['X_CQ_SHORT'], 'CQTEST-LUNGO': ['X_CQ_LONG'] };
// files in a subfolder (e.g. it/) get the folder as prefix: it/7.wav -> it:D_7 (Italian numbers)
function keysFor(base) {
  const b = base.toUpperCase();
  if (/^[A-Z]$/.test(b)) return ['L_' + b];
  if (/^\d$/.test(b)) return ['D_' + b];
  return NAME[b] || null;
}
function readWav(f) {
  const b = fs.readFileSync(f);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV: ' + f);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + n);
    p += 8 + n + (n & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error('need 16-bit PCM: ' + f);
  const n = data.length / 2 / fmt.ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < fmt.ch; c++) s += data.readInt16LE((i * fmt.ch + c) * 2); x[i] = s / fmt.ch / 32768; }
  return { x, sr: fmt.sr };
}
function lowpass(x, sr, fc) {             // 4th order Butterworth (two biquads)
  const w = 2 * Math.PI * fc / sr, c = Math.cos(w);
  for (const q of [0.5412, 1.3066]) {
    const al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = (1 - c) / 2 / a0, b1 = (1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; x[i] = v; }
  }
}
function resample(x, sr) {
  if (sr > OUT_SR) lowpass(x, sr, OUT_SR * 0.45);
  const n = Math.floor(x.length * OUT_SR / sr), y = new Float32Array(n);
  for (let j = 0; j < n; j++) { const t = j * sr / OUT_SR, a = Math.floor(t), f = t - a; y[j] = x[a] * (1 - f) + (x[Math.min(a + 1, x.length - 1)] || 0) * f; }
  return y;
}
function trim(x) {                        // cut silence at the ends (20 ms frames below -40 dB of the peak), keep 30 ms margin
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
  const F = OUT_SR * 0.02, th = pk * 0.01, loud = (s) => { let m = 0; for (let i = s; i < Math.min(x.length, s + F); i++) m = Math.max(m, Math.abs(x[i])); return m > th; };
  let a = 0; while (a < x.length && !loud(a)) a += F;
  let b = x.length; while (b > a && !loud(b - F)) b -= F;
  const m = OUT_SR * 0.03; return x.subarray(Math.max(0, a - m), Math.min(x.length, b + m));
}
const files = [];
for (const e of fs.readdirSync(DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (e.isFile() && /\.wav$/i.test(e.name)) files.push(e.name);
  if (e.isDirectory()) for (const f of fs.readdirSync(path.join(DIR, e.name)).sort()) if (/\.wav$/i.test(f)) files.push(e.name + '/' + f);
}
const parts = [], clips = {}; let off = 0;
for (const f of files) {
  const sub = f.includes('/') ? f.split('/')[0] + ':' : '';
  const keys = (keysFor(path.basename(f, path.extname(f))) || []).map(k => sub + k);
  if (!keys.length) { console.log('skip (unknown name):', f); continue; }
  const { x, sr } = readWav(path.join(DIR, f));
  let y = trim(resample(x, sr));
  let rms = 0; for (const v of y) rms += v * v; rms = Math.sqrt(rms / y.length);
  const g = 0.12 / Math.max(rms, 1e-4); let pk = 0;
  for (const v of y) pk = Math.max(pk, Math.abs(v * g));
  const gg = pk > 0.95 ? g * 0.95 / pk : g;
  const pcm = new Int16Array(y.length); for (let i = 0; i < y.length; i++) pcm[i] = Math.round(Math.max(-1, Math.min(1, y[i] * gg)) * 32767);
  parts.push(pcm); for (const k of keys) clips[k] = [off, pcm.length]; off += pcm.length;
  console.log(f.padEnd(16), keys.join(','), (pcm.length / OUT_SR).toFixed(2) + ' s');
}
const all = new Int16Array(off); let p = 0; for (const a of parts) { all.set(a, p); p += a.length; }
fs.writeFileSync(path.join(ROOT, 'app', 'web', 'voices', ID + '.bin'), Buffer.from(all.buffer));
const idx = path.join(ROOT, 'app', 'web', 'voices', 'index.json'), m = JSON.parse(fs.readFileSync(idx, 'utf8'));
// lang 'mine': never used for the other stations; missing words come from the fallback voice
m.voices[ID] = { lang: 'mine', fallback: 'en_joe', clips: { slow: clips, normal: clips, fast: clips } };
fs.writeFileSync(idx, JSON.stringify(m));
console.log(`${Object.keys(clips).length} clips, ${(off / OUT_SR).toFixed(1)} s -> voices/${ID}.bin`);
