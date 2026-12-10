const k=window.__cap; k.on=false; const b=await k.c.convertToBlob({type:'image/jpeg',quality:0.85});
const a=new Uint8Array(await b.arrayBuffer()); let s=''; for(let i=0;i<a.length;i+=8192) s+=String.fromCharCode(...a.subarray(i,i+8192));
return {n:k.meta.length,first:k.meta.slice(0,3),img:btoa(s),log:window.__gb3ds.logHistory.filter(l=>/\[hold\]/.test(l))};
