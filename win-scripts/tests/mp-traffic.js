const P=RTCDataChannel.prototype, s=P.send, rows=[]; P.send=function(d){rows.push([performance.now(),new Uint8Array(d.slice?d.slice(0):d)]);return s.call(this,d)};
await new Promise(r=>setTimeout(r,4000)); P.send=s;
const z=async(b)=>{const c=new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'));return (await new Response(c).arrayBuffer()).byteLength};
const g=rows.filter(r=>r[1][0]===2&&r[1][1]===1&&r[1].length>300), k={}; for(const r of rows){const n=r[1][0]+'/'+r[1][1]+'/'+r[1].length;k[n]=(k[n]||0)+1}
const x=[]; for(let i=1;i<Math.min(g.length,60);i++){const a=g[i-1][1],b=g[i][1];let n=0;for(let j=0;j<b.length;j++)n+=a[j]!==b[j];x.push(n)}
return {perSec:rows.length/4,kinds:k,zeros:g[5]&&[...g[5][1]].filter(v=>!v).length,deflate:g[5]&&await z(g[5][1]),changed:x.slice(0,20).join(' ')}
