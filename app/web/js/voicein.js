// Voice input: the operator speaks into the microphone like on air ("CQ contest IC8TEM QRZ?",
// "Sierra Five One Victor Charlie five nine zero zero one ...", "again?", "QSL grazie").
// Two engines:
//  - 'vosk'  offline, in the browser (Kaldi/Vosk WASM, lib/vosk.js + models/vosk-<lang>.tar.gz),
//            restricted to the contest vocabulary, so it is fast and precise and needs no internet
//  - 'web'   the browser's own speech recognition (Edge/Chrome, online service)
const VoiceIn = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, on = false, handler = null, onState = null;
  let vosk = { model: null, lang: '', rec: null, ctx: null, stream: null, node: null };
  const W = {
    alfa: 'A', alpha: 'A', bravo: 'B', charlie: 'C', charly: 'C', delta: 'D', echo: 'E', foxtrot: 'F', fox: 'F', golf: 'G', hotel: 'H',
    india: 'I', juliet: 'J', juliett: 'J', kilo: 'K', lima: 'L', mike: 'M', november: 'N', oscar: 'O', papa: 'P', quebec: 'Q',
    romeo: 'R', sierra: 'S', tango: 'T', uniform: 'U', victor: 'V', whiskey: 'W', whisky: 'W', xray: 'X', yankee: 'Y', zulu: 'Z',
    zero: '0', oh: '0', one: '1', won: '1', two: '2', to: '2', too: '2', three: '3', tree: '3', four: '4', for: '4', fower: '4',
    five: '5', fife: '5', six: '6', seven: '7', eight: '8', ate: '8', nine: '9', niner: '9', stroke: '/', slash: '/', portable: 'P',
    // Italian table (cities), mixed freely with ICAO
    ancona: 'A', bologna: 'B', como: 'C', domodossola: 'D', empoli: 'E', firenze: 'F', genova: 'G', acca: 'H', italia: 'I', imola: 'I',
    jolly: 'J', juventus: 'J', kappa: 'K', livorno: 'L', milano: 'M', napoli: 'N', otranto: 'O', palermo: 'P', padova: 'P', quarto: 'Q', queen: 'Q', roma: 'R',
    savona: 'S', torino: 'T', udine: 'U', venezia: 'V', washington: 'W', xilofono: 'X', xeres: 'X', ics: 'X', yacht: 'Y', york: 'Y', zara: 'Z',
    uno: '1', due: '2', tre: '3', quattro: '4', cinque: '5', sei: '6', sette: '7', otto: '8', nove: '9', barra: '/', portatile: 'P',
    // Italian-model spellings of ICAO words (the Italian lexicon writes them as they sound)
    ciarli: 'C', ciarlie: 'C', eco: 'E', ecò: 'E', fostrot: 'F', fokstrot: 'F', giuliet: 'J', maik: 'M', majk: 'M', novembre: 'N',
    viktor: 'V', uiski: 'W', iankì: 'Y', iankee: 'Y', sulu: 'Z', zulù: 'Z',
    // Italian letter names, used in fused prefixes ("i kappa", "i zeta", "i ti nove", "i esse zero")
    zeta: 'Z', esse: 'S', ti: 'T', enne: 'N', vu: 'V', vudoppia: 'W', cu: 'Q', ci: 'C', elle: 'L', emme: 'M', erre: 'R', effe: 'F', gi: 'G', bi: 'B', di: 'D', pi: 'P', ics: 'X',
    ikappa: 'IK', izeta: 'IZ', iwudoppia: 'IW', ivudoppia: 'IW', itinove: 'IT9', iessezero: 'IS0',
  };
  const RX = {
    again: /\b(again|repeat|agn|ripeti|ripetere|ancora)\b/, nr: /\b(number|serial|nr|numero|progressivo)\b/,
    loc: /\b(locator|locater|grid|square|locatore|quadratone|provincia|sezione)\b/,
    cq: /\b(cq|contest|seek you|ci cu|ciqu)\b/, tu: /\b(qsl|thank|thanks|roger|tnx|73|grazie|ricevuto)\b/,
    qrz: /\b(qrz|q r z|q r zed|querrezeta|cue are zed)\b|\b(erre|barra) zeta\b/,
  };
  // words the offline recognizer may hear (everything else becomes [unk])
  // a small vocabulary per language: fewer words = fewer confusions (no "thank"/"you" stealing letters)
  const ICAO = 'alfa alpha bravo charlie delta echo foxtrot golf hotel india juliet juliett kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey x ray yankee zulu';
  const GRAMMAR = {
    en: ICAO + ' zero one two three four five six seven eight nine niner stroke slash portable' +
      ' again repeat please number serial locator grid cq seek you contest qrz q r z zed qsl roger',
    it: ICAO + ' ancona bologna como empoli firenze genova acca italia imola juventus kappa livorno milano napoli otranto palermo padova queen roma' +   // no "quarto": too close to "quattro" (say Quebec for Q)
      ' savona torino udine venezia washington xilofono ics yacht york zara zeta esse ti enne vu doppia doppio cu ci elle emme effe gi bi di pi i u o ikappa izeta iwudoppia ivudoppia itinove iessezero ciarli eco giuliet maik novembre viktor uiski sulu' +
      ' zero uno due tre quattro cinque sei sette otto nove barra portatile' +
      ' ripeti ripetere ancora numero progressivo locatore locator quadratone provincia sezione contest ci cu ciqu qrz querrezeta erre zeta qsl grazie ricevuto',
  };

  // transcript -> { kind, call }
  function interpret(text, myCall) {
    let t = ' ' + text.toLowerCase().replace(/x ray/g, 'xray').replace(/vu (doppia|doppio)/g, 'vudoppia').replace(/question mark/g, 'question').replace(/[.,!;:]/g, ' ') + ' ';
    // the report "five nine" / "cinque nove" / "59" separates the callsign from the rest
    t = t.replace(/\b(five|fife|cinque) (nine|niner|nove)\b/g, ' , ').replace(/\b59(\d*)\b/g, ' , $1');
    if (RX.again.test(t)) return { kind: RX.nr.test(t) ? 'nr' : RX.loc.test(t) ? 'loc' : 'agn' };
    const qrz = RX.qrz.test(t);
    // "cu erre zeta": the "cu" is often misheard (zulu, ci...), so drop the word before "erre zeta" too
    t = t.replace(/\b(q r zed|q r z|qrz|querrezeta|cue are zed)\b/g, ' ').replace(/\b(\S+ )?(erre|barra) zeta\b/g, ' ');
    let s = '';
    for (const w of t.trim().split(/\s+/)) {
      if (W[w] !== undefined) s += W[w];
      else if (/^\d+$/.test(w)) s += w;
      else if (/^[a-z]$/.test(w)) s += w.toUpperCase();
      else if (/^[a-z0-9\/]{3,10}$/.test(w) && /\d/.test(w) && /[a-z]/.test(w)) s += w.toUpperCase();   // "ic8tem" as a word
      else if (w === 'question') s += '?';
      else s += ' ';
    }
    const groups = s.trim().split(/\s+/).filter(Boolean);
    const cq = RX.cq.test(t), tu = RX.tu.test(t);
    const calls = groups.filter(g => g !== myCall && /[A-Z?]/.test(g) && (/\d/.test(g) || g.includes('?') || qrz) && !/^[A-R]{2}\d\d[A-X]{2}$/.test(g));
    // "CQ contest IC8TEM QRZ?" is always a CQ (my call may be misheard, it does not matter)
    if (cq) return { kind: 'cq' };
    // "India Kilo Four QRZ?" = a piece of a callsign
    if (qrz && calls.length) return { kind: 'exch', call: calls[0].replace(/\?/g, '') + '?' };
    if (calls.length) return { kind: tu ? 'tu' : 'exch', call: calls[0] };
    if (qrz) return { kind: 'cq' };
    if (tu) return { kind: 'tu' };
    return { kind: 'none', raw: s };
  }

  // ---------- offline engine (Vosk) ----------
  const loadScript = (src) => new Promise((ok, ko) => { if (window.Vosk) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error(T('lib/vosk.js mancante'))); document.head.appendChild(s); });
  async function voskWords(lang) {
    // keep only the words that exist in the model's lexicon (unknown grammar words make Vosk complain)
    const list = [...new Set(GRAMMAR[lang].split(/\s+/))];
    try {
      const known = await (await fetch('models/vosk-' + lang + '.words.json')).json(), K = new Set(known);
      return list.filter(w => K.has(w));
    } catch (e) { return list; }
  }
  async function ensureModel(L) {
    await loadScript('lib/vosk.js');
    if (!vosk.model || vosk.lang !== L) {
      if (vosk.model) try { vosk.model.terminate(); } catch (e) {}
      vosk.model = await Vosk.createModel(new URL('models/vosk-' + L + '.tar.gz', location.href).href);
      vosk.lang = L;
    }
  }
  // Recognize a recording (Float32Array, 16 kHz): one entry per utterance, with times in seconds
  async function recognizeClip(x, lang, myCall) {
    const L = /^it/.test(lang) ? 'it' : 'en';
    await ensureModel(L);
    const words = await voskWords(L);
    const r = new vosk.model.KaldiRecognizer(16000, JSON.stringify(words.concat('[unk]')));
    try { r.setWords(true); } catch (e) {}
    const utts = []; let last = Date.now(), finalAsked = false;
    r.on('result', (m) => {
      last = Date.now();
      const w = (m.result.result || []).filter(x => x.word !== '[unk]');
      const text = (m.result.text || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) utts.push({ text, start: w.length ? w[0].start : 0, end: w.length ? w[w.length - 1].end : 0, ...interpret(text, myCall) });
    });
    const step = 8000;                                      // half a second at a time
    for (let i = 0; i < x.length; i += step) r.acceptWaveformFloat(x.subarray(i, Math.min(x.length, i + step)), 16000);
    r.retrieveFinalResult(); finalAsked = true; last = Date.now();
    // the worker answers in order: wait until it has been quiet for a moment
    await new Promise(ok => { const t = setInterval(() => { if (finalAsked && Date.now() - last > 1500) { clearInterval(t); ok(); } }, 200); });
    try { r.remove(); } catch (e) {}
    return utts;
  }
  async function startVosk(myCall, lang, noMic = false) {
    const L = /^it/.test(lang) ? 'it' : 'en';
    onState?.('loading', T('carico il riconoscimento offline ({0})…', L.toUpperCase()));
    await ensureModel(L);
    const words = await voskWords(L);
    if (noMic) { vosk.rec = new vosk.model.KaldiRecognizer(16000, JSON.stringify(words.concat('[unk]'))); }   // test: audio comes from feed()
    else {
      const base = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, dev = localStorage.getItem('vcs_mic');
      try { vosk.stream = await navigator.mediaDevices.getUserMedia({ audio: dev ? { ...base, deviceId: { exact: dev } } : base }); }
      catch (e) { if (!dev) throw e; console.warn('mic scelto non disponibile, uso il predefinito', e); vosk.stream = await navigator.mediaDevices.getUserMedia({ audio: base }); }
      vosk.ctx = new AudioContext();
      vosk.rec = new vosk.model.KaldiRecognizer(vosk.ctx.sampleRate, JSON.stringify(words.concat('[unk]')));
    }
    let speaking = false;
    vosk.rec.on('partialresult', (m) => {
      const p = (m.result.partial || '').replace(/\[unk\]/g, '').trim();
      if (p) { speaking = true; onState?.('speaking', p); }
    });
    vosk.rec.on('result', (m) => {
      const txt = (m.result.text || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim();
      if (speaking || txt) onState?.('idle', txt);
      speaking = false;
      if (txt) handler?.(interpret(txt, myCall), txt);
    });
    if (noMic) return;
    const src = vosk.ctx.createMediaStreamSource(vosk.stream);
    vosk.node = vosk.ctx.createScriptProcessor(4096, 1, 1);
    vosk.node.onaudioprocess = (e) => { if (on) try { vosk.rec.acceptWaveform(e.inputBuffer); } catch (err) {} };
    const mute = vosk.ctx.createGain(); mute.gain.value = 0;          // keep the processor running without echoing the mic
    src.connect(vosk.node); vosk.node.connect(mute); mute.connect(vosk.ctx.destination);
    onState?.('ready', T('riconoscimento offline pronto ({0} parole)', words.length));
  }
  function stopVosk() {
    try { vosk.node && vosk.node.disconnect(); } catch (e) {}
    try { vosk.stream && vosk.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { vosk.rec && vosk.rec.remove(); } catch (e) {}
    try { vosk.ctx && vosk.ctx.close(); } catch (e) {}
    vosk.node = vosk.stream = vosk.rec = vosk.ctx = null;
  }

  // ---------- online engine (browser) ----------
  function startWeb(myCall, lang) {
    if (!SR) throw new Error(T('riconoscimento del browser non disponibile: usa Edge o Chrome'));
    rec = new SR(); rec.lang = lang || 'en-US'; rec.continuous = true; rec.interimResults = true;
    rec.onspeechstart = () => onState?.('speaking');
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const txt = r[0].transcript; onState?.('idle', txt); handler?.(interpret(txt, myCall), txt); }
        else onState?.('speaking', r[0].transcript);
      }
    };
    rec.onend = () => { if (on) try { rec.start(); } catch (e) {} };
    rec.onerror = (e) => onState?.('error', e.error);
    rec.start();
  }

  async function start(myCall, lang, cb, stateCb, engine = 'vosk') {
    handler = cb; onState = stateCb; on = true;
    try {
      if (engine === "vosk" || engine === "vosk-test") await startVosk(myCall, lang, engine === "vosk-test"); else startWeb(myCall, lang);
      return true;
    } catch (e) { on = false; onState?.('error', e.message || String(e)); return false; }
  }
  function stop() { on = false; try { rec && rec.stop(); } catch (e) {} rec = null; stopVosk(); }
  // test hook: feed a Float32Array (e.g. a synthesized clip) to the offline recognizer
  function feed(x, sr) { if (vosk.rec) vosk.rec.acceptWaveformFloat(x, sr); }
  function flush() { if (vosk.rec) vosk.rec.retrieveFinalResult(); }
  return { supported: true, webSupported: !!SR, start, stop, interpret, feed, flush, recognizeClip, get voskReady() { return !!vosk.rec; } };
})();
