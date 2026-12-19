const { EnduranceEngine } = require('./src/core/endurance');
const { simulateEndurance, feedEngine } = require('./src/core/endsim');
function corr(a,b){const n=a.length,ma=a.reduce((x,y)=>x+y)/n,mb=b.reduce((x,y)=>x+y)/n;let s=0,sa=0,sb=0;for(let i=0;i<n;i++){s+=(a[i]-ma)*(b[i]-mb);sa+=(a[i]-ma)**2;sb+=(b[i]-mb)**2;}return s/Math.sqrt(sa*sb);}
for (const frac of [0,0.3,0.6,1]) { const rs=[];
for (const seed of [1,2,3,4,5,6]) {
const sim = simulateEndurance({ seed, cols:3 });
const E = new EnduranceEngine({ nKarts: 20, cols: 3, rows: 2, stops: 5 });
feedEngine(E, sim);
const cnt={}; let i=0;
for(const e of E.events) if(e.type==='swap'){ const tm=sim.teams.find(t=>t.id===e.team); cnt[e.team]=(cnt[e.team]||0); const d=tm.draws[cnt[e.team]++]; if(((i++*7919)%100)/100<frac) E.manual.column.push({team:e.team,col:d,stopNo:e.stopNo}); }
E.chains=null; E._search(8,6);
const a=E.analyze(sim.end,'1');
const bE=[],bT=[]; a.box.forEach((col,j)=>col.forEach((s,r)=>{ if(sim.queues[j][r]!=null){bE.push(s.eff); bT.push(sim.q[sim.queues[j][r]]);} }));
const est=[],tru=[]; for(const t of a.teams){est.push(t.eff);tru.push(sim.q[sim.teams.find(x=>x.id===t.id).kart]);}
rs.push([corr(est,tru),corr(bE,bT)]);
}
const m=k=>(rs.reduce((x,r)=>x+r[k],0)/rs.length).toFixed(2);
console.log('columnas conocidas',frac,'pista',m(0),'box',m(1));
}
