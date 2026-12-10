#!/bin/bash
# capmore.sh <name> <steps>: keeps playing in the open test browser and records every frame shown
cd C:/Users/lutra/git/baselines/win-scripts || exit 1
S=C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad
node edge-cdp.mjs 9333 localhost tests/cap-start.js
node edge-play.mjs 9333 localhost "$2" 1 $S/$1-end.png
node edge-cdp.mjs 9333 localhost tests/cap-stop.js > $S/$1.json
python -I -c "
import json,base64
d=json.load(open('$S/$1.json',encoding='utf8')); open('$S/$1.jpg','wb').write(base64.b64decode(d['img'])); L=d['log']
open('$S/$1.log','w').write(chr(10).join(L)); print(d['n'],d['first'],len(L))"
python -I capfind.py $1
python -I -c "
import json
from PIL import Image
im=Image.open('$S/$1.jpg'); n=json.load(open('$S/$1.json',encoding='utf8'))['n']; k=max(1,n//360); w=Image.new('RGB',(1920,96*15))
for j,i in enumerate(range(0,min(n,3840),k)):
    if j<360: w.paste(im.crop(((i%24)*80,i//24*96,(i%24)*80+80,i//24*96+96)),(j%24*80,j//24*96))
w.save('$S/sheet.png'); print('every',k)"
