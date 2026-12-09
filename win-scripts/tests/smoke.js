return { errors: window.__gb3ds.logHistory.filter(l=>/TypeError|ReferenceError|Uncaught/.test(l)).length, cls: document.body.className, padHidden: document.getElementById('pad-indicator').hidden };
