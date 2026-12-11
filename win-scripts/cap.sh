#!/bin/bash
# cap.sh <name> <url query> <steps>: plays with an empty shader cache and records every frame shown
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
[ "$KEEP" ] || powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 $EXTRA -Angle ${ANGLE:-d3d11}
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$2" "C:/Users/lutra/roms/3ds/${ROM:-New Super Mario Bros. 2}.3ds" 5 | tail -6 | head -3
node edge-cdp.mjs 9333 localhost tests/cap-start.js
node edge-play.mjs 9333 localhost "$3" 2 $S/$1-end.png
node edge-cdp.mjs 9333 localhost tests/cap-stop.js > $S/$1.json
python -I -c "
import json,base64
d=json.load(open('$S/$1.json',encoding='utf8')); open('$S/$1.jpg','wb').write(base64.b64decode(d['img'])); L=d['log']
open('$S/$1.log','w').write(chr(10).join(L)); print(d['n'],d['first'],len(L)); print(chr(10).join(L[:40]))"
