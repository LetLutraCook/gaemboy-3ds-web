#!/bin/bash
# Block-compiler A/B without save states: SM3DL boot, idle on the title / attract demo for ~60 s,
# then print the [frame-split] lines and compiler stats.   usage: jit-boot.sh "<extra URL params>" <name>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle d3d11 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$1" 'C:\Users\lutra\roms\3ds\sm3dl.3ds' 30 > /dev/null 2>&1
CDP_TIMEOUT_MS=90000 node edge-play.mjs 9333 localhost "wait:60000" 0 $S/boot-$2.png > /dev/null 2>&1
echo "== $2"
timeout 20 node edge-cdp.mjs 9333 localhost tests/logsplit.js
timeout 20 node edge-cdp.mjs 9333 localhost tests/jitlog.js | tail -2
