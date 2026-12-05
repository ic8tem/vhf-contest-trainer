// CW Skimmer: decodes the stations that answer in CW from the audio you actually hear
// (noise, QSB, QRM included) with the DeepCW neural model (narrow-band, 3200 Hz).
// The browser prepares the spectrogram; the local host (VHFContestTrainer.exe) runs the ONNX
// model at /cwdecode; CTC decoding is done here. The decoded text is only shown on screen.
//
// Spectrogram, normalization and CTC decoding follow the DeepCW engine example
// (https://github.com/e04/deepcw-engine), MIT License, Copyright (c) 2026 e04 —
// full notice in models/DEEPCW_LICENSE.txt.
const Skimmer = (() => {
  const RING_S = 40, MAX_WIN_S = 12, HOP_WIN_S = 8, TARGET_HZ = 800;
  const WORD_BOUNDARY_BLANK_HOPS = 134, DILATION = 1, MIN_VIEW_WEIGHT = 1e-3;
  let meta = null, ctx = null, ring = null, ringRate = 0, ringEnd = 0;      // ringEnd = absolute frame after the last sample
  let enabled = false;
  const api = { onText: null };

  // ---------- capture: ring buffer of the receiver output (after AGC, without my own TX monitor) ----------
  async function attach(audioCtx, node) {
    ctx = audioCtx; ringRate = ctx.sampleRate; ring = new Float32Array(Math.round(RING_S * ringRate));
    try { meta = await (await fetch('models/deepcw_narrow.json')).json(); } catch (e) { console.warn('skimmer: no model metadata', e); return; }
    const tap = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 0 });
    tap.port.onmessage = (e) => push(e.data.f, e.data.d);
    node.connect(tap);
  }
  function push(frame, d) {
    const N = ring.length;
    for (let i = 0; i < d.length; i++) ring[(frame + i) % N] = d[i];
    ringEnd = frame + d.length;
  }
  function grab(t0, t1) {                        // samples between two ctx times, null if no longer (or not yet) in the ring
    const a = Math.max(0, Math.round(t0 * ringRate)), b = Math.round(t1 * ringRate), N = ring.length;
    if (b > ringEnd || ringEnd - a > N || b <= a) return null;
    const x = new Float32Array(b - a);
    for (let i = 0; i < x.length; i++) x[i] = ring[(a + i) % N];
    return x;
  }

  // ---------- DSP: move the CW tone to 800 Hz and go down to 3200 Hz ----------
  function biquadLp(f0, sr) {
    const w = 2 * Math.PI * f0 / sr, c = Math.cos(w), al = Math.sin(w) / (2 * 0.707), a0 = 1 + al;
    return [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, -2 * c / a0, (1 - al) / a0];
  }
  function lp(x, k) {
    const [b0, b1, b2, a1, a2] = k; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; x[i] = v; }
  }
  // complex mix: tone -> 0 Hz, low-pass +-300 Hz (a CW filter), then up to TARGET_HZ; resample to the model rate
  function toModelRate(x, sr, toneHz, outRate) {
    const n = x.length, I = new Float32Array(n), Q = new Float32Array(n), w = 2 * Math.PI * toneHz / sr;
    for (let i = 0; i < n; i++) { I[i] = x[i] * Math.cos(w * i); Q[i] = -x[i] * Math.sin(w * i); }
    const k = biquadLp(300, sr); for (let p = 0; p < 3; p++) { lp(I, k); lp(Q, k); }
    const m = Math.round(n * outRate / sr), y = new Float32Array(m), wt = 2 * Math.PI * TARGET_HZ / outRate;
    for (let j = 0; j < m; j++) {
      const s = j * sr / outRate, a = Math.floor(s), f = s - a, b = Math.min(a + 1, n - 1);
      const ii = I[a] * (1 - f) + I[b] * f, qq = Q[a] * (1 - f) + Q[b] * f;
      y[j] = 2 * (ii * Math.cos(wt * j) - qq * Math.sin(wt * j));
    }
    return y;
  }

  // ---------- spectrogram as the model expects it (DeepCW metadata) ----------
  function spectrogram(audio, M) {
    const L = M.fft_length, hop = M.hop_length, binHz = M.sample_rate / L;
    const b0 = Math.ceil(M.spectrogram_min_freq_hz / binHz), b1 = Math.floor(M.spectrogram_max_freq_hz / binHz) + 1, nb = b1 - b0;
    if (nb !== M.spectrogram_frequency_bins || audio.length < L) return null;
    const pad = L >> 1, P = new Float32Array(audio.length + 2 * pad);
    for (let i = 0; i < pad; i++) { P[i] = audio[pad - i]; P[pad + audio.length + i] = audio[audio.length - 2 - i]; }
    P.set(audio, pad);
    const frames = 1 + Math.floor((P.length - L) / hop), out = new Float32Array(frames * nb), win = new Float32Array(L);
    for (let i = 0; i < L; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / L);
    const cs = [], sn = [];
    for (let b = b0; b < b1; b++) { const c = new Float32Array(L), s = new Float32Array(L); for (let i = 0; i < L; i++) { c[i] = Math.cos(-2 * Math.PI * b * i / L); s[i] = Math.sin(-2 * Math.PI * b * i / L); } cs.push(c); sn.push(s); }
    for (let f = 0; f < frames; f++) {
      const st = f * hop;
      for (let k = 0; k < nb; k++) { let re = 0, im = 0; const c = cs[k], s = sn[k];
        for (let i = 0; i < L; i++) { const v = P[st + i] * win[i]; re += v * c[i]; im += v * s[i]; }
        out[f * nb + k] = Math.hypot(re, im); }
    }
    const q = M.noise_level_quantile ?? 0.9, sorted = Float32Array.from(out).sort(), ray = Math.sqrt(-2 * Math.log(1 - q));
    const noise = Math.max(sorted[Math.floor(q * (sorted.length - 1))] / ray, sorted[sorted.length - 1] * 1e-3, 1e-5);
    for (let i = 0; i < out.length; i++) out[i] = Math.log1p(out[i] / noise);
    return { data: out, frames, bins: nb };
  }

  // ---------- CTC: log-softmax with a little dilation, windows averaged, greedy decode ----------
  function logSoftmax(v, o, C) {
    let mx = -Infinity; for (let i = 0; i < C; i++) mx = Math.max(mx, v[o + i]);
    let s = 0; for (let i = 0; i < C; i++) s += Math.exp(v[o + i] - mx);
    const ls = mx + Math.log(s); for (let i = 0; i < C; i++) v[o + i] -= ls;
  }
  function dilated(logits, T, C, blank) {
    const lp_ = Float32Array.from(logits.subarray(0, T * C)); for (let t = 0; t < T; t++) logSoftmax(lp_, t * C, C);
    const d = new Float32Array(lp_.length);
    for (let t = 0; t < T; t++) {
      for (let c = 0; c < C; c++) { let v = lp_[t * C + c];
        if (c !== blank) for (let u = Math.max(0, t - DILATION); u <= Math.min(T - 1, t + DILATION); u++) v = Math.max(v, lp_[u * C + c]);
        d[t * C + c] = v; }
      logSoftmax(d, t * C, C);
    }
    return d;
  }
  const smooth = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  function greedy(scores, T, M) {
    const C = M.num_classes, blank = M.blank_index, chars = M.chars, space = chars.indexOf(' ');
    const wb = Math.ceil(WORD_BOUNDARY_BLANK_HOPS / (M.output_time_stride ?? 1)), idx = new Int32Array(T);
    for (let t = 0; t < T; t++) { let b = 0; for (let c = 1; c < C; c++) if (scores[t * C + c] > scores[t * C + b]) b = c; idx[t] = b; }
    if (space >= 0) {                                      // a long run of blanks between characters is a word gap
      let prev = -1, t = 0;
      while (t < T) {
        if (idx[t] !== blank) { prev = idx[t]; t++; continue; }
        const s = t; while (t < T && idx[t] === blank) t++;
        const next = t < T ? idx[t] : -1;
        if (t - s >= wb && prev !== -1 && prev !== space && next >= 0 && next !== space) idx.fill(space, s, t);
      }
    }
    let out = '', last = -1;
    for (let t = 0; t < T; t++) { const c = idx[t]; if (c === blank) { last = -1; continue; } if (c === last) continue; last = c; out += chars[c] || ''; }
    return out.replace(/\s+/g, ' ').trim();
  }

  // ---------- model call (local host) ----------
  async function runModel(spec) {
    const r = await fetch('/cwdecode', { method: 'POST', body: spec.data.buffer.slice(0), headers: { 'X-Frames': String(spec.frames), 'X-Bins': String(spec.bins) } });
    if (!r.ok) throw new Error('cwdecode ' + r.status);
    const T = +r.headers.get('X-Out-Frames');
    return { logits: new Float32Array(await r.arrayBuffer()), T };
  }
  // audio at the model rate -> text; long overs are cut in 12 s windows and averaged where they overlap
  async function decodeAudio(y, M, run = runModel) {
    const sr = M.sample_rate, C = M.num_classes, outHop = M.hop_length * (M.output_time_stride ?? 1), fps = sr / outHop;
    const total = Math.floor(y.length / outHop) + 1, sums = new Float32Array(total * C), wts = new Float32Array(total);
    const W = MAX_WIN_S * sr, H = HOP_WIN_S * sr;
    for (let s = 0; ; s += H) {
      const e = Math.min(y.length, s + W), last = e >= y.length;
      const spec = spectrogram(y.subarray(s, e), M); if (!spec) break;
      const { logits, T } = await run(spec);
      const lpw = dilated(logits, T, C, M.blank_index), f0 = Math.round(s / outHop);
      for (let t = 0; t < T && f0 + t < total; t++) {
        const w = Math.max(MIN_VIEW_WEIGHT, smooth(s === 0 ? Infinity : t / fps / 2) * smooth(last ? Infinity : (T - 1 - t) / fps));
        for (let c = 0; c < C; c++) sums[(f0 + t) * C + c] += w * lpw[t * C + c];
        wts[f0 + t] += w;
      }
      if (last) break;
    }
    for (let t = 0; t < total; t++) { if (wts[t] > 0) for (let c = 0; c < C; c++) sums[t * C + c] /= wts[t]; else { sums.fill(-30, t * C, t * C + C); sums[t * C + M.blank_index] = 0; } }
    return greedy(sums, total, M);
  }

  // ---------- one CW over, decoded live: every ~0.7 s the text so far is shown, then the final copy ----------
  const LIVE_STEP = 0.7;
  function watch(tx, text) {
    if (!enabled || !meta || !ring) return;
    const st = tx.st, tone = (st.tone || 600) + (st.freq - Audio.vfo);
    if (tone < 250 || tone > 2900) return;                             // outside the receiver passband: nothing to copy
    let running = false, done = false, last = '';
    const show = (txt, final) => {
      if (!txt || (txt === last && !final)) return;
      last = txt;
      const calls = callsIn(txt);
      st.skim = { text: txt, call: calls[0] || st.skim?.call || null, at: performance.now(), live: !final };
      api.onText && api.onText(st, txt, st.wpm, !final);
    };
    const step = async () => {
      if (running || done) return;
      running = true;
      try {
        const now = ringEnd / ringRate, final = now >= tx.t1 + 0.4;
        const x = grab(tx.t0 - 0.3, Math.min(now, tx.t1 + 0.4));
        if (x && x.length > ringRate * 0.4) show(await decodeAudio(toModelRate(x, ringRate, tone, meta.sample_rate), meta), final);
        if (final) done = true;
      } catch (e) { console.warn('skimmer', e); done = true; }
      running = false;
    };
    const id = setInterval(() => { if (done || !enabled) { clearInterval(id); return; } step(); }, LIVE_STEP * 1000);
  }
  const CALL = /\b(?:[A-Z]{1,2}\d|\d[A-Z]|[A-Z]\d[A-Z]?)\d?[A-Z]{1,4}(?:\/[A-Z0-9]{1,3})?\b/g, LOC = /^[A-R]{2}\d{2}[A-X]{2}$/;
  let myCall = '';
  // callsigns in the decoded text, without locators, reports and my own call
  const callsIn = (txt) => (txt.match(CALL) || []).filter(c => !LOC.test(c) && !/^[1-9][1-9N]{2}$/.test(c) && c.replace(/\/.*$/, '') !== myCall.replace(/\/.*$/, ''));

  Object.assign(api, { peek: grab, attach, watch, toModelRate, spectrogram, decodeAudio, greedy, CALL, setEnabled(v) { enabled = !!v; }, setMyCall(c) { myCall = (c || '').toUpperCase(); }, callsIn });
  Object.defineProperties(api, {
    enabled: { get: () => enabled },
    debug: { get: () => ({ ringEnd, ringRate, now: ctx ? Math.round(ctx.currentTime * ringRate) : 0, meta: !!meta, enabled }) },
  });
  return api;
})();
if (typeof module !== 'undefined') module.exports = Skimmer;
