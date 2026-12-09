#!/bin/bash
# Deterministic level benchmark: restarts the test Edge on its kept profile with an ANGLE backend, boots
# NSMB2, loads save-state slot 3 (inside World 1-1), plays a warm-up pass, reloads the state and records
# frame gaps / pacing for a fixed ~15 s input sequence.
#   usage: bench-run.sh <label> <vulkan|d3d11|default> [extra URL params, e.g. "&stream=ring"]
W=C:/Users/lutra/git/baselines/win-scripts
S=C:/Users/lutra/AppData/Local/Temp/claude/s/703363640356/scratchpad
ROM='C:\Users\lutra\roms\3ds\nsmb2.3ds'
SEQ="ArrowRight*2000 KeyX*400 ArrowRight*2000 KeyX*500 ArrowRight*2000 KeyX*400 ArrowRight*2500 KeyX*500 ArrowRight*2500 wait:1500"
cd $W || exit 1
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle $2 -Keep > /dev/null || exit 1
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$3" "$ROM" 20 > /dev/null 2>&1
node edge-play.mjs 9333 localhost "wait:6000" 0 > /dev/null 2>&1
node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null
node edge-play.mjs 9333 localhost "$SEQ" 0 > /dev/null 2>&1
node edge-cdp.mjs 9333 localhost tests/state-load.js > /dev/null
node edge-play.mjs 9333 localhost "$SEQ" 0 $S/$1-bench.png > /dev/null 2>&1
node edge-cdp.mjs 9333 localhost tests/hitch.js > $S/$1-bench.json
node edge-cdp.mjs 9333 localhost tests/slow.js > $S/$1-bslow.json
echo "== $1"; node -e "const j=require('$S/$1-bench.json'); j.worst=j.worst?.slice(0,4); console.log(JSON.stringify(j))"
node edge-cdp.mjs 9333 localhost tests/sync.js > /dev/null
