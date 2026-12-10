await window.__gb3ds.multiplayer.join('CODE'); await new Promise(r=>setTimeout(r,3000));
const m = window.__gb3ds.multiplayer;
return { code: m.code, members: m.members, stats: m.stats, status: document.getElementById('mp-status').textContent };
