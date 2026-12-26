# How the trees of this place are built: trunks that swell into roots, limbs that leave them on a curve. Used by grove.py and tree.py.
import math
from mathutils import Vector as V
def bend(a,ta,b,tb,n,at=None):
    """A curve from a to b, setting out along ta and arriving along tb: n steps of it, or the one place at."""
    if at is not None:h=1-at;return a*h**3+(a+ta)*3*h*h*at+(b-tb)*3*h*at*at+b*at**3
    P=[]
    for i in range(n+1):t=i/n;h=1-t;P.append(a*h**3+(a+ta)*3*h*h*t+(b-tb)*3*h*t*t+b*t**3)
    return P
class Wood:
    """Draws into a bmesh, one shade to a corner, so that light and colour both run on across the faces."""
    def __init__(s,bm,col,R,mat=0):s.bm,s.col,s.R,s.mat=bm,col,R,mat;s.shade={}
    def face(s,vs):
        f=s.bm.faces.new(vs);f.material_index=s.mat;f.smooth=True
        for l in f.loops:l[s.col]=(*s.shade[l.vert],1)
    def tube(s,P,r,sides,tone,foot=None,ground=0,point=False):
        """P: where it runs. r(k): its thickness at P[k]. sides(k): how many, and only ever half as many as before. foot: (roots, how far out, how high), a swelling with a ridge for every root."""
        n0=sides(0);q=s.R.uniform(0,6.3);d0=(P[1]-P[0]).normalized();u=d0.cross(V((0,1,0)) if abs(d0.y)<.9 else V((1,0,0))).normalized();prev=None;R=s.R
        ridges=[]
        if foot:
            k=foot[0];ridges=[(round((i+R.uniform(-.28,.28))*n0/k)%n0/n0*math.tau,R.uniform(.65,1.15)) for i in range(k)]
        for k,c in enumerate(P):
            d=(P[min(k+1,len(P)-1)]-P[max(k-1,0)]).normalized();u=(u-d*u.dot(d)).normalized();v=d.cross(u);n=sides(k);rr=r(k);ring=[];h=max(0,c.z-ground)
            if foot and k<2:u=V((1,0,0));v=V((0,1,0))
            for x in range(n):
                a=x/n*math.tau;g=rr*(1+.07*math.sin(2*a+q+c.z*.5)+.045*math.sin(3*a+q*2-c.z*.9)) if n>4 else rr;w=0
                if foot:
                    e=math.exp(-h/foot[2]);w=max([m*math.exp(-(((a-b+math.pi)%math.tau-math.pi)/.36)**2) for b,m in ridges]);g+=rr*foot[1]*(e*.3+e**1.35*w*.95)
                vt=s.bm.verts.new(c+(u*math.cos(a)+v*math.sin(a))*g);ring.append(vt)
                z=.86+.1*math.sin(a*2+q+vt.co.z*1.3)+.07*math.sin(a*3-vt.co.z*2.1+q)+R.uniform(-.03,.03)
                if foot:z*=(.62+.38*min(1,h/.7))*(1-.22*math.exp(-h/foot[2])*(1-w))
                s.shade[vt]=tuple(t*z for t in tone)
            if prev:
                m=len(prev)
                if m==n:
                    for x in range(n):y=(x+1)%n;s.face((prev[x],prev[y],ring[y],ring[x]))
                else:
                    for x in range(n):
                        a,b,c2=prev[2*x],prev[2*x+1],prev[(2*x+2)%m];y=(x+1)%n;s.face((a,b,ring[x]));s.face((b,ring[y],ring[x]));s.face((b,c2,ring[y]))
            prev=ring
        if point:
            t=s.bm.verts.new(P[-1]+(P[-1]-P[-2])*.3);s.shade[t]=s.shade[prev[0]]
            for x in range(len(prev)):s.face((prev[x],prev[(x+1)%len(prev)],t))
    def limb(s,at,along,to,r0,r1,n,sides,tone,lift=.3,point=False):
        """Leaves another limb inside it and running with it, so that the fork opens gradually."""
        L=(to-at).length;A=along.normalized()*L*.42;B=((to-at).normalized()+V((0,0,lift))).normalized()*L*.3;w=V((s.R.uniform(-1,1),s.R.uniform(-1,1),s.R.uniform(-.4,.4)))*L*.05;P=[]
        for i in range(n+1):t=(i/n)**1.45;P.append(bend(at,A,to,B,1,t)+w*math.sin(t*math.tau))
        s.tube(P,lambda k:r0*.4 if k==0 else (r0+(r1-r0)*(k/n)**.75)*(.88 if k==1 else 1),lambda k:sides,tone,point=point);return P
    def root(s,at,a,r,L,tone):
        """Comes down out of the trunk, runs a little way over the ground and goes under."""
        o=V((math.cos(a),math.sin(a),0));q=V((-o.y,o.x,0))*s.R.uniform(-.5,.5)*L;P=[at+o*r*.35+V((0,0,r*1.25)),at+o*r*1.0+q*.05+V((0,0,r*.38)),at+o*(r+L*.45)+q*.35+V((0,0,-r*.02)),at+o*(r+L)+q+V((0,0,-r*.62-.12))]
        s.tube(P,lambda k:r*(.3,.32,.2,.08)[k],lambda k:5,tuple(t*.8 for t in tone))
def runs(P,t):
    """The place and the heading at a share t of the way along."""
    x=min(max(t,0),.9999)*(len(P)-1);k=int(x);return P[k].lerp(P[k+1],x-k),(P[k+1]-P[k]).normalized()
