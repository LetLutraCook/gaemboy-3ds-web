#!/bin/bash
# N test browsers (ports 9333...) with GAME through hotspot-proxy.mjs (must be running).   usage: hotspot-coop.sh <url> <players> [rom name]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad; N=$2; ROM="${3:-New Super Mario Bros. 2}"
curl -s "http://127.0.0.1:8799/reset" >/dev/null
for ((i=0;i<N;i++)); do powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Port $((9333+i)) -Angle d3d11 > /dev/null; done
for ((i=0;i<N;i++)); do node edge-pickfile.mjs $((9333+i)) "" "$1" "C:/Users/lutra/roms/3ds/$ROM.3ds" 25 | grep speed | tail -1 & sleep 3; done; wait
for ((i=0;i<N;i++)); do sed "s/STATION/P$((i+1))/g;s/CAPTURE;/${CAPTURE:-false};/" tests/mp-hotspot.js > $S/hs.js; node edge-cdp.mjs $((9333+i)) localhost $S/hs.js; done
