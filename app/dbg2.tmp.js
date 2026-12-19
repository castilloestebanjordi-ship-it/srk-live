const { EnduranceEngine } = require('./src/core/endurance');
const { simulateEndurance, feedEngine } = require('./src/core/endsim');
for (const seed of [1,2,3,4]) {
const sim = simulateEndurance({ seed, cols:3 });
const E = new EnduranceEngine({ nKarts: 20, cols: 3, rows: 2, stops: 5 });
feedEngine(E, sim);
const truth=[]; const cnt={};
for(const e of E.events) if(e.type==='swap'){ const tm=sim.teams.find(t=>t.id===e.team); cnt[e.team]=(cnt[e.team]||0); truth.push(tm.draws[cnt[e.team]++]); }
const fit=E.fit(), tau2=Math.pow(E.o.kartSd*fit.scale,2);
const llT=E._ll(E._sim(truth),fit,tau2);
E._search(20,6);
const lls=E.P.map(p=>E._ll(p,fit,tau2));
const agree=E.P.map(p=>p.draws.filter((d,i)=>d===truth[i]).length/truth.length);
console.log(seed,'LL verdad',llT.toFixed(1),'LL encontradas max',Math.max(...lls).toFixed(1),'acierto columnas',Math.max(...agree).toFixed(2));
}
