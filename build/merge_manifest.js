// After building voices in parallel: put every voice's clip table into app/web/voices/index.json
const fs = require('fs'), path = require('path');
const TMP = path.join(__dirname, 'tmp'), P = path.join(__dirname, '../app/web/voices/index.json');
const m = JSON.parse(fs.readFileSync(P, 'utf8'));
for (const f of fs.readdirSync(TMP).filter(f => f.endsWith('.manifest.json'))) m.voices[f.replace('.manifest.json', '')] = JSON.parse(fs.readFileSync(path.join(TMP, f), 'utf8'));
fs.writeFileSync(P, JSON.stringify(m));
console.log(Object.keys(m.voices).join(' '));
