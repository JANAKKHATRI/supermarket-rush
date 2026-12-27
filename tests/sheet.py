import sys
from PIL import Image
n=sys.argv[1]; keys=['menu','aisle','shelf','front','stock','person']
W=Image.new('RGB',(1600,1350))
for i,k in enumerate(keys):
    im=Image.open(f'tests/shots/{n}-{k}.png').resize((800,450)); W.paste(im,((i%2)*800,(i//2)*450))
W.save(f'tests/shots/{n}-sheet.png')
