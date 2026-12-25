// UI: setup card, contest screen, keyboard entry parsing, external logger bridge
(() => {
  const $ = (id) => document.getElementById(id);
  let running = false, endAt = 0, sentTo = null, cfg = null, es = null, extCall = '', extTx = false, extCaption = '';

  // ---------- setup ----------
  for (const k of ['myCall', 'myGrid', 'speed', 'duration', 'logger', 'noise', 'contestType', 'myProv', 'mySez', 'micLang', 'micEngine', 'activity', 'runFreq', 'voiceStyle', 'myVoice', 'myWpm', 'cwWpm', 'cwPitch', 'cwShare', 'qrm', 'bursts', 'recLang', 'recShare', 'coefs']) { const v = localStorage.getItem('vcs_' + k); if (v) $(k).value = v; }
  for (const k of ['englishOnly', 'pileup', 'monitor', 'voiceIn', 'skimmer', 'beam', 'dbHelp']) { const v = localStorage.getItem('vcs_' + k); if (v) $(k).checked = v === '1'; }
  // my recorded voice is the default for IC8TEM (whose voice it is), until the setting is changed by hand
  const myVoiceDefault = () => { if (localStorage.getItem('vcs_myVoiceSet') !== '1') $('myVoice').value = /^IC8TEM(\/|$)/.test($('myCall').value.trim().toUpperCase()) ? 'mine' : 'auto'; };
  myVoiceDefault();
  $('myCall').addEventListener('input', myVoiceDefault);
  $('myVoice').addEventListener('change', () => localStorage.setItem('vcs_myVoiceSet', '1'));
  document.querySelectorAll('.tabs a[data-tab]').forEach(a => a.onclick = () => {
    document.querySelectorAll('.tabs a[data-tab]').forEach(b => b.classList.toggle('on', b === a));
    for (const t of ['cfg', 'rec', 'lb']) $('tab-' + t).classList.toggle('hidden', a.dataset.tab !== t);
    drawLb(); if (a.dataset.tab === 'rec') drawRecs();
  });
  // ---------- my recordings (WAV from N1MM) ----------
  function wavUrl(x, sr) {
    const n = x.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    let pk = 1e-6; for (const s of x) pk = Math.max(pk, Math.abs(s));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, x[i] / pk * 29000, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  let recPlayer = null;
  async function drawRecs() {
    let list = []; try { list = await Recs.all(); } catch (e) { $('recMsg').textContent = T('Archivio non disponibile: {0}', e.message); return; }
    const esc = (t) => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    $('recBody').innerHTML = list.map(r => `<tr data-id="${r.id}"><td><button class="mini rp" title="${T('Ascolta il pezzo usato')}">▶</button></td><td title="${esc(r.name)}">${esc(r.name.length > 28 ? r.name.slice(0, 26) + '…' : r.name)}</td>` +
      `<td title="${esc(r.text)}">${esc(r.heard || (r.text ? '?' : '—'))}</td><td><input class="mono rc" value="${esc(r.call)}" spellcheck="false" style="width:100px${Recs.FULL.test(r.call || '') ? '' : ';border-color:#f55'}"></td>` +
      `<td>${(r.dur || 0).toFixed(1)}</td><td><button class="mini rd" title="${T('Elimina')}">✕</button></td></tr>`).join('');
    const ok = list.filter(r => Recs.FULL.test(r.call || '')).length;
    if (!$('recMsg').dataset.busy) $('recMsg').textContent = !list.length ? T('Nessuna registrazione.') : ok < list.length ? T('{0} registrazioni, {1} pronte per il contest (scrivi il CALL dove è rosso).', list.length, ok) : T('{0} registrazioni, {1} pronte per il contest.', list.length, ok);
    $('recBody').querySelectorAll('tr').forEach(tr => {
      const id = +tr.dataset.id, r = list.find(x => x.id === id);
      tr.querySelector('.rp').onclick = () => { try { recPlayer?.pause(); } catch (e) {} recPlayer = new window.Audio(wavUrl(r.pcm, 8000)); recPlayer.play(); };
      tr.querySelector('.rd').onclick = async () => { await Recs.del(id); drawRecs(); };
      tr.querySelector('.rc').onchange = async (e) => { r.call = e.target.value.trim().toUpperCase(); await Recs.put(r); drawRecs(); };
    });
  }
  $('recAdd').onclick = () => $('recFiles').click();
  $('recFiles').onchange = async () => {
    const files = [...$('recFiles').files]; $('recFiles').value = '';
    if (!files.length) return;
    localStorage.setItem('vcs_recLang', $('recLang').value);
    $('recAdd').disabled = true; $('recMsg').dataset.busy = '1';
    try {
      await Recs.addFiles(files, $('recLang').value, $('myCall').value.trim().toUpperCase(),
        (i, n, name) => { $('recMsg').textContent = T('File {0}/{1}: {2}  (la prima volta carico il riconoscimento, qualche secondo)', i, n, name); });
    } catch (e) { $('recMsg').textContent = T('Errore: {0}', e.message); }
    delete $('recMsg').dataset.busy; $('recAdd').disabled = false; drawRecs();
  };
  $('recClear').onclick = async () => { if (confirm(T('Cancellare tutte le registrazioni caricate?'))) { await Recs.clear(); drawRecs(); } };
  function drawLb() {
    const lb = JSON.parse(localStorage.getItem('vcs_lb') || '[]').sort((a, b) => b.pts - a.pts).slice(0, 20);
    $('lbBody').innerHTML = lb.map((r, i) => `<tr><td>${i + 1}</td><td>${r.date}</td><td>${r.call}</td><td>${r.min}</td><td>${r.qso}</td><td>${r.pts}</td><td>${r.err}%</td></tr>`).join('') || '<tr><td colspan=7 class=dim>' + T('Nessun risultato') + '</td></tr>';
  }

  const coefVis = () => $('coefBox').classList.toggle('hidden', $('contestType').value !== 'multi');
  $('contestType').addEventListener('change', coefVis); coefVis();
  // CW: the Marconi contest (all CW) hides the voice settings; the CW settings show with any CW
  function cwVis() {
    const allCw = $('contestType').value === 'marconi', anyCw = allCw || +$('cwShare').value > 0;
    document.querySelectorAll('.ssbOnly').forEach(e => e.classList.toggle('hidden', allCw));
    document.querySelectorAll('.cwOnly').forEach(e => e.classList.toggle('hidden', !anyCw));
  }
  $('contestType').addEventListener('change', cwVis); $('cwShare').addEventListener('change', cwVis); cwVis();
  $('start').onclick = async () => {
    const myCall = $('myCall').value.trim().toUpperCase(), myGrid = $('myGrid').value.trim().toUpperCase();
    const rf = parseFloat($('runFreq').value.replace(',', '.'));
    if (!(rf >= 144.0 && rf <= 146.0)) { $('loadMsg').textContent = T('RUN FREQ deve essere tra 144.000 e 146.000 MHz.'); return; }
    if (!/^[A-Z0-9\/]{3,}$/.test(myCall) || !Geo.validLoc(myGrid)) { $('loadMsg').textContent = T('Controlla nominativo e locator (6 caratteri).'); return; }
    for (const k of ['myCall', 'myGrid', 'speed', 'duration', 'logger', 'noise', 'contestType', 'myProv', 'mySez', 'micLang', 'micEngine', 'activity', 'runFreq', 'voiceStyle', 'myVoice', 'myWpm', 'cwWpm', 'cwPitch', 'cwShare', 'qrm', 'bursts', 'recLang', 'recShare', 'coefs']) localStorage.setItem('vcs_' + k, $(k).value.toUpperCase ? $(k).value : '');
    for (const k of ['englishOnly', 'pileup', 'monitor', 'voiceIn', 'skimmer', 'beam', 'dbHelp']) localStorage.setItem('vcs_' + k, $(k).checked ? '1' : '0');
    $('start').disabled = true; $('loadMsg').textContent = T('Caricamento voci e database…');
    try {
      if (!Audio.ctx) { await Audio.init(); await Sim.load(); }
      await Audio.ctx.resume(); Audio.stopAll();
    } catch (e) { $('loadMsg').textContent = T('Errore: {0} (avvia tramite VHFContestTrainer.exe)', e.message); $('start').disabled = false; return; }
    const logger = $('logger').value;
    cfg = { myCall, myGrid, speed: $('speed').value, englishOnly: $('englishOnly').checked, pileup: $('pileup').checked,
      beam: $('beam').checked, az: +(localStorage.getItem('vcs_az') || 0), dbHelp: $('dbHelp').checked,
      myWpm: +$('myWpm').value, cwWpm: $('cwWpm').value.split('-').map(Number), cwPitch: +$('cwPitch').value,
      monitor: $('monitor').checked && logger === 'internal', monitorVoice: Audio.voicesFor('en').includes('en_alan') ? 'en_alan' : Audio.voicesFor('en')[0],
      contest: $('contestType').value, myProv: ($('myProv').value.trim().toUpperCase() || Sim.provOf(myGrid)), mySez: $('mySez').value.trim().toUpperCase(),          // empty = not an ARI member: no section in my exchange
      micLang: $('micLang').value, micEngine: $('micEngine').value, voiceStyle: $('voiceStyle').value, activity: +$('activity').value,
      runFreq: Math.round((parseFloat($('runFreq').value.replace(',', '.')) || 144.3) * 1e6 / 100) * 100,
      external: logger !== 'internal' || $('voiceIn').checked, voice: $('voiceIn').checked, logger,
      coef: parseCoef($('coefs').value), cwShare: +$('cwShare').value, qrm: +$('qrm').value, recShare: +$('recShare').value, recs: +$('recShare').value > 0 ? await Recs.forContest() : [] };
    cfg.monitor = cfg.monitor && !cfg.voice;
    if ((cfg.contest !== 'iaru' || /^I/.test(myCall)) && !cfg.englishOnly) { const iv = Audio.voicesFor('it'); if (iv.length) cfg.monitorVoice = iv.includes('it_cosimo') ? 'it_cosimo' : iv[0]; }
    if ($('myVoice').value === 'mine' && Audio.hasVoice('my_voice')) cfg.monitorVoice = 'my_voice';   // my recorded spelling (English); missing words from a synthetic voice
    $('txVoice').classList.toggle('hidden', cfg.monitorVoice !== 'my_voice' || !!cfg.external || cfg.contest === 'marconi');   // Marconi: I send CW
    const xk = cfg.contest === 'sezioni' ? 'SEZ' : (cfg.contest === 'lazio' || cfg.contest === 'ita') ? 'PROV' : '';   // same rule as Sim extraKind
    $('thExtra').textContent = T(xk); $('thExtra').classList.toggle('hidden', !xk); $('fExtraBox').classList.toggle('hidden', !xk);
    document.querySelector('.fields').classList.toggle('four', !!xk); $('fExtraLbl').textContent = '⌂ ' + (xk === 'SEZ' ? T('SEZIONE ARI') : T('PROVINCIA'));
    $('multBox').classList.toggle('hidden', cfg.contest !== 'sezioni');
    const mb = cfg.contest === 'multi';
    $('bandSel').classList.toggle('hidden', !mb); $('thBand').classList.toggle('hidden', !mb); $('bandBox').classList.toggle('hidden', !mb); $('bandPtsBox').classList.toggle('hidden', !mb);
    $('antBox').classList.toggle('hidden', !cfg.beam); $('dbHint').classList.toggle('hidden', !cfg.dbHelp); $('dbHint').textContent = T('DATABASE · scrivi un pezzo di nominativo o un locatore');
    const allCw = cfg.contest === 'marconi', anyCw = allCw || cfg.cwShare > 0, skimOn = $('skimmer').checked || allCw;   // Marconi: skimmer always on
    Skimmer.setEnabled(skimOn); Skimmer.setMyCall(myCall); $('skim').classList.toggle('hidden', !skimOn);
    $('cwFilt').classList.toggle('hidden', !anyCw); document.querySelectorAll('.cwKeys').forEach(e => e.classList.toggle('hidden', !anyCw));
    cwFilter = false; Audio.setCwFilter(false); $('cwFilt').classList.remove('on'); $('cwFilt').textContent = T('FILTRO 2.7k');
    $('entry').placeholder = allCw ? T('ENTRY FIELD — Invio: CQ / chiama / logga   (F1 CQ · F6 NR? · F7 LOC? · Ctrl+Invio testo in CW · F12 filtro 500 Hz · Esc ferma TX)')
      : T('ENTRY FIELD — Invio: CQ / chiama / logga   (F1 CQ · F5 ripeti · F6 NR? · F7 LOC? · Esc ferma TX / pulisci)'); $('skim').textContent = T('CW SKIMMER · in ascolto');
    Audio.setNoise(+$('noise').value); Audio.setBursts(+$('bursts').value); Audio.setVolume(0.9 * +$('vol').value);
    Sim.setup(cfg, { onLog, onLogFix, onDouble, onAbort, onAsk, onAz, onTx, onHeard, onVfo, running: () => running });
    if (cfg.beam) drawAnt(Sim.az);
    showBand(); onVfo(Sim.vfo); showSpeed(); zoom = false; $('btnZoom').classList.remove('on'); wf.width = 0;
    $('hOp').textContent = myCall; $('hLoc').textContent = myGrid; $('hPile').classList.toggle('hidden', !cfg.pileup);
    $('hLogger').textContent = logger === 'internal' ? T('LOG INTERNO') : logger.toUpperCase() + ' UDP';
    $('logBody').innerHTML = ''; $('logEmpty').classList.remove('hidden'); updStats();
    $('setup').classList.add('hidden'); $('contest').classList.remove('hidden'); $('start').disabled = false; $('loadMsg').textContent = '';
    endAt = Date.now() + (+$('duration').value) * 60000; running = true; sentTo = null;
    if (logger !== 'internal') connectBridge(); else $('entry').focus();
    if (cfg.voice) startVoice();
    setStatus(cfg.external ? T('In attesa di {0} (UDP 12060)… premi F1/CQ nel logger', logger.toUpperCase()) : T('READY — premi Invio o F1 per chiamare CQ'));
  };
  $('stop').onclick = () => finish();
  function finish() {
    if (!running) return; running = false;
    const s = Sim.stats();
    const lb = JSON.parse(localStorage.getItem('vcs_lb') || '[]');
    lb.push({ date: new Date().toISOString().substr(0, 16).replace('T', ' '), call: cfg.myCall, min: $('duration').value, qso: s.total, pts: s.points, err: s.errPct });
    localStorage.setItem('vcs_lb', JSON.stringify(lb));
    if (es) { es.close(); es = null; }
    VoiceIn.stop();
    Audio.stopAll(); Audio.ctx.suspend();                       // silence: nothing keeps playing after the contest
    $('contest').classList.add('hidden'); $('setup').classList.remove('hidden');
    $('loadMsg').textContent = T('FINE CONTEST — QSO: {0} · validi: {1} · punti: {2} · errori: {3}% · rate: {4}/h', s.total, s.valid,
      s.points + (s.perBand ? ' (' + s.perBand.map(x => x.b + ': ' + x.pts + (x.coef !== 1 ? '×' + x.coef : '')).join(' + ') + ')' : ''), s.errPct, s.rate);
  }

  // ---------- clock ----------
  setInterval(() => {
    const d = new Date(); $('utc').textContent = 'UTC ' + d.toISOString().substr(11, 8);
    if (!running) return;
    const left = Math.max(0, endAt - Date.now()), m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
    $('clock').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    if (!left) finish();
  }, 250);

  // ---------- entry parsing ----------
  const defRs = () => (Sim.cwContest?.() || Sim.working?.cw) ? '599' : '59';    // CW: RST
  function parse(txt) {
    const r = { call: '', rs: '', nr: '', loc: '', extra: '', cmd: '' };
    const t = txt.toUpperCase().trim();
    if (/^(\?|AGN\??|AGAIN)$/.test(t)) { r.cmd = 'agn'; return r; }
    if (/^(NR\?|NR)$/.test(t)) { r.cmd = 'nr'; return r; }
    if (/^(LOC\?|LOC)$/.test(t)) { r.cmd = 'loc'; return r; }
    const nums = [];
    for (const w of t.split(/\s+/).filter(Boolean)) {
      if (w === 'NS' || w === 'NONSOCIO') r.extra = 'NS';                  // not an ARI member
      else if (w === '5NN') r.rs = '599';
      else if (Geo.validLoc(w)) r.loc = w;
      else if (/^[A-Z]{2}$/.test(w) && PROVINCE.some(p => p[0] === w)) r.extra = w;
      else if (/^[A-Z]\d\d$/.test(w) && SEZIONI.some(s => s[0] === w)) r.extra = w;
      else if (/^\d+$/.test(w)) nums.push(w);
      else if (/[A-Z?]/.test(w) && (/\d/.test(w) || w.includes('?'))) r.call = w;
    }
    // numbers: a report (59 / 599 in CW) and the serial, typed apart or together (59012, 599012)
    const RS = /^(5[1-9]|[1-5][1-9]9)$/;
    for (const w of nums) {
      if (w.length >= 6 && /^[1-5][1-9]9/.test(w)) { r.rs = w.substr(0, 3); r.nr = w.substr(3); }
      else if (w.length >= 4 && /^5[1-9]/.test(w)) { r.rs = w.substr(0, 2); r.nr = w.substr(2); }
      else if (!r.rs && RS.test(w) && (nums.length > 1 || w === '59' || w === '599')) r.rs = w;
      else r.nr = w;
    }
    return r;
  }
  $('entry').addEventListener('input', () => {
    const p = parse($('entry').value);
    if (cfg?.dbHelp) dbHint($('entry').value);
    $('fCall').textContent = p.call || '------'; $('fNr').textContent = (p.rs || defRs()) + (p.nr ? p.nr.padStart(3, '0') : '---'); $('fLoc').textContent = p.loc || '------'; $('fExtra').textContent = p.extra || '--';
  });
  function enter() {
    if (!running || Sim.busy) return;
    const p = parse($('entry').value);
    if (p.cmd) { Sim.repeat(p.cmd); clearEntry(); return; }
    if (!p.call && Sim.pendingAsk) { Sim.answerPending(); return; }          // he asked number/locator again: Enter repeats only that
    if (!p.call) { Sim.cq(); clearEntry(); sentTo = null; return; }
    if (p.call && (p.nr || Sim.noSerial()) && p.loc && sentTo === p.call) {
      Sim.logQso({ call: p.call, rs: p.rs || defRs(), nr: p.nr, loc: p.loc, extra: p.extra }); clearEntry(); sentTo = null; return;
    }
    const part = Sim.isPartial(p.call);
    if (!part && sentTo && p.call !== sentTo && Sim.working && !Sim.working.runner) {   // I fixed only the call: send just the call
      Sim.sendCallFix(p.call); sentTo = p.call; return;
    }
    Sim.sendExchange(p.call);
    if (!part) sentTo = p.call;
    else { $('entry').value = p.call.replace(/\?/g, ''); $('entry').dispatchEvent(new Event('input')); }   // keep the piece, complete it when they repeat
  }
  function clearEntry() { $('entry').value = ''; $('entry').dispatchEvent(new Event('input')); }
  $('btnEnter').onclick = () => { enter(); $('entry').focus(); };
  // CW: narrow filter and free text (sent with my keyer; the stations do not react to it)
  let cwFilter = false;
  function toggleCwFilter() {
    if (!running) return;
    cwFilter = !cwFilter; Audio.setCwFilter(cwFilter, cfg.cwPitch || 600);
    $('cwFilt').classList.toggle('on', cwFilter); $('cwFilt').textContent = cwFilter ? T('FILTRO 500') : T('FILTRO 2.7k');
  }
  $('cwFilt').onclick = () => { toggleCwFilter(); $('entry').focus(); };
  function sendCwText() {
    const t = $('entry').value.trim().toUpperCase(); if (!t || !running) return;
    Audio.ownCw(t, cfg.myWpm || 22, true, cfg.cwPitch || 650); setStatus('CW › ' + t); clearEntry();
  }
  $('btnAgain').onclick = () => { Sim.repeat('agn'); $('entry').focus(); };
  $('btnNr').onclick = () => { if (running) Sim.repeat('nr'); $('entry').focus(); };
  $('btnLoc').onclick = () => { if (running) Sim.repeat('loc'); $('entry').focus(); };
  document.addEventListener('keydown', (e) => {
    if (!running) return;
    const k = e.key;
    if (k === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendCwText(); }
    else if (k === 'Enter') { e.preventDefault(); enter(); }
    else if (k === 'F12') { e.preventDefault(); toggleCwFilter(); }
    else if ((k === 'ArrowLeft' || k === 'ArrowRight') && e.ctrlKey && cfg.beam) { e.preventDefault(); Sim.setAz(Sim.az + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 45 : 10)); }
    else if (k === 'F1') { e.preventDefault(); Sim.cq(); sentTo = null; }
    else if (k === 'F2') { e.preventDefault(); const p = parse($('entry').value); if (Sim.pendingAsk && (!p.call || p.call === sentTo)) Sim.answerPending(); else if (p.call) { Sim.sendExchange(p.call); sentTo = p.call; } }
    else if (k === 'F5') { e.preventDefault(); Sim.repeat('agn'); }
    else if (k === 'F6') { e.preventDefault(); Sim.repeat('nr'); }
    else if (k === 'F7') { e.preventDefault(); Sim.repeat('loc'); }
    else if (k === 'Escape') { e.preventDefault(); if (!Sim.abortTx()) clearEntry(); }        // first Esc stops my TX, the next one clears
    else if (e.ctrlKey && (k === 'ArrowUp' || k === 'ArrowDown') && cfg.contest === 'multi') { e.preventDefault(); stepBand(k === 'ArrowUp' ? 1 : -1); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); tune((k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 500 : 20)); }
    else if (k === 'PageUp' || k === 'PageDown') { e.preventDefault(); tune((k === 'PageUp' ? 1 : -1) * 1000); }
    else if (k === '+' || k === '-') { e.preventDefault(); stepSpeed(k === '+' ? 1 : -1); }
  });

  // ---------- callbacks from Sim ----------
  function onTx(on) { $('txLamp').textContent = on ? 'TX' : 'RX'; $('txLamp').classList.toggle('tx', on); }
  // gli errori del QSO restano in italiano dentro Sim (servono anche ai confronti): qui si traducono solo per lo schermo
  const errTxt = (e) => {
    let m = /^NIL: nessuna stazione (.*)$/.exec(e); if (m) return T('NIL: nessuna stazione {0}', m[1]);
    m = /^NON COPIATO: (.*)$/.exec(e); if (m) return T('NON COPIATO: {0}', T(m[1]));
    m = /^(SEZ|PROV) (.*)$/.exec(e); return m ? T(m[1]) + ' ' + T(m[2]) : e;
  };
  const errList = (q) => q.err.map(errTxt).join(', ');
  function onLog(q) {
    $('logEmpty').classList.add('hidden');
    const tr = document.createElement('tr'); q.tr = tr; logRow(q);
    $('logBody').prepend(tr); updStats();
    setStatus(q.ok ? `QSO ${q.call} OK  +${q.pts} pt` : T('QSO {0} ERRATO: {1}', q.call, errList(q)));
  }
  // the station copied my report later (or not): update the row
  function onLogFix(q) { if (q.tr) logRow(q); updStats(); setStatus(q.ok ? T('QSO {0} OK: ora ti ha copiato  +{1} pt', q.call, q.pts)
    : T('{0} NON TI HA COPIATO: {1}. Ripeti (F2)', q.call, T((q.err.find(x => /^NON COPIATO/.test(x)) || '').replace(/^NON COPIATO: /, '') || 'ripeti'))); }
  const ASK_NAME = { nr: 'il PROGRESSIVO', loc: 'il LOCATORE', prov: 'la PROVINCIA', sez: 'la SEZIONE ARI' };
  function onAsk(st, k) { if (k) setStatus(T('{0} chiede di ripetere {1}: premi F2 o Invio (riga vuota) per mandare solo quello', st.call, T(ASK_NAME[k]))); }
  // ---------- antenna ----------
  function drawAnt(az) {
    const c = $('antDial'), g = c.getContext('2d'), r = 13;
    g.clearRect(0, 0, 30, 30); g.strokeStyle = '#78716c'; g.lineWidth = 1; g.beginPath(); g.arc(15, 15, r, 0, 2 * Math.PI); g.stroke();
    const a = (az - 90) * Math.PI / 180;
    g.fillStyle = 'rgba(251,191,36,.35)'; g.beginPath(); g.moveTo(15, 15); g.arc(15, 15, r, a - 0.3, a + 0.3); g.closePath(); g.fill();
    g.strokeStyle = '#fbbf24'; g.lineWidth = 2; g.beginPath(); g.moveTo(15, 15); g.lineTo(15 + r * Math.cos(a), 15 + r * Math.sin(a)); g.stroke();
    g.fillStyle = '#a8a29e'; g.font = '7px sans-serif'; g.fillText('N', 13, 7);
    $('antDeg').textContent = String(az).padStart(3, '0') + '°';
  }
  function onAz(az) { drawAnt(az); localStorage.setItem('vcs_az', az); }
  $('antDial').onclick = (e) => { const b = e.target.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2;
    if (running) Sim.setAz(Math.atan2(x, -y) * 180 / Math.PI); $('entry').focus(); };
  $('antBox').addEventListener('wheel', (e) => { e.preventDefault(); if (running) Sim.setAz(Sim.az + (e.deltaY < 0 ? 5 : -5)); }, { passive: false });
  // ---------- database helper: piece of a call or a locator -> stations, and what is already in my log ----------
  const LOC4 = /^[A-R]{2}\d{2}([A-X]{2})?$/;
  function dbHint(txt) {
    const st = Sim.stations || [], words = txt.toUpperCase().split(/\s+/).filter(Boolean), out = [];
    const worked = new Map(); for (const q of Sim.log) if (q.ok) worked.set(q.call, q.loc);
    const tag = (c, l) => `${c} <span class="k">${l}</span>${worked.has(c) ? ' <span class="w">' + T('✓ A LOG') + '</span>' : ''}`;
    const loc = words.find(w => LOC4.test(w)), frag = words.find(w => w !== loc && /[A-Z]/.test(w) && /\d/.test(w) && w.length >= 2 && !LOC4.test(w));
    if (frag) {
      const f = frag.replace(/\?/g, ''), hits = st.filter(([c]) => c.includes(f)).sort((a, b) => (b[0].startsWith(f) - a[0].startsWith(f)) || a[0].length - b[0].length).slice(0, 8);
      out.push(hits.length ? hits.map(([c, l]) => tag(c, l)).join(' · ') : `<span class="k">${T('nessun nominativo con {0}', f)}</span>`);
    }
    if (loc) {
      const hits = st.filter(([, l]) => loc.length === 6 ? l === loc : l.startsWith(loc)).slice(0, 8);
      const inLog = Sim.log.filter(q => q.ok && q.loc && (loc.length === 6 ? q.loc === loc : q.loc.startsWith(loc))).map(q => q.call);
      const brg = Geo.validLoc(cfg.myGrid) ? ` <span class="k">${Math.round(Geo.bearing(cfg.myGrid, loc.length === 6 ? loc : loc + 'LL'))}° ${Math.round(Geo.qrb(cfg.myGrid, loc.length === 6 ? loc : loc + 'LL'))} km</span>` : '';
      out.push(`◎ ${loc}${brg}: ` + (inLog.length ? `<span class="w">${T('a log: {0}', [...new Set(inLog)].join(' '))}</span> · ` : '') + (hits.length ? hits.map(([c]) => tag(c, '')).join(' ') : '<span class="k">' + T('nessuna stazione nel database') + '</span>'));
    }
    $('dbHint').innerHTML = out.length ? out.join('  │  ') : T('DATABASE · scrivi un pezzo di nominativo o un locatore');
  }
  function onAbort(st) { setStatus(st ? T('TX INTERROTTA: {0} ha sentito solo una parte. Ripeti (F2)', st.call) : T('TX INTERROTTA')); }
  function onDouble(st) { setStatus(T('DOPPIO con {0}: stava ancora trasmettendo e non ti ha sentito. Aspetta che finisca, poi ripeti (F2)', st.call)); }
  // multiband: "432=2 1296=3 ..." -> { '432': 2, ... } (144 always counts 1)
  function parseCoef(s) { const o = {}; for (const m of (s || '').matchAll(/(\d{3,5})\s*[=:x×]\s*(\d+(?:[.,]\d+)?)/g)) o[m[1]] = parseFloat(m[2].replace(',', '.')); return o; }
  function showBand() {
    const b = Sim.band; $('bandName').textContent = '∿ ' + (b.mhz >= 1000 ? (b.mhz / 1000).toLocaleString(Lang.culture) + ' GHz' : b.mhz + ' MHz') + (Sim.cwContest() ? ' CW' : ' SSB');
    $('bandSel').value = b.b; $('hBand').textContent = b.b;
  }
  function stepBand(d) { const L = Sim.BANDS, i = L.indexOf(Sim.band); setBand(L[Math.max(0, Math.min(L.length - 1, i + d))].b); }
  function setBand(b) {
    if (Sim.busy || Sim.working) { setStatus(T('Finisci il QSO prima di cambiare banda')); showBand(); return; }
    Sim.setBand(b); showBand(); onVfo(Sim.vfo); wf.width = 0; updStats(); clearEntry();
    setStatus(T('QSY {0} — progressivo {1}. Chiama CQ (F1) o cerca in banda', Sim.band.b, String(Sim.stats().nextNr).padStart(3, '0')));
  }
  $('bandSel').onchange = () => { setBand($('bandSel').value); $('entry').focus(); };
  function logRow(q) {
    const tr = q.tr; tr.className = q.ok ? '' : 'bad'; tr.title = q.ok ? '' : T('Errore: {0}', errList(q)) + (q.truth ? T('  — corretto: {0}', q.truth) : '');
    tr.innerHTML = `<td>${q.utc}</td>${$('thBand').classList.contains('hidden') ? '' : '<td>' + (q.band || '144') + '</td>'}<td class=call>${q.call}</td><td>${q.rsS}</td><td>${q.nrS}</td><td>${q.rsR}</td><td>${q.nrR ? String(q.nrR).padStart(3, '0') : '---'}</td><td>${q.loc}</td>${$('thExtra').classList.contains('hidden') ? '' : '<td>' + (q.extra || '') + '</td>'}<td>${q.km}</td><td class=pts>${q.pts}${q.bonus ? ' <small class=amber>+' + q.bonus + '</small>' : ''}</td>`;
  }
  function updStats() {
    const s = Sim.stats();
    $('nextNr').textContent = String(s.nextNr).padStart(3, '0'); $('sPts').textContent = s.points; $('sValid').textContent = s.valid;
    $('sErr').textContent = s.errPct + '%'; $('sRate').textContent = s.rate; $('sAvg').textContent = s.avg + 'k';
    $('sMult').textContent = s.mults; $('sQsoPts').textContent = T('{0} pt QSO', s.qsoPts);
    if (s.perBand) $('bandPts').textContent = s.perBand.map(x => x.b + ': ' + x.pts + (x.coef !== 1 ? '×' + x.coef : '')).join(' · ') || '—';
    $('sBest').textContent = (s.best ? s.best.km : 0) + ' km'; $('sBestCall').textContent = s.best ? s.best.call + ' ' + s.best.loc : '---';
  }
  const setStatus = (t) => $('status').textContent = t;

  function onHeard() {}
  // CW Skimmer: decoded text only on screen (line under the waterfall, call next to the trace)
  const skimmed = new Set();
  Skimmer.onText = (st, txt, wpm, live) => {          // live: updated while he is still sending
    const f = fmtF(st.freq + (st.tone || 600));
    $('skim').textContent = `CW ${f} ${wpm ? Math.round(wpm) + ' WPM' : ''}  ›  ${txt}${live ? ' ▌' : ''}`;
    skimmed.add(st);
  };

  // ---------- S&P: waterfall, VFO, speed ----------
  let zoom = false;
  const wf = $('wf'), wc = wf.getContext('2d'), ov = $('ov'), oc = ov.getContext('2d');
  const span = () => zoom ? [Sim.vfo - 25000, Sim.vfo + 25000] : [Sim.BAND_LO, Sim.BAND_HI];
  const onBand = (f) => f + (Sim.band.mhz - 144) * 1e6;           // the radio works on 144: show the real band
  const fmtF = (f) => { f = Math.round(onBand(f) / 10); const mhz = Math.floor(f / 100000), khz = Math.floor(f / 100) % 1000, hz = f % 100;
    return mhz + '.' + String(khz).padStart(3, '0') + '.' + String(hz).padStart(2, '0'); };
  const cmap = (v) => [Math.min(255, Math.max(0, 255 * (v * 2.2 - 1))), Math.min(255, Math.max(0, 255 * (v * 1.7 - 0.2))), Math.min(255, 40 + 420 * v)];
  function sizeCanvas(c) { const W = c.clientWidth | 0, H = c.clientHeight | 0; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; return true; } return false; }
  function drawWf() {
    if (!running || !Audio.ctx) return;
    if (sizeCanvas(wf)) { wc.fillStyle = '#000'; wc.fillRect(0, 0, wf.width, wf.height); }
    const W = wf.width, H = wf.height, dy = 2, [a, b] = span(), hzpx = (b - a) / W;
    if (W < 4 || H < 4) return;                                  // panel not visible
    wc.drawImage(wf, 0, 0, W, H - dy, 0, dy, W, H - dy);         // scroll down
    const p = new Float32Array(W); for (let i = 0; i < W; i++) p[i] = Math.random() * Math.random() * 0.22 * (+$('noise').value);
    const now = Audio.ctx.currentTime;
    for (const t of Audio.active) if (now >= t.t0 && now <= t.t1) {
      const lv = Math.max(0.16, Math.min(1, (t.st.snr + 10) / 46)) * (0.55 + 0.45 * Math.random());
      const x0 = Math.floor((t.st.freq + 300 - a) / hzpx), x1 = Math.ceil((t.st.freq + 2700 - a) / hzpx);
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) p[x] = Math.max(p[x], lv * (0.5 + 0.5 * Math.random()));
    }
    const img = wc.createImageData(W, dy), d = img.data;
    for (let y = 0; y < dy; y++) for (let x = 0; x < W; x++) { const [r, g, bl] = cmap(p[x]), k = (y * W + x) * 4; d[k] = r; d[k + 1] = g; d[k + 2] = bl; d[k + 3] = 255; }
    wc.putImageData(img, 0, 0);
    drawOverlay();
  }
  function drawOverlay() {
    sizeCanvas(ov);
    const W = ov.width, H = ov.height, [a, b] = span(), X = (f) => (f - a) / (b - a) * W;
    oc.clearRect(0, 0, W, H);
    // frequency scale
    const step = zoom ? 5000 : 25000;
    oc.font = '9px Consolas, monospace'; oc.textAlign = 'center';
    for (let f = Math.ceil(a / step) * step; f <= b; f += step) {
      const x = X(f); oc.fillStyle = '#ffffff30'; oc.fillRect(x, H - 14, 1, 5);
      oc.fillStyle = '#9aa'; oc.fillText((onBand(f) / 1e6).toFixed(3), x, H - 2);
    }
    // run frequency and receiver passband (USB: dial + 300..2800 Hz)
    const cx = X(Sim.cqFreq); oc.fillStyle = '#f5b30199'; oc.fillRect(cx, 0, 1, H - 16);
    oc.fillStyle = '#f5b301'; oc.textAlign = 'left'; oc.fillText('RUN', cx + 3, 10);
    const x0 = X(Sim.vfo + 300), x1 = X(Sim.vfo + 2800);
    oc.fillStyle = '#22d3ee22'; oc.fillRect(x0, 0, Math.max(2, x1 - x0), H - 16);
    oc.fillStyle = '#22d3ee'; oc.fillRect(X(Sim.vfo), 0, 1.5, H - 16);
    // tuning aid: strongest signal in the passband
    const now = Audio.ctx.currentTime; let best = null;
    for (const t of Audio.active) if (now >= t.t0 && now <= t.t1 && Math.abs(t.st.freq - Sim.vfo) < 2500 && (!best || t.st.snr > best.st.snr)) best = t;
    // CW Skimmer labels (kept 40 s after the last decode)
    oc.font = '10px Consolas, monospace'; oc.textAlign = 'left';
    for (const st of skimmed) {
      if (!st.skim || performance.now() - st.skim.at > 40000) { skimmed.delete(st); continue; }
      if (!st.skim.call) continue;
      const x = X(st.freq + (st.tone || 600)); if (x < 0 || x > W) continue;
      oc.fillStyle = '#22d3ee'; oc.fillRect(x, 14, 1, 8); oc.fillText(st.skim.call, Math.min(x + 3, W - 60), 22);
    }
    $('dOff').textContent = best ? 'Δ ' + (best.st.freq - Sim.vfo > 0 ? '+' : '') + Math.round(best.st.freq - Sim.vfo) + ' Hz' : '';
  }
  setInterval(drawWf, 80);
  function onVfo(v, old) {
    $('vfo').textContent = fmtF(v);
    if (zoom && old != null && wf.width > 4 && wf.height > 4) {                 // keep the waterfall aligned while tuning in zoom
      const dx = -(v - old) / (50000 / wf.width);
      if (dx) { wc.drawImage(wf, dx, 0); if (dx > 0) { wc.fillStyle = '#000'; wc.fillRect(0, 0, dx, wf.height); } else { wc.fillStyle = '#000'; wc.fillRect(wf.width + dx, 0, -dx, wf.height); } }
    }
  }
  const tune = (d) => { if (running) Sim.setVfo(Sim.vfo + d); };
  function onWheel(e) {
    if (!running) return; e.preventDefault();
    const step = e.ctrlKey ? 5000 : e.shiftKey ? 500 : 20;
    tune((e.deltaY < 0 || e.deltaX < 0 ? 1 : -1) * step);
  }
  ov.addEventListener('wheel', onWheel, { passive: false }); $('vfo').addEventListener('wheel', onWheel, { passive: false });
  ov.addEventListener('click', (e) => {
    if (!running) return;
    const [a, b] = span(), f = a + (e.offsetX / ov.clientWidth) * (b - a);
    // a click on a trace tunes to that station's dial frequency (its own mistuning stays: fix it with the wheel)
    const r = Sim.runners.filter(r => Math.abs(r.dial + 1500 - f) < 2200).sort((p, q) => Math.abs(p.dial + 1500 - f) - Math.abs(q.dial + 1500 - f))[0];
    Sim.setVfo(r ? r.dial : Math.round((f - 1500) / 100) * 100);
    $('entry').focus();
  });
  $('btnZoom').onclick = () => { zoom = !zoom; $('btnZoom').classList.toggle('on', zoom); wc.fillStyle = '#000'; wc.fillRect(0, 0, wf.width, wf.height); $('entry').focus(); };
  $('btnRun').onclick = () => { Sim.setVfo(Sim.cqFreq); $('entry').focus(); };
  function showSpeed() { $('btnSpd').textContent = T('VEL: {0}', T(Sim.SPEED_NAME[Sim.speed])); }
  function stepSpeed(dir) {
    if (!running) return;
    const L = Sim.SPEEDS, cur = Sim.speed === 'mixed' ? 'normal' : Sim.speed;
    const i = Math.max(0, Math.min(L.length - 1, L.indexOf(cur) + dir));
    Sim.setSpeed(L[i]); showSpeed(); setStatus(T('Velocità spelling: {0}', T(Sim.SPEED_NAME[L[i]])));
  }
  $('btnSpd').onclick = () => { const L = [...Sim.SPEEDS, 'mixed'], i = (L.indexOf(Sim.speed) + 1) % L.length; Sim.setSpeed(L[i]); showSpeed(); setStatus(T('Velocità spelling: {0}', T(Sim.SPEED_NAME[L[i]]))); $('entry').focus(); };

  /* old band monitor (replaced by the waterfall)
  const heard = new Map();
  function drawBands() {
    const box = $('bands'); if (!running || !Audio.ctx) return;
    const now = Audio.ctx.currentTime, W = box.clientWidth, H = box.clientHeight - 30;
    if (!box.dataset.init) { box.innerHTML = '<div class="center"></div>' + [-300, -200, -100, 0, 100, 200, 300].map(f => `<div class="axis" style="left:${(0.5 + f / 700) * 100}%">${f > 0 ? '+' : ''}${f}</div>`).join(''); box.dataset.init = 1; }
    for (const [st, tx] of heard) {
      let el = st._el;
      if (!el) { el = st._el = document.createElement('div'); el.className = 'sig'; el.innerHTML = '<span></span>'; box.appendChild(el); }
      const on = now >= tx.t0 && now <= tx.t1;
      const s = Math.max(0.08, Math.min(1, (st.snr + 5) / 45));
      el.style.left = (0.5 + st.offset / 700) * W + 'px';
      el.style.height = (on ? s * H : 3) + 'px'; el.style.opacity = on ? 1 : 0.25;
      el.firstChild.textContent = on ? (st.offset > 0 ? '+' : '') + Math.round(st.offset) + 'Hz' : '';
      if (now > tx.t1 + 25) { el.remove(); heard.delete(st); st._el = null; }
    }
  }
  setInterval(drawBands, 100);  */

  // ---------- external logger bridge (N1MM Logger+ / QARTest UDP via local host) ----------
  function connectBridge() {
    es = new EventSource('/events');
    es.onopen = () => setStatus(T('Collegato al ponte UDP — in ascolto di {0}', cfg.logger.toUpperCase()));
    es.onerror = () => setStatus(T('Ponte UDP non raggiungibile: avvia il programma con VHFContestTrainer.exe'));
    es.onmessage = (ev) => {
      const m = JSON.parse(ev.data), f = m.f || {};
      const get = (...names) => { for (const n of names) for (const k in f) if (k.toLowerCase() === n.toLowerCase() && f[k]) return f[k]; return ''; };
      if (m.type === 'lookupinfo') { extCall = get('call').toUpperCase(); $('entry').value = extCall; $('entry').dispatchEvent(new Event('input')); }
      if (m.type === 'RadioInfo') {
        const tx = /true/i.test(get('IsTransmitting'));
        if (tx && !extTx) { extTx = true; extCaption = get('FunctionKeyCaption'); Sim.externalTx(true); }
        else if (!tx && extTx) { extTx = false; Sim.externalTx(false); externalAction(extCaption); }
      }
      if (m.type === 'contactinfo') {
        const all = [get('gridsquare'), get('exchange1'), get('exchangel'), get('exch1'), get('exch2'), get('comment')].join(' ');
        const loc = (all.toUpperCase().match(/[A-R]{2}\d\d[A-X]{2}/) || [''])[0];
        let nr = get('rcvnr'); if (!nr || nr === '0') nr = (all.match(/\b\d{1,4}\b/) || [''])[0];
        const ex = (all.toUpperCase().split(/\s+/).find(w => PROVINCE.some(p => p[0] === w) || SEZIONI.some(s => s[0] === w)) || '');
        Sim.logQso({ call: get('call').toUpperCase(), rs: (get('rcv') || '59').substr(0, 2), nr, loc, extra: ex }, true);
        extCall = ''; clearEntry();
      }
    };
  }
  function externalAction(cap) {
    const c = (cap || '').toUpperCase();
    if (/CQ|RUN|QRZ/.test(c) && !/TU/.test(c)) Sim.cq();
    else if (/AGN|AGAIN|RPT|\?/.test(c) && /NR|NUM/.test(c)) Sim.repeat('nr');
    else if (/LOC|GRID|QTH/.test(c)) Sim.repeat('loc');
    else if (/AGN|AGAIN|RPT|\?/.test(c)) Sim.repeat('agn');
    else if (/TU|TNX|THANK/.test(c)) { /* logging arrives with contactinfo */ }
    else if (extCall) Sim.sendExchange(extCall);
    else Sim.cq();
  }
  // ---------- voice input ----------
  function startVoice() {
    let speaking = false;
    const release = () => { if (speaking) { speaking = false; Sim.externalTx(false); } };
    VoiceIn.start(cfg.myCall, cfg.micLang, (cmd, txt) => {
      release();
      setStatus('🎙 "' + txt + '"  →  ' + cmd.kind.toUpperCase() + (cmd.call ? ' ' + cmd.call : ''));
      if (cmd.kind === 'cq') { Sim.cq(); sentTo = null; }
      else if (cmd.kind === 'exch') {
        const p = parse($('entry').value), part = Sim.isPartial(cmd.call);
        $('entry').value = cmd.call.replace(/\?/g, '') + (p.nr ? ' ' + (p.rs || '59') + p.nr : '') + (p.loc ? ' ' + p.loc : ''); $('entry').dispatchEvent(new Event('input'));
        Sim.sendExchange(cmd.call); sentTo = part ? null : cmd.call;
      }
      else if (cmd.kind === 'tu') { const p = parse($('entry').value); if (p.call && (p.nr || Sim.noSerial()) && p.loc) { Sim.logQso({ call: p.call, rs: p.rs || '59', nr: p.nr, loc: p.loc, extra: p.extra }, true); clearEntry(); sentTo = null; } }
      else if (cmd.kind === 'agn' || cmd.kind === 'nr' || cmd.kind === 'loc') Sim.repeat(cmd.kind);
    }, (state, txt) => {
      if (state === 'speaking' && !speaking) { speaking = true; Sim.externalTx(true); }
      if (state === 'speaking' && txt) setStatus('🎙 ' + txt);
      if (state === 'idle' && !txt) release();
      if (state === 'loading' || state === 'ready') setStatus('🎙 ' + txt);
      if (state === 'error') { release(); setStatus(T('Microfono: {0}', txt)); }
    }, cfg.micEngine);
  }
  drawLb();
  // heartbeat: the host program closes itself a few minutes after this window is closed (it also learns the language of its own messages)
  const ping = () => fetch('/ping?lang=' + Lang.code, { cache: 'no-store' }).catch(() => {});
  setInterval(ping, 15000);
  Lang.onChange(() => { ping(); drawLb(); drawRecs(); fillSinks(); $('loadMsg').textContent = ''; });     // lists drawn by the code
  // ---------- audio diagnostics: output meter, auto-resume, test ----------
  const resumeAudio = () => { if (Audio.ctx && Audio.ctx.state !== 'running') Audio.ctx.resume(); };
  document.addEventListener('pointerdown', resumeAudio); document.addEventListener('keydown', resumeAudio);
  $('hAudio').onclick = resumeAudio;
  $('vol').oninput = () => { if (Audio.ctx) Audio.setVolume(0.9 * +$('vol').value); localStorage.setItem('vcs_vol', $('vol').value); };
  if (localStorage.getItem('vcs_vol')) $('vol').value = localStorage.getItem('vcs_vol');
  setInterval(() => {
    if (!Audio.ctx || !running) return;
    const st = Audio.ctx.state, lv = Audio.level(), db = 20 * Math.log10(lv + 1e-6);
    $('sMeter').style.clipPath = 'inset(0 ' + (100 - Math.max(0, Math.min(100, (db + 50) * 2))) + '% 0 0)';
    $('sAudio').textContent = st === 'running' ? '' : T('AUDIO OFF — clic qui'); $('sAudio').className = st === 'running' ? '' : 'off';
  }, 120);
  // sound cards: output (radio USB codecs / virtual cables are often the system default) and microphone for Voice Input
  const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function fillSel(id, list, key, none, word) {
    const cur = localStorage.getItem(key) || '';
    $(id).innerHTML = '<option value="">' + none + '</option>' + list.filter(d => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d, i) => '<option value="' + esc(d.deviceId) + '">' + esc(d.label || word + ' ' + (i + 1)) + '</option>').join('');
    $(id).value = cur; if ($(id).value !== cur) $(id).value = '';
    if (cur && !$(id).value) $(id).insertAdjacentHTML('beforeend', '<option value="' + esc(cur) + '" disabled>' + T('(scheda scelta non collegata)') + '</option>');
  }
  async function fillSinks() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const all = await navigator.mediaDevices.enumerateDevices();
    fillSel('sink', all.filter(d => d.kind === 'audiooutput'), 'vcs_sink', T('Predefinita di sistema'), T('Uscita'));
    fillSel('micDev', all.filter(d => d.kind === 'audioinput'), 'vcs_mic', T('Predefinito di sistema'), T('Microfono'));
    if (!HTMLMediaElement.prototype.setSinkId) { $('sink').disabled = true; $('sink').title = T('Questo browser non permette di scegliere l\'uscita: usa Chrome o Edge'); }
  }
  fillSinks();
  navigator.mediaDevices?.addEventListener?.('devicechange', fillSinks);     // a USB codec plugged in or removed
  $('micDev').onchange = () => { localStorage.setItem('vcs_mic', $('micDev').value); $('loadMsg').textContent = T('Microfono scelto: vale dal prossimo avvio di Voice Input (motore Offline/Vosk).'); };
  // Edge/Chrome show the names (and the real ids) of the sound cards only after the microphone permission:
  // without it the lists stay at "Predefinita". Ask once by itself, and explain what is wrong when it fails.
  async function askDevices(quiet) {
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); }
    catch (e) {
      if (!quiet) $('loadMsg').innerHTML = e.name === 'NotFoundError'
        ? T('Nessun ingresso audio trovato: senza un microfono (anche il codec USB della radio) Edge e Chrome non mostrano i nomi delle schede. Collega o attiva un ingresso e riprova.')
        : e.name === 'NotReadableError' ? T('Il microfono è occupato da un altro programma: chiudilo e riprova.')
        : T('Permesso del microfono negato. In Edge: icona del lucchetto (o della telecamera) in alto → Microfono → Consenti. Su Windows: Impostazioni › Privacy › Microfono → "Consenti alle app desktop". Poi riprova.');
      await fillSinks(); return false;
    }
    await fillSinks();
    const n = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.label && d.deviceId !== 'default' && d.deviceId !== 'communications').length;
    if (!quiet) $('loadMsg').textContent = n ? T('{0} schede audio trovate.', n) : T('Nessuna scheda con nome: riprova dopo aver collegato la scheda.');
    return true;
  }
  $('listSinks').onclick = () => askDevices(false);
  (async () => {                                       // names already allowed? show them; first time: ask right away
    try {
      const st = navigator.permissions ? (await navigator.permissions.query({ name: 'microphone' })).state : 'prompt';
      if (st === 'granted') await fillSinks();
      else if (st === 'prompt' && !localStorage.getItem('vcs_askedMic')) { localStorage.setItem('vcs_askedMic', '1'); await askDevices(true); }
    } catch (e) {}
  })();
  $('sink').onchange = async () => { localStorage.setItem('vcs_sink', $('sink').value); try { await Audio.setSink($('sink').value); } catch (e) { $('loadMsg').textContent = T('Uscita non disponibile: {0}', e.message); } };
  $('native').value = localStorage.getItem('vcs_native') || '0';
  $('native').onchange = () => { localStorage.setItem('vcs_native', $('native').value); if (Audio.ctx) location.reload(); };
  // a beep through a plain <audio> element: a different path from the Web Audio engine
  async function beep() {
    const sr = 44100, n = sr * 0.7, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(2 * Math.PI * 800 * i / sr) * 12000 * Math.min(1, i / 400, (n - i) / 400), true);
    const el = new window.Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
    const sink = localStorage.getItem('vcs_sink'); if (sink && el.setSinkId) try { await el.setSinkId(sink); } catch (e) {}
    await el.play();
  }
  $('testAudio').onclick = async () => {
    $('loadMsg').textContent = T('Prova audio…');
    try {
      if (!Audio.ctx) { await Audio.init(); await Sim.load(); }
      await Audio.ctx.resume(); Audio.setVolume(0.9 * +$('vol').value);
      const v = Audio.voicesFor('en')[0];
      await Audio.transmit({ voice: v, speed: 'normal', pitch: 1, micLow: 50, micPeak: 0, proc: 1.8, snr: 25, freq: Audio.vfo + 40, qsbDepth: 0, qsbPeriod: 5, qsbPhase: 0 },
        ['L_I', 120, 'L_C', 120, 'D_8', 120, 'L_T', 120, 'L_E', 120, 'L_M'], 0.2);
      setTimeout(() => $('loadMsg').textContent = T('Stato audio: {0} · {1} Hz · livello {2} dBFS. Fra poco un BEEP.', Audio.ctx.state, Audio.ctx.sampleRate, (20 * Math.log10(Audio.level() + 1e-6)).toFixed(0)), 1500);
      setTimeout(async () => {
        try { await beep(); } catch (e) { $('loadMsg').textContent += ' ' + T('BEEP bloccato: {0}', e.message); return; }
        $('loadMsg').textContent = T('Senti solo il BEEP? Metti MODALITÀ AUDIO = Compatibile. Non senti niente? Scegli un altro dispositivo in USCITA AUDIO (premi prima MOSTRA I NOMI) e riprova.');
      }, 3500);
    } catch (e) { $('loadMsg').textContent = T('Errore audio: {0}', e.message); }
  };
  if (location.hash === "#autostart") setTimeout(() => $("start").click(), 300);   // test hook
})();
