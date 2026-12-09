const lines = (document.getElementById('log')?.textContent || '').split(String.fromCharCode(10));
let total = 0, n = 0, max = 0;
for (const l of lines) { const m = /chiamata lenta: .* (\d+)ms/.exec(l); if (m) { const v = +m[1]; total += v; n++; if (v > max) max = v; } }
return { slowCalls: n, totalMs: total, maxMs: max, watchdog: lines.filter(l => l.includes('nessun frame')).length };
