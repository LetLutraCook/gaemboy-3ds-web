return window.__gb3ds.logHistory.filter((l) => /\[dbg\]|ReportDriverInfo:133/.test(l)).slice(-80).join('\n');
