# capfind.py <name>: frames whose bottom screen looks like the top one, and frames that jump
import sys,json
from PIL import Image,ImageChops,ImageStat
S='C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad/'; n=sys.argv[1]
im=Image.open(S+n+'.jpg').convert('RGB'); N=min(json.load(open(S+n+'.json',encoding='utf8'))['n'],24*160)
def tile(i): return im.crop(((i%24)*80,i//24*96,(i%24)*80+80,i//24*96+96))
mad=lambda a,b: sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)/3
bad=[]
for i in range(N):
    t=tile(i); top=t.crop((8,2,72,46)); bot=t.crop((8,50,72,94))
    if min(sum(ImageStat.Stat(x).stddev) for x in (top,bot))>60 and sum(ImageStat.Stat(bot).mean)>90 and mad(top,bot)<14: bad.append(i)
jump=[]
for i in range(1,N-3):
    a,b,c=tile(i-1),tile(i),tile(i+2)
    for nm,box in (('top',(0,0,80,48)),('bottom',(8,48,72,96))):
        x,y,z=a.crop(box),b.crop(box),c.crop(box)
        if mad(x,y)>25 and mad(x,z)<8: jump.append((i,nm))
print(N,'frames; bottom==top:',bad[:40],len(bad),'| one-frame flashes:',jump[:30],len(jump))
