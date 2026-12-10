const P=RTCDataChannel.prototype, cur=P.send; let ch=null; const rows=[]; const t0=performance.now(); const hex=(b)=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
const rec=(d,x)=>{const b=new Uint8Array(x.buffer??x); if(b[0]===2&&b[1]===1) rows.push([Math.round(performance.now()-t0),d,hex(b)]);}; const h=(e)=>rec('<',e.data);
P.send=function(x){rec('>',x); if(!ch){ch=this;ch.addEventListener('message',h);} return cur.call(this,x)};
await new Promise(r=>setTimeout(r,2500)); P.send=cur; ch?.removeEventListener('message',h); return rows.map(r=>r.join(' ')).join('\n');
