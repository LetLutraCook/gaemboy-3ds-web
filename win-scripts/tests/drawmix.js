return window.__gb3ds.logHistory.filter(l=>/draw-mix/.test(l)).slice(-3).map(l=>l.replace(/.*\[draw-mix\]/,''));
