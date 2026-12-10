const o = {}; document.querySelectorAll('[id^="s-"]').forEach((e) => { o[e.id] = e.textContent; }); return o;
