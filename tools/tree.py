# Broadleaf jungle trees and bushes, every leaf a real (big) leaf. blender -b -P tools/tree.py -- out.glb
import bpy,bmesh,sys,math,random,os;sys.dont_write_bytecode=True
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector
from wood import Wood,bend,runs
out=sys.argv[sys.argv.index('--')+1];FAR='far' in out;bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n,r):
    m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=r;v=m.node_tree.nodes.new('ShaderNodeVertexColor');v.layer_name='Col';m.node_tree.links.new(v.outputs['Color'],b.inputs['Base Color']);m.use_backface_culling=False;return m
M=[mat('tree_bark',.95),mat('tree_leaf',.55)]
def tree(i,seed,H,R0,lobes,leaves,size,trunk=True):
    R=random.Random(seed);NN=[];bm=bmesh.new();col=bm.loops.layers.float_color.new('Col')
    def put(vs,c,mi):
        f=bm.faces.new(vs);f.material_index=mi;f.smooth=True
        for l,k in zip(f.loops,c):l[col]=(*k,1)
    L=[]
    for k in range(lobes):
        a=k*2.39996+R.random();r=R0*math.sqrt((k+.3)/lobes)*.72;z=H*(.86-.40*(r/R0)**1.6)+R.uniform(-.07,.07)*H;L.append((Vector((math.cos(a)*r*1.12,math.sin(a)*r*1.12,z)),R0*R.uniform(.40,.58)))
    if trunk:
        f=Vector((R.uniform(-.3,.3),R.uniform(-.3,.3),H*.45));w=Wood(bm,col,random.Random(seed+90));r0=.034*H;tone=(.17,.147,.116);g0=-.36 # the ground
        for _ in range(24+15*len(L[::2])):R.random() # the crowns were dealt with these spent on bark: keep them as they grew
        ax=lambda z:Vector((f.x*max(0,z/f.z)**1.5+.012*H*math.sin(max(0,z-g0)*.9+seed),f.y*max(0,z/f.z)**1.5+.012*H*math.sin(max(0,z-g0)*.7+seed*2),z));P=[ax(z) for z in(-.6,g0,g0+.22,g0+.55,g0+1.1,f.z*.55,f.z)]+bend(ax(f.z),Vector((0,0,H*.1)),L[0][0]-Vector((0,0,.4)),Vector((0,0,.5)),2)[1:];n=len(P)-1
        w.tube(P,lambda k:r0*(1-.76*(k/n)**2.5),lambda k:12 if k<=4 else 6,tone,(4,1.0,r0*1.5+.1),g0);a0=w.R.uniform(0,6.3)
        for k in range(1 if H<7 else 2):w.root(Vector((P[1].x,P[1].y,g0)),a0+k*2.5,r0*1.2,r0*w.R.uniform(1.6,3.2),tone)
        for k,(c,_) in enumerate(L[2::2]):at,d=runs(P,.67+.025*k);o=c-at;o.z=0;w.limb(at,d+o.normalized()*.6,c-Vector((0,0,.4)),r0*.5,r0*.14,3,5,tone)
        for v in bm.verts:v.co.z=max(v.co.z,-.61) # the world stands it by its lowest point
    uvl=bm.loops.layers.uv.new('UVMap')
    for k in range(leaves):
        c,r=L[k%lobes];d=Vector((R.gauss(0,1),R.gauss(0,1),R.gauss(.2,1.0))).normalized()
        if d.z<-.6:d.z*=-.4
        p=c+Vector((d.x*r,d.y*r,d.z*r*.8))*R.uniform(.62,1.0)
        n=(d+Vector((R.uniform(-.6,.6),R.uniform(-.6,.6),R.uniform(0,.9)))).normalized();t=n.orthogonal().normalized();b=n.cross(t);a=R.random()*6.28;t,b=t*math.cos(a)+b*math.sin(a),b*math.cos(a)-t*math.sin(a)
        s=size*R.uniform(.75,1.2);q=R.randrange(4);u0,v0=(q%2)*.5,(q//2)*.5;N_=(d*.85+Vector((0,0,.35))+n*.2).normalized()
        deep=min(1,max(0,(p.z-H*.42)/(H*.5)));g=(.42+.62*deep)*R.uniform(.86,1.1);w=R.uniform(-.06,.08);cc=(g*(1+w),g,g*(1-w*.5))
        vs=[bm.verts.new(p+t*x*s+b*y*s-n*(abs(x)+abs(y))*s*.16) for x,y in((-1,-1),(1,-1),(1,1),(-1,1))];mid=bm.verts.new(p+n*s*.1)
        for e in range(4):
            f=bm.faces.new([vs[e],vs[(e+1)%4],mid]);f.material_index=1;f.smooth=True;NN.append((len(bm.faces)-1,N_))
            for l,(x,y) in zip(f.loops,[((-1,-1),(1,-1),(1,1),(-1,1))[e],((-1,-1),(1,-1),(1,1),(-1,1))[(e+1)%4],(0,0)]):l[col]=(*cc,1);l[uvl].uv=(u0+.25+x*.235,v0+.25+y*.235)
    me=bpy.data.meshes.new(f'tree{i}');bm.to_mesh(me);bm.free()
    ln=[tuple(x.vector) for x in me.corner_normals];nn=dict(NN)
    for p_ in me.polygons:
        if p_.index in nn:
            for li in p_.loop_indices:ln[li]=tuple(nn[p_.index])
    me.normals_split_custom_set(ln)
    for m in M:me.materials.append(m)
    o=bpy.data.objects.new(f'tree{i}',me);bpy.context.scene.collection.objects.link(o);print('TREE',i,sum(len(p.vertices)-2 for p in me.polygons));return o
obs=[tree(0,2,8.5,3.7,9,92,1.35),tree(1,7,12,4.6,12,128,1.6),tree(2,12,6,3.1,7,70,1.2),tree(3,21,1.9,1.8,5,34,1.0,False)]
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_vertex_color='ACTIVE',export_all_vertex_colors=True)
