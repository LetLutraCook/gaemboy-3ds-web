return window.__gb3ds.logHistory.filter(l=>/shader|slow call: frame|link|pipeline|hold/i.test(l)).slice(-60).map(l=>l.slice(0,230))
