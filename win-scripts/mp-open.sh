#!/bin/bash
# Opens two separate test browsers (ports 9333 and 9334, own profiles) with a game each.
#   usage: mp-open.sh <page url> [rom]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
for p in 9333 9334; do powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Port $p -Angle ${ANGLE:-d3d11} $KEEP > /dev/null; done
for p in 9333 9334; do node edge-pickfile.mjs $p "" "$1" "C:/Users/lutra/roms/3ds/${2:-New Super Mario Bros. 2}.3ds" 25 | tail -8 & done; wait
