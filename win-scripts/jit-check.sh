#!/bin/bash
# Correctness check for the block compiler: SM3DL boot, load save-state slot 3, screenshot.
#   usage: jit-check.sh "<extra URL params>" <name>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle d3d11 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$1" 'C:\Users\lutra\roms\3ds\sm3dl.3ds' 30 > /dev/null 2>&1
CDP_TIMEOUT_MS=30000 node edge-play.mjs 9333 localhost "wait:14000" 0 > /dev/null 2>&1
timeout 30 node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null 2>&1
CDP_TIMEOUT_MS=60000 node edge-play.mjs 9333 localhost "wait:5000" 0 $S/chk-$2.png 2>&1 | grep -c shot
