import numpy as np, math
from PIL import Image
P=2600.0; A=math.radians(25); CX,CY=900.0,840.5
sA,cA=math.sin(A),math.cos(A)
# world(x,y) -> flat(X,Y)
W2F=np.array([[P - 0*1, -CX*sA, CX*(P+CY*sA) - CX*P],[0, P*cA - CY*sA, CY*(P+CY*sA) - CY*P*cA],[0,-sA,P+CY*sA]],float)
# derive properly: den = P - (y-CY) sA ; X = (CX*den + (x-CX) P)/den ; Y=(CY*den + (y-CY) P cA)/den
W2F=np.array([[P, -CX*sA, CX*(P+CY*sA)-CX*P],
              [0, -CY*sA+P*cA, CY*(P+CY*sA)-CY*P*cA],
              [0, -sA, P+CY*sA]],float)
F2W=np.linalg.inv(W2F)
def ap(M,x,y):
    v=M@np.array([x,y,1.0]); return v[0]/v[2],v[1]/v[2]
def T(dx,dy): return np.array([[1,0,dx],[0,1,dy],[0,0,1.0]])
def warp(img,size,M_out_to_in,resample=Image.BICUBIC):
    M=M_out_to_in/M_out_to_in[2,2]
    return img.transform(size,Image.PERSPECTIVE,tuple(M.flatten()[:8]),resample)
# canvases
WOX,WOY=400,400            # world canvas origin offset (old image)
FX0,FY0,FW,FH=-620,-94,3500,1844   # flat canvas
