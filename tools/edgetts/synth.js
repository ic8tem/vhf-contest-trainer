// Edge neural voices -> WAV files for build_clips.js
// usage: node synth.js <jobs.json> <VoiceShortName> <locale> <ratePercent>
// jobs.json: [{ "text": "...", "output_file": "C:\\...\\X.wav" }, ...]
const fs = require('fs');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const { MPEGDecoder } = require('mpg123-decoder');

const [jobsFile, voice, locale, rate] = process.argv.slice(2);
const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));

function writeWav(path, x, sr) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(path, b);
}

async function synthOnce(tts, text) {
  const { audioStream } = tts.toStream(text, { rate: rate + '%' });
  const parts = [];
  await new Promise((ok, ko) => { audioStream.on('data', d => parts.push(d)); audioStream.on('end', ok); audioStream.on('error', ko); });
  return Buffer.concat(parts);
}

(async () => {
  const dec = new MPEGDecoder(); await dec.ready;
  let tts = null;
  const connect = async () => { tts = new MsEdgeTTS(); await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { voiceLocale: locale }); };
  await connect();
  let done = 0;
  for (const j of jobs) {
    if (fs.existsSync(j.output_file)) { done++; continue; }          // resume after a failure
    // the service sometimes drops a request: retry with a fresh connection
    for (let attempt = 1; ; attempt++) {
      try {
        const mp3 = await synthOnce(tts, j.text);
        if (mp3.length < 500) throw new Error('empty audio');
        await dec.reset();
        const { channelData, sampleRate } = dec.decode(new Uint8Array(mp3));
        writeWav(j.output_file, channelData[0], sampleRate);
        break;
      } catch (e) {
        if (attempt >= 5) throw new Error(j.text + ': ' + e.message);
        await new Promise(r => setTimeout(r, 1500 * attempt));
        try { tts.close(); } catch (_) {}
        await connect();
      }
    }
    if (++done % 50 === 0) console.log(voice, done + '/' + jobs.length);
  }
  try { tts.close(); } catch (_) {}
  dec.free();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
