// Over 10 s (any game): emulated frames per second, displayed frames that came late (gaps between frames over 25/50/100 ms)
// and the longest gap, from the worker's per-second records; and how often the page paused the game for another player.
const g=window.__gb3ds, n0=g.perfHistory.length, h0=g.multiplayer.stats.holds, f0=g.frames.at(-1); await new Promise(r=>setTimeout(r,10000));
const recs=g.perfHistory.slice(n0).filter(r=>r.type==='perf'), f1=g.frames.at(-1); const sum=[0,0,0,0,0]; let max=0;
for(const r of recs){ r.gaps.forEach((v,i)=>sum[i]+=v); for(const s of r.slow) max=Math.max(max, parseFloat(s)); }
const over=(i)=>sum.slice(i).reduce((a,b)=>a+b,0);
return `emulated ${((f1.frames-f0.frames)/(f1.t-f0.t)).toFixed(1)} fps, frames late by >25 ms ${over(0)}, >50 ms ${over(1)}, >100 ms ${over(2)}, longest gap ${max ? max.toFixed(0) : '<25'} ms, paused for others ${g.multiplayer.stats.holds-h0}`;
