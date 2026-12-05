const { MsEdgeTTS } = require('msedge-tts');
(async () => {
  const tts = new MsEdgeTTS();
  const v = await tts.getVoices();
  console.log(v.filter(x => (x.Locale.startsWith('it-') || /Multilingual/.test(x.ShortName))).map(x => x.ShortName + ' ' + x.Gender).join('\n'));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
