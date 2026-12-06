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
    [/^E7[0-9]|^T9[0-9]/, ['JN']], [/^Z3[0-9]/, ['KN']], [/^4O[0-9]|^YT/, ['JN', 'KN']], [/^9H[0-9]/, ['JM']], [/^T7[0-9]/, ['JN']],
  ];
  const ITA_BAD = /^I(K9|Z9|T[0-8]|S[1-9]|N[0-24-9]|V[0-24-9])/;   // Italian prefixes that do not exist
  const KIND = {
    call: ['err', 'Nominativo non valido'], loc: ['err', 'Locatore non valido'], ita: ['err', 'Prefisso italiano inesistente'],
    far: ['warn', 'Locatore lontano dal paese'], multi: ['warn', 'Stesso nominativo, locatori lontani'], dup: ['ok', 'Righe doppie (uguali)'],
  };
  let rows = [], issues = [], filter = null, srcName = '';

  function parseCsv(text) {
    return text.split(/\r?\n/).map((l, i) => [i + 1, ...l.split(/[;,\t]/).map(s => s.replace(/^"|"$/g, '').trim().toUpperCase())])
      .filter(r => r[1] || r[2]).map(r => ({ n: r[0], call: r[1] || '', loc: r[2] || '' }));
  }
  const ll2 = (l) => { const a = l.charCodeAt(0) - 65, b = l.charCodeAt(1) - 65, c = +l[2], d = +l[3], e = l.charCodeAt(4) - 65, f = l.charCodeAt(5) - 65;
    return [-90 + b * 10 + d + (f + 0.5) / 24, -180 + a * 20 + c * 2 + (e + 0.5) / 12]; };
  const km = (p, q) => { const r = Math.PI / 180, x = Math.sin((q[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin((q[1] - p[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  function check() {
    issues = []; const seen = new Map(), locs = new Map();
    for (const r of rows) {
      const key = r.call + ';' + r.loc;
      if (seen.has(key)) { issues.push({ ...r, k: 'dup', why: 'uguale alla riga ' + seen.get(key) }); continue; }
      seen.set(key, r.n);
      if (!CALL.test(r.call) || /^0/.test(r.call)) { issues.push({ ...r, k: 'call', why: r.call ? 'formato del nominativo' : 'manca il nominativo' }); continue; }
      if (!LOC.test(r.loc)) { issues.push({ ...r, k: 'loc', why: r.loc ? 'formato del locatore (6 caratteri, es. JN70CN)' : 'manca il locatore' }); continue; }
      const base = r.call.split('/').find(x => /\d[A-Z]{1,4}$/.test(x) && x.length >= 3) || r.call;   // the home call in OE/DL1ABC or DL1ABC/P
      if (ITA_BAD.test(base)) { issues.push({ ...r, k: 'ita', why: 'non esiste in Italia (IK9/IZ9, IT solo 9, IS solo 0, IN e IV solo 3)' }); continue; }
      if (/^(I|I[KZWUNSTV])\d\d/.test(base)) { issues.push({ ...r, k: 'ita', why: 'due cifre di zona: un nominativo italiano ordinario ne ha una (es. I22NNZ → IZ2NNZ?)' }); continue; }
      if (/^D0\d/.test(base)) { issues.push({ ...r, k: 'call', why: 'D0 seguito da cifra: probabilmente DO con la O scritta come zero' }); continue; }
      const f = FIELDS.find(([re]) => re.test(base));
      if (f && !r.call.includes('/') && !f[1].includes(r.loc.slice(0, 2))) issues.push({ ...r, k: 'far', why: `${r.loc.slice(0, 2)}: atteso ${f[1].join(' / ')}` });
      if (!r.call.includes('/')) { if (!locs.has(base)) locs.set(base, new Set()); locs.get(base).add(r.loc); }   // portables move: not counted
    }
    // same call, locators far apart (> 100 km): one of them is probably wrong (nearby squares are normal)
    const first = new Map(); for (const r of rows) if (!first.has(r.call)) first.set(r.call, r.n);
    for (const [c, s] of locs) if (s.size >= 2) {
      const L = [...s], ll = L.map(ll2); let d = 0;
      for (let i = 0; i < ll.length; i++) for (let j = i + 1; j < ll.length; j++) d = Math.max(d, km(ll[i], ll[j]));
      if (d > 100) issues.push({ n: first.get(c) || 0, call: c, loc: L.slice(0, 6).join(' ') + (L.length > 6 ? ' …' : ''), k: 'multi', why: `${L.length} locatori, distanti fino a ${Math.round(d)} km` });
    }
    issues.sort((a, b) => a.n - b.n);
  }
  function render() {
    const by = {}; for (const i of issues) by[i.k] = (by[i.k] || 0) + 1;
    const bad = new Set(issues.filter(i => KIND[i.k][0] === 'err' || i.k === 'dup').map(i => i.n));
    $('cards').innerHTML = `<div class="card ${filter ? '' : 'on'}" data-k=""><b>${rows.length}</b><span>righe · ${rows.length - bad.size} buone</span></div>` +
      Object.entries(KIND).map(([k, [cls, name]]) => `<div class="card ${cls} ${filter === k ? 'on' : ''}" data-k="${k}"><b>${by[k] || 0}</b><span>${name}</span></div>`).join('');
    document.querySelectorAll('.card').forEach(c => c.onclick = () => { filter = c.dataset.k || null; render(); });
    const q = $('q').value.trim().toUpperCase();
    const list = issues.filter(i => (!filter || i.k === filter) && (!q || i.call.includes(q) || i.loc.includes(q)));
    $('count').textContent = list.length + ' segnalazioni' + (list.length > 1000 ? ' (prime 1000)' : '');
    const esc = (t) => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    $('rows').innerHTML = list.slice(0, 1000).map(i => `<tr><td class="muted">${i.n || ''}</td><td>${esc(i.call)}</td><td>${esc(i.loc)}</td><td style="color:var(--${KIND[i.k][0] === 'err' ? 'red' : KIND[i.k][0] === 'warn' ? 'amber' : 'dim'})">${KIND[i.k][1]} — ${esc(i.why)}</td></tr>`).join('');
    $('src').textContent = srcName; for (const b of ['expClean', 'expErr', 'useInTrainer']) $(b).disabled = !rows.length;
    const act = localStorage.getItem(STORE + '_name');
    $('active').innerHTML = act ? `<br>Nel trainer ora è attivo: <b>${esc(act)}</b> (<a href="#" id="reset" style="color:var(--cyan)">torna al database incluso</a>)` : '<br>Nel trainer ora è attivo il database incluso.';
    if ($('reset')) $('reset').onclick = (e) => { e.preventDefault(); localStorage.removeItem(STORE); localStorage.removeItem(STORE + '_name'); render(); };
  }
  function clean() {                    // one locator per call (the last), without errors and without 'far' entries
    const drop = new Set(issues.filter(i => i.k !== 'multi').map(i => i.n)), m = new Map();
    for (const r of rows) if (!drop.has(r.n)) m.set(r.call, r.loc);
    return [...m.entries()];
  }
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function builtin() {
    const st = await (await fetch('data/stations.json')).json();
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
    if (!n) { $('merge').style.display = 'block'; $('merge').innerHTML = 'Nessun QSO valido trovato nei file (servono nominativo e locatore a 6 caratteri).'; return; }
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
    $('merge').innerHTML = `<b style="color:var(--cyan)">Dai tuoi log</b> (${files.map(f => esc(f.name)).join(', ')}): ${n} QSO, ${seen.size} stazioni —
      <b style="color:var(--green)">${added.length} nuove</b>, <b style="color:var(--amber)">${fixed.length} locatori corretti</b>, ${same.length} confermate.
      ${fixed.length ? '<br>Correzioni: ' + fixed.slice(0, 40).map(([c, o, l]) => `${esc(c)} ${o}→<b>${l}</b>`).join(' · ') + (fixed.length > 40 ? ' …' : '') : ''}
      <br>Premi <b>Usa nel trainer</b> per usarlo nei prossimi contest.`;
  };
  $('useBuiltin').onclick = builtin;
  $('file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    rows = parseCsv(await f.text()); srcName = f.name; filter = null; check(); render(); e.target.value = '';
  };
  $('q').oninput = render;
  $('expClean').onclick = () => download('stazioni_pulite.csv', clean().map(([c, l]) => `"${c}";"${l}"`).join('\r\n') + '\r\n');
  $('expErr').onclick = () => download('stazioni_errori.csv', 'riga;nominativo;locatore;problema\r\n' + issues.map(i => [i.n, i.call, i.loc, KIND[i.k][1] + ' - ' + i.why].map(v => '"' + String(v).replace(/"/g, "'") + '"').join(';')).join('\r\n') + '\r\n');
  $('useInTrainer').onclick = () => {
    const c = clean();
    try { localStorage.setItem(STORE, JSON.stringify(c)); localStorage.setItem(STORE + '_name', srcName + ' — ' + c.length + ' stazioni pulite'); }
    catch (e) { alert('Spazio del browser esaurito: database troppo grande.'); return; }
    render(); alert('Fatto: il prossimo contest userà ' + c.length + ' stazioni.');
  };
  builtin();
  return { parseCsv, check: () => { check(); return issues; }, set rows(r) { rows = r; } };
})();
