// Records every picture the page shows, as thumbnails with the emulated frame number.
const W=80,H=96,COLS=24,ROWS=160; const src=document.getElementById('screen');
const c=new OffscreenCanvas(W*COLS,H*ROWS), x=c.getContext('2d'); const meta=[]; let last=-1;
window.__cap={c,meta,on:true};
const g=window.__gb3ds; const t=()=>document.getElementById('s-frames').textContent;
const step=()=>{ if(!window.__cap.on) return; requestAnimationFrame(step);
  const n=g.frame(); if(n===last) return; last=n;
  const i=meta.length%(COLS*ROWS); x.drawImage(src,(i%COLS)*W,Math.floor(i/COLS)*H,W,H); meta.push(n); };
step(); return 'capturing '+!!g.loopStats;
