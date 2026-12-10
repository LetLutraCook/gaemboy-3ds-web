// 10 s of game packets: arrival spacing, and which payload bytes behave like a step counter.
const P=RTCDataChannel.prototype; const rows=[]; const F=()=>parseInt(document.getElementById('s-frames').textContent);
const cur=P.send; let ch=null; const rec=(dir,d)=>{const b=new Uint8Array(d.buffer??d).slice(); if(b[0]===2&&b[1]===1) rows.push([performance.now(),dir,b]);};
const h=(e)=>rec('<',e.data);
P.send=function(d){rec('>',d); if(!ch){ch=this;this.addEventListener('message',h);} return cur.call(this,d)};
const hold0=window.__gb3ds.multiplayer.stats.holds; window.__gb3ds.resetHitch(); const f0=F();
await new Promise(r=>setTimeout(r,10000)); P.send=cur; ch?.removeEventListener('message',h);
const out={frames:F()-f0,holds:window.__gb3ds.multiplayer.stats.holds-hold0,gaps:window.__gb3ds.hitch.gaps,refresh:window.__gb3ds.refresh};
for(const dir of '><'){const r=rows.filter(x=>x[1]===dir); const dt=r.slice(1).map((x,i)=>x[0]-r[i][0]).sort((a,b)=>a-b);
 const n=Math.min(...r.map(x=>x[2].length)); const cand=[];
 for(let i=15;i<n;i++){let one=0,zero=0,other=0;for(let k=1;k<r.length;k++){const d=(r[k][2][i]-r[k-1][2][i])&255; d===1?one++:d===0?zero++:other++;} if(one>r.length*0.3&&other<r.length*0.1)cand.push(`${i}:+1 ${one} same ${zero} other ${other}`);}
 out[dir]={n:r.length,len:[...new Set(r.map(x=>x[2].length))],p50:dt[dt.length>>1]?.toFixed(1),p95:dt[Math.floor(dt.length*.95)]?.toFixed(1),max:dt.at(-1)?.toFixed(1),cand:cand.slice(0,12)};}
return out;
