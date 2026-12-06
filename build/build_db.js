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
for (let [c, l] of rows) {
  if (c && typeof FIX[c] === 'string' && !c.startsWith('_') && FIX[c] !== c) { c = FIX[c]; fixed++; }
  if (!c || !l || !CALL.test(c) || !LOC.test(l) || /^0/.test(c)) { bad++; continue; }
  if (c.includes('/') && !/\/P$/.test(c)) { bad++; continue; } // keep only /P suffix (common in VHF)
  // Italian prefixes that do not exist: IK9 / IZ9, and regional prefixes with another area digit (IT only 9, IS only 0, IN and IV only 3)
  if (/^I(K9|Z9|T[0-8]|S[1-9]|N[0-24-9]|V[0-24-9])/.test(c)) { bad++; continue; }
  // two area digits on an ordinary Italian call (I22NNZ, IK33LLS, IZ21BPN): a typo; special event prefixes (II, IO, IQ, IR, IY) may have them
  if (/^(I|I[KZWUNSTV])\d\d/.test(c)) { bad++; continue; }
  if (/^D0\d/.test(c)) { bad++; continue; }                     // D01ABA = DO1ABA with a zero
  map.set(c, l);
}
for (const [c, l] of Object.entries(FIX._loc || {})) map.set(c, l);   // locators confirmed by hand
const out = [...map.entries()];
fs.mkdirSync(path.join(__dirname, '../app/web/data'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../app/web/data/stations.json'), JSON.stringify(out));
console.log('stations', out.length, 'discarded', bad, 'corrected', fixed);
