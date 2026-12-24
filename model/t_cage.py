import sys
src=open('build.py').read().split("# ---------- фонарь кабины ----------")[0]
exec(src)
from cage import *
C=Canopy(hull_top)
for z in (1.9,1.8,1.6,1.4,1.2,1,.8,.6,.3,0,-.4,-.8,-1.2,-1.6,-2,-2.3): print(z, 'w %.3f y0 %.3f top %.3f'%(C.w(z),C.y0(z),C.y0(z)+C.h(z)))
R=ribs(C)
for r in R: print(r.name, r.P[0].round(2), r.P[-1].round(2), 'L %.2f'%r.L)
r,X,ut=analyse(R)
