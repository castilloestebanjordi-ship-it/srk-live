const { EnduranceEngine } = require('./src/core/endurance');
const { simulateEndurance, feedEngine } = require('./src/core/endsim');
function corr(a,b){const n=a.length,ma=a.reduce((x,y)=>x+y)/n,mb=b.reduce((x,y)=>x+y)/n;let s=0,sa=0,sb=0;for(let i=0;i<n;i++){s+=(a[i]-ma)*(b[i]-mb);sa+=(a[i]-ma)**2;sb+=(b[i]-mb)**2;}return s/Math.sqrt(sa*sb);}
for (const seed of [1,2,3,4]) for (const C of [1,3]) for (const P of [400]) {
const sim = simulateEndurance({ seed, cols: C });
const E = new EnduranceEngine({ nKarts: 20, cols: C, rows: Math.ceil(5/C), stops: 5, particles: P });
feedEngine(E, sim); const t1=Date.now(); E._search(10,6); const ms=Date.now()-t1;
const f=E.fit();
// verdad por stint
const sk=[]; const se=[];
for (const s of E.stints){ const l=sim.ev.find(e=>e.type==='lap'&&e.team===s.team&&e.ts>=s.start&&(!s.end||e.ts<=s.end)); if(l&&f.stint[s.i]){sk.push(sim.q[l.kart]); se.push(f.stint[s.i].eff);} }
const a=E.analyze(sim.end,'1');
const est=[],tru=[],last=[];
for(const t of a.teams){est.push(t.eff);tru.push(sim.q[sim.teams.find(x=>x.id===t.id).kart]); const s=E.stints[E.teams[t.id].stint]; last.push(f.stint[s.i]?f.stint[s.i].eff:0);}
const bE=[],bT=[]; a.box.forEach((col,j)=>col.forEach((s,r)=>{ if(sim.queues[j][r]!=null){bE.push(s.eff); bT.push(sim.q[sim.queues[j][r]]);} }));
// box naive: kart dejado por el último equipo que entró en cada columna -> imposible sin saber columna; ref = 0
console.log('cols',C,seed,'stint-vs-verdad',corr(se,sk).toFixed(2),'pista',corr(est,tru).toFixed(2),'pista(stint actual)',corr(last,tru).toFixed(2),'box',corr(bE,bT).toFixed(2), 'ms',ms);
}
