#!/bin/bash
# Same keys in both browsers at once, then a picture of both.   usage: mp-play.sh "<steps 1>" "<steps 2>" <png name>
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
node edge-play.mjs 9333 "${MATCH:-localhost}" "$1" 0 $S/mp1.png > /dev/null & node edge-play.mjs 9334 "${MATCH:-localhost}" "$2" 0 $S/mp2.png > /dev/null; wait
python -I -c "
from PIL import Image
a,b=[Image.open('$S/mp%d.png'%i).convert('RGB').crop((308,0,948,${H:-440})) for i in (1,2)]
w=Image.new('RGB',(1280,a.size[1])); w.paste(a,(0,0)); w.paste(b,(640,0)); w.save('$S/$3.png')"
