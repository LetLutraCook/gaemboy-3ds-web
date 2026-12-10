// Records the packets this page sends and receives (P2P), with the emulated frame counter.
if(!window.__tr){window.__tr=[];const P=(window.MPWS?WebSocket:RTCDataChannel).prototype,s=P.send;const F=()=>parseInt(document.getElementById('s-frames').textContent);
const rec=(dir,d)=>{const b=new Uint8Array(d.buffer??d);if(b[0]!==2)return;window.__tr.push([Math.round(performance.now()+performance.timeOrigin)%10000000,dir,b[1],b.length,F(),b[1]===0?[...b.subarray(15,39)].map(x=>x.toString(16).padStart(2,'0')).join(''):''])};
P.send=function(d){rec('>',d);if(!this.__h){this.__h=1;this.addEventListener('message',e=>rec('<',e.data));}return s.call(this,d)};}
window.__tr.length=0; return 1
