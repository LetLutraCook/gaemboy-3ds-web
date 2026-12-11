#!/bin/bash
# Co-op by automatic local play: two fresh browsers, nothing but the game's own menus.   usage: mp-auto.sh [url]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad; M="${MATCH:-localhost}"
[ -n "$1" ] && bash mp-open.sh "$1" | grep "speed"
for p in 9333 9334; do n=Dana; [ $p = 9334 ] && n=Robin; echo "const e=document.getElementById('mp-name');e.value='$n';e.dispatchEvent(new Event('change'));return 1" > $S/nm.js; node edge-cdp.mjs $p $M $S/nm.js >/dev/null; done
N="KeyX wait:2500"; I="$N $N $N $N $N $N $N wait:9000 ArrowDown wait:800 KeyX wait:4000"
bash mp-sheet.sh "$I KeyX wait:6000|$I ArrowDown wait:500 KeyX wait:8000" "wait:500|KeyX wait:8000" "KeyX wait:6000 KeyX wait:30000|wait:36000" "wait:40000"
for p in 9333 9334; do node edge-cdp.mjs $p $M tests/mp-auto-state.js; done
