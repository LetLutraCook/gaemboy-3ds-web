#!/bin/bash
# poke-town.sh <name> <url query> [busy processes]: from the saved truck scene to the town, shaders of
# the town never compiled before. Reports the holds, the longest pause and whether the GPU process died.
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
P=/c/Users/lutra/AppData/Local/Temp/claude/s/703363640356/scratchpad
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='brave.exe'\" | ? { \$_.CommandLine -like '*edge-test-933*' } | % { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }"; sleep 2
rm -rf $P/edge-test-9333-brave; cp -r $P/poke-truck $P/edge-test-9333-brave
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Brave -Keep $EXTRA
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$2" "C:/Users/lutra/roms/3ds/Pokemon Omega Ruby.3ds" 5 | grep fps
node edge-play.mjs 9333 localhost "wait:12000" 0 $S/$1-0.png >/dev/null
node edge-cdp.mjs 9333 localhost tests/state-load.js | tr -d '\n'; echo
node edge-cdp.mjs 9333 localhost tests/pillwatch.js >/dev/null
[ "$3" ] && python -I busy.py $3 40 &
gpu() { powershell -NoProfile -Command "\$p=Get-CimInstance Win32_Process -Filter \"Name='brave.exe'\" | ? { \$_.CommandLine -like '*type=gpu-process*' -and \$_.CommandLine -like '*edge-test*' }; \"gpu \$(\$p.ProcessId)\""; }
gpu
node edge-cdp.mjs 9333 localhost tests/longest.js >/dev/null
node edge-play.mjs 9333 localhost "ArrowUp*500 ArrowRight*2500 wait:30000" 0 $S/$1-1.png >/dev/null
gpu
node edge-cdp.mjs 9333 localhost tests/longest.js; node edge-cdp.mjs 9333 localhost tests/pills.js | tr -d '\n'; echo
node edge-cdp.mjs 9333 localhost tests/stuck-log.js | grep -E "watchdog|context|hold\]|gaemboy|slow call.*[0-9]{3}ms" | tail -14
