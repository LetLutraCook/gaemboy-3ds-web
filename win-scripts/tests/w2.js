return window.__gb3ds.logHistory.filter(l=>/Warming|warm-up finished|Avvio|status/.test(l)).map(l=>l.slice(0,90)).concat([String(window.__gb3ds.startedAt)]);
