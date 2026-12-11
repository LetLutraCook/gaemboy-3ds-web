#!/bin/bash
# After mk7-lobby.sh: the other players join player 1's room, player 1 starts. usage: mk7-join.sh <players>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
N=${1:-3}; a=("wait:100"); b=("KeyX wait:15000")
for ((k=1;k<N;k++)); do a+=("wait:$((k*1500)) KeyX wait:8000"); b+=("wait:15000"); done
bash mp-many.sh "${a[@]}"; cp C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad/{sheet,joined}.png; bash mp-many.sh "${b[@]}"
