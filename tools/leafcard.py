# Photographs scanned plants from above into flat cards for tree canopies. blender -b -P tools/leafcard.py -- <raw models> <out dir>
import bpy,sys,math,random
from mathutils import Vector
src,out=sys.argv[sys.argv.index('--')+1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
bpy.ops.import_scene.gltf(filepath=f'{src}/pachira_aquatica_01/pachira_aquatica_01.gltf')
leaves=[o for o in sc.objects if o.type=='MESH' and 'leaves' in o.name];bark=[o for o in sc.objects if o.type=='MESH' and 'leaves' not in o.name]
for o in bark:o.hide_render=True
for o in leaves:o.hide_render=True
R=random.Random(4)
def emit(kind):
    for o in leaves:
        for m in o.data.materials:
            t=m.node_tree;om=next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL');b=next((n for n in t.nodes if n.type=='BSDF_PRINCIPLED'),None)
            e=t.nodes.get('E') or t.nodes.new('ShaderNodeEmission');e.name='E'
            tr=t.nodes.get('T') or t.nodes.new('ShaderNodeBsdfTransparent');tr.name='T';mx=t.nodes.get('M') or t.nodes.new('ShaderNodeMixShader');mx.name='M'
            if kind=='col':t.links.new(b.inputs['Base Color'].links[0].from_socket,e.inputs[0])
            else:
                g=t.nodes.get('G') or t.nodes.new('ShaderNodeNewGeometry');g.name='G';v=t.nodes.get('V') or t.nodes.new('ShaderNodeVectorMath');v.name='V';v.operation='MULTIPLY_ADD';v.inputs[1].default_value=(.5,.5,.5);v.inputs[2].default_value=(.5,.5,.5);t.links.new(g.outputs['Normal'],v.inputs[0]);t.links.new(v.outputs[0],e.inputs[0])
            a=b.inputs['Alpha'];
            if a.is_linked:t.links.new(a.links[0].from_socket,mx.inputs[0])
            else:mx.inputs[0].default_value=1
            t.links.new(tr.outputs[0],mx.inputs[1]);t.links.new(e.outputs[0],mx.inputs[2]);t.links.new(mx.outputs[0],om.inputs[0])
# four sprays, one a quadrant
for q in range(4):
    cx,cy=(q%2)*2-1,(q//2)*2-1
    for k in range(7 if q<3 else 5):
        o=leaves[(k+q)%4];n=o.copy();sc.collection.objects.link(n);n.hide_render=False
        bb=[Vector(c) for c in o.bound_box];c=sum(bb,Vector())/8;s=R.uniform(.74,1.08)/max((max(b[i] for b in bb)-min(b[i] for b in bb)) for i in range(3))
        a=k*2.4+q;r=.5*math.sqrt(k/7);n.rotation_mode='XYZ';n.rotation_euler=(R.uniform(-.5,.5),R.uniform(-.5,.5),R.random()*6.28)
        from mathutils import Matrix
        n.matrix_world=Matrix.Translation(Vector((cx+math.cos(a)*r,cy+math.sin(a)*r,-k*.12)))@n.rotation_euler.to_matrix().to_4x4()@Matrix.Scale(s,4)@o.matrix_world.to_3x3().to_4x4()@Matrix.Translation(-c)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=4;cam.location=(0,0,10)
sc.render.engine='CYCLES';sc.cycles.samples=12;sc.cycles.use_denoising=False;sc.cycles.transparent_max_bounces=24;sc.render.film_transparent=True;sc.render.resolution_x=sc.render.resolution_y=1024
sc.view_settings.view_transform='Raw' if False else 'Standard';sc.render.image_settings.color_mode='RGBA'
for k in('col',):
    emit(k);sc.view_settings.view_transform='Standard' if k=='col' else 'Raw';sc.render.filepath=f'{out}/leaf_{k}.png';bpy.ops.render.render(write_still=True)
