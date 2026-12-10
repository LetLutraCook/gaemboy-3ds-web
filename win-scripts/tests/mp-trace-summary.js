const t=window.__tr, r=[]; let p={};
for(const x of t){const k=x[1]+x[2]; if(p[k]&&x[0]-p[k][0]>400) r.push(`${x[1]}${x[2]} gap ${x[0]-p[k][0]} ms at ${p[k][0]}, own frames ${p[k][4]}-${x[4]}`); p[k]=x;}
return {gaps:r.slice(-25), last:t.slice(-5).map(String), mp:window.__gb3ds.multiplayer.stats, firstDeauth:t.filter(x=>x[2]>=3).map(String).slice(-6)}
