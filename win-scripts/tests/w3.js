return window.__gb3ds.logHistory.filter(l=>/Error|error/.test(l) && !/Service|<Error>/.test(l)).slice(-5);
