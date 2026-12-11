#!/bin/bash
# Open the page in test browsers and set the players' names before any game starts. usage: named.sh <url> name1 name2 ...
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad; U=$1; shift; i=0
for n in "$@"; do
  echo "location.href='$U';return 1" > $S/nm$i.js; node edge-cdp.mjs $((9333+i)) "" $S/nm$i.js >/dev/null; sleep 4
  echo "localStorage.setItem('gb3ds-name','$n');return localStorage.getItem('gb3ds-name')" > $S/nm$i.js; node edge-cdp.mjs $((9333+i)) localhost $S/nm$i.js; i=$((i+1))
done
