# Builds the home map's kingdom-scene: the owner's whole castle picture, upright on the leaning map,
# with a generated empty lawn (and its sky/waterfall horizon) continuing to the world's right edge.
# Inputs: h.json (world corners -> screen, measured in the browser), the owner's picture, ext_out.png
# (the picture's right 345 px outpainted to a 1295 px square, with the stone path led out onto the lawn).
import json, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFilter, ImageOps
r=json.load(open('h.json'))['pts'][:4]
W2S=cv2.getPerspectiveTransform(np.float32([[p[0],p[1]] for p in r]),np.float32([[p[2],p[3]] for p in r])).astype(float)
S2W=np.linalg.inv(W2S)
def ap(M,x,y):
    v=M@np.array([x,y,1.0]); return (v[0]/v[2],v[1]/v[2])
R=1214/690; PX,PY=-417,0            # picture's top-left on screen (css px), 690 css px wide
FX0,FY0=PX-312,-160; FW,FH=int((PX+1808-FX0)*R),int((820-FY0)*R)
pic=Image.open('/mnt/user-uploads/projects/c584d67d-149e-4ad2-8722-b7cb274d538d/Vibrant_Fantasy_Castle_Kingdom-2.png').convert('RGB')
gen=Image.open('ext_path.png').convert('RGB').resize((1295,1295),Image.LANCZOS)
# where the picture's strip landed inside the generated square
g=cv2.cvtColor(np.asarray(gen),cv2.COLOR_RGB2BGR); s=cv2.cvtColor(np.asarray(pic.crop((869,0,1214,1295))),cv2.COLOR_RGB2BGR)
res=cv2.matchTemplate(g[:,:420],s[100:1195,20:300],cv2.TM_CCOEFF_NORMED); _,mx,_,loc=cv2.minMaxLoc(res); dx,dy=loc[0]-20,loc[1]-100; print('gen offset',dx,dy,round(mx,3))
c=Image.new('RGB',(FW,FH),(120,178,40))
px,py=int((PX-FX0)*R),int((PY-FY0)*R)
# to the right: the generated lawn, then mirrored repeats of its open part
gx=px+869-dx; tile=gen.crop((700,0,1295,1295)); x=gx+1295; i=0
while x<FW:
    c.paste(ImageOps.mirror(tile) if i%2==0 else tile,(x,py-dy)); x+=595; i+=1
c.paste(gen,(gx,py-dy))
c.paste(ImageOps.mirror(pic.crop((0,0,260,1295))),(px-260,py))
# the picture over it, fading into the generated strip across its last 150 px
m=Image.new('L',(1214,1295),255); d=ImageDraw.Draw(m)
for k in range(150): d.line((1214-150+k,0,1214-150+k,1295),fill=int(255*(1-k/150)))
c.paste(pic,(px,py),m)
top=c.crop((0,py,FW,py+3)).resize((FW,1)).filter(ImageFilter.GaussianBlur(160)).resize((FW,py+24))
fade=Image.new('L',(FW,py+24),255); d=ImageDraw.Draw(fade)
for k in range(24): d.line((0,py+k,FW,py+k),fill=int(255*(1-k/24)))
c.paste(top,(0,0),fade)
c.resize((FW//3,FH//3)).save('flat.png'); c.crop((px+900,py+600,px+1700,py+1200)).save('flatcrop.png')
OX,OY=400,400; W=2600
yb=ap(S2W,0,PY+736)[1]; H=int(yb+OY+8); print('picture bottom world y',round(yb),'canvas',W,H)
T=np.array([[1,0,-OX],[0,1,-OY],[0,0,1.0]]); F=np.array([[R,0,-FX0*R],[0,R,-FY0*R],[0,0,1.0]])
M=F@W2S@T; M/=M[2,2]
out=c.transform((W,H),Image.PERSPECTIVE,tuple(M.flatten()[:8]),Image.BICUBIC).convert('RGBA')
# everything above the picture's bottom edge shows; that edge fades out softly
a=np.ones((H,W),np.float32); ys=np.arange(H); a*=np.clip((yb+OY-2-ys)/28,0,1)[:,None]
out.putalpha(Image.fromarray((a*255).astype(np.uint8)))
out.save('kingdom5.webp',quality=86,method=6)
import os; print(os.path.getsize('kingdom5.webp'))
