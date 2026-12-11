#!/bin/bash
# Save a state on the title screen, keep running, load it, take screenshots 2 s and 8 s later,
# then lose the WebGL context.   usage: state-check.sh "<extra URL params>" <name> [rom=nsmb2]
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
shot() { CDP_TIMEOUT_MS=40000 node edge-play.mjs 9333 localhost "wait:$1" 0 $S/$2.png >/dev/null 2>&1; }
powershell -NoProfile -ExecutionPolicy Bypass -File fresh-edge.ps1 -Angle d3d11 -Keep > /dev/null
node edge-pickfile.mjs 9333 "" "http://localhost:8766/?mute$1" "C:/Users/lutra/roms/3ds/${3:-New Super Mario Bros. 2}.3ds" 30 > /dev/null
timeout 40 node edge-cdp.mjs 9333 localhost tests/state-save4.js > /dev/null
shot 10000 st-$2-before
timeout 40 node edge-cdp.mjs 9333 localhost tests/state-load4.js > /dev/null
shot 2000 st-$2-load2; shot 6000 st-$2-load8
timeout 40 node edge-cdp.mjs 9333 localhost tests/losectx.js | grep -E "notice|fatal"
shot 4000 st-$2-lost
cd $S; python -I -c "
from PIL import Image
im=[Image.open(f'st-$2-{x}.png').convert('RGB') for x in ('before','load2','load8','lost')]
im=[m.crop((300,0,m.size[0]-300,440)) for m in im]
w,h=im[0].size
o=Image.new('RGB',(w*4,h))
for i,m in enumerate(im): o.paste(m,(i*w,0))
o.resize((w*2,h//2)).save('st-$2.png')"
