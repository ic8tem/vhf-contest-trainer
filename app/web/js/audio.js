// Audio engine: voice clip library, SSB transmitter model (filtering, compression, mistuning,
// QSB), and a receiver with band noise, QRN crackles, AGC and 300-2800 Hz IF filter.
const Audio = (() => {
  const SR = 8000;
  let ctx, rxIn, agc, master, meter, noiseGain, monitorGain, manifest, banks = {};
  const active = new Set();       // transmissions currently on air {t0,t1,amp}
  let txMute = false, burstLevel = 0, burstGain = null, burstCur = null, noiseLevel = 1, baseNoise = 0.07, vfo = 144300000, hasWorklet = false;

  // ---------- small DSP helpers (8 kHz) ----------
  function biquad(type, f0, Q = 0.707, gainDb = 0) {
    const A = Math.pow(10, gainDb / 40), w = 2 * Math.PI * f0 / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  function filt(x, [b0, b1, b2, a1, a2], n = 1) {
    for (let k = 0; k < n; k++) {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; x[i] = v; }
    }
    return x;
  }
  // Hilbert FIR (odd taps, Hamming window) for SSB-style frequency shifting
  const HT = (() => { const N = 101, h = new Float32Array(N), M = (N - 1) / 2;
    for (let n = 0; n < N; n++) { const k = n - M; h[n] = k % 2 ? (2 / (Math.PI * k)) * (0.54 + 0.46 * Math.cos(Math.PI * k / M)) : 0; } return { h, M }; })();
  function freqShift(x, hz) {
    if (Math.abs(hz) < 1) return x;
    const { h, M } = HT, y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      let q = 0; for (let k = 1; k < h.length; k += 2) { const j = i - k + M; if (j >= 0 && j < x.length) q += h[k] * x[j]; }
      const ph = 2 * Math.PI * hz * i / SR;
      y[i] = x[i] * Math.cos(ph) - q * Math.sin(ph);
    }
    return y;
  }
  function resample(x, ratio) {
    const n = Math.floor(x.length / ratio), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i * ratio, k = t | 0, f = t - k; y[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; }
    return y;
  }
  // Formant shift (vocal-tract length) without changing pitch or speed: per 32 ms frame the
  // LPC envelope is moved by factor k (k>1 = shorter tract, brighter; k<1 = deeper) while the
  // harmonic fine structure stays. sqrt-Hann analysis/synthesis, 50% overlap.
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
          re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  function lpc(f, p) {
    const r = new Float64Array(p + 1);
    for (let l = 0; l <= p; l++) { let s = 0; for (let i = l; i < f.length; i++) s += f[i] * f[i - l]; r[l] = s; }
    r[0] *= 1.0001; if (r[0] < 1e-9) return null;                     // silence / white-noise correction
    const a = new Float64Array(p + 1); a[0] = 1; let e = r[0];
    for (let i = 1; i <= p; i++) {
      let s = r[i]; for (let j = 1; j < i; j++) s += a[j] * r[i - j];
      const k = -s / e, t = a.slice();
      for (let j = 1; j < i; j++) a[j] = t[j] + k * t[i - j];
      a[i] = k; e *= 1 - k * k; if (e <= 0) return null;
    }
    return a;
  }
  function absA(a, w) { let re = 0, im = 0; for (let k = 0; k < a.length; k++) { re += a[k] * Math.cos(w * k); im -= a[k] * Math.sin(w * k); } return Math.hypot(re, im); }
  function formantShift(x, k) {
    if (!k || Math.abs(k - 1) < 0.01) return x;
    const N = 256, H = N / 2, P = 10, win = new Float32Array(N), y = new Float32Array(x.length + N);
    for (let i = 0; i < N; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    const re = new Float64Array(N), im = new Float64Array(N), fr = new Float64Array(N), g = new Float64Array(H + 1);
    for (let s = -H; s < x.length; s += H) {
      for (let i = 0; i < N; i++) { const v = (x[s + i] || 0) * win[i]; fr[i] = v; re[i] = v; im[i] = 0; }
      const a = lpc(fr, P);
      if (a) {
        fft(re, im, false);
        for (let b = 0; b <= H; b++) {
          const w = Math.PI * b / H, ga = absA(a, w) / absA(a, Math.min(Math.PI, w / k));
          g[b] = Math.min(4, Math.max(0.25, ga));                        // limit to +-12 dB
        }
        for (let b = 0; b <= H; b++) { re[b] *= g[b]; im[b] *= g[b]; if (b && b < H) { re[N - b] *= g[b]; im[N - b] *= g[b]; } }
        fft(re, im, true);
      }
      for (let i = 0; i < N; i++) { const j = s + i; if (j >= 0) y[j] += re[i] * win[i]; }
    }
    return y.subarray(0, x.length);
  }
  const gauss = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(2 * Math.PI * Math.random());

  // ---------- init ----------
  async function init() {
    // compatibility mode: native device rate (some drivers stay silent with a 16 kHz context)
    const native = localStorage.getItem('vcs_native') === '1';
    try { ctx = native ? new AudioContext() : new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' }); } catch (e) { ctx = new AudioContext(); }
    const sink = localStorage.getItem('vcs_sink');
    if (sink && ctx.setSinkId) try { await ctx.setSinkId(sink); } catch (e) { console.warn('sink', e); }   // 16 kHz keeps the DSP light; browser resamples to the device
    try { await ctx.audioWorklet.addModule('js/shifter.js'); hasWorklet = true; } catch (e) { console.warn('no worklet', e); }
    manifest = await (await fetch('voices/index.json')).json();
    // receiver chain: rxIn -> IF filter -> agc -> master -> out
    rxIn = ctx.createGain();
    let node = rxIn;
    for (const [t, f] of [['highpass', 300], ['highpass', 300], ['lowpass', 2800], ['lowpass', 2800], ['lowpass', 2800]]) {
      const b = ctx.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = 0.707; node.connect(b); node = b;
    }
    cwBp = [];                                                   // CW filter: two band-pass stages on the pitch, all-pass when off
    for (let i = 0; i < 2; i++) { const b = ctx.createBiquadFilter(); b.type = 'allpass'; b.frequency.value = 600; node.connect(b); node = b; cwBp.push(b); }
    agc = ctx.createGain(); master = ctx.createGain(); master.gain.value = 0.9;
    node.connect(agc); agc.connect(master); master.connect(ctx.destination);
    if (hasWorklet && typeof Skimmer !== 'undefined') Skimmer.attach(ctx, agc);   // CW Skimmer listens to what I hear
    meter = ctx.createAnalyser(); meter.fftSize = 1024; master.connect(meter);   // output level (S-meter / diagnostics)
    monitorGain = ctx.createGain(); monitorGain.gain.value = 0.35; monitorGain.connect(master);

    // band noise: gaussian + QRN crackles + faint 50 Hz-ish hum components, 12 s loop
    const n = SR * 12, buf = ctx.createBuffer(1, n, SR), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = gauss() * baseNoise;
    for (let i = 0; i < n; i++) if (Math.random() < 3 / SR) { const a = baseNoise * (2 + 6 * Math.random()), L = (SR * (0.002 + 0.015 * Math.random())) | 0;
      for (let k = 0; k < L && i + k < n; k++) d[i + k] += a * gauss() * Math.exp(-k / (L / 4)); }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    noiseGain = ctx.createGain(); src.connect(noiseGain); noiseGain.connect(rxIn); src.start();
    burstGain = ctx.createGain(); burstGain.connect(rxIn); setInterval(burstTick, 1000);
    setInterval(agcTick, 40);
  }
  // ---------- intermittent noises (RUMORI INTERMITTENTI) ----------
  // Local interference that comes and goes: electric fence ticks, a car passing (ignition),
  // power-line arcing (100 Hz buzz), a drifting birdie, splatter of a strong local station,
  // a switching power supply. Each event is rendered once at 8 kHz and played through the receiver.
  const rnd = (a, b) => a + (b - a) * Math.random();
  function burstRender(kind) {
    const B = baseNoise, fade = (d, n, t) => Math.min(1, t / (0.3 * SR), (n - t) / (0.3 * SR));
    let dur, d, n;
    const mk = (sec) => { dur = sec; n = (SR * sec) | 0; d = new Float32Array(n); };
    const click = (at, amp, len, ring) => {           // impulse with a short damped ringing
      const L = (SR * len) | 0, w = 2 * Math.PI * ring / SR;
      for (let k = 0; k < L * 4 && at + k < n; k++) d[at + k] += amp * Math.exp(-k / L) * (0.6 * gauss() + Math.sin(w * k));
    };
    if (kind === 'fence') {                            // recinto elettrico: a tick every ~1.2 s
      mk(rnd(20, 90)); const per = rnd(0.9, 1.6), amp = B * rnd(5, 12), ring = rnd(600, 2000);
      for (let t = rnd(0, per); t < dur; t += per * rnd(0.97, 1.03)) click((t * SR) | 0, amp * rnd(0.8, 1.1), rnd(0.001, 0.003), ring);
    } else if (kind === 'ignition') {                  // auto che passa: pulse train following the rpm, loud then gone
      mk(rnd(6, 15)); const amp = B * rnd(4, 10), ring = rnd(800, 2400), mid = rnd(0.35, 0.65) * dur, wid = dur * rnd(0.18, 0.3);
      let rpm = rnd(25, 45);
      for (let t = 0; t < dur;) { rpm = Math.min(70, Math.max(18, rpm + rnd(-1.2, 1.4))); t += 1 / rpm;
        const e = Math.exp(-(((t - mid) / wid) ** 2)); if (e > 0.02) click((t * SR) | 0, amp * e * rnd(0.6, 1), rnd(0.0005, 0.0015), ring); }
    } else if (kind === 'powerline') {                 // scarica su una linea elettrica: crackle locked to 100 Hz
      mk(rnd(3, 20)); let a = 0, tgt = 1, p = rnd(0.4, 0.9);
      for (let h = 0; h * 0.01 < dur; h++) { if (h % 30 === 0) tgt = rnd(0.2, 1); a += 0.05 * (tgt - a);
        if (Math.random() < p) click(((h * 0.01 + rnd(0, 0.0005)) * SR) | 0, B * 6 * a, rnd(0.0005, 0.002), rnd(300, 1500)); }
    } else if (kind === 'birdie') {                    // portante che scivola nel filtro
      mk(rnd(8, 30)); const f0 = rnd(300, 2700), f1 = Math.min(2700, Math.max(300, f0 + rnd(-900, 900))), amp = B * rnd(1.5, 5), wob = rnd(0, 6);
      let ph = 0; for (let t = 0; t < n; t++) { const f = f0 + (f1 - f0) * t / n + wob * Math.sin(2 * Math.PI * 0.7 * t / SR); ph += 2 * Math.PI * f / SR; d[t] = amp * Math.sin(ph); }
    } else if (kind === 'splatter') {                  // splatter di una stazione forte vicina: hiss that follows speech
      mk(rnd(4, 12)); const amp = B * rnd(1.5, 4); let e = 0, g = 0, nx = 0;
      for (let t = 0; t < n; t++) { if (t % 400 === 0) g = Math.random() < 0.75 ? rnd(0.3, 1) : 0; e += 0.004 * (g - e); nx = 0.6 * nx + gauss(); d[t] = amp * e * nx * 0.6; }
    } else {                                           // alimentatore switching: buzz with harmonics, switching on and off
      mk(rnd(10, 40)); const f = rnd(150, 600), amp = B * rnd(1, 3); let on = 1, ph = 0, k = 0;
      for (let t = 0; t < n; t++) { if (t % 800 === 0 && Math.random() < 0.15) on = 1 - on; k += 0.002 * (on - k); ph += f / SR; const x = ph % 1; d[t] = amp * k * (x < 0.08 ? 1 : -0.087); }
    }
    for (let t = 0; t < n; t++) d[t] *= fade(dur, n, t);
    return { d, dur };
  }
  function burstTick() {
    if (!ctx || !burstLevel || ctx.state !== 'running') return;
    if (burstCur && ctx.currentTime < burstCur.end) return;
    if (Math.random() > (burstLevel >= 2 ? 1 / 25 : 1 / 80)) return;      // on average one every 25 s / 80 s
    const kinds = ['fence', 'fence', 'ignition', 'ignition', 'powerline', 'birdie', 'splatter', 'switching'];
    const { d, dur } = burstRender(kinds[(Math.random() * kinds.length) | 0]);
    const buf = ctx.createBuffer(1, d.length, SR); buf.copyToChannel(d, 0);
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(burstGain);
    const t0 = ctx.currentTime + 0.05; s.start(t0); burstCur = { src: s, end: t0 + dur };
  }
  function burstStop() { if (burstCur) { try { burstCur.src.stop(); } catch (e) {} burstCur = null; } }
  async function bank(id) {
    if (!banks[id]) banks[id] = (async () => new Int16Array(await (await fetch('voices/' + id + '.bin')).arrayBuffer()))();
    return banks[id];
  }
  const voicesFor = (lang) => Object.keys(manifest.voices).filter(v => manifest.voices[v].lang === lang);
  const CLIP = { vslow: 'slow', vfast: 'fast', mixed: 'normal' }, cs = (s) => CLIP[s] || s;
  const hasClip = (voice, speed, key) => !!manifest.voices[voice]?.clips[cs(speed)]?.[key];
  const hasVoice = (id) => !!manifest.voices[id];

  // tokens: array of clip keys, numbers = silence in ms
  // style (optional): { lilt 0..1 sing-song, age 0..1 older voice } — see prosody()
  async function compose(voice, speed, tokens, style) {
    const pcm = await bank(voice), clips = manifest.voices[voice].clips[cs(speed)], items = [];
    const fb = manifest.voices[voice].fallback, fbPcm = fb ? await bank(fb) : null, fbClips = fb ? manifest.voices[fb].clips[cs(speed)] : null;
    for (const t of tokens) {
      if (typeof t === 'number') { items.push({ sil: (SR * t / 1000) | 0 }); continue; }
      if (t && t.pcm) { items.push({ f: t.pcm.slice(), raw: true }); continue; }      // a real recording (8 kHz)
      let c = clips[t], src = pcm;
      if (c && clips[t + '#2'] && Math.random() < 0.5) c = clips[t + '#2'];          // a second recording of the same word
      if (!c && fbClips) { c = fbClips[t] || fbClips[String(t).replace(/^en:/, '')]; src = fbPcm; }   // my recorded voice: missing words from the fallback voice
      if (!c) { console.warn('missing clip', voice, t); continue; }
      const f = new Float32Array(c[1]); for (let i = 0; i < c[1]; i++) f[i] = src[c[0] + i] / 32768;
      items.push({ f });
    }
    if (style && (style.lilt > 0.05 || style.age > 0.05)) prosody(items, style);
    let len = 0; for (const it of items) len += it.f ? it.f.length : it.sil;
    const out = new Float32Array(len); let p = 0;
    for (const it of items) { if (it.f) out.set(it.f, p); p += it.f ? it.f.length : it.sil; }
    if (style && style.age > 0.05) ageVoice(out, style.age);
    return out;
  }

  // ---------- "sing-song" delivery of an older operator ----------
  // Words between pauses form a group ("India Kappa Quattro" / "Ancona Bologna Como").
  // Each word gets a small rise-and-fall melody; the group drifts down, and its last word
  // is drawn out and falls ("...Comoooo"), the way many operators spell on air.
  function bend(x, ratioAt) {                // variable-rate resampling: ratio>1 = higher & shorter
    const out = []; let t = 0;
    while (t < x.length - 1) { const k = t | 0, f = t - k; out.push(x[k] * (1 - f) + x[k + 1] * f); t += ratioAt(t / x.length); }
    return Float32Array.from(out);
  }
  function prosody(items, st) {
    const L = st.lilt || 0, A = st.age || 0;
    // groups = runs of words separated by pauses longer than ~230 ms
    let group = [];
    const flush = () => {
      const n = group.length;
      group.forEach((it, i) => {
        const pos = n > 1 ? i / (n - 1) : 1, last = i === n - 1 && n > 1;
        const decl = 1 + L * 0.06 * (0.5 - pos);                       // starts a bit high, drifts down
        const up = L * (0.05 + 0.04 * Math.random());                   // per-word rise and fall
        const vib = A * 0.012, vf = 5 + Math.random();                  // older voice: slight wobble
        const dur = it.f.length / SR;
        it.f = bend(it.f, (u) => {
          let r = decl * (1 + up * Math.sin(Math.PI * Math.min(1, u * 1.3)));
          if (last) r *= 1 - L * (0.10 + 0.08 * u);                     // drawn out, falling
          return Math.max(0.6, r * (1 + vib * Math.sin(2 * Math.PI * vf * u * dur)));
        });
      });
      group = [];
    };
    for (const it of items) {
      if (it.raw) flush();
      else if (it.f) group.push(it);
      else if (it.sil > SR * 0.23) flush();
      else if (L > 0.3 && group.length) it.sil = (it.sil * (1 + 0.6 * L * Math.random())) | 0;   // unhurried gaps
    }
    flush();
  }
  // older voice: tremor (amplitude 4-6 Hz), a little breath and rough onset
  function ageVoice(x, A) {
    const tf = 4 + 2 * Math.random(), ph = Math.random() * 6.28;
    let env = 0;
    for (let i = 0; i < x.length; i++) {
      env = Math.max(Math.abs(x[i]), env * 0.999);
      x[i] = x[i] * (1 - 0.18 * A * (0.5 + 0.5 * Math.sin(2 * Math.PI * tf * i / SR + ph)))
        + env * 0.10 * A * gauss() * 0.3;                              // breath follows the voice
    }
  }

  // Build the on-air signal of one transmission
  function txProcess(x, st) {
    x = resample(x, st.pitch);                         // voice character variation (pitch and formants)
    if (st.formant) x = formantShift(x, st.formant / st.pitch);   // vocal tract set apart from pitch: more distinct operators
    filt(x, biquad('hp', 280 + st.micLow), 2);         // bass suppression
    filt(x, biquad('peak', 1700 + st.micPeak, 1.1, 5));
    // timbre of this operator: chest/throat, nasal, presence and a gravelly voice,
    // so the same synthetic voice sounds like different people
    const T = st.timbre || (st.timbre = {
      throatF: 350 + 350 * Math.random(), throatG: -3 + 9 * Math.random(),
      nasal: Math.random() < 0.35, nasalF: 900 + 500 * Math.random(), nasalG: 3 + 6 * Math.random(),
      presF: 2100 + 500 * Math.random(), presG: -5 + 9 * Math.random(),
      rough: Math.random() < 0.4 ? 0.15 + 0.35 * Math.random() : 0,
    });
    filt(x, biquad('peak', T.throatF, 0.9, T.throatG));
    if (T.nasal) filt(x, biquad('peak', T.nasalF, 4, T.nasalG));
    filt(x, biquad('peak', T.presF, 1.2, T.presG));
    if (T.rough) {                                     // irregular low-rate amplitude flutter = rough voice
      let n = 0;
      for (let i = 0; i < x.length; i++) { n += 0.03 * (gauss() - n); x[i] *= 1 + T.rough * n * 3; }
    }
    filt(x, biquad('lp', 2700), 3);                    // TX filter ~2.7-2.8 kHz
    // speech processor: envelope compression + soft clipping
    let e = 0, pk = 1e-6; for (const v of x) pk = Math.max(pk, Math.abs(v));
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(x[i]) / pk; e = a > e ? e + 0.3 * (a - e) : e * 0.9985;
      x[i] = Math.tanh(st.proc * (x[i] / pk) / Math.sqrt(e + 0.05));
    }
    filt(x, biquad('lp', 2800), 2);
    // normalize rms to 1
    let s = 0; for (const v of x) s += v * v; const r = Math.sqrt(s / x.length) || 1;
    for (let i = 0; i < x.length; i++) x[i] /= r;
    if (!hasWorklet) x = freqShift(x, st.freq - vfo);  // fallback: fixed shift
    return x;
  }

  // Play a transmission; returns {start, end} in ctx time. amp = linear SNR amplitude.
  // CW: keyed tone (pitch 300-800 Hz) with soft edges; text in letters, digits, / and ?
  const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
    N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '/': '-..-.', '?': '..--..' };
  function cw(text, wpm, pitch) {
    const u = 1.2 / wpm, seq = [];                       // [on?, units]
    for (const word of text.trim().split(/\s+/)) {
      for (const ch of word) { const m = MORSE[ch]; if (!m) continue; for (const e of m) seq.push([1, e === '.' ? 1 : 3], [0, 1]); seq[seq.length - 1][1] = 3; }
      seq[seq.length - 1][1] = 7;
    }
    let n = 0; for (const [, k] of seq) n += Math.round(k * u * SR);
    const x = new Float32Array(n + SR * 0.2), r = SR * 0.005, ph = Math.random() * 6.28;
    let p = 0;
    for (const [on, k] of seq) {
      const L = Math.round(k * u * SR);
      if (on) for (let i = 0; i < L; i++) x[p + i] = 1.3 * Math.sin(2 * Math.PI * pitch * (p + i) / SR + ph) * Math.min(1, i / r, (L - i) / r);
      p += L;
    }
    return x;
  }
  // aircraft scatter: planes pass now and then; during 8-25 s the signal comes up 22-32 dB
  // with fast flutter (6-9 Hz) and a Doppler shift sweeping from + to - (a few tens of Hz)
  function planeEvents(st, T) {
    if (!st.acEv) { st.acEv = []; st.acT = ctx.currentTime + Math.random() * 3; }      // the first plane soon
    while (st.acT < T + 60) { const d = 8 + 17 * Math.random(); st.acEv.push([st.acT, d, st.ac === 'boost' ? 8 + 12 * Math.random() : 22 + 10 * Math.random(), 30 + 50 * Math.random()]); st.acT += d + 30 + 90 * Math.random(); }
    return st.acEv.find(([s, d]) => T >= s && T <= s + d);
  }
  function planeGain(st, T) {
    if (st.ac === 'tropo') {            // a short tropo opening: 2-6 minutes, then the signal sinks into the noise
      if (!st.tropoEnd) st.tropoEnd = ctx.currentTime + 120 + 240 * Math.random();
      return T < st.tropoEnd ? 1 : Math.max(0.02, Math.pow(10, -(T - st.tropoEnd) / 10));
    }
    const e = planeEvents(st, T); if (!e) return 1;
    const u = (T - e[0]) / e[1], bell = Math.sin(Math.PI * u) ** 2, flutter = 0.5 + 0.5 * Math.sin(2 * Math.PI * (6 + 3 * u) * T);
    return Math.pow(10, e[2] * bell / 20) * (1 - 0.6 * bell + 0.6 * bell * flutter);
  }
  function planeDoppler(st, T) { if (st.ac !== 'plane' && st.ac !== 'boost') return 0; const e = planeEvents(st, T); return e ? e[3] * Math.cos(Math.PI * (T - e[0]) / e[1]) : 0; }
  async function transmit(st, tokens, delay = 0) {
    let x;
    if (typeof tokens === 'string') { x = cw(tokens, st.wpm || 22, st.tone || 600); if (!hasWorklet) x = freqShift(x, st.freq - vfo); }
    else x = txProcess(await compose(st.voice, st.speed, tokens, st.style), st);
    const buf = ctx.createBuffer(1, x.length, SR); buf.getChannelData(0).set(x);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(), amp = baseNoise * Math.pow(10, st.snr / 20);
    const t0 = ctx.currentTime + delay + 0.05, dur = x.length / SR;
    // QSB: slow fading, depth by distance; aircraft scatter: up only while a plane passes, with fast flutter
    g.gain.setValueAtTime(amp, t0);
    const step = st.ac === 'plane' || st.ac === 'boost' ? 0.02 : 0.1;
    for (let t = 0; t < dur; t += step) {
      let f = 1 - st.qsbDepth * (0.5 + 0.5 * Math.sin(2 * Math.PI * (t0 + t) / st.qsbPeriod + st.qsbPhase));
      if (st.ac) f *= planeGain(st, t0 + t);
      g.gain.linearRampToValueAtTime(amp * Math.max(0.05, f), t0 + t);
    }
    let node = src, sh = null;
    if (hasWorklet) {
      sh = new AudioWorkletNode(ctx, 'shifter'); sh.parameters.get('shift').value = st.freq - vfo; src.connect(sh); node = sh;
      if (st.ac) { const p = sh.parameters.get('shift'); for (let t = 0; t < dur; t += 0.1) p.setValueAtTime(st.freq - vfo + planeDoppler(st, t0 + t), t0 + t); }
    }
    const bg = ctx.createGain(), bf = beamFn ? beamFn(st) : 1; bg.gain.value = bf;      // my antenna: gain towards him
    node.connect(g); g.connect(bg); bg.connect(rxIn); src.start(t0);
    const tx = { t0, t1: t0 + dur, amp, src, sh, st, bg, beam: bf };
    if (typeof tokens === 'string' && typeof Skimmer !== 'undefined') Skimmer.watch(tx, tokens);
    src.onended = () => { active.delete(tx); try { sh && sh.disconnect(); g.disconnect(); bg.disconnect(); } catch (e) {} };
    active.add(tx);
    return tx;
  }
  function stop(tx) { try { tx.src.stop(); } catch (e) {} active.delete(tx); try { tx.sh && tx.sh.disconnect(); } catch (e) {} }
  function stopAll() { for (const t of [...active]) stop(t); burstStop(); }

  // own transmission monitor (clean voice, no RX), RX muted while transmitting
  async function ownTx(voice, speed, tokens, monitor) {
    const x = await compose(voice, speed, tokens);
    const t0 = ctx.currentTime + 0.05, dur = Math.max(0.6, x.length / SR);
    if (monitor) { const buf = ctx.createBuffer(1, x.length, SR); buf.getChannelData(0).set(x);
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(monitorGain); s.start(t0); ownSrc = s; }
    return { t0, t1: t0 + dur };
  }
  // my transmission in CW (Marconi contest, or answering a CW station): side tone on the monitor
  function ownCw(text, wpm, monitor, pitch = 650) {
    const x = cw(text || 'E', wpm, pitch);
    for (let i = 0; i < x.length; i++) x[i] *= 0.35;
    const t0 = ctx.currentTime + 0.05, dur = Math.max(0.4, x.length / SR);
    if (monitor) { const buf = ctx.createBuffer(1, x.length, SR); buf.getChannelData(0).set(x);
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(monitorGain); s.start(t0); ownSrc = s; }
    return { t0, t1: t0 + dur };
  }
  // antenna: fn(station) -> linear gain; updateBeam() after turning it (the rotator takes a moment)
  let beamFn = null;
  function setBeam(fn) { beamFn = fn; updateBeam(); }
  function updateBeam() {
    if (!ctx) return;
    for (const t of active) { const b = beamFn ? beamFn(t.st) : 1; t.beam = b; if (t.bg) t.bg.gain.setTargetAtTime(b, ctx.currentTime, 0.25); }
  }
  // narrow CW filter (about 500 Hz) centred on the pitch
  let cwBp = [];
  function setCwFilter(on, pitch = 600) {
    for (const b of cwBp) { b.type = on ? 'bandpass' : 'allpass'; b.frequency.value = pitch; b.Q.value = on ? pitch / 380 : 0.707; }
    if (on) for (const b of cwBp) b.gain.value = 0;
  }
  // Esc: my transmission stops here
  let ownSrc = null;
  function cutOwn() { if (ownSrc) { try { ownSrc.stop(); } catch (e) {} ownSrc = null; } }

  // AGC: strong signals pull the receiver gain down, so noise almost disappears
  function agcTick() {
    if (!ctx) return;
    const now = ctx.currentTime; let a = 0;
    for (const t of active) if (now >= t.t0 && now <= t.t1) {
      const d = Math.abs(t.st.freq - vfo);                 // only signals inside the passband move the AGC
      if (d < 2500) a = Math.max(a, t.amp * (t.beam || 1) * (d < 1500 ? 1 : (2500 - d) / 1000));
    }
    const ref = baseNoise * 5;                    // ~14 dB SNR knee
    const target = txMute ? 0.0 : Math.min(1, ref / Math.max(a, 1e-9)) * 1.0;
    const cur = agc.gain.value;
    agc.gain.setTargetAtTime(target, now, target < cur ? 0.015 : 0.35);  // fast attack, slow release
    noiseGain.gain.setTargetAtTime(noiseLevel, now, 0.1);
  }
  return {
    init, compose, transmit, stop, stopAll, ownTx, ownCw, setCwFilter, setBeam, updateBeam, cutOwn, voicesFor, hasClip, hasVoice, SR,
    get vfo() { return vfo; }, get active() { return active; },
    setVfo(hz) { vfo = Math.round(hz); for (const t of active) if (t.sh) t.sh.parameters.get('shift').setTargetAtTime(t.st.freq - vfo, ctx.currentTime, 0.02); },
    get ctx() { return ctx; }, get worklet() { return hasWorklet; },
    level() { if (!meter) return 0; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length); },
    setTxMute(v) { txMute = v; agcTick(); },
    setVolume(v) { master.gain.value = v; },
    async setSink(id) { if (ctx && ctx.setSinkId) await ctx.setSinkId(id || ''); },
    setNoise(v) { noiseLevel = v; },
    setBursts(v) { burstLevel = v; if (!v) burstStop(); },
    setMonitor(v) { monitorGain.gain.value = v; },
  };
})();
