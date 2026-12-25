# Coconut palms with modelled leaflets (no cards). blender -b -P tools/palm.py -- out.glb
import bpy, bmesh, sys, math, random
from mathutils import Vector, Quaternion
out=sys.argv[sys.argv.index('--')+1];FAR='far' in out
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n,rough):
    m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=rough
    v=m.node_tree.nodes.new('ShaderNodeVertexColor');v.layer_name='Col';m.node_tree.links.new(v.outputs['Color'],b.inputs['Base Color']);m.use_backface_culling=False;return m
M=[mat('palm_trunk',.85),mat('palm_leaf',.5)]
def palm(i,seed,H,lean,nf):
    R=random.Random(seed);bm=bmesh.new();col=bm.loops.layers.float_color.new('Col')
    def face(vs,c,mi,sm=True):
        try:f=bm.faces.new(vs)
        except ValueError:return
        f.material_index=mi;f.smooth=sm
        for l,k in zip(f.loops,c):l[col]=(*k,1)
    # trunk: sweeps out from the root, then straightens towards the light
    N=8 if FAR else 34;S=5 if FAR else 9;az=0.0;P=[]
    for k in range(N+1):
        t=k/N;x=lean*(1-(1-t)**2.1);P.append(Vector((x*math.cos(az)+.12*math.sin(t*5+seed),.16*math.sin(t*3.1+seed*2),H*t-.6)))
    prev=None
    for k,p in enumerate(P):
        t=k/N;d=(P[min(k+1,N)]-P[max(k-1,0)]).normalized();q=Vector((0,0,1)).rotation_difference(d)
        r=(.11*(1-t)**.7+.095)+.2*math.exp(-t*18);r*=1 if FAR else 1.07 if k%2 else .965;r+=.05*max(0,t-.93)/.07
        ring=[];cs=[]
        for s in range(S):
            a=s/S*math.tau;ring.append(bm.verts.new(p+q@Vector((math.cos(a)*r,math.sin(a)*r,0))))
            g=.30+.10*R.random()+(-.09 if k%2 else .05)-.13*math.exp(-t*9);cs.append((g*1.02,g*.90,g*.75))
        if prev:
            for s in range(S):
                n=(s+1)%S;face([prev[0][s],prev[0][n],ring[n],ring[s]],[prev[1][s],prev[1][n],cs[n],cs[s]],0)
        prev=(ring,cs)
    top=P[-1]
    # coconuts
    for c in range(0 if FAR else R.randint(4,7)):
        a=R.random()*math.tau;o=top+Vector((math.cos(a)*.27,math.sin(a)*.27,-.22-.14*R.random()));b=bmesh.ops.create_icosphere(bm,subdivisions=1,radius=.13)
        for v in b['verts']:v.co=v.co*Vector((1,1,1.2)) if False else Vector((v.co.x,v.co.y,v.co.z*1.2))+o
        for f in {f for v in b['verts'] for f in v.link_faces}:
            f.material_index=0;f.smooth=True
            for l in f.loops:l[col]=(.22,.17,.07,1) if c%2 else (.20,.24,.06,1)
    for f in range(nf):
        if FAR and f%4==3:continue
        a=f*2.39996+R.uniform(-.2,.2);age=f/nf  # youngest stand up, oldest hang
        el=math.radians(74-112*age+R.uniform(-8,8));L=R.uniform(3.7,4.7)*(1-.22*abs(age-.45));droop=R.uniform(.9,1.25)*(.75+.7*age)
        seg=5 if FAR else 15;pts=[];p=top+Vector((0,0,.08));e=el
        for k in range(seg+1):
            pts.append(p.copy());p=p+Vector((math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e)))*(L/seg);e-=droop/seg*(.5+1.35*k/seg)
        side=Vector((-math.sin(a),math.cos(a),0));tw=R.uniform(-.35,.35)
        dead=age>.86;hue=R.uniform(-.02,.03)
        def leafc(t,tip):
            if dead:base=(.30,.20,.085)
            else:base=(.075+.05*age+hue+.07*tip,.155+.045*(1-age)+.07*tip,.022+.012*tip)
            s=.55+.45*min(1,t*2.4);return tuple(max(0,x*s) for x in base)
        # rachis
        rp=None
        for k,pp in enumerate(pts):
            w=.045*(1-k/seg)+.008;vs=[bm.verts.new(pp+side*w),bm.verts.new(pp-side*w),bm.verts.new(pp-Vector((0,0,w*1.3)))]
            if rp:
                c=(.20,.21,.07)
                for x in range(3):y=(x+1)%3;face([rp[x],rp[y],vs[y],vs[x]],[c]*4,1)
            rp=vs
        n=8 if FAR else 27
        for j in range(n):
            t=.12+.88*(j+.5)/n;x=t*seg;k=min(int(x),seg-1);pp=pts[k].lerp(pts[k+1],x-k);d=(pts[k+1]-pts[k]).normalized();upv=side.cross(d).normalized()
            if upv.z<0:upv=-upv
            ln=(1.02*math.sin(math.pi*min(1,t*.86+.13))**.75+.10)*R.uniform(.88,1.1)*(L/4.3);wd=(.15 if FAR else .052)*(1.15-.5*t)
            for sg in(1,-1):
                if R.random()<.035:continue
                sw=math.radians(52-22*t);o=(d*math.sin(math.radians(90)-sw*1.0)*.75+side*sg*math.sin(sw)*1.05+upv*(.32-.25*age+tw*sg*.3)).normalized()
                hang=Vector((0,0,-1))*(.30+.45*age)*ln
                p0=pp;p1=pp+o*ln*.55+hang*.22;p2=pp+o*ln*.93+hang*1.0
                q=d*wd;c0,c1,c2=leafc(t,0),leafc(t,.45),leafc(t,1)
                v=[bm.verts.new(p0-q*.6),bm.verts.new(p0+q*.6),bm.verts.new(p1+q),bm.verts.new(p1-q),bm.verts.new(p2)]
                face([v[0],v[1],v[2],v[3]],[c0,c0,c1,c1],1);face([v[3],v[2],v[4]],[c1,c1,c2],1)
    me=bpy.data.meshes.new(f'palm{i}');bm.to_mesh(me);bm.free()
    for m in M:me.materials.append(m)
    o=bpy.data.objects.new(f'palm{i}',me);bpy.context.scene.collection.objects.link(o);print('PALM',i,sum(len(p.vertices)-2 for p in me.polygons));return o
obs=[palm(0,3,9.5,2.6,22),palm(1,8,7.2,3.6,20),palm(2,15,12.0,1.7,24)]
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
sc=bpy.context.scene
for i,o in enumerate(obs):o.location.x=i*9
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.65,.9,1)
s=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN'));s.data.energy=5;s.rotation_euler=(.7,.3,.6);sc.collection.objects.link(s)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);sc.camera=cam;cam.location=(10,-29,5);cam.rotation_euler=(math.radians(91),0,0);cam.data.lens=40
sc.render.engine='BLENDER_EEVEE';sc.eevee.taa_render_samples=16;sc.render.resolution_x=1100;sc.render.resolution_y=560;sc.render.filepath=out.replace('.glb','.png');bpy.ops.render.render(write_still=True)
