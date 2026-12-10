#!/bin/bash
# Runs "steps1|steps2" arguments in turn and stacks the pictures in sheet.png
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
i=0; for a in "$@"; do i=$((i+1)); bash C:/Users/lutra/git/baselines/win-scripts/mp-play.sh "${a%%|*}" "${a##*|}" mps$i; done
python -I -c "
from PIL import Image
ims=[Image.open('$S/mps%d.png'%(i+1)).crop((0,40,1280,440)) for i in range($i)]
w=Image.new('RGB',(1280,400*len(ims)))
for i,m in enumerate(ims): w.paste(m,(0,400*i))
w.save('$S/sheet.png')"
