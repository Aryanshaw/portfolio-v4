# Broadleaf jungle trees and bushes, every leaf a real (big) leaf. blender -b -P tools/tree.py -- out.glb
import bpy,bmesh,sys,math,random
from mathutils import Vector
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
    def limb(a,b,r0,r1,n=6,s=4):
        prev=None;d=(b-a).normalized();u=d.orthogonal().normalized();v=d.cross(u)
        for k in range(s+1):
            t=k/s;c=a.lerp(b,t)+Vector((math.sin(t*4+seed),math.cos(t*3+seed),0))*.12*math.sin(t*math.pi)*H*.12;r=r0+(r1-r0)*t;ring=[bm.verts.new(c+(u*math.cos(x/n*math.tau)+v*math.sin(x/n*math.tau))*r) for x in range(n)]
            if prev:
                for x in range(n):y=(x+1)%n;g=.13+.05*R.random();put([prev[x],prev[y],ring[y],ring[x]],[(g*1.1,g*.95,g*.75)]*4,0)
            prev=ring
    if trunk:
        f=Vector((R.uniform(-.3,.3),R.uniform(-.3,.3),H*.45));limb(Vector((0,0,-.6)),f,.05*H*.62,.028*H,6,4)
        for c,_ in L[::2]:limb(f,c-Vector((0,0,.4)),.02*H,.006*H,5,3)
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
