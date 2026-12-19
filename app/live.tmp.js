const zlib=require('zlib'),fs=require('fs');
const { EnduranceController } = require('./src/core/enduranceLive');
const f=process.argv[2];
const lines=zlib.gunzipSync(fs.readFileSync(f)).toString().split('\n').filter(Boolean);
const C=new EnduranceController({ myTeams:['32'], rivals:['27','46'], engine:{ nKarts: 0, cols:3, rows:1 } });
let last=0; for(const l of lines){ const [ts,m]=JSON.parse(l); C.feed(m,ts); last=ts; }
const E=C.engine;
console.log('sesiones', C.sessions.map(s=>s.kind+':'+s.label));
console.log('equipos', Object.keys(E.teams).length, 'stints', E.stints.length, 'paradas', Object.values(E.teams).reduce((a,t)=>a+t.stops,0));
const v=C.view(last);
if(v.started){
console.log(v.teams.map(t=>`${t.id} ${t.name.slice(0,18)} pit:${t.inPit} stops:${t.stops} eff:${t.eff.toFixed(2)} ${t.cat} stint:${Math.round(t.stintSec/60)}m`).join('\n'));
console.log('box', JSON.stringify(v.box.map(c=>c.map(s=>s.eff.toFixed(2)+s.cat[0]))), 'pista',JSON.stringify(v.onTrack),'consejo',JSON.stringify(v.advice));
console.log('eq', JSON.stringify(v.equalizer), 'coste', v.stopCost);
const drivers=new Set(); for(const s of E.stints) for(const l of s.laps) drivers.add(l.driver); console.log('pilotos', [...drivers].slice(0,8));
} else console.log('practica', v.practice.slice(0,5));
