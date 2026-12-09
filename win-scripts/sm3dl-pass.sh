#!/bin/bash
# SM3DL World 1-1 from save-state slot 3 (kept profile, ANGLE backend $1): hitch totals, slow calls.
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
SEQ="KeyL*2500 KeyX*400 KeyL*2000 KeyI*1500 KeyX*400 KeyL*2500 KeyK*1000 KeyL*2500 KeyX*400 KeyL*2000 wait:1000"
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle $1 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$2" 'C:\Users\lutra\roms\3ds\sm3dl.3ds' 30 > /dev/null 2>&1
node edge-play.mjs 9333 localhost "wait:15000" 0 > /dev/null 2>&1
echo "== boot"; node edge-cdp.mjs 9333 localhost tests/longsince.js | grep -c "chiamata lenta"
node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null
node edge-play.mjs 9333 localhost "wait:2000" 0 > /dev/null 2>&1; node edge-cdp.mjs 9333 localhost tests/hitch-reset.js > /dev/null; node edge-cdp.mjs 9333 localhost tests/logmark.js > /dev/null
node edge-play.mjs 9333 localhost "$SEQ" 0 C:/Users/lutra/AppData/Local/Temp/claude/s/703363640356/scratchpad/sm3dl-pass.png > /dev/null 2>&1
echo "== level"; node edge-cdp.mjs 9333 localhost tests/hitch.js | tr -d '\n' | head -c 700; echo
node edge-cdp.mjs 9333 localhost tests/longsince.js | grep -v emulazione
node edge-cdp.mjs 9333 localhost tests/warmlog.js
node edge-cdp.mjs 9333 localhost tests/sync.js > /dev/null
