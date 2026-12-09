return window.__gb3ds.logHistory.filter(l=>/frame-split/.test(l)).slice(-3).map(l=>l.replace(/.*\[frame-split\] /,''));
