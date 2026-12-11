#!/bin/bash
# Mario Kart 7 in N test browsers (ports 9333...), through to player 1 hosting a room and the others joining.
#   usage: mk7-lobby.sh <url> <players>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
N=${2:-3}; ports=$(seq 9333 $((9332+N)))
rep() { local a=("$1"); for ((k=1;k<N;k++)); do a+=("$2"); done; bash mp-many.sh "${a[@]}"; }
for p in $ports; do node edge-pickfile.mjs $p "" "$1" "C:/Users/lutra/roms/3ds/Mario Kart 7.3ds" 25 | grep '"speed"' | tail -1 & done; wait
sleep ${BOOT:-12}
A="KeyX wait:16000 ArrowDown wait:700 KeyX wait:8000"; rep "$A" "$A"
D="ArrowDown wait:400"; rep "$D $D $D $D KeyX wait:7000" "wait:9000"
