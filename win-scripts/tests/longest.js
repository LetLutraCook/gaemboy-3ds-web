// Longest time without a new emulated frame since the previous call.
const g=window.__gb3ds; const r=window.__lg?{longestPauseMs:Math.round(window.__lg.max),frame:g.frame(),speedFrames:g.frame()-window.__lg.f0,secs:Math.round((performance.now()-window.__lg.t0)/1000)}:0;
if(!window.__lg)setInterval(()=>{const L=window.__lg,f=g.frame(),n=performance.now();if(f!==L.f){L.f=f;L.t=n}else L.max=Math.max(L.max,n-L.t)},10);
const n=performance.now();window.__lg={max:0,f:g.frame(),t:n,f0:g.frame(),t0:n};return r;
