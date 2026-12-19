const { EnduranceEngine } = require('./src/core/endurance');
const { simulateEndurance, feedEngine } = require('./src/core/endsim');
const sim = simulateEndurance({ seed:1, cols:3 });
const E = new EnduranceEngine({ nKarts: 20, cols: 3, rows: 2, stops: 5 });
feedEngine(E, sim);
const truth=[]; const cnt={};
for(const e of E.events) if(e.type==='swap'){ const tm=sim.teams.find(t=>t.id===e.team); cnt[e.team]=(cnt[e.team]||0); truth.push(tm.draws[cnt[e.team]++]); }
const st=E._sim(truth);
let ok=0; for(const t of sim.teams) if(st.kartOf[t.id]===t.kart) ok++;
console.log('karts bien',ok,'/',sim.teams.length, JSON.stringify(st.queues), JSON.stringify(sim.queues));
// order of events in sim vs engine: pitIn timing
const ins=sim.ev.filter(e=>e.type==='pitIn').map(e=>e.team).join(','); const sw=E.events.filter(e=>e.type==='swap').map(e=>e.team).join(',');
console.log(ins===sw);
console.log('swaps', E.events.filter(e=>e.type==='swap').length, 'sim draws', sim.teams.reduce((a,t)=>a+t.draws.length,0));
// replay sim box manually in engine order
const C=3, N=20, T=15; const q=Array.from({length:C},()=>[]); for(let k=T,j=0;k<N;k++,j++) q[j%C].push(k);
const ko={}; sim.teams.forEach((t,i)=>ko[t.id]=i); const c2={};
for(const e of sim.ev) if(e.type==='pitIn'){ const tm=sim.teams.find(t=>t.id===e.team); c2[e.team]=(c2[e.team]||0); const j=tm.draws[c2[e.team]++]; const out=q[j].shift(); q[j].push(ko[e.team]); ko[e.team]=out; }
console.log(JSON.stringify(q), sim.teams.filter(t=>ko[t.id]===t.kart).length);
