const zlib=require('zlib'),fs=require('fs');
const { EnduranceController } = require('./src/core/enduranceLive');
const lines=zlib.gunzipSync(fs.readFileSync(process.argv[2])).toString().split('\n').filter(Boolean);
const C=new EnduranceController({});
for(const l of lines){ const [ts,m]=JSON.parse(l); C.feed(m,ts); }
for(const k of C.practice.order){ const s=C.practice.sessions[k]; console.log(k, s.laps.length, s.excluded); }
const f=C.practice.fit(); console.log(Object.keys(f), (f.karts||[]).slice(0,3));
const s=C.practice.sessions[C.practice.order[0]]; console.log(s.laps.slice(0,5), C.practice.observations().length);
const ts=s.laps.map(l=>l.t).sort((a,b)=>a-b); console.log(ts.join(' '));
