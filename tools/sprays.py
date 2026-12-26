# Four kinds of leafy branch for the lagoon's trees, grown leaf by leaf and photographed flat: fig, acacia, sea almond, vine.
# blender -b -P tools/sprays.py -- sprays.png   then   node tools/leaves.mjs sprays.png public/t/sprays.webp
import bpy,bmesh,sys,math,random
from mathutils import Vector,Quaternion
out=sys.argv[sys.argv.index('--')+1];bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;V=Vector;Z=V((0,0,1))
bm=bmesh.new();col=bm.loops.layers.float_color.new('Col');uv=bm.loops.layers.uv.new('UV');own=bm.faces.layers.int.new('own');R=random.Random(7);u=R.uniform
SHAPE=dict(fig=lambda t:math.sin(math.pi*t**.92)**.8,almond=lambda t:math.sin(math.pi*t**1.4)**.6,let=lambda t:math.sin(math.pi*t)**.55,heart=lambda t:math.sin(math.pi*min(1,t**.6+.05))**.7)
class Sheet:
    def __init__(s,x,y,m=.025):s.o=V((x,y,0));s.lo=(m,m);s.hi=(1-m,1-m);s.k=x+y*2+1
    def trim(s,m=.012):
        """Nothing may reach into the next picture."""
        for n,k,lim in((V((1,0,0)),0,1-m),(V((-1,0,0)),0,m),(V((0,1,0)),1,1),(V((0,-1,0)),1,0)):
            bm.faces.ensure_lookup_table();F=[f for f in bm.faces if f[own]==s.k];c=s.o.copy();c[k]+=lim;E={e for f in F for e in f.edges};W={v for f in F for v in f.verts};bmesh.ops.bisect_plane(bm,geom=[*F,*E,*W],plane_co=c,plane_no=n,clear_outer=True)
    def leaf(s,p,d,n,L,W,c,shape='fig',curl=.5,fold=.25,stalk=.12,nv=9):
        """One leaf: folded along its rib, falling away towards the tip, no two edges alike."""
        d=d.normalized();a=d.cross(n).normalized();n=a.cross(d).normalized();w=SHAPE[shape];q=u(0,6.3);pts=[];pos=p+d*L*stalk;e=d.copy()
        for j in range(nv+1):
            t=j/nv;row=[]
            for i in range(5):
                x=(i-2)/2;h=abs(x)*W*w(t)*fold+math.sin(t*9+q+x*2)*W*.05*abs(x);row.append(pos+a*x*W*.5*max(.02,w(t))+n*h)
            pts.append(row);n2=n.copy();e=(e-n*curl*(.35+t)/nv).normalized();n=a.cross(e).normalized();pos=pos+e*L/nv
        for r in pts:
            for v in r:
                if not(s.lo[0]<v.x<s.hi[0] and s.lo[1]<v.y<s.hi[1]):return False
        vs=[[bm.verts.new(v+s.o) for v in r] for r in pts]
        for j in range(nv):
            for i in range(4):
                f=bm.faces.new((vs[j][i],vs[j][i+1],vs[j+1][i+1],vs[j+1][i]));f.smooth=True;f[own]=s.k
                for l,(x,y) in zip(f.loops,((i,j),(i+1,j),(i+1,j+1),(i,j+1))):l[col]=(*c,1);l[uv].uv=(x/4,y/nv)
        if stalk:s.twig([p,p+d*L*stalk*1.2],W*.05,W*.035,(.16,.19,.06))
        return True
    def twig(s,P,r0,r1,c=(.13,.095,.055)):
        prev=None
        for k,p in enumerate(P):
            d=(P[min(k+1,len(P)-1)]-P[max(k-1,0)]).normalized();a=d.orthogonal().normalized();b=d.cross(a);r=r0+(r1-r0)*k/(len(P)-1);ring=[bm.verts.new(p+s.o+(a*math.cos(x*math.tau/5)+b*math.sin(x*math.tau/5))*r) for x in range(5)]
            if prev:
                for x in range(5):
                    f=bm.faces.new((prev[x],prev[(x+1)%5],ring[(x+1)%5],ring[x]));f.smooth=True;f[own]=s.k
                    for l in f.loops:l[col]=(*c,1);l[uv].uv=(-1,0)
            prev=ring
def bough(p,d,L,bend,n=8,sag=0):
    """A line that wanders as wood does."""
    P=[p.copy()];ph=u(0,6.3)
    for k in range(n):
        d=(Quaternion(Z,(bend+.5*math.sin(ph+k*1.3))/n)@d+V((0,-sag/n,u(-.12,.12)/1.5))).normalized();p=p+d*L/n;P.append(p.copy())
        if not(.075<p.x<.925 and p.y<.93):break
    return P
at=lambda P,t:(lambda k,f:(P[k].lerp(P[k+1],f),(P[k+1]-P[k]).normalized()))(min(int(t*(len(P)-1)),len(P)-2),t*(len(P)-1)-min(int(t*(len(P)-1)),len(P)-2))
def hue(c,young=0,k=1):
    """Greens drift from blue to yellow; the newest leaves are paler, and now and then one is going over."""
    w=u(-1,1);g=k*u(.72,1.22);c=V((c[0]*(1+.22*w+.5*young),c[1]*(1+.05*w+.32*young),c[2]*(1-.28*w+.1*young)))*g
    if R.random()<.018:c=V((c.y*.86,c.y*.84,c.z*.9))
    return tuple(c)
turn=lambda d,a:Quaternion(Z,a)@d
def face(k=.55):return V((u(-k,k),u(-k,k)+.18,1)).normalized()
# ---- fig: forking twigs with short leathery leaves, thick towards the tips
def fig(s,c,L0,W0,seed):
    R.seed(seed)
    for layer in range(4):
        lean=(.0,-.62,.6,.12)[layer]+u(-.12,.12);z=-.09*layer;main=bough(V((.5+.03*lean,-.07,z)),V((lean,1,0)).normalized(),(.93,.86,.84,.74)[layer],-lean*.7+u(-.3,.3));s.twig(main,.008,.0025);side=1 if R.random()<.5 else -1
        B=[(main,.22,1)]
        for k in range(7):
            t=.16+.115*k+u(-.03,.03);p,d=at(main,t);side=-side;b=bough(p,turn(d,side*u(.6,1.15)),u(.24,.4)*(1.12-.5*t),-side*u(.2,.9),6);s.twig(b,.0045,.0018);B.append((b,.1,.94))
            if R.random()<.8:q,e=at(b,u(.3,.6));b2=bough(q,turn(e,-side*u(.5,.95)),u(.1,.19),side*.3,4);s.twig(b2,.003,.0016);B.append((b2,.1,.86))
        for b,t0,k in B:
            ln=sum((b[i+1]-b[i]).length for i in range(len(b)-1));n=max(3,round(ln*(1-t0)/.027));sd=1
            for i in range(n):
                t=t0+(1-t0)*(i+u(0,.7))/n;p,d=at(b,min(.999,t));sd=-sd;tip=max(0,t-.78)/.22;L=L0*u(.7,1.22)*(1-.35*tip)*k
                s.leaf(p+V((0,0,u(-.01,.035))),turn(d,sd*u(.55,1.25)*(1-.45*tip))+V((0,0,u(-.35,.45))),face(.75),L,L*W0*u(.85,1.15),hue(c,tip*u(0,.9),1-.07*layer),'fig',u(.1,.9),u(.12,.45))
            p,d=at(b,.999);s.leaf(p,d+V((0,0,.2)),face(.4),L0*.8,L0*.8*W0,hue(c,u(.2,.9)),'fig',u(.1,.6),.3)
    s.trim()
# ---- sea almond: whorls of big spoon leaves at the ends of a candelabra
def almond(s,c,seed):
    R.seed(seed);ends=[]
    main=bough(V((.5,-.12,-.05)),V((u(-.1,.1),1,0)).normalized(),.86,.35);s.twig(main,.009,.0055);ends.append((main[-1],(main[-1]-main[-2]).normalized(),1))
    for k,(t,a,L,z) in enumerate(((.2,1.05,.36,-.02),(.26,-1.1,.38,.03),(.42,.9,.36,.05),(.5,-.85,.36,-.06),(.66,.95,.3,.02),(.72,-.95,.3,.06),(.4,.4,.3,-.12),(.3,-.45,.34,-.14),(.86,.7,.2,-.05),(.88,-.6,.2,.0),(.56,.2,.3,-.18),(.14,-1.3,.36,-.1),(.13,1.3,.36,-.12),(.62,-1.1,.38,-.16))):
        p,d=at(main,t);b=bough(p,turn(d,a+u(-.15,.15)),L*u(.9,1.1),-a*.55,5);b=[q+V((0,0,z*i/5)) for i,q in enumerate(b)];s.twig(b,.007,.0045);ends.append((b[-1],(b[-1]-b[-2]).normalized(),u(.78,1)))
        q,e=at(b,.45);ends.append((q+V((0,0,-.02)),turn(e,u(-.8,.8)),.72))
    for p,d,k in ends:
        n=R.randint(7,10);a0=u(0,6.3);ax=(d*u(.35,1.0)+Z*u(.5,1.0)+V((0,.25,0))).normalized();e1=ax.orthogonal().normalized();e2=ax.cross(e1)
        for i in range(n):
            a=a0+i*2.39996;el=u(-.15,.95)*(1-i/n*.4);o=(e1*math.cos(a)+e2*math.sin(a))*math.cos(el)+ax*math.sin(el);L=u(.125,.195)*k*(1-.25*i/n);s.leaf(p,o,ax+V((u(-.35,.35),u(-.35,.35),.35)),L,L*u(.46,.58),hue(c,u(.1,.7) if i>n-3 else 0),'almond',u(.3,1.1),u(.15,.4),.1)
    s.trim()
# ---- acacia: flat sprays of feathers
def acacia(s,c,seed):
    R.seed(seed)
    for layer in range(3):
        main=bough(V((.5+.03*(layer-1),-.1,-.09*layer)),V(((layer-1)*.42+u(-.1,.1),1,0)).normalized(),(.84,.78,.76)[layer],u(-.6,.6));s.twig(main,.007,.0025);B=[(main,.3)];sd=1
        for k in range(5):p,d=at(main,.16+.17*k+u(-.03,.03));sd=-sd;b=bough(p,turn(d,sd*u(.6,1.1)),u(.24,.4)*(1.1-.1*k),-sd*u(.2,.8),6);s.twig(b,.004,.002);B.append((b,.12))
        for b,t0 in B:
            ln=sum((b[i+1]-b[i]).length for i in range(len(b)-1));n=max(3,round(ln*(1-t0)/.046));q=1
            for i in range(n+1):
                p,d=at(b,min(.999,t0+(1-t0)*(i+u(-.2,.3))/n) if i<n else .999);q=-q;L=u(.12,.19);r=bough(p,turn(d,q*u(.6,1.2) if i<n else 0),L,q*u(-.5,.3),6);z=u(-.02,.04);r=[x+V((0,0,z-.05*(j/6)**2)) for j,x in enumerate(r)];tone=hue(c,u(0,.5),1-.08*layer);s.twig(r,.0018,.001,(.17,.2,.06));m=round(L/.0125);nn=face(.45)
                for j in range(1,m+1):
                    x,e=at(r,min(.999,j/m));l=.034*math.sin(math.pi*min(1,.18+.75*j/m))**.6*u(.88,1.1)
                    for g in(1,-1):s.leaf(x,turn(e,g*u(1.0,1.22))+nn*u(-.1,.25),nn,l,l*.46,tuple(v*u(.88,1.12) for v in tone),'let',.3,.15,0,4)
    s.trim()
# ---- vine: a strand that meets itself top and bottom (left), and the same strand running out (right)
def vine(s,c,seed):
    R.seed(seed);S=[(.085,.0),(.215,.4),(.345,.75),(.43,.2)];end=[.62,.93,.46,.78]
    for (x0,ph),stop in zip(S,end):
        X=lambda y:x0+.022*math.sin(y*math.tau+ph*9)+.012*math.sin(y*math.tau*2+ph*5);z=u(-.05,.03);m=30
        for half in(0,1):
            top=1.04;bot=-.04 if not half else 1-stop;P=[V((X(y)+half*.5,y,z)) for y in(top+(bot-top)*i/40 for i in range(41))];s.twig(P,.0042,.003 if not half else .0014,(.15,.12,.05))
        size=u(.8,1.1)
        for i in range(m):
            if R.random()<.08:continue
            y=(i+u(-.35,.35))/m;q=1 if i%2 else -1;a=q*u(.35,1.5);L=u(.05,.095)*size;st=R.getstate()
            for half in(0,1):
                for k in(-1,0,1):
                    R.setstate(st);f=y+k;run=(f-(1-stop))/.35 if half else 1
                    if run<0 or not -.15<f<1.15:continue
                    s.lo=(.012+half*.5,-9);s.hi=(.488+half*.5,9);s.leaf(V((X(y)+half*.5,f,z+u(.0,.045))),turn(V((0,-1,0)),a)+V((0,0,u(.05,.55))),V((u(-.5,.5),.35+u(-.2,.5),1)),L*(.5+.5*min(1,run)),L*(.5+.5*min(1,run))*u(.74,.95),hue(c,u(0,.35)+(.4 if run<.5 else 0)),'heart',u(.2,1.),u(.1,.4),.3)
    s.trim(.004)
fig(Sheet(0,1),(.062,.135,.026),.098,.52,5);acacia(Sheet(1,1),(.15,.235,.042),4);almond(Sheet(0,0),(.105,.19,.035),3);vine(Sheet(1,0),(.078,.15,.028),3)
me=bpy.data.meshes.new('leaves');bm.to_mesh(me);print('OUT faces',len(me.polygons));bm.free();o=bpy.data.objects.new('leaves',me);sc.collection.objects.link(o)
m=bpy.data.materials.new('leaf');m.use_nodes=True;t=m.node_tree;N=t.nodes;K=t.links.new;b=N['Principled BSDF'];b.inputs['Roughness'].default_value=.55;b.inputs['Specular IOR Level'].default_value=.25;me.materials.append(m)
def math_(op,x,y=None,cl=False):
    n=N.new('ShaderNodeMath');n.operation=op;n.use_clamp=cl
    for i,v in enumerate((x,y)):
        if v is None:continue
        if isinstance(v,(int,float)):n.inputs[i].default_value=v
        else:K(v,n.inputs[i])
    return n.outputs[0]
vc=N.new('ShaderNodeVertexColor');vc.layer_name='Col';uvn=N.new('ShaderNodeUVMap');uvn.uv_map='UV';sx=N.new('ShaderNodeSeparateXYZ');K(uvn.outputs[0],sx.inputs[0]);off=math_('ABSOLUTE',math_('SUBTRACT',sx.outputs[0],.5));isleaf=math_('GREATER_THAN',sx.outputs[0],-.5)
rib=math_('MULTIPLY',math_('SUBTRACT',1,math_('DIVIDE',off,.055),True),.85);vein=math_('MULTIPLY',math_('POWER',math_('ADD',math_('MULTIPLY',math_('SINE',math_('MULTIPLY',math_('SUBTRACT',sx.outputs[1],math_('MULTIPLY',off,.42)),50)),.5),.5),6),.16);edge=math_('MULTIPLY',math_('POWER',math_('MULTIPLY',off,2),4),-.14)
gain=math_('ADD',1,math_('MULTIPLY',math_('ADD',math_('ADD',rib,vein),edge),isleaf));mul=N.new('ShaderNodeVectorMath');mul.operation='SCALE';K(vc.outputs[0],mul.inputs[0]);K(gain,mul.inputs['Scale']);K(mul.outputs[0],b.inputs['Base Color'])
tr=N.new('ShaderNodeBsdfTranslucent');K(mul.outputs[0],tr.inputs[0]);mx=N.new('ShaderNodeMixShader');K(math_('MULTIPLY',isleaf,.32),mx.inputs[0]);K(b.outputs[0],mx.inputs[1]);K(tr.outputs[0],mx.inputs[2]);K(mx.outputs[0],N['Material Output'].inputs[0])
# a dull sky all round, a little brighter from in front and above: what shade there is comes from leaf over leaf
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;W=w.node_tree;g=W.nodes.new('ShaderNodeNewGeometry');dv=W.nodes.new('ShaderNodeVectorMath');dv.operation='DOT_PRODUCT';dv.inputs[1].default_value=(-.12,-.42,-.9);W.links.new(g.outputs['Incoming'],dv.inputs[0]);mr=W.nodes.new('ShaderNodeMapRange');mr.inputs[1].default_value=-.6;mr.inputs[2].default_value=1;mr.inputs[3].default_value=.18;mr.inputs[4].default_value=1.9;W.links.new(dv.outputs['Value'],mr.inputs[0]);W.links.new(mr.outputs[0],W.nodes['Background'].inputs[1]);W.nodes['Background'].inputs[0].default_value=(1,1,1,1)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(c);sc.camera=c;c.data.type='ORTHO';c.data.ortho_scale=2;c.location=(1,1,6)
sc.render.engine='CYCLES';sc.cycles.samples=40;sc.cycles.use_denoising=False;sc.cycles.max_bounces=5;sc.render.film_transparent=True;sc.render.resolution_x=sc.render.resolution_y=2048;sc.view_settings.view_transform='Standard';sc.view_settings.look='None';sc.render.image_settings.color_mode='RGBA';sc.render.filepath=out;bpy.ops.render.render(write_still=True)
