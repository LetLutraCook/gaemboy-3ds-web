#!/bin/bash
# Fresh browsers, P2P room, new co-op file: the worst case for shader stalls.
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
bash mp-open.sh "${1:-http://localhost:8766/?mute}" | grep fps
for p in 9333 9334; do node edge-cdp.mjs $p "${MATCH:-localhost}" tests/mp-trace.js >/dev/null; done
bash mp-link.sh | grep -E '"status|code'
N="KeyX wait:2500"; I="$N $N $N $N $N $N $N wait:9000 ArrowDown wait:800 KeyX wait:4000"
bash mp-sheet.sh "$I KeyX wait:6000|$I ArrowDown wait:500 KeyX wait:8000 KeyX wait:8000" "KeyX wait:6000 KeyX wait:30000|wait:36000" "wait:25000" "wait:20000"
for p in 9333 9334; do node edge-cdp.mjs $p "${MATCH:-localhost}" tests/mp-trace-summary.js; done
