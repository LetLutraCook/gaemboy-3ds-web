await window.__gb3ds.multiplayer.create(); await new Promise(r=>setTimeout(r,500));
return { code: window.__gb3ds.multiplayer.code, status: document.getElementById('mp-status').textContent };
