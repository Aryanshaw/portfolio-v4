# The lagoon's own plants: fig, acacia, sea almond, scrub, hanging vines. blender -b -P tools/grove.py -- out.glb
import bpy,bmesh,sys,math,random,os;sys.dont_write_bytecode=True
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector
from wood import Wood,bend,runs
out=sys.argv[sys.argv.index('--')+1];bpy.ops.wm.read_factory_settings(use_empty=True);V=Vector
def mat(n,r):
    m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=r;v=m.node_tree.nodes.new('ShaderNodeVertexColor');v.layer_name='Col';m.node_tree.links.new(v.outputs['Color'],b.inputs['Base Color']);m.use_backface_culling=False;return m
M=[mat('grove_bark',.95),mat('grove_leaf',.55)]
class Plant:
    def __init__(s,name,seed):
        s.n=name;s.R=random.Random(seed);s.seed=seed;s.bm=bmesh.new();s.col=s.bm.loops.layers.float_color.new('Col');s.uv=s.bm.loops.layers.uv.new('UVMap');s.NN={};s.w=Wood(s.bm,s.col,random.Random(seed+90))
    def spray(s,p,up,n,size,q,tone,o,r):
        """A branch on a sheet of two faces, folded from corner to corner. o, r: the ball of leaves it belongs to, which it is lit as a part of; its foot is deep inside and so in shade."""
        R=s.R;up=up.normalized();n=n-up*n.dot(up);n=(n if n.length>.15 else up.orthogonal()).normalized();t=up.cross(n);f=R.choice((1,-1));m=R.choice((1,-1));u0,v0=(q%2)*.5,(q//2)*.5;C=((-1,-1),(1,-1),(1,1),(-1,1));fold=R.uniform(.05,.22)*size
        vs=[s.bm.verts.new(p+(t*x+up*y)*size-n*(fold if x*y*m>0 else 0)) for x,y in C]
        for v in vs:s.NN[v]=((v.co-o)/r*.8+V((0,0,.42))+n*.28).normalized()
        for tri in(((0,1,2),(0,2,3)) if m<0 else ((0,1,3),(1,2,3))):
            fc=s.bm.faces.new([vs[i] for i in tri]);fc.material_index=1;fc.smooth=True
            for l,i in zip(fc.loops,tri):x,y=C[i];g=.8 if y<0 else 1.13;l[s.col]=(tone[0]*g,tone[1]*g,tone[2]*g,1);l[s.uv].uv=(u0+.25+x*f*.246,v0+.25-y*.246)
    def crown(s,lobes,count,size,q,flat=.75,hue=(1,1,1),lo=0,hi=1,lay=0,root=None,reach=(.45,1.0)):
        """Sprays fanning out of every ball. lay: how far they lie down flat, as on a tree that spreads in layers. root: grow up from here, as a bush does."""
        R=s.R;j=lambda k:V((R.uniform(-k,k),R.uniform(-k,k),R.uniform(-k,k)))
        for k in range(count):
            c,r=lobes[k%len(lobes)];d=V((R.gauss(0,1),R.gauss(0,1),R.gauss(.3,.85))).normalized()
            if d.z<-.45:d.z*=-.4
            a=R.uniform(*reach);p=c+V((d.x*r,d.y*r,d.z*r*flat))*a;foot=V((c.x*.5,c.y*.5,root)) if root is not None else c-V((0,0,r*.6*flat));g=(p-foot).normalized();side=V((c.x,c.y,0))/max(1,V((c.x,c.y,0)).length)
            up=(g*(1-lay)+(V((d.x,d.y,0)).normalized()+side*.5+V((0,0,.22)))*lay).normalized()+j(.42);n=(d+V((0,0,.25)))*(1-lay)+V((0,0,1))*lay+j(.55)
            z=min(1,max(0,(p.z-lo)/(hi-lo)));e=(.5+.56*z)*(.7+.3*a)*R.uniform(.86,1.12);w=R.uniform(-.06,.09);s.spray(p,up,n,size*R.uniform(.72,1.25),q,(e*(1+w)*hue[0],e*hue[1],e*(1-w*.5)*hue[2]),c-V((0,0,r*.3)),r)
    def done(s,lo,hi=None):
        """lo, hi: where it must begin and end, for the world stands it by them."""
        z=[v.co.z for v in s.bm.verts];a=min(z);k=(hi-lo)/(max(z)-a) if hi is not None else 1
        for v in s.bm.verts:v.co.z=lo+(v.co.z-a)*k
        s.bm.verts.index_update();nn={v.index:n for v,n in s.NN.items()};me=bpy.data.meshes.new(s.n);s.bm.to_mesh(me);s.bm.free();ln=[tuple(x.vector) for x in me.corner_normals]
        for l in me.loops:
            if l.vertex_index in nn:ln[l.index]=tuple(nn[l.vertex_index])
        me.normals_split_custom_set(ln)
        for m in M:me.materials.append(m)
        o=bpy.data.objects.new(s.n,me);bpy.context.scene.collection.objects.link(o);print('PLANT',s.n,sum(len(p.vertices)-2 for p in me.polygons));return o
    def trunk(s,P,r0,r1,tone,roots,cut=4):
        """Twelve-sided where you can walk up to it, six above; swelling into roots, some of which run on over the ground."""
        n=len(P)-1;s.w.tube(P,lambda k:r0+(r1-r0)*(k/n)**1.1,lambda k:12 if k<=cut else 6,tone,(roots,1.15,r0*1.5+.12),-.12);a=s.R.uniform(0,6.3)
        for k in range(3):s.w.root(V((P[1].x,P[1].y,-.12)),a+k*2.1+s.R.uniform(-.5,.5),r0*1.25,r0*s.R.uniform(1.5,3.2),tone)
UP=V((0,0,1))
def fig(name,seed,H,Rr,n,size,lo):
    p=Plant(name,seed);R=p.R;r0=.047*H;fork=V((R.uniform(-.4,.4),R.uniform(-.4,.4),H*.31));L=[];B=[]
    for k in range(10):
        a=k*2.4+R.random();r=Rr*math.sqrt((k+.2)/10)*.78;L.append((V((math.cos(a)*r,math.sin(a)*r,H*(.8-.34*(r/Rr)**1.5)+R.uniform(-.06,.06)*H)),Rr*R.uniform(.34,.52)))
    ax=lambda z:V((fork.x*max(0,z/fork.z)**2,fork.y*max(0,z/fork.z)**2+.1*math.sin(z*1.3+seed)*min(1,max(0,z)),z));T=[ax(z) for z in(-.8,-.12,.1,.44,1.0,1.9,fork.z)]+bend(fork,V((0,0,H*.1)),L[0][0],V((0,0,.6)),3)[1:]
    p.trunk(T,r0,r0*.2,(.15,.13,.105),4)
    for k,(c,_) in enumerate(L[1:]):
        o=V((c.x,c.y,0)).normalized()
        if k%2==0 and len(B)<4:at,d=runs(T,.57+.045*len(B));B.append(p.w.limb(at,d+o*.55,c-V((0,0,.4)),r0*.5,r0*.15,4,6,(.145,.125,.1)))
        else:b=min(B,key=lambda b:(b[2]-c).length);at,d=runs(b,.45);p.w.limb(at,d+(c-at).normalized()*.6,c-V((0,0,.3)),r0*.2,r0*.06,2,4,(.14,.12,.095))
    p.crown(L,n,size,0,.86,(.9,.95,.88),H*.38,H*.95);return p.done(lo)
def acacia(name,seed,H,n,size,lo):
    p=Plant(name,seed);R=p.R;top=V((R.uniform(-1.4,1.4),R.uniform(-1,1),H*.64));L=[];r0=.0255*H;tone=(.3,.28,.24);h=top.z;q=R.uniform(0,6)
    T=[V((top.x*max(0,z/h)**1.4+.3*math.sin(z/h*4+q)*max(0,z/h),top.y*max(0,z/h)**1.4+.25*math.sin(z/h*5+q*2)*max(0,z/h),z)) for z in(-.12,.14,.54,1.25,h*.27,h*.5,h*.76,h)];T.insert(0,V((0,0,-.8)))
    for k in range(9):a=k*2.4+R.random();r=H*.31*math.sqrt((k+.3)/9);z=H*(.95-.055*(k%3))-r*.32;L.append((V((top.x+math.cos(a)*r*1.15,top.y+math.sin(a)*r*1.15,z)),H*R.uniform(.1,.15)))
    T+=bend(T[-1],V((0,0,H*.08)),L[0][0],V((0,0,.6)),3)[1:];p.trunk(T,r0,r0*.22,tone,5)
    for k,(c,_) in enumerate(L[1:]):
        o=V((c.x-top.x,c.y-top.y,0)).normalized();at,d=runs(T,.5+.028*k);b=p.w.limb(at,d*1.1+o*.5,c-V((0,0,.25)),r0*.42,r0*.13,3,5,(.27,.25,.21),.1);q,d=runs(b,.62);s_=o.cross(UP)*(1 if k%2 else -1);p.w.limb(q,d+s_*.7,c+s_*H*.07+o*H*.03+V((0,0,.1)),r0*.17,r0*.05,2,4,(.25,.23,.19),.1)
    p.crown(L,n,size,1,.36,(1.05,1.05,.95),H*.74,H*.99,.36,None,(.2,1.05));return p.done(lo)
def almond(name,seed,H,lean,n,size,lo):
    p=Plant(name,seed);R=p.R;h=H*.86;r0=.05*H;tone=(.19,.165,.135);P=[V((lean*max(0,z/h)**1.7,.25*math.sin(z/h*6+seed)*min(1,max(0,z)),z)) for z in(-.8,-.12,.1,.42,1.0,h*.34,h*.52,h*.7,h*.86,h)];p.trunk(P,r0,r0*.3,tone,4);L=[]
    for j in range(3):
        for k in range(4):
            z=.5+.17*j+.02*k;b,d=runs(P,(4+5*(z-.18)/.82)/9);a=k*1.571+j*.8+R.uniform(-.3,.3);r=H*(.48-.12*j)*R.uniform(.75,1.12);c=V((b.x+math.cos(a)*r,b.y+math.sin(a)*r,b.z+H*R.uniform(.03,.1)));L.append((c,H*R.uniform(.15,.2)));p.w.limb(b-d*H*.03,d*.75+V((math.cos(a),math.sin(a),0))*.7,c,r0*.33,r0*.09,3,5,(.18,.155,.125),-.15)
    L.append((P[-1]+V((0,0,.3)),H*.18));p.crown(L,n,size,2,.42,(1.06,1.0,.9),H*.48,H,.5,None,(.25,1.05));return p.done(lo)
def scrub(name,seed,r,n,size,q,lo):
    p=Plant(name,seed);R=p.R;L=[];a0=R.uniform(0,6)
    for k in range(6):o=r*.25*k**.5*R.uniform(.85,1.25);L.append((V((math.cos(k*2.4+a0)*o,math.sin(k*2.4+a0)*o,r*(.32-.07*k)*R.uniform(.7,1.2))),r*(.8-.07*k)*R.uniform(.85,1.15)))
    skirt=n//3
    for k in range(skirt): # leaves down to the ground all round, so that it stands on it
        a=(k+R.uniform(-.4,.4))/skirt*math.tau*2;o=V((math.cos(a),math.sin(a),0));e=r*R.uniform(.28,.66);z=size*R.uniform(.8,1.1);g=R.uniform(.6,.8);p.spray(o*e+V((0,0,lo+z*.86+R.uniform(-.12,.06))),o*R.uniform(.1,.7)+UP+V((R.uniform(-.6,.6),R.uniform(-.6,.6),0)),o+V((R.uniform(-.7,.7),R.uniform(-.7,.7),.2)),z,q,(g*.96,g,g*.88),V((0,0,-.2*r)),r)
    p.crown(L,n-skirt,size,q,.8,(.98,1,.88),-.45*r,r*.8,0,-.85,(.4,1.0));return p.done(lo)
def vine(name,seed,W,D,n,lo,hi):
    p=Plant(name,seed);R=p.R # hangs down from the origin, against a wall that faces -y in here
    for k in range(n):
        x=(k+.5)/n*W-W/2+R.uniform(-.35,.35);edge=1-abs((k+.5)/n*2-1);drop=D*(1 if k==n//2 else R.uniform(.3,.95))*(.5+.5*edge**.7);w=R.uniform(.52,.86);y=R.uniform(-.3,.12);seg=max(1,round(drop/2.6));tone=R.uniform(.66,1.08);f=R.choice((1,-1));q=R.uniform(0,6);prev=None
        at=lambda t:V((x+.22*math.sin(t*drop*.55+q)*t,y-.35*math.sin(min(1,t*drop*.5)*1.57)-.1*math.sin(t*4+q),.7-drop*t+.35*math.sin(q*2.3)*(1-t)))
        for s_ in range(seg+1):
            t=s_/seg;c=at(t);z=.12*(k%2)+.1*math.sin(q+s_*2);pair=[p.bm.verts.new(c+V((-w,-z,0))),p.bm.verts.new(c+V((w,z,0)))]
            for v,e in zip(pair,(-1,1)):p.NN[v]=V((e*.35,-.85,.5)).normalized()
            if prev:
                u0=.752 if s_==seg else .502;fc=p.bm.faces.new((prev[0],prev[1],pair[1],pair[0]));fc.material_index=1;fc.smooth=True
                for l,(a,b,g) in zip(fc.loops,((0,0,t-1/seg),(1,0,t-1/seg),(1,1,t),(0,1,t))):g=tone*(.86+.26*g);l[p.col]=(g,g*1.02,g*.9,1);l[p.uv].uv=(u0+(a if f>0 else 1-a)*.246,.5025+b*.495)
            prev=pair
    return p.done(lo,hi)
fig('fig_0',3,9.5,4.8,200,1.05,-.91);fig('fig_1',9,7,3.7,140,1.08,-.87);acacia('acacia_0',5,17,250,1.03,-.93);acacia('acacia_1',14,12.5,208,1.0,-.92);almond('almond_0',4,7.2,2.6,218,.8,-.88);almond('almond_1',11,5.8,1.2,178,.8,-.87)
scrub('scrub_0',6,1.7,78,.45,0,-.97);scrub('scrub_1',8,1.4,67,.46,2,-.77);vine('vine_0',2,5.2,9.4,11,-8.64,1.17);vine('vine_1',7,3.4,4.8,7,-4.12,1.07)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
