#!/bin/bash
# play-poke.sh <prefix>: a new Pokemon game from the start to the first house, in the open test browser
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
N="KeyX wait:1200"; i=0
rep() { local o=""; for k in $(seq 1 $1); do o="$o $N"; done; echo "$o"; }
for st in "$(rep 25)" "$(rep 25)" "Enter wait:900 $(rep 10)" "Enter wait:900 $(rep 10)" "Enter wait:900 $(rep 10)"; do
  i=$((i+1)); node edge-play.mjs 9333 localhost "$st" 0 $S/$1$i.png >/dev/null
  node edge-cdp.mjs 9333 localhost tests/stuck-log.js | grep -E '"frame"|"pill"|watchdog|context' | tr -d '\n'; echo " step $i"
done
