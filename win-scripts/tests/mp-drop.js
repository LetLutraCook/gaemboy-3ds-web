// Test only: loses 3 % of what this page sends over the quick channel and delays it by 15 to 25 ms.
const P=RTCDataChannel.prototype, s=P.send; let last=0; window.__sent={n:0,lost:0,bytes:0,quick:0,max:0};
P.send=function(d){const w=window.__sent;w.n++;w.bytes+=d.byteLength;w.max=Math.max(w.max,d.byteLength);if(this.label!=='quick')return s.call(this,d);w.quick++;if(Math.random()<.03){w.lost++;return}
setTimeout(()=>{try{s.call(this,d)}catch{}},15+Math.random()*10)}; return 1
