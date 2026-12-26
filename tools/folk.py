"""Who comes to look at a ship by moonlight. Needs only numpy, and borrows its tools from deep.py: run it with Blender's own python.
  W=<work dir>; PYB=<Blender>/Contents/Resources/5.3/python/bin/python3.13
    $PYB tools/folk.py dolphin W    one dolphin, straight: it is bent in the shader
    Blender -b --factory-startup -P tools/folk.py -- body W human_base_meshes_bundle.blend     a woman's body from Blender Studio's Human Base Meshes 1.4.1 (CC0), as plain numbers
    $PYB tools/folk.py mermaid W    her upper half in scales to the collarbone, a tail grown on from the hips, hair, fins
  each leaves W/NAME.glb; then node tools/optimize.mjs W NAME
  Metres, y up, facing +z."""
import sys, os
if '--' in sys.argv:  # inside Blender: only takes the body out of its file
    import bpy, numpy as np
    _, W, SRC = sys.argv[sys.argv.index('--') + 1:]
    with bpy.data.libraries.load(SRC) as (f, t): t.objects = ['GEO-body_female_realistic']
    o = t.objects[0]; bpy.context.scene.collection.objects.link(o); m = o.modifiers[0]; m.levels = m.sculpt_levels = m.render_levels = 0; bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    np.savez_compressed(W + '/her.npz', v0=np.array([v.co[:] for v in me.vertices], np.float32), q=np.array([(list(p.vertices) + [-1])[:4] for p in me.polygons], int), s=np.array([a.value for a in me.attributes['.sculpt_face_set'].data])); sys.exit()
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'deep.py')).read().rsplit('\n{', 1)[0])

# ================================================================== the dolphin
L = 2.6; NOSE = 1.12  # how long, and where the tip of its beak is
#            tip                 beak            melon                     girth               fin                  stock              notch
T_ = np.array([0, .006, .018, .040, .060, .070, .080, .095, .120, .160, .220, .300, .380, .470, .560, .650, .740, .820, .890, .945, .985])
TOP = np.array([-.0105, -.004, .000, .003, .006, .013, .026, .042, .058, .072, .084, .0935, .0975, .0965, .088, .0735, .0565, .0405, .029, .0205, .012])
BOT = np.array([-.0135, -.0205, -.0255, -.029, -.032, -.0335, -.035, -.0375, -.044, -.057, -.0745, -.0915, -.0985, -.0955, -.083, -.0645, -.0455, -.0315, -.0235, -.0170, -.0105])
WID = np.array([.0025, .0105, .0158, .0192, .0228, .0262, .0312, .040, .0535, .069, .083, .0935, .0975, .0935, .080, .0605, .0405, .0245, .0150, .0105, .0095])
def prof(t, V):
    """A curve through the numbers that never overshoots them."""
    h = np.diff(T_); d = np.diff(V) / h; m = np.zeros_like(V); m[1:-1] = np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(np.abs(d[:-1] + d[1:]) < 1e-9, 1, d[:-1] + d[1:]), 0); m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(T_, t, 'right') - 1, 0, len(h) - 1); x = (t - T_[i]) / h[i]; return (2 * x**3 - 3 * x**2 + 1) * V[i] + (x**3 - 2 * x**2 + x) * h[i] * m[i] + (-2 * x**3 + 3 * x**2) * V[i + 1] + (x**3 - x**2) * h[i] * m[i + 1]
def skin(t, a):
    """a = 0 is the back, half a turn is the belly. Along the tail it has a keel above and below."""
    top, bot, w = prof(t, TOP), prof(t, BOT), prof(t, WID); mid = mix(top, bot, .54); c, s = np.cos(a), np.sin(a); e = 1 + .30 * ss(.62, .86, t) - .10 * ss(.30, .10, t) * ss(.05, .12, t)
    y = mid + np.sign(c) * np.abs(c) ** e * np.where(c > 0, top - mid, mid - bot); x = np.sign(s) * np.abs(s) ** (e * .5 + .5) * w
    j = np.exp(-((a - 1.86) / .055) ** 2) + np.exp(-((2 * pi - a - 1.86) / .055) ** 2); x = x * (1 - .16 * j * ss(.004, .02, t) * ss(.098, .078, t))  # the line of its mouth
    return np.stack([x * L, y * L, NOSE - t * L], -1)
def fin(M, base, out, back, nrm, span, chord, sweep, thick, ns, nc, box, tone, curl=0., sink=.10):
    """A blade: root at `base`, growing along `out`. chord and sweep are functions of how far out, 0 to 1; its front edge is swept back by sweep."""
    s = 1 - (1 + sink) * np.linspace(1, 0, ns) ** 1.35; a = np.arange(nc + 1) / nc * 2 * pi; out, back, nrm = unit(out), unit(back), unit(nrm); k = np.clip(s, 0, 1); c = chord(k); h = sweep(k); th = thick(k)
    q = .5 - .5 * np.cos(a); q = q ** 1.15; foil = np.sign(np.sin(a)) * (1.48 * np.sqrt(q) - .63 * q - 1.76 * q**2 + 1.42 * q**3 - .51 * q**4) * .5
    P = np.asarray(base)[None, None] + (s * span)[:, None, None] * out + (h[:, None] + q[None] * c[:, None])[..., None] * back + (foil[None] * (th * c)[:, None])[..., None] * nrm * 2 + (curl * k**2 * span)[:, None, None] * nrm
    u0, v0, u1, v1 = box; uv = np.stack([np.broadcast_to(u0 + (u1 - u0) * k[:, None], (ns, nc + 1)), np.broadcast_to(v0 + (v1 - v0) * q[None], (ns, nc + 1))], -1).reshape(-1, 2); ctr = np.repeat((np.asarray(base)[None] + (s * span)[:, None] * out + (h + .45 * c)[:, None] * back + (curl * k**2 * span)[:, None] * nrm), nc + 1, 0)
    M.add(P.reshape(-1, 3), grid(nc, ns - 1), uv, (*tone, 1), out=ctr)
    p, b, n = P.reshape(-1, 3), M.p[0], M.n[0]; near = np.array([np.argmin(((b - q_) ** 2).sum(1)) for q_ in p]); f = np.repeat(ss(.20, .02, s), nc + 1)[:, None]; M.n[-1] = unit(mix(M.n[-1], n[near], f))  # at its root it is lit as the body is
def dolphin():
    M = Mesh(); nu, w, h = 36, 1024, 512; t = np.unique(np.concatenate([np.linspace(0, .02, 5), np.linspace(.02, .13, 17), np.linspace(.13, .30, 10), np.linspace(.30, .985, 27)])); a = np.arange(nu + 1) / nu * 2 * pi
    # more points round the jaw, where the mouth is drawn
    TT, AA = np.meshgrid(t, a, indexing='ij'); P = skin(TT, AA); uv = np.stack([TT, AA / 2 / pi * .78 + .005], -1); ctr = np.stack([0 * TT, mix(prof(TT, TOP), prof(TT, BOT), .5) * L, NOSE - TT * L], -1)
    e = 1e-4; du = skin(np.clip(TT + e, 0, 1), AA) - skin(np.clip(TT - e, 0, 1), AA); dv = skin(TT, AA + 1e-3) - skin(TT, AA - 1e-3); N = unit(np.cross(du, dv)); N *= np.sign((N * (P - ctr)).sum(-1, keepdims=True) + 1e-9); N[0] = (0, 0, 1)
    M.add(P.reshape(-1, 3), grid(nu, len(t) - 1), uv.reshape(-1, 2), out=ctr.reshape(-1, 3), n=N.reshape(-1, 3))
    # fins: each with a root wide enough to run into the body
    z = lambda t: NOSE - t * L; dark = (1, 1, 1)
    fin(M, (0, .0900 * L, z(.425)), (0, 1, 0), (0, 0, -1), (1, 0, 0), .090 * L, lambda k: L * (.128 * (1 - k ** 1.15) ** .62 * (1 - .30 * k) + .030 * np.exp(-k * 13) + .001), lambda k: L * (-.022 * np.exp(-k * 13) + .062 * k + .062 * k**2.6), lambda k: .095 + .13 * np.exp(-k * 12), 16, 18, (.02, .82, .30, .99), dark)
    for sd in (1, -1):
        fin(M, (sd * .062 * L, -.052 * L, z(.205)), (sd * .74, -.60, -.30), (0, -.10, -1), (sd * .60, .74, 0), .142 * L, lambda k: L * (.066 * (1 - .10 * k) * np.sqrt(np.clip(1 - (k * .985) ** 3.2, 0, 1)) + .012 * np.exp(-k * 8) + .001), lambda k: L * (.010 * k + .046 * k**2.2 - .010 * np.exp(-k * 9)), lambda k: .13 + .16 * np.exp(-k * 9), 11, 14, (.34, .82, .62, .99), dark)
        fin(M, (sd * .000, .000, z(.925)), (sd, 0, -.10), (0, 0, -1), (0, 1, 0), .128 * L, lambda k: L * ((.072 * (1 - k) ** .55 + .030 * k * (1 - k) + .010 * np.exp(-((k - .1) / .1) ** 2)) + .001), lambda k: L * (-.026 * np.exp(-k * 8) + .022 * k + .040 * k**2.2), lambda k: .13 + .16 * np.exp(-k * 9), 12, 14, (.66, .82, .98, .99), dark, curl=.05, sink=.02)
    # painted: where each point of the picture lies on the animal
    X, Y = (np.arange(w) + .5) / w, (np.arange(h) + .5) / h; TT, VV = np.meshgrid(X, Y); AA = np.clip((VV - .005) / .78, 0, 1) * 2 * pi; Q = skin(TT, AA).reshape(-1, 3).astype(F32); n1, n2, n3 = (fbm(Q, f, k, 4).reshape(h, w) for f, k in ((3.2, 3), (9., 9), (38., 14)))
    up = np.cos(AA); y = up + .16 * (n1 - .5) + .10 * (n2 - .5); t = TT
    cape = mix(.10, -.16, ss(.10, .34, t)); cape = mix(cape, .46, ss(.40, .60, t)); cape = mix(cape, .0, ss(.66, .84, t)); belly = mix(-.52, -.60, ss(.1, .4, t)) - .30 * ss(.62, .82, t) - .5 * ss(.80, .90, t) + .20 * ss(.10, .05, t)
    back, flank, white = C(.030, .037, .047), C(.110, .128, .150), C(.50, .485, .475); k1 = ss(cape - .16, cape + .20, y)[..., None]; k2 = ss(belly + .14, belly - .16, y)[..., None]; c = mix(mix(flank, back, k1), white, k2)
    c *= (.86 + .28 * n1 * .6 + .18 * n3)[..., None]
    # a dark patch round the eye with a thin line forward to the beak, a pale lip, the slot of the mouth, the hole it breathes through
    side = np.minimum(AA, 2 * pi - AA); ex, ea = (t - .122) * L, (side - 1.63) * .155; r = np.hypot(ex / 1.5, ea); c = mix(c, C(.020, .024, .030), (.75 * ss(.045, .012, r))[..., None]); line = np.exp(-((side - (1.60 - .9 * (.115 - t) * 1.2)) / .10) ** 2) * ss(.060, .075, t) * ss(.122, .108, t); c = mix(c, back * .8, (.7 * line)[..., None])
    c = mix(c, C(.004, .005, .006), ss(.0125, .0095, np.hypot(ex / 1.25, ea))[..., None]); c = mix(c, C(.55, .60, .66), ss(.0026, .0012, np.hypot(ex + .004, ea + .004))[..., None])
    m = np.exp(-((side - 1.86) / .030) ** 2) * ss(.002, .01, t) * ss(.104, .092, t); c = mix(c, C(.006, .007, .008), (.92 * m)[..., None]); lip = ss(1.90, 2.05, side) * ss(.085, .05, t); c = mix(c, c * 1.35 + .02, lip[..., None])
    b = np.hypot((t - .128) * L * 1.7, np.minimum(AA, 2 * pi - AA) * .055 * L); c = mix(c, C(.006, .007, .008), (ss(.030, .020, b) * ss(.008, .015, b) * .9)[..., None])
    # what other dolphins' teeth have left: a few combs of fine pale lines, and some old rounder ones
    R = np.random.default_rng(8); sx, sy = TT * L, AA * .22
    def scratch(x, yy, an, ln, wd, k): u = (sx - x) * math.cos(an) + (sy - yy) * math.sin(an); v = -(sx - x) * math.sin(an) + (sy - yy) * math.cos(an) + .10 * u * u; return k * ss(wd, wd * .3, np.abs(v)) * ss(ln, ln * .55, np.abs(u))
    s = np.zeros((h, w))
    for _ in range(15):
        x, yy, an, ln = R.uniform(.35, 2.2), R.uniform(0, 1.38), R.uniform(-1.2, 1.2), R.uniform(.05, .15); n = R.integers(2, 6); k = R.uniform(.25, .75); gap = R.uniform(.010, .016)
        for i in range(n): s = np.maximum(s, scratch(x - math.sin(an) * gap * i, yy + math.cos(an) * gap * i, an + R.uniform(-.04, .04), ln * R.uniform(.7, 1.), .0032, k))
    c = mix(c, c * 1.9 + .05, s[..., None])
    # the fins are as dark as its back; the picture's lower strip belongs to them, tip to the right, trailing edge down
    f = VV > .80; fn = (.80 + .5 * n2 * .6 + .15 * n3)[..., None]; e = ss(.95, .99, VV); c = np.where(f[..., None], back * 1.15 * fn * (1 - .25 * e[..., None]), c)
    n = np.dstack([np.full((h, w), .5), np.full((h, w), .5), np.ones((h, w))]); rough = np.dstack([np.ones((h, w)), np.clip(.20 + .16 * n3 + .22 * s + .10 * k2[..., 0], 0, 1), np.zeros((h, w))])
    glb(W + '/dolphin.glb', [('dolphin', M, 'hide')], {'hide': dict(c=png(c, True), r=png(rough))})

# ================================================================== the mermaid
HIP, TLONG = .948, 1.78  # where the woman ends, and how much tail follows, in the base mesh's own metres
JOINTS = [('hips', (0, .95, .015)), ('spine', (0, 1.075, .012)), ('chest', (0, 1.215, .0)), ('neck', (0, 1.375, -.008)), ('head', (0, 1.468, .008))]
for n_, sd_ in (('L', 1), ('R', -1)): JOINTS += [('clav' + n_, (sd_ * .035, 1.355, .012)), ('arm' + n_, (sd_ * .142, 1.318, -.008)), ('fore' + n_, (sd_ * .237, 1.064, -.028)), ('hand' + n_, (sd_ * .343, .865, .025))]
JOINTS += [(f't{i}', (0, .90 - i * .215, .012 - .004 * i)) for i in range(8)] + [('flukeL', (.03, HIP - TLONG + .03, -.02)), ('flukeR', (-.03, HIP - TLONG + .03, -.02))]
BI = {n: i for i, (n, _) in enumerate(JOINTS)}
S_ = np.array([0, .10, .25, .45, .70, .95, 1.20, 1.45, 1.62, 1.78]); WX = np.array([.147, .160, .168, .160, .137, .111, .084, .058, .044, .036]); WZ = np.array([.103, .119, .128, .124, .108, .089, .068, .047, .034, .024])
def graph(f, n):
    """For each corner of a mesh, the corners next to it."""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.unique(np.sort(np.concatenate([e, e[:, ::-1]]), 1), axis=0); a, b = np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]]); d = np.bincount(a, minlength=n).astype(float); d[d == 0] = 1
    def ease(x): o = np.zeros_like(x); np.add.at(o, a, x[b]); return o / d.reshape(-1, *[1] * (x.ndim - 1))
    return ease
def vnorm(p, f): g = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); n = np.zeros_like(p); [np.add.at(n, f[:, q_], g) for q_ in range(3)]; return unit(n)
FACE = (-.10, 1.66, .40)  # the picture of her face: left edge, top edge, metres to the whole width of the atlas
def faceuv(p): return np.stack([(p[:, 0] - FACE[0]) / FACE[2], (FACE[1] - p[:, 1]) / FACE[2]], 1)
PLAIN = (.30, .90); EYE = (.0329, 1.5340, .1212, .0141)
def hairline(z): return np.interp(z, (-.09, -.06, -.02, .01, .035, .07, .10, .13), (1.44, 1.455, 1.495, 1.525, 1.575, 1.606, 1.618, 1.622))

def her():
    """Her body: corners, triangles, which bone holds each corner, and which corners belong to what."""
    D = np.load(W + '/her.npz'); v, q, s = D['v0'].astype(float), D['q'], D['s']; P = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1); gone = {2, 3, 18, *range(13, 17), *range(23, 64)}
    keep = ~np.isin(s, list(gone)); q, s = q[keep], s[keep]; f = np.concatenate([q[:, :3], q[q[:, 3] >= 0][:, [0, 2, 3]]]); fs = np.concatenate([s, s[q[:, 3] >= 0]]); used = np.unique(f); at = -np.ones(len(P), int); at[used] = np.arange(len(used)); P = P[used]; f = at[f]; n0 = len(P)
    sets = {int(k): np.unique(f[fs == k]) for k in np.unique(fs)}; mask = lambda ks: np.isin(np.arange(n0), np.concatenate([sets[k] for k in ks if k in sets]))
    # the front of her as smooth as something worn: scales will lie over it
    ease = graph(f, n0); body = mask((1, 19)); y, z = P[:, 1], P[:, 2]; m = body * ss(1.04, 1.10, y) * ss(1.345, 1.27, y) * ss(-.01, .05, z)
    for _ in range(46): P = P + (ease(P) - P) * (m * .8)[:, None]
    P[:, 2] -= .010 * m * ss(.06, .13, P[:, 2])
    # a quieter face: the lids half down, the mouth shut
    ax, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; hd = mask((17, 7, 8, 22)); lid = hd * np.exp(-((ax - .034) / .0175) ** 4) * ss(1.5345, 1.5385, y) * ss(1.5520, 1.5400, y) * ss(.10, .115, z); dy = .0044 * lid; r = np.hypot(ax - EYE[0], y - dy - EYE[1]); P[:, 1] -= dy; P[:, 2] = np.where((lid > .05) & (r < .0140), np.maximum(z, EYE[2] + np.sqrt(np.maximum(.0153 ** 2 - r ** 2, 0))), z)
    y = P[:, 1]; jaw = mask((22, 8)) & (z > .09); P[:, 1] += .0024 * jaw * ss(.036, .020, ax) * ss(1.452, 1.462, y); P[:, 1] -= .0006 * hd * ~jaw * ss(.030, .018, ax) * ss(1.478, 1.472, y) * (z > .11)
    # the ring she ends in, put in order; the tail goes on from it, point for point
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u_, c_ = np.unique(e, axis=0, return_counts=True); rim = np.unique(u_[c_ == 1]); rim = rim[np.abs(P[rim, 1] - .95) < .03]; an = np.arctan2(P[rim, 0], P[rim, 2]); rim = rim[np.argsort(an)]; an = np.sort(an); nr = len(rim); say('ring', nr)
    d = np.concatenate([np.linspace(0, .20, 9)[1:], np.linspace(.20, TLONG, 44)[1:]]); wx, wz = np.interp(d, S_, WX), np.interp(d, S_, WZ); k = np.ones(5) / 5
    p0 = P[rim]; say('ring half widths', np.ptp(p0[:, 0]) / 2, np.ptp(p0[:, 2]) / 2, p0[:, 2].mean()); ph = np.arctan2(p0[:, 0] / WX[0], p0[:, 2] / WZ[0]); even = an[0] + np.arange(nr) / nr * 2 * pi; rows = []
    for i, s_ in enumerate(d):
        a = mix(ph, even, ss(0, .6, s_)); c = np.cos(a); q_ = np.stack([np.sin(a) * wx[i], np.full(nr, HIP - s_), c * wz[i] + .027 * (1 - ss(0, .8, s_)) - .012 * s_], 1); t_ = ss(0, .22, s_); rows.append(np.stack([mix(p0[:, 0] * (1 + .25 * s_), q_[:, 0], t_), mix(p0[:, 1] - s_, q_[:, 1], ss(0, .3, s_)), mix(p0[:, 2], q_[:, 2], t_)], 1))
    T = np.concatenate(rows); ids = np.concatenate([rim, n0 + np.arange(len(T))]).reshape(-1, nr); a, b = ids[:-1], ids[1:]; r = lambda x: np.roll(x, -1, 1); tf = np.concatenate([np.stack([a, b, r(a)], -1).reshape(-1, 3), np.stack([r(a), b, r(b)], -1).reshape(-1, 3)])
    P = np.concatenate([P, T]); g = np.cross(P[tf[:, 1]] - P[tf[:, 0]], P[tf[:, 2]] - P[tf[:, 0]]); ctr = P[tf].mean(1); 
    if (g[:, 0] * ctr[:, 0] + g[:, 2] * ctr[:, 2]).sum() < 0: tf = tf[:, ::-1]
    f = np.concatenate([f, tf]); fs = np.concatenate([fs, np.full(len(tf), 200)]); n = len(P); ease = graph(f, n); m = ss(1.06, .98, P[:, 1]) * ss(.68, .84, P[:, 1]) * (np.abs(P[:, 0]) < .23); m[mask((9, 10, *range(64, 104))).nonzero()[0]] = 0; far = np.zeros(n); far[:n0] = mask((11, 12, 9, 10, *range(64, 104))); m *= 1 - far
    for _ in range(24): P = P + (ease(P) - P) * (m * .7)[:, None]
    # bones: whole pieces first, then let the edges run together
    w = np.zeros((n, len(JOINTS))); L_ = P[:, 0] > 0; ks = lambda k: np.concatenate([mask(k), np.zeros(n - n0, bool)]); y = P[:, 1]
    head = ks((17, 4, 5, 7, 8, 22)); h = ss(1.405, 1.470, y + .35 * P[:, 2]); w[head, BI['head']] = h[head]; w[head, BI['neck']] = 1 - h[head]
    b = ks((1, 19)) & ~head; c = ss(1.10, 1.20, y); lo = ss(1.0, 1.08, y); cl = np.clip(ss(.03, .12, np.abs(P[:, 0])) * ss(1.22, 1.34, y), 0, 1) * .75; w[b, BI['chest']] = (c * (1 - cl))[b]; w[b, BI['spine']] = ((1 - c) * lo)[b]; w[b, BI['hips']] = ((1 - c) * (1 - lo))[b]
    for nm, on in (('L', L_), ('R', ~L_)): w[b & on, BI['clav' + nm]] = (c * cl)[b & on]
    for nm, a_, fo, ha in (('L', 21, 12, (9, *range(64, 84))), ('R', 20, 11, (10, *range(84, 104)))):
        for k, bn in (((a_,), 'arm'), ((fo,), 'fore'), (ha, 'hand')): x = ks(k); w[x] = 0; w[x, BI[bn + nm]] = 1
    for _ in range(9): w = w + (ease(w) - w) * .75
    t = np.arange(n) >= n0; w[t] = 0; x = np.clip((.90 - y) / .215, 0, 6.999); i = x.astype(int); g = x - i; g = g * g * (3 - 2 * g) * .5 + g * .5; r = np.arange(n); hipk = ss(.80, .95, y); wt = np.zeros_like(w); wt[r, BI['t0'] + i] = 1 - g; wt[r, BI['t0'] + i + 1] += g; wt *= (1 - hipk)[:, None]; wt[:, BI['hips']] += hipk; w[t] = wt[t]
    return P, f, fs, w, n0, ks
def four(w): i = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, i, 1); v[v < .01] = 0; return i, v / v.sum(1, keepdims=True)

def atlas(P, N, n=1024):
    """Her face from the front; locks of hair; the skin of the fins; an eye. All in one picture, with holes."""
    X, Y = np.meshgrid((np.arange(n) + .5) / n, (np.arange(n) + .5) / n); c = np.zeros((n, n, 4)); c[..., 3] = 1; skin_ = C(.40, .375, .385); nz = lambda f, k, o=4: fbm(np.stack([X * f, Y * f, X * 0], -1).reshape(-1, 3).astype(F32), 1., k, o).reshape(n, n)
    x, y = X * FACE[2] + FACE[0], FACE[1] - Y * FACE[2]; ax = np.abs(x); g = lambda cx, cy, rx, ry: np.exp(-((ax - cx) / rx) ** 2 - ((y - cy) / ry) ** 2); a1, a2, a3 = nz(14, 1), nz(60, 5), nz(200, 9, 2)
    f = np.ones((n, n, 1)) * skin_ * (.90 + .14 * a1 + .08 * a2 + .04 * a3)[..., None]; to = lambda f, col, k: mix(f, C(*col), np.clip(k, 0, 1)[..., None])
    f = to(f, (.17, .19, .225), .62 * g(.033, 1.538, .021, .0125) + .30 * g(.040, 1.548, .017, .010)); f = to(f, (.24, .215, .235), .55 * g(.030, 1.519, .013, .006)); f = to(f, (.30, .24, .25), .30 * g(.055, 1.500, .020, .020)); f = to(f, (.26, .235, .26), .35 * g(.062, 1.478, .012, .030))  # hollows
    f = to(f, (.50, .49, .50), .5 * np.exp(-(x / .006) ** 2) * ss(1.49, 1.515, y) * ss(1.60, 1.56, y) + .35 * g(.045, 1.512, .014, .006))
    bx = np.clip((ax - .012) / .042, 0, 1); by = 1.5545 + .0085 * np.sin(bx * 2.35) - .001 * bx; f = to(f, (.045, .04, .045), .78 * np.exp(-((y - by) / (.0031 * (1 - .60 * bx))) ** 2) * ss(.0, .16, bx) * ss(1., .80, bx) * (.55 + .8 * a3))  # brows
    lx = np.clip((ax - .0195) / .0275, 0, 1); lash = 1.5338 + .0062 * np.sin(lx * 2.9 + .12) - .0015 * lx; f = to(f, (.018, .018, .022), .95 * np.exp(-((y - lash) / .0017) ** 2) * ss(-.02, .06, (ax - .0185) / .0275) * ss(1.10, .98, (ax - .0195) / .0275)); low = 1.5312 - .0045 * np.sin(lx * 3.0); f = to(f, (.05, .05, .06), .55 * np.exp(-((y - low) / .0014) ** 2) * ss(.1, .4, lx) * ss(1.06, .95, (ax - .0195) / .0275))
    mx = np.clip(ax / .0245, 0, 1); line = 1.4695 - .0006 * np.cos(mx * 5) + .0008 * mx; ut = line + (.0066 - .0010 * np.exp(-(ax / .0035) ** 2)) * np.sqrt(1 - mx**2) * (1 - .25 * mx) + .0004; lb = line - .0082 * np.sqrt(1 - mx**2) ; lip = ss(lb - .0008, lb + .0010, y) * ss(ut + .0008, ut - .0010, y) * (ax < .0245); f = to(f, (.215, .105, .125), .74 * lip); f = to(f, (.02, .012, .018), .92 * np.exp(-((y - line) / .0011) ** 2) * ss(.0255, .021, ax)); f = to(f, (.05, .035, .045), .8 * g(.0068, 1.4895, .0033, .0018))
    front = X < .5; up = Y < .69; c[front & up, :3] = f[front & up]; c[front & ~up, :3] = skin_
    # an eye, seen from in front: very pale, with a dark rim to it
    e = np.hypot(X - .0625, Y - .7625) / .0625; an = np.arctan2(Y - .7625, X - .0625); st = noise(np.stack([np.cos(an) * 9, np.sin(an) * 9, e * 1.5], -1).reshape(-1, 3).astype(F32), 1.6, 4).reshape(n, n); ir = mix(C(.13, .20, .21), C(.36, .45, .43), (st * ss(.42, .2, e))[..., None]); q = np.ones((n, n, 1)) * C(.34, .345, .36) * (1 - .45 * ss(.55, 1., e))[..., None]; q = mix(q, ir, ss(.425, .40, e)[..., None]); q = mix(q, C(.012, .016, .02), (np.exp(-((e - .40) / .045) ** 2) * .9)[..., None]); q = mix(q, C(.004, .004, .005), ss(.185, .165, e)[..., None]); m = (X < .125) & (Y > .70) & (Y < .825); c[m, :3] = q[m]
    # hair, wet: locks that hold together at the root and come apart at the end
    m = (X >= .5) & (Y < .5); u, v = (X - .5) * 8, Y * 2; lane = np.floor(u); u = u - lane; fine = noise(np.stack([u * 34 + lane * 71 + .9 * np.sin(v * 5 + lane), v * 1.6, lane], -1).reshape(-1, 3).astype(F32), 1., 21).reshape(n, n); clump = noise(np.stack([u * 7 + lane * 13 + .5 * np.sin(v * 7), v * 1.3, lane + 4], -1).reshape(-1, 3).astype(F32), 1., 31).reshape(n, n); ed = 1 - np.abs(u * 2 - 1); a = ss(.0, .22, ed + (fine - .5) * .34) * ss(.02, .22, clump * .75 + fine * .35 + .72 - .95 * v ** 2.2 + .30 * ed); a *= ss(1., .93, v + (fine - .5) * .10); c[m, 3] = a[m]; c[m, :3] = ((.35 + .95 * fine) * (.6 + .6 * clump))[m][:, None] * C(.085, .088, .098)
    # fins: a film stretched over rays, torn along its edge
    m = (X >= .5) & (Y >= .5); u, v = (X - .5) * 2, (Y - .5) * 2; rays = 13; uu = u + .010 * np.sin(v * 9 + u * 20); r = np.abs(((uu * rays) % 1) - .5) * 2; ray = ss(.80, .97, r); fork = ss(.86, .98, np.abs(((uu * rays * 2) % 1) - .5) * 2) * ss(.45, .7, v); nn = nz(22, 40); n2 = nz(90, 44, 3); edge = .955 - .10 * (1 - r) ** 1.4 * ss(.0, .1, u) - .16 * ss(.62, .80, nn) - .03 * n2; a = ss(edge + .008, edge - .008, v); hole = ss(.735, .755, nn * .8 + n2 * .25 + .12 * ss(.5, 1., v)) * ss(.45, .7, v); a *= 1 - hole
    col = mix(C(.050, .115, .125), C(.13, .17, .165), (nn * ss(.15, .9, v))[..., None]) * (.75 + .5 * n2)[..., None]; col = mix(col, C(.20, .225, .21), (.75 * np.maximum(ray, .7 * fork) * ss(1.05, .4, v))[..., None]); col = mix(col, C(.030, .045, .055), (ss(.22, .0, v) * .7)[..., None]); c[m, :3] = col[m]; c[m, 3] = a[m]
    # holes keep the colour of what is round them
    return c

def mermaid():
    P, f, fs, w, n0, ks = her(); N = vnorm(P, f); M = Mesh(); c = atlas(P, N); n = len(P)
    # her front has a picture; the rest is one tone, and scales
    fz = P[f].mean(1); pic = np.isin(fs, (17, 7, 8, 22)) & (fz[:, 2] > .022) & (fz[:, 1] > 1.41) & (N[f].mean(1)[:, 2] > -.15); hair_ = ss(-.012, .012, P[:, 1] - hairline(P[:, 2]) + .012 * (fbm(P.astype(F32), 60., 3, 2) - .5)); tone = np.ones((n, 4)); tone[:, 3] = 0; tone[:, :3] = mix(tone[:, :3], C(.10, .10, .115), hair_[:, None] * np.concatenate([ks((17,))[:n0], np.zeros(n - n0)])[:, None])
    tone[ks((7, 8)) & (P[:, 2] < .135), :3] *= .12; under = ss(-.25, -.8, N[:, 1]) * ss(1.36, 1.42, P[:, 1]); tone[:, :3] *= (1 - .35 * under)[:, None]; tipf = np.concatenate([ks(tuple(range(64, 104)))[:n0], np.zeros(n - n0, bool)]); tone[tipf, :3] *= C(.80, .84, .90)
    for on in (True, False):
        g = f[pic == on]; u_, inv = np.unique(g, return_inverse=True); i, x = four(w[u_]); M.add(P[u_], inv.reshape(-1, 3), faceuv(P[u_]) if on else np.tile(PLAIN, (len(u_), 1)), tone[u_], i, x, n=N[u_])
    for sd in (1, -1):  # eyes, looking a little down
        a, b = np.meshgrid(np.linspace(0, 1.45, 8), np.arange(17) / 16 * 2 * pi, indexing='ij'); d = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1).reshape(-1, 3); uv = np.stack([.0625 + .0585 * d[:, 0], .7625 - .0585 * d[:, 1]], 1); at = np.array([sd * EYE[0], EYE[1], EYE[2]]); M.add(at + d * EYE[3], grid(16, 7), uv, (1, 1, 1, 0), np.tile([BI['head'], 0, 0, 0], (len(d), 1)), np.tile([1., 0, 0, 0], (len(d), 1)), out=np.tile(at, (len(d), 1)), n=d)
    # fins. A lobe is a fan of rays; how loose each part hangs goes in the fourth channel
    def fan(root, a0, a1, long, sd, bone, nu=14, nv=9, droop=0., back=0., tilt=0., bow=.35):
        u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); th = np.radians(mix(a0, a1, u)) ; l = long(u); th2 = th * (1 - bow * v * (1 - .6 * u)); r0 = root(u); x = sd * (r0[0] + l * v * np.sin(th2)); y = r0[1] - l * v * np.cos(th2); z = r0[2] + back * v ** 1.5 * l + tilt * l * v * np.sin(th2) + .016 * np.sin(u * 19) * v + droop * v * v; p = np.stack([x, y, z], -1).reshape(-1, 3); q = grid(nu, nv); g = vnorm(p, q); b, k = bone(p, v.ravel()); M.add(p, q, np.stack([.505 + .49 * u, .505 + .49 * v], -1).reshape(-1, 2), np.stack([np.ones(p.shape[0])] * 3 + [.75 * v.ravel() ** 1.4], 1), b, k, n=g)
    end = HIP - TLONG; one = lambda nm: (lambda p, v: (np.tile([BI[nm], BI['t7'], 0, 0], (len(p), 1)), np.stack([ss(0, .25, v), 1 - ss(0, .25, v), 0 * v, 0 * v], 1)))
    for nm, sd in (('flukeL', 1), ('flukeR', -1)):
        fan(lambda u: (.030 * (1 - u), end + .13 * (1 - u) ** 1.3 - .0 * u, -.016 + 0 * u), 83, 3, lambda u: .17 + .46 * (1 - u) ** .95 * ss(-.12, .14, u) + .018 * np.sin(u * 9), sd, one(nm), 18, 11, bow=.26)
        fan(lambda u: (.160 + .012 * (1 - u), .835 - .20 * u, .015 - .03 * u), 48, 10, lambda u: .16 + .22 * np.sin(np.clip(u * .8 + .25, 0, 1) * pi) ** 1.2, sd, lambda p, v: (np.tile([BI['t0'], BI['hips'], 0, 0], (len(p), 1)), np.tile([.8, .2, 0, 0], (len(p), 1))), 12, 8, back=-.35)
    locks(M, P, N, w, ks, n0); say(M.tris(), 'tris'); hole = np.zeros((1024, 1024, 3)); hole[..., 1] = .5
    glb(W + '/mermaid.glb', [('mermaid', M, 'her')], {'her': dict(c=png(spread_(c), True), mask=True, two=True)}, JOINTS)
def spread_(c):
    """Colour carried on into the holes, or their edges go black in the small sizes."""
    k = c[..., 3:] > .05; a = np.where(k, c[..., :3], 0); m = k.astype(float); o, t = a.copy(), m.copy()
    for r in (1, 2, 4, 8, 16):
        for ax in (0, 1):
            for d in (-r, r): s, q = np.roll(o, d, ax), np.roll(t, d, ax); hole = (t < .5) & (q > .5); o = np.where(hole, s, o); t = np.where(hole, 1, t)
    return np.concatenate([np.where(k, c[..., :3], o), c[..., 3:]], -1)
def locks(M, P, N, w, ks, n0):
    """Hair to her waist, grown a step at a time: it lies back over her skull from a parting, down her neck, and follows whatever it falls against."""
    R = np.random.default_rng(12); sc = np.nonzero(np.concatenate([ks((17,))[:n0], np.zeros(len(P) - n0, bool)]) & (P[:, 1] > hairline(P[:, 2]) - .002))[0]; free = ~(ks((9, 10, 11, 12, *range(64, 104)))); B, BN, BW = P[free], N[free], w[free]
    near = lambda p: np.argmin(((B - p) ** 2).sum(1)); n, seg_ = 128, 17; order = []
    for i in range(n):  # evenly over the scalp, more along the parting and round the face
        best = max((sc[R.integers(len(sc))] for _ in range(24)), key=lambda a: min([np.linalg.norm((P[a] - P[b]) * (1, 1, .8)) for b in order] or [9]) + .018 * (P[a, 2] > .07) + .010 * (P[a, 2] < -.04) + .012 * (np.abs(P[a, 0]) < .02)); order.append(best)
    for i, r in enumerate(order):
        p = P[r].copy(); sd = np.sign(p[0]) if abs(p[0]) > .004 else R.choice([-1, 1]); kelp = i % 21 == 7; layer = .005 + .022 * (i / n); long = R.uniform(.62, .98) if not kelp else R.uniform(.5, .8); front = R.random() < .20 and p[2] > .0; H = .008; path = [p.copy()]; nr = [N[r]]; d = unit(np.array([sd * .9, .25, -.7 if not front else -.15])); run = 0; wob = R.uniform(0, 6)
        while run < long:
            j = near(p); q, m = B[j], BN[j]; off = (p - q) @ m; y = p[1]
            if y > 1.44: want = np.array([sd * (.55 if abs(p[0]) < .078 else .05) * ss(-.02, .05, p[2]) - p[0] * 7 * ss(.01, -.05, p[2]), -.75 - .9 * ss(.06, .0, p[2]), (-1.25 if p[2] > .012 else -.35) * (1 if y > 1.50 else .3)])
            elif y > 1.33: want = np.array([sd * (.75 if front else .22), -.9, 1.15 if front else -.45])
            else: want = np.array([.10 * math.sin(run * 11 + wob) - (0 if front else p[0] * 1.6) - (.25 * sd if front and abs(p[0]) > .11 else 0), -1., .12 if front else (.10 if p[2] < -.09 else -.12)])
            d = unit(d * .62 + unit(want) * .38); dn = d @ m; L_ = layer + .010 * ss(1.40, 1.2, y)
            if off < L_ + .012 and dn < 0: d = unit(d - dn * m)
            p = p + d * H; j = near(p); off = (p - B[j]) @ BN[j]
            if off < L_ and np.linalg.norm(p - B[j]) < .10: p = p + BN[j] * (L_ - off) * .8
            path.append(p.copy()); nr.append(BN[j]); run += H
        Q = np.asarray(path); m = np.asarray(nr); k = np.ones(7) / 7; sm = lambda a: np.stack([np.convolve(np.pad(a[:, c_], 3, 'edge'), k, 'valid') for c_ in range(3)], 1); Q = sm(sm(Q)); Q[0] = path[0]; m = unit(sm(sm(m))); t = np.linspace(0, 1, seg_ + 1) ** 1.1; x = t * (len(Q) - 1); i0 = np.minimum(x.astype(int), len(Q) - 2); g = (x - i0)[:, None]; Q = Q[i0] * (1 - g) + Q[i0 + 1] * g; m = unit(m[i0]); T = unit(np.gradient(Q, axis=0)); S = unit(np.cross(T, m)); up = unit(np.cross(S, T)); wd = (R.uniform(.013, .021) if not kelp else .013) * (.55 + .6 * np.sin(np.clip(t * 1.3 + .1, 0, 1) * pi * .8)) * (1 + .25 * np.sin(t * 9 + wob)); wd = np.maximum(wd, .006)
        ln = R.integers(4); vs, us, ns = [], [], []
        for a in (-1, 0, 1): vs.append(Q + S * (a * wd)[:, None] + up * (.004 * (1 - abs(a)))); us.append(np.stack([np.full(len(t), .5 + (ln + .5 + .47 * a) / 8), .004 + .49 * t], 1)); ns.append(unit(up + S * a * .75))
        v = np.stack(vs, 1).reshape(-1, 3); uv = np.stack(us, 1).reshape(-1, 2); nn = np.stack(ns, 1).reshape(-1, 3); j = np.array([near(a) for a in v]); ww = BW[j].copy(); arms = [BI[b + s_] for b in ('arm', 'fore', 'hand', 'clav') for s_ in 'LR']; ww[:, BI['chest']] += ww[:, arms].sum(1); ww[:, arms] = 0; h = ss(1.36, 1.49, v[:, 1])[:, None]; hd = np.zeros_like(ww); hd[:, BI['head']] = 1; ww = ww * (1 - h) + hd * h; jt, x = four(ww)
        tn = C(.55, .72, .42) if kelp else C(*(np.array([.62, .60, .60]) * R.uniform(.55, 1.05))); loose = np.repeat(.62 * ss(.28, 1., t) ** 1.2, 3); M.add(v, grid(2, seg_), uv, np.concatenate([np.tile(tn, (len(v), 1)), loose[:, None]], 1), jt, x, n=nn)

{'dolphin': dolphin, 'mermaid': mermaid}[stage]()
