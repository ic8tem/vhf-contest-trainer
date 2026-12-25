// Synthesizes every token for every voice and speed with Piper, trims silence,
// downsamples to 8 kHz (plenty for a 2.8 kHz SSB channel) and packs one .bin per voice.
// usage: node build/build_clips.js [voiceId ...]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const D = require('../dsp');
const { lex, lexAcc, voices, speeds } = require('./lexicon');

const ROOT = path.resolve(__dirname, '..');
const PIPER = process.env.PIPER || path.join(ROOT, 'tools/piper/piper.exe');   // PIPER=build/piper_linux.py on Linux
const VOICES = path.join(ROOT, 'tools/voices');
const TMP = path.join(ROOT, 'build/tmp');
const OUT = path.join(ROOT, 'app/web/voices');
const SR_OUT = 8000;
fs.mkdirSync(OUT, { recursive: true });

const only = process.argv.slice(2);
const manifestPath = path.join(OUT, 'index.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { sr: SR_OUT, voices: {} };

function trim(x, sr) {
  let mx = 0; for (const v of x) mx = Math.max(mx, Math.abs(v));
  const thr = 0.015 * mx, pad = Math.floor(sr * 0.02);
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < thr) a++;
  while (b > a && Math.abs(x[b]) < thr) b--;
  return x.subarray(Math.max(0, a - pad), Math.min(x.length, b + pad));
}
function to8k(x, sr) {
  let y = D.chain(x, 'lp', 3600, sr, 4);
  y = D.resample(y, sr / SR_OUT);
  // short fades to avoid clicks when concatenating
  const f = Math.floor(SR_OUT * 0.008);
  for (let i = 0; i < f && i < y.length; i++) { y[i] *= i / f; y[y.length - 1 - i] *= i / f; }
  return y;
}

for (const v of voices) {
  if (only.length && !only.includes(v.id)) continue;
  const model = path.join(VOICES, v.model + '.onnx');
  if (!v.engine && !fs.existsSync(model)) { console.log('skip (missing model)', v.id); continue; }
  // native tokens + (for non-English voices) the English ICAO set with the native accent
  const sets = [['', lex[v.lang]]];
  if (v.lang !== 'en') sets.push(['en:', lexAcc[v.lang]]);
  const chunks = []; let offset = 0; const clips = {};
  for (const [sp, ls] of Object.entries(speeds)) {
    const dir = path.join(TMP, v.id, sp); fs.mkdirSync(dir, { recursive: true });
    const lines = [];
    for (const [prefix, table] of sets) for (const [tok, text] of Object.entries(table))
      lines.push(JSON.stringify({ text: text + '.', output_file: path.join(dir, (prefix ? 'en_' : '') + tok + '.wav') }));
    if (v.engine === 'winrt') {
      const jobs = path.join(dir, 'jobs.json');
      fs.writeFileSync(jobs, '[' + lines.join(',') + ']');
      execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'winrt_tts.ps1'), '-Jobs', jobs, '-Voice', v.model, '-Rate', String(1 / ls)], { stdio: 'inherit' });
    } else if (v.engine === 'edge') {
      // Edge neural voices (online): length scale -> speaking rate in percent
      const jobs = path.join(dir, 'jobs.json');
      fs.writeFileSync(jobs, '[' + lines.join(',') + ']');
      execFileSync('node', [path.join(ROOT, 'tools/edgetts/synth.js'), jobs, v.model, v.locale, String(Math.round((1 / ls - 1) * 100))], { stdio: 'inherit' });
    } else {
      const args = ['-m', model, '--json-input', '--length_scale', String(ls), '--sentence_silence', '0', '-q'];
      if (v.speaker !== undefined) args.push('--speaker', String(v.speaker));
      execFileSync(PIPER, args, { input: lines.join('\n') + '\n', stdio: ['pipe', 'ignore', 'inherit'] });
    }
    clips[sp] = {};
    for (const [prefix, table] of sets) for (const tok of Object.keys(table)) {
      const f = path.join(dir, (prefix ? 'en_' : '') + tok + '.wav');
      const { sr, x } = D.readWav(f);
      const y = to8k(trim(x, sr), sr);
      const pcm = Buffer.alloc(y.length * 2);
      for (let i = 0; i < y.length; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(y[i] * 32767))), i * 2);
      chunks.push(pcm); clips[sp][prefix + tok] = [offset, y.length]; offset += y.length;
    }
  }
  fs.writeFileSync(path.join(OUT, v.id + '.bin'), Buffer.concat(chunks));
  fs.writeFileSync(path.join(TMP, v.id + '.manifest.json'), JSON.stringify({ lang: v.lang, clips }));   // for merge_manifest.js after parallel builds
  const cur = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : manifest;
  cur.voices[v.id] = { lang: v.lang, clips }; Object.assign(manifest, cur);
  fs.writeFileSync(manifestPath, JSON.stringify(cur));
  console.log(v.id, (offset / SR_OUT).toFixed(0) + ' s of audio');
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest));
