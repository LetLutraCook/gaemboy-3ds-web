#!/bin/bash
# The two open test browsers find each other with "Play nearby"; the second asks, the first accepts.
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad; M="${MATCH:-localhost}"
node edge-cdp.mjs 9333 $M tests/nb-start.js > $S/nb1.txt & node edge-cdp.mjs 9334 $M tests/nb-start.js | grep -E '"ms|"name|status'; wait
node edge-cdp.mjs 9334 $M tests/nb-ask.js; sleep 1; node edge-cdp.mjs 9333 $M tests/nb-accept.js
for p in 9333 9334; do node edge-cdp.mjs $p $M tests/closemenu.js >/dev/null; done
