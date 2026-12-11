#!/bin/bash
# Mario Kart 7 for N players through hotspot-proxy.mjs, into a Grand Prix race.   usage: mk7-hotspot.sh <url> <players>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
N=$2; rep() { local a=("$1"); for ((k=1;k<N;k++)); do a+=("$2"); done; bash mp-many.sh "${a[@]}"; }
bash hotspot-coop.sh "$1" $N "Mario Kart 7"; sleep 12
A="KeyX wait:16000 ArrowDown wait:700 KeyX wait:8000"; rep "$A" "$A"
D="ArrowDown wait:400"; rep "$D $D $D $D KeyX wait:7000" "wait:9000"
bash mk7-join.sh $N
K="KeyX wait:12000 KeyX wait:12000"; rep "$K" "$K"
K="KeyX wait:4000 KeyX wait:4000 KeyX wait:4000 KeyX wait:4000 KeyX wait:8000 KeyX wait:8000 KeyX wait:8000 KeyX wait:15000 KeyX wait:15000"; rep "$K" "$K"
