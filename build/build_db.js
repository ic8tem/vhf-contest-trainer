// Cleans the call;locator CSV into app/web/data/stations.json  ([call, locator] pairs, one per call)
// usage: node build/build_db.js <csv>
const fs = require('fs'), path = require('path');
const src = process.argv[2] || path.join(__dirname, '../data/vhf.csv');
const rows = fs.readFileSync(src, 'utf8').split(/\r?\n/).filter(Boolean)
  .map(l => l.split(';').map(s => s.replace(/^"|"$/g, '').trim().toUpperCase()));
const CALL = /^(?:[A-Z0-9]{1,4}\/)?(?:[A-Z]{1,2}|[A-Z][0-9]|[0-9][A-Z])[0-9]{1,2}[A-Z]{1,4}(?:\/(?:P|M|[0-9]|[A-Z]{1,2}))?$/;
const LOC = /^[A-R]{2}[0-9]{2}[A-X]{2}$/;
const map = new Map(); let bad = 0, fixed = 0;
// confirmed corrections (wrong call -> right call), see data/corrections.json
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/corrections.json'), 'utf8'));
const lateFix = [];
for (let [c, l] of rows) {
  let wasFixed = false;
  if (c && typeof FIX[c] === 'string' && !c.startsWith('_') && FIX[c] !== c) { c = FIX[c]; fixed++; wasFixed = true; }
  if (!c || !l || !CALL.test(c) || !LOC.test(l) || /^0/.test(c)) { bad++; continue; }
  if (c.includes('/') && !/\/P$/.test(c)) { bad++; continue; } // keep only /P suffix (common in VHF)
  // Italian prefixes that do not exist: IK9 / IZ9, and regional prefixes with another area digit (IT only 9, IS only 0, IN and IV only 3)
  if (/^I(K9|Z9|T[0-8]|S[1-9]|N[0-24-9]|V[0-24-9])/.test(c)) { bad++; continue; }
  // two area digits on an ordinary Italian call (I22NNZ, IK33LLS, IZ21BPN): a typo; special event prefixes (II, IO, IQ, IR, IY) may have them
  if (/^(I|I[KZWUNSTV])\d\d/.test(c)) { bad++; continue; }
  if (/^D0\d/.test(c)) { bad++; continue; }                     // D01ABA = DO1ABA with a zero
  // a corrected typo brings its call, not its locator: it never overrides the locator of the real station
  if (wasFixed) { if (!map.has(c)) lateFix.push([c, l]); continue; }
  map.set(c, l);
}
for (const [c, l] of lateFix) if (!map.has(c)) map.set(c, l);
// ---- slimming: drop the suspects (same rules as the DATABASE page, app/web/js/dbcheck.js) ----
const ll2 = (l) => [-90 + (l.charCodeAt(1) - 65) * 10 + +l[3] + (l.charCodeAt(5) - 65 + 0.5) / 24, -180 + (l.charCodeAt(0) - 65) * 20 + +l[2] * 2 + (l.charCodeAt(4) - 65 + 0.5) / 12];
const real = new Set(Object.entries(FIX).filter(([k, v]) => k === v).map(([k]) => k));     // confirmed by hand as real
// stations really worked (log of IC8TEM): they exist, and their locator is the one copied in the QSO
let LOG = {}; try { LOG = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log_calls.json'), 'utf8')); } catch (e) {}
let fromLog = 0, locFromLog = 0;
for (const [c, l] of Object.entries(LOG)) { if (c.startsWith('_') || !CALL.test(c) || !LOC.test(l)) continue; real.add(c);
  if (!map.has(c)) fromLog++; else if (map.get(c) !== l) locFromLog++; map.set(c, l); }
// stations worked on 432 MHz: they exist; their locator counts after the one of the 144 log
let LOG432 = {}; try { LOG432 = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log432_calls.json'), 'utf8')); } catch (e) {}
let from432 = 0, loc432 = 0;
for (const [c, l] of Object.entries(LOG432)) { if (c.startsWith('_') || !CALL.test(c)) continue; real.add(c);
  if (LOG[c] || !LOC.test(l) || c.includes('/') && !/\/P$/.test(c) || FIX[c] !== undefined && FIX[c] !== c) continue;
  if (!map.has(c)) from432++; else if (map.get(c) !== l) loc432++; map.set(c, l); }
// stations worked on 50 MHz: they exist; their locator only where 144 gave none, new stations only in Europe
let LOG50 = {}; try { LOG50 = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log50_calls.json'), 'utf8')); } catch (e) {}
let from50 = 0;
for (const [c, l] of Object.entries(LOG50)) { if (c.startsWith('_') || !CALL.test(c)) continue; real.add(c);
  if (map.has(c) || !LOC.test(l) || !/^[IJKL][MNOP]/.test(l) || c.includes('/') && !/\/P$/.test(c)) continue;
  if (FIX[c] !== undefined && FIX[c] !== c) continue; map.set(c, l); from50++; }
// 1) locator far from the country of the prefix
const FIELDS = [
  [/^I[A-Z]?[0-9]/, ['JN', 'JM', 'IN', 'IM', 'KN', 'KM']], [/^(D[A-R])[0-9]/, ['JO', 'JN']], [/^O[KL][0-9]/, ['JO', 'JN']],
  [/^OE[0-9]/, ['JN']], [/^S5[0-9]/, ['JN']], [/^9A[0-9]/, ['JN', 'JM']], [/^HA[0-9]|^HG[0-9]/, ['JN', 'KN']],
  [/^S[NOPQR][0-9]/, ['JO', 'KO']], [/^F[0-9]|^T[MVOK][0-9]/, ['IN', 'JN', 'JO']], [/^(G|M|2E)[0-9A-Z]?[0-9]/, ['IO', 'JO']],
  [/^E[A-H][0-9]/, ['IN', 'IM', 'JN', 'JM', 'IL']], [/^O[NOPQRST][0-9]/, ['JO']], [/^P[A-I][0-9]/, ['JO']],
  [/^HB[09]/, ['JN']], [/^O[M][0-9]/, ['JN', 'KN']], [/^Y[TU][0-9]/, ['KN', 'JN']], [/^LZ[0-9]/, ['KN']],
  [/^Y[O-R][0-9]/, ['KN']], [/^S[VXZ][0-9]/, ['KM', 'KN', 'JM']], [/^OZ[0-9]|^5[PQ][0-9]/, ['JO']], [/^S[A-M][0-9]/, ['JO', 'JP', 'KP']],
  [/^E7[0-9]|^T9[0-9]/, ['JN']], [/^Z3[0-9]/, ['KN']], [/^9H[0-9]/, ['JM']], [/^E2[0-9]/, ['NJ', 'NK', 'OJ', 'OK', 'OL']], [/^T7[0-9]/, ['JN']],
];
let far = 0;
for (const [c, l] of [...map]) { const f = FIELDS.find(([re]) => re.test(c)); if (f && !c.includes('/') && !real.has(c) && !f[1].includes(l.slice(0, 2))) { map.delete(c); far++; } }
// 2) a call seen once, one character away from a call seen more often in the same locator (IZ3VTO / IZ3VTH): probably a typo
const cnt = new Map(), locs = new Map();
for (let [c, l] of rows) { if (!c || !l) continue; if (FIX[c] && FIX[c] !== c && !c.startsWith('_')) c = FIX[c]; cnt.set(c, (cnt.get(c) || 0) + 1); if (!locs.has(c)) locs.set(c, new Set()); locs.get(c).add(l); }
const del = new Map();
for (const c of map.keys()) if (!c.includes('/')) for (let i = 0; i < c.length; i++) { const k = c.slice(0, i) + '_' + c.slice(i + 1); if (!del.has(k)) del.set(k, []); del.get(k).push(c); }
let clones = 0;
for (const list of del.values()) if (list.length > 1) for (const a of list) for (const b of list) {
  if (a === b || !map.has(a) || real.has(a) || (cnt.get(a) || 0) !== 1 || (cnt.get(b) || 0) < 2) continue;
  const sa = /\d([A-Z]+)$/.exec(a), sb = /\d([A-Z]+)$/.exec(b); if (sa && sb && sa[0] === sb[0] && !(/^I/.test(a) && /^I/.test(b))) continue;   // only the prefix differs
  if (![...(locs.get(b) || [])].includes(map.get(a))) continue;                                        // same locator only
  map.delete(a); clones++;
}
// 2b) I0-I8 and IK0-IK8 are the same kind of licence: the same suffix in the same zone is one station; keep the real one, else the more frequent
let ikTwins = 0;
for (const c of [...map.keys()]) { const x = /^I([0-8])([A-Z]{2,3})$/.exec(c); if (!x) continue; const k = 'IK' + x[1] + x[2]; if (!map.has(c) || !map.has(k)) continue;
  const rc = real.has(c), rk = real.has(k), nc = cnt.get(c) || 0, nk = cnt.get(k) || 0;
  if (rc && rk) continue;
  if (rc || (!rk && nc > nk)) { map.delete(k); ikTwins++; } else if (rk || nk > nc) { map.delete(c); ikTwins++; } }   // same count and no log: both kept
// 3) X/P from the home locator duplicates X; prefixes that do not exist (UK novices are 2E0 2W0 2M0 2I0 2D0 2J0 2U0; E0 is not allocated)
let portDup = 0, noPfx = 0;
for (const [c, l] of [...map]) {
  if (c.endsWith('/P') && map.get(c.slice(0, -2)) === l && !real.has(c)) { map.delete(c); portDup++; continue; }
  if (/^(2[^EWMIDJU0-9]\d|E0)/.test(c.replace(/^[A-Z0-9]{1,4}\//, '')) && !real.has(c)) { map.delete(c); noPfx++; }
}
console.log('from my log: new', fromLog, 'locator corrected', locFromLog);
console.log('from my 432 MHz log: new', from432, 'locator corrected', loc432);
console.log('from my 50 MHz log: new', from50);
console.log('slimmed: far from country', far, 'probable typos', clones, '/P at home', portDup, 'prefix that does not exist', noPfx, 'I/IK twins', ikTwins);
for (const [c, l] of Object.entries(FIX._loc || {})) map.set(c, l);   // locators confirmed by hand
const out = [...map.entries()];
fs.mkdirSync(path.join(__dirname, '../app/web/data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../app/web/data/stations.json'), JSON.stringify(out));
console.log('stations', out.length, 'discarded', bad, 'corrected', fixed);
