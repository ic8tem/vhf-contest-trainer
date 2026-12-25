// My recordings: WAV files from N1MM (QSO recordings) with real operators spelling their calls.
// Each file is decoded, the offline recognizer (Vosk) finds the callsign and the moment it is
// spoken, and that piece of audio becomes a real voice calling me in the contest.
// Everything stays in the browser (IndexedDB), nothing is sent anywhere.
const Recs = (() => {
  const DB = 'vcs_recs', ST = 'recs';
  const FULL = /^([A-Z0-9]{1,3}\/)?[A-Z0-9]{1,3}[0-9][A-Z]{1,4}(\/P)?$/;
  let db = null;

  function open() {
    if (db) return Promise.resolve(db);
    return new Promise((ok, ko) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id', autoIncrement: true });
      r.onsuccess = () => { db = r.result; ok(db); };
      r.onerror = () => ko(r.error);
    });
  }
  const tx = async (mode, fn) => { const d = await open(); return new Promise((ok, ko) => { const t = d.transaction(ST, mode), s = t.objectStore(ST); const r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); }); };
  const all = () => tx('readonly', s => s.getAll());
  const put = (rec) => tx('readwrite', s => s.put(rec));
  const del = (id) => tx('readwrite', s => s.delete(id));
  const clear = () => tx('readwrite', s => s.clear());

  // decode any WAV/MP3 and resample to mono at sr
  async function decode(file, sr) {
    const ab = await file.arrayBuffer();
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(ab);
    return resample(buf, sr);
  }
  async function resample(buf, sr) {
    const oc = new OfflineAudioContext(1, Math.ceil(buf.duration * sr), sr);
    const s = oc.createBufferSource(); s.buffer = buf; s.connect(oc.destination); s.start();
    return (await oc.startRendering()).getChannelData(0).slice();
  }
  async function to8k(x16) {
    const b = new AudioBuffer({ length: x16.length, sampleRate: 16000, numberOfChannels: 1 }); b.copyToChannel(x16, 0);
    return resample(b, 8000);
  }

  // a callsign in the file name (N1MM puts the call of the QSO in it)
  function callFromName(name, myCall) {
    const toks = name.toUpperCase().replace(/\.[A-Z0-9]+$/, '').split(/[^A-Z0-9\/]+/);
    return toks.find(t => FULL.test(t) && /[A-Z]/.test(t) && t !== myCall && t.replace(/\/P$/, '') !== myCall) || '';
  }
  const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n]; };

  // the recognizer joins everything it hears ("QIT9ZABIT9ZAB" = "qui IT9ZAB IT9ZAB"): find the real call inside,
  // preferring one in the database, one said more than once, then the longer one
  let known = null;
  async function knownCalls() { if (!known) try { known = new Set((await (await fetch('data/stations.json')).json()).map(s => s[0])); } catch (e) { known = new Set(); } return known; }
  async function bestCall(s, myCall) {
    s = (s || '').replace(/\?/g, ''); if (!s) return '';
    const K = await knownCalls(), c = new Map();
    for (let i = 0; i < s.length; i++) for (let j = i + 3; j <= Math.min(s.length, i + 10); j++) {
      const t = s.slice(i, j); if (!FULL.test(t) || t === myCall) continue;
      c.set(t, (c.get(t) || 0) + 1);
    }
    let best = '', bs = -1;
    for (const [t, n] of c) { const sc = n * 100 + t.length * 10 + (K.has(t) ? 15 : 0); if (sc > bs) { bs = sc; best = t; } }
    return best;
  }
  // trim silence at the ends (keeps a short margin)
  function trim(x, sr) {
    let pk = 1e-6; for (const v of x) pk = Math.max(pk, Math.abs(v));
    const thr = pk * 0.06, pad = (sr * 0.15) | 0; let a = 0, b = x.length - 1;
    while (a < b && Math.abs(x[a]) < thr) a++; while (b > a && Math.abs(x[b]) < thr) b--;
    return x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad));
  }

  // one file -> { name, call, text, pcm (8 kHz), dur }
  async function analyze(file, lang, myCall, onStep) {
    const x16 = await decode(file, 16000);
    const hint = callFromName(file.name, myCall);
    let utts = [];
    try { onStep?.(T('riconoscimento…')); utts = await VoiceIn.recognizeClip(x16, lang, myCall); } catch (e) { console.warn('vosk', e); }
    // the utterance with the callsign: the one closest to the file name, else the first with a call that is not mine
    for (const u of utts) u.call = await bestCall(u.call, myCall);
    const withCall = utts.filter(u => u.call && u.call !== myCall);
    let best = null;
    if (hint) best = withCall.map(u => [u, lev(u.call.replace(/\?/g, ''), hint)]).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
    else best = withCall[0] || null;
    let seg = x16;
    if (best && best.end > best.start) {
      const a = Math.max(0, ((best.start - 0.25) * 16000) | 0), b = Math.min(x16.length, ((best.end + 0.35) * 16000) | 0);
      seg = x16.slice(a, b);
    } else if (x16.length > 16000 * 8) seg = x16.slice(0, 16000 * 8);           // nothing found: the first 8 seconds
    seg = trim(seg, 16000);
    const pcm = await to8k(seg);
    return { name: file.name, call: hint || (best ? best.call.replace(/\?/g, '') : ''), text: utts.map(u => u.text).join(' / '),
      heard: best ? best.call : '', pcm, dur: pcm.length / 8000 };
  }

  async function addFiles(files, lang, myCall, onProgress) {
    const out = [];
    let i = 0;
    for (const f of files) {
      i++;
      onProgress?.(i, files.length, f.name);
      try { const r = await analyze(f, lang, myCall, (s) => onProgress?.(i, files.length, f.name + ' — ' + s)); r.id = await put(r); out.push(r); }
      catch (e) { out.push({ name: f.name, error: e.message }); }
    }
    return out;
  }
  // recordings ready for the contest: a valid callsign and some audio
  async function forContest() { try { return (await all()).filter(r => FULL.test(r.call || '') && r.pcm && r.pcm.length > 4000); } catch (e) { return []; } }

  return { all, put, del, clear, addFiles, forContest, callFromName, FULL };
})();
