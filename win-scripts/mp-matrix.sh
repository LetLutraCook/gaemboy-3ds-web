#!/bin/bash
# In a running co-op level: frozen game steps for several network conditions ("delay jitter" in ms, one way).
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
for c in "$@"; do set -- $c; sed "s/DELAY,/$1,/; s/JITTER;/$2;/" tests/mp-net.js > $S/n.js
for p in 9333 9334; do node edge-cdp.mjs $p "${MATCH:-localhost}" $S/n.js >/dev/null; done; sleep 2; echo "== delay $1 jitter $2"
for p in 9333 9334; do node edge-cdp.mjs $p "${MATCH:-localhost}" tests/mp-steps.js & done; wait; done
