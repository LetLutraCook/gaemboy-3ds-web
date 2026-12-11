// Messages waiting inside the browser (bufferedAmount after a send), and size and time between sends.
const P=RTCDataChannel.prototype, s=P.send, b=[], z=[]; P.send=function(d){const r=s.call(this,d); b.push(this.bufferedAmount); z.push(d.byteLength); return r};
const t0=performance.now(); let wait=0, busy=0; const ch=[]; await new Promise(r=>setTimeout(r,10000)); P.send=s; const q=a=>{a=[...a].sort((x,y)=>x-y);return [.5,.9,.99,1].map(p=>a[Math.min(a.length-1,Math.floor(a.length*p))]).join(' ')};
return {perSec:b.length/10, buffered:q(b), nonzero:b.filter(x=>x>0).length, size:q(z), ping:window.__gb3ds.multiplayer.stats.ping}
