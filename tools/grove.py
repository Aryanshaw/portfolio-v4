# The lagoon's own plants: fig, acacia, sea almond, scrub, hanging vines. blender -b -P tools/grove.py -- out.glb
import bpy,bmesh,sys,math,random
from mathutils import Vector
out=sys.argv[sys.argv.index('--')+1];bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n,r):
    m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=r;v=m.node_tree.nodes.new('ShaderNodeVertexColor');v.layer_name='Col';m.node_tree.links.new(v.outputs['Color'],b.inputs['Base Color']);m.use_backface_culling=False;return m
M=[mat('grove_bark',.95),mat('grove_leaf',.55)]
class Plant:
    def __init__(s,name,seed):
        s.n=name;s.R=random.Random(seed);s.seed=seed;s.bm=bmesh.new();s.col=s.bm.loops.layers.float_color.new('Col');s.uv=s.bm.loops.layers.uv.new('UVMap');s.NN={}
    def limb(s,pts,r0,r1,n=7,tone=(.15,.13,.105)):
        prev=None
        for k,c in enumerate(pts):
            t=k/(len(pts)-1);d=(pts[min(k+1,len(pts)-1)]-pts[max(k-1,0)]).normalized();u=d.cross(Vector((0,1,0)) if abs(d.y)<.9 else Vector((1,0,0))).normalized();v=d.cross(u);r=r0+(r1-r0)*t**.8+(r0*.9*math.exp(-t*14) if r0>.12 else 0)
            ring=[s.bm.verts.new(c+(u*math.cos(x/n*math.tau)+v*math.sin(x/n*math.tau))*r*(1+.12*math.sin(x*2.1+k))) for x in range(n)]
            if prev:
                for x in range(n):
                    y=(x+1)%n;f=s.bm.faces.new([prev[x],prev[y],ring[y],ring[x]]);f.material_index=0;f.smooth=True;g=.8+.4*s.R.random()
                    for l in f.loops:l[s.col]=(tone[0]*g,tone[1]*g,tone[2]*g,1)
            prev=ring
    def curve(s,a,b,bow,n=5):
        side=Vector((s.R.uniform(-1,1),s.R.uniform(-1,1),s.R.uniform(-.2,.5)))*bow
        return [a.lerp(b,k/n)+side*math.sin(k/n*math.pi) for k in range(n+1)]
    def card(s,p,n,size,q,tone,soft,spin=None,dip=.18):
        t=n.orthogonal().normalized();b=n.cross(t);a=s.R.random()*6.28 if spin is None else spin;t,b=t*math.cos(a)+b*math.sin(a),b*math.cos(a)-t*math.sin(a);u0,v0=(q%2)*.5,(q//2)*.5
        C=((-1,-1),(1,-1),(1,1),(-1,1));vs=[s.bm.verts.new(p+(t*x+b*y)*size-n*size*dip) for x,y in C];mid=s.bm.verts.new(p+n*size*.12)
        for e in range(4):
            f=s.bm.faces.new([vs[e],vs[(e+1)%4],mid]);f.material_index=1;f.smooth=True;f.tag=True;s.NN[f]=soft
            for l,(x,y) in zip(f.loops,(C[e],C[(e+1)%4],(0,0))):l[s.col]=(*tone,1);l[s.uv].uv=(u0+.25+x*.242,v0+.25+y*.242)
    def crown(s,lobes,count,size,q,flat=.75,tilt=.6,hue=(1,1,1),lo=0,hi=1):
        R=s.R
        for k in range(count):
            c,r=lobes[k%len(lobes)];d=Vector((R.gauss(0,1),R.gauss(0,1),R.gauss(.25,.9))).normalized()
            if d.z<-.5:d.z*=-.4
            p=c+Vector((d.x*r,d.y*r,d.z*r*flat))*R.uniform(.66,1.0);n=(d+Vector((R.uniform(-tilt,tilt),R.uniform(-tilt,tilt),R.uniform(.1,1)))).normalized()
            deep=min(1,max(0,(p.z-lo)/(hi-lo)));g=(.4+.68*deep)*R.uniform(.86,1.12);w=R.uniform(-.05,.09);s.card(p,n,size*R.uniform(.78,1.2),q,(g*(1+w)*hue[0],g*hue[1],g*(1-w*.5)*hue[2]),(d*.85+Vector((0,0,.4))+n*.2).normalized())
    def done(s):
        s.bm.faces.ensure_lookup_table();s.bm.faces.index_update();nn={f.index:v for f,v in s.NN.items()};me=bpy.data.meshes.new(s.n);s.bm.to_mesh(me);s.bm.free();ln=[tuple(x.vector) for x in me.corner_normals]
        for p in me.polygons:
            if p.index in nn:
                for li in p.loop_indices:ln[li]=tuple(nn[p.index])
        me.normals_split_custom_set(ln)
        for m in M:me.materials.append(m)
        o=bpy.data.objects.new(s.n,me);bpy.context.scene.collection.objects.link(o);print('PLANT',s.n,sum(len(p.vertices)-2 for p in me.polygons));return o
V=Vector
def fig(name,seed,H,Rr,n):
    p=Plant(name,seed);R=p.R;fork=V((R.uniform(-.4,.4),R.uniform(-.4,.4),H*.3));L=[]
    for k in range(10):
        a=k*2.4+R.random();r=Rr*math.sqrt((k+.2)/10)*.74;L.append((V((math.cos(a)*r,math.sin(a)*r,H*(.8-.34*(r/Rr)**1.5)+R.uniform(-.05,.05)*H)),Rr*R.uniform(.4,.56)))
    p.limb(p.curve(V((0,0,-.8)),fork,.15),.05*H,.036*H,8)
    for c,_ in L[::2]:p.limb(p.curve(fork,c-V((0,0,.5)),.5),.024*H,.007*H,5)
    p.crown(L,n,1.5,0,.82,.6,(.86,.92,.86),H*.38,H*.95);return p.done()
def acacia(name,seed,H,n):
    p=Plant(name,seed);R=p.R;top=V((R.uniform(-1.4,1.4),R.uniform(-1,1),H*.66));L=[];p.limb(p.curve(V((0,0,-.8)),top,.5,7),.026*H,.014*H,8,(.3,.28,.24))
    for k in range(9):
        a=k*2.4+R.random();r=H*.3*math.sqrt((k+.3)/9);z=H*(.95-.05*(k%3))-r*.32;c=top+V((math.cos(a)*r*1.15,math.sin(a)*r*1.15,z-top.z));L.append((c,H*R.uniform(.105,.15)));p.limb(p.curve(top-V((0,0,H*.12*R.random())),c-V((0,0,.3)),.5),.009*H,.003*H,5,(.27,.25,.21))
    p.crown(L,n,1.75,1,.3,.35,(1.05,1.05,.95),H*.74,H*.99);return p.done()
def almond(name,seed,H,lean,n):
    p=Plant(name,seed);R=p.R;top=V((lean,R.uniform(-.4,.4),H*.86));P=[V((lean*(k/7)**1.7,.25*math.sin(k*.9+seed),-.8+(H*.86+.8)*k/7)) for k in range(8)];p.limb(P,.052*H,.02*H,8,(.19,.165,.135));L=[]
    for j in range(3):
        z=.5+.19*j;b=P[min(7,int(z*7.6)+1)]
        for k in range(4):
            a=k*1.571+j*.8+R.uniform(-.3,.3);r=H*(.48-.12*j)*R.uniform(.8,1.1);c=V((b.x+math.cos(a)*r,b.y+math.sin(a)*r,b.z+H*.06));L.append((c,H*.17));p.limb(p.curve(b,c,.18,3),.013*H,.005*H,5,(.18,.155,.125))
    L.append((top+V((0,0,.3)),H*.18));p.crown(L,n,1.25,2,.32,.4,(1.06,1.0,.9),H*.48,H);return p.done()
def scrub(name,seed,r,n,q):
    p=Plant(name,seed);L=[(V((p.R.uniform(-.6,.6)*r,p.R.uniform(-.6,.6)*r,r*.22)),r*p.R.uniform(.45,.75)) for _ in range(5)];p.crown(L,n,.72,q,.72,.6,(.95,1,.85),-.1*r,r*.85);return p.done()
def vine(name,seed,W,D,n):
    p=Plant(name,seed);R=p.R # hangs down from the origin, against a wall that faces -y in here
    for k in range(n):
        x=(k+.5)/n*W-W/2+R.uniform(-.3,.3);edge=1-abs((k+.5)/n*2-1);drop=D*R.uniform(.35,1)*(.45+.55*edge);w=R.uniform(.9,1.3);y=R.uniform(-.25,.1);seg=max(2,round(drop/2.2));prev=None;tone=R.uniform(.62,1.08)
        for s_ in range(seg+1):
            t=s_/seg;c=V((x+.18*math.sin(t*5+k),y-.35*math.sin(min(1,t*1.6)*1.57)-.1*math.sin(t*4+k),.7-drop*t+.5*math.sin(k*2.3)*(1-t)));ww=w*(.55+.6*math.sin(min(1,t*2.2)*1.57))*(1-.5*t);a,b=p.bm.verts.new(c-V((ww,.12*(k%2),0))),p.bm.verts.new(c+V((ww,-.12*(k%2),0)))
            if prev:
                f=p.bm.faces.new([prev[0],prev[1],b,a]);f.material_index=1;f.smooth=True;p.NN[f]=V((0,-.85,.52)).normalized();e=(s_-1)%2;g=tone*(1.05-.35*t)
                for l,(u,v) in zip(f.loops,((0,0),(1,0),(1,1),(0,1))):l[p.col]=(g,g*1.02,g*.9,1);l[p.uv].uv=(.5+.004+u*.492,.504+v*.492)
            prev=(a,b)
    return p.done()
fig('fig_0',3,9.5,4.8,96);fig('fig_1',9,7,3.7,72);acacia('acacia_0',5,17,84);acacia('acacia_1',14,12.5,66);almond('almond_0',4,7.2,2.6,86);almond('almond_1',11,5.8,1.2,70);scrub('scrub_0',6,1.7,30,0);scrub('scrub_1',8,1.4,26,2);vine('vine_0',2,5.2,11,9);vine('vine_1',7,3.4,7,6)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
