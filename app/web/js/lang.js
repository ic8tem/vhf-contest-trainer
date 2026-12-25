// Lingua dell'interfaccia. L'italiano e' la lingua di partenza: le chiavi sono i testi italiani.
// File: lang/<codice>.txt (interfaccia e finestra del programma) e lang/help-<codice>.txt (guida), UTF-8,
// una voce per riga: <testo italiano><TAB><traduzione>; '#' = commento, \n = a capo.
// Voce o file mancante: si mostra l'italiano. Controllo dei file: node tools/controlla_lingue.js
const Lang = (() => {
  // codice, nome, cultura (stesso elenco e ordine degli altri programmi)
  const LIST = [['it', 'Italiano', 'it-IT'], ['en', 'English', 'en-GB'], ['de', 'Deutsch', 'de-DE'], ['fr', 'Français', 'fr-FR'], ['es', 'Español', 'es-ES'],
    ['pt', 'Português (Portugal)', 'pt-PT'], ['pt-br', 'Português (Brasil)', 'pt-BR'], ['nl', 'Nederlands', 'nl-NL'], ['sv', 'Svenska', 'sv-SE'],
    ['nb', 'Norsk (bokmål)', 'nb-NO'], ['da', 'Dansk', 'da-DK'], ['is', 'Íslenska', 'is-IS'], ['et', 'Eesti', 'et-EE'], ['lv', 'Latviešu', 'lv-LV'],
    ['lt', 'Lietuvių', 'lt-LT'], ['pl', 'Polski', 'pl-PL'], ['cs', 'Čeština', 'cs-CZ'], ['hu', 'Magyar', 'hu-HU'], ['ro', 'Română', 'ro-RO'],
    ['el', 'Ελληνικά', 'el-GR'], ['ru', 'Русский', 'ru-RU'], ['uk', 'Українська', 'uk-UA'], ['tr', 'Türkçe', 'tr-TR'], ['af', 'Afrikaans', 'af-ZA'],
    ['ar', 'العربية', 'ar-EG'], ['he', 'עברית', 'he-IL'], ['ur', 'اردو', 'ur-PK'], ['hi', 'हिन्दी', 'hi-IN'], ['bn', 'বাংলা', 'bn-BD'], ['th', 'ไทย', 'th-TH'],
    ['id', 'Bahasa Indonesia', 'id-ID'], ['tl', 'Tagalog', 'fil-PH'], ['zh', '中文 (简体)', 'zh-CN'], ['zh-tw', '中文 (繁體)', 'zh-TW'],
    ['ja', '日本語', 'ja-JP'], ['ko', '한국어', 'ko-KR'], ['sk', 'Slovenčina', 'sk-SK'], ['sl', 'Slovenščina', 'sl-SI']];
  const KEY = 'vcs_lang', RTL = ['ar', 'he', 'ur'];
  const has = (c) => LIST.some(l => l[0] === c);
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  let code = 'it', map = new Map(), marks = [], hooks = [], title = null;

  // la lingua salvata, altrimenti la prima del browser fra le 38, altrimenti italiano
  function fromBrowser(list) {
    for (const x of list) {
      const n = String(x).toLowerCase(), two = n.split('-')[0];
      const c = n.startsWith('pt-br') ? 'pt-br' : two === 'zh' && /tw|hk|mo|hant/.test(n) ? 'zh-tw' : two === 'no' ? 'nb' : two === 'fil' ? 'tl' : two;
      if (has(c)) return c;
    }
    return 'it';
  }
  const fill = (s, a) => s.replace(/\{(\d+)\}/g, (m, i) => i < a.length ? a[i] : m);
  const it = (k, ...a) => fill(k, a);                       // sempre in italiano (testi salvati o esportati)
  const T = (k, ...a) => fill(map.get(k) ?? k, a);
  // arabo, ebraico, urdu: le parti in caratteri latini con numeri e unita' ("300–2800 Hz", "Ctrl+← →") si isolano, altrimenti si leggono al rovescio
  const LTR = /<[^>]*>|[A-Za-z0-9±{](?:&amp;|&gt;|[A-Za-z0-9.+\-–−\/=×°%←→↑↓±'{} ])*[A-Za-z0-9°%←→↑↓}]/g;
  const isolate = (s) => s.replace(LTR, (x) => x[0] !== '<' && (x.length > 3 && /[A-Za-z]/.test(x) || /[–←→]/.test(x)) ? '\u2066' + x + '\u2069' : x);
  function parse(txt, m, rtl) {
    for (const l of txt.split(/\r?\n/)) {
      if (!l || l[0] === '#') continue;
      const p = l.indexOf('\t'); if (p < 1 || p === l.length - 1) continue;
      const v = l.slice(p + 1).replace(/\\n/g, '\n');
      m.set(l.slice(0, p).replace(/\\n/g, '\n'), rtl ? isolate(v) : v);
    }
  }
  // testi fissi della pagina: si ricorda l'italiano di ogni nodo prima che gli altri script lo cambino.
  // data-t = tutto il contenuto (con i suoi <b>, <kbd>...) e' una voce sola; data-ui = nomi dei campi del setup separati da '|'
  function collect() {
    title = document.title;
    document.querySelectorAll('[data-t]').forEach(e => marks.push([e, 'html', e.innerHTML, norm(e.innerHTML)]));
    document.querySelectorAll('[data-ui]').forEach(e => marks.push([e, 'ui', e.innerHTML, e.dataset.ui]));
    document.querySelectorAll('[title],[placeholder]').forEach(e => { for (const a of ['title', 'placeholder']) if (e.getAttribute(a)) marks.push([e, a, e.getAttribute(a), e.getAttribute(a)]); });
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode, k = norm(n.data);
      if (k && !n.parentElement.closest('script,style,[data-t],[data-ui],[data-nolang]')) marks.push([n, 'text', n.data, k]);
    }
  }
  function apply() {
    const r = RTL.includes(code);
    document.documentElement.lang = LIST.find(l => l[0] === code)[2]; document.documentElement.classList.toggle('rtl', r);
    document.querySelectorAll('[data-dir]').forEach(e => e.dir = r ? 'rtl' : 'ltr');      // solo i blocchi di solo testo: la disposizione non si specchia
    document.title = T(title);
    for (const [n, how, orig, k] of marks) {
      if (how === 'ui') { n.innerHTML = code === 'it' ? orig : k.split('|').map(x => T(x)).join(' / '); continue; }
      const t = map.get(k), v = t === undefined ? orig : t;
      if (how === 'html') n.innerHTML = v;
      else if (how === 'text') n.data = t === undefined ? orig : orig.match(/^\s*/)[0] + t + orig.match(/\s*$/)[0];
      else n.setAttribute(how, v);
    }
    document.querySelectorAll('select.uiLang').forEach(s => s.value = code);
    for (const f of hooks) f(code);
  }
  let seq = 0;
  async function load(c) {
    const my = ++seq, m = new Map();
    if (c !== 'it') for (const f of ['lang/' + c + '.txt', ...(document.body.dataset.help !== undefined ? ['lang/help-' + c + '.txt'] : [])])
      try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) parse(await r.text(), m, RTL.includes(c)); } catch (e) { console.warn('lingua', e); }
    if (my !== seq) return;                                    // nel frattempo ne e' stata scelta un'altra
    code = c; map = m; apply();
  }
  function set(c) { if (!has(c)) return; localStorage.setItem(KEY, c); return load(c); }

  collect();
  document.querySelectorAll('select.uiLang').forEach(s => {
    s.innerHTML = LIST.map(l => `<option value="${l[0]}">${l[1]}</option>`).join(''); s.onchange = () => set(s.value);
  });
  // cambiata in un'altra finestra (guida, database): si aggiorna anche qui
  window.addEventListener('storage', (e) => { if (e.key === KEY && has(e.newValue) && e.newValue !== code) load(e.newValue); });
  const saved = localStorage.getItem(KEY);
  const ready = load(has(saved) ? saved : fromBrowser(navigator.languages?.length ? navigator.languages : [navigator.language || '']));
  return { LIST, T, it, set, ready, fromBrowser, onChange: (f) => hooks.push(f), get code() { return code; }, get culture() { return LIST.find(l => l[0] === code)[2] + '-u-nu-latn'; } };
})();
const T = Lang.T;
