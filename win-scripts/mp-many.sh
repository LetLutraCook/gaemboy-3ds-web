#!/bin/bash
# Keys in several test browsers at once (ports 9333, 9334, ...), then their screens side by side in sheet.png.
#   usage: mp-many.sh "<steps 1>" "<steps 2>" ...
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
i=0; for a in "$@"; do node edge-play.mjs $((9333+i)) "${MATCH:-localhost}" "$a" 0 $S/many$i.png >/dev/null & i=$((i+1)); done; wait
python -I -c "
from PIL import Image
n=$i; w=Image.new('RGB',(330*n,400))
for k in range(n): w.paste(Image.open('$S/many%d.png'%k).convert('RGB').crop((465,44,795,440)),(330*k,0))
w.save('$S/sheet.png')"
