import math,sys
out=[]
for i,(az,x,z,hr) in enumerate([(140,3576,6112,15.9),(130,3336,6256,15.9),(100,2712,2224,15.7),(85,1500,1900,15.9)]):
    a=math.radians(az);d=(math.sin(a),-math.cos(a));r=(-d[1],d[0]);n=(-r[0]*.8-d[0]*.6,-r[1]*.8-d[1]*.6);ry=math.atan2(*n)
    p=(-d[0]*9.6,-d[1]*9.6)
    out.append(f"b{i+1}::g={x},0,{z}&ag={3 if i<3 else 160}&ry={ry:.3f}&p={p[0]:.2f},1.5,{p[1]:.2f}&t=0,1.0,0&f=36&hr={hr}&mist=1&my={[2050,2050,1700,1750][i]}")
print('\n'.join(out))
