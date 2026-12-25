// Controllo delle traduzioni (app/web/lang). Uso:
//   node tools/controlla_lingue.js            controlla tutte le lingue (uscita 1 se c'e' un errore)
//   node tools/controlla_lingue.js --chiavi   prima riscrive chiavi.txt e help-chiavi.txt dai sorgenti
//   node tools/controlla_lingue.js --uguali   elenca anche le voci rimaste uguali all'italiano (da guardare a mano)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), WEB = path.join(ROOT, 'app/web'), DIR = path.join(WEB, 'lang');
const rd = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');
// sigle, nomi e testi da non tradurre: non entrano fra le chiavi
const FISSI = new Set(['VHF Contest Trainer', 'VHF Contest Trainer — Help', 'VHF CONTEST SIM', 'LOGGER', 'N1MM Logger+ (UDP)', 'QARTest (UDP)', 'CONTEST', 'DATABASE', 'GITHUB', '♥ KO-FI', 'MY CALL', 'MY GRID',
  'IARU R1 145 MHz (RS + NR + LOC · km+1)', 'IC8TEM', 'JN70CN', 'auto', 'CW PITCH', 'CALL', 'FILE', 'MIN', 'QSO', '#', 'OP', 'LOC', '⚡ PILEUP', 'BAND', 'RX', 'VOL', 'RUN', 'ZOOM',
  '∿ 144 MHz SSB', 'UTC', 'RS S', 'NR S', 'RS R', 'NR R', 'QRB', 'PTS', '◎ LOCATOR', 'LOC?', 'NR?', 'F1: CQ', 'F6: NR?', 'F7: LOC?', 'PGUP/PGDN: ±1 kHz', 'Enter', 'F5 repeat', 'Stop', 'Lingua', '↵', '↻', '---', '0k', '0 km']);
const vale = (k) => /\p{L}{2}/u.test(k) && !FISSI.has(k) && !/^[\d.\s]*(Hz|kHz|MHz)?$/.test(k) && !/^https?:/.test(k);

function daHtml(f) {                       // le stesse regole di js/lang.js (collect)
  const s = rd(f).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, ''), out = [], ui = [];
  const t = /<title>(.*?)<\/title>/.exec(s); if (t) out.push(unesc(t[1]));
  let b = s.slice(s.indexOf('<body'));
  for (const m of b.matchAll(/ (?:title|placeholder)="([^"]*)"/g)) out.push(unesc(m[1]));
  for (const m of b.matchAll(/ data-ui="([^"]*)"/g)) ui.push(...unesc(m[1]).split('|'));
  b = b.replace(/<(\w+)([^>]*?) data-t>([\s\S]*?)<\/\1>/g, (m, a, x, c) => { out.push(norm(c)); return '<i>'; });
  b = b.replace(/<(\w+)([^>]*?) data-(?:nolang|ui)\b[^>]*>[\s\S]*?<\/\1>/g, '<i>');
  for (const x of b.split(/<[^>]*>/)) out.push(norm(unesc(x)));
  return { keys: out, ui };
}
function daJs(f) {                         // T('...'), why('...') e gli elenchi segnati qui sotto
  const s = rd(f), out = [];
  for (const m of s.matchAll(/\b(?:T|why)\('((?:[^'\\]|\\.)*)'/g)) out.push(m[1].replace(/\\'/g, "'"));
  return out;
}
const lit = (f, re) => { const m = re.exec(rd(f)); if (!m) throw new Error('elenco non trovato in ' + f + ': ' + re); return [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(x => x[1].replace(/\\'/g, "'")); };
function host() { const s = fs.readFileSync(path.join(ROOT, 'app/host/Program.cs'), 'utf8'); return [...s.matchAll(/\bT\("((?:[^"\\]|\\.)*)"/g)].map(m => m[1].replace(/\\"/g, '"')); }

const uniq = (a) => [...new Set(a.filter(vale))];
const UI = uniq([...daHtml('index.html').keys, ...['ui.js', 'voicein.js', 'recs.js'].flatMap(f => daJs('js/' + f)),
  ...lit('js/ui.js', /ASK_NAME = \{(.*?)\}/), ...lit('js/sim.js', /SPEED_NAME = \{(.*?)\}/),
  ...lit('js/sim.js', /r\.err\.push\(st\.cutTx \? (.*?)\);/).map(x => x.replace('NON COPIATO: ', '')), '(nessuna)', 'SEZ', 'PROV', 'ripeti',
  ...daHtml('db.html').keys, ...daJs('js/dbcheck.js'), ...lit('js/dbcheck.js', /KIND = \{([\s\S]*?)\n  \};/).filter(x => x.length > 4),
  ...lit('js/dbcheck.js', /const (MINE = [^;]*);/), ...host()]);
const H = daHtml('help.html'), HELP = uniq(H.keys);
const errs = [], err = (...a) => errs.push(a.join(' '));
for (const k of H.ui) if (!UI.includes(k) && !FISSI.has(k)) err('help.html: data-ui sconosciuto', JSON.stringify(k));

if (process.argv.includes('--chiavi')) {
  const w = (n, L) => fs.writeFileSync(path.join(DIR, n), '# elenco delle chiavi, generato da tools/controlla_lingue.js --chiavi\n' + L.map(k => k.replace(/\n/g, '\\n')).join('\n') + '\n');
  w('chiavi.txt', UI); w('help-chiavi.txt', HELP); console.log('chiavi:', UI.length, 'interfaccia,', HELP.length, 'guida');
}
const LINGUE = [...rd('js/lang.js').matchAll(/\['([a-z-]+)', '[^']+', '[A-Za-z]+-[A-Z]+'\]/g)].map(m => m[1]);
if (LINGUE.length !== 38) err('le lingue sono', LINGUE.length, 'invece di 38');
const conta = (s, re) => (s.match(re) || []).sort().join(' ');
const uguali = [];
for (const c of LINGUE.filter(c => c !== 'it')) for (const [f, L] of [[c + '.txt', UI], ['help-' + c + '.txt', HELP]]) {
  const p = path.join(DIR, f); if (!fs.existsSync(p)) { err(f, 'manca'); continue; }
  const m = new Map();
  fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
    if (!l || l[0] === '#') return;
    const a = l.split('\t'); if (a.length !== 2 || !a[1]) return err(f + ':' + (i + 1), 'riga senza traduzione o con troppe tabulazioni');
    if (m.has(a[0])) err(f + ':' + (i + 1), 'doppia:', a[0]); m.set(a[0], a[1]);
  });
  for (const k of L) if (!m.has(k)) err(f, 'manca:', k);
  for (const [k, v] of m) {
    if (!L.includes(k)) { err(f, 'chiave di troppo:', k); continue; }
    if (conta(k, /\{\d+\}/g) !== conta(v, /\{\d+\}/g)) err(f, 'segnaposto diversi:', k, '→', v);
    if (conta(k, /<\/?\w+>/g) !== conta(v, /<\/?\w+>/g)) err(f, 'tag diversi:', k, '→', v);
    if (/^\s*/.exec(k)[0] !== /^\s*/.exec(v)[0] || /\s*$/.exec(k)[0] !== /\s*$/.exec(v)[0]) err(f, 'spazi iniziali/finali:', k);
    // nominativi, frequenze e comandi devono restare: i numeri di 3 o piu' cifre sono un buon indizio anche contro le righe scalate
    const num = (s) => conta(s.replace(/F\d+/g, '').replace(/(?<=\d)[.,\u00a0\u202f ](?=\d{3}\b)/g, ''), /\d{3,}/g); if (num(k) !== num(v)) err(f, 'numeri diversi:', k, '→', v);
const tasti = (s) => [...s.matchAll(/<(kbd|code)>([^<]*)<\/\1>/g)].map(x => x[2]), tk = tasti(k), tv = tasti(v);
    if (tk.length !== tv.length || tk.some(x => x !== 'Invio' && !tv.includes(x))) err(f, 'tasti diversi:', k);
    if (k === v) uguali.push(f + ': ' + k);
  }
}
if (process.argv.includes('--uguali')) console.log(uguali.join('\n'));
for (const e of errs) console.log('ERRORE', e);
console.log(`${LINGUE.length} lingue, ${UI.length} + ${HELP.length} voci, ${errs.length} errori, ${uguali.length} voci uguali all'italiano`);
process.exitCode = errs.length ? 1 : 0;
