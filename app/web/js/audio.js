// Audio engine: voice clip library, SSB transmitter model (filtering, compression, mistuning,
// QSB), and a receiver with band noise, QRN crackles, AGC and 300-2800 Hz IF filter.
const Audio = (() => {
  const SR = 8000;
  let ctx, rxIn, agc, master, meter, noiseGain, monitorGain, manifest, banks = {};
  const active = new Set();       // transmissions currently on air {t0,t1,amp}
  let txMute = false, noiseLevel = 1, baseNoise = 0.07, vfo = 144300000, hasWorklet = false;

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
    agc = ctx.createGain(); master = ctx.createGain(); master.gain.value = 0.9;
    node.connect(agc); agc.connect(master); master.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 1024; master.connect(meter);   // output level (S-meter / diagnostics)
    monitorGain = ctx.createGain(); monitorGain.gain.value = 0.35; monitorGain.connect(master);

    // band noise: gaussian + QRN crackles + faint 50 Hz-ish hum components, 12 s loop
    const n = SR * 12, buf = ctx.createBuffer(1, n, SR), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = gauss() * baseNoise;
    for (let i = 0; i < n; i++) if (Math.random() < 3 / SR) { const a = baseNoise * (2 + 6 * Math.random()), L = (SR * (0.002 + 0.015 * Math.random())) | 0;
      for (let k = 0; k < L && i + k < n; k++) d[i + k] += a * gauss() * Math.exp(-k / (L / 4)); }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    noiseGain = ctx.createGain(); src.connect(noiseGain); noiseGain.connect(rxIn); src.start();
    setInterval(agcTick, 40);
  }
  async function bank(id) {
    if (!banks[id]) banks[id] = (async () => new Int16Array(await (await fetch('voices/' + id + '.bin')).arrayBuffer()))();
    return banks[id];
  }
  const voicesFor = (lang) => Object.keys(manifest.voices).filter(v => manifest.voices[v].lang === lang);
  const CLIP = { vslow: 'slow', vfast: 'fast', mixed: 'normal' }, cs = (s) => CLIP[s] || s;
  const hasClip = (voice, speed, key) => !!manifest.voices[voice]?.clips[cs(speed)]?.[key];

  // tokens: array of clip keys, numbers = silence in ms
  // style (optional): { lilt 0..1 sing-song, age 0..1 older voice } — see prosody()
  async function compose(voice, speed, tokens, style) {
    const pcm = await bank(voice), clips = manifest.voices[voice].clips[cs(speed)], items = [];
    for (const t of tokens) {
      if (typeof t === 'number') { items.push({ sil: (SR * t / 1000) | 0 }); continue; }
      if (t && t.pcm) { items.push({ f: t.pcm.slice(), raw: true }); continue; }      // a real recording (8 kHz)
      const c = clips[t]; if (!c) { console.warn('missing clip', voice, t); continue; }
      const f = new Float32Array(c[1]); for (let i = 0; i < c[1]; i++) f[i] = pcm[c[0] + i] / 32768;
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
    x = resample(x, st.pitch);                         // voice character variation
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
    node.connect(g); g.connect(rxIn); src.start(t0);
    const tx = { t0, t1: t0 + dur, amp, src, sh, st };
    src.onended = () => { active.delete(tx); try { sh && sh.disconnect(); g.disconnect(); } catch (e) {} };
    active.add(tx);
    return tx;
  }
  function stop(tx) { try { tx.src.stop(); } catch (e) {} active.delete(tx); try { tx.sh && tx.sh.disconnect(); } catch (e) {} }
  function stopAll() { for (const t of [...active]) stop(t); }

  // own transmission monitor (clean voice, no RX), RX muted while transmitting
  async function ownTx(voice, speed, tokens, monitor) {
    const x = await compose(voice, speed, tokens);
    const t0 = ctx.currentTime + 0.05, dur = Math.max(0.6, x.length / SR);
    if (monitor) { const buf = ctx.createBuffer(1, x.length, SR); buf.getChannelData(0).set(x);
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(monitorGain); s.start(t0); ownSrc = s; }
    return { t0, t1: t0 + dur };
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
      if (d < 2500) a = Math.max(a, t.amp * (d < 1500 ? 1 : (2500 - d) / 1000));
    }
    const ref = baseNoise * 5;                    // ~14 dB SNR knee
    const target = txMute ? 0.0 : Math.min(1, ref / Math.max(a, 1e-9)) * 1.0;
    const cur = agc.gain.value;
    agc.gain.setTargetAtTime(target, now, target < cur ? 0.015 : 0.35);  // fast attack, slow release
    noiseGain.gain.setTargetAtTime(noiseLevel, now, 0.1);
  }
  return {
    init, compose, transmit, stop, stopAll, ownTx, cutOwn, voicesFor, hasClip, SR,
    get vfo() { return vfo; }, get active() { return active; },
    setVfo(hz) { vfo = Math.round(hz); for (const t of active) if (t.sh) t.sh.parameters.get('shift').setTargetAtTime(t.st.freq - vfo, ctx.currentTime, 0.02); },
    get ctx() { return ctx; }, get worklet() { return hasWorklet; },
    level() { if (!meter) return 0; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length); },
    setTxMute(v) { txMute = v; agcTick(); },
    setVolume(v) { master.gain.value = v; },
    async setSink(id) { if (ctx && ctx.setSinkId) await ctx.setSinkId(id || ''); },
    setNoise(v) { noiseLevel = v; },
    setMonitor(v) { monitorGain.gain.value = v; },
  };
})();
