#!/bin/bash
# Two browsers in NSMB2 co-op with their connection going through udp-proxy.mjs (must be running).   usage: lossy-coop.sh <url> [second url]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
curl -s "http://127.0.0.1:8799/reset" >/dev/null
for p in 9333 9334; do powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Port $p -Angle d3d11 > /dev/null; done
u=("$1" "${2:-$1}"); for i in 0 1; do node edge-pickfile.mjs $((9333+i)) "" "${u[$i]}" "C:/Users/lutra/roms/3ds/New Super Mario Bros. 2.3ds" 25 | grep speed | tail -1 & done; wait
for p in 9333:b 9334:a; do sed "s/PORTKEY/${p#*:}/g" tests/mp-proxy.js > $S/px.js; node edge-cdp.mjs ${p%:*} localhost $S/px.js; done
bash mp-auto.sh | grep -E '"status"|"in"|"dropped"'; curl -s http://127.0.0.1:8799/
