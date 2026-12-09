return window.__gb3ds.perfHistory.slice(-3).map(p => ({ loop: p.loop, raf: p.rafCalls, ticks: p.ticks, gaps: p.gaps, slow: p.slow }));
