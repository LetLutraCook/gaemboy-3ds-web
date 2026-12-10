#!/bin/bash
# play-poke.sh <prefix>: a new Pokemon game from the start to the first house, in the open test browser
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
N="KeyX wait:1200"; i=0
rep() { local o=""; for k in $(seq 1 $1); do o="$o $N"; done; echo "$o"; }
for st in "$(rep 25)" "$(rep 25)" "Enter wait:900 $(rep 10)" "Enter wait:900 $(rep 10)" "Enter wait:900 $(rep 10)" "ArrowUp*500 ArrowRight*2500 wait:2500" "wait:4000" "$(rep 12)" "ArrowRight*800 wait:500 ArrowDown*400 ArrowRight*1500 wait:3000 $(rep 4)" "$(rep 8)"; do
  i=$((i+1)); node edge-play.mjs 9333 localhost "$st" 0 $S/$1$i.png >/dev/null
  node edge-cdp.mjs 9333 localhost tests/stuck-log.js | grep -E '"frame"|"pill"|watchdog|context' | tr -d '\n'; echo " step $i"
done
node edge-cdp.mjs 9333 localhost tests/stuck-log.js | grep -v "hold\]" | tail -40
node edge-cdp.mjs 9333 localhost tests/pills.js
python -I -c "
from PIL import Image
w=Image.new('RGB',(1800,800))
for i in range(10):
    im=Image.open('$S/$1%d.png'%(i+1)).convert('RGB'); x=im.width//2-180; w.paste(im.crop((x,40,x+360,440)),(360*(i%5),400*(i//5)))
w.save('$S/sheet.png')"
