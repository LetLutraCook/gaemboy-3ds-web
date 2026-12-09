// WebGL calls per frame by name (needs ?glperf=2), since the last resetHitch().
const h = window.__gb3ds.hitch;
const per = Object.entries(h.glByName).map(([k, n]) => [k, +(n / Math.max(1, h.ticks)).toFixed(1)]).sort((a, b) => b[1] - a[1]);
return { ticks: h.ticks, perTick: Math.round(h.glCalls / Math.max(1, h.ticks)), top: per.slice(0, 40) };
