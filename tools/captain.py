# The captain: black cap, charcoal tee, loose white trousers. Three poses. blender -b -P tools/captain.py -- out.glb [png]
import bpy,sys,math,random
from mathutils import Vector as V,noise
a=sys.argv[sys.argv.index('--')+1:];out=a[0];bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
def mat(n,c,r):
    m=bpy.data.materials.new(n);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=r;m.use_backface_culling=False;return m
M=dict(skin=mat('cap_skin',(.30,.165,.10),.62),tee=mat('cap_tee',(.028,.030,.034),.92),trouser=mat('cap_trouser',(.72,.69,.62),.95),cap=mat('cap_cap',(.010,.010,.012),.8),hair=mat('cap_hair',(.012,.009,.008),.7))
def blob(name,kind,parts,res=.014,fold=0,seed=0):
    """parts: capsules (a,b,ra,rb,flat) strung with overlapping balls, then skinned"""
    mb=bpy.data.metaballs.new(name);mb.resolution=res;mb.threshold=.35;o=bpy.data.objects.new(name,mb);sc.collection.objects.link(o)
    for p,q,ra,rb,flat in parts:
        L=(q-p).length;n=max(1,round(L/(min(ra,rb)*.42)))
        for k in range(n+1):
            t=k/n;e=mb.elements.new(type='ELLIPSOID');e.co=p.lerp(q,t);r=ra+(rb-ra)*t;e.radius=r*1.42;e.size_x=1;e.size_y=flat;e.size_z=1;e.stiffness=2.2
    bpy.context.view_layer.update();me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o)
    m=bpy.data.objects.new(name,me);sc.collection.objects.link(m);me.materials.clear();me.materials.append(M[kind])
    if fold:
        me.update();N=[v.normal.copy() for v in me.vertices]
        for v,n in zip(me.vertices,N):
            c=v.co;w=noise.noise(V((c.x*13+seed,c.y*13,c.z*2.2)))*.75+noise.noise(V((c.x*30,c.y*30,c.z*7+seed)))*.35;v.co+=n*w*fold
    for f in me.polygons:f.use_smooth=True
    return m
def ball(name,kind,c,s,rot=(0,0,0),seg=28):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=seg//2,location=c,rotation=rot);o=bpy.context.object;o.scale=s;o.name=name;o.data.materials.append(M[kind])
    for f in o.data.polygons:f.use_smooth=True
    return o
def captain(name,J,look=(0,0),tilt=0):
    """J: joints in metres, z up, facing -y"""
    P=[];L,R=J['L'],J['R'];hip,chest,neck=J['hip'],J['chest'],J['neck'];sh=J.get('side',V((.158,0,0)))
    legs=[]
    for s,k in((1,L),(-1,R)):
        h=hip+V((.085*s,0,0));legs+=[(h+V((0,0,.02)),k['knee'],.098,.088,.95),(k['knee'],k['ankle']+V((0,0,-.03)),.088,.108,.98)]
    legs.append((hip+V((-.06,0,.05)),hip+V((.06,0,.05)),.105,.105,.80));t_=blob(name+'_trouser','trouser',legs,.015,.019,3);hem=min(L['ankle'].z,R['ankle'].z)+.012
    for v in t_.data.vertices:v.co.z=max(v.co.z,hem+.006*math.sin(v.co.x*40))
    P.append(t_)
    up=(chest-hip).normalized();tee=[(hip+V((s*.062,0,0))-up*.03,chest+V((s*.066,0,-.02)),.142,.128,.80) for s in(1,-1)]+[(chest+V((-.085,0,.1)),chest+V((.085,0,.1)),.080,.080,.86)]
    for s,k in((1,L),(-1,R)):
        S=chest+sh*s+V((0,0,.135));tee+=[(S-sh*s*.4,S-V((0,0,.012)),.062,.060,1),(S-V((0,0,.012)),S.lerp(k['elbow'],.55),.062,.071,.95)]
    t_=blob(name+'_tee','tee',tee,.013,.013,7)
    for v in t_.data.vertices:
        q=(v.co-hip).dot(up)
        if q<-.075:v.co-=up*(q+.075)
    P.append(t_)
    sk=[(neck+V((0,.005,-.07)),neck+V((0,-.01,.07)),.055,.054,1)]
    for s,k in((1,L),(-1,R)):
        S=chest+sh*s+V((0,0,.135));d=(k['hand']-k['wrist']);sk+=[(S.lerp(k['elbow'],.45),k['elbow'],.046,.040,1),(k['elbow'],k['wrist'],.041,.027,1),(k['wrist'],k['hand'],.030,.036,.62),(k['hand'],k['hand']+d.normalized()*.075,.030,.017,.6)]
        toe=k.get('toe',V((0,-.17,-.055)));sk+=[(k['ankle']+V((0,.02,.03)),k['ankle']+V((0,.03,-.045)),.042,.040,1),(k['ankle']+V((0,.02,-.05)),k['ankle']+toe,.040,.030,1)]
    P.append(blob(name+'_skin','skin',sk,.012))
    # head, turned as one piece
    H=bpy.data.objects.new(name+'_head',None);sc.collection.objects.link(H);H.location=neck+V((0,-.02,.055));H.rotation_euler=(look[0],tilt,look[1]);hp=[]
    face=blob(name+'_face','skin',[(V((0,.012,.125)),V((0,.012,.125)),.092,.092,1.1),(V((0,-.035,.055)),V((0,-.045,.03)),.062,.048,1),(V((0,-.098,.092)),V((0,-.108,.075)),.014,.017,1)],.009);hp.append(face)
    for s in(1,-1):hp.append(ball(name+'_ear','skin',(.088*s,.02,.1),(.014,.026,.034),(0,.2*s,0),12))
    hp.append(blob(name+'_hair','hair',[(V((-.05,.052,.11)),V((.05,.052,.11)),.062,.062,1),(V((-.03,.072,.06)),V((.03,.072,.06)),.04,.04,1)],.011,.006,2))
    crown=ball(name+'_crown','cap',(0,.012,.152),(.108,.122,.094));me=crown.data
    for v in me.vertices:
        if v.co.z<-.08:v.co.z=-.08+(v.co.z+.08)*.12
    hp.append(crown)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=18,y_subdivisions=12,size=1);b=bpy.context.object;b.name=name+'_brim';b.data.materials.append(M['cap'])
    for v in b.data.vertices:
        u=v.co.x*2;w=.5-v.co.y;x=u*.088*(1-.18*w);v.co=V((x,-.075-.112*w*math.sqrt(max(0,1-.42*u*u))+.045*u*u*(1-w),.142-.030*w-.034*u*u))
    so=b.modifiers.new('s','SOLIDIFY');so.thickness=.006
    for f in b.data.polygons:f.use_smooth=True
    hp.append(b)
    for o in hp:o.parent=H
    bpy.context.view_layer.update();P+=hp
    dg=bpy.context.evaluated_depsgraph_get();done=[]
    for o in P:
        e=o.evaluated_get(dg);me=bpy.data.meshes.new_from_object(e);me.transform(o.matrix_world);n=bpy.data.objects.new(o.name,me);sc.collection.objects.link(n);done.append(n)
    for o in P+[H]:bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in done:
        o.select_set(True);bpy.context.view_layer.objects.active=o
        n=len(o.data.polygons);lim=dict(trouser=1500,tee=1300,skin=1500).get(o.name.split('_')[-1],380)
        if n>lim:d=o.modifiers.new('d','DECIMATE');d.ratio=lim/n;bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.join();o=bpy.context.object;o.name=o.data.name=name;print('CAPTAIN',name,sum(len(p.vertices)-2 for p in o.data.polygons));return o
J=lambda **k:k
stand=captain('stand',J(hip=V((0,0,.93)),chest=V((.01,.02,1.27)),neck=V((.012,.0,1.51)),L=J(knee=V((.115,-.02,.50)),ankle=V((.135,.03,.075)),elbow=V((.265,.03,1.13)),wrist=V((.255,-.05,.89)),hand=V((.235,-.075,.81))),R=J(knee=V((-.10,-.05,.50)),ankle=V((-.12,-.05,.075)),elbow=V((-.26,.05,1.13)),wrist=V((-.285,-.01,.88)),hand=V((-.28,-.03,.80)))),(.42,.25))
hat=captain('hat',J(hip=V((0,0,.93)),chest=V((-.01,.015,1.27)),neck=V((-.012,-.01,1.51)),L=J(knee=V((.10,-.03,.50)),ankle=V((.125,.0,.075)),elbow=V((.27,.03,1.14)),wrist=V((.245,-.09,.91)),hand=V((.225,-.13,.84))),R=J(knee=V((-.12,-.01,.50)),ankle=V((-.15,.05,.075)),elbow=V((-.33,-.20,1.50)),wrist=V((-.17,-.20,1.69)),hand=V((-.10,-.14,1.735)))),(.30,-.55))
sit=captain('sit',J(hip=V((0,.05,.10)),chest=V((0,.0,.46)),neck=V((0,-.05,.70)),L=J(knee=V((.13,-.42,.10)),ankle=V((.13,-.47,-.33)),toe=V((0,-.15,-.09)),elbow=V((.27,-.02,.33)),wrist=V((.17,-.22,.22)),hand=V((.13,-.29,.215))),R=J(knee=V((-.12,-.42,.10)),ankle=V((-.10,-.42,-.33)),toe=V((0,-.15,-.09)),elbow=V((-.28,.10,.32)),wrist=V((-.27,.22,.09)),hand=V((-.27,.25,.02)))),(.38,.1))
for o in sc.objects:o.select_set(o in(stand,hat,sit))
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True)
if len(a)>1:
    hat.location.x=1.1;sit.location=(2.2,0,.6);w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.42,.52,1)
    s=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN'));s.data.energy=4;s.rotation_euler=(.9,.1,-.9);sc.collection.objects.link(s)
    cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);sc.camera=cam;cam.location=(-1.6,-5.2,1.35);cam.rotation_euler=(math.radians(86),0,math.radians(-27));cam.data.lens=52
    sc.render.engine='BLENDER_EEVEE';sc.eevee.taa_render_samples=24;sc.render.resolution_x=1200;sc.render.resolution_y=720;sc.render.filepath=a[1];bpy.ops.render.render(write_still=True)
