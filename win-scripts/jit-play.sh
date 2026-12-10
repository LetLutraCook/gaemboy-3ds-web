#!/bin/bash
# SM3DL from a cold boot (no save state): press A through the title and file menus into
# the game, run around, screenshot, frame costs.   usage: jit-play.sh "<extra URL params>" <name>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
A="KeyX*200 wait:2500"
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle d3d11 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$1" 'C:\Users\lutra\roms\3ds\sm3dl.3ds' 30 > /dev/null 2>&1
CDP_TIMEOUT_MS=60000 node edge-play.mjs 9333 localhost "wait:20000" 0 > /dev/null 2>&1
CDP_TIMEOUT_MS=90000 node edge-play.mjs 9333 localhost "tap:628,748 wait:4000 $A $A $A $A $A wait:4000" 0 $S/play-$2-a.png > /dev/null 2>&1
CDP_TIMEOUT_MS=90000 node edge-play.mjs 9333 localhost "KeyL*3000 KeyX*300 KeyL*2000 KeyI*1500 KeyX*300 KeyL*3000 wait:1000" 0 $S/play-$2-b.png > /dev/null 2>&1
echo "== $2"
timeout 20 node edge-cdp.mjs 9333 localhost tests/logsplit.js | tail -4
timeout 20 node edge-cdp.mjs 9333 localhost tests/jitlog.js | tail -2 | cut -c1-200
