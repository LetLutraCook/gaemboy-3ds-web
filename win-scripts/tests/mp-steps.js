// Game steps in 10 s, from the step numbers in NSMB2's outgoing packets; a repeated step = a frozen frame.
const P=(window.__mpWs?WebSocket:RTCDataChannel).prototype, cur=P.send, rows=[]; const F=()=>parseInt(document.getElementById('s-frames').textContent);
P.send=function(x){const b=new Uint8Array(x.buffer??x); if(b[0]===2&&b[1]===1&&b.length>300){const at=b[58]===4?85:81; rows.push([performance.now(),b[at]|b[at+1]<<8]);} return cur.call(this,x)};
const hold0=window.__gb3ds.multiplayer.stats.holds, f0=F(), t0=performance.now(); await new Promise(r=>setTimeout(r,10000)); P.send=cur;
let same=0,runs=0,prev=0,long=0,lt=rows[0][0]; const dt=[]; for(let i=1;i<rows.length;i++){const z=rows[i][1]===rows[i-1][1]; if(z){same++; if(!prev)runs++;} else {dt.push(rows[i][0]-lt); lt=rows[i][0];} prev=z;}
dt.sort((a,b)=>a-b); const s=(performance.now()-t0)/1000;
return `emulated ${((F()-f0)/s).toFixed(1)} fps, game steps ${(dt.length/s).toFixed(1)}/s, freezes ${runs} (${same} frames), step time p50 ${dt[dt.length>>1].toFixed(1)} p95 ${dt[Math.floor(dt.length*.95)].toFixed(1)} max ${dt.at(-1).toFixed(1)} ms`;
