document.getElementById('open-menu').click(); document.getElementById('multiplayer').open=true; document.getElementById('mp-nearby').click();
const m=window.__gb3ds.multiplayer,t0=performance.now(); while(!m.neighbours.length&&performance.now()-t0<25000)await new Promise(r=>setTimeout(r,100));
return {ms:Math.round(performance.now()-t0),neighbours:m.neighbours,status:document.getElementById('nearby-status').textContent,log:window.__gb3ds.logHistory.filter(l=>/nearby/.test(l))};
