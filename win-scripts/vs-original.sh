#!/bin/bash
# Compares builds on different ports in fixed scenes: time per emulated frame at normal speed, and
# frames per second with the 60 fps limit and the browser's refresh cap off.
#   usage: [ANGLE=vulkan|d3d11] vs-original.sh <label> <port> [extra URL params]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
export CDP_TIMEOUT_MS=300000
url="http://localhost:$2/?mute$3"
max() { echo "$1 $2 $(node edge-cdp.mjs 9333 localhost tests/maxspeed.js)"; node edge-play.mjs 9333 localhost "wait:300" 0 $S/vs-$1-$2.png > /dev/null 2>&1; }
play() { node edge-play.mjs 9333 localhost "$1" 0 > /dev/null 2>&1; }
load() { node edge-pickfile.mjs 9333 "" "$url" "C:/Users/lutra/roms/3ds/$1.3ds" 20 > /dev/null 2>&1; }
TOMAP="KeyX wait:2500 KeyX wait:2500 KeyX wait:2500 KeyX wait:2500 Enter wait:4000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:5000 wait:15000 Enter wait:4000 KeyX wait:4000 KeyX wait:4000 KeyX wait:7000"
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle ${ANGLE:-d3d11} -Uncapped > /dev/null || exit 1
load nsmb2; play "$TOMAP"
max $1 nsmb2-map
play "ArrowRight wait:2500 KeyX wait:9000"
max $1 nsmb2-level
load sm3dl; play "wait:25000"
max $1 sm3dl-title
for i in 1 2 3 4 5 6 7; do play "KeyX wait:5000 KeyX wait:5000 KeyX wait:5000"; done
max $1 sm3dl-map
