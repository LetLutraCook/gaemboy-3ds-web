# s1.png ... sN.png under each other into sheet.png
import sys
from PIL import Image
S='C:/Users/lutra/AppData/Local/Temp/claude/s/510859588834/scratchpad/'
a=[Image.open(S+'s%d.png'%(i+1)) for i in range(int(sys.argv[1]))]
w=Image.new('RGB',(a[0].width,sum(i.height for i in a)));y=0
for i in a: w.paste(i,(0,y)); y+=i.height
w.save(S+'sheet.png')
