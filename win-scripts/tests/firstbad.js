const H = window.__gb3ds.logHistory || [];
const i = H.findIndex((l) => /Fatal Error|contesto WebGL|CONTEXT_LOST|Critical|exception/i.test(l));
return { total: H.length, firstBadAt: i, before: i < 0 ? [] : H.slice(Math.max(0, i - 25), i + 3).map((l) => l.slice(0, 230)), contextLost: window.__gb3ds.contextLost || 0 };
