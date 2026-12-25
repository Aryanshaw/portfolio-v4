"""The drake of the forge: a wyvern grown from a distance field, so flesh, folds and joints are one surface.
  W=<work dir>; PYB=<Blender>/Contents/Resources/5.3/python/bin/python3.13; BL="<Blender>/Contents/MacOS/Blender -b --factory-startup -P tools/drake.py --"
    $PYB tools/drake.py shape W      muscles, skull and limbs as a field, meshed fine (no Blender needed)
    $BL  low W                       a light mesh of it, unwrapped, with horns, teeth, spines and wings
    $PYB tools/drake.py paint W      scales, folds, shade and colour worked out point by point on the skin
    $BL  out W W/drake.glb           bones, weights, four actions, export; then node tools/optimize.mjs W drake
    $BL  look W NAME "[((from),(at),lens),...]"   a picture of any stage
  Blender's metres: z up, it faces -y, its left is +x."""
import sys, os, math, numpy as np
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]; stage, W = A[0], A[1]
pi, F32 = math.pi, np.float32
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# ------------------------------------------------------------------ the spine: y, z, half width, height above and below the line
SPINE = np.array([(-7.45, 2.02, .33, .33, .33), (-6.7, 2.02, .34, .37, .38), (-5.8, 1.74, .36, .40, .41), (-4.9, 1.22, .40, .44, .47), (-4.0, .68, .52, .53, .64), (-3.1, .30, .80, .70, .94), (-2.2, .10, 1.04, .86, 1.16), (-1.2, .04, 1.12, .92, 1.24),
    (-.2, .02, 1.04, .87, 1.10), (.8, .04, .86, .78, .88), (1.7, .06, .75, .71, .70), (2.5, .08, .74, .69, .66), (3.4, .06, .56, .58, .55), (4.6, .00, .42, .46, .44), (6.0, -.07, .32, .36, .34), (7.6, -.10, .24, .275, .25), (9.4, -.06, .165, .19, .17), (11.2, .03, .10, .12, .102), (13.0, .14, .035, .045, .035)])
def catmull(P, n):
    P = np.asarray(P, float); t = np.linspace(0, len(P) - 1 - 1e-6, n); i = t.astype(int); f = (t - i)[:, None]; g = lambda k: P[np.clip(i + k, 0, len(P) - 1)]
    a, b, c, d = g(-1), g(0), g(1), g(2); return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
S = catmull(SPINE, 150); SEG = S[1:, :2] - S[:-1, :2]; LEN = np.concatenate([[0], np.cumsum(np.linalg.norm(SEG, axis=1))]); TAN = unit(np.gradient(S[:, :2], axis=0)); NRM = np.stack([-TAN[:, 1], TAN[:, 0]], 1)  # tan runs to the tail; nrm points up
def along(P):
    """Where a point sits beside the spine: index, height over it, reach past its ends."""
    q = P[:, 1:3].astype(F32); best = np.full(len(q), 1e9, F32); at = np.zeros(len(q), F32)
    for i in range(len(SEG)):
        a = S[i, :2].astype(F32); e = SEG[i].astype(F32); t = np.clip(((q - a) @ e) / (e @ e), 0, 1); d = q - a - t[:, None] * e; d = d[:, 0] ** 2 + d[:, 1] ** 2; m = d < best; best[m] = d[m]; at[m] = i + t[m]
    i = np.minimum(at.astype(int), len(SEG) - 1); f = (at - i)[:, None]; L = lambda X: X[i] * (1 - f) + X[i + 1] * f
    c, n, t = L(S[:, :2]), L(NRM), L(TAN); v = q - c; return at, (v * n).sum(1), np.where((at < 1e-3) | (at > len(SEG) - 1e-3), np.abs((v * t).sum(1)), 0), L(S[:, 2:]), L(LEN[:, None])[:, 0], t
# ------------------------------------------------------------------ the head's own frame: x, forward from the nape, up
HS = 1.16; HO = np.array([0, -7.26, 2.04]); HP = math.radians(13); HF = np.array([0, -math.cos(HP), -math.sin(HP)]); HU = np.array([0, -math.sin(HP), math.cos(HP)])
def head(x, f, u): return np.array([x * HS, 0, 0]) + HO + HF * f * HS + HU * u * HS
def headish(P): v = (P - HO) / HS; return np.stack([np.abs(P[:, 0]) / HS, v @ HF, v @ HU], 1)
HINGE, OPEN = (.26, -.25), math.radians(17)
def jawish(h, a=OPEN): c, s = math.cos(a), math.sin(a); f, u = h[:, 1] - HINGE[0], h[:, 2] - HINGE[1]; return np.stack([h[:, 0], f * c - u * s + HINGE[0], f * s + u * c + HINGE[1]], 1)
def unjaw(p, a=OPEN): c, s = math.cos(a), math.sin(a); f, u = p[1] - HINGE[0], p[2] - HINGE[1]; return (p[0], f * c + u * s + HINGE[0], -f * s + u * c + HINGE[1])
def lip(f): return -.165 + .02 * np.sin(f * 6.6 + .6) + .05 * ss(1.95, 2.4, f)
def cone(p, a, b, r, s): a, b = np.asarray(a, F32), np.asarray(b, F32); e = b - a; t = np.clip(((p - a) @ e) / (e @ e), 0, 1); return np.linalg.norm(p - a - t[:, None] * e, axis=1) - (r + (s - r) * t)
def egg(p, c, r, R=None):
    v = p - np.asarray(c, F32); v = v @ np.asarray(R, F32) if R is not None else v; r = np.asarray(r, F32); k = np.linalg.norm(v / r, axis=1); g = np.linalg.norm(v / (r * r), axis=1); return k * (k - 1) / np.maximum(g, 1e-6)
def rot(ax, deg): a = math.radians(deg); c, s = math.cos(a), math.sin(a); i, j = [(1, 2), (2, 0), (0, 1)][ax]; M = np.eye(3); M[i, i] = M[j, j] = c; M[i, j] = -s; M[j, i] = s; return M
EYE = (.335, .88, .165)
def skull(P):
    h = headish(P).astype(F32); f, u = h[:, 1], h[:, 2]; j = jawish(h)
    d = egg(h, (0, .32, .06), (.36, .60, .36)); add = lambda x, k: smin(d, x, k)
    d = add(egg(h, (.27, .42, -.08), (.21, .46, .33)), .12)                                   # the muscle that shuts the jaw
    d = add(cone(h, (.20, .92, .00), (.115, 2.18, -.05), .245, .17), .14)                      # cheek to snout
    d = add(cone(h, (0, .62, .20), (0, 2.10, .085), .19, .12), .12)                           # bridge of the nose
    for a, b in ((.95, .05), (1.25, .055), (1.55, .05), (1.82, .042)): d = add(egg(h, (0, a, .375 - .125 * a), (.05, .11, b)), .07)
    d = add(egg(h, (0, 2.22, -.02), (.205, .25, .175)), .10)                                  # the blunt end
    d = add(cone(h, (.15, 1.36, .20), (.33, .84, .325), .045, .085), .06); d = add(cone(h, (.33, .84, .325), (.40, .34, .30), .085, .09), .06)  # brow, hung over the eye
    d = add(cone(h, (.30, 1.12, -.02), (.40, .30, -.10), .05, .085), .07)                     # cheekbone
    d = add(cone(h, (.17, 1.30, .17), (.125, 2.1, .115), .05, .045), .05); d = add(cone(h, (.225, 1.0, -.10), (.165, 2.15, -.13), .045, .04), .05)      # ridges from brow to nostril, and over the lip
    d = smax(d, -egg(h, (.325, 1.42, .035), (.085, .30, .062)), .14); d = smax(d, -egg(h, (.44, .50, .13), (.09, .17, .085)), .08);  # hollows before and behind the eye
    d = smax(d, -(np.linalg.norm(h - np.array([EYE[0] + .045, EYE[1], EYE[2]], F32), axis=1) - .135), .05)
    e = h - np.asarray(EYE, F32); r = np.linalg.norm(e, axis=1); nu = np.array([-.25, .12, .96], F32); lid = np.maximum(r - .140, np.minimum(.030 - e @ nu, .058 + e @ nu)); d = smin(d, lid, .035)
    d = add(np.abs(np.linalg.norm((h - np.array([.112, 2.33, .085], F32)) * np.array([1, .8, 1.2], F32), axis=1) - .045) - .016, .04); d = smax(d, -egg(h, (.135, 2.35, .10), (.035, .055, .034)), .02)  # nostril
    d = smax(d, -np.maximum(u - lip(f), .52 - f), .035); d = smax(d, -egg(h, (0, 1.32, -.20), (.135, .92, .13)), .04)  # lip line, roof of the mouth
    q = cone(j, (.27, .22, -.34), (.185, 1.2, -.345), .18, .13); q = smin(q, cone(j, (.185, 1.2, -.335), (.085, 2.10, -.26), .13, .10), .08); q = smin(q, egg(j, (0, 2.1, -.27), (.15, .20, .10)), .08)
    q = smin(q, egg(j, (0, 1.15, -.38), (.18, 1.05, .07)), .08); q = smin(q, cone(j, (0, 2.05, -.33), (0, 1.75, -.42), .05, .03), .07); q = smin(q, cone(j, (.29, .3, -.42), (.20, 1.0, -.44), .06, .035), .06)
    q = smax(q, -np.maximum(lip(j[:, 1]) - .012 - j[:, 2], .52 - j[:, 1]), .03); q = smax(q, -egg(j, (0, 1.22, -.19), (.12, .92, .125)), .04)
    d = smin(d, q, mix(.13, .012, ss(.35, .62, f))); return smax(d, -cone(h, (0, .95, -.235), (0, .2, -.16), .09, .10), .05) * HS
# ------------------------------------------------------------------ joints, left side
SH, EL, WR = np.array([1.02, -1.5, .52]), np.array([3.30, -.55, .86]), np.array([7.05, -2.35, .98])
HIP, KN, AN, FT = np.array([.60, 2.10, -.12]), np.array([1.12, 1.02, -1.02]), np.array([.98, 2.88, -1.22]), np.array([.98, 3.74, -1.42])
TOES = [[FT, FT + np.array(a), FT + np.array(b)] for a, b in (((-.27, .52, -.12), (-.44, 1.02, -.02)), ((.03, .62, -.14), (.03, 1.24, -.02)), ((.33, .50, -.12), (.54, .94, -.02)), ((-.05, -.18, -.36), (-.06, .06, -.72)))]
def L(a, b, t, off=(0, 0, 0)): return a + (b - a) * t + np.asarray(off, float)
ax = lambda a, b: np.stack([unit(b - a), unit(np.cross([0, 0, 1.], b - a)), unit(np.cross(b - a, np.cross([0, 0, 1.], b - a)))], 1)
RA, RF, RT, RS = ax(SH, EL), ax(EL, WR), ax(HIP, KN), ax(KN, AN)
BULK = [('e', (.50, -1.70, -.46), (.55, 1.15, .62), None, .4), ('c', (0, -2.9, -.60), (0, -1.5, -1.10), .13, .13, .3), ('c', (0, -1.5, -1.10), (0, .7, -.86), .13, .07, .3), ('e', (.60, -1.1, .62), (.42, .95, .30), rot(2, -12), .28), ('e', (1.18, -1.5, .54), (.60, .44, .40), None, .30), ('e', (.70, -.2, .10), (.42, 1.0, .75), None, .4),
    ('c', SH, EL, .47, .24, .25), ('e', L(SH, EL, .45, (0, -.16, -.07)), (.85, .26, .30), RA, .16), ('e', L(SH, EL, .42, (0, .20, .05)), (.95, .25, .29), RA, .16), ('e', EL, (.29, .27, .25), None, .12), ('c', EL, EL + np.array([-.16, .38, .02]), .16, .06, .1),
    ('c', EL, WR, .22, .125, .12), ('c', L(EL, WR, .02, (0, .20, 0)), L(EL, WR, .97, (0, .10, 0)), .15, .10, .08), ('e', L(EL, WR, .22, (0, -.05, .03)), (1.0, .25, .24), RF, .12), ('e', L(EL, WR, .25, (0, .12, -.04)), (.9, .20, .21), RF, .1), ('e', WR, (.26, .25, .18), None, .1), ('c', WR + np.array([-.02, -.06, .02]), WR + np.array([.12, -.58, .05]), .11, .075, .08),
    ('e', (.62, 2.0, -.12), (.44, 1.0, .74), rot(0, 18), .35), ('c', HIP, KN, .52, .27, .2), ('e', L(HIP, KN, .45, (.05, -.14, .06)), (.72, .30, .34), RT, .15), ('e', KN, (.26, .26, .26), None, .1), ('c', KN, AN, .25, .13, .12), ('e', L(KN, AN, .27, (0, .02, -.08)), (.75, .24, .26), RS, .12), ('c', L(AN, KN, .1, (0, .05, .08)), AN + np.array([0, -.12, .18]), .055, .07, .1),
    ('e', AN, (.17, .19, .17), None, .08), ('c', AN, FT, .13, .135, .1), ('e', FT, (.22, .21, .14), None, .1)]
for t_ in TOES: BULK += [('c', t_[0], t_[1], .108, .09, .06), ('c', t_[1], t_[2], .092, .068, .05), ('e', t_[1], (.105, .11, .10), None, .05), ('e', L(t_[1], t_[2], .85), (.085, .10, .085), None, .05)]
def flesh(P):
    """The whole beast, distance to its skin."""
    P = np.asarray(P, F32).copy(); P[:, 0] = np.abs(P[:, 0]); at, h, past, (rx, rt, rb), s, _ = (lambda r: (r[0], r[1], r[2], r[3].T, r[4], r[5]))(along(P)); x = P[:, 0]
    rz = np.where(h > 0, rt, rb); q = np.clip(h / rz, -1.2, 1.2); th = np.arctan2(h / rz, x / rx); keel = ss(-4.6, -2.4, P[:, 1]) * ss(1.6, -.4, P[:, 1])
    w = rx * (1 - .34 * keel * ss(0, -1, q) - .20 * ss(.2, 1.1, q)) * (1 + .035 * np.cos(4 * th + .6) * ss(-2.6, -4.2, P[:, 1])); k = np.hypot(x / w, h / rz); g = np.hypot(x / w ** 2, h / rz ** 2); d = k * (k - 1) / np.maximum(g, 1e-6); d = np.where(past > .01, np.hypot(np.maximum(d, 0), past) + np.minimum(d, 0), d)
    rib = ss(-2.7, -1.9, P[:, 1]) * ss(1.5, .3, P[:, 1]) * ss(.95, .3, np.abs(th + .25)); d = d - .022 * rib * (np.sin(P[:, 1] * 11.5 + th * 2.4) * .5)
    d = d - .018 * ss(.6, 1.2, th) * np.sin(s * 9.5) * ss(4.5, 3.2, np.abs(P[:, 1] - 1))                                                                      # the row of vertebrae
    drop = .30 * ss(-7.3, -6.3, P[:, 1]) * ss(-3.3, -4.8, P[:, 1]) * (1 + .16 * np.sin(s * 4.7)); d = smin(d, np.maximum(np.maximum(x - .04 - .09 * np.clip(1 + (h + rb) / np.maximum(drop, .01), 0, 1.5), np.maximum(-h - rb - drop, h)), np.maximum(past, .12 - drop)), .16)  # dewlap
    for p in BULK:
        if p[0] == 'c': c = (np.asarray(p[1]) + p[2]) / 2; R = np.linalg.norm(np.asarray(p[2]) - p[1]) / 2 + max(p[3], p[4])
        else: c = np.asarray(p[1]); R = max(p[2])
        m = np.nonzero(((P - c.astype(F32)) ** 2).sum(1) < (R + p[-1] + .9) ** 2)[0]
        if len(m): v = P[m]; d[m] = smin(d[m], cone(v, *p[1:5]) if p[0] == 'c' else egg(v, p[1], p[2], p[3]), p[-1])
    m = np.nonzero(P[:, 1] < -6.0)[0]
    if len(m): d[m] = smin(d[m], skull(P[m]), .16)
    return d
def chunks(fn, P, n=400000): return np.concatenate([fn(P[i:i + n]) for i in range(0, len(P), n)])

# ------------------------------------------------------------------ meshed
def shape():
    import openvdb as vdb, time; t0 = time.time()
    def surface(boxes, vox):
        g = vdb.FloatGrid(9.0)
        for lo, hi in boxes:
            a = np.floor(np.array(lo) / vox).astype(int); b = np.ceil(np.array(hi) / vox).astype(int); I = np.stack(np.meshgrid(*[np.arange(a[k], b[k]) for k in range(3)], indexing='ij'), -1); d = chunks(flesh, I.reshape(-1, 3) * vox).reshape(I.shape[:3]).astype(F32); g.copyFromArray(np.clip(d, -4 * vox, 4 * vox), ijk=tuple(int(v) for v in a))
            if a[0] >= 0: g.copyFromArray(np.clip(d[::-1], -4 * vox, 4 * vox), ijk=(int(-b[0] + 1), int(a[1]), int(a[2])))
        g.background = 4 * vox; p, q = g.convertToQuads(0.); return p * vox, q
    v, q = surface([((0, -7.6, -2.3), (2.0, 13.3, 3.0)), ((1.9, -2.95, .2), (7.6, .5, 1.7))], .042); print('body', v.shape, q.shape, v.min(0), v.max(0), round(time.time() - t0, 1))
    a, r = surface([((0, -10.4, .2), (.85, -6.5, 3.0))], .019); print('head', a.shape, r.shape, round(time.time() - t0, 1)); np.savez(W + '/shape.npz', v=v, q=q, hv=a, hq=r)
if stage == 'shape': shape(); sys.exit()

# ------------------------------------------------------------------ hide, point by point
def rnd(i, k=0): i = i.astype(np.int64); h = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1440662683 + k * 1274126177) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return ((h ^ (h >> 16)) & 0xffffff).astype(F32) / 16777216
def noise(P, f, k=0):
    q = P * f; i = np.floor(q); t = (q - i).astype(F32); t = t * t * (3 - 2 * t); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + rnd(i + (a, b, c), k) * (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
    return o
def fbm(P, f, k=0, o=4): v, a = 0, .5; return sum(noise(P, f * 2.03 ** i, k + i) * .5 ** (i + 1) for i in range(o)) / (1 - .5 ** o)
def cells(P, size, k=0):
    """Nearest seed and next nearest: distance to the edge between them, the seed's number, the way to its middle."""
    q = (P / size).astype(F32); i = np.floor(q); a = np.full(len(q), 9., F32); b = a.copy(); idn = np.zeros(len(q), F32); to = np.zeros_like(q)
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                c = i + (x, y, z); g = c + .5 + .62 * (np.stack([rnd(c, k), rnd(c, k + 1), rnd(c, k + 2)], 1) - .5); v = q - g; d = (v * v).sum(1); m = d < a; b = np.where(m, a, np.minimum(b, d)); a = np.where(m, d, a); idn = np.where(m, rnd(c, k + 3), idn); to[m] = v[m]
    return np.sqrt(b) - np.sqrt(a), idn, to
def raster(U, n):
    """Which face, and where on it, for every point of the picture. Edges are grown a little so nothing leaks."""
    tri = np.full((n, n), -1, np.int32); bar = np.zeros((n, n, 3), F32); near = np.full((n, n), -9., F32)
    for i, t in enumerate(U * n - .5):
        lo = np.maximum(np.floor(t.min(0) - 2), 0).astype(int); hi = np.minimum(np.ceil(t.max(0) + 2), n - 1).astype(int); x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); (ax_, ay), (bx, by), (cx, cy) = t; D = (bx - ax_) * (cy - ay) - (by - ay) * (cx - ax_)
        if abs(D) < 1e-6: continue
        w1 = ((x - ax_) * (cy - ay) - (y - ay) * (cx - ax_)) / D; w2 = ((bx - ax_) * (y - ay) - (by - ay) * (x - ax_)) / D; w0 = 1 - w1 - w2; h = [abs(D) / max(math.hypot(t[(j + 1) % 3][0] - t[(j + 2) % 3][0], t[(j + 1) % 3][1] - t[(j + 2) % 3][1]), 1e-6) for j in range(3)]; e = np.minimum(np.minimum(w0 * h[0], w1 * h[1]), w2 * h[2]); s_ = np.s_[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]; m = (e > -1.6) & (np.minimum(e, 0) > near[s_])
        near[s_] = np.where(m, np.minimum(e, 0), near[s_]); tri[s_] = np.where(m, i, tri[s_]); bar[s_][m] = np.stack([w0, w1, w2], -1)[m]
    return tri, bar
def seg(P, a, b): a, b = np.asarray(a), np.asarray(b); e = b - a; t = np.clip(((P - a) @ e) / (e @ e), 0, 1); return np.linalg.norm(P - a - t[:, None] * e, axis=1), t
def png(path, a, srgb=False):
    import OpenImageIO as oi; a = np.clip(a, 0, 1); a = np.where(a < .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055) if srgb else a; a = (a[::-1] * 255 + .5).astype(np.uint8); o = oi.ImageOutput.create(path); o.open(path, oi.ImageSpec(a.shape[1], a.shape[0], a.shape[2], 'uint8')); o.write_image(np.ascontiguousarray(a)); o.close()
def spread(a, bad, k=24):
    """Fills the gaps between pieces with the colour beside them."""
    a = a.copy(); ok = ~bad
    for _ in range(k):
        s = np.zeros_like(a); c = np.zeros(ok.shape, F32)
        for ax_, d in ((0, 1), (0, -1), (1, 1), (1, -1)): r = np.roll(ok, d, ax_); s += np.roll(a, d, ax_) * r[..., None]; c += r
        m = ~ok & (c > 0); a[m] = s[m] / c[m][:, None]; ok |= m
        if ok.all(): break
    a[~ok] = a[ok][::97].mean(0) if ok.any() else 0; return a
def paint(n=1024):
    import time; t0 = time.time(); z = np.load(W + '/low.npz'); v, f, U, N0, part = z['v'], z['f'], z['uv'], z['n'], z['part']; tri, bar = raster(U, n); ok = tri >= 0; T = tri[ok]; B = bar[ok][..., None]; P = (v[f[T]] * B).sum(1).astype(F32); N = unit((N0[f[T]] * B).sum(1)).astype(F32); finger = part[f[T][:, 0]] > 0; print('texels', len(P), round(time.time() - t0, 1))
    def grad(Q, e=.012): K = np.array([(1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)], F32); return unit(sum(k * chunks(flesh, Q + k * e)[:, None] for k in K)).astype(F32)
    d0 = chunks(flesh, P); G = np.where(finger[:, None], N, grad(P - N * d0[:, None])); G = np.where(((G * N).sum(1) < .15)[:, None], N, G); print('form', round(time.time() - t0, 1))
    ao = np.ones(len(P), F32); Q = P - N * d0[:, None]
    for r, k in ((.05, .5), (.14, .45), (.36, .40), (.8, .30)): ao -= k * np.clip(1 - chunks(flesh, Q + G * r) / r, 0, 1) * .8
    ao = np.where(finger, 1, np.clip(ao, .06, 1)); print('shade', round(time.time() - t0, 1))
    at, hgt, past, R, s, tan = along(P); x, y = np.abs(P[:, 0]), P[:, 1]; rz = np.where(hgt > 0, R[:, 1], R[:, 2]); th = np.arctan2(hgt / rz, x / R[:, 0]); core = ss(1.55, 1.2, np.hypot(x / R[:, 0], hgt / rz)); H = headish(P); hd = ss(-.25, .10, H[:, 1]) * (y < -6.3); core = core * (1 - hd); J = jawish(H)
    D = np.concatenate([np.zeros((len(P), 1)), tan], 1); arm = x > 1.45; leg = (y > .5) & (P[:, 2] < -.75) & (y < 5.2) & ~arm; D[arm] = unit(np.where((x < 3.3)[:, None], EL - SH, WR - EL))[arm]; D[finger] = unit(P - WR)[finger]; D[leg] = (0, 1, -.1); D[hd > .5] = -HF; D = D - (D * G).sum(1)[:, None] * G; D = unit(D)
    wob = P + (np.stack([noise(P, 2.2, 40 + i) for i in range(3)], 1) - .5) * .16
    belly = ss(-.72, -.98, th) * core; sig = np.interp(s, LEN, np.concatenate([[0], np.cumsum(np.diff(LEN) / (.10 + .26 * np.minimum(S[1:, 2], 1.0)))])); fr = (sig + .05 * (noise(P, 1.6, 7) - .5) * 2) % 1; split = np.minimum(np.abs(th + pi / 2) - .30, 9); plate = ss(0, .10, fr) * (.45 + .55 * fr) * ss(1., .94, fr) * (1 - .55 * np.exp(-(split / .035) ** 2))
    # three sizes of scale, each lifted at the end that points to the tail
    def scales(size, k): e, i, to = cells(wob, size, k); lift = np.clip(.5 + (to * D).sum(1) * .75, 0, 1); return ss(.02, .30, e) * (.42 + .58 * lift), i, e
    big, ib, eb = scales(.235, 3); mid, im, em = scales(.140, 11); fine, if_, ef = scales(.080, 23); print('scales', round(time.time() - t0, 1))
    wb = ss(-.15, .55, th + .35 * (noise(P, 1.1, 60) - .5)) * core * ss(9.5, 5, y); wb = np.maximum(wb, .75 * ss(.10, .30, H[:, 2]) * hd * ss(1.5, .9, H[:, 1])); joints = np.maximum.reduce([np.exp(-(np.linalg.norm(P - q, axis=1) / r) ** 2) for q, r in ((EL, .5), (WR, .4), (KN, .42), (AN, .4), (SH + [.1, .1, -.45], .7), (HIP + [.25, -.5, -.3], .5))]); eye = np.exp(-(np.linalg.norm(H - np.array(EYE), axis=1) / .22) ** 2) * hd
    wf = np.clip(np.maximum.reduce([.95 * joints, 1.2 * eye, ss(.0, -.5, th) * ss(-.98, -.72, th) * core * ss(-3.0, -4.2, y), ss(3.0, 3.8, y) * leg, .9 * finger, hd * ss(.02, -.2, np.abs(H[:, 2] - .03) - .2) * .35]), 0, 1); wb = wb * (1 - wf); wm = np.clip(1 - wb - wf, 0, 1); hide = (big * .021 * wb + mid * .0125 * wm + fine * .0065 * wf); edge = 1 - (ss(.02, .22, eb) * wb + ss(.02, .22, em) * wm + ss(.02, .24, ef) * wf); idn = ib * wb + im * wm + if_ * wf
    fold = np.abs(noise(wob * np.array([1, 1, 1]), 5.5, 70) * 2 - 1); wr = joints * ss(.22, 0, fold) + .7 * eye * ss(.2, 0, np.abs(noise(P, 11, 71) * 2 - 1)) + .6 * core * ss(-3., -4., y) * ss(-.9, -.5, th) * ss(.3, -.4, th) * ss(.18, 0, np.abs(np.sin(s * 8.5 + 3.4 * noise(P, 1.3, 75))))
    crack = ss(.05, 0, np.abs(noise(P, 3.1, 80) - .5)) * ss(.45, .7, noise(P, .9, 83)); h = hide * (1 - belly) + plate * .030 * belly - .012 * wr - .006 * crack + .0028 * (fbm(P, 26, 90, 3) - .5)
    # old wounds: a raised, smooth line with a pale lip
    SC = [((1.12, -1.35, .55), (.86, .75, .10)), ((1.14, -1.05, .30), (.92, .95, -.12)), ((1.12, -.80, .08), (.96, 1.05, -.34)), ((.60, -4.6, 1.25), (.42, -3.6, 1.05)), (tuple(head(.17, 1.28, .22)), tuple(head(.36, .74, -.12))), ((3.9, -.95, 1.10), (5.0, -1.25, 1.15)), ((.5, 5.4, .1), (.34, 6.3, .25))]; scar = np.zeros(len(P), F32)
    for i, (a, b) in enumerate(SC): d, t = seg(P + (np.stack([noise(P, 3.3, 100 + i), noise(P, 3.3, 110 + i), noise(P, 3.3, 120 + i)], 1) - .5) * .20, a, b); scar = np.maximum(scar, ss(.052, .014, d / (.35 + .65 * np.sin(pi * np.clip(t, .02, .98)))))
    h = h * (1 - .8 * scar) + .012 * scar * ss(.0, .8, scar) - .010 * ss(.75, 1, scar)
    inside = (hd > .5) & (((H[:, 1] > .40) & (H[:, 2] < lip(H[:, 1]) + .012) & (G @ HU < -.15) & (H[:, 0] < .30)) | ((J[:, 1] > .40) & (J[:, 2] > lip(J[:, 1]) - .05) & (G @ HU > .1) & (H[:, 2] < lip(H[:, 1]) + .02)) | (np.abs(flesh_mouth(H)) < .035)); inside = inside.astype(F32); h = h * (1 - inside) + inside * (.010 * np.sin(H[:, 1] * 46) * ss(.10, .06, np.abs(H[:, 0])))
    # colour: burnt back, dull embers under it, ash wherever it could settle
    up = ss(-.75, .75, th) * core + (1 - core) * ss(-.7, .6, G[:, 2]); up = np.clip(up + .5 * (fbm(P, .9, 130) - .5), 0, 1); C = lambda *c: np.array(c, F32); c = mix(C(.120, .066, .042), C(.052, .041, .034), ss(.15, .68, up)[:, None]); c = mix(c, C(.175, .108, .068), (belly * .85)[:, None]); c = mix(c, C(.036, .031, .029), (ss(.55, 1., up) * .7)[:, None]); face = hd * ss(.4, 2.2, H[:, 1]); c = mix(c, C(.030, .024, .021), (face * .8)[:, None])
    band = ss(.52, .66, fbm(P * np.array([.5, 1, .5]), 1.35, 140)) * (1 - belly); c = c * (1 - .42 * band)[:, None]; c = c * (.68 + .64 * idn)[:, None] * (.80 + .4 * fbm(P, 7, 150, 3))[:, None]; worn = (1 - edge) * ss(.55, 1, np.maximum.reduce([big * wb, mid * wm, fine * wf]) + .1 * noise(P, 9, 160)); c = mix(c, c * 1.55 + C(.022, .017, .012), (worn * .55 * (1 - belly))[:, None])
    c = mix(c, c * .30, np.clip(edge * .8 * (1 - belly) + ss(.93, 1., fr) * belly * .8 + ss(.07, 0, fr) * belly * .8 + .6 * wr + .5 * crack, 0, 1)[:, None]); ash = ss(.15, .9, G[:, 2]) * ss(.40, .72, fbm(P, 1.9, 170)) * (.45 + .55 * edge) * (1 - inside); c = mix(c, C(.155, .142, .130), (ash * .50)[:, None]); c = mix(c, C(.27, .155, .115), (scar * .75)[:, None]); c = mix(c, C(.085, .014, .010) * (.5 + noise(P, 8, 180))[:, None], inside[:, None]); c = mix(c, C(.012, .010, .009), (.75 * np.exp(-(np.linalg.norm(H - np.array(EYE), axis=1) / .155) ** 4) * hd)[:, None]); c = c * (.55 + .45 * ao)[:, None]
    rough = np.clip(.60 + .22 * edge - .16 * worn + .26 * ash - .14 * scar + .12 * (fbm(P, 5, 190, 3) - .5) - .06 * belly, .3, .97); rough = mix(rough, .30, inside)
    neck = ss(.1, .9, s) * ss(6.9, 4.6, s) * core; ember = np.clip(np.maximum(belly * (ss(.88, .98, fr) + ss(.06, 0, fr)), ss(-.35, -.8, th) * (1 - belly) * edge ** 2 * .7 + ss(-.2, -.7, th) * .8 * ss(.05, 0, np.abs(noise(P, 3.1, 80) - .5))) * neck, 0, 1); ember = np.maximum(ember, .8 * inside * ss(1.5, .4, H[:, 1]))
    # to a picture of slopes, in the axes the renderer will rebuild from the unwrapping
    e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]; a, b = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]; det = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); Pu, Pv = (e1 * b[:, 1:2] - e2 * a[:, 1:2]) / det[:, None], (e2 * a[:, 0:1] - e1 * b[:, 0:1]) / det[:, None]; nn = unit(np.cross(e1, e2)); gu, gv = np.cross(Pv, nn), np.cross(nn, Pu); vol = (np.cross(Pu, Pv) * nn).sum(1)[:, None]; vol = np.where(np.abs(vol) < 1e-9, 1e-9, vol); gu, gv = gu / vol, gv / vol
    Tu, Tv = gu[T], gv[T]; Tu, Tv = Tu - (Tu * N).sum(1)[:, None] * N, Tv - (Tv * N).sum(1)[:, None] * N; k = 1 / np.sqrt(np.maximum((Tu ** 2).sum(1), (Tv ** 2).sum(1)))[:, None]; I = np.zeros((n, n), F32); I[ok] = h; I = spread(I[..., None], ~ok, 3)[..., 0]; hu, hv = ((np.roll(I, -1, 1) - np.roll(I, 1, 1)) * n / 2)[ok], ((np.roll(I, -1, 0) - np.roll(I, 1, 0)) * n / 2)[ok]; M = np.stack([(G * Tu * k).sum(1), (G * Tv * k).sum(1), (G * N).sum(1)], 1); M[:, 0] -= hu / k[:, 0]; M[:, 1] -= hv / k[:, 0]; M = unit(M); M[:, 2] = np.maximum(M[:, 2], .12); M = unit(M)
    def pic(a): o = np.zeros((n, n, a.shape[1]), F32); o[ok] = a; return spread(o, ~ok)
    png(W + '/hide_n.png', pic(M * .5 + .5)); png(W + '/hide_c.png', pic(c), True); half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4; png(W + '/hide_r.png', half(pic(np.stack([ao, rough, ember], 1)))); print('hide done', round(time.time() - t0, 1)); web()
def flesh_mouth(h): j = jawish(h); return np.minimum.reduce([egg(h, (0, 1.32, -.20), (.135, .92, .13)), egg(j, (0, 1.22, -.19), (.12, .92, .125)), cone(h.astype(F32), (0, .95, -.235), (0, .2, -.16), .09, .10)])
UVB = (.2, 15.2, -3.7, 5.4)  # the wing seen from above, as laid on its picture
FING = [np.array(f_, float) for f_ in (((7.12, -2.45, .98), (11.3, -3.35, 1.0), (15.0, -1.75, .74)), ((7.2, -2.30, .98), (11.3, -1.50, 1.0), (14.5, 1.75, .70)), ((7.15, -2.18, .98), (9.95, .55, .97), (11.7, 4.45, .66)), ((7.02, -2.12, .98), (7.85, 1.35, .94), (7.9, 5.1, .64)))]
def web(w=1024, h=512):
    """The skin of the wing: thin, veined, torn and healed."""
    X, Y = np.meshgrid(UVB[0] + (np.arange(w) + .5) / w * (UVB[1] - UVB[0]), UVB[2] + (np.arange(h) + .5) / h * (UVB[3] - UVB[2])); P = np.stack([X.ravel(), Y.ravel(), np.zeros(w * h)], 1).astype(F32); flat3 = lambda p: np.asarray(p, float) * [1, 1, 0]; far = np.full(len(P), 9.); tip = np.zeros(len(P))
    for g in FING:
        q = catmull(g, 14)
        for i in range(13): d, t = seg(P, flat3(q[i]), flat3(q[i + 1])); m = d < far; far[m] = d[m]; tip[m] = (i + t[m]) / 13
    for a, b in ((SH, EL), (EL, WR)): far = np.minimum(far, seg(P, flat3(a), flat3(b))[0])
    rel = P - flat3(WR); ang, rad_ = np.arctan2(rel[:, 1], rel[:, 0]), np.linalg.norm(rel, axis=1); out_ = P[:, 0] > 7.0 - .1 * P[:, 1]; warp = P + (np.stack([fbm(P, .8, 200), fbm(P, .8, 210), np.zeros(len(P))], 1) - .5) * 1.5
    # strands run out from the wrist, or down from the arm; finer ones tie them together
    q0 = np.where(out_, ang * 9., P[:, 0] * 1.35 + .35 * P[:, 1]); q1 = np.where(out_, rad_, P[:, 1]); w1, w2 = fbm(P, .9, 200) - .5, fbm(P, 1.5, 210) - .5; polar = np.stack([q0, q1 * .55, np.zeros(len(P))], 1); lane = lambda c, k, wd: (lambda i, f: np.where(rnd(np.stack([i, i * 0, i * 0], 1), k) > .3, ss(wd * (.5 + rnd(np.stack([i, i * 0, i * 0], 1), k + 1)), 0, np.abs(f - .5)), 0))(np.floor(c).astype(np.int64), c - np.floor(c))
    v1 = lane(q0 + 1.5 * w1 + .5 * w2, 230, .05); v2 = lane(q0 * 2.3 + q1 * .55 + 1.9 * w1 + 1.2 * w2, 240, .07); v3 = lane(q1 * 1.7 + q0 * .5 + 2.6 * w2, 250, .06) * ss(.42, .6, fbm(P, 1.2, 255)); vn_ = np.clip(v1 + .6 * v2 + .4 * v3, 0, 1); fib = noise(polar * np.array([9, .8, 1]), 1.6, 260); thick = np.exp(-far / .22); mott = fbm(P, .75, 270); C = lambda *c: np.array(c, F32)
    c = mix(C(.088, .050, .036), C(.040, .029, .026), ss(.3, .7, mott)[:, None]); c = mix(c, C(.034, .026, .022), (.75 * thick)[:, None]); c = mix(c, C(.052, .016, .012), (vn_ * .7)[:, None]); c = c * (.82 + .36 * fib)[:, None] * (.8 + .4 * fbm(P, 9, 280, 3))[:, None]; heal = np.zeros(len(P))
    for i, (a, b) in enumerate((((9.6, -1.9), (11.2, -2.3)), ((9.0, -.2), (10.0, 1.4)), ((4.2, .7), (5.6, 2.2)), ((3.0, 1.6), (3.4, 3.2)), ((12.4, -.8), (13.3, -1.3)))): d, t = seg(P + (np.stack([noise(P, 3, 300 + i), noise(P, 3, 310 + i), np.zeros(len(P))], 1) - .5) * .3, (*a, 0), (*b, 0)); heal = np.maximum(heal, ss(.06, .012, d))
    c = mix(c, C(.20, .115, .088), (heal * .7)[:, None]); hole = np.zeros(len(P))
    for i, (a, b, r) in enumerate(((10.9, .9, .22), (12.9, .2, .15), (9.3, 2.6, .20), (5.2, 3.2, .17), (12.0, -2.0, .10), (6.3, 1.0, .09), (3.9, 2.5, .10))): d = np.hypot((P[:, 0] - a) * (.7 if i % 2 else 1.25), P[:, 1] - b) + (fbm(P, 3.2, 320 + i, 3) - .5) * .42 * (r / .2) ** .5; hole = np.maximum(hole, ss(r + .035, r - .005, d)); c = mix(c, C(.018, .014, .012), (ss(r + .16, r, d) * .8)[:, None])
    thin = np.clip((1 - .85 * vn_) * (1 - .9 * thick) * (.55 + .55 * mott) * (1 - .6 * heal) * (.8 + .3 * fib), 0, 1); hgt = .030 * v1 + .017 * v2 + .008 * v3 + .02 * heal + .010 * fib + .012 * fbm(P, 2.6, 330) + .035 * noise(polar * np.array([2.2, .5, 1]), 1., 340) * (1 - thick); hgt = hgt.reshape(h, w); m = np.dstack([-(np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * w / (UVB[1] - UVB[0]) / 2, -(np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * h / (UVB[3] - UVB[2]) / 2, np.ones((h, w))]); m = unit(m)
    m[..., :2] = m[..., :2] * .5 + .5; m[..., 2] = thin.reshape(h, w); png(W + '/web_n.png', m); png(W + '/web_c.png', np.concatenate([c, 1 - hole[:, None]], 1).reshape(h, w, 4) ** np.array([1 / 2.2, 1 / 2.2, 1 / 2.2, 1])); print('wing done')
if stage == 'paint': paint(); sys.exit()

if stage in ('low', 'out', 'look'):
    import bpy
    from mathutils import Matrix as Mx, Vector as V, Quaternion as Q
def link(o): bpy.context.scene.collection.objects.link(o); return o
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def mesh(name, v, f, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(v, float).tolist(), [], [list(map(int, x)) for x in f]); me.update(); o = link(bpy.data.objects.new(name, me))
    if smooth: me.shade_smooth()
    return o
def coords(me): a = np.empty(len(me.vertices) * 3, F32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def preview(path, views, res=(1100, 700), engine='BLENDER_WORKBENCH', hide=()):
    sc = bpy.context.scene; sc.camera = sc.camera or link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
    for o in sc.objects: o.hide_render = o.type == 'ARMATURE' or o.name in hide
    sc.render.engine = engine; sh = sc.display.shading; sh.light = 'STUDIO'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = True; sh.color_type = 'MATERIAL'; sc.render.resolution_x, sc.render.resolution_y = res
    for i, (p, l, lens) in enumerate(views):
        c = sc.camera; c.location = p; c.rotation_euler = (V(l) - V(p)).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = lens; c.data.clip_end = 500; sc.render.filepath = f'{path}_{i}.png'; bpy.ops.render.render(write_still=True)

# ------------------------------------------------------------------ bones: from, to, girth, parent
BONES = {'body': ((0, .6, 0), (0, -.4, 0), .3, None), 'chest': ((0, .5, .02), (0, -2.6, .16), 1.0, 'body'), 'hips': ((0, .6, .02), (0, 3.2, .06), .72, 'body')}
def spine_at(y): i = np.argmin(np.abs(S[:, 0] - y)); return (0, float(S[i, 0]), float(S[i, 1]))
for i_, (a_, b_) in enumerate(zip((-2.6, -3.7, -4.7, -5.6, -6.5), (-3.7, -4.7, -5.6, -6.5, -7.3))): BONES[f'neck{i_ + 1}'] = (spine_at(a_), spine_at(b_) if b_ > -7 else tuple(HO), (.8, .55, .42, .38, .36)[i_], f'neck{i_}' if i_ else 'chest')
BONES['head'] = (tuple(HO), tuple(head(0, 2.2, 0)), .35, 'neck5'); BONES['jaw'] = (tuple(head(0, *HINGE)), tuple(head(*unjaw((0, 2.1, -.28)))), .2, 'head')
T_ = (3.2, 4.5, 5.9, 7.3, 8.8, 10.3, 11.7, 13.0)
for i_ in range(7): BONES[f'tail{i_ + 1}'] = (spine_at(T_[i_]), spine_at(T_[i_ + 1]), (.5, .4, .32, .25, .18, .12, .08)[i_], f'tail{i_}' if i_ else 'hips')
FING = [np.array(f_, float) for f_ in (((7.12, -2.45, .98), (11.3, -3.35, 1.0), (15.0, -1.75, .74)), ((7.2, -2.30, .98), (11.3, -1.50, 1.0), (14.5, 1.75, .70)), ((7.15, -2.18, .98), (9.95, .55, .97), (11.7, 4.45, .66)), ((7.02, -2.12, .98), (7.85, 1.35, .94), (7.9, 5.1, .64)))]
LEFT = {'arm': (SH, EL, .36, 'chest'), 'fore': (EL, WR, .22, 'arm'), 'hand': (WR, WR + np.array([.1, -.5, .05]), .20, 'fore'), 'thigh': (HIP, KN, .42, 'hips'), 'shin': (KN, AN, .22, 'thigh'), 'foot': (AN, FT + np.array([.03, .8, -.05]), .17, 'shin')}
for i_, f_ in enumerate(FING): LEFT[f'f{i_}a'] = (f_[0], f_[1], .09, 'hand'); LEFT[f'f{i_}b'] = (f_[1], f_[2], .07, f'f{i_}a')
for n_, (a_, b_, r_, p_) in LEFT.items():
    for s_, g_ in (('L', 1), ('R', -1)): BONES[f'{n_}.{s_}'] = (tuple(np.asarray(a_) * [g_, 1, 1]), tuple(np.asarray(b_) * [g_, 1, 1]), r_, p_ + '.' + s_ if p_ in LEFT else p_)
NAMES = list(BONES)
def nearest(P, names, pw=6):
    """How much each bone moves a point: by distance, in girths of that bone."""
    w = np.zeros((len(P), len(NAMES)))
    for n in names: a, b, r, _ = BONES[n]; a, b = np.array(a), np.array(b); e = b - a; t = np.clip(((P - a) @ e) / (e @ e), 0, 1); w[:, NAMES.index(n)] = (r / (np.linalg.norm(P - a - t[:, None] * e, axis=1) + .02)) ** pw
    return w / w.sum(1, keepdims=True)
CORE = [n for n in NAMES if '.' not in n and n not in ('body', 'jaw', 'head')]; LIMB = [n for n in NAMES if '.' in n and n[0] != 'f' or n.startswith(('fore', 'foot'))]
def one(n, k): w = np.zeros((k, len(NAMES))); w[:, NAMES.index(n)] = 1; return w
def weigh(P):
    w = nearest(P, CORE + [n for n in LIMB if n.endswith('.L')]); r = P[:, 0] < 0
    if r.any(): w[r] = nearest(P[r], CORE + [n for n in LIMB if n.endswith('.R')])
    h = headish(P); t = ss(-.32, .12, h[:, 1])[:, None] * (P[:, 1] < -6.3)[:, None]; w = w * (1 - t) + one('head', len(P)) * t
    m = jawish(h, OPEN / 2); g = np.maximum(.05, (m[:, 1] - HINGE[0]) * math.tan(OPEN / 2) * .9); j = (ss(-g, g, HINGE[1] - m[:, 2]) * ss(-.06, .46, m[:, 1] - HINGE[0]))[:, None] * t; return w * (1 - j) + one('jaw', len(P)) * j

class Mesh:
    """Points, faces, a coordinate at every corner, weights, colour: gathered bit by bit."""
    def __init__(s): s.v, s.f, s.u, s.w, s.c, s.n = [], [], [], [], [], 0
    def add(s, v, f, u, w, c=(1, 1, 1), flow=0.):
        v = np.asarray(v, float); s.v.append(v); s.f += [[i + s.n for i in x] for x in f]; s.u += u; s.w.append(np.asarray(w)); s.c.append(np.concatenate([np.broadcast_to(np.asarray(c, float), (len(v), 3)), np.broadcast_to(np.reshape(flow, (-1, 1)), (len(v), 1))], 1)); s.n += len(v)
    def make(s, name):
        v = np.concatenate(s.v); o = mesh(name, v, s.f); me = o.data; me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray([q for x in s.u for q in x], F32).ravel()); c = np.concatenate(s.c); a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([c[:, :3], np.ones((len(c), 1))], 1).astype(F32).ravel()); a = me.attributes.new('_FLOW', 'FLOAT', 'POINT'); a.data.foreach_set('value', c[:, 3].astype(F32)); groups(o, np.concatenate(s.w)); return o
def groups(o, w):
    w = w.copy(); cut = np.sort(w, axis=1)[:, -4][:, None]; w[(w < cut) | (w < .004)] = 0; w /= w.sum(1, keepdims=True)
    for k, n in enumerate(NAMES):
        i = np.nonzero(w[:, k])[0]
        if len(i):
            g = o.vertex_groups.new(name=n)
            for j in i: g.add([int(j)], float(w[j, k]), 'REPLACE')
def grid(nu, nv, wrap=False):
    f, u = [], []; m = nu if wrap else nu + 1
    for j in range(nv):
        for i in range(nu): a, b = j * m + i, j * m + (i + 1) % m; f.append([a, b, b + m, a + m]); u.append([(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)])
    return f, u
def tube(path, r, nu=8, squash=1., up=(0, 0, 1)):
    P = np.asarray(path, float); T = unit(np.gradient(P, axis=0)); N = np.zeros_like(P); n = np.asarray(up, float)
    for i in range(len(P)): n = unit(n - (n @ T[i]) * T[i]); N[i] = n
    B = np.cross(T, N); a = np.arange(nu) / nu * 2 * pi; r = np.broadcast_to(r, len(P)); v = P[:, None] + (N[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None] * squash) * r[:, None, None]; f, u = grid(nu, len(P) - 1, True); return v.reshape(-1, 3), [x[::-1] for x in f], [x[::-1] for x in u]
def flip(v): return np.asarray(v) * [-1, 1, 1]
def hash1(*k): return (math.sin(sum(v * c for v, c in zip(k, (12.9898, 78.233, 37.719)))) * 43758.5453) % 1

BONE, TIP, DARK = (.115, .092, .068), (.030, .025, .022), (.040, .034, .030)
def kit():
    """Horn, tooth, claw, spine, tongue and eye. The two sides are not the same: it has been in fights."""
    k = Mesh(); rig = lambda n, c: one(n, c)
    def horn(pts, r0, side, rings, bone, n=26, nu=10, stop=1., sq=1.):
        P = catmull(pts, n); t = np.linspace(0, 1, n); P = P[: max(4, int(n * stop))]; t = t[: len(P)]; saw = (t * rings) % 1; r = r0 * (1 - t) ** .8 * (1 + .13 * (1 - t) * (1 - saw) ** 1.6 * (rings > 0)) + .004
        if stop < 1: r[-1] *= .35
        v = np.array([head(*q) for q in P]); v, f, u = tube(v, r * HS, nu, sq); c = mix(np.array(BONE), np.array(TIP), (ss(.25, 1, t) * .85 + .15 * saw)[:, None]); c = np.repeat(c, nu, 0); w = rig(bone, len(v)); v = v if side > 0 else flip(v); k.add(v, f if side > 0 else [x[::-1] for x in f], u if side > 0 else [x[::-1] for x in u], w, c)
    for g in (1, -1):
        horn([(.30, .66, .20), (.395, .30, .345), (.42, .02, .43), (.53, -.45, .60), (.70, -1.05, .66), (.82, -1.65, .52), (.80, -2.12, .36)], .118, g, 9, 'head', 19, 8, 1. if g > 0 else .74)
        horn([(.37, .34, .02), (.47, .06, .02), (.60, -.30, .07), (.68, -.70, .20)], .075, g, 4, 'head', 8, 6, 1. if g < 0 else .6)
        horn([(.33, .28, -.30), (.43, .06, -.38), (.50, -.22, -.40)], .058, g, 0, 'head', 5, 5)
        for f, u, l in ((.98, .355, .16), (.80, .40, .21), (.60, .41, .17)): horn([(.27 + (.98 - f) * .25, f, u - .05), (.30 + (.98 - f) * .25, f - .07, u + l * .55), (.31 + (.98 - f) * .25, f - .2, u + l)], .042, g, 0, 'head', 3, 4)
        for i, (f, l) in enumerate(((1.95, .10), (1.72, .13), (1.42, .10), (1.1, .12), (.8, .14))):
            q = lambda x, a, b: unjaw((x, a, b)); horn([q(.09 + (2 - f) * .10, f, -.36), q(.10 + (2 - f) * .11, f - .05, -.43 - l * .4), q(.10 + (2 - f) * .11, f - .16, -.43 - l)], .034, g, 0, 'jaw', 3, 4)
    # teeth: set along the lip, uneven as a crocodile's
    def rim(f, up):
        x = np.linspace(.02, .42, 80); P = np.array([head(q, f, lip(f) + .035) if up else head(*unjaw((q, f, lip(f) - .045))) for q in x]); d = flesh(P); i = np.nonzero(d < 0)[0]; return x[i[-1]] if len(i) else .1
    for up in (1, 0):
        for i, f in enumerate(np.linspace(.76, 2.30, 12) if up else np.linspace(.84, 2.20, 11)):
            for g in (1, -1):
                if hash1(i, g, up) < .10: continue
                z = (.075 + .085 * abs(math.sin(i * 1.9 + up)) + .06 * (f > 1.9)) * (.9 + .3 * hash1(i, g + 3, up)); x = rim(f, up) - .030; lean = .25 * z
                pts = [(x, f, lip(f) + .05), (x + .012, f + .01, lip(f) - z * .55), (x - .006, f - lean, lip(f) - z)] if up else [unjaw(q) for q in ((x, f, lip(f) - .06), (x + .016, f + .01, lip(f) + z * .5), (x + .002, f - lean, lip(f) + z * .92))]
                P = np.array([head(*q) for q in catmull(pts, 3)]); v, fc, u = tube(P, np.array([.032, .025, .002]) * (1 + z * 2.4) * HS, 4, .8); c = np.repeat(mix(np.array((.10, .062, .034)), np.array((.33, .27, .19)), np.linspace(0, 1, 3)[:, None]), 4, 0); v = v if g > 0 else flip(v); fl = lambda X: X if g > 0 else [x[::-1] for x in X]; k.add(v, fl(fc), fl(u), rig('head' if up else 'jaw', len(v)), c)
    t = np.linspace(0, 1, 7); P = np.array([head(*unjaw((0, .55 + 1.45 * q, -.265 + .055 * math.sin(q * 3.0) + .03 * q))) for q in t]); v, f, u = tube(P, (.085 * (1 - t ** 3 * .75)) * HS, 6, 1.25); v[:, 2] = np.where(np.arange(len(v)) % 6 == 0, v[:, 2] - .035 * np.sin(np.repeat(t, 6) * pi), v[:, 2]); k.add(v, f, u, rig('jaw', len(v)), (.115, .022, .018))
    for g in (1, -1):  # an eye with a slit
        a = np.linspace(.001, pi * .60, 7); q = np.arange(14) / 14 * 2 * pi; ctr = head(EYE[0] - .012, EYE[1], EYE[2]); X = unit(np.array([.93, -.36, .06])); Y = unit(np.cross((0, 0, 1), X)); Z = np.cross(X, Y); v = np.array([ctr + .121 * HS * (X * math.cos(i) + (Y * math.cos(j) + Z * math.sin(j)) * math.sin(i)) for i in a for j in q]); f, u = grid(14, 6, True); c = []
        for i in a:
            for j in q: y, z = math.sin(i) * math.cos(j), math.sin(i) * math.sin(j); r = math.hypot(y, z); c.append((.004, .003, .002) if abs(y) < .13 * (1 - min(1, (z / .56) ** 2)) + .0 and r < .6 else (.95, .36, .035) if r < .30 else (.62, .16, .012) if r < .58 else (.03, .014, .010))
        k.add(v if g > 0 else flip(v), f if g > 0 else [x[::-1] for x in f], [[(9, 9)] * 4 for _ in u], rig('head', len(v)), c)
    # claws
    for g in (1, -1):
        for t_ in TOES:
            a, b = t_[1], t_[2]; e = unit(b - a); back = t_ is TOES[3]; dn = np.array([0, 0, -1.]) if not back else np.array([0, 1., 0]); P = catmull([b - e * .04, b + e * .17 + dn * -.02, b + e * .33 + dn * .09, b + e * .40 + dn * .25], 5); v, f, u = tube(P, np.linspace(1, .03, 5) ** .8 * .070, 4, .75); c = np.repeat(mix(np.array(BONE) * .6, np.array(TIP), np.linspace(0, 1, 5)[:, None]), 4, 0); v = v if g > 0 else flip(v); k.add(v, f if g > 0 else [x[::-1] for x in f], u if g > 0 else [x[::-1] for x in u], rig('foot.' + 'LR'[g < 0], len(v)), c)
        b = WR + np.array([.12, -.58, .05]); P = catmull([b + [0, .05, 0], b + [.05, -.20, .06], b + [.10, -.42, .0], b + [.12, -.55, -.18]], 5); v, f, u = tube(P, np.linspace(1, .03, 5) ** .8 * .080, 4, .75); v = v if g > 0 else flip(v); k.add(v, f if g > 0 else [x[::-1] for x in f], u if g > 0 else [x[::-1] for x in u], rig('hand.' + 'LR'[g < 0], len(v)), np.repeat(mix(np.array(BONE) * .6, np.array(TIP), np.linspace(0, 1, 5)[:, None]), 4, 0))
    # spines down the back: keeled plates of horn, leaning to the tail, none the same as the next
    def plate(p, n, t, side, h, l, wd, tone):
        p, n, t = map(np.asarray, (p, n, t)); b = np.cross(n, t); base = [p - t * l * .55 - n * .05, p + b * wd - n * .04, p + t * l * .75 - n * .05, p - b * wd - n * .04]; top = p + n * h + t * (l * .25 + h * .72); mid_ = p + n * h * .62 - t * l * .08; v = np.array(base + [mid_, top]); f = [[0, 1, 4], [1, 5, 4], [1, 2, 5], [2, 3, 5], [3, 4, 5], [3, 0, 4]]
        u = [[(i / 4 + q[0] * .1, q[1]) for q in ((0, 0), (1, 0), (.5, .8))] for i in range(6)]; c = np.array([DARK] * 4 + [mix(np.array(DARK), np.array(BONE), .55), BONE]) * tone; k.add(v, f, u, np.repeat(weigh(np.array([p])), 6, 0), c)
    s = .55; i = 0
    while s < LEN[-1] - 1.0:
        j = np.interp(s, LEN, np.arange(len(S))); y, z, rx, rt, _ = [np.interp(j, np.arange(len(S)), S[:, q]) for q in range(5)]; n, t = [np.array([0, *[np.interp(j, np.arange(len(S)), X[:, q]) for q in (0, 1)]]) for X in (NRM, TAN)]; e = hash1(i, 5)
        h = (.40 * ss(.2, 1.6, s) * ss(5.6, 3.2, s) + .15 + .13 * ss(8.0, 11.5, s) * ss(19, 13.5, s)) * (.78 + .5 * e) * (.4 if e < .09 else 1) * (1 - .55 * ss(14, 20, s)); l = .27 + h * .62
        q = np.array([[0, y, z]]) + n[None] * rt * np.linspace(.7, 1.6, 40)[:, None]; dd = flesh(q); q = q[np.argmin(np.abs(dd))]; plate(q, n, t, 0, h, l, .06 + h * .14, .8 + .4 * hash1(i, 8))
        if i % 2 == 0 and rx > .14:
            for g in (1, -1):
                for a, m in ((.52, .42), (.98, .28)) if rx > .5 or s < 4.5 else ((.62, .4),):
                    if hash1(i, g, a) < .12: continue
                    a = a + (hash1(i, g, 2 + a) - .5) * .12; dirn = np.array([math.sin(a), 0, 0]) + n * math.cos(a); o_ = np.array([0, y, z]) + t * (hash1(i, g, 7) - .5) * .16; R_ = np.linspace(.2, 1.7, 90)[:, None] * max(rx, rt); q = o_ + dirn * R_; dd = flesh(q); ix = np.nonzero(dd > 0)[0]; q = q[ix[0]] if len(ix) else q[-1]; dirn = dirn * [g, 1, 1]; q = q * [g, 1, 1]; plate(q, dirn, t, g, h * m * .8 + .04, l * 1.35, .075 + h * .09, .75 + .4 * hash1(i, g, 9))
        s += l * 1.02 + .05; i += 1
    return k.make('kit')

UVB = (.2, 15.2, -3.7, 5.4)  # the wing seen from above, as laid on its picture
def coons(front, back, left, right, nu, nv, fw, bw, lw, rw, k, sail=1., extra=None):
    t, s = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); t, s = t.ravel(), s.ravel(); A_, B_, C_, D_ = front(t), back(t), left(s), right(s); f0, f1, b0, b1 = front(np.array([0.])), front(np.array([1.])), back(np.array([0.])), back(np.array([1.])); T, S_ = t[:, None], s[:, None]
    P = (1 - S_) * A_ + S_ * B_ + (1 - T) * C_ + T * D_ - ((1 - S_) * (1 - T) * f0 + (1 - S_) * T * f1 + S_ * (1 - T) * b0 + S_ * T * b1); e = .015; wa, wl, wr = (1 / (s + e) ** 1.6) * (fw is not None), 1 / (t + e) ** 1.6, 1 / (1 - t + e) ** 1.6; z = wa + wl + wr; w = ((wa / z)[:, None] * fw(t) if fw is not None else 0) + (wl / z)[:, None] * lw(s) + (wr / z)[:, None] * rw(s); w = w / w.sum(1, keepdims=True)
    fl = np.clip(4 * t * (1 - t), 0, 1) * (ss(0, .35, s) if fw is not None else ss(0, .5, s)) * sail; P[:, 2] += fl * .13; f, _ = grid(nu, nv); uv = np.stack([(P[:, 0] - UVB[0]) / (UVB[1] - UVB[0]), (P[:, 1] - UVB[2]) / (UVB[3] - UVB[2])], 1); return P, f, [[tuple(uv[i]) for i in x] for x in f], w, fl
def wings():
    m = Mesh(); bon = lambda *a: [n + '.L' for n in a]; fp = [catmull(f, 60) for f in FING]; run = lambda P: (lambda t: np.stack([np.interp(t, np.linspace(0, 1, len(P)), P[:, i]) for i in range(3)], 1)); arm = catmull([SH, L(SH, EL, .5, (0, .12, .03)), EL + [0, .16, 0], L(EL, WR, .5, (0, .10, 0)), FING[3][0]], 60)
    flank = catmull([(.80, -1.45, .45), (1.02, -.6, .30), (.84, .8, .22), (.72, 2.2, .20), (.50, 3.6, .10), (.36, 5.0, .02)], 60)
    def edge(a, b, pull, seed, ctr=WR):
        def fn(t):
            t = np.asarray(t); P = a + (b - a) * t[:, None]; q = 4 * t * (1 - t); rag = np.array([hash1(int(x * 40), seed) for x in t]) * (t > .02) * (t < .98); return P + unit(ctr - P) * (pull * q ** .75 + .16 * rag * q)[:, None]
        return fn
    for g in (1, -1):
        M = Mesh() if g < 0 else m; parts = []
        fw = lambda i: (lambda s: nearest(run(fp[i])(s), bon(f'f{i}a', f'f{i}b'), 5))
        for i in range(3): a, b = i, i + 1; parts.append(coons(run(np.repeat(FING[i][:1], 2, 0) * .5 + FING[i + 1][:1] * .5), edge(fp[a][-1], fp[b][-1], (1.55, 1.75, 1.5)[i], i + 3 * (g < 0)), run(fp[a]), run(fp[b]), 7, 9, None, None, fw(a), fw(b), None))
        parts.append(coons(run(arm), edge(flank[-1], fp[3][-1], 1.9, 9 + (g < 0), np.array([4., -1, .5])), run(flank), run(fp[3]), 13, 10, lambda t: nearest(run(arm)(t), bon('arm', 'fore', 'hand'), 5), None, lambda s: nearest(run(flank)(s), ['chest', 'hips', 'tail1', 'tail2'], 5), fw(3), None))
        lead = catmull([(.62, -3.2, .42), (2.0, -2.45, .60), (4.0, -2.05, .85), (5.8, -2.55, .95), WR + [.05, -.42, .02]], 40); arm2 = catmull([SH + [-.1, -.1, 0], EL, WR], 40); parts.append(coons(run(arm2), run(lead), run(np.array([SH + [-.1, -.1, 0], lead[0]])), run(np.array([WR, lead[-1]])), 8, 3, lambda t: nearest(run(arm2)(t), bon('arm', 'fore', 'hand'), 5), None, lambda s: nearest(run(np.array([SH, lead[0]]))(s), ['chest', 'neck1'], 5), lambda s: one('hand.L', len(s)), None, .5))
        for P, f, u, w, fl in parts:
            if g < 0: P = flip(P); f = [x[::-1] for x in f]; u = [x[::-1] for x in u]; w = mirror(w)
            m.add(P, f, u, w, (1, 1, 1), fl)
    # the fin at the tail's end: two torn lobes on rays
    for up, H, rows in ((1, .95, 3), (-1, .66, 3)):
        s, h = np.meshgrid(np.linspace(0, 1, 11), np.linspace(0, 1, rows)); s, h = s.ravel(), h.ravel(); y = 9.9 + s * 3.2; z = np.interp(y, S[:, 0], S[:, 1]); prof = H * np.sin(np.clip(s * 1.04, 0, 1) * pi) ** .7 * (1 - .22 * np.abs(np.sin(s * 5 * pi))) * (.86 + .2 * np.array([hash1(int(x * 16), up) for x in s])); P = np.stack([np.zeros_like(s), y + h * .85 * (.4 + s), z + up * h * prof], 1); f, _ = grid(10, rows - 1); uv = np.stack([.28 + s * .13, .34 + h * .20], 1); m.add(P, f, [[tuple(uv[i]) for i in x] for x in f], weigh(np.stack([np.zeros_like(s), y, z], 1)), (.8, .7, .66), h * .6)
    return m.make('wings')
def mirror(w):
    o = w.copy()
    for k, n in enumerate(NAMES):
        if n.endswith('.L'): j = NAMES.index(n[:-1] + 'R'); o[:, j], o[:, k] = w[:, k], w[:, j]
    return o
def low():
    import bmesh; bpy.ops.wm.read_factory_settings(use_empty=True); z = np.load(W + '/shape.npz'); parts = []
    hf = lambda v: headish(v)[:, 1]
    for name, v, q, keep, tris in (('b', z['v'], z['q'], lambda v: (hf(v) < -.06) | (v[:, 1] > -5.8), 3700), ('h', z['hv'], z['hq'], lambda v: (hf(v) > -.14) & (v[:, 1] < -5.8), 2900)):
        k = keep(v); f = q[k[q].all(1)]; o = mesh(name, v, f); active(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.delete_loose(); bpy.ops.object.mode_set(mode='OBJECT')
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / (2 * len(o.data.polygons)); d.use_symmetry = True; d.symmetry_axis = 'X'; bpy.ops.object.modifier_apply(modifier='d')
        b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-4, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
        for x in b.verts:
            if x.co.x < .004: x.co.x = 0
        bmesh.ops.dissolve_degenerate(b, dist=1e-4, edges=b.edges[:]); bmesh.ops.triangulate(b, faces=b.faces[:]); b.to_mesh(o.data); b.free(); parts.append(o); print(name, len(o.data.polygons))
    fm = Mesh()  # the fingers wear the same hide
    for i, f in enumerate(FING): P = catmull(f, 9); t = np.linspace(0, 1, 9); r = (.092, .078, .070, .070)[i] * (1 - t * .82) * (1 + .55 * np.exp(-((t - .5) / .06) ** 2)) + .004; v, fc, u = tube(P, r, 4, .85); fm.add(v, fc, u, np.repeat(np.concatenate([one(f'f{i}a.L', 4), (one(f'f{i}a.L', 1) + one(f'f{i}b.L', 1)) / 2, one(f'f{i}b.L', 4)]), 4, 0))
    fo = fm.make('fingers'); fw = np.concatenate(fm.w)
    for o in parts: o.data.uv_layers.new(name='UVMap')
    fo.data.color_attributes.remove(fo.data.color_attributes[0]); nf = len(fo.data.vertices); nb = [len(o.data.vertices) for o in parts]
    bpy.ops.object.select_all(action='DESELECT')
    for o in (*parts, fo): o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); o = parts[0]; o.vertex_groups.clear(); me = o.data
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=.0035, area_weight=.4, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    # a strip twenty metres long packs badly: cut it in lengths first
    uv = np.empty(len(me.loops) * 2, F32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    for p in me.polygons: c = p.center; uv[list(p.loop_indices)] += (10 * round((c.y + 12) / 1.7) + 300 * round(max(c.x - 1.6, 0) / 1.6), 0)
    me.uv_layers[0].data.foreach_set('uv', uv.ravel()); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT'); me.uv_layers[0].data.foreach_get('uv', q_ := np.empty(len(me.loops) * 2, F32)); q_ = q_.reshape(-1, 2)
    for p in me.polygons:
        if p.center.y < 1.7 * 3.5 - 12: q_[list(p.loop_indices)] = q_[list(p.loop_indices)] * 1.55 - (900, 0)  # the face is looked at hardest
    me.uv_layers[0].data.foreach_set('uv', q_.ravel()); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.004, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    # both halves, one skin
    v = coords(me); F = [list(p.vertices) for p in me.polygons]; uv = np.empty(len(me.loops) * 2, F32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); U = [[tuple(uv[i]) for i in p.loop_indices] for p in me.polygons]; w = weigh(v); w[-nf:] = fw; part = np.zeros(len(v)); part[-nf:] = 1
    seam = np.abs(v[:, 0]) < 1e-5; ids = np.where(seam, np.arange(len(v)), np.arange(len(v)) + len(v)); used = np.concatenate([np.ones(len(v), bool), ~seam]); re = np.cumsum(used) - 1; V2 = np.concatenate([v, flip(v)])[used]; W2 = np.concatenate([w, mirror(w)])[used]; W2[re[np.nonzero(seam)[0]]] = (w[seam] + mirror(w[seam])) / 2; F2 = F + [[int(re[ids[i]]) for i in x[::-1]] for x in F]; bpy.data.objects.remove(o)
    k = mesh('skin', V2, F2); k.data.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray([q for x in U + [y[::-1] for y in U] for q in x], F32).ravel()); groups(k, W2); n = np.empty(len(k.data.vertices) * 3, F32); k.data.vertices.foreach_get('normal', n); n = n.reshape(-1, 3)[: len(v)]
    np.savez(W + '/low.npz', v=v, f=np.array(F), uv=np.array(U), n=n, part=part)
    a, b = kit(), wings(); tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons); print('tris skin', tri(k), 'kit', tri(a), 'wings', tri(b), 'uv use', round(sum(abs(np.cross(np.append(np.subtract(t[1], t[0]), 0), np.append(np.subtract(t[2], t[0]), 0))[2]) / 2 for t in U), 2)); bpy.ops.wm.save_as_mainfile(filepath=W + '/low.blend')
if stage == 'low': low(); sys.exit()

# ------------------------------------------------------------------ how it moves. Every turn is given in the beast's own axes at rest, for the left side; the right is its mirror
FPS = 24; raise_, back_, nose_ = (lambda a: rot(1, -a)), (lambda a: rot(2, a)), (lambda a: rot(0, -a)); FLIP = np.diag([-1., 1, 1]); SHUT = math.degrees(OPEN) - 1.2
def wing(T, side, lift=0, fore=0, hand=0, tips=0, fold=0, pron=0, sweep=0, spread=0):
    """lift, fore, hand, tips: degrees up at each joint. fold: 0 open, 1 shut. pron: leading edge down."""
    r = {'arm': back_(38 * fold + sweep) @ raise_(lift) @ rot(0, pron), 'fore': raise_(fore) @ back_(-92 * fold) @ rot(0, pron * .4), 'hand': raise_(hand) @ back_(128 * fold) @ rot(0, pron * .5)}
    for i in range(4): r[f'f{i}a'] = raise_(tips * .5) @ back_((3, -13, -31, -52)[i] * min(1, fold * 1.05) + spread * (1.5 - i) * -2); r[f'f{i}b'] = raise_(tips) @ back_((4, 2, -2, -5)[i] * fold)
    for k, m in r.items(): T[f'{k}.{side}'] = m if side == 'L' else FLIP @ m @ FLIP
def rest(T): T['jaw'] = nose_(SHUT); T.setdefault('at', np.zeros(3)); return T
def neck(T, a, b=0, c=0, yaw=0):
    """a: the low neck, b: the high neck, c: the head. Nose up is positive."""
    for n, v in (('neck1', a * .5), ('neck2', a * .5), ('neck3', (a + b) * .15), ('neck4', b * .5), ('neck5', b * .5), ('head', c)): T[n] = back_(yaw * (.24 if n != 'head' else .1)) @ nose_(v)
def tail(T, f, yaw=0):
    for i in range(7): T[f'tail{i + 1}'] = back_(yaw * (.6 + .12 * i)) @ nose_(-f(i))
def legs(T, a=0, b=0, c=0, side=None):
    for s_ in 'LR':
        k = 1 if s_ == 'L' else -1; m = {'thigh': rot(0, a + (side or 0) * k), 'shin': rot(0, b), 'foot': rot(0, c)}
        for n, r in m.items(): T[f'{n}.{s_}'] = r if k > 0 else FLIP @ r @ FLIP
def flap(u):
    T = rest({}); p = 2 * pi * u; p = p - .22 * math.sin(p); c, s_ = math.cos(p), math.sin(p); up = max(0, -s_) ** 1.25; dn = max(0, s_); swing = lambda lag: math.cos(p - lag)
    for g in 'LR': wing(T, g, 7 + 30 * c, 9 * swing(.55) + 5 * dn - 6 * up, 15 * dn - 30 * up, 11 * dn - 15 * up, .40 * up, 11 * s_, -5 * dn, 1.4 * dn - 1 * up)
    z = -.48 * math.cos(p - .42); T['at'] = np.array([0, .10 * math.sin(p - .3), z]); T['body'] = nose_(3.2 * math.sin(p - .15)); T['chest'] = nose_(1.6 * math.sin(p + .2)); q = -z / 4.1 * 57.3; neck(T, q - 1.6 * math.sin(p - .1), -q * .9, -1.2 * math.sin(p)); tail(T, lambda i: 2.4 * math.sin(p - .9 - i * .55) * (.6 + .1 * i)); legs(T, 3 * math.sin(p - .9), -4 * math.sin(p - 1.2), 4 * math.sin(p - 1.6)); return T
def glide(u):
    T = rest({}); a = 2 * pi * u; w = lambda k, o=0: math.sin(k * a + o)
    for g, o in (('L', 0), ('R', 2.1)): wing(T, g, 9 + 1.6 * w(1, o) + .8 * w(3, o), 2 + 1.2 * w(2, o), -5 + 2 * w(2, o + .6), 6 + 1.6 * w(3, o + 1), .06 + .025 * w(1, o + 1.3), 1.5 + 2.2 * w(2, o + .3) + 1 * w(3, o), 2, .5)
    T['at'] = np.array([0, 0, .10 * w(1)]); T['body'] = nose_(1.2 * w(1, .5)); T['chest'] = np.eye(3); neck(T, -3 + 1.5 * w(1, 1), 2 + 1.2 * w(2, .4), -2 + 1.5 * w(1, 2), 5 * w(1, .8)); tail(T, lambda i: 1.3 * w(1, -i * .5), 1.6 * w(1, 2.4)); legs(T, 2 + 1.4 * w(1, 2), -2 * w(1), 5 * w(2, 1), 1.5 * w(1)); return T
def bank(u):
    T = rest({}); a = 2 * pi * u; w = lambda k, o=0: math.sin(k * a + o)
    wing(T, 'L', 3 + 1.4 * w(1), -2 + w(2), -13 + 2 * w(2, .6), 4 + 1.4 * w(3), .17 + .03 * w(1, 1), -5 + 1.8 * w(2), 6, -.5); wing(T, 'R', 13 + 1.6 * w(1, .8), 5 + w(2, 1), 2 + 2 * w(2, 1.6), 10 + 1.6 * w(3, 1), .0, 5 + 1.8 * w(2, 1), -3, 1.6)
    T['at'] = np.array([0, 0, .06 * w(1)]); T['body'] = nose_(2 + .8 * w(1)); T['chest'] = back_(2); neck(T, 5 + 1.2 * w(1), -2, -4 + w(2), 26 + 3 * w(1, .6)); tail(T, lambda i: 1.0 * w(1, -i * .5) - 1, -4.6 + w(1, 1)); legs(T, 4 + w(1), -3, 6 * w(2), 5); return T
def fire(u):
    """Drawn back, held a breath, then thrown: 5 seconds."""
    t = u * 5.0; T = {}; back = ss(0, .95, t) * ss(1.45, 1.12, t); out_ = ss(1.12, 1.45, t) * ss(4.7, 3.5, t); sh = out_ * (.5 * math.sin(t * 31) + .35 * math.sin(t * 47 + 1)); sway = out_ * math.sin((t - 1.4) * 1.75)
    neck(T, 20 * back - 12 * out_ + sh * .3, -30 * back + 11 * out_ + sh * .3, 9 * back + 5 * out_, 13 * sway); T['jaw'] = nose_(-7 * back * ss(.5, .95, t) - 25 * out_ * (1 + .03 * sh)); T['at'] = np.zeros(3); T['chest'] = nose_(2.5 * back - 2 * out_); return T
CLIPS = dict(flap=(flap, 2.75, True), glide=(glide, 7.0, True), bank=(bank, 5.0, True), fire=(fire, 5.0, False))
def body_at(T, G=None):
    """Where every bone goes: its parent's place, then its own turn about its own joint."""
    G = {}
    for n in NAMES: a, _, _, p = BONES[n]; j = np.array(a); M = np.eye(4); R = T.get(n, np.eye(3)); M[:3, :3] = R; M[:3, 3] = j - R @ j + (T['at'] if p is None else 0); G[n] = G[p] @ M if p else M
    return G
def textured(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Metallic'].default_value = 0
    def tex(p, srgb=False): i = bpy.data.images.load(f'{W}/{p}.png', check_existing=True); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; x = nt.nodes.new('ShaderNodeTexImage'); x.image = i; return x
    if name == 'horn': a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .5; return m
    c = tex(name + '_c', True); nt.links.new(c.outputs[0], b.inputs['Base Color']); nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex(name + '_n').outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], b.inputs['Normal'])
    if name == 'web': nt.links.new(c.outputs[1], b.inputs['Alpha']); b.inputs['Roughness'].default_value = .62; m.use_backface_culling = False; return m
    m.use_backface_culling = True; s_ = nt.nodes.new('ShaderNodeSeparateColor'); r = tex(name + '_r'); nt.links.new(r.outputs[0], s_.inputs[0]); nt.links.new(s_.outputs[1], b.inputs['Roughness']); g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); q = nt.nodes.new('ShaderNodeGroup'); q.node_tree = g; nt.links.new(s_.outputs[0], q.inputs[0]); nt.links.new(s_.outputs[2], b.inputs['Metallic']); return m
def out(path):
    bpy.ops.wm.open_mainfile(filepath=W + '/low.blend'); sc = bpy.context.scene; O = bpy.data.objects; ar = link(O.new('drake', bpy.data.armatures.new('drake'))); active(ar); bpy.ops.object.mode_set(mode='EDIT')
    for n, (a, b, _, p) in BONES.items(): e = ar.data.edit_bones.new(n); e.head, e.tail = a, b; e.parent = ar.data.edit_bones[p] if p else None
    bpy.ops.object.mode_set(mode='OBJECT'); R = {n: ar.data.bones[n].matrix_local.copy() for n in NAMES}; sc.render.fps = FPS; ar.animation_data_create()
    for name, (fn, secs, loop) in CLIPS.items():
        act = bpy.data.actions.new(name); ar.animation_data.action = act; n_ = round(secs * FPS); last = {}; keys = [n for n in NAMES if loop or n.startswith(('neck', 'head', 'jaw', 'chest'))]
        for f in range(n_ + 1):
            G = body_at(fn(f / n_))
            for n in keys:
                p = BONES[n][3]; b = ar.pose.bones[n]; b.rotation_mode = 'QUATERNION'; M = Mx(G[n].tolist()) @ R[n]; b.matrix_basis = R[n].inverted() @ M if not p else (R[p].inverted() @ R[n]).inverted() @ ((Mx(G[p].tolist()) @ R[p]).inverted() @ M)
                if n in last and b.rotation_quaternion.dot(last[n]) < 0: b.rotation_quaternion = -b.rotation_quaternion
                last[n] = b.rotation_quaternion.copy(); b.keyframe_insert('rotation_quaternion', frame=f)
                if not p: b.keyframe_insert('location', frame=f)
        tr = ar.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, 0, act); ar.animation_data.action = None
    for o, m in (('skin', 'hide'), ('kit', 'horn'), ('wings', 'web')): o = O[o]; o.data.materials.clear(); o.data.materials.append(textured(m)); o.parent = ar; o.modifiers.new('a', 'ARMATURE').object = ar
    sc.frame_start, sc.frame_end = 0, 168; bpy.ops.wm.save_as_mainfile(filepath=W + '/out.blend'); bpy.ops.object.select_all(action='DESELECT')
    for o in (ar, O['skin'], O['kit'], O['wings']): o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animation_mode='NLA_TRACKS', export_attributes=True, export_yup=True, export_def_bones=False, export_optimize_animation_size=False, export_tangents=False, export_vertex_color='MATERIAL'); print('OUT', os.path.getsize(path) // 1024, 'KB')
if stage == 'out': out(A[2]); sys.exit()
def film(clip, frames, views):
    """The clip in daylight, frame by frame, to judge weight and joints."""
    ar = bpy.data.objects['drake']
    for t in ar.animation_data.nla_tracks: t.mute = t.name != clip
    for i, f in enumerate(frames): bpy.context.scene.frame_set(f); preview(f'{W}/film{i:02d}', views, (700, 420))
if stage == 'look':
    name, views = A[2], eval(A[3])
    if name == 'shape': bpy.ops.wm.read_factory_settings(use_empty=True); z = np.load(W + '/shape.npz'); mesh('b', z['v'], z['q']); mesh('h', z['hv'], z['hq'])
    else: bpy.ops.wm.open_mainfile(filepath=f'{W}/{name}.blend')
    if len(A) > 5: film(A[5], eval(A[6]), views); sys.exit()
    preview(f'{W}/{name}', views, hide=eval(A[4]) if len(A) > 4 else ()); sys.exit()
