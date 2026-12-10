// Test only: delay DELAY ms plus up to JITTER ms, kept in order, for everything this page sends.
window.__mpReal ??= [WebSocket.prototype.send, RTCDataChannel.prototype.send];
const d=DELAY, j=JITTER; [WebSocket,RTCDataChannel].forEach((c,i)=>{const real=window.__mpReal[i]; let last=0; const q=[];
 const mc=new MessageChannel(); let on=false; mc.port1.onmessage=()=>{const n=performance.now(); while(q.length&&q[0][0]<=n){const [,t,x]=q.shift(); try{real.call(t,x)}catch{}} if(q.length) setTimeout(()=>mc.port2.postMessage(0),Math.max(0,q[0][0]-n-3)); else on=false;};
 c.prototype.send=(d||j)?function(x){const at=Math.max(last,performance.now()+d+Math.random()*j); last=at; q.push([at,this,x]); if(!on){on=true;mc.port2.postMessage(0);}}:real;}); return 1
