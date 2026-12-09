const t0 = performance.now(); let n = 0; const d = [];
let last = t0;
await new Promise((ok) => { const f = (ts) => { n++; d.push(+(ts - last).toFixed(1)); last = ts; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); });
return { pageRafPerSec: +(n / ((performance.now() - t0) / 1000)).toFixed(1), worker: window.__gb3ds.perfHistory.at(-1)?.rafCalls, sample: d.slice(5, 30) };
