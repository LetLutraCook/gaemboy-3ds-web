const g = window.__gb3ds; const h = g.perfHistory.slice(-25); const n = {}, ms = {}; let ticks = 0;
for (const p of h) { ticks += p.ticks; for (const k in p.glByName || {}) n[k] = (n[k] || 0) + p.glByName[k]; for (const k in p.glMsByName || {}) ms[k] = (ms[k] || 0) + p.glMsByName[k]; }
const top = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, c]) => `${k} ${(c / ticks).toFixed(1)}`).join(', ');
const total = Object.values(n).reduce((a, b) => a + b, 0) / ticks, t = Object.values(ms).reduce((a, b) => a + b, 0) / ticks;
return [`per frame: ${total.toFixed(0)} GL calls, ${t.toFixed(2)} ms`, top,
  ...g.logHistory.filter((l) => /frame-split/.test(l)).slice(-5).map((l) => l.replace(/ \| draws.*/, '')),
  ...g.logHistory.filter((l) => !/draw-mix/.test(l) && /gl-queue|INVALID|WebGL|abort/i.test(l)).slice(-6)].join('\n');
