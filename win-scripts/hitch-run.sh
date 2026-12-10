#!/bin/bash
# Plays NSMB2 from boot to the world map, into 1-1 and through the start of the level in the test Edge,
# and records frame-gap (hitch) totals for the boot-to-map part and for the level part.
#   usage: hitch-run.sh <label> <vulkan|d3d11|default> <fresh|keep> [extra URL params, e.g. "&glperf=0"]
# fresh = new Edge profile (first visit: no shader cache, no local ROM copy); keep = reload, same profile.
W=C:/Users/lutra/git/baselines/win-scripts
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
ROM='C:\Users\lutra\roms\3ds\nsmb2.3ds'
cd $W || exit 1
if [ "$3" = fresh ]; then powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle $2 > /dev/null || exit 1; fi
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$4" "$ROM" 20 > /dev/null 2>&1
node edge-play.mjs 9333 localhost "KeyX wait:2500 KeyX wait:2500 KeyX wait:2500 KeyX wait:2500 Enter wait:4000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:3000 KeyX wait:5000 wait:15000 Enter wait:4000 KeyX wait:4000 KeyX wait:4000 KeyX wait:7000" 1 $S/$1-map.png > /dev/null 2>&1
node edge-cdp.mjs 9333 localhost tests/hitch.js > $S/$1-boot.json
node edge-cdp.mjs 9333 localhost tests/hitch-reset.js > /dev/null
node edge-play.mjs 9333 localhost "ArrowRight wait:2500 KeyX wait:9000" 0 $S/$1-lvl.png > /dev/null 2>&1
node edge-play.mjs 9333 localhost "ArrowRight*1500 KeyX*400 ArrowRight*1500 KeyX*600 ArrowRight*2500" 3 $S/$1-run.png 2>&1 | grep fps | tail -2
node edge-cdp.mjs 9333 localhost tests/hitch.js > $S/$1-level.json
node edge-cdp.mjs 9333 localhost tests/stall-sum.js | tr -d '\n '; echo
echo "== $1 boot->map"; node -e "const j=require('$S/$1-boot.json'); delete j.worst; console.log(JSON.stringify(j))"
echo "== $1 level"; node -e "const j=require('$S/$1-level.json'); console.log(JSON.stringify(j,null,0))"
node edge-cdp.mjs 9333 localhost tests/slow.js > $S/$1-slow.json
node edge-cdp.mjs 9333 localhost tests/glcalls.js > $S/$1-glcalls.json
