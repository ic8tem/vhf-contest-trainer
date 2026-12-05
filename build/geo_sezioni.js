// Coordinates of every ARI section's town (OpenStreetMap Nominatim, 1 request per second),
// checked against the province capital; writes app/web/data/sezioni_geo.js
const fs = require('fs'), path = require('path');
const SEZ = require('../app/web/data/sezioni.js');
const PROV = require('../app/web/data/province.js');      // [sigla, name, lat, lon]
// sections named after an area: the town where they are
const TOWN = { A09: 'Vasto', K06: 'Locri', C14: 'Sorrento', R02: 'Civitavecchia', R04: 'Formia', R21: 'Isola del Liri', G02: 'Albenga',
  L24: 'San Donato Milanese', L30: 'Breno', F30: 'Viareggio', F31: 'Arezzo', W13: 'Mestre' };
// positions given by the operator (locator of the section)
const FIX = { R21: [41.5208, 13.2917] /* Valle del Liri, Giuliano di Roma, JN61PM */, R04: [41.2708, 13.625] /* Basso Lazio, JN61TG */, C14: [40.6458, 14.375] /* Penisola Sorrentina, JN70EP */, R02: [41.9792, 12.125] /* Alto Lazio, JN61BX */, S02: [39.9314, 9.6569] /* Tortolì */, S04: [39.1667, 8.5222] /* Carbonia */ };
const OUT = path.join(__dirname, '../app/web/data/sezioni_geo.js');
const old = fs.existsSync(path.join(__dirname, 'tmp/sez_geo.json')) ? JSON.parse(fs.readFileSync(path.join(__dirname, 'tmp/sez_geo.json'), 'utf8')) : {};
const km = (a, b, c, d) => { const R = Math.PI / 180, x = (d - b) * R * Math.cos((a + c) / 2 * R), y = (c - a) * R; return 6371 * Math.hypot(x, y); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const geo = { ...old }, bad = [];
  for (const [code, name, prov] of SEZ) {
    const pr = PROV.find(p => p[0] === prov);
    if (!geo[code]) {
      const town = (TOWN[code] || name).replace(/\bS\.\s*/g, 'San ');
      const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=it&q=' + encodeURIComponent(town + (pr ? ', ' + pr[1] : '') + ', Italia');
      let r = [];
      try { r = await (await fetch(url, { headers: { 'User-Agent': 'VHFContestTrainer-build/1.0' } })).json(); } catch (e) { console.log('ERR', code, e.message); }
      await sleep(1100);
      const best = r.map(x => [+x.lat, +x.lon]).find(([la, lo]) => !pr || km(la, lo, pr[2], pr[3]) < 90);
      if (best) geo[code] = best.map(v => Math.round(v * 1e4) / 1e4);
      else { bad.push(code + ' ' + name + ' ' + prov); if (pr) geo[code] = [pr[2], pr[3]]; }
      fs.mkdirSync(path.join(__dirname, 'tmp'), { recursive: true });
      try { fs.writeFileSync(path.join(__dirname, 'tmp/sez_geo.json'), JSON.stringify(geo)); } catch (e) {}   // file sometimes locked by Windows
    }
  }
  Object.assign(geo, FIX);
  fs.writeFileSync(OUT, '// ARI sections: [lat, lon] of the town where each section is (OpenStreetMap)\nconst SEZ_GEO = ' + JSON.stringify(geo) + ';\nif (typeof module !== \'undefined\') module.exports = SEZ_GEO;\n');
  console.log('done', Object.keys(geo).length, 'not found (province capital used):', bad.join(' | ') || 'none');
})();
