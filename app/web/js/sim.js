// Contest simulation: station generation, caller behaviour, QSO flow and scoring.
const Sim = (() => {
  const R = Math.random, pick = (a) => a[(R() * a.length) | 0], rr = (a, b) => a + R() * (b - a);
  let cfg, stations = [], pool = [], cum = [], total = 0;
  let callers = [], working = null, lastHeard = null, serialOut = null;
  let mySerial = 1, log = [], busy = false, pMistune = 0.3, t0 = 0, ui = {};
  let vfo = 144300000, cqFreq = 144300000, runners = [], qrmers = [], recUsed = new Set();      // S&P: stations calling CQ across the band
  let BAND_LO = 144150000, BAND_HI = 144400000;      // SSB; Marconi (CW) uses 144.025-144.150
  // multiband: the radio works internally on 144 MHz; each band only changes what the display shows,
  // how far signals go (k: a 432 km path is like 432*k on 144) and how many stations are active there
  const BANDS = [
    { b: '144', mhz: 144, k: 1, act: 1 }, { b: '432', mhz: 432, k: 1.35, act: 0.55 }, { b: '1296', mhz: 1296, k: 1.9, act: 0.28 },
    { b: '2320', mhz: 2320, k: 2.5, act: 0.12 }, { b: '5760', mhz: 5760, k: 3.2, act: 0.07 }, { b: '10368', mhz: 10368, k: 3.6, act: 0.07 },
    { b: '24048', mhz: 24048, k: 8, act: 0.025 }];
  let band = BANDS[0], serials = {};
  const multi = () => cfg && cfg.contest === 'multi';
  const sameBand = (q) => (q.band || '144') === band.b;
  // the same station is always active (or not) on a band during one session
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000; };
  const activeOn = (call, bd) => bd.b === '144' || hash(call + '@' + bd.b) < bd.act;
  // spelling speed levels: clip tempo (Audio maps vslow->slow, vfast->fast) + pause between letters (ms)
  const SPEEDS = ['vslow', 'slow', 'normal', 'fast', 'vfast'];
  const SPEED_NAME = { vslow: 'MOLTO LENTO', slow: 'LENTO', normal: 'NORMALE', fast: 'VELOCE', vfast: 'MOLTO VELOCE', mixed: 'MISTO' };
  const GAP = { vslow: 330, slow: 190, normal: 120, fast: 60, vfast: 20 };
  const gapOf = (st) => GAP[st.speed] * (st.gapMul || 1);
  const mySpeed = () => cfg.speed === 'mixed' ? 'normal' : cfg.speed;
  // each station has its own pace: in "mixed" anything goes, otherwise around the chosen level
  function stationSpeed() {
    if (cfg.speed === 'mixed') return pick(SPEEDS);
    const i = SPEEDS.indexOf(cfg.speed), r = R();
    return SPEEDS[Math.max(0, Math.min(4, i + (r < 0.12 ? -1 : r > 0.88 ? 1 : 0)))];
  }

  let stationLoc = new Map();
  async function load() {
    let own = null; try { own = JSON.parse(localStorage.getItem('vcs_stations') || 'null'); } catch (e) {}   // cleaned with db.html
    stations = Array.isArray(own) && own.length > 100 ? own : await (await fetch('data/stations.json')).json(); stationLoc = new Map(stations);
  }

  // ---------- contest profiles ----------
  // iaru: RS+NR+LOC, 1 pt/km | lazio: +PROV, km x max(coef) | sezioni: +SEZ ARI, km x n.sezioni | ita: +PROV, 1 pt/km
  const isItalian = (call) => /^(I|T7)/.test(call.replace(/^[A-Z0-9]+\//, ''));
  // provinces sorted by distance from a locator (optional filter on the sigla)
  function provsNear(loc, ok = () => true) {
    const [la, lo] = Geo.locToLatLon(loc), c = Math.cos(la * Math.PI / 180);
    return PROVINCE.filter(p => ok(p[0])).map(p => [p[0], (p[2] - la) ** 2 + ((p[3] - lo) * c) ** 2]).sort((a, b) => a[1] - b[1]).map(p => p[0]);
  }
  const provOf = (loc, call = 'I') => /^T7/.test(call) ? 'SM' : provsNear(loc, k => k !== 'SM')[0];
  function lazioCoef(call, prov) {
    if (!isItalian(call)) return 2;
    const m = call.match(/^I[A-Z]?(\d)/); const n = m ? +m[1] : 0;
    if (/^I[SM]0/.test(call)) return 4;
    if (n >= 1 && n <= 4) return 1;
    if (n === 5 || n === 6) return 2;
    if (n === 0) return ['PG', 'TR'].includes(prov) ? 2 : 4;
    return 4;
  }
  // ARI sections: each one sits in its own town (SEZ_GEO, from the section list geocoded with OpenStreetMap)
  const sezByProv = {}, sezCall = {}, sezStations = [], sezPos = [];
  const kmLL = (a, b, c, d) => { const r = Math.PI / 180; return 6371 * Math.hypot((d - b) * r * Math.cos((a + c) / 2 * r), (c - a) * r); };
  for (const [code, , p, , call] of SEZIONI) {
    (sezByProv[p] = sezByProv[p] || []).push(code);
    const pr = PROVINCE.find(x => x[0] === p), g = (typeof SEZ_GEO !== 'undefined' && SEZ_GEO[code]) || (pr && [pr[2], pr[3]]);
    if (!g) continue;
    sezPos.push([code, g[0], g[1]]);
    // the section station transmits from its own town
    if (call) { sezCall[call] = code; sezStations.push([call, Geo.latLonToLoc(g[0] + (Math.random() - 0.5) * 0.03, g[1] + (Math.random() - 0.5) * 0.04)]); }
  }
  // sections sorted by distance from a locator: [[code, km], ...]
  function sezByDist(loc) { const [la, lo] = Geo.locToLatLon(loc); return sezPos.map(([c, a, b]) => [c, kmLL(la, lo, a, b)]).sort((x, y) => x[1] - y[1]); }
  // an operator joins one of the sections near home: the nearest is the most likely, others within ~12 km more
  // (Torre del Greco -> Portici, Pompei, Napoli...), never one at the other end of Italy
  function sezNear(loc) {
    const d = sezByDist(loc), cand = d.filter(x => x[1] <= d[0][1] + 12).slice(0, 4);
    const w = cand.map(([, k]) => 1 / Math.max(3, k) ** 2), t = w.reduce((a, b) => a + b, 0);
    let r = R() * t; for (let i = 0; i < cand.length; i++) { r -= w[i]; if (r <= 0) return cand[i][0]; }
    return cand[0][0];
  }
  const sezNearest = (loc) => sezByDist(loc)[0]?.[0] || '';
  const cwContest = () => cfg && cfg.contest === 'marconi';     // Marconi Memorial (IARU R1, November): 144 MHz CW only
  const national = () => cfg.contest !== 'iaru' && cfg.contest !== 'multi' && cfg.contest !== 'marconi';
  const noSerial = () => cfg.contest === 'iac';
  // IAC square bonus (2026 rules): first QSO with each of these Italian squares
  const IAC_BONUS = {};
  'JN35 JN44 JN45 JN53 JN54 JN55 JN65'.split(' ').forEach(q => IAC_BONUS[q] = 250);
  'JN33 JN34 JN40 JN41 JN43 JN46 JN52 JN56 JN61 JN62 JN63 JN64 JN66 JN72'.split(' ').forEach(q => IAC_BONUS[q] = 500);
  'JM48 JM49 JM56 JM65 JM66 JM67 JM68 JM76 JM77 JM78 JM79 JM87 JM88 JM89 JM99 JN36 JN51 JN57 JN60 JN67 JN70 JN71 JN80 JN81 JN90'.split(' ').forEach(q => IAC_BONUS[q] = 1000);
  const extraKind = () => cfg.contest === 'sezioni' ? 'sez' : (cfg.contest === 'lazio' || cfg.contest === 'ita') ? 'prov' : '';

  function setup(c, hooks) {
    cfg = c; ui = hooks; callers = []; working = null; lastHeard = null; mySerial = 1; log = []; busy = false;
    t0 = Date.now();
    [BAND_LO, BAND_HI] = cwContest() ? [144025000, 144150000] : [144150000, 144400000];
    az = cfg.az || 0; Audio.setBeam(cfg.beam ? beamLin : null);
    if (cwContest() && !(cfg.runFreq >= BAND_LO && cfg.runFreq <= BAND_HI)) cfg.runFreq = 144100000;   // run in the CW segment
    vfo = cqFreq = cfg.runFreq || 144300000; Audio.setVfo(vfo); runners = []; qrmers = []; recUsed = new Set();
    pMistune = rr(0.2, 0.45);                      // how often stations are far off-frequency this session
    band = BANDS[0]; serials = {};
    buildPool();
  }
  // weight stations by distance from my QTH (VHF: most QSOs < 600 km, rare long tropo)
  function buildPool() {
    cum = []; total = 0;
    pool = cfg.contest === 'sezioni' ? stations.concat(sezStations) : stations;
    for (const [call, loc] of pool) {
      if (call === cfg.myCall) { cum.push(total); continue; }
      if (!activeOn(call, band)) { cum.push(total); continue; }
      const d = Geo.qrb(cfg.myGrid, loc) * band.k, it = isItalian(call);
      let w = d < 15 ? 0.05 : Math.exp(-d / 380) + (d < 1600 ? 0.02 : 0.002);
      if (national()) w = !it ? (cfg.contest === 'lazio' || cfg.contest === 'iac' ? w * 0.15 : w * 0.03)
        : (d < 15 ? 0.05 : Math.exp(-d / 450) + 0.05);          // national: whole Italy is workable
      // VHF range: up to ~1000 km; 1000-1100 km only now and then, by aircraft scatter; nothing beyond
      if (d > 1100) w = 0; else if (d > 1000) w = Math.min(w, 0.004);
      total += w; cum.push(total);
    }
  }
  function randomStation() {
    for (let k = 0; k < 20; k++) {
      const r = R() * total; let lo = 0, hi = cum.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
      const [call, loc] = pool[lo];
      if (callers.some(c => c.call === call) || runners.some(c => c.call === call) || log.some(q => q.call === call && sameBand(q))) continue;
      return finishStation(makeStation(call, loc));
    }
    return null;
  }

  // tuning error: few stations are spot on; 40-100 Hz off is common, 100-200 Hz happens
  function tuneOffset(far) {
    const s = R() < 0.5 ? -1 : 1, r = R();
    if (far) return s * rr(100, 200);
    return s * (r < 0.6 ? rr(40, 100) : r < 0.85 ? rr(15, 40) : rr(0, 15));
  }
  function makeStation(call, loc) {
    const d = Geo.qrb(cfg.myGrid, loc) * band.k;          // on the higher bands the same path behaves like a longer one on 144
    let native = Geo.langOf(call);
    if (native === 'sl' && !Audio.voicesFor('sl').length) native = 'en';      // no Slovenian voice in this build: English with a Slavic accent, as before
    let lang = 'en', voiceLang = 'en', mode = 'en';
    if (native === 'it' && !cfg.englishOnly && (national() || isItalian(cfg.myCall))) { voiceLang = 'it'; lang = 'it'; mode = R() < 0.95 ? 'native' : 'acc'; }
    else if (native !== 'en') {
      voiceLang = native;
      if (cfg.englishOnly) mode = 'acc';
      else { const r = R(); mode = r < 0.45 ? 'native' : r < 0.7 ? 'mixed' : 'acc'; }
      lang = native;
    } else if (Geo.slavic(call) && R() < 0.5) { voiceLang = R() < 0.7 ? 'ru' : 'uk'; mode = 'acc'; }
    let vs = Audio.voicesFor(voiceLang);
    if (!vs.length) { vs = Audio.voicesFor('en'); mode = 'en'; }
    // SNR (dB) by distance: <350 km strong (AGC nearly removes noise), >500 km close to the noise floor
    // <350 km strong; 500-1000 km low, near the noise; >1000 km in the noise except when a plane passes (aircraft scatter)
    // beyond 1000 km: either a plane passing (aircraft scatter) or a few minutes of good tropo
    // from ~450 km on, planes also lift signals that are already there ('boost')
    const ac = d > 1000 ? (R() < 0.5 ? 'plane' : 'tropo') : d > 450 && R() < 0.35 ? 'boost' : false;
    const snr = d < 350 ? rr(28, 42) : d < 500 ? rr(14, 26) : d < 700 ? rr(3, 12) : d <= 1000 ? rr(-4, 6) : ac === 'tropo' ? rr(0, 9) : rr(-12, -7);
    const mist = R() < pMistune;
    // delivery: sing-song older operators (cantilena) or a plain speller, per the VOICE STYLE setting
    const vs_ = cfg.voiceStyle || 'lilt', sung = vs_ === 'lilt' ? R() < 0.85 : vs_ === 'mixed' ? R() < 0.5 : false;
    const style = sung ? { lilt: rr(0.5, 1), age: rr(0.3, 1) } : { lilt: rr(0, 0.25), age: 0 };
    return {
      call, loc, km: d / band.k, lang, mode, voice: pick(vs), speed: stationSpeed(), gapMul: rr(0.8, 1.25),
      style, pitch: rr(0.9, 1.1) * (style.age > 0.6 ? 0.95 : 1), formant: rr(0.9, 1.1), micLow: rr(0, 120), micPeak: rr(-300, 400), proc: rr(1.2, 2.6),
      snr, offset: tuneOffset(mist), freq: 0, ac,
      qsbDepth: d < 350 ? rr(0, 0.15) : d < 500 ? rr(0.15, 0.4) : rr(0.35, 0.8),
      qsbPeriod: rr(2, 9), qsbPhase: rr(0, 6.28),
      serial: 1 + ((R() * Math.min(400, 20 + (Date.now() - t0) / 9000)) | 0),
      rs: snr > 12 ? '59' : pick(['59', '57', '55']),
      prov: isItalian(call) ? provOf(loc, call) : '',
      sez: '',
      tries: 2 + ((R() * 3) | 0), patience: 0, lid: R() < 0.06, worked: false, tx: null, last: null,
    };
  }

  function finishStation(st) {
    if (st && cfg.contest === 'sezioni' && st.prov && st.prov !== 'SM') {
      if (sezCall[st.call]) st.sez = sezCall[st.call];                       // section station (IQ8UC...)
      else if (R() < 0.9) st.sez = sezNear(st.loc);
    }
    return st;
  }
  // ---------- token builders ----------
  // Italian spelling words in use (Ancona, Bologna, Como, Empoli, Firenze, Genova, Italia, Juventus, Livorno, Milano, Napoli,
  // Otranto, Palermo, Queen, Roma, Savona, Torino, Udine, Venezia, Washington, Xilofono, Zara); D is Delta only
  const IT_WORDS = 'ABCEFGIJLMNOPQRSTUVWXZ';
  const K = (st, key) => {                         // clip key for this station's speaking mode
    if (key === 'L_Q' && st.lang === 'it') return 'L_Q';        // Italian voices: 'Queen' (their 'Quebec' sounded like 'chebeci')
    if (st.lang === 'it' && st.mode === 'native' && key.startsWith('L_')) {
      // the Italian words the operator dictated alternate with ICAO; every other letter is ICAO
      if (!IT_WORDS.includes(key[2])) return 'en:' + key;
      if (R() < 0.5) return 'en:' + key;
      return key;
    }
    if (st.mode === 'en' || st.mode === 'native') return key;
    if (st.mode === 'acc') return 'en:' + key;
    return key.startsWith('L_') ? 'en:' + key : key;   // mixed: native phrases/numbers, ICAO letters
  };
  function spell(st, s) {
    const g = gapOf(st), out = [];
    for (const ch of s) {
      if (ch === '/') { out.push(K(st, 'P_SLASH'), g); continue; }
      out.push(K(st, /[0-9]/.test(ch) ? 'D_' + ch : 'L_' + ch), g);
    }
    return out;
  }
  // Italian operators often fuse the prefix: "ikappa" / "izeta" + digit, or "itinove", "iessezero" in one word
  function spellCall(st, call) {
    const m = /^I([KZUWVQTNSC])(\d)(.*)$/.exec(call);
    if (!m || st.lang !== 'it' || st.mode !== 'native') return spell(st, call);
    if (st.fuse === undefined) st.fuse = R() < 0.6;               // this operator's habit
    if (!st.fuse || R() < 0.2) return spell(st, call);
    const has = (k) => Audio.hasClip(st.voice, st.speed, k), g = gapOf(st);
    const p3 = 'PFX_I' + m[1] + m[2], p2 = 'PFX_I' + m[1];
    if (m[1] !== 'W' && has(p3) && R() < 0.5) return [p3, g, ...spell(st, m[3])];   // IW: only "ivudoppia" + digit
    if (has(p2)) return [p2, g, ...spell(st, m[2] + m[3])];
    return spell(st, call);
  }
  const P = (st, k) => [K(st, k), gapOf(st) * 2];
  const pause = (ms) => [ms];
  function callTokens(st, n = 1) {
    if (st.rec) { const t = [{ pcm: st.rec }, 380]; return n > 1 && R() < 0.5 ? t.concat(t) : t; }
    let t = []; const base = st.call.replace(/\/P$/, ''), port = /\/P$/.test(st.call);
    for (let i = 0; i < n; i++) {
      t = t.concat(spellCall(st, base)); if (port) t = t.concat(P(st, 'P_SLASH'), P(st, 'P_PORT'));
      t.push(380);
    }
    return t;
  }
  const serialStr = (st) => String(st.serial).padStart(3, '0');
  function exchTokens(st, withCorr) {
    let t = [];
    if (withCorr) t = t.concat(P(st, 'P_CORR'), P(st, 'P_MYCALL'), callTokens(st, 2));
    else if (R() < 0.35) t = t.concat(callTokens(st, 1));
    if (R() < 0.6) t = t.concat(P(st, pick(['P_QSL', 'P_ROGER'])));
    if (R() < 0.3) t = t.concat(P(st, 'P_YOUARE'));
    t = t.concat(P(st, 'P_' + st.rs), noSerial() ? [] : spell(st, serialStr(st)), pause(250));
    if (R() < 0.5) t = t.concat(P(st, 'P_LOCATOR'));
    t = t.concat(spell(st, st.loc));
    if (st.snr < 12 || R() < 0.2) t = t.concat(pause(350), spell(st, st.loc));   // weak: repeat locator
    return t.concat(extraTokens(st));
  }
  function extraTokens(st) {
    const has = (k) => Audio.hasClip(st.voice, st.speed, k);
    if (extraKind() === 'prov' && st.prov) {
      if (st.mode !== 'acc' && has('PROV_' + st.prov) && R() < 0.6) return [300, ...P(st, 'PROV_' + st.prov)];
      return [300, ...(has(K(st, 'P_PROV')) && R() < 0.5 ? P(st, 'P_PROV') : []), ...spell(st, st.prov)];
    }
    if (extraKind() === 'sez' && st.sez) return [300, ...(has('P_SEZ') && st.mode !== 'acc' && R() < 0.6 ? P(st, 'P_SEZ') : []), ...spell(st, st.sez)];
    if (extraKind() === 'sez' && st.prov && st.prov !== 'SM') return [300, ...nonSocio(st)];    // Italian, not an ARI member
    return [];
  }
  // "non socio": spoken clip when the voice has it, otherwise N S
  const nonSocio = (st) => Audio.hasClip(st.voice, st.speed, 'P_NONSOCIO') && !st.cw ? P(st, 'P_NONSOCIO') : spell(st, 'NS');
  const nrTokens = (st) => [...P(st, 'P_NUMBER'), ...spell(st, serialStr(st)), 300, ...spell(st, serialStr(st))];
  const locTokens = (st) => [...P(st, 'P_LOCATOR'), ...spell(st, st.loc), 300, ...spell(st, st.loc), ...extraTokens(st)];
  const tnxTokens = (st) => R() < 0.5 ? P(st, 'P_TNX') : [...P(st, 'P_QSL'), ...P(st, pick(['P_TU', 'P_GOODLUCK']))];

  async function say(st, tokens, delay) {
    const now = Audio.ctx.currentTime;
    if (st.tx && st.tx.t1 > now + delay) delay = st.tx.t1 - now + rr(0.25, 0.5);
    st.last = tokens; if (!st.qrm) lastHeard = st;
    if (st.cw) tokens = cwText(tokens);
    st.tx = await Audio.transmit(st, tokens, delay);
    ui.onHeard?.(st);
    return st.tx;
  }

  // ---------- my transmissions ----------
  // my language follows the station I am working: Italian with Italians, English with foreign stations
  // (an Italian voice then speaks English with its accent); with nobody in particular (CQ) the contest decides
  function myLang(peer) {
    if (cfg.englishOnly) return 'en';
    if (peer) return peer.lang === 'it' && peer.mode !== 'acc' ? 'it' : 'en';
    return national() ? 'it' : 'en';
  }
  // my recorded voice: whole CQ phrases with my call, "thanks" for TU, Italian numbers when I speak Italian
  let cqStreak = 0;
  function myTokens(kind, call, peer) {
    const t = myTokens0(kind, call, peer);
    if (cfg.monitorVoice !== 'my_voice') return t;
    const sp = mySpeed(), has = (k) => Audio.hasClip('my_voice', sp, k), itNum = myLang(peer) === 'it';
    if (kind === 'cq' && cfg.myCall.replace(/\/.*$/, '') === 'IC8TEM' && has('X_CQ_SHORT'))
      return [cqStreak % 4 === 3 && has('X_CQ_LONG') ? 'X_CQ_LONG' : 'X_CQ_SHORT'];        // the long one every 4th CQ nobody answers
    return t.map(k => typeof k !== 'string' ? k : k === 'P_TU' && has('P_TNX') ? 'P_TNX'
      : itNum && /^D_\d$/.test(k) && has('it:' + k) ? 'it:' + k : k);
  }
  function myTokens0(kind, call, peer) {
    const itVoice = Audio.voicesFor('it').includes(cfg.monitorVoice), L = itVoice ? myLang(peer) : 'en';
    const me = { mode: L === 'it' ? 'native' : itVoice ? 'acc' : 'en', lang: L, voice: cfg.monitorVoice, speed: mySpeed(),
      gapMul: cfg.monitorVoice === 'my_voice' ? 0.6 : 1 };      // my recordings: words closer together, as I really spell
    const myExtra = extraKind() === 'prov' ? [250, ...(L === 'it' && Audio.hasClip(me.voice, me.speed, 'PROV_' + cfg.myProv) ? P(me, 'PROV_' + cfg.myProv) : spell(me, cfg.myProv))]
      : extraKind() === 'sez' ? [250, ...(cfg.mySez ? spell(me, cfg.mySez) : nonSocio(me))] : [];   // no ARI section: always "non socio"
    const myPart = (k) => k === 'nr' ? sp(String(serialOut ?? mySerial).padStart(3, '0')) : k === 'loc' ? sp(cfg.myGrid) : myExtra.slice(1);
    const sp = (s) => spell(me, s);
    if (kind === 'cq') return [...P(me, 'P_CQ'), ...sp(cfg.myCall), 200, ...P(me, 'P_QRZ')];
    if (kind === 'exch') return [...(call ? sp(call.replace('?', '')) : []), 250, ...(peer && peer.cw ? sp('599') : P(me, 'P_59')), ...(noSerial() ? [] : sp(String(serialOut ?? mySerial).padStart(3, '0'))), 250, ...sp(cfg.myGrid), ...myExtra];
    if (kind === 'spcall') return [...sp(cfg.myCall), 300, ...sp(cfg.myCall)];
    if (kind === 'spexch') return [...P(me, 'P_QSL'), ...(peer && peer.cw ? sp('599') : P(me, 'P_59')), ...(noSerial() ? [] : sp(String(serialOut ?? mySerial).padStart(3, '0'))), 250, ...sp(cfg.myGrid), ...myExtra];
    if (kind === 'tu') return [...P(me, 'P_QSL'), ...P(me, 'P_TU'), ...sp(cfg.myCall)];
    if (kind === 'agn') return [...P(me, 'P_AGAIN'), ...P(me, 'P_PSE')];
    if (kind === 'nr') return Audio.hasClip(me.voice, me.speed, 'X_PSE_RPT_NR') ? ['X_PSE_RPT_NR'] : [...P(me, 'P_NUMBER'), ...P(me, 'P_AGAIN')];   // my recorded phrase
    if (kind === 'loc') return [...P(me, 'P_LOCATOR'), ...P(me, 'P_AGAIN')];
    if (kind === 'part') return [...sp(call.replace(/\?/g, '')), 250, ...P(me, 'P_QRZ')];      // "S 5 1 ... QRZ?"
    if (kind === 'callonly') return [...sp(call.replace(/\?/g, '')), 300, ...sp(call.replace(/\?/g, ''))];   // only the corrected call
    if (kind.startsWith('ask_')) { const k = kind.slice(4); return [...myPart(k), 300, ...myPart(k)]; }   // only what he asked
    return [500];
  }
  // Doubling: if I start while a station is still talking, he does not hear me (he is transmitting);
  // he only copies the part of my message that comes after he stops.
  // Returns { copied, hisEnd } for the station I am talking to.
  function doubling(peer, t0, t1) {
    if (!peer || !peer.tx || peer.tx.t1 < t0 + 0.35 || Math.abs(peer.freq - vfo) > 3000) return { copied: true, hisEnd: 0 };
    const missed = peer.tx.t1 - t0;
    return { copied: missed < 0.5 && t1 - peer.tx.t1 > 1, hisEnd: peer.tx.t1, missed };
  }
  // my message as CW text (Marconi contest, or a station that calls me in CW)
  const MY_WPM = { vslow: 16, slow: 18, normal: 22, fast: 26 };
  function myCwText(kind, call, peer) {
    const nr = noSerial() ? '' : ' ' + String(serialOut ?? mySerial).padStart(3, '0'), me = cfg.myCall, c = (call || '').replace(/\?/g, '');
    const ex = extraKind() === 'prov' ? ' ' + cfg.myProv : extraKind() === 'sez' ? ' ' + (cfg.mySez || 'NS') : '';
    const part = (k) => k === 'nr' ? nr.trim() : k === 'loc' ? cfg.myGrid : ex.trim();
    switch (kind) {
      case 'cq': return `CQ TEST ${me} ${me} K`;
      case 'exch': return `${c} 599${nr} ${cfg.myGrid}${ex}`;
      case 'spcall': return me;
      case 'spexch': return `R 599${nr} ${cfg.myGrid}${ex}`;
      case 'tu': return `TU ${me}`;
      case 'agn': return 'AGN?';
      case 'nr': return 'NR?';
      case 'loc': return 'LOC?';
      case 'part': return `${c}?`;
      case 'callonly': return `${c} ${c}`;
      default: return kind.startsWith('ask_') ? `${part(kind.slice(4))} ${part(kind.slice(4))}` : '';
    }
  }
  const txCw = (peer) => cwContest() || !!(peer && peer.cw);
  async function myTx(kind, call, peer) {
    if (cfg.external) {                  // the real logger / my microphone transmitted already: assume ~3 s
      const now = Audio.ctx.currentTime;
      return doubling(peer, now - 0.5, now + 2.5);
    }
    // stations are cut off while I transmit (I can't hear them)
    busy = true; ui.onTx?.(true, kind);
    Audio.setTxMute(true);
    const t = txCw(peer) ? Audio.ownCw(myCwText(kind, call, peer), cfg.myWpm || MY_WPM[mySpeed()] || 22, cfg.monitor, cfg.cwPitch || 650)
      : await Audio.ownTx(cfg.monitorVoice, mySpeed(), myTokens(kind, call, peer), cfg.monitor);
    // wait for the end of my message, or for Esc (abortTx) that cuts it short
    const aborted = await new Promise(r => { const id = setTimeout(() => { cutTx = null; r(false); }, Math.max(0, (t.t1 - Audio.ctx.currentTime) * 1000));
      cutTx = () => { clearTimeout(id); cutTx = null; Audio.cutOwn(); r(true); }; });
    Audio.setTxMute(false); busy = false; ui.onTx?.(false, kind);
    if (aborted) {          // he only heard part of it: as if not copied (and no doubling message)
      const now = Audio.ctx.currentTime, dd = doubling(peer, t.t0, now);
      return { copied: false, aborted: true, hisEnd: dd.hisEnd || 0 };
    }
    return doubling(peer, t.t0, t.t1);
  }
  let cutTx = null;
  function abortTx() { if (!cutTx) return false; cutTx(); return true; }
  // a station that did not copy me: after he stops, sometimes silence (he waits), more often "again?"
  function notCopied(st, d, extra = []) {
    st.copied = false; st.cutTx = !!d.aborted;
    if (d.aborted) ui.onAbort?.(st); else ui.onDouble?.(st);
    if (R() < 0.35) return;
    const wait = Math.max(0, Math.max(d.hisEnd, Audio.ctx.currentTime) - Audio.ctx.currentTime) + rr(0.4, 0.9);
    say(st, [...extra, ...P(st, 'P_AGAIN'), ...(R() < 0.5 ? P(st, 'P_PSE') : [])], wait);
  }
  // external logger: I transmitted with my own audio; just mute for the given duration
  const waitUntil = (t) => new Promise(r => setTimeout(r, Math.max(0, (t - Audio.ctx.currentTime) * 1000)));

  // ---------- my antenna (optional): a long yagi, a bit better where it points ----------
  // +4 dB on the beam, about -1 dB at 30 deg, -8 dB from 60 deg on, -5 dB at the back
  let az = 0;
  const angDiff = (a, b) => { const d = Math.abs(((a - b) % 360 + 360) % 360); return d > 180 ? 360 - d : d; };
  function beamDb(st) {
    if (!cfg.beam || !st || !st.loc || !Geo.validLoc(cfg.myGrid)) return 0;
    if (st.brg === undefined) st.brg = Geo.bearing(cfg.myGrid, st.loc);
    const d = angDiff(st.brg, az);
    return d > 150 ? -5 : 4 - 12 * Math.min(1, (d / 60) ** 2);
  }
  const beamLin = (st) => Math.pow(10, beamDb(st) / 20);
  function setAz(v) { az = ((Math.round(v) % 360) + 360) % 360; Audio.updateBeam(); ui.onAz?.(az); return az; }
  // ---------- caller behaviour ----------
  function spawnCallers() {
    const n = cfg.pileup ? pick([1, 2, 2, 3, 3, 3, 4, 4, 5, 6]) : pick([0, 1, 1, 1, 1, 1]);
    for (let i = 0; i < n; i++) {
      let s = null;
      if (cfg.recs?.length && !cwContest() && R() < cfg.recShare) s = recStation();
      if (!s && !(cfg.recs?.length && cfg.recShare >= 1 && !cwContest())) {
        s = randomStation();
        if (s && cfg.beam && R() > 0.35 + 0.65 * Math.min(1, beamLin(s) / 1.58)) s = randomStation();   // off my beam they hear my CQ less: often someone else calls
        if (s && (cwContest() || R() < (cfg.cwShare || 0))) makeCw(s);
      }
      if (s) callers.push(s);
    }
  }
  // a real voice from my recordings (N1MM WAV) calls me
  function recStation() {
    const busyCalls = new Set(callers.map(c => c.call));
    let free = cfg.recs.filter(r => !busyCalls.has(r.call) && !recUsed.has(r.id) && !log.some(q => q.ok && q.call === r.call && sameBand(q)));
    if (!free.length) free = cfg.recs.filter(r => !busyCalls.has(r.call));
    if (!free.length) return null;
    const rec = pick(free); recUsed.add(rec.id);
    const loc = stationLoc.get(rec.call) || stationLoc.get(rec.call.replace(/\/P$/, '')) || pool[(R() * pool.length) | 0][1];
    const st = finishStation(makeStation(rec.call, loc));
    st.rec = rec.pcm; st.style = { lilt: 0, age: 0 }; st.pitch = 1; st.micLow = 0; st.micPeak = 0; st.proc = 1.3;
    st.timbre = { throatF: 500, throatG: 0, nasal: false, nasalF: 1000, nasalG: 0, presF: 2300, presG: 0, rough: 0 };
    st.snr = Math.max(st.snr, 12);                      // a recording is already noisy: keep it readable
    return st;
  }
  // mixed-mode QSO: he answers in CW (my SSB, his CW: I give 599)
  function makeCw(st) {
    const [lo, hi] = cfg.cwWpm || [16, 28];
    st.cw = true; st.wpm = rr(lo, hi); st.tone = (cfg.cwPitch || 600) + (R() < 0.6 ? rr(-60, 60) : rr(-250, 250)); st.mode = 'en';   // tone = my pitch + how far off he is st.lang = 'en'; st.speed = 'fast'; st.gapMul = 1;
    st.offset = rr(-40, 40);
    return st;
  }
  const CW_WORD = { P_59: '5NN', P_57: '579', P_55: '559', P_QSL: 'R', P_ROGER: 'R', P_YOUARE: 'UR', P_NUMBER: 'NR', P_AGAIN: 'AGN', P_PSE: 'PSE',
    P_QRZ: 'QRZ?', P_TNX: 'TU 73', P_TU: 'TU', P_GOODLUCK: 'GL', P_MYCALL: 'DE', P_THISIS: 'DE', P_CQ: 'CQ TEST', P_YES: 'YES',
    P_LOCATOR: 'LOC', P_PROV: 'PROV', P_SEZ: 'SEZ', P_NONSOCIO: 'NS' };
  // the tokens a station would say -> the CW text he sends
  function cwText(tokens) {
    const words = []; let w = '';
    const brk = () => { if (w) words.push(w); w = ''; };
    for (const t0 of tokens) {
      if (typeof t0 === 'number') { if (t0 > 150) brk(); continue; }
      if (typeof t0 !== 'string') continue;
      const t = t0.replace(/^en:/, '');
      if (/^[LD]_/.test(t)) { w += t[2]; continue; }
      if (t === 'P_SLASH') { w += '/'; continue; }
      if (t === 'P_PORT') { w += 'P'; continue; }
      if (t.startsWith('PROV_')) { brk(); words.push(t.slice(5)); continue; }
      if (t.startsWith('PFX_')) { brk(); w = t.slice(4); continue; }
      brk(); if (CW_WORD[t]) words.push(CW_WORD[t]);
    }
    brk();
    return words.join(' ');
  }
  function callersRespond(maxStart = 1.4) {
    callers = callers.filter(c => c.tries > 0 && !c.worked);
    for (const c of callers) {
      c.freq = cqFreq + c.offset + rr(-12, 12);       // each call lands a little differently
      c.tries--;
      say(c, callTokens(c, R() < 0.3 ? 2 : 1), cfg.pileup ? rr(0.1, Math.min(maxStart, 0.6)) : rr(0.15, maxStart));
    }
  }

  const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n]; };
  const matchesPartial = (call, pat) => { const p = pat.replace(/\?/g, ''); return p.length > 0 && call.includes(p); };
  // a piece of a callsign: has '?', is not a complete call, or only matches as a fragment of a caller
  const FULL = /^([A-Z0-9]{1,3}\/)?[A-Z0-9]{1,3}[0-9][A-Z]{1,4}(\/P)?$/;
  function isPartial(call) {
    if (call.includes('?') || !FULL.test(call)) return true;
    if (callers.some(c => c.call === call || lev(c.call, call) <= 2) || runners.some(r => r.call === call)) return false;
    return callers.some(c => c.call.includes(call));
  }

  // ---------- actions (from keyboard or external logger) ----------
  async function cq() {
    if (busy) return;
    if (working && working.runner) { working.inQso = false; }
    working = null;
    if (Math.abs(vfo - cqFreq) > 300) { callers = []; cqFreq = vfo; }   // new run frequency: old callers stay behind
    if ((await myTx('cq')).aborted) { ui.onAbort?.(null); return; }
    cqStreak++;
    if (!callers.length || R() < 0.5) spawnCallers();
    callersRespond();
  }
  // I send call + my exchange
  // what a station may ask me again: only the number, the locator, the province or the section
  function askKinds() { return [...(noSerial() ? [] : ['nr', 'nr']), 'loc', 'loc', ...(extraKind() ? [extraKind()] : [])]; }
  const ASK_KEY = { nr: 'P_NUMBER', loc: 'P_LOCATOR', prov: 'P_PROV', sez: 'P_SEZ' };
  const askTokens = (st, k) => [...P(st, ASK_KEY[k]), ...P(st, 'P_AGAIN'), ...(R() < 0.4 ? P(st, 'P_PSE') : [])];
  const pAsk = (st) => 0.12 + (st.snr < 8 ? 0.12 : 0);
  // he asked: I send only that part
  async function answerAsk(st) {
    const k = st.ask, dd = await myTx('ask_' + k, null, st);
    if (!dd.copied) { notCopied(st, dd); return true; }
    st.ask = null; ui.onAsk?.(st, null);
    return false;
  }
  async function sendExchange(call) {
    if (busy) return;
    const asking = callers.find(c => c.ask && (c.call === call || lev(c.call, call) <= 2));
    if (asking && !asking.runner) {                          // he asked for one part: I repeat only that, then he gives his report
      if (await answerAsk(asking)) return;
      working = asking; say(asking, exchTokens(asking, false), rr(0.3, 0.7)); return;
    }
    const rn = runners.find(r => (r.call === call || r.call.replace(/\/P$/, '') === call || (lev(r.call, call) <= 1 && call.length > 3)) && Math.abs(r.freq - vfo) < 2500);
    if (rn) return spCall(rn, call);
    const part = isPartial(call);
    const peer = part ? null : callers.find(c => c.call === call) || callers.find(c => lev(c.call, call) <= 2) || null;
    const dd = await myTx(part ? 'part' : 'exch', call, peer);
    if (peer && !dd.copied) { working = peer; notCopied(peer, dd); return; }
    if (dd.aborted) { ui.onAbort?.(null); return; }   // he was still calling: send it again (F2)
    if (peer) peer.copied = true;
    if (part) {                                             // partial query: matching stations repeat
      for (const c of callers.filter(c => matchesPartial(c.call, call))) say(c, callTokens(c, 2), rr(0.2, 0.8));
      return;
    }
    const exact = callers.find(c => c.call === call || c.call.replace(/\/P$/, '') === call);
    if (exact) {
      working = exact; exact.patience = 0;
      if (!exact.asked && R() < pAsk(exact)) {               // "number again?": he needs one part of my report first
        exact.asked = true; exact.ask = pick(askKinds()); ui.onAsk?.(exact, exact.ask);
        say(exact, [...(R() < 0.5 ? P(exact, 'P_QSL') : []), ...askTokens(exact, exact.ask)], rr(0.3, 0.7));
      } else say(exact, exchTokens(exact, false), rr(0.25, 0.7));
    }
    else {
      const near = callers.map(c => [c, lev(c.call, call)]).filter(([, d]) => d <= 2).sort((a, b) => a[1] - b[1])[0];
      if (near) { working = near[0]; say(near[0], exchTokens(near[0], R() < 0.75), rr(0.3, 0.8)); }
      else if (working && lev(working.call, call) <= 2) say(working, exchTokens(working, true), rr(0.3, 0.8));
      else callersRespond(1.0);                               // nobody recognized: they call again
    }
    // lids keep calling over the QSO
    for (const c of callers) if (c !== working && c.lid) say(c, callTokens(c, 1), rr(0.1, 0.6));
  }
  // I corrected only the call after sending my report: I send just the call, he confirms or corrects it
  async function sendCallFix(call) {
    if (busy) return;
    const st = working;
    if (!st || st.runner || lev(st.call.replace(/\/P$/, ''), call.replace(/\/P$/, '')) > 3) return sendExchange(call);
    const dd = await myTx('callonly', call, st);
    if (!dd.copied) { notCopied(st, dd); return; }
    if (st.call === call || st.call.replace(/\/P$/, '') === call) say(st, P(st, pick(['P_QSL', 'P_ROGER', 'P_YES'])), rr(0.3, 0.6));
    else say(st, [...P(st, 'P_CORR'), ...callTokens(st, 2)], rr(0.3, 0.6));
  }
  // answer to "number/locator/... again?" without typing anything (F2 or the button)
  async function answerPending() {
    const st = [working, ...callers, ...runners].find(x => x && x.ask);
    if (!st || busy) return false;
    if (st.runner) { await resendSp(st); return true; }
    if (await answerAsk(st)) return true;
    working = st; say(st, exchTokens(st, false), rr(0.3, 0.7)); return true;
  }
  // ---------- S&P: I answer a station calling CQ ----------
  async function spCall(rn, call) {
    if (rn.pendingRes) return resendSp(rn);
    const dd = await myTx('spcall', null, rn);
    if (!dd.copied) {                                   // I called over his CQ (or cut my call): he did not hear me
      if (dd.aborted) ui.onAbort?.(rn);
      if (R() < 0.45) return;                           // he goes on with his CQs
      rn.inQso = true; rn.next = Infinity; working = rn;
      say(rn, [...P(rn, 'P_QRZ')], Math.max(0, dd.hisEnd - Audio.ctx.currentTime) + rr(0.4, 0.9));
      return;
    }
    const d = Math.abs(rn.freq - vfo);
    rn.inQso = true; rn.next = Infinity;
    if (d > 350) { say(rn, [...P(rn, 'P_QRZ'), 300, ...P(rn, 'P_QRZ')], rr(0.3, 0.8)); working = rn; return; }   // heard me badly
    working = rn;
    const me = cfg.myCall;
    say(rn, [...spell(rn, me), 250, ...(call !== rn.call ? [...P(rn, 'P_CORR'), ...callTokens(rn, 1)] : []), ...exchTokens(rn, false)], rr(0.3, 0.7));
  }
  function runnerCqTokens(r) {
    const cqk = Audio.hasClip(r.voice, r.speed, K(r, 'P_CQ').replace(/^en:/, r.mode === 'native' ? '' : 'en:')) ? 'P_CQ' : 'P_QRZ';
    return [...P(r, cqk), ...callTokens(r, R() < 0.7 ? 2 : 1), ...(R() < 0.5 ? P(r, 'P_QRZ') : [])];
  }
  function spawnRunners() {
    const n = cfg.activity || 0;
    while (runners.length < n) {
      const st = randomStation(); if (!st) break;
      let f, k = 0;
      do { f = Math.round((BAND_LO + 5000 + R() * (BAND_HI - BAND_LO - 10000)) / 100) * 100; k++; }
      while (k < 50 && (runners.some(r => Math.abs(r.freq - f) < 3500) || Math.abs(f - cqFreq) < 4000));
      if (cwContest()) makeCw(st);
      st.dial = f; st.freq = f + tuneOffset(R() < pMistune); st.runner = true; st.inQso = false; st.next = Audio.ctx.currentTime + rr(0.5, 12);
      st.tries = 1e9;
      runners.push(st);
    }
  }
  // QRM: stations that do not listen to me, 1 kHz away (70%) or right on my frequency (30%)
  function spawnQrm() {
    const n = cfg.qrm === 1 ? 1 : cfg.qrm >= 2 ? 2 + (R() < 0.5 ? 1 : 0) : 0;
    while (qrmers.length < n) {
      const st = randomStation(); if (!st) break;
      st.qrm = true; st.tries = 1e9; if (cwContest()) makeCw(st);
      st.qrmOff = R() < 0.7 ? (R() < 0.5 ? -1 : 1) * rr(950, 1050) : rr(-20, 20);   // 70% adjacent ~1 kHz, 30% right on my frequency
      st.snr = rr(8, 34) - (Math.abs(st.qrmOff) < 500 ? 10 : 0);   // on my frequency: 10 dB lower (VHF, not HF)
      st.next = Audio.ctx.currentTime + rr(2, 10);
      qrmers.push(st);
    }
  }
  // runners call CQ periodically; sometimes they work somebody else (traffic you can hear)
  setInterval(() => {
    if (!cfg || !ui.running?.() || !Audio.ctx) return;
    spawnRunners(); spawnQrm();
    const now = Audio.ctx.currentTime;
    for (const q of qrmers) {
      if (now < q.next || (q.tx && now < q.tx.t1)) continue;
      q.freq = cqFreq + q.qrmOff;
      let tok;
      if (R() < 0.5) { const other = randomStation(); tok = other ? [...spell(q, other.call.replace(/\/P$/, '')), 300, ...exchTokens(q, false)] : runnerCqTokens(q); q.serial++; }
      else tok = runnerCqTokens(q);
      q.next = Infinity;
      say(q, tok, 0).then(tx => { q.next = tx.t1 + rr(1.5, 7); });
    }
    // now and then a QRM station moves on and another one comes
    if (R() < 0.004 && qrmers.length) qrmers.splice((R() * qrmers.length) | 0, 1);
    for (const r of runners) {
      if (r.inQso || now < r.next) continue;
      if (r.tx && now < r.tx.t1) continue;
      let tok;
      if (R() < 0.25) {             // a QSO with another (unheard) station
        const other = randomStation();
        tok = other ? [...spell(r, other.call.replace(/\/P$/, '')), 300, ...exchTokens(r, false)] : runnerCqTokens(r);
        r.serial++;
      } else tok = runnerCqTokens(r);
      say(r, tok, 0).then(tx => { r.next = tx.t1 + rr(2.5, 8); });
      r.next = Infinity;
    }
    // occasionally a runner leaves the band and another one appears
    if (R() < 0.01 && runners.length) { const i = (R() * runners.length) | 0; if (!runners[i].inQso) runners.splice(i, 1); }
  }, 500);

  async function repeat(kind) {
    if (busy) return;
    const st = working || lastHeard; const dd = await myTx(kind, null, st);
    if (!st || dd.aborted) return;
    const tokens = kind === 'nr' ? nrTokens(st) : kind === 'loc' ? locTokens(st) : (st.last || callTokens(st, 2));
    say(st, tokens, rr(0.3, 0.7));
  }
  // log the QSO (entry contains call, serial, locator)
  async function logQso(q, external = false) {
    cqStreak = 0;
    const truth = working && (lev(working.call, q.call) <= 3) ? working
      : callers.find(c => lev(c.call, q.call) <= 2) || null;
    const res = score(q, truth);
    log.push(res);
    ui.onLog?.(res);
    if (truth && !truth.runner) { truth.worked = true; callers = callers.filter(c => c !== truth); }
    const sp = working && working.runner;
    const dd = !external ? await myTx(sp ? 'spexch' : 'tu', null, truth || working) : (await new Promise(r => setTimeout(r, 300)), sp ? await myTx('spexch', null, working) : { copied: true });
    mySerial++;
    if (sp && !dd.copied) {                             // my report went over his exchange: he did not copy it
      const rn = working; rn.pendingRes = res; res.q = q;
      rescore(res, rn, false);
      notCopied(rn, dd);
      return;
    }
    if (sp && !working.asked && R() < pAsk(working)) {    // he asks one part of my report again
      const rn = working; rn.asked = true; rn.ask = pick(askKinds()); rn.pendingRes = res; res.q = q;
      rescore(res, rn, false); ui.onAsk?.(rn, rn.ask);
      say(rn, askTokens(rn, rn.ask), rr(0.3, 0.6));
      return;
    }
    if (sp) {
      const rn = working; working = null;
      rn.serial++; rn.inQso = false;
      say(rn, [...tnxTokens(rn), 400, ...runnerCqTokens(rn)], rr(0.3, 0.6)).then(tx => { rn.next = tx.t1 + rr(2, 6); });
      return;
    }
    // worked station may say thanks, or correct its call if logged wrong
    let d = 0.3;
    if (truth) {
      if (truth.call !== q.call && R() < 0.5) { say(truth, [...P(truth, 'P_CORR'), ...P(truth, 'P_MYCALL'), ...callTokens(truth, 2)], 0.3); d = 2.5; }
      else if (R() < 0.55) { say(truth, tnxTokens(truth), 0.25); d = 1.8; }
    }
    working = null;
    if (cfg.pileup && R() < 0.6) spawnCallers();
    setTimeout(() => { if (!busy) callersRespond(1.2); }, d * 1000);
  }
  // the QSO in the log changes when the station finally copies (or not) my exchange
  function rescore(res, st, copied) {
    st.copied = copied;
    res.ok = false;                                   // not counted by the DUPE check
    const nrS = res.nrS, utc = res.utc, q = res.q, r = score(q, st);
    Object.assign(res, r, { nrS, utc, q });
    ui.onLogFix?.(res);
  }
  // S&P: he asked again; I send my report again
  async function resendSp(rn) {
    const res = rn.pendingRes; serialOut = +res.nrS;
    const dd = rn.ask ? await myTx('ask_' + rn.ask, null, rn) : await myTx('spexch', null, rn); serialOut = null;
    if (!dd.copied) { notCopied(rn, dd); return; }
    if (rn.ask) { rn.ask = null; ui.onAsk?.(rn, null); }
    rn.pendingRes = null; rescore(res, rn, true);
    working = null; rn.serial++; rn.inQso = false;
    say(rn, [...tnxTokens(rn), 400, ...runnerCqTokens(rn)], rr(0.3, 0.6)).then(tx => { rn.next = tx.t1 + rr(2, 6); });
  }
  function score(q, st) {
    const now = new Date();
    const r = { utc: now.toISOString().substr(11, 5), call: q.call, rsS: st && st.cw ? '599' : '59', nrS: String(serialOut ?? mySerial).padStart(3, '0'),
      rsR: q.rs || '59', nrR: q.nr, loc: q.loc, extra: (q.extra || '').toUpperCase(), km: 0, pts: 0, ok: false, err: [] };
    if (!st) { r.err.push('NIL: nessuna stazione ' + q.call); return r; }
    if (st.cw && r.rsR.length === 2) r.rsR += '9';                      // CW: RST
    if (log.some(o => o.ok && o.call === st.call && sameBand(o))) r.err.push('DUPE');
    r.band = band.b;
    if (st.call !== q.call) r.err.push('CALL ' + st.call);
    if (!noSerial() && +q.nr !== st.serial) r.err.push('NR ' + String(st.serial).padStart(3, '0'));
    if ((q.loc || '').toUpperCase() !== st.loc) r.err.push('LOC ' + st.loc);
    if (st.copied === false) r.err.push(st.cutTx ? 'NON COPIATO: hai interrotto la trasmissione' : 'NON COPIATO: hai trasmesso sopra di lui');
    const ex = extraKind() === 'prov' ? st.prov : extraKind() === 'sez' ? (st.sez || (st.prov && st.prov !== 'SM' ? 'NS' : '')) : '';
    if (extraKind() && (q.extra || '').toUpperCase() !== ex) r.err.push((extraKind() === 'sez' ? 'SEZ ' : 'PROV ') + (ex || '(nessuna)'));
    r.km = Math.round(Geo.qrb(cfg.myGrid, st.loc));
    r.ok = !r.err.length;
    const km = Geo.qrb(cfg.myGrid, st.loc);
    let pts = Math.max(1, r.km);
    if (cfg.contest === 'iaru') pts = Math.floor(km) + 1;                 // IARU R1: truncated km + 1
    if (cfg.contest === 'iac' && r.ok && isItalian(st.call)) {           // IAC: bonus for each new Italian square
      const sq = st.loc.substr(0, 4), b = IAC_BONUS[sq] || 0;
      if (b && !log.some(o => o.ok && o.sq === sq)) { pts += b; r.bonus = b; }
    }
    r.sq = st.loc.substr(0, 4);
    if (cfg.contest === 'lazio') pts *= Math.max(lazioCoef(cfg.myCall, cfg.myProv), lazioCoef(st.call, st.prov));
    if (cfg.contest === 'sezioni' && !isItalian(st.call)) pts = 0;
    r.pts = r.ok ? pts : 0; r.sez = st.sez;
    r.truth = st.call + (noSerial() ? '' : ' ' + String(st.serial).padStart(3, '0')) + ' ' + st.loc + (ex ? ' ' + ex : '');
    return r;
  }
  function stats() {
    const valid = log.filter(q => q.ok), mins = Math.max(1, (Date.now() - t0) / 60000);
    const best = valid.reduce((b, q) => q.km > (b?.km || 0) ? q : b, null);
    const qsoPts = valid.reduce((s, q) => s + q.pts, 0);
    const mults = cfg.contest === 'sezioni' ? new Set(valid.filter(q => q.sez).map(q => q.sez)).size : 0;
    let points = cfg.contest === 'sezioni' ? qsoPts * mults : qsoPts, perBand = null;
    if (multi()) {
      perBand = BANDS.map(bd => { const v = valid.filter(q => (q.band || '144') === bd.b); return { b: bd.b, n: v.length, pts: v.reduce((s, q) => s + q.pts, 0), coef: bd.b === '144' ? 1 : (cfg.coef?.[bd.b] ?? 1) }; }).filter(x => x.n);
      points = perBand.reduce((s, x) => s + x.pts * x.coef, 0);
    }
    return { qsoPts, mults, points, perBand, band: band.b, valid: valid.length, total: log.length,
      errPct: log.length ? Math.round(100 * (log.length - valid.length) / log.length) : 0,
      rate: Math.round(log.length * 60 / mins), avg: valid.length ? Math.round(valid.reduce((s, q) => s + q.km, 0) / valid.length) : 0,
      best, nextNr: mySerial };
  }
  // keep the band alive: if idle, callers retry; occasionally a fresh station calls in
  setInterval(() => {
    if (!cfg || busy || !ui.running?.()) return;
    const quiet = Audio.ctx && ![...callers].some(c => c.tx && Audio.ctx.currentTime < c.tx.t1 + 2.5);
    if (quiet && !working && R() < 0.25) { if (R() < 0.4 || !callers.length) { const s = randomStation(); if (s) callers.push(s); } callersRespond(0.8); }
  }, 2500);

  // live speed change (+/- keys): new level for me and every station on the band
  function setSpeed(s) {
    cfg.speed = s;
    for (const st of [...callers, ...runners]) if (!st.cw) st.speed = stationSpeed();
    return s;
  }
  return { isPartial, SPEEDS, SPEED_NAME, setSpeed, get speed() { return cfg.speed; }, get runners() { return runners; }, get vfo() { return vfo; }, get cqFreq() { return cqFreq; },
    setVfo(hz) { const old = vfo; vfo = Math.max(BAND_LO - 50000, Math.min(BAND_HI + 50000, Math.round(hz))); Audio.setVfo(vfo); ui.onVfo?.(vfo, old); },
    BANDS, get band() { return band; }, multi,
    setBand(b) {
      const nb = BANDS.find(x => x.b === String(b)); if (!nb || nb === band || busy) return band;
      serials[band.b] = mySerial; band = nb; mySerial = serials[band.b] || 1;      // a progressive number for each band
      callers = []; working = null; lastHeard = null; runners = []; qrmers = []; Audio.stopAll();
      buildPool(); return band;
    },
    setAz, get az() { return az; }, beamDb, get stations() { return stations; },
    get BAND_LO() { return BAND_LO; }, get BAND_HI() { return BAND_HI; }, cwContest, sendCallFix, answerPending,
    get pendingAsk() { return [working, ...callers, ...runners].find(x => x && x.ask) || null; }, provOf, sezByProv, sezByDist, sezNear, sezNearest, national, extraKind, noSerial, get callers() { return callers; }, get qrmers() { return qrmers; }, load, setup, cq, sendExchange, repeat, logQso, stats, get log() { return log; }, get working() { return working; }, get busy() { return busy; },
    abortTx, externalTx(on) { busy = on; Audio.setTxMute(on); ui.onTx?.(on, 'ext'); } };
})();
