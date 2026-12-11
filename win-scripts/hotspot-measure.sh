#!/bin/bash
# With the players in game: for each profile, SECS seconds of play, then the report (and NSMB2's own step times).   usage: hotspot-measure.sh <players> <name> [profiles...]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad; N=$1; NAME=$2; shift 2
for prof in "${@:-typical busy}"; do
  curl -s "http://127.0.0.1:8799/set?profile=$prof" >/dev/null; sleep 3; curl -s "http://127.0.0.1:8799/clear" >/dev/null
  echo "===== $NAME, $N players, $prof hotspot"
  T=tests/frame-gaps.js; [ "$STEPS" = 1 ] && T=tests/mp-steps.js; for ((i=0;i<N;i++)); do node edge-cdp.mjs $((9333+i)) localhost $T & done; wait; sleep $(( ${SECS:-30} - 10 ))
  sleep 2; F="$(cygpath -w $S)\hs-$NAME-$N-$prof.json"; curl -s "http://127.0.0.1:8799/dump?file=$F" | grep -o '"air".*'
  node hotspot-report.mjs "$F"
done
