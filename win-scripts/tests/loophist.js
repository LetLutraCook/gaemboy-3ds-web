return window.__gb3ds.perfHistory.slice(-25).map(p => [p.loop, p.rafCalls, p.ticks, p.gaps.join('/')].join(' '));
