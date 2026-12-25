// Station database check (outside the contest): reads the built-in stations.json or a call;locator CSV,
// lists the suspicious entries, exports a clean CSV and can store the clean list for the trainer (localStorage).
const DbCheck = (() => {
  const $ = (id) => document.getElementById(id);
  const CALL = /^(?:[A-Z0-9]{1,4}\/)?(?:[A-Z]{1,2}|[A-Z][0-9]|[0-9][A-Z])[0-9]{1,2}[A-Z]{1,4}(?:\/(?:P|M|MM|AM|QRP|[0-9]|[A-Z]{1,2}))?$/;
  const LOC = /^[A-R]{2}[0-9]{2}[A-X]{2}$/;
  const STORE = 'vcs_stations';
  // big squares (fields) where a prefix normally is; only prefixes we are sure of, the others are not checked
  const FIELDS = [
    [/^I[A-Z]?[0-9]/, ['JN', 'JM', 'IN', 'IM', 'KN', 'KM']], [/^(D[A-R])[0-9]/, ['JO', 'JN']], [/^O[KL][0-9]/, ['JO', 'JN']],
    [/^OE[0-9]/, ['JN']], [/^S5[0-9]/, ['JN']], [/^9A[0-9]/, ['JN', 'JM']], [/^HA[0-9]|^HG[0-9]/, ['JN', 'KN']],
    [/^S[NOPQR][0-9]/, ['JO', 'KO']], [/^F[0-9]|^T[MVOK][0-9]/, ['IN', 'JN', 'JO']], [/^(G|M|2E)[0-9A-Z]?[0-9]/, ['IO', 'JO']],
    [/^E[A-H][0-9]/, ['IN', 'IM', 'JN', 'JM', 'IL']], [/^O[NOPQRST][0-9]/, ['JO']], [/^P[A-I][0-9]/, ['JO']],
    [/^HB[09]/, ['JN']], [/^O[M][0-9]/, ['JN', 'KN']], [/^Y[TU][0-9]/, ['KN', 'JN']], [/^LZ[0-9]/, ['KN']],
    [/^Y[O-R][0-9]/, ['KN']], [/^S[VXZ][0-9]/, ['KM', 'KN', 'JM']], [/^OZ[0-9]|^5[PQ][0-9]/, ['JO']], [/^S[A-M][0-9]/, ['JO', 'JP', 'KP']],
    [/^E7[0-9]|^T9[0-9]/, ['JN']], [/^Z3[0-9]/, ['KN']], [/^4O[0-9]|^YT/, ['JN', 'KN']], [/^9H[0-9]/, ['JM']], [/^E2[0-9]/, ['NJ', 'NK', 'OJ', 'OK', 'OL']], [/^T7[0-9]/, ['JN']],
  ];
  const ITA_BAD = /^I(K9|Z9|T[0-8]|S[1-9]|N[0-24-9]|V[0-24-9])/;   // Italian prefixes that do not exist
  const KIND = {
    call: ['err', 'Nominativo non valido'], loc: ['err', 'Locatore non valido'], ita: ['err', 'Prefisso italiano inesistente'],
    far: ['warn', 'Locatore lontano dal paese'], clone: ['warn', 'Forse un altro nominativo scritto male'], multi: ['warn', 'Stesso nominativo, locatori lontani'], dup: ['ok', 'Righe doppie (uguali)'],
  };
  // le spiegazioni sono { k: testo italiano con {0}, a: valori }: a schermo tradotte, nel CSV esportato in italiano come prima
  const why = (k, ...a) => ({ k, a }), tr = (w) => T(w.k, ...w.a), ita = (w) => Lang.it(w.k, ...w.a);
  const MINE = 'confermata da te', LISTED = 'correzione confermata (elenco del trainer)';
  let rows = [], issues = [], filter = null, srcName = '';
  const decided = (() => { try { return JSON.parse(localStorage.getItem('vcs_dbfix') || '{}'); } catch (e) { return {}; } })();   // my verdicts on the proposals
  function decide(key, v) { decided[key] = v; localStorage.setItem('vcs_dbfix', JSON.stringify(decided)); check(); render(); }

  function parseCsv(text) {
    return text.split(/\r?\n/).map((l, i) => [i + 1, ...l.split(/[;,\t]/).map(s => s.replace(/^"|"$/g, '').trim().toUpperCase())])
      .filter(r => r[1] || r[2]).map(r => ({ n: r[0], call: r[1] || '', loc: r[2] || '' }));
  }
  const ll2 = (l) => { const a = l.charCodeAt(0) - 65, b = l.charCodeAt(1) - 65, c = +l[2], d = +l[3], e = l.charCodeAt(4) - 65, f = l.charCodeAt(5) - 65;
    return [-90 + b * 10 + d + (f + 0.5) / 24, -180 + a * 20 + c * 2 + (e + 0.5) / 12]; };
  const km = (p, q) => { const r = Math.PI / 180, x = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  // ---------- correction proposals: the typing mistakes we see in contest logs ----------
  // on the keyboard (QWERTY / QWERTZ) the letter under a digit is the usual slip: I22NNZ = IW2NNZ (W is under the 2)
  const UNDER = { 1: 'Q', 2: 'QW', 3: 'WE', 4: 'ER', 5: 'RT', 6: 'TYZ', 7: 'YZU', 8: 'UI', 9: 'IO', 0: 'OP' };
  const ITA2 = 'KZWUVQTNSRYOEPI';
  function candidates(call) {
    const c = call.replace(/\*/g, '').replace(/-(P|M|QRP)$/, '/$1').replace(/-\d+$/, ''), out = new Set();
    const ok = (x) => CALL.test(x) && !ITA_BAD.test(x) && !/^(I|I[KZWUNSTV])\d\d/.test(x) && !/^D0\d/.test(x) && !/^0/.test(x);
    if (c !== call && ok(c)) out.add(c);
    let m = /^I(\d)(\d.*)$/.exec(c);                                  // I22NNZ -> IW2NNZ / IQ2NNZ
    if (m) for (const L of UNDER[m[1]]) if (ITA2.includes(L)) out.add('I' + L + m[2]);
    m = /^([A-Z0-9]*?[A-Z])(\d)(\d)([A-Z].*)$/.exec(c);                  // IK33LLS -> IK3LLS (a digit typed twice / one too many)
    if (m) { out.add(m[1] + m[2] + m[4]); out.add(m[1] + m[3] + m[4]); }
    for (let i = 0; i < c.length; i++) {                                 // O and zero swapped: 0K1CL -> OK1CL, DJOLM -> DJ0LM
      if (c[i] === '0') out.add(c.slice(0, i) + 'O' + c.slice(i + 1));
      if (c[i] === 'O') out.add(c.slice(0, i) + '0' + c.slice(i + 1));
    }
    return [...out].filter(x => x !== call && ok(x));
  }
  let known = new Map();                                                 // call -> locators, from this file and the built-in list
  function propose(r) {
    const cs = candidates(r.call); if (!cs.length) return null;
    const hits = cs.filter(c => known.has(c)).map(c => {
      let d = 1e9, loc = [...known.get(c)][0];
      if (LOC.test(r.loc)) for (const l of known.get(c)) { const k = km(ll2(l), ll2(r.loc)); if (k < d) { d = k; loc = l; } }   // its nearest locator
      return { c, d, loc };
    }).sort((a, b) => a.d - b.d);
    if (hits.length && hits[0].d <= 60) return { call: hits[0].c, sure: true, why: why('nel database a {0}', hits[0].loc) };
    // its locator differs by one character only (JN35NU / JN34NU): the locator was mistyped too
    const ham = (a, b) => [...a].filter((ch, i) => ch !== b[i]).length;
    for (const h of hits) for (const l of known.get(h.c)) if (LOC.test(r.loc) && ham(l, r.loc) === 1)
      return { call: h.c, sure: true, why: why('nel database a {0} (anche il locatore ha un carattere sbagliato)', l) };
    if (hits.length) return { call: hits[0].c, sure: false, why: why('esiste, ma a {0} km', Math.round(hits[0].d)) };
    return cs.length === 1 ? { call: cs[0], sure: false, why: why('non presente nel database') } : null;
  }
  function check() {
    known = new Map();
    for (const r of rows) if (CALL.test(r.call) && LOC.test(r.loc)) { if (!known.has(r.call)) known.set(r.call, new Set()); known.get(r.call).add(r.loc); }
    for (const [c, l] of builtinList) { if (!known.has(c)) known.set(c, new Set()); known.get(c).add(l); }
    issues = []; const seen = new Map(), locs = new Map();
    for (const r of rows) {
      const key = r.call + ';' + r.loc;
      if (seen.has(key)) { issues.push({ ...r, k: 'dup', why: why('uguale alla riga {0}', seen.get(key)) }); continue; }
      seen.set(key, r.n);
      if (!CALL.test(r.call) || /^0/.test(r.call)) { issues.push({ ...r, k: 'call', why: r.call ? why('formato del nominativo') : why('manca il nominativo') }); continue; }
      if (!LOC.test(r.loc)) { issues.push({ ...r, k: 'loc', why: r.loc ? why('formato del locatore (6 caratteri, es. JN70CN)') : why('manca il locatore') }); continue; }
      const base = r.call.split('/').find(x => /\d[A-Z]{1,4}$/.test(x) && x.length >= 3) || r.call;   // the home call in OE/DL1ABC or DL1ABC/P
      if (ITA_BAD.test(base)) { issues.push({ ...r, k: 'ita', why: why('non esiste in Italia (IK9/IZ9, IT solo 9, IS solo 0, IN e IV solo 3)') }); continue; }
      if (/^(I|I[KZWUNSTV])\d\d/.test(base)) { issues.push({ ...r, k: 'ita', why: why('due cifre di zona: un nominativo italiano ordinario ne ha una (es. I22NNZ: la W sta sotto il 2, quindi IW2NNZ)') }); continue; }
      if (/^(2[^EWMIDJU0-9]\d|E0)/.test(base)) { issues.push({ ...r, k: 'call', why: why('prefisso inesistente (i novizi UK sono 2E0 2W0 2M0 2I0 2D0 2J0 2U0; E0 non è assegnato)') }); continue; }
      if (/^D0\d/.test(base)) { issues.push({ ...r, k: 'call', why: why('D0 seguito da cifra: probabilmente DO con la O scritta come zero') }); continue; }
      const f = FIELDS.find(([re]) => re.test(base));
      if (f && !r.call.includes('/') && !f[1].includes(r.loc.slice(0, 2))) issues.push({ ...r, k: 'far', why: why('{0}: atteso {1}', r.loc.slice(0, 2), f[1].join(' / ')) });
      if (!r.call.includes('/')) { if (!locs.has(base)) locs.set(base, new Set()); locs.get(base).add(r.loc); }   // portables move: not counted
    }
    // same call, locators far apart (> 100 km): one of them is probably wrong (nearby squares are normal)
    const first = new Map(); for (const r of rows) if (!first.has(r.call)) first.set(r.call, r.n);
    for (const [c, s] of locs) if (s.size >= 2) {
      const L = [...s], ll = L.map(ll2); let d = 0;
      for (let i = 0; i < ll.length; i++) for (let j = i + 1; j < ll.length; j++) d = Math.max(d, km(ll[i], ll[j]));
      if (d > 100) issues.push({ n: first.get(c) || 0, call: c, loc: L.slice(0, 6).join(' ') + (L.length > 6 ? ' …' : ''), k: 'multi', why: why('{0} locatori, distanti fino a {1} km', L.length, Math.round(d)) });
    }
    // a call seen once, one character away from a call seen more often in the same place (IZ3VTO / IZ3VTH in JN54PF): probably a typo
    const cnt = new Map(), locOf = new Map();
    for (const r of rows) if (CALL.test(r.call) && LOC.test(r.loc) && !r.call.includes('/')) { cnt.set(r.call, (cnt.get(r.call) || 0) + 1); if (!locOf.has(r.call)) locOf.set(r.call, new Set()); locOf.get(r.call).add(r.loc); }
    const del = new Map();
    for (const c of cnt.keys()) for (let i = 0; i < c.length; i++) { const k = c.slice(0, i) + '_' + c.slice(i + 1); if (!del.has(k)) del.set(k, []); del.get(k).push(c); }
    const bad = new Set(issues.map(i => i.n)), flagged = new Set();
    for (const list of del.values()) if (list.length > 1) for (const a of list) for (const b of list) {
      if (a === b || cnt.get(a) !== 1 || cnt.get(b) < 2 || flagged.has(a)) continue;
      const sa = /\d([A-Z]+)$/.exec(a), sb = /\d([A-Z]+)$/.exec(b);
      if (sa && sb && sa[0] === sb[0] && !(/^I/.test(a) && /^I/.test(b))) continue;                       // only the prefix differs (DF0EF / DL0EF): often the same operator with a new licence
      const la = [...locOf.get(a)][0]; let best = 1e9, bl = '';
      for (const l of locOf.get(b)) { const d = km(ll2(l), ll2(la)); if (d < best) { best = d; bl = l; } }
      if (best > 0.5) continue;                                          // same locator only: nearby different calls are normal
      const r = rows.find(x => x.call === a); if (!r || bad.has(r.n)) continue;
      flagged.add(a);
      issues.push({ ...r, k: 'clone', why: why('{0} è nel database {1} volte nello stesso locatore ({2}), {3} una volta sola', b, cnt.get(b), bl, a),
        fix: { call: b, sure: false, why: why('da confermare') }, conf: cnt.get(b) });
    }
    // I0-I8 and IK0-IK8 are the same kind of licence: the same suffix in the same zone cannot belong to two people (I5EKX / IK5EKX)
    for (const a of cnt.keys()) { const x = /^I([0-8])([A-Z]{2,3})$/.exec(a); if (!x) continue; const b = 'IK' + x[1] + x[2]; if (!cnt.has(b)) continue;
      const [lo, hi] = cnt.get(a) < cnt.get(b) ? [a, b] : cnt.get(b) < cnt.get(a) ? [b, a] : [b, a];
      const r = rows.find(y => y.call === lo); if (!r || bad.has(r.n) || flagged.has(lo)) continue; flagged.add(lo);
      issues.push({ ...r, k: 'clone', why: why('I{0} e IK{0} sono la stessa licenza: {1} ({2} volte) e {3} ({4} volte) non possono esistere entrambi', x[1], lo, cnt.get(lo), hi, cnt.get(hi)),
        fix: { call: hi, sure: false, why: cnt.get(lo) === cnt.get(hi) ? why('stesso numero di presenze: scegli tu') : why('da confermare') }, conf: cnt.get(hi) }); }
    for (const i of issues) if (i.k === 'call' || i.k === 'ita') i.fix = propose(i);
    const fixOf = (c) => typeof FIXED[c] === 'string' && !c.startsWith('_') ? FIXED[c] : null;
    for (const i of issues) { const f = fixOf(i.call); if (f === i.call) { i.fix = null; i.rejected = true; } else if (f) i.fix = { call: f, sure: true, why: why(LISTED) }; }
    for (const r of rows) if (fixOf(r.call) && fixOf(r.call) !== r.call && !issues.some(i => i.n === r.n))
      issues.push({ ...r, k: 'clone', why: why('nell\'elenco delle correzioni confermate'), fix: { call: fixOf(r.call), sure: true, why: why(LISTED) }, conf: 99 });
    for (const i of issues) if (i.fix) { const v = decided[i.call + ';' + i.loc]; if (v === 'ok') { i.fix.sure = true; i.fix.why = why(MINE); } if (v === 'no') { i.fix = null; i.rejected = true; } }
    issues.sort((a, b) => a.n - b.n);
  }
  // il nome dell'origine e' salvato in italiano (come sempre): per lo schermo si traducono le forme conosciute
  function srcTxt(s) {
    let m = /^(.*) — (\d+) stazioni pulite$/.exec(s); if (m) return T('{0} — {1} stazioni pulite', srcTxt(m[1]), m[2]);
    m = /^database incluso \((\d+) stazioni\)$/.exec(s); if (m) return T('database incluso ({0} stazioni)', m[1]);
    m = /^database corretto con (\d+) log$/.exec(s); return m ? T('database corretto con {0} log', m[1]) : s;
  }
  function render() {
    const by = {}; for (const i of issues) by[i.k] = (by[i.k] || 0) + 1;
    const bad = new Set(issues.filter(i => KIND[i.k][0] === 'err' || i.k === 'dup').map(i => i.n));
    $('cards').innerHTML = `<div class="card ${filter ? '' : 'on'}" data-k=""><b>${rows.length}</b><span>${T('righe · {0} buone', rows.length - bad.size)}</span></div>` +
      Object.entries(KIND).map(([k, [cls, name]]) => `<div class="card ${cls} ${filter === k ? 'on' : ''}" data-k="${k}"><b>${by[k] || 0}</b><span>${T(name)}</span></div>`).join('');
    document.querySelectorAll('.card').forEach(c => c.onclick = () => { filter = c.dataset.k || null; render(); });
    const q = $('q').value.trim().toUpperCase();
    const list = issues.filter(i => (!filter || i.k === filter) && (!q || i.call.includes(q) || i.loc.includes(q)));
    if (filter === 'clone') list.sort((a, b) => b.conf - a.conf || a.n - b.n);      // the most likely ones first
    $('count').textContent = list.length > 1000 ? T('{0} segnalazioni (prime 1000)', list.length) : T('{0} segnalazioni', list.length);
    const esc = (t) => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const fixTxt = (i) => { const f = i.fix, key = esc(i.call + ';' + i.loc);
      if (i.rejected) return `<span class="muted">${T('tenuto com\'è (scelta tua)')}</span> <a href="#" data-undo="${key}" style="color:var(--cyan)">${T('annulla')}</a>`;
      if (!f) return '';
      return `<span style="color:var(--${f.sure ? 'green' : 'amber'})">→ ${esc(f.call)}</span> <span class="muted">${f.sure ? T('sicura') : T('possibile')}: ${esc(tr(f.why))}</span>` +
        (f.why.k === MINE ? ` <a href="#" data-undo="${key}" style="color:var(--cyan)">${T('annulla')}</a>` : ` <button data-ok="${key}" title="${T('Sì, è questo')}">✓</button> <button data-no="${key}" title="${T('No, il nominativo è giusto')}">✗</button>`); };
    $('rows').innerHTML = list.slice(0, 1000).map(i => `<tr><td class="muted">${i.n || ''}</td><td>${esc(i.call)}</td><td>${esc(i.loc)}</td><td style="color:var(--${KIND[i.k][0] === 'err' ? 'red' : KIND[i.k][0] === 'warn' ? 'amber' : 'dim'})">${T(KIND[i.k][1])} — ${esc(tr(i.why))}</td><td>${fixTxt(i)}</td></tr>`).join('');
    $('rows').querySelectorAll('[data-ok]').forEach(b => b.onclick = () => decide(b.dataset.ok, 'ok'));
    $('rows').querySelectorAll('[data-no]').forEach(b => b.onclick = () => decide(b.dataset.no, 'no'));
    $('rows').querySelectorAll('[data-undo]').forEach(b => b.onclick = (e) => { e.preventDefault(); delete decided[b.dataset.undo]; localStorage.setItem('vcs_dbfix', JSON.stringify(decided)); check(); render(); });
    $('src').textContent = srcTxt(srcName); for (const b of ['expClean', 'expErr', 'useInTrainer']) $(b).disabled = !rows.length;
    const act = localStorage.getItem(STORE + '_name');
    $('active').innerHTML = act ? `<br>${T('Nel trainer ora è attivo: {0}', '<b>' + esc(srcTxt(act)) + '</b>')} (<a href="#" id="reset" style="color:var(--cyan)">${T('torna al database incluso')}</a>)` : '<br>' + T('Nel trainer ora è attivo il database incluso.');
    if ($('reset')) $('reset').onclick = (e) => { e.preventDefault(); localStorage.removeItem(STORE); localStorage.removeItem(STORE + '_name'); render(); };
  }
  function clean() {                    // one locator per call (the last), without errors and without 'far' entries; sure corrections kept
    const dropIt = (i) => i.k === 'multi' ? false : i.k === 'clone' ? !!(i.fix && i.fix.sure) : !i.rejected;   // a clone goes only if I confirmed it
    const drop = new Set(issues.filter(dropIt).map(i => i.n)), m = new Map();
    for (const r of rows) if (!drop.has(r.n)) m.set(r.call, r.loc);
    for (const i of issues) if (i.fix && i.fix.sure && LOC.test(i.loc) && !m.has(i.fix.call)) m.set(i.fix.call, i.loc);
    return [...m.entries()];
  }
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  let builtinList = [], FIXED = {};
  fetch('data/corrections.json').then(r => r.json()).then(j => { FIXED = j; if (rows.length) { check(); render(); } }).catch(() => {});
  async function builtin() {
    const st = await (await fetch('data/stations.json')).json(); builtinList = st;
    rows = st.map(([call, loc], i) => ({ n: i + 1, call, loc })); srcName = 'database incluso (' + rows.length + ' stazioni)'; check(); render();
  }
  // ---------- my contest logs (ADIF / EDI): real QSOs correct the database ----------
  function parseLog(text) {                             // -> [{call, loc}] (6-char locators only)
    const out = [];
    if (/<EOH>|<CALL:\d+/i.test(text)) {                 // ADIF
      const body = text.split(/<EOH>/i).pop();
      for (const rec of body.split(/<EOR>/i)) {
        const f = {}; const re = /<([A-Z_0-9]+):(\d+)(?::[A-Z])?>/gi; let m;
        while ((m = re.exec(rec))) { f[m[1].toUpperCase()] = rec.substr(m.index + m[0].length, +m[2]).trim().toUpperCase(); }
        if (f.CALL) out.push({ call: f.CALL, loc: (f.GRIDSQUARE || '').slice(0, 6) });
      }
    } else if (/\[QSORecords/i.test(text) || /^PCall=/mi.test(text)) {   // EDI (REG1TEST)
      const me = /^PCall=(.*)$/mi.exec(text), myLoc = /^PWWL=(.*)$/mi.exec(text);
      if (me && myLoc) out.push({ call: me[1].trim().toUpperCase(), loc: myLoc[1].trim().toUpperCase() });
      const part = text.split(/\[QSORecords[^\]]*\]/i)[1] || '';
      for (const l of part.split(/\r?\n/)) { const c = l.split(';'); if (c.length > 9 && c[2]) out.push({ call: c[2].trim().toUpperCase(), loc: (c[9] || '').trim().toUpperCase() }); }
    }
    return out.filter(q => CALL.test(q.call) && LOC.test(q.loc) && !/^0/.test(q.call));
  }
  async function baseDb() {                            // what the trainer uses now: my stored list, otherwise the built-in one
    try { const own = JSON.parse(localStorage.getItem(STORE) || 'null'); if (Array.isArray(own) && own.length) return own; } catch (e) {}
    return await (await fetch('data/stations.json')).json();
  }
  $('logs').onchange = async (e) => {
    const files = [...e.target.files]; if (!files.length) return;
    const seen = new Map(); let n = 0;                 // call -> {loc: count}
    for (const f of files) for (const q of parseLog(await f.text())) {
      n++; const m = seen.get(q.call) || {}; m[q.loc] = (m[q.loc] || 0) + 1; seen.set(q.call, m);
    }
    e.target.value = '';
    if (!n) { $('merge').style.display = 'block'; $('merge').innerHTML = T('Nessun QSO valido trovato nei file (servono nominativo e locatore a 6 caratteri).'); return; }
    const base = new Map(await baseDb()); const added = [], fixed = [], same = [];
    for (const [call, m] of seen) {
      const loc = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0];      // the locator I logged most often
      const old = base.get(call);
      if (!old) added.push([call, loc]); else if (old !== loc) fixed.push([call, old, loc]); else same.push(call);
      base.set(call, loc);
    }
    rows = [...base.entries()].map(([call, loc], i) => ({ n: i + 1, call, loc }));
    srcName = 'database corretto con ' + files.length + ' log'; filter = null; check(); render();
    const esc = (t) => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    $('merge').style.display = 'block';
    $('merge').innerHTML = `<b style="color:var(--cyan)">${T('Dai tuoi log')}</b> (${files.map(f => esc(f.name)).join(', ')}): ${T('{0} QSO, {1} stazioni', n, seen.size)} —
      <b style="color:var(--green)">${T('{0} nuove', added.length)}</b>, <b style="color:var(--amber)">${T('{0} locatori corretti', fixed.length)}</b>, ${T('{0} confermate', same.length)}.
      ${fixed.length ? '<br>' + T('Correzioni:') + ' ' + fixed.slice(0, 40).map(([c, o, l]) => `${esc(c)} ${o}→<b>${l}</b>`).join(' · ') + (fixed.length > 40 ? ' …' : '') : ''}
      <br>${T('Premi <b>Usa nel trainer</b> per usarlo nei prossimi contest.')}`;
  };
  $('useBuiltin').onclick = builtin;
  $('file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    rows = parseCsv(await f.text()); srcName = f.name; filter = null; check(); render(); e.target.value = '';
  };
  $('q').oninput = render;
  $('expClean').onclick = () => download('stazioni_pulite.csv', clean().map(([c, l]) => `"${c}";"${l}"`).join('\r\n') + '\r\n');
  $('expErr').onclick = () => download('stazioni_errori.csv', 'riga;nominativo;locatore;problema;proposta\r\n' + issues.map(i => [i.n, i.call, i.loc, KIND[i.k][1] + ' - ' + ita(i.why), i.fix ? i.fix.call + (i.fix.sure ? ' (sicura)' : ' (possibile)') : ''].map(v => '"' + String(v).replace(/"/g, "'") + '"').join(';')).join('\r\n') + '\r\n');
  $('useInTrainer').onclick = () => {
    const c = clean();
    try { localStorage.setItem(STORE, JSON.stringify(c)); localStorage.setItem(STORE + '_name', srcName + ' — ' + c.length + ' stazioni pulite'); }
    catch (e) { alert(T('Spazio del browser esaurito: database troppo grande.')); return; }
    render(); alert(T('Fatto: il prossimo contest userà {0} stazioni.', c.length));
  };
  builtin();
  Lang.onChange(() => { if (rows.length) render(); });
  return { parseCsv, check: () => { check(); return issues; }, set rows(r) { rows = r; } };
})();
