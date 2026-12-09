const p = document.getElementById('status-pill'); return { show: p.classList.contains('show'), text: p.textContent.replace(/\s+/g,' ').trim(), audio: window.__gb3ds.audio };
