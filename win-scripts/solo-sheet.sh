#!/bin/bash
# One browser: runs each "steps" argument, then a picture with fps and ms; all stacked in sheet.png
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
echo "const t=i=>document.getElementById(i).textContent;return [t('s-fps'),t('s-speed'),t('s-ms'),t('s-frames'),document.getElementById('notice').hidden?'':t('notice')].join(' | ')" > tests/solo-stat.js
i=0; for a in "$@"; do i=$((i+1)); node edge-play.mjs 9333 localhost "$a" 0 $S/so$i.png >/dev/null; echo "$i: $(node edge-cdp.mjs 9333 localhost tests/solo-stat.js)"; done
python -I -c "
from PIL import Image
n=$i; w=Image.new('RGB',(330*4,400*((n+3)//4)))
for i in range(n): w.paste(Image.open('$S/so%d.png'%(i+1)).convert('RGB').crop((463,40,793,440)),(330*(i%4),400*(i//4)))
w.save('$S/sheet.png')"
