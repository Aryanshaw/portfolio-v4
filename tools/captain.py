"""The captain: a real body in simulated clothes, one skinned figure a pose, each with a looping idle.
  Body from Blender Studio's Human Base Meshes 1.4.1 (CC0, blender.org/download/demo-files). Run the stages in order; each leaves its work in WORK.
    B="/Volumes/Blender/Blender.app/Contents/MacOS/Blender -b --disable-autoexec --factory-startup -P tools/captain.py --"
    $B rig WORK human_base_meshes_bundle.blend      body slimmed to 1.78 m, bones, weights, garments cut round him
    $B sim WORK POSE                                poses him and lets the cloth fall (stand hat lean hang knees read)
    $B skin WORK                                    skin, hair and cap: one atlas for every pose
    $B out WORK captain.glb                         folds baked, bones and idles made, exported; then node tools/optimize.mjs WORK captain
  Blender's metres: z up, he faces -y, his left is +x. z=0 is what he stands or sits on: soles, or the seat for `hang`."""
import bpy, sys, math, os, numpy as np
from mathutils import Matrix as Mx, Vector as V, Quaternion as Q, noise
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:]; stage, W = A[0], A[1]; 
sc = bpy.context.scene; pi = math.pi; rad = math.radians
SIDES = (('L', 1), ('R', -1))
PARENT = dict(pelvis=None, spine='pelvis', chest='spine', neck='chest', head='neck')
for s, _ in SIDES:
    PARENT.update({'clav.' + s: 'chest', 'arm.' + s: 'clav.' + s, 'fore.' + s: 'arm.' + s, 'hand.' + s: 'fore.' + s, 'thigh.' + s: 'pelvis', 'shin.' + s: 'thigh.' + s, 'foot.' + s: 'shin.' + s})
    for f in range(5):
        for k, c in enumerate('abc'): PARENT[f'f{f}{c}.{s}'] = f"f{f}{'abc'[k-1]}.{s}" if k else 'hand.' + s

def link(o): sc.collection.objects.link(o); return o
def active(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def modifier(o, kind, **k):
    m = o.modifiers.new(kind.lower(), kind)
    for a, b in k.items(): setattr(m, a, b)
    return m
def baked(o, name):
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world); me.name = name; return link(bpy.data.objects.new(name, me))
def coords(me): a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def put(me, c): me.vertices.foreach_set('co', np.asarray(c, np.float32).ravel()); me.update()
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def preview(path, views, res=(900, 1100), hide=(), lit=False):
    """Workbench pictures from round about, side by side."""
    for o in sc.objects: o.hide_render = o.name in hide or o.type == 'ARMATURE'
    if not sc.camera: sc.camera = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
    if lit:
        w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.42, .50, .62, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55; s = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))); s.data.energy = 3.6; s.data.angle = .02; s.data.color = (1, .88, .72); s.rotation_euler = (.85, .15, -.7); sc.view_settings.view_transform = 'AgX'
    sc.render.engine = 'BLENDER_EEVEE' if lit else 'BLENDER_WORKBENCH'; sh = sc.display.shading; sh.light = 'STUDIO'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = True; sh.color_type = 'MATERIAL'; sc.render.resolution_x, sc.render.resolution_y = res
    for i, (p, l, lens) in enumerate(views):
        c = sc.camera; c.location = p; c.rotation_euler = (V(l) - V(p)).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = lens; sc.render.filepath = f'{path}_{i}.png'; bpy.ops.render.render(write_still=True)
def paint(name, c):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.diffuse_color = (*c, 1); return m

# ------------------------------------------------------------------ the body, its bones, and clothes cut round it
def rig(src):
    with bpy.data.libraries.load(src) as (f, t): t.objects = ['GEO-body_male_realistic', 'GEO-body_male_realistic.eye.L', 'GEO-body_male_realistic.eye.R']
    src_ = list(t.objects)
    for o in src_: link(o)
    k = 1.78 / 1.69; T = Mx.Scale(k, 4) @ Mx.Translation((2.2645, 0, .006)); got = {}
    for name, lv in (('body', 0), ('fine', 2)):
        m = src_[0].modifiers[0]; m.levels = m.sculpt_levels = m.render_levels = lv; got[name] = baked(src_[0], name); got[name].data.transform(T)
    for n, o in (('eyeL', src_[1]), ('eyeR', src_[2])): got[n] = baked(o, n); got[n].data.transform(T)
    for o in src_: bpy.data.objects.remove(o)
    body = got['body']; me = body.data; co = coords(me); fs = np.array([a.value for a in me.attributes['.sculpt_face_set'].data])
    ring = {}
    for f in me.polygons: ring.setdefault(int(fs[f.index]), set()).update(f.vertices)
    j = lambda a, b: V(co[list(ring[a] & ring[b])].mean(0)); mid = lambda a: V(co[list(ring[a])].mean(0))
    J = dict(pelvis=((0, .01, .96), (0, .01, 1.06)), spine=((0, .01, 1.06), (0, .005, 1.22)), chest=((0, .005, 1.22), (0, .025, 1.48)), neck=((0, .025, 1.48), (0, -.005, 1.595)), head=((0, -.005, 1.595), (0, -.02, 1.78)))
    L = {'clav': ((.02, .0, 1.455), (.18, .02, 1.425)), 'arm': ((.18, .02, 1.425), (.298, .024, 1.16)), 'fore': ((.298, .024, 1.16), (.396, -.072, .925)), 'thigh': ((.095, .0, .93), (.157, .02, .485)), 'shin': ((.157, .02, .485), (.187, .055, .10)), 'foot': ((.187, .055, .10), (.25, -.12, .015))}
    kn = {0: (80, 81, 82, 83), 1: (76, 77, 78, 79), 2: (72, 73, 74, 75), 3: (68, 69, 70, 71), 4: (64, 65, 66, 67)}
    L['hand'] = (L['fore'][1], tuple(j(9, 72)))
    for f, (a, b, c, d) in kn.items():
        p = [j(9, a), j(a, b), j(b, c), mid(d)]
        for i, n in enumerate('abc'): L[f'f{f}{n}'] = (tuple(p[i]), tuple(p[i + 1]))
    SH = -.014 # and shoulders a little narrower than a swimmer's
    arm = bpy.data.armatures.new('rig'); ao = link(bpy.data.objects.new('rig', arm)); active(ao); bpy.ops.object.mode_set(mode='EDIT')
    for n, p in PARENT.items():
        b = arm.edit_bones.new(n); s = 1 if n.endswith('.L') else -1; h, t = J[n] if n in J else L[n[:-2]]
        b.head, b.tail = [(V(q) if n in J else V((q[0] * s, q[1], q[2]))) for q in (h, t)]
        if p: b.parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    for n in ('eyeL', 'eyeR'): got[n].vertex_groups.new(name='head').add(range(len(got[n].data.vertices)), 1, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active = ao; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    w = weights(body); print('WEIGHTS none:', int((w.sum(1) < .5).sum()), 'of', len(w))
    # slimmer, bone by bone, about each bone's own line
    names = [g.name for g in body.vertex_groups]; w /= np.maximum(w.sum(1, keepdims=True), 1e-6)
    S = dict(pelvis=(.90, .88), spine=(.86, .86), chest=(.90, .85), neck=(.90, .92), head=(1, 1), clav=(.95, .88), arm=(.80, .80), fore=(.86, .86), hand=(.96, .96), thigh=(.85, .85), shin=(.86, .86), foot=(1, 1))
    def slim(c, w):
        out = np.zeros_like(c)
        for i, n in enumerate(names):
            b = arm.bones[n]; h, t = np.array(b.head_local), np.array(b.tail_local); d = (t - h) / np.linalg.norm(t - h); base = n.split('.')[0]; sx, sy = S.get(base, S['hand'])
            r = c - h; ax = (r @ d)[:, None] * d; rr = r - ax; q = h + ax + rr * ([sx, sy, 1] if sx != sy else sx); q[:, 0] += (0 if '.' not in n or base in ('thigh', 'shin', 'foot') else (.5 if base == 'clav' else 1) * SH * (1 if n.endswith('L') else -1)); out += w[:, i:i + 1] * q
        return out
    for n in ('fine',): transfer(body, got[n])
    for o in (body, got['fine']):
        c = coords(o.data); w = weights(o, names); put(o.data, slim(c, w / np.maximum(w.sum(1, keepdims=True), 1e-6)))
    active(ao); bpy.ops.object.mode_set(mode='EDIT')
    for b in arm.edit_bones:
        n = b.name; base = n.split('.')[0]
        if '.' in n and base not in ('thigh', 'shin', 'foot'):
            s = SH * (1 if n.endswith('L') else -1)
            if base == 'clav': b.tail.x += s
            else: b.head.x += s; b.tail.x += s
    bpy.ops.object.mode_set(mode='OBJECT')
    # which way each limb folds, kept in the bone's own axes so it survives any pose
    for s, k in SIDES:
        B = arm.bones; put_ref = lambda n, d: B[n].__setitem__('ref', (B[n].matrix_local.to_3x3().inverted() @ V(d).normalized())[:])
        put_ref('arm.' + s, (-.4 * k, -1, .1)); put_ref('fore.' + s, (-.4 * k, -1, .1)); put_ref('thigh.' + s, (.12 * k, -1, 0)); put_ref('shin.' + s, (.12 * k, -1, 0))
        h = B['hand.' + s]; d = (B['f2a.' + s].head_local - h.head_local).normalized(); n = (B['f1a.' + s].head_local - B['f4a.' + s].head_local).cross(d); n = n if n.x * k < 0 else -n; put_ref('hand.' + s, n)
        h['dir'] = (h.matrix_local.to_3x3().inverted() @ d)[:]
    # stand him like a tailor's dummy, arms out: that is how the clothes are cut, and where every simulation starts
    R = Rig(ao); M = R.start()
    for s, k in SIDES:
        a = rad(18); d = V((math.cos(a) * k, .02, -math.sin(a))); h = M['arm.' + s].translation
        R.aim(M, 'arm.' + s, h + d); R.aim(M, 'fore.' + s, M['fore.' + s].translation + d); R.hand(M, s, d, V((0, -.25, -1)))
    R.pose(M); out = {}
    for n in ('body', 'fine', 'eyeL', 'eyeR'):
        o = got[n]
        if not any(m.type == 'ARMATURE' for m in o.modifiers): modifier(o, 'ARMATURE', object=ao)
        out[n] = baked(o, n + '_'); bpy.data.objects.remove(o); out[n].name = n
    refs = {b.name: {k: b[k][:] for k in b.keys()} for b in arm.bones}; active(ao); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(); bpy.ops.object.mode_set(mode='OBJECT')
    for n, d in refs.items():
        for k, v in d.items(): arm.bones[n][k] = v
    for o in out.values(): modifier(o, 'ARMATURE', object=ao); o.data.materials.clear(); o.data.materials.append(paint('skin', (.45, .27, .18)))
    garments(out['body'], ao); bpy.ops.wm.save_as_mainfile(filepath=W + '/rig.blend')
    preview(W + '/p_rig', [((-1.6, -3.4, 1.2), (0, 0, .95), 50), ((.2, 3.6, 1.2), (0, 0, .95), 50), ((3.4, -.6, 1.2), (0, 0, .95), 50)], hide=('fine',))

def weights(o, names=None):
    names = names or [g.name for g in o.vertex_groups]; ix = {o.vertex_groups[n].index: i for i, n in enumerate(names) if n in o.vertex_groups}; w = np.zeros((len(o.data.vertices), len(names)))
    for v in o.data.vertices:
        for g in v.groups:
            if g.group in ix: w[v.index, ix[g.group]] = g.weight
    return w
def transfer(a, b):
    """b takes its bone weights from the nearest skin of a"""
    b.vertex_groups.clear(); active(b); m = modifier(b, 'DATA_TRANSFER', object=a, use_vert_data=True, data_types_verts={'VGROUP_WEIGHTS'}, vert_mapping='POLYINTERP_NEAREST', layers_vgroup_select_src='ALL', layers_vgroup_select_dst='NAME'); bpy.ops.object.datalayout_transfer(modifier=m.name); bpy.ops.object.modifier_apply(modifier=m.name)

class Rig:
    """Poses worked out here, in armature space, rather than with constraints: the same code sets a pose and breathes it."""
    def __init__(s, ao): s.ao = ao; s.b = ao.data.bones; s.rest = {n: s.b[n].matrix_local.copy() for n in PARENT}
    def start(s): return {n: m.copy() for n, m in s.rest.items()}
    def kids(s, n): return [c for c, p in PARENT.items() if p == n]
    def move(s, M, n, T):
        """n and all that hangs from it"""
        M[n] = T @ M[n]
        for c in s.kids(n): s.move(M, c, T)
    def turn(s, M, n, r, at=None): h = at or M[n].translation; s.move(M, n, Mx.Translation(h) @ r.to_4x4() @ Mx.Translation(-h))
    def euler(s, M, n, x=0, y=0, z=0): s.turn(M, n, (Mx.Rotation(z, 3, 'Z') @ Mx.Rotation(y, 3, 'Y') @ Mx.Rotation(x, 3, 'X')))
    def aim(s, M, n, to, face=None, k=1):
        h = M[n].translation.copy(); d = (V(to) - h).normalized(); s.turn(M, n, M[n].col[1].to_3d().rotation_difference(d).to_matrix())
        if face is not None:
            r = (M[n].to_3x3() @ V(s.b[n]['ref'])); r = (r - d * r.dot(d)).normalized(); f = V(face); f = (f - d * f.dot(d))
            if f.length > 1e-4: f.normalize(); a = math.atan2(r.cross(f).dot(d), r.dot(f)); s.turn(M, n, Mx.Rotation(a * k, 3, d))
    def bend(s, M, a, b, c, to, pole):
        """two bones reaching for a point, folding towards the pole; straight at it if it is too far"""
        h = M[a].translation.copy(); l1 = (s.rest[b].translation - s.rest[a].translation).length; l2 = (s.rest[c].translation - s.rest[b].translation).length; v = V(to) - h; D = min(v.length, (l1 + l2) * .9995); v.normalize()
        x = (l1 * l1 - l2 * l2 + D * D) / (2 * D); y = math.sqrt(max(0, l1 * l1 - x * x)); p = V(pole) - v * V(pole).dot(v); p.normalize(); k = h + v * x + p * y; return k, h + v * D, p
    def leg(s, M, side, ankle, pole, yaw=0, pitch=0, roll=0):
        k, e, p = s.bend(M, 'thigh.' + side, 'shin.' + side, 'foot.' + side, ankle, pole); s.aim(M, 'thigh.' + side, k, p); s.aim(M, 'shin.' + side, e, p)
        f = 'foot.' + side; h = M[f].translation.copy(); r = Mx.Rotation(yaw, 3, 'Z') @ Mx.Rotation(pitch, 3, 'X') @ Mx.Rotation(roll, 3, 'Y'); T = Mx.Translation(h) @ r.to_4x4() @ Mx.Translation(-s.rest[f].translation); M[f] = T @ s.rest[f]
    def hand(s, M, side, d, n):
        """fingers along d, palm facing n; the forearm takes half of the twist, as the two bones in it do"""
        h = 'hand.' + side; d = V(d).normalized(); n = V(n); n = (n - d * n.dot(d)).normalized(); l = M[h].to_3x3(); d0 = l @ V(s.b[h]['dir']); n0 = l @ V(s.b[h]['ref']); fr = lambda d, n: Mx((d, n, d.cross(n))).transposed()
        r = fr(d, n) @ fr(d0, n0).inverted(); ax = M['fore.' + side].col[1].to_3d(); q = r.to_quaternion(); a = 2 * math.atan2(V((q.x, q.y, q.z)).dot(ax), q.w); a = (a + pi) % (2 * pi) - pi
        s.turn(M, 'fore.' + side, Mx.Rotation(a * .55, 3, ax)); l = M[h].to_3x3(); s.turn(M, h, fr(d, n) @ fr(l @ V(s.b[h]['dir']), l @ V(s.b[h]['ref'])).inverted())
    def arm(s, M, side, wrist, pole, d, n):
        k, e, p = s.bend(M, 'arm.' + side, 'fore.' + side, 'hand.' + side, wrist, pole); bent = (k - M['arm.' + side].translation).normalized().angle((e - k).normalized()); s.aim(M, 'arm.' + side, k, -p, min(1, bent / .5)); s.aim(M, 'fore.' + side, e); s.hand(M, side, d, n)
    def curl(s, M, side, c, spread=.11):
        """c: for thumb, index, middle, ring, little, how far each of the three joints closes"""
        h = 'hand.' + side; l = M[h].to_3x3(); d = l @ V(s.b[h]['dir']); n = l @ V(s.b[h]['ref']); ax = d.cross(n)
        for f in range(5):
            v = c[f]; v = v if isinstance(v, (tuple, list)) else (v, v * 1.1, v * .8)
            for q, x in zip('abc', v):
                b = f'f{f}{q}.{side}'; s.turn(M, b, Mx.Rotation(x, 3, ax if f else (ax * .45 + d * (-.9 if side == 'L' else .9)).normalized()))
            if f and spread: s.turn(M, f'f{f}a.{side}', Mx.Rotation((f - 2.4) * spread * (1 if side == 'L' else -1), 3, n))
    def pose(s, M, key=None):
        for n in PARENT:
            p = PARENT[n]; b = s.ao.pose.bones[n]; b.rotation_mode = 'QUATERNION'
            b.matrix_basis = s.rest[n].inverted() @ M[n] if not p else (s.rest[p].inverted() @ s.rest[n]).inverted() @ (M[p].inverted() @ M[n])
            if key is not None: b.keyframe_insert('rotation_quaternion', frame=key); b.keyframe_insert('location', frame=key)
        bpy.context.view_layer.update()

def tube(rings, n=40, pw=1):
    """rings of (centre, half width along u, half depth along v, u, v), closed at both ends"""
    vs, fs = [], []
    for c, a, b, u, v in rings: vs += [V(c) + V(u) * a * math.copysign(abs(math.cos(t)) ** pw, math.cos(t)) + V(v) * b * math.copysign(abs(math.sin(t)) ** pw, math.sin(t)) for t in np.linspace(0, 2 * pi, n, endpoint=False)]
    for r in range(len(rings) - 1): fs += [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for i in range(n)]
    fs += [tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))]; me = bpy.data.meshes.new('t'); me.from_pydata(vs, [], fs); return link(bpy.data.objects.new('t', me))
def union(parts, name, voxel=.012, smooth=14):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = name; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    modifier(o, 'REMESH', mode='VOXEL', voxel_size=voxel); modifier(o, 'SMOOTH', factor=.5, iterations=smooth); r = baked(o, name + '_'); bpy.data.objects.remove(o); r.name = name; return r
def cut(o, at, n, near=None, fill=False):
    """takes off what lies beyond a plane; near(co) limits which part"""
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); g = [f for f in bm.faces if near is None or near(f.calc_center_median())]; g = list({x for f in g for x in (*f.verts, *f.edges, f)})
    bmesh.ops.bisect_plane(bm, geom=g, plane_co=at, plane_no=n, dist=1e-4); bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median() - V(at)).dot(V(n)) > 0 and (near is None or near(f.calc_center_median()))], context='FACES')
    if fill: bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(o.data); bm.free()

def garments(body, ao):
    B = ao.data.bones; X, Y = V((1, 0, 0)), V((0, 1, 0)); skin = body.copy(); skin.data = body.data.copy(); link(skin); skin.modifiers.clear(); c = coords(skin.data); n = np.array([v.normal for v in skin.data.vertices]); put(skin.data, c + n * .010); skin2 = skin.copy(); skin2.data = skin.data.copy(); link(skin2)
    for o, planes in ((skin, [((0, 0, .98), (0, 0, -1)), ((0, 0, 1.57), (0, 0, 1)), ((.42, 0, 0), (1, 0, 0)), ((-.42, 0, 0), (-1, 0, 0))]), (skin2, [((0, 0, .62), (0, 0, -1)), ((0, 0, 1.10), (0, 0, 1)), ((.24, 0, 0), (1, 0, 0)), ((-.24, 0, 0), (-1, 0, 0))])):
        for at, no in planes: cut(o, at, no, fill=True)
    # the tee: boxy, dropped shoulder, sleeves nearly to the elbow
    parts = [skin, tube([((0, .012, z), w, d, X, Y) for z, w, d in ((.70, .228, .168), (.90, .224, .162), (1.10, .216, .150), (1.26, .210, .142), (1.36, .185, .120), (1.43, .115, .080))], pw=.8)]
    for s, k in SIDES:
        a, e = B['arm.' + s].head_local, B['fore.' + s].head_local; d = (e - a).normalized(); u = V((0, 1, 0)); v = d.cross(u).normalized(); parts.append(tube([(a + d * t, r, r * 1.12, u, v) for t, r in ((-.03, .066), (.03, .078), (.14, .090), (.36, .100))]))
    tee = union(parts, 'tee'); cut(tee, (0, 0, .795), (0, 0, -1)); cut(tee, (0, .0, 1.506), (0, -.50, 1), lambda p: abs(p.x) < .13)
    for s, k in SIDES:
        a, e = B['arm.' + s].head_local, B['fore.' + s].head_local; d = (e - a).normalized(); at = a + d * .235; cut(tee, at, d, lambda p, k=k: p.x * k > .2 and p.z > 1.15)
    # the trousers: high waist, wide straight leg, down to the heel
    parts = [skin2, tube([((0, .006, z), w, d, X, Y) for z, w, d in ((.80, .185, .135), (.90, .180, .132), (1.0, .160, .118), (1.12, .150, .112))])]
    for s, k in SIDES:
        h, kn, an = (B[q + s].head_local for q in ('thigh.', 'shin.', 'foot.')); f = lambda t: h.lerp(kn, t) if t < 1 else kn.lerp(an, t - 1); parts.append(tube([(f(t) + V((k * .006, 0, 0)), r, r2, X, Y) for t, r, r2 in ((.05, .100, .118), (.35, .106, .116), (.8, .112, .114), (1.2, .118, .120), (1.7, .124, .128), (2.2, .128, .134))]))
    tr = union(parts, 'trousers', smooth=10); cut(tr, (0, 0, 1.055), (0, 0, 1)); cut(tr, (0, 0, .046), (0, 0, -1))
    for o, n, col in ((tee, 1950, (.05, .052, .056)), (tr, 1950, (.78, .75, .69))):
        largest(o); manifold(o); active(o); r = bpy.ops.object.quadriflow_remesh(mode='FACES', target_faces=n, use_preserve_boundary=True, use_mesh_symmetry=False, seed=1); o.data.materials.clear(); o.data.materials.append(paint(o.name, col)); transfer(body, o)
        for f in o.data.polygons: f.use_smooth = True
        print('GARMENT', o.name, r, len(o.data.vertices), len(o.data.polygons), 'open edges', rims(o))
        modifier(o, 'ARMATURE', object=ao)
def largest(o):
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); seen = set(); best = []
    for v in bm.verts:
        if v in seen: continue
        st, isl = [v], []; seen.add(v)
        while st:
            q = st.pop(); isl.append(q)
            for e in q.link_edges:
                r = e.other_vert(q)
                if r not in seen: seen.add(r); st.append(r)
        if len(isl) > len(best): best = isl
    keep = set(best); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context='VERTS'); bm.to_mesh(o.data); bm.free()
def manifold(o):
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0025)
    for _ in range(6): # slivers and corners left hanging by a cut
        bad = [f for f in bm.faces if sum(e.is_boundary for e in f.edges) >= len(f.edges) - 1] + [f for e in bm.edges if len(e.link_faces) > 2 for f in e.link_faces] + [f for v in bm.verts if sum(e.is_boundary for e in v.link_edges) > 2 for f in v.link_faces]
        if not bad: break
        bmesh.ops.delete(bm, geom=list(set(bad)), context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
def rims(o):
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); n = sum(e.is_boundary for e in bm.edges); bm.free(); return n

# ------------------------------------------------------------------ poses, and the clothes that fall over them
CALM = (-.12, .08, .12, .17, .22); FLAT = (.05, -.16, -.14, -.12, -.10)
hang_arm = lambda k, x=.262, y=-.035, z=.895: ((x * k, y, z), (.45 * k, 1, 0), (-.02 * k, -.16, -1), (-1, .12 * k, 0) if k > 0 else (1, .12, 0), CALM, 'chest')
FRONT = (0, -1, 0); UP = (0, -.35, 1)
# pelvis: where and how turned (x forward, y to his right side, z to his left); legs: ankle, knee, yaw, pitch; arms: wrist, elbow, fingers, palm, curl, what they hold on to
POSES = {
    'stand': dict(pel=(.035, .0, -.014), pelr=(.02, -.085, .10), spine=(-.03, .07, -.06), chest=(.03, .07, -.12), neck=(.06, -.02, .12), head=(.10, -.03, .26), legs=dict(L=((.075, .045, .10), FRONT, -.12, 0), R=((-.165, -.075, .10), (-.35, -1, 0), -.28, 0)), arms=dict(L=hang_arm(1), R=hang_arm(-1, .275, -.075, .90)), sway=(.008, .003), look=.10),
    'hat': dict(pel=(.03, .0, -.012), pelr=(.0, -.07, -.10), spine=(-.05, .05, .02), chest=(-.02, .06, .06), neck=(.08, .03, -.10), head=(.10, .05, -.22), legs=dict(L=((.085, .06, .10), FRONT, .0, 0), R=((-.17, -.03, .10), (-.3, -1, 0), -.2, 0)), arms=dict(L=hang_arm(1), R=((-.165, -.195, 1.665), (-1, -.35, -.75), (.86, -.12, .30), (.10, .62, -.75), ((.1, .15, .1), (.30, .50, .3), (.38, .55, .35), (.45, .6, .4), (.5, .65, .4)), 'head')), sway=(.007, .003), look=.05),
    'lean': dict(pel=(-.01, .05, -.035), pelr=(.26, .05, .05), spine=(.12, -.03, 0), chest=(.10, -.03, -.03), neck=(.08, 0, .05), head=(.22, .02, .16), legs=dict(L=((.12, .03, .10), FRONT, 0, 0), R=((-.13, .20, .10), FRONT, -.1, 0)), arms=dict(L=((.29, -.345, .964), (.8, .7, -.1), (-.12, -1, .172), (0, -.172, -1), FLAT, 'world'), R=((-.29, -.330, .962), (-.8, .7, -.1), (.22, -1, .172), (0, -.172, -1), FLAT, 'world')), sway=(.006, .008), look=.14),
    'hang': dict(pel=(0, 0, -.855), pelr=(-.20, .03, .0), spine=(.14, .03, 0), chest=(.16, .02, .04), neck=(.10, 0, .05), head=(.02, -.03, .30), legs=dict(L=((.125, -.485, -.285), UP, -.1, .55), R=((-.115, -.44, -.295), UP, .05, .40)), arms=dict(L=((.150, -.215, .245), (1, .5, -.2), (-.35, -1, -.12), (-.1, .0, -1), (.2, .15, .2, .25, .3), 'thigh.L'), R=((-.285, .135, .066), (-.4, 1, .1), (-.75, -.55, -.10), (0, 0, -1), FLAT, 'world')), sway=(.003, .003), look=.16, swing=.05),
    'knees': dict(pel=(0, 0, -.405), pelr=(.16, 0, 0), spine=(.24, .02, 0), chest=(.26, .02, .02), neck=(-.12, 0, 0), head=(-.32, 0, -.06), legs=dict(L=((.175, -.43, .10), UP, .02, 0), R=((-.165, -.39, .10), UP, -.05, 0)), arms=dict(L=((.058, -.535, .545), (.7, .3, -.9), (-.62, -.62, -.45), (-.8, .35, -.35), (.3, .55, .6, .65, .7), 'world'), R=((-.050, -.550, .520), (-.7, .3, -.9), (.55, -.45, -.65), (.8, .25, -.45), (.2, .35, .4, .45, .5), 'world')), sway=(0, .002), look=.05),
    'read': dict(pel=(0, 0, -.405), pelr=(-.06, 0, 0), spine=(.16, 0, 0), chest=(.18, 0, 0), neck=(.18, 0, .03), head=(.32, 0, .04), legs=dict(L=((.150, -.47, .10), UP, 0, 0), R=((-.150, -.405, .10), UP, -.10, 0)), arms=dict(L=((.150, -.285, .735), (.9, .4, -.8), (-.45, -.80, .30), (-.45, .25, .85), ((-.1, .3, .4), .18, .2, .22, .25), 'chest'), R=((-.150, -.285, .735), (-.9, .4, -.8), (.45, -.80, .30), (.45, .25, .85), ((-.1, .3, .4), .18, .2, .22, .25), 'chest')), sway=(0, .002), look=.07),
}
SEAT = dict(hang=(0, .36), knees=(.45, .34), read=(.45, .34)) # height of the top, and how far it runs out in front of him
def figure(R, P, t=0, base=None):
    """The pose at a moment of its loop. Feet, seat and any planted hand stay where they were put."""
    a, b = math.sin(2 * pi * t), math.sin(4 * pi * t); look = (a * .7 + math.sin(4 * pi * t + .9) * .3 - math.sin(.9) * .3) * P['look']; M = R.start(); sit = P['pel'][2] < -.2
    R.move(M, 'pelvis', Mx.Translation(V(P['pel']) + V((P['sway'][0] * a, 0 if sit else P['sway'][1] * b * .5, 0)) * (0 if sit else 1)))
    e = lambda n, r, x=0, y=0, z=0: R.euler(M, n, r[0] + x, r[1] + y, r[2] + z)
    e('pelvis', P['pelr'], 0, 0 if sit else -.012 * a); e('spine', P['spine'], P['sway'][1] * 2 * a, .012 * a); e('chest', P['chest'], -.016 * b, .008 * a, look * .15); e('neck', P['neck'], .008 * b, 0, look * .3); e('head', P['head'], .02 * a + .01 * b, 0, look * .55)
    for i, (s, k) in enumerate(SIDES):
        an, pole, yaw, pitch = P['legs'][s]; sw = P.get('swing', 0) * (math.sin(2 * pi * t + i * 1.9) - math.sin(i * 1.9)); R.leg(M, s, V(an) + V((0, -sw, abs(sw) * .12)), pole, yaw, pitch - sw * 1.2)
        R.euler(M, 'clav.' + s, 0, k * .012 * -b, 0)
        w, pole, d, n, c, hold = P['arms'][s]; T = Mx.Identity(4) if hold == 'world' or base is None else M[hold] @ base[hold].inverted(); r = T.to_3x3()
        R.arm(M, s, T @ V(w), r @ V(pole), r @ V(d), r @ V(n)); R.curl(M, s, c)
    return M
def seat(P, name):
    h, f = SEAT[name]; w = .62 if name != 'hang' else 1.4; me = bpy.data.meshes.new('seat'); y0, y1 = -f, .42; z0 = h - .40
    me.from_pydata([(x, y, z) for z in (z0, h) for x, y in ((-w / 2, y0), (w / 2, y0), (w / 2, y1), (-w / 2, y1))], [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]); o = link(bpy.data.objects.new('seat', me)); o.data.materials.append(paint('seat', (.3, .2, .12))); return o

def sim(name):
    bpy.ops.wm.open_mainfile(filepath=W + '/rig.blend'); global sc; sc = bpy.context.scene; O = bpy.data.objects; ao, body, tee, tr = O['rig'], O['body'], O['tee'], O['trousers']; bpy.data.objects.remove(O['fine']); P = POSES[name]; R = Rig(ao); ON, END = 34, int(os.environ.get('END', 95))
    R.pose(R.start(), 1); R.pose(figure(R, P), ON)
    solid = lambda o, d=.004, fr=6: (modifier(o, 'COLLISION'), setattr(o.collision, 'thickness_outer', d), setattr(o.collision, 'thickness_inner', .02), setattr(o.collision, 'cloth_friction', fr))
    solid(body)
    if name in SEAT:
        s = seat(P, name); solid(s); squash = .018; s.location.z = -1.2; s.keyframe_insert('location', frame=14); s.location.z = -squash; s.keyframe_insert('location', frame=ON + 2)
    for o, mass, stiff, bend, pin in ((tr, .24, 25, .35, lambda c: ss(1.0, 1.03, c[:, 2])), (tee, .19, 28, .22, lambda c: .3 * ss(1.46, 1.475, c[:, 2]) * (abs(c[:, 0]) < .11))):
        c = coords(o.data); g = o.vertex_groups.new(name='pin')
        for i, w in enumerate(pin(c)):
            if w > 0: g.add([i], float(w), 'REPLACE')
        modifier(o, 'SUBSURF', levels=1, render_levels=1); m = modifier(o, 'CLOTH'); q = m.settings; q.quality = 7; q.mass = mass; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .5; q.bending_stiffness = bend; q.tension_damping = q.compression_damping = 5; q.bending_damping = .4; q.air_damping = 1.5; q.vertex_group_mass = 'pin'
        k = m.collision_settings; k.collision_quality = 3; k.distance_min = .004; k.use_self_collision = True; k.self_distance_min = .003; k.self_friction = 4; m.point_cache.frame_start, m.point_cache.frame_end = 1, END
    solid(tr, .003, 3); sc.frame_start, sc.frame_end = 1, END
    for f in range(1, END + 1): sc.frame_set(f)
    out = {n: baked(O[n], n + '_') for n in ('body', 'tee', 'trousers', 'eyeL', 'eyeR')}
    for n, o in out.items():
        c = coords(o.data); print('SIM', name, n, len(c), c.min(0).round(3), c.max(0).round(3))
    if name in SEAT: O['seat'].location.z = 0; O['seat'].animation_data_clear(); O['seat'].location.z = 0
    for n in out: bpy.data.objects.remove(O[n]); out[n].name = n
    sc.frame_set(ON); bpy.ops.wm.save_as_mainfile(filepath=f'{W}/sim_{name}.blend')
    z = .3 if name == 'hang' else .75 if name in SEAT else .92; preview(f'{W}/s_{name}', [((-1.7, -3.0, z + .35), (0, -.1, z), 48), ((1.2, 3.2, z + .5), (0, -.1, z), 48), ((3.4, -.5, z + .1), (0, -.1, z), 48)])

# ------------------------------------------------------------------ pictures
def image(name, n, m=None, floats=True):
    i = bpy.data.images.new(name, n, m or n, float_buffer=floats, alpha=False); i.colorspace_settings.name = 'Non-Color'; return i
def pixels(i): a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)
def less(a, h, w=None): w = w or h; H_, W_ = a.shape[:2]; y, x = np.arange(H_) * h // H_, np.arange(W_) * w // W_; o = np.zeros((h, w) + a.shape[2:]); k = np.zeros((h, w)); np.add.at(o, (y[:, None], x[None]), a); np.add.at(k, (y[:, None], x[None]), 1); return o / (k[..., None] if a.ndim == 3 else k)
def write(a, path, srgb=False):
    """rows run upwards, as Blender keeps them; values are linear"""
    a = np.clip(np.nan_to_num(a), 0, 1); a = np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055) if srgb else a; h, w = a.shape[:2]; i = bpy.data.images.new('w', w, h, alpha=False); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    p = np.ones((h, w, 4), np.float32); p[..., :3] = a if a.ndim == 3 else a[..., None]; i.pixels.foreach_set(p.ravel()); i.filepath_raw = path; i.file_format = 'PNG'; i.save(); bpy.data.images.remove(i)
def bake(low, high, kind, n, samples=1, reach=.006, img=None):
    """kind: NORMAL, AO, or an attribute of the high mesh, by name"""
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; i = img or image(kind, n)
    m = bpy.data.materials.new('bake'); m.use_nodes = True; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = i; m.node_tree.nodes.active = t; low.data.materials.clear(); low.data.materials.append(m)
    e = bpy.data.materials.new('emit'); e.use_nodes = True; nt = e.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); s = nt.nodes.new('ShaderNodeEmission' if kind not in ('NORMAL', 'AO') else 'ShaderNodeBsdfDiffuse'); nt.links.new(s.outputs[0], o.inputs[0])
    if low in high: t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; nt.nodes.active = t
    if kind not in ('NORMAL', 'AO'): a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = kind; nt.links.new(a.outputs['Color'], s.inputs['Color'])
    for h in high: h.data.materials.clear(); h.data.materials.append(e)
    bpy.ops.object.select_all(action='DESELECT')
    for h in high: h.hide_render = False; h.select_set(True)
    low.hide_render = False; low.select_set(True)
    for k in ('diffuse', 'glossy', 'shadow', 'transmission'): setattr(low, 'visible_' + k, low in high) # it lies in the skin of what it is drawn from, and would shade it
    bpy.context.view_layer.objects.active = low; b = sc.render.bake; b.use_selected_to_active = low not in high; b.cage_extrusion = reach; b.max_ray_distance = reach * 2.5; b.margin = 12; b.use_clear = True
    bpy.ops.object.bake(type='EMIT' if kind not in ('NORMAL', 'AO') else kind); return pixels(i)
def mend(miss, *pics, steps=40):
    """where a ray found nothing, borrow from next door"""
    miss = miss.copy()
    for _ in range(steps):
        if not miss.any(): break
        k = (~miss).astype(np.float32); m = sum(np.roll(k, d, a) for d in (1, -1) for a in (0, 1)) + .7 * sum(np.roll(k, (d, e), (0, 1)) for d in (1, -1) for e in (1, -1)); w = miss & (m > 0)
        for A_ in pics:
            f = np.where(miss[..., None] if A_.ndim == 3 else miss, 0, A_); q = sum(np.roll(f, d, a) for d in (1, -1) for a in (0, 1)) + .7 * sum(np.roll(f, (d, e), (0, 1)) for d in (1, -1) for e in (1, -1)); A_[w] = q[w] / (m[w][:, None] if A_.ndim == 3 else m[w])
        miss &= ~w
def attribute(o, name, a):
    a = np.asarray(a, np.float32); c = np.ones((len(o.data.vertices), 4), np.float32); c[:, :a.shape[1]] = a; t = o.data.attributes.get(name) or o.data.attributes.new(name, 'FLOAT_COLOR', 'POINT'); t.data.foreach_set('color', c.ravel())
def near(p, q):
    """distance from each p to the nearest q"""
    out = np.empty(len(p), np.float32)
    for i in range(0, len(p), 40000): out[i:i + 40000] = np.sqrt(((p[i:i + 40000, None] - q[None]) ** 2).sum(2)).min(1)
    return out
def noise2(h, w, cells, seed, octaves=4):
    """tileable cloud, 0 to 1, from numpy alone"""
    r = np.random.default_rng(seed); out = np.zeros((h, w)); a = 1; tot = 0
    for o in range(octaves):
        ny, nx = max(1, int(cells[0] * 2 ** o)), max(1, int(cells[1] * 2 ** o)); g = r.random((ny, nx)); y = np.arange(h) / h * ny; x = np.arange(w) / w * nx; i, j = y.astype(int), x.astype(int); f, e = y - i, x - j; f = f * f * (3 - 2 * f); e = e * e * (3 - 2 * e); i %= ny; j %= nx
        G = lambda a_, b_: g[np.ix_(a_ % ny, b_ % nx)]; out += a * ((G(i, j) * (1 - e) + G(i, j + 1) * e).T * (1 - f) + (G(i + 1, j) * (1 - e) + G(i + 1, j + 1) * e).T * f).T; tot += a; a *= .5
    return out / tot
def slope(h, sx, sy=None):
    """height in metres on a sheet with sx metres to the pixel, as a tangent normal"""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / sx; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 / (sy or sx); n = np.dstack([-dx, -dy, np.ones_like(h)]); return n / np.linalg.norm(n, axis=2, keepdims=True)
def islands(me, uv):
    """which uv island each face is in"""
    lay = np.empty(len(me.loops) * 2, np.float32); uv.data.foreach_get('uv', lay); lay = lay.reshape(-1, 2); up = list(range(len(me.polygons)))
    def root(i):
        while up[i] != i: up[i] = up[up[i]]; i = up[i]
        return i
    seen = {}
    for f in me.polygons:
        for l in f.loop_indices: up[root(f.index)] = root(seen.setdefault((me.loops[l].vertex_index, round(float(lay[l, 0]), 4), round(float(lay[l, 1]), 4)), f.index))
    return np.array([root(i) for i in range(len(up))]), lay
def pack(o, weight=None, margin=.006, unwrap=False):
    active(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if unwrap: bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=.01)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    if weight is not None:
        me = o.data; uv = me.uv_layers.active; isl, lay = islands(me, uv); lf = np.empty(len(me.loops), int)
        for f in me.polygons: lf[list(f.loop_indices)] = f.index
        for k in np.unique(isl): q = isl[lf] == k; c = lay[q].mean(0); lay[q] = c + (lay[q] - c) * weight[isl == k].mean()
        uv.data.foreach_set('uv', lay.ravel()); print('ISLANDS', len(np.unique(isl)))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin=margin); bpy.ops.object.mode_set(mode='OBJECT')
def quads(P, U, name, wrap=False, flip=False):
    """a sheet of points with its picture coordinates, rows by columns"""
    r, c = P.shape[:2]; f = [((i) * c + j, (i) * c + (j + 1) % c, (i + 1) * c + (j + 1) % c, (i + 1) * c + j) for i in range(r - 1) for j in range(c if wrap else c - 1)]; f = [q[::-1] for q in f] if flip else f; me = bpy.data.meshes.new(name); me.from_pydata(P.reshape(-1, 3).tolist(), [], f); uv = me.uv_layers.new(name='UVMap'); u = U.reshape(-1, 2)
    for p in me.polygons:
        p.use_smooth = True
        for l in p.loop_indices: uv.data[l].uv = u[me.loops[l].vertex_index]
    return link(bpy.data.objects.new(name, me))

# where things are on the small sheet that dresses the cap, the hair and the book: x0, y0, x1, y1
KIT = dict(crown=(.004, .004, .996, .346), brim=(.004, .36, .496, .60), hair=(.504, .36, .996, .60), leather=(.004, .62, .32, .99), paper=(.34, .62, .996, .99))
def spot(k, u, v): x0, y0, x1, y1 = KIT[k]; return np.stack([x0 + (x1 - x0) * u, y0 + (y1 - y0) * v], -1)

def cap(fine):
    """six panels, a button, a curved brim, a strap at the back; cut to this head"""
    T = BVHTree.FromObject(fine, bpy.context.evaluated_depsgraph_get()); C = V((0, -.033, 1.69)); N, Rw = 48, 10; th = np.linspace(0, 2 * pi, N, endpoint=False); vv = np.linspace(0, 1, Rw)
    edge = 1.6835 + .0195 * np.cos(th); off = np.abs((th - pi)); arch = np.where(off < .36, .030 * np.sqrt(np.clip(1 - (off / .36) ** 2, 0, 1)), 0)
    def ray(d): h = T.ray_cast(C + d * .35, -d); return .35 - h[3] if h[0] else .1
    r = np.zeros((Rw, N)); D = np.zeros((Rw, N, 3))
    for i, v in enumerate(vv):
        for j, t in enumerate(th):
            e = math.atan2(edge[j] + arch[j] - C.z, .098); a = e + (pi / 2 * .985 - e) * v; d = V((math.cos(a) * math.sin(t), -math.cos(a) * math.cos(t), math.sin(a))); D[i, j] = d; r[i, j] = ray(d) + .0085 + .011 * max(0, math.cos(t)) * math.sin(pi * min(1, v * 1.25)) ** 2 + .003 * v
    for _ in range(4): r[:] = r * .4 + .3 * (np.roll(r, 1, 1) + np.roll(r, -1, 1)); r[1:-1] = r[1:-1] * .5 + .25 * (r[2:] + r[:-2])
    seam = np.abs(((th / (pi / 3) + .5) % 1) - .5) * (pi / 3) < .02; r[1:, seam] -= .0009
    P = np.array(C) + D * r[..., None]; inner = P[0] - np.array([(D[0, j] * .0035) for j in range(N)]); up = inner + (P[1] - P[0]) * .8 - D[1] * .002
    U = spot('crown', np.broadcast_to(np.arange(N + 1) / N, (Rw, N + 1)), np.broadcast_to((.06 + .94 * vv)[:, None], (Rw, N + 1))); wrap = lambda a: np.concatenate([a, a[:, :1]], 1)
    parts = [quads(wrap(P), U, 'crown'), quads(wrap(np.stack([up, inner, P[0]])), np.stack([U[0] - [0, .02], U[0] - [0, .01], U[0]]), 'band')]
    # the button, and the strap across the gap
    top = P[-1].mean(0); a = np.linspace(0, 2 * pi, 11); parts.append(quads(np.array([[top + np.array([math.cos(q) * x, math.sin(q) * x, z]) for q in a] for x, z in ((.0085, -.001), (.0075, .0032), (.0001, .0045))]), np.broadcast_to(spot('brim', .5, .5), (3, 11, 2)), 'button'))
    js = [j for j in range(N) if off[j] < .52]; s0 = np.array([np.array(C) + np.array([math.sin(th[j]), -math.cos(th[j]), 0]) * (np.linalg.norm(P[0, j, :2] - np.array(C)[:2]) + .0025) + np.array([0, 0, edge[j] - C.z + .001]) for j in js]); st = np.stack([s0, s0 + [0, 0, .017]]); parts.append(quads(st, spot('brim', np.broadcast_to(np.linspace(.1, .5, len(js)), (2, len(js))), np.array([[.1] * len(js), [.25] * len(js)])), 'strap'))
    # the brim: springs from the front of the crown, dips at its sides, 2.6 mm thick
    m, q = 19, 6; ph = np.linspace(-1, 1, m); tb = ph * 1.12; k = tb / (2 * pi) * N; j0 = np.floor(k).astype(int); f = (k - j0)[:, None]; root = P[0, j0 % N] * (1 - f) + P[0, (j0 + 1) % N] * f; rows, uvs = [], []
    for w in np.linspace(0, 1, q):
        reach = .074 * np.sqrt(np.clip(1 - np.abs(ph) ** 2.6, 0, 1)); y = -reach * w; bow = -.017 * np.abs(ph) ** 1.7 * w; rows.append(root + np.stack([ph * .004 * w * -1, y, -.30 * reach * w - .10 * reach * w * w + bow + .0015], 1)); uvs.append(spot('brim', (ph + 1) / 2, np.full(m, w)))
    B = np.array(rows); Ub = np.array(uvs); lowr = B - [0, 0, .0028]; rim = np.stack([B[-1], lowr[-1]]); parts += [quads(B, Ub, 'brim', flip=False), quads(lowr, Ub, 'under', flip=True), quads(rim, np.stack([Ub[-1], Ub[-1]]), 'rim')]
    return join(parts, 'cap'), P, D, edge
def join(parts, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = name; return o

def hair(fine, edge):
    """a cropped back and sides, longer at the nape: a rough shell, then locks laid over it"""
    T = BVHTree.FromObject(fine, bpy.context.evaluated_depsgraph_get()); C = V((0, -.033, 0)); rnd = np.random.default_rng(4); parts = []
    def on(t, z, lift):
        d = V((math.sin(t), -math.cos(t), 0)); h = T.ray_cast(V((C.x, C.y, z)) + d * .3, -d); p = h[0] if h[0] else V((C.x, C.y, z)) + d * .07; n = h[1] if h[0] else d; return np.array(p + (n * .6 + d * .4).normalized() * lift)
    low = lambda t: float(np.interp(abs(t - pi), [0, .5, .9, 1.12, 1.3, 1.78, 1.9, 2.02], [1.590, 1.592, 1.606, 1.628, 1.673, 1.673, 1.655, 1.662])); top = lambda t: 1.6835 + .0195 * math.cos(t) + .014; ts = np.linspace(pi - 2.02, pi + 2.02, 33); vs = np.linspace(0, 1, 5)
    P = np.array([[on(t, low(t) + (top(t) - low(t)) * v, .0008 + (.0066 if abs(t - pi) < 1.2 else .0034) * min(1, v * 1.8) + .0028 * noise.noise(V((t * 9, v * 4, 1))) * min(1, v * 3)) for t in ts] for v in vs]); parts.append(quads(P, spot('hair', np.broadcast_to(np.linspace(0, 1, 33), (5, 33)), np.broadcast_to(vs[:, None], (5, 33))), 'shell'))
    cards = []
    for i in range(110):
        side = i % 5 == 0; t = pi + (rnd.random() * 2 - 1) * 1.14 if not side else (1 if rnd.random() < .5 else -1) * (1.12 + rnd.random() * .16); lo, hi = (low(t % (2 * pi)), top(t)) if not side else (1.652, 1.69); z = lo + (hi - lo) * rnd.random() ** 1.5 + .004; L = (.012 + .013 * rnd.random()) * (.55 if side else 1); w = .0036 + .0036 * rnd.random(); lean = (rnd.random() - .5) * .16; lift = .0018 + .0055 * rnd.random() * (.4 if side else 1); q = []
        for u, wd in ((0, 1), (.55, .8), (1, .12)): p = on(t + lean * u, z - L * u, lift * (1.05 if u < .5 else 1 + .5 * u)); e = np.array([math.cos(t), math.sin(t), 0]) * w * wd; q.append([p - e, p + e])
        u0 = rnd.random() * .9; cards.append((np.array(q), spot('hair', np.array([[u0, u0 + .07]] * 3), np.array([[.9, .9], [.5, .5], [.05, .05]]))))
    for q, u in cards: parts.append(quads(q, u, 'lock'))
    return join(parts, 'hair')
def book():
    """a small thick notebook, open; x across, y down the page, z towards the reader"""
    W2, H = .118, .172; x = np.linspace(0, 1, 9); parts = []
    for s in (-1, 1):
        z = .004 + .013 * np.sin(np.minimum(1, x * 1.35) * pi * .72) * (1 - .3 * x); P = np.array([[(s * a * W2, y, h) for a, h in zip(x, z)] for y in (-H / 2, H / 2)]); u = (x * .5 * s + .5); parts.append(quads(P, spot('paper', np.stack([u, u]), np.array([[0] * 9, [1] * 9])), 'leaf', flip=s < 0))
        for y in (-H / 2, H / 2): parts.append(quads(np.array([[(s * a * W2, y, 0) for a in x], [(s * a * W2, y, h) for a, h in zip(x, z)]]), spot('paper', np.full((2, 9), .02), np.array([[.01] * 9, [.03] * 9])), 'block', flip=(s < 0) != (y > 0)))
        parts.append(quads(np.array([[(s * W2, y, 0) for y in (-H / 2, H / 2)], [(s * W2, y, z[-1]) for y in (-H / 2, H / 2)]]), spot('paper', np.full((2, 2), .02), np.array([[.01] * 2, [.03] * 2])), 'fore', flip=s < 0))
    c = np.linspace(-1, 1, 9)
    for z, f in ((-.0005, False), (-.0035, True)): parts.append(quads(np.array([[(a * (W2 + .005), y, z - .002 * (1 - abs(a)) ** 4) for a in c] for y in (-H / 2 - .004, H / 2 + .004)]), spot('leather', np.stack([(c + 1) / 2] * 2), np.array([[0] * 9, [1] * 9])), 'cover', flip=f))
    return join(parts, 'book')

def paint_kit(n=1024):
    col, rgh, hgt = np.zeros((n, n, 3)), np.full((n, n), .9), np.zeros((n, n)); nor = np.zeros((n, n, 3)); nor[..., 2] = 1
    def sheet(k): x0, y0, x1, y1 = [int(round(v * n)) for v in KIT[k]]; return slice(y0, y1), slice(x0, x1), y1 - y0, x1 - x0
    fine = noise2(n, n, (256, 256), 1, 2); cloud = noise2(n, n, (5, 5), 2, 5); fade = noise2(n, n, (24, 24), 3, 4)
    def cloth(k, base, w, h, lines, stitch=.0036, extra=None):
        ys, xs, H, W_ = sheet(k); y, x = np.mgrid[0:H, 0:W_]; x = (x + .5) / W_ * w; y = (y + .5) / H * h; z = (fine[ys, xs] - .5) * .00022; c = base * (.72 + .30 * cloud[ys, xs] + .26 * fine[ys, xs])[..., None]
        for d, along, kind in lines(x, y):
            if kind == 'seam': z -= .0011 * np.exp(-(d / .0011) ** 2) - .0004 * np.exp(-((np.abs(d) - .003) / .002) ** 2); c *= (1 - .5 * np.exp(-(d / .0009) ** 2))[..., None]
            else: on_ = np.exp(-(d / .00055) ** 2) * ss(.12, .3, np.abs(((along / stitch) % 1) - .5) * -1 + .5); z += .00045 * on_; c += np.array([.016, .016, .017]) * on_[..., None]
        col[ys, xs] = c; rgh[ys, xs] = .84 + .12 * fade[ys, xs]; nor[ys, xs] = slope(z, w / W_, h / H)
    def crown(x, y):
        out = [(y - .010, x, 'stitch'), (y - .026, x, 'stitch')]
        for k in range(7): sc_ = np.cos(np.clip(y / .19, 0, 1) * pi / 2 * .97); d = (x - k * .10) * sc_; out += [(d, y, 'seam'), (d - .0045, y, 'stitch'), (d + .0045, y, 'stitch')]
        for k in range(6): sc_ = .9; d = np.hypot((x - (k + .5) * .10) * np.cos(.62 * pi / 2), y - .118); out.append((d - .0042, np.arctan2(y - .118, x - (k + .5) * .10) * .0042, 'stitch')) # eyelets
        return out
    cloth('crown', np.array([.0115, .0115, .0125]), .60, .19, crown)
    cloth('brim', np.array([.0125, .0125, .0135]), .20, .075, lambda x, y: [(y - .075 * f, x, 'stitch') for f in (.93, .82, .71, .60, .49, .38)])
    ys, xs, H, W_ = sheet('hair'); s = noise2(H, W_, (2, 60), 5, 3); s2 = noise2(H, W_, (5, 14), 6, 3); col[ys, xs] = np.array([.013, .0095, .0075]) * (.45 + 1.5 * s * s2)[..., None]; rgh[ys, xs] = .46 + .25 * s; nor[ys, xs] = slope(s * .004, .3 / W_, .1 / H)
    ys, xs, H, W_ = sheet('leather'); s = noise2(H, W_, (30, 24), 7, 4); y, x = np.mgrid[0:H, 0:W_]; e = np.minimum(np.minimum(x, W_ - x) / W_, np.minimum(y, H - y) / H); col[ys, xs] = np.array([.105, .042, .020]) * (.55 + .7 * s + .5 * np.exp(-e * 40))[..., None]; rgh[ys, xs] = .5 + .3 * s; nor[ys, xs] = slope(s * .0012, .25 / W_)
    ys, xs, H, W_ = sheet('paper'); r = np.random.default_rng(3); y, x = np.mgrid[0:H, 0:W_]; c = np.array([.62, .53, .37]) * (.86 + .2 * noise2(H, W_, (4, 5), 8, 4))[..., None] * (1 - .55 * np.exp(-np.abs(x / W_ - .5) * 26))[..., None]
    for half in (0, 1): # lines of a hand too small to read
        for k in range(17):
            yy = int(H * (.90 - k * .049)); xx = int(W_ * (half * .5 + .055)); end = W_ * (half * .5 + .445 - (.2 * r.random() if k % 6 == 5 else 0))
            while xx < end:
                L = int(6 + r.random() * 22); q = np.arange(xx, min(int(end), xx + L)); jig = (yy + 1.6 * np.sin(q * 1.3 + r.random() * 6)).astype(int); c[jig, q] *= .25; c[jig - 1, q] *= .55; xx += L + 6
    col[ys, xs] = c; rgh[ys, xs] = .93; write(less(col, 512), W + '/kit_c.png', True); write(less(nor * .5 + .5, 512), W + '/kit_n.png'); write(less(np.dstack([np.ones((n, n)), rgh, np.zeros((n, n))]), 512), W + '/kit_r.png')

def paint_skin(fine, eyes, low, ao, n=2048):
    c = coords(fine.data); nm = np.array([v.normal for v in fine.data.vertices]); B = ao.data.bones; names = [g.name for g in fine.vertex_groups]; w = weights(fine, names); has = lambda *k: w[:, [i for i, g in enumerate(names) if g.split('.')[0] in k]].sum(1)
    fb = np.array([[noise.fractal(V(p) * 24, 1, 2, 4), noise.noise(V(p) * 9), noise.fractal(V(p) * 120, 1, 2, 3)] for p in c]); g = lambda p, r, q=c: np.exp(-((q - np.array(p)) ** 2).sum(1) / r ** 2)
    col = np.array([.330, .165, .093]) * (1 + .13 * fb[:, 1:2] + .10 * fb[:, :1] + .07 * fb[:, 2:3]); mix = lambda k, t: col.__setitem__(slice(None), col * (1 - k[:, None]) + np.array(t) * k[:, None]); rough = .56 + .06 * fb[:, 0]; ax = np.abs(c[:, 0]); mir = np.stack([ax, c[:, 1], c[:, 2]], 1)
    for s, k in SIDES:
        h = B['hand.' + s]; M = h.matrix_local.to_3x3(); pn = np.array(M @ V(h['ref'])); hand = has(*[f'f{f}{q}' for f in range(5) for q in 'abc'], 'hand') * (c[:, 0] * k > 0); back = nm @ -pn; mix(hand * ss(.15, .7, -back) * .62, (.47, .245, .165))
        for f in range(5):
            for q, r in (('a', .012), ('b', .0095), ('c', .0075)):
                if f or q != 'a': p = np.array(B[f'f{f}{q}.{s}'].head_local) - pn * .006; mix(g(p, r) * ss(-.1, .6, back) * .55, (.20, .082, .048))
            p = np.array(B[f'f{f}c.{s}'].tail_local) - pn * .003; q = (g(p, .0062) > .42) * ss(.35, .6, back); mix(q * .75, (.50, .27, .205)); rough = rough * (1 - q) + .34 * q
        mix(g(B['fore.' + s].head_local, .045) * .35, (.22, .095, .055)); mix(g(B['foot.' + s].head_local, .05) * .25, (.22, .095, .055))
    sole = has('foot') * ss(-.3, -.8, nm[:, 2]); mix(sole * .6, (.44, .235, .155)); toes = has('foot') * ss(-.02, -.10, c[:, 1]); mix(toes * .22, (.27, .105, .065))
    ear = g((.083, -.036, 1.64), .036, mir) * ss(.074, .083, ax); mix(ear * .55, (.36, .125, .075)); mix(g((0, -.165, 1.632), .020, mir) * .35, (.36, .13, .08)); mix(g((.045, -.115, 1.625), .028, mir) * .22, (.37, .14, .085))
    d = np.sqrt((c[:, 0] / .027) ** 2 + ((c[:, 2] - 1.5895) / (.0105 * (1 - .35 * np.clip(ax / .027, 0, 1)))) ** 2); lips = ss(1.15, .85, d) * ss(-.115, -.125, c[:, 1]); mix(lips * .75, (.225, .078, .062)); mix(lips * np.exp(-((c[:, 2] - 1.589) / .0013) ** 2) * .8, (.05, .015, .012)); rough = rough * (1 - lips) + .42 * lips
    gap = has('head') * (np.abs(c[:, 2] - 1.589) < .012) * (ax < .034) * ss(-.128, -.120, c[:, 1]) * ss(-.02, -.05, c[:, 1]) * (ax < .034 - .4 * np.maximum(0, c[:, 1] + .13)); mix(gap * .92, (.03, .010, .009)); rough = rough * (1 - gap) + .8 * gap
    beard = np.clip(ss(1.615, 1.585, c[:, 2] + .35 * np.maximum(0, .05 - ax) * 0) * ss(1.50, 1.545, c[:, 2]) * ss(-.02, -.055, c[:, 1]) + np.exp(-(((c[:, 2] - 1.607) / .008) ** 2 + (ax / .032) ** 2)) * ss(-.11, -.12, c[:, 1]), 0, 1) * (1 - lips); mix(beard * (.42 + .25 * fb[:, 2]), (.085, .052, .040))
    t = np.clip((ax - .012) / .046, 0, 1); br = np.exp(-((c[:, 2] - (1.6855 + .0085 * np.sin(t * 2.3))) / (.0052 * (1 - .55 * t))) ** 2) * ss(.010, .017, ax) * ss(.062, .052, ax) * ss(-.07, -.09, c[:, 1]); mix(np.clip(br * (1 + .5 * fb[:, 2]), 0, 1) * .88, (.016, .011, .009)); lid = g((.0345, -.125, 1.664), .017, mir) * ss(.0, .5, 1 - np.abs((c[:, 2] - 1.664) / .013)); mix(lid * .45, (.12, .055, .038))
    scalp = has('head', 'neck') * ss(1.572, 1.596, c[:, 2] + .012 * fb[:, 0] - .012 * np.abs(c[:, 0]) / .07) * ss(-.030, -.012, c[:, 1] - .015 * fb[:, 0]) * ss(.0895, .078, ax); side = ss(1.648, 1.668, c[:, 2] + .006 * fb[:, 0]) * ss(-.078, -.062, c[:, 1]) * ss(.055, .066, ax) * has('head') * (ss(.082, .078, ax)); mix(np.clip(scalp + side, 0, 1) * .9, (.020, .014, .011)); rough += .14 * np.clip(scalp + side, 0, 1)
    me = fine.data; ng = np.zeros(len(c)); cnt = np.zeros(len(c)); ed = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2); d_ = ((c[ed[:, 1]] - c[ed[:, 0]]) * nm[ed[:, 0]]).sum(1); d2 = ((c[ed[:, 0]] - c[ed[:, 1]]) * nm[ed[:, 1]]).sum(1); np.add.at(ng, ed[:, 0], d_); np.add.at(ng, ed[:, 1], d2); np.add.at(cnt, ed.ravel(), 1); cav = np.clip(ng / np.maximum(cnt, 1) / .00022, -1, 1); col *= (1 - .32 * np.clip(cav, 0, 1) + .06 * np.clip(-cav, 0, 1))[:, None]; col = np.clip(col, .004, 1)
    attribute(fine, 'Col', col); attribute(fine, 'Rgh', np.stack([rough] * 3, 1))
    for e in eyes:
        q = coords(e.data); m = q.mean(0); r = np.linalg.norm(q - m, axis=1).max(); a = np.degrees(np.arccos(np.clip(-(q[:, 1] - m[1]) / r, -1, 1))); k = np.full((len(q), 3), .46) * [1, .93, .86]; k *= .62; k[a < 33] = (.028, .013, .007); k[a < 13] = .003; attribute(e, 'Col', k); attribute(e, 'Rgh', np.full((len(q), 3), .16))
    H = [fine, *eyes]
    for o in bpy.data.objects: o.hide_render = o not in (low, *H) # above all the other body, lying in the same place
    C_ = bake(low, H, 'Col', n, reach=.007)[..., :3]; Rg = bake(low, H, 'Rgh', n, reach=.007)[..., 0]; N_ = bake(low, H, 'NORMAL', n, reach=.007)[..., :3] * 2 - 1; crown = bpy.data.objects['cap']; crown.hide_render = False; Ao = bake(low, H, 'AO', 1024, 20, reach=.007)[..., 0]; Ao = np.kron(Ao, np.ones((n // 1024,) * 2))
    mend(C_.sum(2) < .012, C_, N_, Rg)
    pore = noise2(n, n, (420, 420), 11, 2) * .6 + noise2(n, n, (170, 170), 12, 2) * .5; s = slope(pore * .00016, .0006); N_[..., :2] += s[..., :2]; N_ /= np.linalg.norm(N_, axis=2, keepdims=True); C_ = C_ * (.90 + .2 * noise2(n, n, (300, 300), 13, 2))[..., None]
    write(less(C_, 1024), W + '/skin_c.png', True); write(less(N_ * .5 + .5, 1024), W + '/skin_n.png'); write(less(np.dstack([Ao, np.clip(Rg + .10 * (pore - .55), .1, 1), np.zeros_like(Rg)]), 512), W + '/skin_r.png')

def seams(o):
    """front and back panels, as a tailor would cut them: a straight seam down each side"""
    me = o.data; ef = {}; line = ([0, 2], [.016, .016]) if o.name == 'tee' else ([.03, .10, .485, .93, 1.06], [.055, .055, .02, .002, .006]); front = [bool(f.center.y < np.interp(f.center.z, *line)) for f in me.polygons]
    for f in me.polygons:
        for k in f.edge_keys: ef.setdefault(k, []).append(f.index)
    for e in me.edges: q = ef[e.key]; e.use_seam = len(q) == 2 and front[q[0]] != front[q[1]]

def skin():
    bpy.ops.wm.open_mainfile(filepath=W + '/rig.blend'); global sc; sc = bpy.context.scene; O = bpy.data.objects; ao, body, fine = O['rig'], O['body'], O['fine']; body.data.uv_layers[0].name = 'UVMap'; B = ao.data.bones; c = coords(body.data)
    c_, P, D, edge = cap(fine); hr = hair(fine, edge); bk = book()
    # keep only what shows: head below the cap, neck, arms from inside the sleeve, feet and shins
    keep = np.zeros(len(c), bool); th = np.arctan2(c[:, 0], -(c[:, 1] + .033)); keep |= (np.abs(c[:, 0]) < .125) & (c[:, 2] > 1.43) & (c[:, 2] < 1.6835 + .0195 * np.cos(th) + .030)
    for s, k in SIDES: a = B['arm.' + s]; d = np.array((a.tail_local - a.head_local).normalized()); keep |= ((c - np.array(a.head_local)) @ d > .13) & (c[:, 0] * k > .22) & (c[:, 2] > .95)
    keep |= c[:, 2] < .34
    import bmesh; low = body.copy(); low.data = body.data.copy(); low.name = 'skin'; link(low); bm = bmesh.new(); bm.from_mesh(low.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(~keep)[0]], context='VERTS'); bm.to_mesh(low.data); bm.free(); print('KEPT', len(low.data.polygons))
    low.modifiers.clear(); lc = coords(low.data); g = low.vertex_groups.new(name='thin'); face = np.where((lc[:, 2] > 1.56) & (lc[:, 1] < .0), .04, np.where(lc[:, 2] > 1.5, .4, np.where(lc[:, 2] < .10, .35, np.where(np.abs(lc[:, 0]) > .66, .16, .5)))) # least where he is looked at
    for i, x in enumerate(face): g.add([i], float(x), 'REPLACE')
    active(low); m = modifier(low, 'DECIMATE', ratio=.185, vertex_group='thin', use_collapse_triangulate=False); bpy.ops.object.modifier_apply(modifier=m.name); low.vertex_groups.remove(low.vertex_groups['thin'])
    ey = []
    for n in ('eyeL', 'eyeR'): e = O[n]; e.modifiers.clear(); q = e.copy(); q.data = e.data.copy(); link(q); active(q); m = modifier(q, 'DECIMATE', ratio=.08); bpy.ops.object.modifier_apply(modifier=m.name); ey.append(q)
    for q in ey: q.data.uv_layers[0].name = 'UVMap'
    low = join([low, *ey], 'skin'); fc = np.array([f.center for f in low.data.polygons]); wt = np.where(np.abs(fc[:, 0]) > .52, 1.25, np.where(fc[:, 2] > 1.44, 1.45, np.where(fc[:, 2] < .34, .85, .8))); wt[np.where((np.abs(fc[:, 0]) > .2) & (np.abs(fc[:, 0]) < .52) & (fc[:, 2] > .9))] = .8
    pack(low, wt); fine.modifiers.clear()
    for f in fine.data.polygons: f.use_smooth = True
    paint_skin(fine, [O['eyeL'], O['eyeR']], low, ao); paint_kit()
    for f in low.data.polygons: f.use_smooth = True
    # the clothes' paper pattern
    for n in ('tee', 'trousers'): o = O[n]; o.modifiers.clear(); seams(o)
    bpy.context.view_layer.update(); both = [O[n].copy() for n in ('tee', 'trousers')]; nt = len(O['tee'].data.polygons)
    for q in both: q.data = q.data.copy(); link(q)
    j = join(both, 'pattern'); j.data.uv_layers.new(name='UVMap') if not j.data.uv_layers else None; pack(j, unwrap=True, margin=.012); lay = np.empty(len(j.data.loops) * 2, np.float32); j.data.uv_layers[0].data.foreach_get('uv', lay); k = 0
    for n in ('tee', 'trousers'): me = O[n].data; u = me.uv_layers.new(name='UVMap'); u.data.foreach_set('uv', lay[k:k + len(me.loops) * 2]); k += len(me.loops) * 2
    ar = np.array([f.area for f in j.data.polygons]).sum(); print('PATTERN area', round(ar, 2)); O.remove(j)
    for n in ('body', 'fine', 'eyeL', 'eyeR'): O.remove(O[n])
    active(c_); m = modifier(c_, 'DECIMATE', ratio=.56); bpy.ops.object.modifier_apply(modifier=m.name)
    for o in (low, c_, hr, bk): print('TRIS', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons))
    for n, t in (('skin', 'skin'), ('cap', 'kit'), ('hair', 'kit'), ('book', 'kit')): textured(O[n], t)
    O['book'].location = (.5, 0, 1.5); bpy.ops.wm.save_as_mainfile(filepath=W + '/kit.blend')
def linen(o):
    """one material for all his clothes in all his poses"""
    m = bpy.data.materials.get('cloth') or bpy.data.materials.new('cloth'); o.data.materials.clear(); o.data.materials.append(m)
    if m.get('done'): return
    m['done'] = 1; m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .92; m.use_backface_culling = False
    if not os.path.exists(W + '/cloth_n.png'): write(np.full((8, 8, 3), (.5, .5, 1)), W + '/cloth_n.png')
    def tex(p, uv, srgb): i = bpy.data.images.load(f'{W}/{p}.png', check_existing=True); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; x = nt.nodes.new('ShaderNodeTexImage'); x.image = i; u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = uv; nt.links.new(u.outputs[0], x.inputs[0]); return x
    nt.links.new(tex('cloth_c', 'UVMap', True).outputs[0], b.inputs['Base Color']); nn = nt.nodes.new('ShaderNodeNormalMap'); nn.uv_map = 'Folds'; nt.links.new(tex('cloth_n', 'Folds', False).outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], b.inputs['Normal'])
def textured(o, t, cloth=''):
    """the material as it ships"""
    m = bpy.data.materials.get(t + cloth) or bpy.data.materials.new(t + cloth); o.data.materials.clear(); o.data.materials.append(m)
    if m.get('done'): return m
    m['done'] = 1; m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    def tex(p, srgb=False): i = bpy.data.images.load(f'{W}/{p}.png', check_existing=True); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; x = nt.nodes.new('ShaderNodeTexImage'); x.image = i; return x
    nt.links.new(tex(t + '_c', True).outputs[0], b.inputs['Base Color']); nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex(t + cloth + '_n').outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], b.inputs['Normal']); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex(t + cloth + '_r').outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs['Roughness'])
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g: g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    q = nt.nodes.new('ShaderNodeGroup'); q.node_tree = g; nt.links.new(s.outputs[0], q.inputs[0]); m.use_backface_culling = False; return m

# ------------------------------------------------------------------ folds, bones, breath, and out of the door
LOOP, FPS = 8, 4 # seconds, and keys a second: nothing he does is quicker than a breath
def paint_cloth(j, nt, n=1024):
    """what every pose shares, measured on the flat pattern: thread, hems, stitches, the ribbed collar, salt and dust at the bottoms"""
    me = j.data; c = coords(me); attribute(j, 'Pos', c * .4 + .5); i = image('Pos', n); p = (bake(j, [j], 'Pos', n, img=i)[..., :3] - .5) / .4; ids = np.zeros(len(c)); ids[:nt] = 1; attribute(j, 'Tee', np.stack([ids] * 3, 1)); tee = bake(j, [j], 'Tee', n)[..., 0] > .5
    import bmesh; bm = bmesh.new(); bm.from_mesh(me); rim = []
    for e in bm.edges:
        if e.is_boundary: rim += [np.array(e.verts[0].co.lerp(e.verts[1].co, k / 5)) for k in range(5)]
    seam = [np.array(e.verts[0].co.lerp(e.verts[1].co, k / 5)) for e in me_seams(bm) for k in range(5)]; bm.free(); q = p.reshape(-1, 3); d = near(q, np.array(rim)).reshape(n, n); ds = near(q, np.array(seam)).reshape(n, n); z = p[..., 2]; x = p[..., 0]
    collar = tee & (z > 1.44) & (np.abs(x) < .14); waist = ~tee & (z > .95); hem = np.where(collar, .019, np.where(tee, .021, np.where(waist, .034, .027))); cl, th, sl = noise2(n, n, (5, 5), 21, 5), noise2(n, n, (300, 300), 22, 2), noise2(n, n, (18, 240), 23, 3)
    a = np.where(tee[..., None], np.array([.030, .032, .036]) * (.80 + .30 * cl + .22 * th)[..., None], np.array([.66, .625, .555]) * (.84 + .14 * cl + .10 * th + .06 * sl)[..., None])
    line = np.exp(-((d - hem) / .0012) ** 2); fold = ss(.0035, -.0005, d - hem); puck = noise2(n, n, (90, 90), 24, 2); h = .0009 * fold - .0007 * line + .0012 * line * puck - .0010 * np.exp(-(ds / .0016) ** 2) + (th - .5) * np.where(tee, .00020, .00034) + (sl - .5) * np.where(tee, 0, .00030)
    rib = np.sin(np.arctan2(p[..., 1] - .02, x) * 150); h += np.where(collar, .0005 * rib * fold, 0); a *= (1 - .30 * line - .22 * np.exp(-(ds / .0016) ** 2) + .06 * fold)[..., None]
    dust = np.where(tee, 0, ss(.22, .05, z + .10 * (cl - .5)) * (.4 + .6 * noise2(n, n, (40, 40), 25, 3))); a = a * (1 - .42 * dust[..., None]) + np.array([.33, .245, .155]) * .42 * dust[..., None]; edge = np.exp(-(d / .002) ** 2); a *= (1 - .18 * edge)[..., None]
    write(a, W + '/cloth_c.png', True); return slope(h, 1.55 / n), np.clip(.90 + .10 * (th - .5) - .06 * line, .6, 1)
def me_seams(bm): return [e for e in bm.edges if e.seam]
def hemmed(me, inward=.016, thick=.0028):
    """turns every raw edge in, so cloth has a thickness where you can see its edge"""
    import bmesh; bm = bmesh.new(); bm.from_mesh(me); bm.normal_update(); uv = bm.loops.layers.uv.active; dv = bm.verts.layers.deform.verify(); E = [e for e in bm.edges if e.is_boundary]; R0, R1, R2 = {}, {}, {}
    for v in {v for e in E for v in e.verts}:
        nb = [e.other_vert(v) for e in v.link_edges if not e.is_boundary]; m = sum((q.co for q in nb), V()) / len(nb) if nb else v.co - v.normal * inward; nn = (sum((q.normal for q in nb), V()) + v.normal).normalized(); d = (m - v.co).normalized()
        for R, co in ((R0, v.co.copy()), (R1, v.co - v.normal * thick + d * .001), (R2, v.co.lerp(m, .62) - nn * thick * 1.6)):
            n = R[v] = bm.verts.new(co)
            for k, w in v[dv].items(): n[dv][k] = w
    for e in E:
        l = e.link_loops[0]; a, b = l.vert, l.link_loop_next.vert; ua, ub = l[uv].uv.copy(), l.link_loop_next[uv].uv.copy(); cen = sum((q[uv].uv for q in l.face.loops), V((0, 0))) / len(l.face.loops)
        for (p, q), (r, s), k0, k1 in (((R0[a], R0[b]), (R1[a], R1[b]), 0, .12), ((R1[a], R1[b]), (R2[a], R2[b]), .12, .7)):
            f = bm.faces.new((q, p, r, s)); f.smooth = True
            for lo, u in zip(f.loops, (ub.lerp(cen, k0), ua.lerp(cen, k0), ua.lerp(cen, k1), ub.lerp(cen, k1))): lo[uv].uv = u + V((1, 0)) # the same cloth, a sheet to the right: the picture repeats, and the bake leaves it alone
    bm.to_mesh(me); bm.free()
def overrun(me, by=.012):
    """the model for the bake runs on past its hems, so no ray at an edge goes by it"""
    import bmesh; bm = bmesh.new(); bm.from_mesh(me); bm.normal_update(); E = [e for e in bm.edges if e.is_boundary]; R = {}
    for v in {v for e in E for v in e.verts}: inn = [e.other_vert(v).co for e in v.link_edges if not e.is_boundary]; R[v] = v.co + ((v.co - sum(inn, V()) / len(inn)).normalized() if inn else V()) * by
    R = {v: bm.verts.new(c) for v, c in R.items()}
    for e in E: l = e.link_loops[0]; bm.faces.new((l.link_loop_next.vert, l.vert, R[l.vert], R[l.link_loop_next.vert]))
    bm.to_mesh(me); bm.free()
def lean_on(o, keepers):
    """fingers and toes have done their work: hang their weights on the hand"""
    names = [g.name for g in o.vertex_groups]; w = weights(o, names); out = np.zeros((len(w), len(keepers)))
    for i, n in enumerate(names):
        while n and n not in keepers: n = PARENT.get(n)
        if n: out[:, keepers.index(n)] += w[:, i]
    k = np.argsort(-out, 1)[:, 4:]; np.put_along_axis(out, k, 0, 1); out /= np.maximum(out.sum(1, keepdims=True), 1e-6); o.vertex_groups.clear()
    for i, n in enumerate(keepers):
        g = o.vertex_groups.new(name=n)
        for v in np.nonzero(out[:, i] > .004)[0]: g.add([int(v)], float(out[v, i]), 'REPLACE')
def flow(o, body):
    T = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get()); d = np.array([T.find_nearest(V(p))[3] for p in coords(o.data)]); return ss(.018, .075, d)
def only(o, name):
    for g in list(o.vertex_groups): o.vertex_groups.remove(g)
    o.vertex_groups.new(name=name).add(range(len(o.data.vertices)), 1, 'REPLACE')

def out(path):
    bpy.ops.wm.open_mainfile(filepath=W + '/kit.blend'); global sc; sc = bpy.context.scene; O = bpy.data.objects; ao = O['rig']; R = Rig(ao); names = os.environ.get('POSES', ' '.join(POSES)).split(); keepers = [n for n in PARENT if not n.startswith('f') or n[:4] in ('fore', 'foot')]
    base_ = {n: O[n] for n in ('tee', 'trousers')}; nt = len(base_['tee'].data.vertices)
    cp = [o.copy() for o in base_.values()]
    for o in cp: o.data = o.data.copy(); link(o)
    pat = join(cp, 'pattern'); detail, rgh = paint_cloth(pat, nt); O.remove(pat); only(O['cap'], 'head'); only(O['hair'], 'head'); only(O['book'], 'chest')
    for n in ('skin', 'cap', 'hair'):
        if not O[n].modifiers: modifier(O[n], 'ARMATURE', object=ao)
    done = []; FOLDS = np.zeros((1024, 1024, 3)); FOLDS[..., 2] = 1
    for name in names:
        P = POSES[name]
        with bpy.data.libraries.load(f'{W}/sim_{name}.blend') as (f, t): t.objects = ['tee', 'trousers', 'body']
        S = dict(zip(('tee', 'trousers', 'body'), t.objects))
        for o in S.values(): link(o); o.modifiers.clear()
        tz = coords(S['tee'].data)[:, 2]; coords_min = tz.min() + .012
        M0 = figure(R, P); R.pose(M0); part = {n: baked(O[n], n + '.p') for n in ('skin', 'cap', 'hair')}
        for n in part:
            for g in O[n].vertex_groups: part[n].vertex_groups.get(g.name) or part[n].vertex_groups.new(name=g.name)
        sole = coords(part['skin'].data)[:, 2].min(); pc = coords(part['skin'].data); info = {s: round(float(pc[((pc - np.array(M0['f2a.' + s].translation)) ** 2).sum(1) < .0121][:, 2].min()), 4) for s, _ in SIDES}
        if name == 'read': # the book lies in both hands
            b = O['book'].copy(); b.data = O['book'].data.copy(); link(b); a, c = (M0['f2a.' + s].translation for s in 'LR'); eye = M0['head'].translation + M0['head'].to_3x3() @ V((0, .07, .11)); at = (a + c) / 2; zz = (eye - at + V((0, .22, 0))).normalized(); xx = (a - c).normalized(); yy = zz.cross(xx).normalized(); xx = yy.cross(zz); b.matrix_world = Mx.Translation(at + zz * .020 + yy * .03) @ Mx((xx, yy, zz)).transposed().to_4x4(); bpy.context.view_layer.update(); part['book'] = baked(b, 'book.p'); part['book'].vertex_groups.new(name='chest').add(range(len(b.data.vertices)), 1, 'REPLACE'); O.remove(b)
        lows, highs = [], []; bpy.context.view_layer.update(); T_ = BVHTree.FromObject(S['tee'], bpy.context.evaluated_depsgraph_get()); c = coords(S['trousers'].data) # tucked in where the simulation let the trousers out past the tee
        K_ = BVHTree.FromObject(S['trousers'], bpy.context.evaluated_depsgraph_get()); q = coords(S['tee'].data)
        for i, p_ in enumerate(q): # and the tee brought out where its hem was caught inside
            h = K_.find_nearest(V(p_), .05)
            if h[0]: k = (V(p_) - h[0]).dot(h[1]); q[i] = h[0] + h[1] * .006 + ((V(p_) - h[0]) - h[1] * k) if k < .005 and ((V(p_) - h[0]) - h[1] * k).length < .006 and p_[2] < 1.0 - (.4 if name in SEAT else 0) else p_
        put(S['tee'].data, q); bpy.context.view_layer.update(); T_ = BVHTree.FromObject(S['tee'], bpy.context.evaluated_depsgraph_get())
        for i, p_ in enumerate(c):
            h = T_.find_nearest(V(p_), .05)
            if h[0] and -.006 < (V(p_) - h[0]).dot(h[1]) and ((V(p_) - h[0]) - h[1] * (V(p_) - h[0]).dot(h[1])).length < .004 and p_[2] > coords_min: c[i] = h[0] - h[1] * .006
        put(S['trousers'].data, c)
        for n in ('tee', 'trousers'):
            hi = S[n]; c = coords(hi.data)
            if name in SEAT: h, fr = SEAT[name]; inn = (c[:, 1] > -fr) & (c[:, 2] < h + .004); c[inn, 2] = h + .004 + .0015 * np.sin(c[inn, 0] * 90) * np.sin(c[inn, 1] * 70); put(hi.data, c)
            lo = base_[n].copy(); lo.data = base_[n].data.copy(); lo.modifiers.clear(); link(lo); put(lo.data, c[:len(lo.data.vertices)]); fl = flow(lo, S['body']); top = lo.data.attributes.new('_FLOW', 'FLOAT', 'POINT'); top.data.foreach_set('value', fl.astype(np.float32)); hemmed(lo.data); lows.append(lo)
            overrun(hi.data); modifier(hi, 'SUBSURF', levels=2, render_levels=2); H = baked(hi, n + '.h'); O.remove(hi); c = coords(H.data); k = .0007 if n == 'trousers' else .0005; put(H.data, c + np.array([v.normal[:] for v in H.data.vertices]) * np.array([noise.fractal(V((p[0] * 34, p[1] * 34, p[2] * 21)), 1, 2, 3) * k for p in c])[:, None])
            for f_ in H.data.polygons: f_.use_smooth = True
            highs.append(H)
        cl = join(lows, name + '_cloth'); active(cl); m = modifier(cl, 'DECIMATE', ratio=.46); bpy.ops.object.modifier_apply(modifier=m.name)
        for f_ in cl.data.polygons: f_.use_smooth = True
        for o in O: o.hide_render = o not in (part['skin'], part['cap'])
        N_ = bake(cl, highs, 'NORMAL', 1024, reach=.012)[..., :3]; gone = N_.sum(2) < .05; mend(gone, N_); N_ = N_ * 2 - 1; N_[..., :2] += detail[..., :2] * .9; N_ /= np.maximum(np.linalg.norm(N_, axis=2, keepdims=True), 1e-6)
        for h in highs: h.hide_render = False
        A_ = bake(cl, highs, 'AO', 512, 24, reach=.012)[..., 0]; mend(gone[::2, ::2] | (A_ < .004), A_)
        cell = names.index(name); cx, cy = cell % 3, cell // 3; xs = [0, 341, 682, 1023]; small = less(N_, 512, 341); FOLDS[cy * 512:cy * 512 + 512, xs[cx]:xs[cx + 1]] = small / np.maximum(np.linalg.norm(small, axis=2, keepdims=True), 1e-6)
        me = cl.data; u0 = np.empty(len(me.loops) * 2, np.float32); me.uv_layers['UVMap'].data.foreach_get('uv', u0); u0 = u0.reshape(-1, 2); f0 = u0 % 1; u1 = np.stack([(xs[cx] + .5 + f0[:, 0] * 340) / 1024, (cy * 512 + .5 + f0[:, 1] * 511) / 1024], 1); q = me.uv_layers.new(name='Folds'); q.data.foreach_set('uv', u1.astype(np.float32).ravel()); me.uv_layers.active = me.uv_layers['UVMap']
        vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); ao_ = np.zeros(len(me.vertices)); kn_ = np.zeros(len(me.vertices)); np.add.at(ao_, vi, A_[np.clip((f0[:, 1] * 512).astype(int), 0, 511), np.clip((f0[:, 0] * 512).astype(int), 0, 511)]); np.add.at(kn_, vi, 1); ao_ = .30 + .70 * ao_ / np.maximum(kn_, 1); attribute(cl, 'Shade', np.stack([ao_] * 3, 1)); me.color_attributes.active_color = me.color_attributes['Shade']
        for h in highs: O.remove(h)
        O.remove(S['body'])
        # new bones that rest in this pose; what he does is small and measured from here
        ar = ao.copy(); ar.data = ao.data.copy(); ar.name = name; ar.animation_data_clear(); link(ar); active(ar); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(); bpy.ops.object.mode_set(mode='EDIT')
        for b in list(ar.data.edit_bones):
            if b.name not in keepers: ar.data.edit_bones.remove(b)
        bpy.ops.object.mode_set(mode='OBJECT'); rest = {n: ar.data.bones[n].matrix_local.copy() for n in keepers}; err = max((rest[n].translation - M0[n].translation).length for n in keepers); ar.animation_data_create(); act = bpy.data.actions.new(name); ar.animation_data.action = act
        for f_ in range(LOOP * FPS + 1):
            M = figure(R, P, f_ / (LOOP * FPS), M0)
            for n in keepers:
                p = PARENT[n]; b = ar.pose.bones[n]; b.rotation_mode = 'QUATERNION'; b.matrix_basis = rest[n].inverted() @ M[n] if not p else (rest[p].inverted() @ rest[n]).inverted() @ (M[p].inverted() @ M[n])
                if f_ and b.rotation_quaternion.dot(last[n]) < 0: b.rotation_quaternion = -b.rotation_quaternion
                if not f_: last = {} if n == keepers[0] else last
                last[n] = b.rotation_quaternion.copy(); b.keyframe_insert('rotation_quaternion', frame=f_)
                if n in ('pelvis',): b.keyframe_insert('location', frame=f_)
        tr = ar.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, 0, act); ar.animation_data.action = None
        ks = [part[n] for n in part if n != 'skin']; kitm = join(ks, name + '_kit'); sk = part['skin']; sk.name = sk.data.name = name + '_skin'; textured(kitm, 'kit'); textured(sk, 'skin'); linen(cl)
        for o in (kitm, sk, cl): lean_on(o, keepers)
        for o in (kitm, sk): a_ = o.data.attributes.new('_FLOW', 'FLOAT', 'POINT')
        far = []
        for o, r_ in ((sk, .24), (kitm, .30), (cl, .28)):
            q = o.copy(); q.data = o.data.copy(); q.name = q.data.name = o.name + '_far'; link(q); active(q); m = modifier(q, 'DECIMATE', ratio=r_); bpy.ops.object.modifier_apply(modifier=m.name); far.append(q)
        for o in (kitm, sk, cl, *far): o.parent = ar; modifier(o, 'ARMATURE', object=ar); done.append(o)
        done.append(ar); tri = lambda L: sum(len(p.vertices) - 2 for o in L for p in o.data.polygons); print('OUT', name, 'near', tri((kitm, sk, cl)), 'far', tri(far), 'sole', round(float(sole), 4), 'above table', round(float(min(p[2] - .897 - (-p[1] - .29) * .172 for p in pc if p[1] < -.30 and .8 < p[2] < 1.0)), 4) if name == 'lean' else '', 'hands', info, 'rest error', round(err, 6))
    write(FOLDS * .5 + .5, W + '/cloth_n.png'); bpy.data.images['cloth_n.png'].reload(); sc.render.fps = FPS; sc.frame_start, sc.frame_end = 0, LOOP * FPS; bpy.ops.object.select_all(action='DESELECT')
    for o in done: o.hide_render = False; o.select_set(True)
    for i in bpy.data.images:
        if i.size[0] and i.filepath: pass
    bpy.ops.wm.save_as_mainfile(filepath=W + '/out.blend')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animation_mode='NLA_TRACKS', export_attributes=True, export_yup=True, export_def_bones=False, export_optimize_animation_size=False, export_tangents=False, export_vertex_color='ACTIVE')

if stage == 'rig': bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rig(A[2])
if stage == 'sim': sim(A[2])
if stage == 'skin': skin()
if stage == 'out': out(A[2])
if stage == 'look': bpy.ops.wm.open_mainfile(filepath=f'{W}/{A[2]}.blend'); sc = bpy.context.scene; preview(f'{W}/{A[3]}', eval(A[4]), hide=eval(A[5]) if len(A) > 5 else (), lit=len(A) > 6)  # any view of any stage, by hand
