"""What lives, or has died, out at sea. Grown from distance fields and painted point by point. Needs only numpy: run it with Blender's own python, not Blender.
  W=<work dir>; PYB=<Blender>/Contents/Resources/5.3/python/bin/python3.13
    $PYB tools/deep.py serpent W    skull and jaw walked out from their middle line, a long body, fins, teeth, barbels, weed
    $PYB tools/deep.py giant W      a back like a reef, and bone plates
    $PYB tools/deep.py arm W        one arm of the kraken, straight, its suckers modelled; and the head behind them, as much of it as anyone sees
    $PYB tools/deep.py raft W       split logs, rope, a mast
  each leaves W/NAME.glb; then node tools/optimize.mjs W NAME
  Metres, y up. The serpent faces +z with its nape at the origin and its tail at -z."""
import sys, json, struct, math, zlib, time, numpy as np
stage, W = sys.argv[1], sys.argv[2]; pi, F32 = math.pi, np.float32; T0 = time.time(); say = lambda *a: print(*a, round(time.time() - T0, 1), flush=True)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def C(*c): return np.array(c, F32)
def rnd(i, k=0): i = i.astype(np.int64); h = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1440662683 + k * 1274126177) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return ((h ^ (h >> 16)) & 0xffffff).astype(F32) / 16777216
def noise(P, f, k=0, wrap=None):
    q = P * f; i = np.floor(q); t = (q - i).astype(F32); t = t * t * (3 - 2 * t); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): j = i + (a, b, c); j = np.mod(j, wrap) if wrap is not None else j; o = o + rnd(j, k) * (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
    return o
def fbm(P, f, k=0, o=4): return sum(noise(P, f * 2.03 ** i, k + i) * .5 ** (i + 1) for i in range(o)) / (1 - .5 ** o)
def cells(P, size, k=0, wrap=None):
    q = (P / size).astype(F32); i = np.floor(q); a = np.full(len(q), 9., F32); b = a.copy(); idn = np.zeros(len(q), F32); to = np.zeros_like(q)
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                c = i + (x, y, z); m_ = np.mod(c, wrap) if wrap is not None else c; g = c + .5 + .62 * (np.stack([rnd(m_, k), rnd(m_, k + 1), rnd(m_, k + 2)], 1) - .5); v = q - g; d = (v * v).sum(1); m = d < a; b = np.where(m, a, np.minimum(b, d)); a = np.where(m, d, a); idn = np.where(m, rnd(m_, k + 3), idn); to[m] = v[m]
    return np.sqrt(b) - np.sqrt(a), idn, to
def cone(p, a, b, r, s): a, b = np.asarray(a, F32), np.asarray(b, F32); e = b - a; t = np.clip(((p - a) @ e) / (e @ e), 0, 1); return np.linalg.norm(p - a - t[:, None] * e, axis=1) - (r + (s - r) * t)
def egg(p, c, r): v = p - np.asarray(c, F32); r = np.asarray(r, F32); k = np.linalg.norm(v / r, axis=1); g = np.linalg.norm(v / (r * r), axis=1); return k * (k - 1) / np.maximum(g, 1e-6)
def seg(P, a, b): a, b = np.asarray(a), np.asarray(b); e = b - a; t = np.clip(((P - a) @ e) / (e @ e), 0, 1); return np.linalg.norm(P - a - t[:, None] * e, axis=1), t
def chunks(fn, P, n=250000): return np.concatenate([fn(P[i:i + n]) for i in range(0, len(P), n)])
def catmull(P, n):
    P = np.asarray(P, float); t = np.linspace(0, len(P) - 1 - 1e-6, n); i = t.astype(int); f = (t - i)[:, None]; g = lambda k: P[np.clip(i + k, 0, len(P) - 1)]
    a, b, c, d = g(-1), g(0), g(1), g(2); return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
def h1(*k): return (math.sin(sum(v * c for v, c in zip(k, (12.9898, 78.233, 37.719)))) * 43758.5453) % 1

# ------------------------------------------------------------------ out: pictures and a GLB, by hand
def png(a, srgb=False):
    a = np.clip(a, 0, 1).astype(float); rgb = a[..., :3]; rgb = np.where(rgb < .0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-9) ** (1 / 2.4) - .055) if srgb else rgb; a = np.concatenate([rgb, a[..., 3:]], -1); a = (a * 255 + .5).astype(np.uint8); h, w, c = a.shape
    raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, -1)], 1).tobytes(); k = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d)); return b'\x89PNG\r\n\x1a\n' + k(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, {3: 2, 4: 6}[c], 0, 0, 0)) + k(b'IDAT', zlib.compress(raw, 6)) + k(b'IEND', b'')
class Mesh:
    def __init__(s): s.p, s.n, s.u, s.c, s.j, s.w, s.i, s.k = [], [], [], [], [], [], [], 0
    def add(s, p, f, uv, c=(1, 1, 1, 1), j=None, w=None, n=None, out=None):
        """Triangles f. Turned to face away from `out` (a point, or one for each corner) when given; normals worked out when not."""
        p = np.asarray(p, float); f = np.asarray(f, int)
        if out is not None:
            o = np.broadcast_to(np.asarray(out, float), p.shape); g = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); m = (g * (p[f].mean(1) - o[f].mean(1))).sum(1).sum() < 0
            if m: f = f[:, ::-1]
        if n is None: g = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); n = np.zeros_like(p); [np.add.at(n, f[:, q], g) for q in range(3)]; key = np.unique(np.round(p, 4), axis=0, return_inverse=True)[1].ravel(); m = np.zeros((key.max() + 1, 3)); np.add.at(m, key, n); n = m[key]
        s.p.append(p); s.n.append(unit(n)); s.u.append(np.asarray(uv, float)); s.c.append(np.broadcast_to(np.asarray(c, float), (len(p), 4))); s.i.append(f + s.k); s.k += len(p)
        if j is not None: s.j.append(np.broadcast_to(j, (len(p), 4))); s.w.append(np.broadcast_to(w, (len(p), 4)))
    def tris(s): return sum(len(i) for i in s.i)
def grid(nu, nv): a = (np.arange(nv)[:, None] * (nu + 1) + np.arange(nu)[None]).ravel(); b = a + nu + 1; return np.concatenate([np.stack([a, b, a + 1], 1), np.stack([a + 1, b, b + 1], 1)])
def glb(path, meshes, mats, bones=None):
    bin_, views, acc, imgs = bytearray(), [], [], []
    def view(b, target=None): 
        while len(bin_) % 4: bin_.append(0)
        views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(b), **({'target': target} if target else {})}); bin_.extend(b); return len(views) - 1
    def A(x, ct, ty, norm=False, box=False, t=34962): x = np.ascontiguousarray(x); acc.append({'bufferView': view(x.tobytes(), t), 'componentType': ct, 'count': len(x) if ty != 'SCALAR' else x.size, 'type': ty, **({'normalized': True} if norm else {}), **({'min': x.min(0).tolist(), 'max': x.max(0).tolist()} if box else {})}); return len(acc) - 1
    M, tex = [], {}
    def T(b): 
        if id(b) not in tex: imgs.append({'bufferView': view(b), 'mimeType': 'image/png'}); tex[id(b)] = len(imgs) - 1
        return {'index': tex[id(b)]}
    for name, m in mats.items():
        o = {'name': name, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': m.get('rough', 1)}}; q = o['pbrMetallicRoughness']
        if 'c' in m: q['baseColorTexture'] = T(m['c'])
        if 'r' in m: q['metallicRoughnessTexture'] = T(m['r']); q['metallicFactor'] = 1; o['occlusionTexture'] = T(m['r'])
        if 'n' in m: o['normalTexture'] = T(m['n'])
        if m.get('mask'): o['alphaMode'] = 'MASK'; o['alphaCutoff'] = .45
        if m.get('two'): o['doubleSided'] = True
        M.append(o)
    me, nodes = [], []
    for name, m, mat in meshes:
        p = np.concatenate(m.p); a = {'POSITION': A(p.astype(F32), 5126, 'VEC3', box=True), 'NORMAL': A(np.concatenate(m.n).astype(F32), 5126, 'VEC3'), 'TEXCOORD_0': A(np.concatenate(m.u).astype(F32), 5126, 'VEC2'), 'COLOR_0': A((np.clip(np.concatenate(m.c), 0, 1) * 65535 + .5).astype(np.uint16), 5123, 'VEC4', True)}
        if m.j: w = np.concatenate(m.w).astype(F32); a['JOINTS_0'] = A(np.concatenate(m.j).astype(np.uint8), 5121, 'VEC4'); a['WEIGHTS_0'] = A(w / w.sum(1, keepdims=True), 5126, 'VEC4')
        me.append({'name': name, 'primitives': [{'attributes': a, 'indices': A(np.concatenate(m.i).astype(np.uint32).ravel(), 5125, 'SCALAR', t=34963), 'material': list(mats).index(mat)}]}); nodes.append({'name': name, 'mesh': len(me) - 1, **({'skin': 0} if m.j else {})}); print(name, m.tris(), 'tris', len(p), 'points')
    g = {'asset': {'version': '2.0'}, 'scene': 0, 'materials': M, 'meshes': me, 'nodes': nodes}; top = list(range(len(nodes)))
    if bones:
        first = len(nodes); ib = []
        for n, at in bones: nodes.append({'name': n, 'translation': list(map(float, at))}); m = np.eye(4, dtype=F32); m[:3, 3] = -np.asarray(at); ib.append(m.T.ravel())
        J = list(range(first, len(nodes))); nodes.append({'name': 'rig', 'children': J}); top.append(len(nodes) - 1); g['skins'] = [{'joints': J, 'inverseBindMatrices': A(np.array(ib, F32), 5126, 'MAT4', t=None), 'skeleton': len(nodes) - 1}]
    g['scenes'] = [{'nodes': top}]
    if imgs: g['images'] = imgs; g['samplers'] = [{'wrapS': 10497, 'wrapT': 10497, 'magFilter': 9729, 'minFilter': 9987}]; g['textures'] = [{'source': i, 'sampler': 0} for i in range(len(imgs))]
    while len(bin_) % 4: bin_.append(0)
    g['accessors'] = acc; g['bufferViews'] = views; g['buffers'] = [{'byteLength': len(bin_)}]; j = json.dumps(g).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(bin_)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)); say('OUT', len(bin_) // 1024, 'KB')
def slopes(H, w, h, wm, hm, k=1.):
    """A height in metres on a sheet that repeats, wm by hm metres, to a picture of normals. Down the picture is +v, so green is turned over."""
    x = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * w / wm / 2 * k; y = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * h / hm / 2 * k; return unit(np.dstack([-x, y, np.ones_like(H)])) * .5 + .5
def tube(P, r, nu, up=(0, 1, 0), squash=1.):
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); N = np.zeros_like(P); n = np.asarray(up, float)
    for i in range(len(P)): n = unit(n - (n @ T[i]) * T[i]); N[i] = n
    B = np.cross(T, N); a = np.arange(nu + 1) / nu * 2 * pi; r = np.broadcast_to(r, len(P)); v = P[:, None] + (N[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None] * squash) * r[:, None, None]; s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); uv = np.stack([np.repeat(s[:, None], nu + 1, 1), np.repeat(a[None] / 2 / pi, len(P), 0)], -1); return v.reshape(-1, 3), grid(nu, len(P) - 1), uv.reshape(-1, 2), np.repeat(P, nu + 1, 0)

# ================================================================== the serpent
HS, LONG, SP = 3.7, 84., 34  # metres to a unit of skull; length of body; joints along it
def lip(f): return -.165 + .034 * np.sin(f * 5.6 + .2) * ss(.55, .95, f) + .055 * ss(1.9, 2.4, f)
EYE = (.300, 1.06, .185); HINGE = (.36, -.20)
def skull(h):
    x, f, u = h.T; add = lambda d, e, k: smin(d, e, k)
    d = egg(h, (0, .40, .06), (.37, .70, .35)); d = add(d, egg(h, (.27, .34, -.13), (.21, .50, .35)), .12); d = add(d, cone(h, (.17, .92, .02), (.085, 2.28, -.045), .215, .125), .16)
    d = add(d, egg(h, (0, 2.40, -.035), (.185, .20, .135)), .10); d = add(d, cone(h, (0, .55, .27), (0, 2.2, .055), .13, .070), .09)
    for a, b in ((1.25, .040), (1.50, .046), (1.74, .040), (1.97, .034)): d = add(d, egg(h, (0, a, .345 - .125 * a + .045), (.045, .10, b)), .06)
    d = add(d, cone(h, (.13, 1.55, .13), (.30, 1.00, .285), .035, .080), .06); d = add(d, cone(h, (.30, 1.00, .285), (.41, .20, .36), .080, .095), .06); d = add(d, cone(h, (.41, .20, .36), (.50, -.42, .42), .095, .030), .07)  # brow, running back into a horn of bone
    d = add(d, cone(h, (0, .72, .33), (0, -.30, .47), .065, .085), .08); d = add(d, cone(h, (.27, 1.22, -.04), (.43, .18, -.10), .045, .10), .07)
    d = add(d, cone(h, (.17, 1.2, .12), (.105, 2.25, .055), .045, .038), .05); d = add(d, cone(h, (.21, 1.05, -.12), (.135, 2.3, -.115), .042, .036), .045)
    d = smax(d, -egg(h, (.290, 1.55, .015), (.075, .34, .055)), .11); d = smax(d, -egg(h, (.47, .56, .14), (.09, .24, .10)), .09); d = smax(d, -egg(h, (.20, .30, .50), (.10, .42, .08)), .08)
    d = add(d, cone(h, (0, .30, -.03), (0, -.60, -.03), .455, .515), .12)                                                       # gill covers, wide enough for the neck to come out of
    d = smax(d, -egg(h, (EYE[0] + .055, EYE[1], EYE[2]), (.115, .15, .098)), .045); e = h - np.asarray(EYE, F32); r = np.linalg.norm(e, axis=1); d = smin(d, np.maximum(r - .118, np.minimum(.030 - e[:, 2], .055 + e[:, 2])), .03)
    d = smax(d, -egg(h, (.115, 2.42, .075), (.030, .065, .030)), .02)
    d = smax(d, lip(f) - u - 3 * ss(.74, .46, f), .03); return smax(d, -egg(h, (0, 1.42, -.20), (.105, .92, .10)), .035)
def jaw(h):
    x, f, u = h.T; q = cone(h, (.25, .30, -.36), (.165, 1.25, -.350), .150, .112); q = smin(q, cone(h, (.165, 1.25, -.350), (.070, 2.28, -.255), .112, .075), .08); q = smin(q, egg(h, (0, 2.30, -.275), (.125, .15, .080)), .08); q = smin(q, egg(h, (0, 1.10, -.42), (.20, 1.12, .085)), .09); q = smin(q, cone(h, (0, 2.12, -.33), (0, 1.80, -.42), .045, .03), .07)
    q = smin(q, cone(h, (.27, .5, -.43), (.15, 1.5, -.40), .05, .03), .06); q = smax(q, u - (lip(f) - .012) - 3 * ss(.62, .40, f), .03); return smax(q, -egg(h, (0, 1.42, -.205), (.108, .92, .135)), .035)
fold = lambda P: np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1).astype(F32)
def walk(sdf, f0, f1, u0, nu, nv, cap=.30):
    """From a middle line outwards: the furthest skin each way. The last part turns to face forward, and closes the nose."""
    s = np.linspace(0, 1, nu); a = np.linspace(0, 2 * pi, nv); k = np.clip((s - (1 - cap)) / cap, 0, 1); fi = f0 + (f1 - f0) * np.clip(s / (1 - cap), 0, 1); tip = np.sin(k * pi / 2 * .998); side = np.cos(k * pi / 2 * .998)
    S, A = np.meshgrid(np.arange(nu), a); S, A = S.ravel(), A.ravel(); o = np.stack([np.zeros(len(S)), fi[S], u0(fi[S])], 1).astype(F32); d = np.stack([-np.sin(A) * side[S], tip[S], -np.cos(A) * side[S]], 1).astype(F32); t = np.full(len(S), 1.05, F32); on = np.ones(len(S), bool)
    for _ in range(70):
        i = np.nonzero(on)[0]
        if not len(i): break
        e = chunks(lambda q: sdf(fold(q)), o[i] + d[i] * t[i][:, None]); t[i] -= np.maximum(e * .62, 0); on[i[(e < .0012) | (t[i] < .02)]] = False
    return (o + d * np.maximum(t, .02)[:, None]).reshape(nv, nu, 3), o.reshape(nv, nu, 3)
def grad(sdf, P, e=.006): K = np.array([(1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)], F32); return unit(sum(k * chunks(lambda q: sdf(fold(q)), P + k * e)[:, None] for k in K)).astype(F32)
def blur(a, r): 
    for _ in range(r): a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.pad(a, ((0, 0), (1, 0)), 'edge')[:, :-1] + np.pad(a, ((0, 0), (0, 1)), 'edge')[:, 1:]) / 5
    return a
def bake(sdf, P, low, both, upper):
    """Paints one walked skin and measures how it differs from the light mesh that will carry it."""
    nv, nu = P.shape[:2]; p = P.reshape(-1, 3); N = grad(sdf, p); f, u = p[:, 1], p[:, 2]; ax = np.abs(p[:, 0]); ao = np.ones(len(p), F32)
    for r, k in ((.03, .5), (.08, .45), (.2, .45), (.42, .3)): ao -= k * np.clip(1 - chunks(lambda q: both(fold(q)), p + N * r) / r, 0, 1) * .8
    ao = np.clip(ao, .05, 1); wob = p + (np.stack([noise(p, 9., 40 + i) for i in range(3)], 1) - .5) * .035; e1, i1, t1 = cells(wob, .092, 3); e2, i2, t2 = cells(wob, .046, 11); back = (t1[:, 1] * -1); big = ss(.02, .32, e1) * np.clip(.55 + .7 * back, 0, 1); fine = ss(.02, .32, e2) * np.clip(.6 - .5 * t2[:, 1], 0, 1)
    snout = ss(1.0, 1.7, f) ; wb = (1 - snout) * ss(-.25, .05, u) * upper; inside = ((N[:, 2] < -.25) & (f > .62) & (u < lip(f) + .13) & (ax < .24)).astype(F32) if upper else ((N[:, 2] > .15) & (f > .55) & (ax < .20)).astype(F32); inside = blur(inside.reshape(nv, nu), 2).ravel()
    hide = (big * .016 * wb + fine * .0065 * (1 - wb)) * (1 - inside); wr = np.abs(noise(wob, 13., 70) * 2 - 1); wrk = ss(.20, 0, wr) * (.5 * ss(.5, .1, f) * ss(.1, -.2, u) + .8 * np.exp(-(np.linalg.norm(fold(p) - np.array(EYE), axis=1) / .2) ** 2) + .5 * (1 - upper)); pit = ss(.62, .8, noise(p, 34., 75)) * snout
    gill = np.zeros(len(p)) 
    if upper:
        for i, a in enumerate((-.44, -.33, -.22, -.11)): c = a + .22 * (u + .05) ** 2 - .05 * np.sin(u * 5) + .02 * noise(p, 7., 77 + i); gill = np.maximum(gill, np.exp(-((f - c) / .017) ** 2) * ss(.30, .16, np.abs(u + .10)) * (ax > .2))
    cr = np.abs(noise(p, 6., 80) - .5); crack = ss(.03, 0, cr) * ss(.5, .7, noise(p, 2.2, 83)); h = hide - .010 * wrk * (1 - inside) - .006 * crack - .006 * pit - .055 * gill + .012 * (np.exp(-((gill - .25) / .16) ** 2) * (gill > .02)) + .004 * (fbm(p, 40, 90, 3) - .5)
    SC = [((.34, 1.45, .22), (.36, .55, .16)), ((.30, 1.30, .28), (.42, .60, .34)), ((-.12, 2.15, .12), (-.22, 1.35, .20)), ((-.40, .80, .02), (-.50, .10, .05)), ((.12, 1.95, .13), (-.09, 1.62, .19)), ((-.24, 1.6, -.38), (-.25, .9, -.44)), ((.46, .30, .20), (.52, -.35, .08))]; sc = np.zeros(len(p), F32)
    for i, (a, b) in enumerate(SC): d, t = seg(p + (np.stack([noise(p, 9., 100 + i), noise(p, 9., 110 + i), noise(p, 9., 120 + i)], 1) - .5) * .07, a, b); sc = np.maximum(sc, ss(.026, .007, d / (.35 + .65 * np.sin(pi * np.clip(t, .02, .98)))))
    h = h * (1 - .8 * sc) - .010 * ss(.4, 1, sc) + .010 * np.exp(-((sc - .3) / .2) ** 2) * (sc > .03); crust = ss(.60, .74, fbm(p, 4.2, 170)) * ss(-.3, .2, N[:, 2]) * ss(1.9, 1.2, f) * (1 - inside); eb, ib, tb = cells(wob, .030, 31); barn = ss(.05, .4, eb) * (ib > .35); h = h + crust * barn * .012
    # colour: black-green above, slate with a bruise in it, the throat like old candle
    up = ss(-.30, .16, u + .10 * (fbm(p, 3.1, 130) - .5) * 2) * (1 if upper else .25); mott = fbm(p, 5., 131); c = mix(C(.185, .168, .122), C(.036, .047, .043), up[:, None]); c = mix(c, C(.010, .017, .019), (ss(.02, .30, u + .22 * (mott - .5)) * .9 * upper)[:, None]); c = mix(c, C(.095, .105, .070), (ss(.55, .75, fbm(p, 2.7, 140)) * .45 * up)[:, None]); idn = i1 * wb + i2 * (1 - wb); c = c * (.66 + .6 * idn)[:, None] * (.75 + .5 * fbm(p, 22, 150, 3))[:, None]
    gap = 1 - (ss(.02, .22, e1) * wb + ss(.02, .22, e2) * (1 - wb)); c = c * (1 - .55 * gap * (1 - inside))[:, None]; c = mix(c, C(.30, .235, .19), (sc * .62)[:, None]); c = mix(c, C(.17, .165, .14) * (.45 + .7 * ib)[:, None], (crust * barn * .8)[:, None]); c = mix(c, C(.052, .066, .030), (crust * (1 - barn) * .55)[:, None]); c = mix(c, C(.085, .012, .012), (np.clip(gill * 1.3, 0, 1) * .9)[:, None]); c = mix(c, C(.060, .018, .018) * (.45 + noise(p, 16., 180))[:, None], inside[:, None]); edge = ss(.05, .0, np.abs(u - lip(f))) * (f > .6) * (1 - inside); c = mix(c, C(.20, .165, .125), (edge * .45)[:, None]); c = mix(c, C(.010, .011, .011), (.85 * np.exp(-(np.linalg.norm(fold(p) - np.array(EYE), axis=1) / .135) ** 4))[:, None]); c = c * (.5 + .5 * ao)[:, None]
    rough = np.clip(.47 + .22 * gap - .10 * up + .30 * crust - .10 * sc + .16 * (fbm(p, 9, 190, 3) - .5) + .12 * wrk, .2, .95); rough = mix(rough, .22, inside)
    # the light mesh: every so many steps of the same walk, so the two agree at its corners
    (lu, lv) = low; iu = np.round(np.linspace(0, 1, lu + 1) ** .92 * (nu - 1)).astype(int); iv = np.round(np.linspace(0, nv - 1, lv + 1)).astype(int); L = P[np.ix_(iv, iu)]; Ln = N.reshape(nv, nu, 3)[np.ix_(iv, iu)].copy(); Ln[0] = Ln[-1] = unit(Ln[0] + Ln[-1]); Ln[:, -1] = (0, 1, 0)
    def lift(X): gu = np.interp(np.arange(nu), iu, np.arange(lu + 1)); gv = np.interp(np.arange(nv), iv, np.arange(lv + 1)); a, b = np.minimum(gu.astype(int), lu - 1), np.minimum(gv.astype(int), lv - 1); fa, fb = (gu - a)[None, :, None], (gv - b)[:, None, None]; return (X[b][:, a] * (1 - fa) + X[b][:, a + 1] * fa) * (1 - fb) + (X[b + 1][:, a] * (1 - fa) + X[b + 1][:, a + 1] * fa) * fb
    Pl, Nl = lift(L), unit(lift(Ln)); Hh = blur(h.reshape(nv, nu), 1); Q = P + N.reshape(nv, nu, 3) * Hh[..., None]; du = lambda X: np.gradient(X, axis=1) * (nu - 1); dv = lambda X: (np.roll(X, -1, 0) - np.roll(X, 1, 0)) / 2 * (nv - 1); n = unit(np.cross(du(Q), dv(Q))); n = n * np.sign((n * Nl).sum(-1, keepdims=True)); Pu, Pv = du(Pl), dv(Pl); Tu, Tv = Pu - (Pu * Nl).sum(-1, keepdims=True) * Nl, Pv - (Pv * Nl).sum(-1, keepdims=True) * Nl; Lu, Lv = (Tu ** 2).sum(-1) + 1e-7, (Tv ** 2).sum(-1) + 1e-7; Tu, Tv = Tu / Lu[..., None], Tv / Lv[..., None]; s = 1 / np.sqrt(np.maximum(1 / Lu, 1 / Lv)); m = np.dstack([(n * Tu).sum(-1) * Lu / s, (n * Tv).sum(-1) * Lv / s, np.maximum((n * Nl).sum(-1), .15)]); m = unit(m); m[..., 1] *= -1; m[:, -3:] = (0, 0, 1)
    return dict(P=L, N=Ln, iu=iu / (nu - 1), iv=iv / (nv - 1), c=c.reshape(nv, nu, 3), n=m * .5 + .5, r=np.dstack([ao.reshape(nv, nu), rough.reshape(nv, nu), np.zeros((nv, nu))]))
def girth(l): return np.interp(l, (-3, 0, 3, 8, 16, 26, 38, 52, 66, 76, 84), (1.40, 1.55, 1.42, 1.62, 2.25, 2.60, 2.42, 1.90, 1.18, .55, .04))
def weigh(l):
    """Which two joints carry a point so far along; the nape goes with the head."""
    s = np.clip(np.asarray(l, float), 0, LONG) / LONG * (SP - 1); i = np.minimum(s.astype(int), SP - 2); f = s - i; hd = 1 - ss(.2, 3.4, np.asarray(l, float)); return np.stack([i, i + 1, np.full_like(i, SP), 0 * i], 1), np.stack([(1 - f) * (1 - hd), f * (1 - hd), hd, 0 * f], 1)
def ring(l, a): r = girth(l); top = np.cos(a); return np.stack([np.sin(a) * r * .80 * (1 - .10 * np.clip(top, 0, 1) ** 2), top * r * (1.04 + .05 * np.clip(top, 0, 1) ** 6), -l], 1)
def serpent():
    both = lambda q: np.minimum(skull(q), jaw(q)); PX = 1024; H1 = 664; H2 = PX - H1 - 8
    P, _ = walk(skull, -.56, 2.36, lambda f: .02 - .02 * ss(.8, 2.2, f) + .02 * (f < .4), PX, H1); say('skull'); J, _ = walk(jaw, .24, 2.26, lambda f: -.435 + .115 * ss(1.0, 2.26, f), PX, H2); say('jaw')
    A = bake(skull, P, (50, 34), both, 1); say('skin'); B = bake(jaw, J, (26, 18), both, 0); say('skin')
    def atlas(k, gap): o = np.zeros((PX, PX, 3)); o[:H1] = A[k]; o[H1:H1 + 4] = A[k][0]; o[H1 + 4:H1 + 8] = B[k][0]; o[H1 + 8:] = B[k]; return o
    col, nor, rgh = atlas('c', 0), atlas('n', 0), atlas('r', 0); np.savez_compressed(W + '/head_c.npz', c=col, n=nor)
    head = Mesh(); wd = lambda q: np.stack([q[..., 0], q[..., 2], q[..., 1]], -1) * HS  # x, along, up -> x, up, along
    def put(D, y0, hh, bone, mid):
        nv, nu = D['P'].shape[:2]; p = wd(D['P']); q = np.array(p); uv = np.stack([np.broadcast_to(D['iu'][None], (nv, nu)), np.broadcast_to((y0 + .5 + D['iv'][:, None] * (hh - 1)) / PX, (nv, nu))], -1); n = wd(D['N']); F = grid(nu - 1, nv - 1); o = np.stack([0 * p[..., 0], np.full(p.shape[:2], mid * HS), p[..., 2] * .92], -1)
        head.add(p.reshape(-1, 3), F, uv.reshape(-1, 2), j=(bone, 0, 0, 0), w=(1, 0, 0, 0), n=n.reshape(-1, 3), out=o.reshape(-1, 3))
    # the edge of the gill cover folds in under itself, so nobody looks inside
    A['P'][:, 0, :] = A['P'][:, 0, :] * np.array([.80, 1, .80]) + np.array([0, .05, 0]); A['P'][:, 1, 1] += .055 * np.sin(np.linspace(0, 2 * pi, A['P'].shape[0]) * 9) - .02
    put(A, 0, H1, SP, 0.); put(B, H1 + 8, H2, SP + 1, -.42)
    # a body, one sheet of scales repeated
    body = Mesh(); nr, na = 100, 16; l = np.concatenate([[-1.6], np.linspace(0, 1, nr) ** 1.08 * LONG]); a = np.linspace(-pi, pi, na + 1); L, AA = np.meshgrid(l, a, indexing='ij'); L, AA = L.ravel(), AA.ravel(); p = ring(L, AA); j, w = weigh(L); q = p * [1, 1, 0] + [0, 0, 0]; n = np.stack([np.sin(AA) / .8, np.cos(AA), 0 * AA], 1); t = noise(np.stack([L * .16, np.sin(AA), np.cos(AA)], 1), 1.3, 7); g = noise(np.stack([L * .55, np.sin(AA) * 1.4, np.cos(AA) * 1.4], 1), 1.5, 9); tone = (.62 + .7 * t) * (.75 + .5 * g); cc = np.stack([tone * (1 + .10 * (g - .5)), tone, tone * (1 - .16 * (t - .5)), np.ones(len(L))], 1) * .92; cc[:, 3] = 1
    body.add(p, grid(na, nr), np.stack([(L + 1.6) / (LONG + 1.6), AA / 2 / pi + .5], 1), cc, j, w, n, out=p * [0, 0, 1])
    # fins: one ragged sail down the back, and a pair behind the gills
    fin = Mesh(); nf = 118; l = np.linspace(.4, LONG - .6, nf); hgt = 1.15 + 2.9 * np.exp(-((l - 2.6) / 3.4) ** 2) + .55 * np.exp(-((l - 24) / 12) ** 2) - .45 * ss(50, 78, l) + 1.3 * np.exp(-((l - 80) / 3.5) ** 2); hgt = hgt * (.78 + .44 * noise(np.stack([l, l * 0, l * 0], 1), .55, 3)); v = np.linspace(0, 1, 4)
    p = np.array([[(0, girth(q) * 1.06 - .22 + h * y * (.92), -q - h * y * (.20 + .42 * y)) for y in v] for q, h in zip(l, hgt)]); L = np.repeat(l, 4); j, w = weigh(L); c = np.stack([np.ones(len(L))] * 3 + [np.tile(v, nf)], 1); fin.add(p.reshape(-1, 3), grid(3, nf - 1), np.stack([L / LONG, 1 - np.tile(v, nf) * .985], 1), c, j, w, np.tile([1., 0, 0], (len(L), 1)))
    for g in (1, -1):
        for l0, y0, sz in ((4.6, -.35, 3.4), (30., -.9, 1.6)): t, s = np.meshgrid(np.linspace(0, 1, 7), np.linspace(0, 1, 5), indexing='ij'); t, s = t.ravel(), s.ravel(); r = girth(l0) * .8; an = .25 + t * 1.05; p = np.stack([g * (r * .92 + s * sz * np.cos(an) * .55), y0 - s * sz * (.32 + .1 * t) + .10 * np.sin(t * 9) * s, -(l0 + t * sz * .32 + s * sz * np.sin(an) * .95)], 1); j, w = weigh(np.full(len(t), l0)); fin.add(p, grid(4, 6), np.stack([(t * .9 + .05) / 10, 1 - s * .97], 1), np.stack([.8 + 0 * t] * 3 + [s * .8], 1), j, w, np.tile([g * .6, .7, .2], (len(t), 1)))
    # teeth, eyes, barbels, barnacles, weed
    kit = Mesh(); H = lambda x, f, u: np.array([x * HS, u * HS, f * HS]); one = lambda b: dict(j=(b, 0, 0, 0), w=(1, 0, 0, 0))
    def rim(sdf, f, u): x = np.linspace(.01, .40, 120); d = sdf(np.stack([x, x * 0 + f, x * 0 + u], 1).astype(F32)); i = np.nonzero(d < 0)[0]; return x[i[-1]] if len(i) else .07
    for up in (1, 0):
        n = 19 if up else 17
        for i in range(n):
            f = mix(.80, 2.44, i / (n - 1)) if up else mix(.86, 2.34, i / (n - 1))
            for g in (1, -1):
                if h1(i, g, up) < .09: continue
                f_ = f + .02 * (h1(i, g, 4) - .5); z = (.070 + .10 * abs(math.sin(i * 1.7 + up * .8)) + .055 * (f > 2.0)) * (.75 + .6 * h1(i, g + 3, up)); u0 = float(lip(f_)); x = rim(skull if up else jaw, f_, u0 + (.035 if up else -.045)) - .012; s = -1 if up else 1; b = u0 + (.045 if up else -.055); out_ = .022
                pts = [(x, f_, b), (x + out_, f_ + .012, b + s * z * .6), (x + out_ * .3, f_ - z * .22, b + s * z * 1.25)]; v, F, uv, o = tube([H(g * q[0], q[1], q[2]) for q in catmull(pts, 3)], np.array([.017, .012, .001]) * (1 + z * 2) * HS, 4); c = np.repeat(mix(C(.16, .10, .05), C(.36, .31, .22), np.linspace(0, 1, 3)[:, None] ** .7), 5, 0); kit.add(v, F, uv * 0 + .25, np.concatenate([c, 0 * c[:, :1]], 1), out=o, **one(SP if up else SP + 1))
    for g in (1, -1):
        e = H(g * (EYE[0] - .012), EYE[1], EYE[2]); X = unit(np.array([g * .90, .10, .42])); Y = unit(np.cross((0, 1, 0), X)); Z = np.cross(X, Y); a, b = np.meshgrid(np.linspace(.001, pi * .58, 7), np.arange(13) / 12 * 2 * pi, indexing='ij'); a, b = a.ravel(), b.ravel(); d = X * np.cos(a)[:, None] + (Y * np.cos(b)[:, None] + Z * np.sin(b)[:, None]) * np.sin(a)[:, None]; y, z = np.sin(a) * np.cos(b), np.sin(a) * np.sin(b); r = np.sin(a); slit = np.abs(y) < .12; c = np.where((r < .22)[:, None], C(.003, .003, .003), np.where((r < .62)[:, None], C(.22, .17, .06), C(.02, .018, .012))); c = np.where((slit & (r < .6))[:, None], C(.003, .003, .003), c); kit.add(e + d * .082 * HS, grid(12, 6), np.full((len(a), 2), .75), np.concatenate([c, 0 * c[:, :1]], 1), n=d, out=e, **one(SP))
        for (x, f, u), (dx, df, du), ln, r, b in (((.15, 2.30, -.07), (.55, -.10, .10), 1.95, .014, SP), ((.10, 2.20, -.34), (.12, .05, -.6), .95, .016, SP + 1), ((.21, 1.30, -.43), (.25, -.25, -.7), .80, .014, SP + 1)):
            t = np.linspace(0, 1, 9); q = np.stack([x + dx * ln * (t - .35 * t * t), f + ln * (df * t - .62 * t * t), u + ln * (du * t - .50 * t ** 1.8)], 1); v, F, uv, o = tube([H(g * k[0], k[1], k[2]) for k in q], r * HS * (1 - t) ** .7 + .012, 4); c = np.repeat(mix(C(.075, .065, .050), C(.20, .14, .085), t[:, None]), 5, 0); kit.add(v, F, uv * 0 + .25, np.concatenate([c, np.repeat(t ** 1.5, 5)[:, None] * .9], 1), out=o, **one(b))
    R = np.random.default_rng(5)
    for i in range(46):
        if i < 20: f, sd = R.uniform(-.3, 1.3), R.choice([-1, 1]); an = R.uniform(.15, 1.5); d = np.array([math.sin(an), 0, math.cos(an)]); t = np.linspace(.9, .1, 200); q = np.array([0, f, .02]) + d * t[:, None]; k = np.nonzero(skull(q.astype(F32)) < 0)[0]; q = q[k[0]]; at, dirn, bone = H(sd * q[0], q[1], q[2]), np.array([sd * d[0], d[2], 0]), dict(one(SP))
        else: l_ = R.choice([9, 17, 24, 31, 44]) + R.normal(0, 1.0); an = R.choice([-1, 1]) * abs(R.normal(.75, .28)); at = ring(np.array([l_]), np.array([an]))[0]; dirn = unit([math.sin(an), math.cos(an), 0]); j, w = weigh(np.array([l_])); bone = dict(j=j[0], w=w[0])
        s = R.uniform(.09, .21); X = unit(np.cross(dirn, (.3, .2, 1))); Y = np.cross(dirn, X); b = np.arange(6) / 5 * 2 * pi; rg = lambda r, h, k=0: at + dirn * h + (X * np.cos(b)[:, None] + Y * np.sin(b)[:, None]) * (r * (1 + .15 * np.sin(b * 3 + i)))[:, None]; v = np.concatenate([rg(s, -.04), rg(s * .52, s * .85), rg(s * .30, s * .55)]); c = np.repeat(np.array([(.07, .068, .055), (.19, .18, .15), (.012, .012, .010)]) * R.uniform(.7, 1.1), 6, 0); kit.add(v, grid(5, 2), np.full((18, 2), .25), np.concatenate([c, 0 * c[:, :1]], 1), out=np.concatenate([np.repeat([at - dirn], 12, 0), np.repeat([at + dirn * s], 6, 0)]), **bone)
    for i in range(16):
        if i < 6: f = R.uniform(.5, 1.6); sd = R.choice([-1, 1]); at = H(sd * (.25 - .05 * f), f, -.42); bone = one(SP + 1); ln = R.uniform(1.2, 2.8)
        else: l_ = R.uniform(3, 46); an = R.choice([-1, 1]) * R.uniform(.5, 1.5); at = ring(np.array([l_]), np.array([an]))[0]; j, w = weigh(np.array([l_])); bone = dict(j=j[0], w=w[0]); ln = R.uniform(1.4, 3.2)
        out_ = np.array([np.sign(at[0]), 0, 0]); t = np.linspace(0, 1, 7); q = at + out_ * (.10 + .25 * t)[:, None] + np.array([0, -1, 0]) * (t * ln)[:, None] + np.array([0, 0, 1]) * (.2 * np.sin(t * 5 + i))[:, None]; wv = (.10 + .05 * np.sin(t * 17 + i)) * (1 - t ** 3) + .01; p = np.concatenate([q - np.array([0, 0, 1]) * wv[:, None], q + np.array([0, 0, 1]) * wv[:, None]]); F = np.array([x for k in range(6) for x in ((k, k + 1, k + 7), (k + 1, k + 8, k + 7))]); c = np.concatenate([np.tile(mix(C(.030, .034, .012), C(.085, .075, .022), t[:, None]), (2, 1)), np.tile(t, 2)[:, None] * .8], 1); two = np.concatenate([F, F[:, ::-1] + 14]); kit.add(np.concatenate([p, p]), two, np.full((28, 2), .25), np.concatenate([c, c]), n=np.concatenate([np.tile(out_, (14, 1)), np.tile(-out_, (14, 1))]), **bone)
    sc, sn, sr = scales(); fc = sail(); say('sheets')
    png_ = lambda a, s=False: png(a, s); half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    bones = [(f's{i}', (0, 0, -LONG * i / (SP - 1))) for i in range(SP)] + [('skull', (0, 0, 0)), ('maw', (0, HINGE[1] * HS, HINGE[0] * HS))]
    glb(W + '/serpent.glb', [('head', head, 'head'), ('body', body, 'body'), ('fin', fin, 'fin'), ('kit', kit, 'kit')], {'head': dict(c=png_(col, True), n=png_(nor), r=png_(half(rgh))), 'body': dict(c=png_(sc, True), n=png_(sn), r=png_(half(sr))), 'fin': dict(c=png_(fc, True), rough=.5, mask=1, two=1), 'kit': dict(rough=.45)}, bones); print('all', head.tris() + body.tris() + fin.tris() + kit.tris())
def scales(w=1024, h=512, wm=8.56, hm=13.):
    """Overlapping scales, broad plates under the belly, scuffed and stained. Repeats both ways; top and bottom rows are the belly's middle."""
    X, Y = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h); nx, ny = 26, 44; per = lambda f, k, a=1.: noise(np.stack([X.ravel() * f, Y.ravel() * f * a, 0 * X.ravel()], 1), 1., k, (f, int(f * a), 1)).reshape(h, w); fb = lambda f, k, a=1.: sum(per(f * 2 ** i, k + i, a) * .5 ** (i + 1) for i in range(4)) / .9375
    wx = (fb(4, 300) - .5) * 1.0; wy = (fb(4, 310) - .5) * 1.5; x, y = X * nx + wx, Y * ny + wy; H = np.zeros((h, w)); idn = np.zeros((h, w)); edge = np.ones((h, w)); done = np.zeros((h, w), bool)
    for back in (2, 1, 0):  # the scale nearest the head lies on top
        i = np.floor(x) - back; sh = np.mod(i, 2) * .5; j = np.floor(y - sh); 
        for dj in (0,):
            r = rnd(np.stack([np.mod(i, nx), np.mod(j, ny), 0 * i], -1), 5); lost = r < .035; t = (x - i) / (1.95 + .35 * r); v = (y - sh - j - .5) * 2; tip = np.where(t > .45, np.sqrt(np.clip(1 - ((t - .45) / .55) ** 2, 0, 1)), 1) * 1.03; m = (t >= 0) & (t <= 1) & (np.abs(v) < tip) & ~done & ~lost; q = np.clip((tip - np.abs(v)) * .5, 0, 1); q = np.minimum(q, (1 - t) * 1.6); H = np.where(m, .010 + .050 * t - .014 * v * v + .012 * np.exp(-(v / .12) ** 2) * ss(0, .5, t) + .008 * r, H); idn = np.where(m, r, idn); edge = np.where(m, ss(0, .14, q), edge); done |= m
    edge = np.where(done, edge, 0); d = np.minimum(Y, 1 - Y); belly = ss(.135, .105, d + .010 * (fb(6, 320) - .5) * 2); fr = (X * 15 + .10 * (fb(5, 330) - .5) + 1.5 * d) % 1; mid = ss(.0, .012, d); plate = ss(0, .10, fr) * (.45 + .55 * fr) * ss(1., .93, fr); H = H * (1 - belly) + belly * plate * .055 * (.7 + .3 * mid); edge = mix(edge, ss(0, .07, fr) * ss(1., .95, fr) * (.6 + .4 * mid), belly)
    line = np.exp(-(((d - .27) + .006 * np.sin(X * 2 * pi * 3)) / .008) ** 2); H += .035 * line; wrk = ss(.16, 0, np.abs(fb(9, 340) * 2 - 1)) * ss(.45, .65, fb(3, 345)); H += -.016 * wrk + .006 * (fb(40, 350) - .5); sc = np.zeros((h, w))
    for i, (a, b, c_, e) in enumerate(((.15, .33, .34, .40), (.17, .36, .36, .43), (.60, .62, .72, .74), (.78, .24, .84, .36), (.45, .70, .50, .58))): dd, t = seg(np.stack([X.ravel() * wm, Y.ravel() * hm, 0 * X.ravel()], 1) + (np.stack([fb(5, 360 + i).ravel(), fb(5, 370 + i).ravel(), 0 * X.ravel()], 1) - .5) * .6, (a * wm, b * hm, 0), (c_ * wm, e * hm, 0)); sc = np.maximum(sc, ss(.10, .03, dd / (.3 + .7 * np.sin(pi * np.clip(t, .02, .98)))).reshape(h, w))
    H = H * (1 - .85 * sc) + .02 * sc; crust = ss(.60, .70, fb(4, 380)) * ss(.16, .3, d) * (1 - sc); eb, ib, _ = cells(np.stack([X.ravel() * 60, Y.ravel() * 90, 0 * X.ravel() + .5], 1), 1., 31, (60, 90, 1)); barn = (ss(.05, .4, eb) * (ib > .45)).reshape(h, w); ib = ib.reshape(h, w); H += crust * barn * .05
    up = ss(.12, .30, d + .07 * (fb(5, 390) - .5) * 2); top = ss(.27, .44, d + .10 * (fb(4, 400) - .5) * 2); c = mix(C(.185, .168, .122), C(.040, .052, .047), up[..., None]); c = mix(c, C(.009, .016, .019), (top * .92)[..., None]); bar = ss(.52, .66, fb(5, 410, 1.) * .6 + .4 * (.5 + .5 * np.sin(X * 2 * pi * 4 + 2.5 * fb(3, 415)))) * up * (1 - top); c = mix(c, C(.080, .080, .054), (bar * .55)[..., None]); c = c * (.62 + .66 * idn)[..., None] * (.75 + .5 * fb(24, 420))[..., None]; c = c * (.34 + .66 * edge)[..., None]; c = mix(c, c * 1.5 + .012, (ss(.040, .062, H) * .5 * (1 - belly))[..., None]); c = mix(c, C(.23, .185, .145), (sc * .6)[..., None]); c = mix(c, C(.17, .165, .14) * (.4 + .8 * ib)[..., None], (crust * barn * .8)[..., None]); c = mix(c, C(.045, .058, .026), (crust * (1 - barn) * .6)[..., None]); c = c * (1 - .35 * wrk)[..., None]
    r = np.dstack([.35 + .65 * edge, np.clip(.41 + .25 * (1 - edge) + .28 * crust + .2 * (fb(12, 430) - .5) + .08 * belly, .18, .95), 0 * H]); return c, slopes(H, w, h, wm, hm, 1.25), r
def sail(w=512, h=256):
    """Fin: soft rays with torn skin between. The top row is the edge."""
    X, Y = np.meshgrid((np.arange(w) + .5) / w, 1 - (np.arange(h) + .5) / h); per = lambda f, k, a: noise(np.stack([X.ravel() * f, Y.ravel() * f * a, 0 * X.ravel()], 1), 1., k, (f, 9999, 1)).reshape(h, w); fb = lambda f, k, a=.5: sum(per(f * 2 ** i, k + i, a) * .5 ** (i + 1) for i in range(4)) / .9375
    n = 18; x = X * n + .9 * (fb(3, 500) - .5) * Y; i = np.floor(x); f = x - i - .5; r = rnd(np.stack([np.mod(i, n), 0 * i, 0 * i], -1), 7); ray = ss(.13 * (1.15 - Y), .03 * (1.1 - Y), np.abs(f + .12 * (r - .5))); long_ = .74 + .26 * r; torn = .46 + .38 * r + .30 * (fb(9, 510) - .5) - .22 * (1 - (2 * f) ** 2) * (.5 + r); web = ss(torn + .02, torn - .03, Y); hole = ss(.70, .74, fb(8, 520, .6) + .10 * Y); al = np.maximum(web * (1 - hole), ray * (Y < long_)); al = np.where(Y < .10, 1, al)
    c = mix(C(.022, .015, .014), C(.120, .034, .022), ss(.02, .55, Y)[..., None]); c = mix(c, C(.20, .095, .045), ss(.45, .95, Y)[..., None]); c = c * (.55 + .8 * fb(12, 530))[..., None]; c = mix(c, C(.055, .035, .024), (ray * .75)[..., None]); vein = ss(.05, 0, np.abs(fb(14, 540, .7) - .5)); c = c * (1 - .4 * vein)[..., None]; return np.concatenate([c, al[..., None]], -1)

# ================================================================== the giant
def hide(n=512, m=10.):
    X, Y = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n); P = lambda f: np.stack([X.ravel() * f, Y.ravel() * f, 0 * X.ravel() + .5], 1); per = lambda f, k: noise(P(f), 1., k, (f, f, 1)).reshape(n, n); fb = lambda f, k, o=4: sum(per(f * 2 ** i, k + i) * .5 ** (i + 1) for i in range(o)) / (1 - .5 ** o)
    w = np.stack([fb(4, 600).ravel(), fb(4, 610).ravel(), 0 * X.ravel()], 1) - .5; w[:, 2] = 0; e1, i1, _ = cells(P(9) + w * 1.6, 1., 3, (9, 9, 1)); e2, i2, _ = cells(P(26) + w * 3, 1., 13, (26, 26, 1)); e1, i1, e2, i2 = [q.reshape(n, n) for q in (e1, i1, e2, i2)]; big, small = ss(.02, .34, e1), ss(.02, .4, e2); H = .16 * big * (.6 + .7 * i1) + .045 * small * (.4 + i2) + .07 * (fb(5, 620) - .5) + .02 * (fb(50, 630, 3) - .5); crack = ss(.07, .0, e1); r = np.dstack([.45 + .55 * big * (.6 + .4 * small), np.clip(.62 - .22 * big + .25 * (fb(8, 640) - .5), .25, .95), np.clip(crack + .3 * ss(.05, 0, np.abs(fb(7, 650) - .5)), 0, 1)]); return slopes(H, n, n, m, m, 1.), r
UVM = 112.  # metres the whole 0..1 of the giant's unwrapping spans
def giant():
    M = Mesh(); R = np.random.default_rng(11)
    def back(z0, z1, wide, high, nz, na, lump, seed):
        z = np.linspace(z0, z1, nz + 1); a = np.linspace(-1.5, 1.5, na + 1); Z, A = np.meshgrid(z, a, indexing='ij'); Z, A = Z.ravel(), A.ravel(); s = (Z - z0) / (z1 - z0); W_, H_ = wide(s), high(s); u = np.stack([Z * .09, np.sin(A) * 1.6, np.cos(A) * 1.6], 1); big = fbm(u, 1.0, seed, 3) - .5; mid_ = fbm(u, 3.4, seed + 9, 3) - .5; keel = np.exp(-(A / .16) ** 2); rib = np.sin(Z * .72 + 2.2 * big + np.abs(A) * 1.4) * ss(.15, .7, np.abs(A)); d = lump * (1.5 * big + .55 * mid_ + .16 * rib + .30 * keel); e = np.minimum(1, H_ / 3.); p = np.stack([np.sin(A) * (W_ + d * e), np.cos(A) * (H_ + d * e) - 3.4, Z], 1)
        cav = np.clip(.62 + 1.1 * mid_ + .16 * rib + .5 * big, .25, 1.15); wet = ss(4.5, .5, p[:, 1]); c = mix(C(.040, .047, .048), C(.088, .088, .078), ss(.35, .7, big + .5)[:, None]) * cav[:, None]; c = mix(c, C(.020, .030, .024), (wet * .75)[:, None]); arc = A * 11; M.add(p, grid(na, nz), np.stack([(Z + 40) / UVM * .8 % 1 if False else (Z - z0) / UVM, (arc + 18) / UVM], 1), np.concatenate([c, .10 * keel[:, None] + 0 * Z[:, None]], 1), out=p * [0, 0, 1] - [0, 6, 0]); return lambda zz, aa: (lambda ss_: np.array([math.sin(aa) * float(wide(ss_)), math.cos(aa) * float(high(ss_)) - 3.4, zz]))((zz - z0) / (z1 - z0))
    wide = lambda s: 12.8 * np.sin(pi * np.clip(s, 0, 1) ** .82) ** .62 * (1 - .32 * s) + .05; high = lambda s: 10.6 * np.sin(pi * np.clip(s, 0, 1) ** .72) ** .85 * (1 - .18 * s) + 1.6 * np.exp(-((s - .80) / .06) ** 2) + .05
    at = back(-54, 40, wide, high, 54, 18, 2.3, 700)                                           # shoulders behind, a second rise towards the tail (+z trails)
    brow = back(-80, -60, lambda s: 5.4 * np.sin(pi * np.clip(s, 0, 1) ** .9) ** .55 + .05, lambda s: 5.4 * np.sin(pi * np.clip(s, 0, 1) ** 1.15) ** .7 + .05, 12, 10, 1.0, 750)  # the crown of a head, awash
    def slab(base, n, t, h, w, th, nr, na, seed, snap=0, bend=.35):
        """One plate: thick at the root, grooved by growth, worn and split along its edge."""
        n, t = unit(n), unit(t); b = np.cross(n, t); s = np.linspace(0, 1, nr + 1); a = np.arange(na + 1) / na * 2 * pi; S, A = np.meshgrid(s, a, indexing='ij'); S, A = S.ravel(), A.ravel(); q = np.stack([S * 2.2 + seed * 7.3, np.cos(A) * 1.1, np.sin(A) * 1.1], 1); no = fbm(q, 1.5, 800 + seed, 3) - .5; fr = np.cos(A); prof = np.interp(S, (0, .18, .42, .7, .88, 1), (.78, 1, .97, .70, .40, .03) if not snap else (.8, 1, 1, .92, .80, .62)); chip = 1 - .55 * ss(.52, .75, noise(np.stack([S * 6 + seed, np.sign(fr) * 3., S * 0], 1), 1., 820 + seed)) * np.abs(fr) ** 3 * ss(.1, .3, S); rx = w * prof * chip * (1 + .55 * no * ss(0, .3, S)); ry = th * (1 - .78 * S ** .8) * (1 + .5 * (noise(np.stack([np.cos(A) * 2 + 9, S * .7 + seed, np.sin(A) * 2 + 9], 1), 1., 840) - .5)); hh = h * (S + (snap * .30 * (noise(np.stack([np.cos(A) * 1.5 + 9, S * 0 + seed, np.sin(A) * 1.5 + 9], 1), 1., 860) - .5) * ss(.6, 1, S)) + .10 * no * ss(.4, 1, S) * np.abs(fr)); sweep = bend * h * S ** 1.7
        p = np.asarray(base) + n * (hh - .12 * h * (1 - S))[:, None] + t * (fr * rx + sweep)[:, None] + b * (np.sin(A) * ry * np.sqrt(np.clip(1.08 - fr ** 4 * .75, .1, 1)))[:, None]
        g = np.abs(np.sin(A * 3.5 + 4 * no)) ; edge = np.abs(fr) ** 2; c = mix(C(.030, .032, .031), C(.115, .108, .088), (ss(.15, .95, S) * .75 * (.5 + .5 * g))[:, None]); c = mix(c, C(.185, .175, .148), (edge * ss(.3, .8, S) * .45)[:, None]); c = c * (.50 + .5 * ss(0, .4, S))[:, None] * (.7 + .6 * (no + .5))[:, None]; glow = np.clip((1 - edge) * ss(1., .25, S) * (.35 + .65 * (1 - g)), 0, 1)
        M.add(p, grid(na, nr), np.stack([S * h * .30 / UVM + .3 + seed % 7 * .021, A * w * .42 / UVM + .05], 1), np.concatenate([c, glow[:, None]], 1), out=np.asarray(base) + n * (hh * .9)[:, None] + t * sweep[:, None])
        if snap: k = len(M.p) - 1; r = p[-(na + 1):]; m = r.mean(0) - n * h * .05; M.add(np.concatenate([r, [m]]), [(i, i + 1, na + 1) for i in range(na)], np.full((na + 2, 2), .4), (.055, .050, .042, .1), out=m - n * 3)
    z = -49.; i = 0
    while z < 37:
        s = (z + 54) / 94; e = h1(i, 3); H_ = (1.6 + 9.0 * math.sin(pi * min(1, max(0, s) ** .80)) ** 1.5) * (.66 + .62 * e); w = H_ * (.34 + .13 * h1(i, 5)) + .25; aa = (h1(i, 6) - .5) * .13 + (.07 if i % 2 else -.07); p = at(z, aa); slab(p - [0, .9, 0], (math.sin(aa) + .10 * (h1(i, 7) - .5), 1, .10), (0, -.05, 1), H_, w, w * .30 + .12, 7, 12, i, snap=int(i in (3, 8, 12)), bend=.30 + .22 * h1(i, 8)); z += w * 1.30 + .45; i += 1
    rows = i
    for sd in (1, -1):
        for row, (a0, k, step) in enumerate(((.40, .52, 4.6), (.78, .30, 4.4), (1.12, .16, 4.8))):
            z = -46. + 1.7 * row + (sd > 0) * 1.5
            while z < 32 - row * 4:
                s = (z + 54) / 94; e = h1(z, row, sd); H_ = (1. + 7.4 * math.sin(pi * max(0, s) ** .8) ** 1.3) * k * (.6 + .8 * e) + .35
                if e > .10: aa = sd * (a0 + (h1(z, 2, sd) - .5) * .16); p = at(z, aa); n = np.array([math.sin(aa) * 1.15, math.cos(aa) + .15, .12]); slab(p - unit(n) * .8, n, (0, 0, 1), H_ + .6, H_ * (.42 + .16 * h1(z, 4, sd)) + .2, H_ * .16 + .14, (5, 4, 3)[row], (9, 7, 6)[row], int(h1(z, row, sd) * 90) + 20, snap=int(e > .88), bend=.4)
                z += step * (.75 + .5 * h1(z, 9, sd))
    for sd in (1, -1):
        for k, (z, a, h) in enumerate(((-71, .62, 3.0), (-68, .72, 2.2), (-65.5, .80, 1.5), (-66, .15, 1.6))): slab(brow(z, sd * a) - [0, .5, 0], (sd * math.sin(a) * .8, 1, .55), (0, -.3, 1), h, h * .34, h * .18, 5, 7, 60 + k, bend=.55)
    # what is left of a ship that met it: a mast, its yard, and stays still caught between the plates
    t = np.linspace(0, 1, 8); m = catmull([(-7.4, 2.0, -9), (-3.0, 9.5, -12), (2.2, 16.6, -14.4)], 8); wood = lambda n, k=1.: np.concatenate([np.tile(C(.060, .048, .036) * k, (n, 1)), np.zeros((n, 1))], 1); v, F, uv, o = tube(m, .34 - .16 * t, 7); M.add(v, F, uv / UVM, wood(len(v)), out=o); q = m[5]; yd = np.array([q + np.array([-4.6, .2, -2.2]) * k + np.array([0, -1.4 * k * k, 0]) for k in np.linspace(-1, .7, 6)]); v, F, uv, o = tube(yd, .16, 6); M.add(v, F, uv / UVM, wood(len(v)), out=o)
    for a, b, sag in ((m[7], (6.5, 4.8, -2), 2.0), (m[6], (-9.0, 3.0, 4), 2.6), (yd[0], (-10.0, 2.0, -20), 1.4)): k = np.linspace(0, 1, 9)[:, None]; v, F, uv, o = tube(np.asarray(a) * (1 - k) + np.asarray(b) * k - np.array([0, 1, 0]) * sag * 4 * k * (1 - k), .055, 4); M.add(v, F, uv / UVM, wood(len(v), .6), out=o)
    n, r = hide(); half = r; glb(W + '/giant.glb', [('giant', M, 'giant')], {'giant': dict(n=png(n), r=png(half))}); print('plates', rows)

# ================================================================== the kraken
ARM = 50.
def thick(l): s = np.clip(np.asarray(l, float) / ARM, 0, 1); return .035 + 2.4 * (1 - s) ** 1.12 + .6 * (1 - s) ** 8  # heavy at the root, a whip at the end
CUP = (.43, .57)  # the strip's rows, as shares of the picture
def flesh(n=1024):
    """Wet skin that repeats both ways. Towards the middle of the picture lies the pale side; the top and bottom rows are the back. The strip along the very middle is for the suckers: from the foot of the stalk, over the rim, down into the cup."""
    X, Y = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n); P = lambda fx, fy, z=.5: np.stack([X.ravel() * fx, Y.ravel() * fy, 0 * X.ravel() + z], 1); per = lambda fx, fy, k: noise(P(fx, fy), 1., k, (fx, fy, 1)).reshape(n, n); fb = lambda fx, fy, k, o=4: sum(per(fx * 2 ** i, fy * 2 ** i, k + i) * .5 ** (i + 1) for i in range(o)) / (1 - .5 ** o)
    w = np.stack([fb(5, 5, 1000).ravel(), fb(5, 5, 1010).ravel(), 0 * X.ravel()], 1) - .5; w[:, 2] = 0; cl = lambda f, k, a=1.2: [q.reshape(n, n) if q.ndim == 1 else q.reshape(n, n, 3) for q in cells(P(f, f) + w * a, 1., k, (f, f, 1))]; e1, i1, t1 = cl(14, 3); e2, i2, t2 = cl(34, 13, 2.); e3, i3, t3 = cl(80, 23, 3.)
    d = np.abs(Y - .5) * 2 + .10 * (fb(3, 6, 1020) - .5); pale = ss(.46, .30, d); back = ss(.45, .75, d); b1 = np.linalg.norm(t1[..., :2], axis=2); wart = ss(.40 + .12 * i1, .05, b1) * (i1 > .42) * back; b2 = np.linalg.norm(t2[..., :2], axis=2); bead = ss(.46, .08, b2) * (1 - .7 * pale)
    ring_ = np.abs(fb(26, 3, 1030) * 2 - 1); wr = ss(.22, 0, ring_) * (.35 + .65 * ss(.25, .55, d)) ; long_ = np.sin(Y * 2 * pi * 9 + 5 * fb(3, 3, 1040)) * .5 + .5; H = .085 * wart + .022 * bead * (.5 + i2) + .007 * ss(.03, .3, e3) - .030 * wr + .020 * long_ * ss(.3, .6, d) + .05 * (fb(4, 4, 1050) - .5)
    m = fb(3, 4, 1060); m2 = fb(11, 11, 1070); c = mix(C(.150, .058, .042), C(.062, .034, .032), ss(.35, .66, m)[..., None]); c = mix(c, C(.095, .078, .068), (ss(.52, .70, fb(4, 5, 1080)) * .7)[..., None]); c = mix(c, C(.27, .125, .080), (ss(.52, .60, m2) * ss(.35, .55, m) * .55)[..., None]); c = c * (.72 + .5 * i2)[..., None]; c = mix(c, C(.20, .105, .075), (wart * .35)[..., None]); c = mix(c, C(.46, .35, .28) * (.62 + .6 * fb(18, 9, 1090))[..., None], (pale * .85)[..., None]); c = c * (1 - .45 * wr)[..., None] * (.80 + .20 * ss(.02, .25, e2))[..., None]
    ao = np.clip(1 - .5 * wr - .25 * (1 - ss(.02, .3, e2)), .2, 1); ro = np.clip(.34 + .22 * (fb(6, 6, 1100) - .5) + .10 * wr + .06 * pale, .12, .9); N = slopes(H, n, n, 7., 7., 1.)
    t = (Y - CUP[0]) / (CUP[1] - CUP[0]); on = (t > 0) & (t < 1); th = X * 2 * pi; w1 = fb(5, 5, 1110) - .5; w2 = fb(22, 22, 1120) - .5; spoke = np.cos(th * 34 + 3 * np.sin(th * 5) + 5 * w1); fine_ = np.cos(th * 71 + 9 * w1); tt = t + .035 * w1 + .02 * w2; rim_ = np.exp(-((tt - .47) / .075) ** 2); cup = ss(.60, .86, tt); wall = ss(.36, .18, tt); under = np.exp(-((tt - .335) / .035) ** 2); lipin = np.exp(-((tt - .575) / .025) ** 2)
    c2 = mix(C(.40, .27, .20), C(.17, .068, .050), (wall * (.55 + .9 * (w1 + .5)))[..., None]); c2 = mix(c2, C(.52, .42, .33), (rim_ * (.75 + .5 * w2))[..., None]); c2 = mix(c2, C(.24, .105, .075), (ss(.54, .66, tt) * .85)[..., None]); c2 = mix(c2, C(.022, .010, .010), cup[..., None]); c2 = c2 * (1 - .62 * under - .45 * lipin)[..., None] * (1 - .22 * (1 - spoke) * ss(.36, .44, tt) * (1 - cup))[..., None] * (.82 + .5 * (fb(40, 40, 1130) - .5) + .2 * (w2 + .5))[..., None]
    H2 = .10 * rim_ - .10 * under - .06 * lipin + (.020 * spoke + .008 * fine_) * ss(.36, .46, tt) * (1 - .6 * cup) + .022 * w2 + .03 * w1 * wall; N2 = slopes(H2, n, n, 6., 2.4 / (CUP[1] - CUP[0]), 1.); e = ss(0, .03, t) * ss(1, .97, t) * on; N = np.where(on[..., None], unit(mix(np.dstack([0 * e, 0 * e, 1 + 0 * e]), N2 * 2 - 1, e[..., None])) * .5 + .5, N)
    return np.where(on[..., None], np.clip(c2, 0, 1), c), N, np.dstack([np.where(on, np.clip(1 - .75 * cup - .45 * under - .3 * lipin, .12, 1), ao), np.where(on, np.clip(.30 + .16 * w2 + .12 * wall - .06 * rim_, .14, .8), ro), 0 * H])
def arm():
    M = Mesh(); L = np.concatenate([[0], np.cumsum(1 / np.linspace(1, 2.6, 76))]); L = L / L[-1] * ARM; L = ARM * (1 - (1 - L / ARM) ** 1.0); nu = 18; r = thick(L); run = np.concatenate([[0], np.cumsum(np.diff(L) / (2 * pi * (r[1:] + r[:-1]) / 2))]); a = np.arange(nu + 1) / nu * 2 * pi; A, Li = np.meshgrid(a, L); A, Li = A.ravel(), Li.ravel(); R_ = thick(Li); ru = np.interp(Li, L, run)
    def skin(l, a):  # a = 0 is the back; the side with the suckers is broad and flat, with a flange along each edge of it
        r = thick(l); c, s = np.cos(a), np.sin(a); y = np.where(c > 0, c * 1.02, c * .74); x = s * (1.0 + .16 * np.exp(-((c + .42) / .22) ** 2)); lump = 1 + .055 * np.sin(l * .9 + 2 * a) * ss(1.2, .4, np.abs(c)) + .05 * np.sin(l * .37 + a); return np.stack([x * r * lump, y * r * lump, l], -1)
    G_ = lambda l, a, e=.01: unit(np.cross(skin(l, a + e) - skin(l, a - e), skin(np.minimum(l + e, ARM), a) - skin(np.maximum(l - e, 0), a)))
    for a0, v0 in ((0, 0.), (pi, CUP[1])): a = a0 + np.arange(nu // 2 + 1) / (nu // 2) * pi; A, Li = np.meshgrid(a, L); A, Li = A.ravel(), Li.ravel(); p = skin(Li, A); c = np.ones((len(p), 4)); c[:, :3] *= (.86 + .14 * np.cos(A))[:, None]; c[:, 3] = 0; nn = G_(Li, A); nn *= np.sign((nn * p * [1, 1, 0]).sum(1, keepdims=True)); M.add(p, grid(nu // 2, len(L) - 1), np.stack([np.interp(Li, L, run), v0 + (A - a0) / pi * CUP[0]], 1), c, n=nn, out=p * [0, 0, 1])
    l, i = .8, 0  # suckers, in two rows that take turns
    while thick(l) > .17:
        r = float(thick(l)); g = 1 if i % 2 else -1; w = r * (.385 + .075 * h1(i, 1)) * (.62 if h1(i, 2) > .95 else 1); a = pi + g * (.49 + .05 * (h1(i, 5) - .5)); o = skin(np.array(l), np.array(a)); lean = .22 * (h1(i, 6) - .5); n_ = unit(np.array([math.sin(a) * .55 + .16 * (h1(i, 7) - .5), math.cos(a), lean])); t = unit(np.array([0, 0, 1.]) - n_ * n_[2]); b = np.cross(n_, t); k = 14 if r > 1.7 else 10 if r > .95 else 7 if r > .5 else 5
        prof = np.array([(.90, -.24, 0), (.76, .12, .20), (1.0, .36, .36), (1.10, .52, .47), (.93, .64, .56), (.60, .44, .70), (.0, .06, 1)]) if r > .5 else np.array([(.86, -.2, 0), (1.06, .42, .44), (.62, .40, .66), (.0, .10, 1)]); q = np.arange(k + 1) / k * 2 * pi; wob = 1 + .055 * np.sin(q * 2 + 9 * h1(i, 8)) + .035 * np.sin(q * 3 + i)
        v = np.concatenate([o + n_ * h * w * .95 * (.85 + .3 * h1(i, 9)) + (t * np.cos(q)[:, None] + b * np.sin(q)[:, None]) * w * e * wob[:, None] for e, h, _ in prof]); tint = (.80 + .42 * h1(i, 3)) * (C(1., .90, .82) if h1(i, 4) > .6 else C(1., 1., .97) if h1(i, 4) > .25 else C(.92, .84, .84)); M.add(v, grid(k, len(prof) - 1), np.stack([h1(i, 10) + np.tile(q, len(prof)) / 2 / pi, CUP[0] + .003 + np.repeat(prof[:, 2], k + 1) * (CUP[1] - CUP[0] - .006)], 1), np.concatenate([np.clip(np.tile(tint, (len(v), 1)), 0, 1.), np.ones((len(v), 1))], 1), out=np.tile(o - n_ * w * .8, (len(v), 1))); l += r * (.45 + .05 * h1(i, 11)); i += 1
    print('suckers', i, 'tris', M.tris())
    K, mh = crown(); c, n, r = flesh(); half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4; glb(W + '/arm.glb', [('arm', M, 'flesh'), ('head', K, 'hide')], {'flesh': dict(c=png(c, True), n=png(n), r=png(half(r))), 'hide': dict(c=png(mh[0], True), n=png(mh[1]), r=png(half(mh[2])))})

# the head: a soft bag behind, a brow, and an eye standing out on either side of it. Every point is somewhere along a ray from one place inside it, so one round picture covers it without a seam or a stretch
HO, TM = np.array([0, -1.6, .4]), math.radians(122); DISC = .462; IRIS = (.805, .995)
EC, EB = np.array([4.05, 1.55, 3.55]), 1.42; EA = unit(np.array([.90, .30, .20])); EH = unit(np.cross((0, 1, 0), EA)); EU = np.cross(EA, EH)
def body(P):
    q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], 1); d = egg(q, (0, .15, -5.6), (5.5, 4.7, 6.6)); d = smin(d, egg(q, (0, -.6, 3.1), (4.5, 3.7, 4.4)), 1.6); d = smin(d, egg(q, (3.45, 1.30, 3.40), (2.0, 1.85, 2.35)), 1.5)
    for a, b, r, s in (((1.3, -1.6, 5.0), (3.4, -8.0, 13.0), 1.75, 1.5), ((2.9, -1.9, 3.6), (9.6, -8.4, 8.4), 1.8, 1.5), ((3.0, -2.2, .9), (11.2, -8.6, 1.6), 1.65, 1.4)): d = smin(d, cone(q, a, b, r, s), 2.3)
    d = smin(d, cone(q, (0, .9, 4.6), (0, 1.4, -1.), .9, 1.2), 1.5)
    return d
def eyewise(D):  # where a ray passes the eye: across, and up; and how square to it
    q = np.stack([np.abs(D[:, 0]), D[:, 1], D[:, 2]], 1); f = q @ EA; k = ((EC - HO) @ EA) / np.maximum(f, 1e-3); v = q * k[:, None] + HO - EC; return np.where(f > .3, v @ EH, 9.), np.where(f > .3, v @ EU, 9.), q
def slitwise(a, b): e = 1 - (a / 1.12) ** 2; return np.maximum(b - (.27 * e + .20 * a), -(b + .64 * e - .10 * a))  # the opening between the lids: under nought, one sees the eye
def reach(D, deep=True):
    lo, hi = np.full(len(D), 1.), np.full(len(D), 16.)
    for _ in range(22): m = (lo + hi) / 2; out_ = body(HO + D * m[:, None]) > 0; hi = np.where(out_, m, hi); lo = np.where(out_, lo, m)
    r = (lo + hi) / 2; P = HO + D * r[:, None]; back = ss(1.5, -3., P[:, 2]); neck = np.exp(-((P[:, 2] - .1 - .10 * P[:, 1]) / 1.0) ** 2); r = r - .20 * neck * ss(-3, 1, P[:, 1]) + .16 * (fbm(P * [1, 1, .55], .42, 1200, 2) - .5) * 2 * back + .07 * np.sin(P[:, 2] * 1.05 + 2.2 * noise(P, .35, 1203)) * back * ss(3.6, .5, P[:, 1])  # it hangs, and gathers at the neck
    a, b, q = eyewise(D); v = EC - HO; tc = q @ v; perp = np.sqrt(np.maximum((v @ v) - tc ** 2, 0)); near = np.hypot(a, b) < 3.4; ball = tc + np.sqrt(np.maximum(EB ** 2 - perp ** 2, 0)); hug = np.where(perp < EB + .22, tc + np.sqrt(np.maximum((EB + .22) ** 2 - perp ** 2, 0)), 0); s = slitwise(a, b); R = smax(r, hug, .55); up = ss(-.2, .3, b)
    R = R + (.10 + .10 * up) * np.exp(-((s - .15) / .13) ** 2) - .07 * np.exp(-((s - .42) / .10) ** 2) + .06 * np.exp(-((s - .62) / .10) ** 2) * (1 - .3 * up) + .34 * np.exp(-((b - 1.18 - .12 * a) / .34) ** 2) * np.exp(-(a / 1.35) ** 2); return np.where(near, mix(ball - .26, R, ss(-.03, .10, s)), r), s, a, b
def at(D): t = np.arccos(np.clip(D[:, 1], -1, 1)); q = np.arctan2(D[:, 2], D[:, 0]); k = np.sin(t / 2) / math.sin(TM / 2) * DISC; return np.stack([DISC + .003 + k * np.cos(q), DISC + .003 + k * np.sin(q)], 1)
def hide_(P, N, s, a, b, ao):
    q = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], 1); back = ss(1.2, -2., P[:, 2]); low = ss(.6, -2.6, P[:, 1]); eye = np.exp(-(np.maximum(s, 0) / .75) ** 2) * (np.hypot(a, b) < 3.2); wob = P + (np.stack([noise(P, .9, 1210 + i) for i in range(3)], 1) - .5) * .5
    e1, i1, t1 = cells(wob, .95, 1220); e2, i2, t2 = cells(wob, .36, 1230); e3, i3, t3 = cells(wob, .15, 1240); d1, d2, d3 = [np.linalg.norm(t, axis=1) for t in (t1, t2, t3)]; rough_ = np.clip((1 - .72 * back) * (.45 + .9 * fbm(P, .45, 1250, 2)) - .4 * low, .08, 1.2)
    big = ss(.36, .04, d1) ** 1.4 * (i1 > .55) * rough_; mid_ = ss(.46, .06, d2) * (.35 + .65 * i2) * rough_; small = ss(.50, .08, d3) * (.4 + .6 * i3); wr = ss(.16, 0, np.abs(noise(wob * [1, 1, 2.0], 1.15, 1260) * 2 - 1)) * (.35 + .65 * np.exp(-((P[:, 2] - .3) / 1.6) ** 2)) + .25 * ss(.12, 0, np.abs(noise(wob, 2.7, 1262) * 2 - 1)); ring_ = (.5 + .5 * np.cos(s * 27 + 3.5 * noise(P, 1.3, 1264))) * eye * ss(.16, .34, s); crow = ss(.55, .95, np.cos(np.arctan2(b, a) * 17 + 3 * noise(P, .9, 1266))) * eye * ss(.35, .8, s)
    h = .115 * big + .046 * mid_ + .015 * small * (.55 + .45 * rough_) - .040 * wr - .038 * ring_ - .030 * crow + .05 * (fbm(P, 1.6, 1270, 3) - .5); sc = np.zeros(len(P))
    for i, (u0, u1) in enumerate((((3.0, 4.0, -3.0), (4.9, 1.8, -6.2)), ((3.4, 3.7, -3.2), (5.2, 1.5, -6.0)), ((4.6, 2.6, .2), (4.9, -.6, 1.6)), ((-2.5, 4.4, -4), (-4.8, 2.2, -7)), ((2.0, 3.5, 4.4), (3.4, 1.0, 7.0)), ((4.7, .5, -8.4), (3.2, 3.2, -9.6)))): d, t = seg(P + (np.stack([noise(P, .8, 1300 + i), noise(P, .8, 1310 + i), noise(P, .8, 1320 + i)], 1) - .5) * .9, u0, u1); sc = np.maximum(sc, ss(.13, .03, d / (.3 + .7 * np.sin(pi * np.clip(t, .02, .98)))))
    er, ir, tr = cells(P, 1.15, 1330); rr = np.linalg.norm(tr, axis=1); mark = np.exp(-((rr - .22 - .12 * ir) / .035) ** 2) * (ir > .45) * ss(.52, .60, fbm(P, .33, 1335, 2)) * back; h = h * (1 - .75 * sc) + .03 * sc - .03 * ss(.6, 1, sc) + .022 * mark
    # colour is laid on as the animal lays it on: a pale ground, a rust veil over it, dark sacs crowded into blots
    blot = fbm(P, .34, 1340, 3); blot2 = fbm(P, 1.25, 1345, 3); up = ss(-2.6, 1.6, P[:, 1] + 1.2 * (blot2 - .5)); c = mix(C(.40, .30, .235), C(.175, .070, .050), (up * (.70 + .5 * (blot2 - .5)))[:, None]); c = mix(c, C(.055, .028, .028), (ss(.46, .62, blot) * .85 * up)[:, None]); c = mix(c, C(.30, .150, .100), (ss(.55, .68, blot2) * ss(.55, .42, blot) * .55)[:, None]); dots = ss(.42, .20, d3) * (i3 > .35); c = c * (1 - .42 * dots * ss(.35, .6, blot2 + .15))[:, None]; pale_ = ss(.44, .16, d2) * (i2 > .80); c = mix(c, C(.44, .33, .25), (pale_ * .45 * up)[:, None])
    c = mix(c, C(.36, .19, .13), (np.clip(big * 1.1, 0, 1) * .5)[:, None]); c = mix(c, C(.028, .015, .016), (np.exp(-((s - .02) / .09) ** 2) * (np.hypot(a, b) < 3) * .9)[:, None]); c = mix(c, C(.30, .135, .095), (np.exp(-((s - .19) / .07) ** 2) * (np.hypot(a, b) < 3) * .6)[:, None]); c = c * (1 - .50 * np.clip(wr + ring_ * .8 + crow * .6, 0, 1))[:, None]; c = mix(c, C(.48, .37, .30), (np.clip(sc * .75 + mark * .45, 0, 1))[:, None]); c = c * (.40 + .60 * ao)[:, None]
    return h, c, np.clip(.30 + .14 * (blot2 - .5) - .06 * back + .16 * np.clip(wr, 0, 1) + .10 * sc - .05 * small, .13, .8)
def crown(n=1024):
    X, Y = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n); x, y = (X - DISC - .003).ravel(), (Y - DISC - .003).ravel(); k = np.minimum(np.hypot(x, y) / DISC, 1.05); t = 2 * np.arcsin(np.minimum(k * math.sin(TM / 2), .995)); q = np.arctan2(y, x); D = np.stack([np.sin(t) * np.cos(q), np.cos(t), np.sin(t) * np.sin(q)], 1); Z = [np.concatenate(z) for z in zip(*[reach(D[i:i + 200000]) for i in range(0, len(D), 200000)])]; R, s, a, b = Z; P = HO + D * R[:, None]; G = lambda F: (np.gradient(F.reshape(n, n, 3), axis=1) * n, np.gradient(F.reshape(n, n, 3), axis=0) * n); Pu, Pv = G(P); Nl = unit(np.cross(Pu, Pv)); Nl *= np.sign((Nl * D.reshape(n, n, 3)).sum(-1, keepdims=True)); N = Nl.reshape(-1, 3); say('head form')
    im = R.reshape(n, n); ao = np.ones((n, n))
    for w_, g in ((5, 1.5), (18, .8), (50, .35)): ao -= np.clip((blur(im, w_ * 2) - im) * g, 0, .5)
    out_ = [hide_(P[i:i + 200000], N[i:i + 200000], s[i:i + 200000], a[i:i + 200000], b[i:i + 200000], np.clip(ao.ravel()[i:i + 200000], .2, 1)) for i in range(0, len(P), 200000)]; h, c, ro = [np.concatenate(z) for z in zip(*out_)]; say('head hide'); Hu, Hv = G(P + N * h[:, None]); m = unit(np.cross(Hu, Hv)); m *= np.sign((m * Nl).sum(-1, keepdims=True)); Tu, Tv = Pu - (Pu * Nl).sum(-1, keepdims=True) * Nl, Pv - (Pv * Nl).sum(-1, keepdims=True) * Nl; Lu, Lv = (Tu ** 2).sum(-1) + 1e-7, (Tv ** 2).sum(-1) + 1e-7; k = np.sqrt(np.maximum(Lu, Lv)) ; nm = unit(np.dstack([(m * Tu).sum(-1) / np.sqrt(Lu), (m * Tv).sum(-1) / np.sqrt(Lv), np.maximum((m * Nl).sum(-1), .2)])); nm[..., 1] *= -1; nm = nm * .5 + .5; c = c.reshape(n, n, 3); rg = np.dstack([np.clip(ao * (1 - 1.6 * np.clip(blur(h.reshape(n, n), 6) - h.reshape(n, n), 0, .2) / .1 * .3), .15, 1), ro.reshape(n, n), 0 * ao])
    # the eye has a corner of the picture to itself. A slit bent like a drawn bow, gold round it, and the lid's shadow over the top
    i0, i1 = int(IRIS[0] * n) - 3, n; ex, ey = ((X - IRIS[0]) / (IRIS[1] - IRIS[0]) * 2 - 1)[i0:, i0:], -((Y - IRIS[0]) / (IRIS[1] - IRIS[0]) * 2 - 1)[i0:, i0:]; rad = np.hypot(ex, ey); an = np.arctan2(ey, ex); Q = np.stack([(np.cos(an) * 7).ravel(), (np.sin(an) * 7).ravel(), (rad * 2.2).ravel()], 1); fib = noise(Q, 1.6, 1400).reshape(ex.shape); fib2 = noise(Q * [2.6, 2.6, .8], 1.6, 1410).reshape(ex.shape); mid_ = -.055 - .085 * np.cos(ex * 7.6) * ss(.62, .2, np.abs(ex)) + .05; wide_ = .045 + .125 * np.sqrt(np.clip(1 - (ex / .60) ** 2, 0, 1)); slot = ss(.022, -.012, np.where(np.abs(ex) < .60, np.abs(ey - mid_) - wide_, 1))
    ic = mix(C(.66, .40, .10), C(.30, .125, .030), ss(.16, .70, rad)[..., None]) * (.55 + .75 * fib + .25 * fib2)[..., None]; ic = mix(ic, C(.80, .60, .28), (np.exp(-((np.abs(ey - mid_) - wide_ - .045) / .035) ** 2) * (np.abs(ex) < .66) * .55)[..., None]); ic = mix(ic, C(.055, .030, .024), ss(.66, .76, rad)[..., None]); ic = mix(ic, C(.17, .125, .105) * (.7 + .5 * fib2)[..., None], ss(.78, .92, rad)[..., None]); ic = mix(ic, C(.004, .004, .005), slot[..., None]); ic = ic * (1 - .55 * ss(.12, .62, ey))[..., None]
    c[i0:, i0:] = ic; nm[i0:, i0:] = (.5, .5, 1); rg[i0:, i0:] = (1, .045, 0)
    M = Mesh(); nu, nv = 60, 30; t = np.linspace(0, 1, nv + 1) ** .95 * TM; q = np.arange(nu + 1) / nu * 2 * pi; Q, T = np.meshgrid(q, t); T = T * mix(1., math.radians(107) / TM, ss(-.75, .15, np.sin(Q)) * T / TM); Q, T = Q.ravel(), T.ravel(); D = np.stack([np.sin(T) * np.cos(Q), np.cos(T), np.sin(T) * np.sin(Q)], 1); R, s, a, b = reach(D); far = np.hypot(a, b); F = grid(nu, nv); F = F[~(far[F] < 1.75).all(1)]; shade = lambda k, a: np.tile([1., 1., 1., a], (k, 1)); nr = lambda D: unit(facing(D, .006)); M.add(HO + D * (R - .22 * ss(2.35, 1.9, far))[:, None], F, at(D), shade(len(D), 0.), n=nr(D), out=np.tile(HO, (len(D), 1)))
    for g in (1, -1):  # round each eye the net is drawn finer, along the lids
        k = 40; th = np.arange(k + 1) / k * 2 * pi; rr = np.linspace(.05, 1.6, 400); edge = np.array([rr[np.argmax(slitwise(rr * math.cos(x), rr * math.sin(x)) > 0)] for x in th]); A2, B2 = [], []
        for off, w in ((-.10, 0), (.0, 0), (.09, 0), (.20, .03), (.36, .10), (.56, .25), (.85, .5), (0, 1)): r_ = mix(edge + off, 2.42, w); A2.append(r_ * np.cos(th)); B2.append(r_ * np.sin(th))
        a, b = np.concatenate(A2), np.concatenate(B2); D = unit(EC + EH * a[:, None] + EU * b[:, None] - HO); R = reach(D)[0]; R[-(k + 1):] -= .05; f = np.array([g, 1, 1]); M.add((HO + D * R[:, None]) * f, grid(k, 7), at(D * f), shade(len(D), 0.), n=nr(D * f), out=np.tile(HO * f, (len(D), 1)))
        ph = np.linspace(.001, 1.25, 9); th = np.arange(25) / 24 * 2 * pi; look_ = unit(EA + [0, -.10, .12]); h_ = unit(np.cross((0, 1, 0), look_)); u_ = np.cross(look_, h_); O_ = np.array([(math.sin(i) * math.cos(j), math.sin(i) * math.sin(j), math.cos(i)) for i in ph for j in th]); v = EC + EB * (h_ * O_[:, :1] + u_ * O_[:, 1:2] + look_ * O_[:, 2:]) * [1, 1, 1]; uv = np.stack([IRIS[0] + (IRIS[1] - IRIS[0]) * (.5 + .5 * O_[:, 0] / .97), IRIS[0] + (IRIS[1] - IRIS[0]) * (.5 - .5 * O_[:, 1] / .97)], 1); M.add(v * f, grid(24, 8), uv, shade(len(v), 1.), n=(v - EC) * f, out=np.tile(EC * f, (len(v), 1)))
    print('head', M.tris()); return M, (np.clip(c, 0, 1), nm, rg)
def facing(D, e):
    """Which way the skin faces, along each ray."""
    u = unit(np.cross(D, np.where(np.abs(D[:, 1:2]) > .9, (1., 0, 0), (0., 1., 0)))); v = np.cross(D, u); p = lambda d: HO + unit(d) * reach(unit(d))[0][:, None]; n = np.cross(p(D + u * e) - p(D - u * e), p(D + v * e) - p(D - v * e)); return n * np.sign((n * D).sum(1, keepdims=True))

# ================================================================== the raft
def grain(n=512):
    """Old wood lying along u: silver, split, stained by salt and weed."""
    X, Y = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n); per = lambda fx, fy, k: noise(np.stack([X.ravel() * fx, Y.ravel() * fy, 0 * X.ravel() + .5], 1), 1., k, (fx, fy, 1)).reshape(n, n); fb = lambda fx, fy, k, o=4: sum(per(fx * 2 ** i, fy * 2 ** i, k + i) * .5 ** (i + 1) for i in range(o)) / (1 - .5 ** o)
    wv = (fb(3, 3, 900) - .5) * .05; Yw = (Y + wv) % 1; line = noise(np.stack([X.ravel() * 3, Yw.ravel() * 46, 0 * X.ravel() + .5], 1), 1., 910, (3, 46, 1)).reshape(n, n); fine = noise(np.stack([X.ravel() * 9, Yw.ravel() * 150, 0 * X.ravel() + .5], 1), 1., 912, (9, 150, 1)).reshape(n, n); ck = noise(np.stack([X.ravel() * 2, Yw.ravel() * 40, 0 * X.ravel() + .5], 1), 1., 914, (2, 40, 1)).reshape(n, n); crack = ss(.10, .0, np.abs(ck - .5)) * ss(.50, .66, fb(5, 7, 920)); kn = np.zeros((n, n))
    for a, b, r in ((.22, .30, .022), (.71, .68, .028), (.48, .88, .018)): d = np.hypot((X - a) * .62, Y - b); kn = np.maximum(kn, ss(r * 1.6, r * .3, d + .004 * np.sin(d * 900)))
    H = .010 * line + .005 * fine - .022 * crack + .012 * kn + .012 * (fb(4, 6, 930) - .5); st = fb(3, 4, 940); c = mix(C(.090, .072, .054), C(.225, .198, .165), (.25 + .75 * line)[..., None]); c = c * (.66 + .5 * fine)[..., None]; c = mix(c, C(.115, .078, .048), (ss(.52, .72, st) * .6)[..., None]); c = mix(c, C(.018, .013, .010), (crack * .92)[..., None]); c = mix(c, C(.060, .038, .024), (kn * .8)[..., None]); r = np.dstack([1 - .7 * crack, np.clip(.82 - .12 * line + .1 * st, .3, 1), 0 * H]); return c, slopes(H, n, n, 2.2, 1.1, 1.), r
def raft():
    M = Mesh(); R = np.random.default_rng(3); G = 5.0  # metres to 0..1 of the unwrapping, set back when it is drawn
    def log(a, b, r, nl=7, na=9, tone=(1, 1, 1), wob=.10, wetline=True, seed=0, ends=True):
        a, b = np.asarray(a, float), np.asarray(b, float); t = np.linspace(0, 1, nl); bow = np.array([R.normal(0, wob), R.normal(0, wob * .4), 0]); P = a + (b - a) * t[:, None] + bow * np.sin(t * pi)[:, None]; v, F, uv, o = tube(P, 1., na); d = v - o; k = noise(np.stack([uv[:, 0] * 1.3 + seed * 9, np.cos(uv[:, 1] * 2 * pi) * 1.2, np.sin(uv[:, 1] * 2 * pi) * 1.2], 1), 1., 950); rr = r * (1.08 - .16 * np.repeat(t, na + 1)) * (.84 + .34 * k); v = o + d * rr[:, None]; tn = np.asarray(tone) * R.uniform(.72, 1.12); dark = ss(.02, -.16, v[:, 1]) if wetline else 0 * k; c = np.clip(tn * (1 - .62 * dark[:, None]) * (.8 + .4 * k)[:, None], 0, 1); M.add(v, F, np.stack([(uv[:, 0] + seed * .37 % 1) / G, (uv[:, 1] * 1.0) / G], 1), np.concatenate([c, 0 * c[:, :1]], 1), out=o)
        if ends:
            for e, s in ((0, -1), (nl - 1, 1)):  # split ends: a star of cracks, pulled in unevenly
                rim_ = v[e * (na + 1):(e + 1) * (na + 1)]; m = rim_[:-1].mean(0); ax = unit(b - a) * s; j = np.arange(na + 1) % na; inner = m + (rim_ - m) * .55 + ax * (.05 + .05 * np.sin(j * 2.4 + seed))[:, None]; ps = np.concatenate([rim_ + ax * .0, inner, np.tile(m + ax * -.03, (na + 1, 1))]); q = np.repeat([.0, .45, 1.], na + 1); uv2 = np.stack([np.tile(np.arange(na + 1) / na * .6, 3) / G, q * .42 / G], 1); cc = np.concatenate([np.full(((na + 1) * 3, 3), .95) * (1 - .55 * q[:, None]) * (1 - .25 * (np.tile(j, 3) % 3 == 0))[:, None], np.zeros(((na + 1) * 3, 1))], 1); M.add(ps, grid(na, 2), uv2, cc, out=np.tile(m - ax * 1.5, (len(ps), 1)))
        return P, r
    # logs run along z; the middle ones stick out furthest
    logs = []; x = -1.62
    for i in range(7): r = R.uniform(.20, .31); x += r; l = 2.15 + .35 * math.sin(i * 1.1 + .4) + R.uniform(-.15, .3); P, r = log((x, R.uniform(-.03, .03), -l + R.uniform(-.2, .2)), (x + R.uniform(-.05, .05), R.uniform(-.03, .03), l + R.uniform(-.3, .3)), r, seed=i + 1); logs.append((P, r)); x += r * .94
    BX = []
    for z in (-1.45, 1.35): yb = .36; log((-1.95, yb, z + .06), (2.0, yb - .02, z - .08), .095, 7, 7, (.9, .88, .84), .05, False, 9 + z); BX.append((yb, z))
    log((-1.5, .33, .05), (1.75, .36, .22), .07, 6, 6, (.8, .8, .8), .06, False, 14); log((1.35, .42, -.9), (1.05, .40, 1.9), .055, 6, 6, (1.05, 1.0, .92), .09, False, 15)  # a broken spar and a stick of driftwood
    rope = lambda pts, r=.026, tone=(.62, .52, .36), nu=5: (lambda q: M.add(q[0], q[1], np.stack([q[2][:, 1] * .22 / G, q[2][:, 0] * 2.2 / G], 1), np.concatenate([np.tile(np.asarray(tone) * (1.35), (len(q[0]), 1)) * (.75 + .5 * (np.floor(q[2][:, :1] * 14 + q[2][:, 1:] * 2) % 2)), np.zeros((len(q[0]), 1))], 1).clip(0, 1), out=q[3]))(tube(pts, r, nu))
    for yb, z in BX:
        for i, (P, r) in enumerate(logs):
            c = P[np.argmin(np.abs(P[:, 2] - z))]
            for k, dz in enumerate((-.075, .055) if i in (0, 3, 6) else (-.01,)): a = np.linspace(-.25, 2 * pi - .25 + .3, 9); top = yb + .108; bot = c[1] - r - .02; rope(np.stack([c[0] + (r * .96 + .015) * np.sin(a) * (1 - .42 * np.clip(np.cos(a), 0, 1)) + .02 * np.sin(a * 3 + i), (top + bot) / 2 + (top - bot) / 2 * np.cos(a), z + dz + .07 * np.sin(a + i) * (1 if k else -1)], 1), .024, nu=4)
    log((-.20, .1, -1.38), (-.10, 3.75, -1.60), .085, 8, 7, (.86, .82, .76), .05, False, 21); log((-1.42, 3.28, -1.50), (1.28, 3.44, -1.62), .05, 7, 6, (.9, .86, .8), .04, False, 22)
    for a, b, s in (((-.10, 3.6, -1.6), (-1.6, .35, 1.3), .10), ((-.10, 3.6, -1.6), (1.62, .36, 1.28), .12), ((-.10, 3.6, -1.6), (-.05, .18, -2.35), .03)): k = np.linspace(0, 1, 9)[:, None]; rope(np.asarray(a) * (1 - k) + np.asarray(b) * k - np.array([0, 1, 0]) * s * 4 * k * (1 - k), .016, nu=4)
    a = np.linspace(0, 6 * pi, 46); rope(np.stack([.35 + np.cos(a) * (.33 + .012 * a), .30 + .004 * a + .02 * np.sin(a * 3), .72 + np.sin(a) * (.33 + .012 * a)], 1), .032); a = np.linspace(0, 1, 9); rope(np.stack([.95 + a * 1.1, .33 + .02 * np.sin(a * 9) - 1.0 * a ** 4, .9 + .5 * np.sin(a * 4)], 1), .028)  # a coil for the passenger to sit in, one end over the side
    for i in range(9): t = np.linspace(0, 1, 5); z = R.uniform(-1.9, 1.9); sd = R.choice([-1, 1]); q = np.stack([sd * (1.72 + .1 * t), .05 - t * .55, z + .1 * np.sin(t * 5 + i)], 1); w = .07 * (1 - t * .8); p = np.concatenate([q - np.array([0, 0, 1]) * w[:, None], q + np.array([0, 0, 1]) * w[:, None]]); F = np.array([x for k in range(4) for x in ((k, k + 1, k + 5), (k + 1, k + 6, k + 5))]); M.add(np.concatenate([p, p]), np.concatenate([F, F[:, ::-1] + 10]), np.full((20, 2), .01), (.10, .16, .05, 0), n=np.concatenate([np.tile([sd, 0, 0], (10, 1)), np.tile([-sd, 0, 0], (10, 1))]))
    c, n, r = grain(); glb(W + '/raft.glb', [('raft', M, 'wood')], {'wood': dict(c=png(c, True), n=png(n), r=png(r))})
{'serpent': serpent, 'giant': giant, 'raft': raft, 'arm': arm}[stage]()
