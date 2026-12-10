#!/bin/bash
# CPU-compiler A/B: SM3DL World 1-1 from save-state slot 3, prints the last [frame-split] lines.
#   usage: jit-bench.sh "<extra URL params>"   e.g. "" or "&jit=1"
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
SEQ="KeyL*2500 KeyX*400 KeyL*2000 KeyI*1500 KeyX*400 KeyL*2500 KeyK*1000 KeyL*2500 KeyX*400 KeyL*2000 wait:1000"
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle d3d11 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$1" 'C:\Users\lutra\roms\3ds\sm3dl.3ds' 30 > /dev/null 2>&1
node edge-play.mjs 9333 localhost "wait:15000" 0 > /dev/null 2>&1
node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null
node edge-play.mjs 9333 localhost "$SEQ" 0 > /dev/null 2>&1
node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null
node edge-play.mjs 9333 localhost "$SEQ $SEQ" 0 C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad/jit-bench$1.png > /dev/null 2>&1
echo "== '$1'"; node edge-cdp.mjs 9333 localhost tests/split.js
node edge-cdp.mjs 9333 localhost tests/jitlog.js | tail -2
