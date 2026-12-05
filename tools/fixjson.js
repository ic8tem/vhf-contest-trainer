// remove multi-codepoint phoneme keys unsupported by piper 2023.11 binary
const fs=require('fs');for(const f of process.argv.slice(2)){const j=JSON.parse(fs.readFileSync(f,'utf8'));let r=0;
for(const k of Object.keys(j.phoneme_id_map)) if([...k].length!==1){delete j.phoneme_id_map[k];r++}
if(r){fs.writeFileSync(f,JSON.stringify(j));console.log(f,'removed',r)}}
