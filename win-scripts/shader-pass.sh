#!/bin/bash
# Boots NSMB2 in the test Edge (kept profile, ANGLE backend $1), then plays the World 1-1 save state twice
# and prints the slow calls and [shader-time] log lines of boot and of each pass.
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
SEQ="ArrowRight*2000 KeyX*400 ArrowRight*2000 KeyX*500 ArrowRight*2000 KeyX*400 ArrowRight*2500 KeyX*500 ArrowRight*2500 wait:1500"
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle $1 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$2" 'C:\Users\lutra\roms\3ds\nsmb2.3ds' 20 > /dev/null 2>&1
node edge-play.mjs 9333 localhost "wait:6000" 0 > /dev/null 2>&1
echo "== boot"; node edge-cdp.mjs 9333 localhost tests/longsince.js; echo "return { contextLost: window.__gb3ds.contextLost || 0 };" > tests/ctx.js
for i in 1 2; do
  node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null
  node edge-cdp.mjs 9333 localhost tests/logmark.js > /dev/null
  node edge-play.mjs 9333 localhost "$SEQ" 0 > /dev/null 2>&1
  echo "== pass $i"; node edge-cdp.mjs 9333 localhost tests/longsince.js
done
echo "== context"; node edge-cdp.mjs 9333 localhost tests/ctx.js; node edge-cdp.mjs 9333 localhost tests/warmlog.js
node edge-cdp.mjs 9333 localhost tests/sync.js
