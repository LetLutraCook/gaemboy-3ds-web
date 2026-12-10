const t=i=>parseFloat(document.getElementById(i).textContent); const a=window.__gb3ds.frames.slice(-480).filter(f=>f.status===2); const f=a.map(x=>x.fps), m=a.map(x=>x.avgMs).sort((x,y)=>x-y);
return {samples:f.length,below55:f.filter(x=>x<55).length,min:Math.min(...f).toFixed(1),msP50:m[m.length>>1].toFixed(2),msP95:m[Math.floor(m.length*.95)].toFixed(2)};
