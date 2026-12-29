import sys, os; os.chdir("/tmp/k")  # scratch inputs: flat.png, k.webp, tile_out2.png, rt_out.png
from geo import *
import numpy as np
from PIL import ImageFilter
flat=np.asarray(Image.open('flat.png').convert('RGBA')).astype(np.float32)
rgb=flat[:,:,:3].copy(); H,Wd=rgb.shape[:2]
fx=lambda X:int(round(X-FX0)); fy=lambda Y:int(round(Y-FY0))
CUT=1108; MX=1400
TX0,TY0=-240,700
# the painted strip (wall-side trees, then lawn), colour-matched to the owner's lawn
t=np.asarray(Image.open('tile_out2.png').convert('RGB')).astype(np.float32)[:1050]
R,G,B=t[...,0],t[...,1],t[...,2]
g=np.clip((70-B)/40,0,1)*np.clip((G-110)/30,0,1)*np.clip((R-50)/30,0,1)
g=np.asarray(Image.fromarray((g*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32)/255
rows=np.arange(t.shape[0])[:,None]
g=g*np.clip((rows-265)/60,0,1)
gain=np.array([141.8/100.4,188.2/161.1,12.3/14.0],np.float32)
t=t*(1-g[...,None])+np.clip(t*gain,0,255)*g[...,None]
# old picture mirrored outward on the right (sky, falls, far lawn)
Rr=fx(1980); k=Wd-Rr; rgb[:,Rr:]=rgb[:,Rr-k:Rr][:,::-1]
# the painted right side (sky, falls, tree row, lawn) over the mirrored draft, then mirrored on past it
rt=np.asarray(Image.open('rt_out.png').convert('RGB')).astype(np.float32); RX,RY,RS=1340,-94,1080
print('lawn old/new',rt[450:900,60:460].reshape(-1,3).mean(0),rt[450:900,700:1060].reshape(-1,3).mean(0))
ra=np.clip((RS-np.arange(RS))/46,0,1)[:,None,None]
reg=rgb[fy(RY):fy(RY)+RS,fx(RX):fx(RX)+RS]; reg[:]=reg*(1-ra)+rt*ra
E=fx(RX+RS); k=Wd-E; yb=fy(RY)+RS-46; rgb[:yb,E:]=rgb[:yb,E-k:E][:,::-1]
# FIELD: the strip's clean lawn (rows 480+), mirrored up and sideways into one continuous field
Yg=np.arange(fy(960),H); Xg=np.arange(fx(TX0),Wd)
r=(Yg+FY0-TY0); r=np.where(r<480,960-r,r); r=np.clip(r,0,t.shape[0]-1)
cc=(Xg+FX0-TX0); cc=np.where(cc>=1640,2*1640-1-cc,cc); cc=np.clip(cc,0,1639)
field=t[r][:,cc]
v=np.clip((Yg+FY0-960)/140,0,1)[:,None,None]
reg=rgb[fy(960):,fx(TX0):]; reg[:]=reg*(1-v)+field*v
# the strip itself over it, fading into the field toward the right
cols=np.arange(t.shape[1])[None,:]
m=np.clip((rows-250)/20,0,1)*np.clip((1620-cols)/130,0,1)
y0,x0=fy(TY0),fx(TX0)
reg=rgb[y0:y0+t.shape[0],x0:x0+t.shape[1]]
reg[:]=reg*(1-m[...,None])+t*m[...,None]
# --- sides: mirror outward past the old picture's edges
L=fx(-240); rgb[:,:L]=rgb[:,L:2*L][:,::-1]
rgb[:2]=rgb[2:3]
# the old gate (owner request): a painted run of wall and wall-side bushes between its two torch pillars
GX,GY=653,563
gw=np.asarray(Image.open('gate_wall.png').convert('RGB')).astype(np.float32)
gm=np.asarray(Image.open('gate_fix_mask.png')).astype(np.float32)/255
reg=rgb[GY:GY+1024,GX:GX+1024]; reg[:]=reg*(1-gm[...,None])+gw*gm[...,None]
out=Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)); out.save('flat_new.png')
out.resize((Wd//3,H//3)).save('flat_new_small.png')
# keep mask: where the flat picture is still the owner's original
Y=np.arange(H)[:,None]+FY0; X=np.arange(Wd)[None,:]+FX0
K=np.clip((955-Y)/15,0,1)*np.clip((1815-X)/10,0,1)*np.clip((X+238)/6,0,1)
K[GY:GY+1024,GX:GX+1024]*=1-np.clip(gm*4,0,1)
Image.fromarray((K*255).astype(np.uint8)).save('keep_flat.png')
# --- back onto the leaning ground: world canvas x -400..2450, y -400..1684
OX,OY,CW,CH=400,400,2960,2084
M=T(-FX0,-FY0)@W2F@T(-OX,-OY)     # world canvas px -> flat px
new=warp(out,(CW,CH),M)
keep=warp(Image.open('keep_flat.png'),(CW,CH),M,Image.BILINEAR)
old=Image.open('k.webp').convert('RGBA'); oc=Image.new('RGBA',(CW,CH)); oc.paste(old,(0,0))
ka=np.asarray(keep).astype(np.float32)/255*(np.asarray(oc)[:,:,3]==255)
new.paste(oc.convert('RGB'),(0,0),Image.fromarray((ka*255).astype(np.uint8)))
new.save('kingdom_wide.png'); new.save('kingdom-wide.webp',quality=86,method=6)
import os; print(os.path.getsize('kingdom-wide.webp'))
# preview as seen on the leaning map
prev=warp(new,(FW,FH),T(OX,OY)@F2W@T(FX0,FY0)); prev.resize((FW//3,FH//3)).save('prev_small.png')
prev.crop((fx(-150),fy(850),fx(1500),fy(1750))).save('prev_bottom.png')
prev.crop((fx(1100),fy(700),fx(2400),fy(1750))).resize((867,700)).save('prev_br.png')
prev.crop((fx(1500),fy(0),fx(2300),fy(700))).save('prev_tr.png')
