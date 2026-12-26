"""What stands up in the storm: a hunched thing as tall as a hill, whale and crocodile and deep-sea fish, with a reef on its shoulders. Grown from a distance field.
  W=<work dir>; PYB=<Blender>/Contents/Resources/5.3/python/bin/python3.13; BL="<Blender>/Contents/MacOS/Blender -b --factory-startup -P tools/titan.py --"
    $PYB tools/titan.py shape W      trunk, limbs, skull and reef as a field, meshed fine (no Blender needed)
    $PYB tools/titan.py see W NAME   what that looks like, from four sides
    $BL  low W                       a light mesh of it, unwrapped
    $PYB tools/titan.py paint W      hide, crust, folds, shade and colour, point by point
    $PYB tools/titan.py out W        teeth, eyes, coral, weights, bones: W/titan.glb; then node tools/optimize.mjs W titan
  Ten metres to the unit while it is made. z up, it faces -y, the sea comes to z = 0. Leaves in metres, y up, facing +z."""
import sys, math, struct, json, time, numpy as np
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]; stage, W = A[0], A[1]
pi, F32 = math.pi, np.float32; T0 = time.time(); say = lambda *a: print(*a, round(time.time() - T0, 1), flush=True)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def cone(p, a, b, r, s): a, b = np.asarray(a, F32), np.asarray(b, F32); e = b - a; t = np.clip(((p - a) @ e) / (e @ e), 0, 1); return np.linalg.norm(p - a - t[:, None] * e, axis=1) - (r + (s - r) * t)
def egg(p, c, r, R=None):
    v = p - np.asarray(c, F32); v = v @ np.asarray(R, F32) if R is not None else v; r = np.asarray(r, F32); k = np.linalg.norm(v / r, axis=1); g = np.linalg.norm(v / (r * r), axis=1); return k * (k - 1) / np.maximum(g, 1e-6)
def rot(ax, deg): a = math.radians(deg); c, s = math.cos(a), math.sin(a); i, j = [(1, 2), (2, 0), (0, 1)][ax]; M = np.eye(3); M[i, i] = M[j, j] = c; M[i, j] = -s; M[j, i] = s; return M
def catmull(P, n):
    P = np.asarray(P, float); t = np.linspace(0, len(P) - 1 - 1e-6, n); i = t.astype(int); f = (t - i)[:, None]; g = lambda k: P[np.clip(i + k, 0, len(P) - 1)]
    a, b, c, d = g(-1), g(0), g(1), g(2); return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
def rnd(i, k=0): i = i.astype(np.int64); h = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1440662683 + k * 1274126177) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return ((h ^ (h >> 16)) & 0xffffff).astype(F32) / 16777216
def noise(P, f, k=0):
    q = P * f; i = np.floor(q); t = (q - i).astype(F32); t = t * t * (3 - 2 * t); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + rnd(i + (a, b, c), k) * (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
    return o
def fbm(P, f, k=0, o=4): return sum(noise(P, f * 2.03 ** i, k + i) * .5 ** (i + 1) for i in range(o)) / (1 - .5 ** o)
def cells(P, size, k=0):
    q = (P / size).astype(F32); i = np.floor(q); a = np.full(len(q), 9., F32); b = a.copy(); idn = np.zeros(len(q), F32); to = np.zeros_like(q)
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                c = i + (x, y, z); g = c + .5 + .62 * (np.stack([rnd(c, k), rnd(c, k + 1), rnd(c, k + 2)], 1) - .5); v = q - g; d = (v * v).sum(1); m = d < a; b = np.where(m, a, np.minimum(b, d)); a = np.where(m, d, a); idn = np.where(m, rnd(c, k + 3), idn); to[m] = v[m]
    return np.sqrt(b) - np.sqrt(a), idn, to
def seg(P, a, b): a, b = np.asarray(a), np.asarray(b); e = b - a; t = np.clip(((P - a) @ e) / (e @ e), 0, 1); return np.linalg.norm(P - a - t[:, None] * e, axis=1), t
def chunks(fn, P, n=400000): return np.concatenate([fn(P[i:i + n]) for i in range(0, len(P), n)])
def h1(*k): return (math.sin(sum(v * c for v, c in zip(k, (12.9898, 78.233, 37.719)))) * 43758.5453) % 1
L = lambda a, b, t, off=(0, 0, 0): np.asarray(a, float) + (np.asarray(b, float) - a) * t + np.asarray(off, float)

# ------------------------------------------------------------------ the head's own frame: x, forward from the nape, up. Hung low, in front of the shoulders
HS = 2.55; HO = np.array([0, -2.75, 6.75]); HP = math.radians(27); HF = np.array([0, -math.cos(HP), -math.sin(HP)]); HU = np.array([0, -math.sin(HP), math.cos(HP)])
def head(x, f, u): return np.array([x * HS, 0, 0]) + HO + HF * f * HS + HU * u * HS
def headish(P): v = (P - HO) / HS; return np.stack([np.abs(P[:, 0]) / HS, v @ HF, v @ HU], 1).astype(F32)
HINGE, OPEN = (.30, -.30), math.radians(9)  # it is made with its mouth a little open
def jawish(h, a=OPEN): c, s = math.cos(a), math.sin(a); f, u = h[:, 1] - HINGE[0], h[:, 2] - HINGE[1]; return np.stack([h[:, 0], f * c - u * s + HINGE[0], f * s + u * c + HINGE[1]], 1).astype(F32)
def unjaw(p, a=OPEN): c, s = math.cos(a), math.sin(a); f, u = p[1] - HINGE[0], p[2] - HINGE[1]; return (p[0], f * c + u * s + HINGE[0], -f * s + u * c + HINGE[1])
def lip(f): return -.10 - .24 * ss(1.35, .35, f) + .045 * np.sin(f * 6.1 + .9) + .02 * np.sin(f * 13.) - .07 * ss(1.95, 2.35, f)  # long, turned down at the corners, hooked in front
EYE = (.60, .84, .13)
def skull(P):
    h = headish(P); f, u = h[:, 1], h[:, 2]; j = jawish(h)
    d = egg(h, (0, .25, .10), (.74, .80, .50)); add = lambda x, k: smin(d, x, k)
    d = add(egg(h, (.55, .28, -.16), (.28, .56, .42)), .18)                                  # what shuts a jaw like that
    box = lambda c, r, k: (lambda q: np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - k)(np.abs(h - np.asarray(c, F32)) - np.asarray(r, F32) + k)
    w = np.interp(f, (.2, .9, 1.5, 2.0, 2.4), (.66, .56, .43, .385, .33)).astype(F32); top = np.interp(f, (.2, .8, 1.3, 1.75, 2.1, 2.42), (.66, .66, .58, .50, .40, .10)).astype(F32); bot = lip(f) - .12
    q = np.stack([h[:, 0] - w, u - top + .62 * h[:, 0] ** 2 / w, bot - u, f - 2.34 + .5 * h[:, 0] ** 2 + .10 * np.maximum(u, 0), .1 - f], 1); r = .22; q = q + r; d = add(np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r, .22)   # a long square muzzle, higher than it needs to be
    for x_, a, u_, r_ in ((0, 2.22, .30, .13), (.16, 2.05, .40, .11), (-.0, 1.80, .50, .12), (.25, 1.62, .42, .10), (.30, 1.25, .46, .12), (0, 1.38, .585, .10), (.12, .95, .65, .11), (.40, .86, .44, .12)): d = add(egg(h, (x_, a, u_ - .03), (r_ * 1.15, r_ * 1.35, r_ * .80)), .11)  # callosities, like islands
    d = add(cone(h, (.36, 1.62, .10), (.50, 1.10, .22), .06, .13), .08); d = add(cone(h, (.50, 1.10, .22), (.68, .62, .30), .13, .19), .10); d = add(cone(h, (.68, .62, .30), (.80, -.02, .28), .18, .12), .14)  # a brow like a ledge
    d = add(cone(h, (.42, 1.30, -.06), (.72, .42, -.06), .07, .15), .09); d = add(cone(h, (.42, 1.42, -.10), (.33, 2.15, -.08), .07, .07), .06)
    d = smax(d, -egg(h, (.55, 1.32, .10), (.13, .30, .07)), .12); d = smax(d, -egg(h, (.80, .80, .12), (.19, .22, .11)), .08)
    e = h - np.asarray(EYE, F32); r = np.linalg.norm(e, axis=1); d = smin(d, np.maximum(r - .115, .02 - e @ np.array([-.2, .1, .97], F32)), .04)  # a heavy lid
    d = smax(d, -cone(h, (.0, 1.02, .70), (.06, .80, .74), .05, .06), .05)
    d = smax(d, -np.maximum(np.maximum(u - lip(f), .34 - f), lip(f) - .5 - u), .05); d = smax(d, -egg(h, (0, 1.30, -.20), (.31, 1.0, .19)), .06)
    # the jaw is the heavier half, and reaches past the nose
    q = cone(j, (.52, .20, -.46), (.42, 1.35, -.50), .21, .21); q = smin(q, cone(j, (.42, 1.35, -.49), (.24, 2.32, -.38), .21, .18), .12); q = smin(q, egg(j, (0, 2.34, -.42), (.34, .22, .22)), .12); q = smin(q, egg(j, (0, 1.20, -.62), (.42, 1.1, .18)), .16); q = smin(q, cone(j, (0, 2.36, -.52), (0, 1.8, -.72), .08, .06), .10)
    q = smin(q, egg(j, (0, .92, -.98), (.56, 1.22, .50)), .30); q = smin(q, egg(j, (0, .30, -1.25), (.62, .80, .62)), .35)  # a throat that can hold a ship
    for a, x in ((.5, .60), (.85, .56), (1.2, .52), (1.6, .46), (1.95, .38)): q = smin(q, egg(j, (x, a, -.52), (.10, .15, .10)), .08)
    q = smax(q, -np.maximum(lip(j[:, 1]) - .015 - j[:, 2], .34 - j[:, 1]), .05); q = smax(q, -egg(j, (0, 1.35, -.22), (.32, 1.05, .24)), .06)
    d = smin(d, q, mix(.18, .02, ss(.30, .65, f))); return smax(d, -cone(h, (0, 1.0, -.27), (0, .1, -.20), .20, .22), .06) * HS
def mouth(h): j = jawish(h); return np.minimum.reduce([egg(h, (0, 1.32, -.22), (.33, .95, .16)), egg(j, (0, 1.30, -.22), (.30, 1.0, .20)), cone(h, (0, 1.0, -.27), (0, .2, -.20), .17, .17)])
# ------------------------------------------------------------------ joints, left side
SH, EL, WR = np.array([3.1, -.35, 6.3]), np.array([5.75, .30, 3.1]), np.array([5.55, -2.35, -.75])
FN = [((4.70, -3.25, -1.9), (4.10, -4.35, -2.9), (3.85, -4.55, -4.3)), ((5.30, -3.50, -2.1), (5.15, -4.75, -3.3), (5.10, -4.85, -4.95)), ((5.95, -3.40, -2.0), (6.30, -4.60, -3.15), (6.50, -4.65, -4.75)), ((6.45, -2.95, -1.7), (7.20, -3.85, -2.5), (7.65, -3.80, -3.8))]
AX = lambda a, b: np.stack([unit(b - a), unit(np.cross([0, 1., 0], b - a)), unit(np.cross(b - a, np.cross([0, 1., 0], b - a)))], 1)
RA, RF = AX(SH, EL), AX(EL, WR)
BULK = [('e', (0, 1.2, -2.0), (4.3, 3.7, 4.2), None, 1.2), ('e', (0, .75, 1.8), (3.95, 3.2, 3.6), None, 1.2), ('e', (0, .5, 4.9), (3.55, 3.0, 3.1), None, 1.2), ('e', (.15, 1.7, 6.9), (3.2, 2.8, 2.55), None, 1.1), ('e', (1.0, 2.3, 8.35), (1.9, 1.75, 1.35), None, 1.0),
    ('c', (0, .4, 6.8), (0, -3.2, 6.65), 2.75, 2.0, 1.0), ('c', (0, -.6, 5.0), (0, -3.6, 5.7), 2.5, 1.5, 1.0), ('e', (0, -3.4, 4.6), (1.75, 1.8, 1.5), None, .9), ('e', (0, -2.2, 2.9), (2.5, 1.7, 2.3), None, 1.0), ('e', (2.7, .2, 6.75), (1.9, 1.9, 1.5), None, .9),
    ('c', SH, EL, 1.55, 1.25, .9), ('e', L(SH, EL, .5, (.2, -.35, .15)), (2.1, 1.05, 1.05), RA, .6), ('c', EL, WR, 1.25, .95, .6), ('e', L(EL, WR, .28, (.22, -.10, .10)), (1.7, .95, .95), RF, .4), ('e', WR, (.95, .95, .85), None, .4), ('e', L(WR, (5.6, -3.1, -2.1), .6), (1.05, .62, 1.05), rot(0, -18), .35)]
# hide hangs from the arms to the flanks in gathers, like a wet cloak
RIM, SIDE = [L(SH, EL, .15, (0, .5, .5)), L(SH, EL, .75, (0, .6, .1)), L(EL, WR, .15, (.1, .75, 0)), L(EL, WR, .70, (.1, .75, 0)), np.array([5.6, -.6, -4.4])], [np.array(q) for q in ((2.0, 2.6, 7.2), (3.0, 3.2, 5.0), (3.7, 3.4, 2.4), (4.1, 3.6, 0.), (4.2, 3.6, -4.6))]
for i_ in range(15):
    t_ = (i_ + .5) / 15; q_ = [r_ * (1 - t_) + s_ * t_ + np.array([.10, .55, 0]) * math.sin(t_ * pi) * (.9, .35, -.1, .5)[i_ % 4] for r_, s_ in zip(RIM, SIDE)]; g_ = .36 + .18 * t_
    for k_ in range(4): BULK.append(('c', q_[k_], q_[k_ + 1], g_ * (1.25 - .12 * k_), g_ * (1.13 - .12 * k_), .75))
for f_ in FN: BULK += [('c', L(WR, f_[0], .5), f_[0], .46, .38, .2), ('c', f_[0], f_[1], .36, .29, .15), ('c', f_[1], f_[2], .29, .12, .12), ('e', f_[1], (.38, .40, .36), None, .1), ('e', f_[0], (.46, .46, .42), None, .15), ('c', f_[2], np.asarray(f_[2]) + [0, .10, -.62], .13, .02, .06)]
def stacks():
    """Where the reef stands proud: broken columns in thickets, leaning back, and shelves under them. Never a row, never two alike."""
    c, t = [], []; R = np.random.default_rng(7)
    for (x, y, z), n, wide, tall in (((-2.75, 1.5, 0), 13, 1.30, 3.3), ((-3.7, 3.0, 0), 6, .9, 1.5), ((-.9, 3.4, 0), 6, 1.1, .75), ((1.6, 2.6, 0), 6, 1.4, .55), ((3.6, 1.6, 0), 6, .9, .9)):
        for i in range(n):
            a = R.uniform(0, 2 * pi); r = wide * R.uniform(.1, 1) ** .7; b = np.array([x + r * math.cos(a), y + r * math.sin(a), 0.]); b[2] = ground(b); h = tall * R.uniform(.35, 1.0) * (1.15 - .5 * r / wide); d = unit(np.array([(b[0]) * .10 + R.uniform(-.16, .16), .42 + R.uniform(-.2, .2) - .25, 1.])); w = R.uniform(.24, .46) * (.75 + .28 * h); c.append((b - d * .6, b + d * h, w * 1.35, w * R.uniform(.45, .85), R.uniform(-.5, .5, 2)))
    for x, y, z, r in ((-4.4, 1.0, 6.1, 1.15), (-4.9, .7, 5.0, .85), (4.3, 1.3, 6.3, 1.0), (4.95, 1.2, 5.2, .8), (-2.8, 3.7, 6.0, 1.3), (2.3, 4.3, 6.4, 1.2), (.0, 4.9, 5.0, 1.3), (-3.6, 3.7, 4.1, 1.1), (3.6, 3.9, 4.3, 1.0), (1.7, 1.0, 9.5, 1.25), (2.6, 2.5, 9.0, 1.4), (.6, 3.3, 9.6, 1.5), (3.7, 1.2, 8.1, 1.0)): t.append((np.array([x, y, z]), r, R.uniform(-.12, .12, 2)))
    return c, t
COL, TAB = [], []
def ground(p): z = np.linspace(12, 2, 120); d = flesh(np.stack([np.full(120, p[0]), np.full(120, p[1]), z], 1), False); i = np.nonzero(d < 0)[0]; return z[i[0]] if len(i) else 2.
def reefy(P): return ss(5.0, 7.6, P[:, 2] + .6 * P[:, 1] + .9 * (fbm(P, .5, 70, 2) - .5)) * ss(-2.0, .1, P[:, 1] + .18 * np.abs(P[:, 0])) * ss(3.4, 5.2, P[:, 2])  # where the crust has grown: over the hump, the shoulders and down the back
def flesh(P, crust=True):
    """The whole of it, distance to its skin. Both sides the same, but for what has grown on it."""
    X = np.asarray(P, F32); P = X.copy(); P[:, 0] = np.abs(P[:, 0]); d = np.full(len(P), 9., F32)
    for p in BULK:
        if p[0] == 'c': c = (np.asarray(p[1], float) + p[2]) / 2; R = np.linalg.norm(np.asarray(p[2], float) - p[1]) / 2 + max(p[3], p[4])
        else: c = np.asarray(p[1], float); R = max(p[2])
        m = np.nonzero(((P - c.astype(F32)) ** 2).sum(1) < (R + p[-1] + 1.4) ** 2)[0]
        if len(m): v = P[m]; d[m] = smin(d[m], cone(v, *p[1:5]) if p[0] == 'c' else egg(v, p[1], p[2], p[3]), p[-1])
    # skin between the fingers
    for a, b in zip(FN[:-1], FN[1:]):
        c = (np.asarray(a[1]) + b[1]) / 2; m = np.nonzero(((P - c.astype(F32)) ** 2).sum(1) < 2.6 ** 2)[0]
        if len(m): v = P[m]; da, ta = seg(v, a[0], a[1]); db, tb = seg(v, b[0], b[1]); n = unit(np.cross(np.asarray(a[1]) - a[0], np.asarray(b[1]) - np.asarray(a[1]))); h = np.abs((v - np.asarray(a[0])) @ n); wide = np.linalg.norm(np.asarray(a[1]) - b[1]); d[m] = smin(d[m], np.maximum(np.maximum(h - .07, da + db - wide * 1.04), np.maximum(ta, tb) - .60), .14)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    # throat and belly are pleated like a whale's; the flanks sag in folds
    front = ss(.4, -1.2, y) * ss(-3, .2, z) * ss(3.1, 1.9, x); pl = x * (1.30 + .55 * ss(2.4, 5.6, z)) + .10 * np.sin(z * 1.3)
    d = d - .12 * front * (np.abs(np.sin(pl * pi)) ** .6 - .72)
    sag = ss(1.6, 2.6, x) * ss(-2, .5, z) * ss(6., 4., z) * ss(-2.4, -1., y) * ss(5., 4., x); d = d - .10 * sag * np.sin(z * 2.3 + 1.9 * np.sin(y * .9) + x * 1.2) ** 3
    gl = np.zeros(len(P), F32)  # five slits down each side of the neck
    m = np.nonzero((z > 4.4) & (z < 8.4) & (y < -.2) & (y > -3.6) & (x > 1.0))[0]
    if len(m):
        for i in range(5): c = -.75 - i * .46 + .10 * (z[m] - 6.4) ** 2; gl[m] = np.maximum(gl[m], np.exp(-((y[m] - c) / .085) ** 2) * ss(1.25 - .10 * i, .7, np.abs(z[m] - 6.35 + .10 * i)))
        d = d + .22 * gl
    m = np.nonzero(P[:, 1] < .6)[0]
    if len(m): d[m] = smin(d[m], skull(P[m]), .45)
    if crust:  # the reef: columns broken off at every height, terraces, holes. Not the same on both sides
        k = reefy(X); m = np.nonzero((k > .01) & (np.abs(d) < 1.6))[0]
        if len(m):
            q = X[m]; w = q + (np.stack([noise(q, .8, 40 + i) for i in range(3)], 1) - .5) * .8; e, i1, _ = cells(w * np.array([1, 1, .5], F32), .85, 5); e2, i2, _ = cells(w * np.array([1, 1, .6], F32), .36, 15)
            d[m] -= (.05 + .42 * i1 ** 1.6 * ss(0, .25, e) ** .5 + .13 * i2 * ss(0, .3, e2) + .05 * np.sin(q[:, 2] * 8 + 3 * i1)) * k[m]
        wob = lambda q, k: q + (np.stack([noise(q, 1.6, 80 + i) for i in range(3)], 1) - .5) * k + (np.stack([noise(q, 4.6, 90 + i) for i in range(3)], 1) - .5) * k * .45
        for a, b, r, s_, tilt in COL:
            m = np.nonzero(((X - ((a + b) / 2).astype(F32)) ** 2).sum(1) < (np.linalg.norm(b - a) / 2 + r + .9) ** 2)[0]
            if len(m): q = wob(X[m], .34); ax_ = unit(b - a); c = cone(q, a, b + ax_ * .5, r, s_); c = c + .05 * np.sin(np.arctan2(q[:, 1] - a[1], q[:, 0] - a[0]) * 7 + q[:, 2]) ; c = smax(c, (q - b) @ (unit(ax_ + np.array([tilt[0], tilt[1], 0]))), .06); d[m] = smin(d[m], c, .22)  # snapped off across the top
        for c_, r, tilt in TAB:
            m = np.nonzero(((X - c_.astype(F32)) ** 2).sum(1) < (r + .9) ** 2)[0]
            if len(m): q = wob(X[m], .30) - c_; h = q[:, 2] + q[:, 0] * tilt[0] + q[:, 1] * tilt[1]; rr = np.hypot(q[:, 0], q[:, 1]); d[m] = smin(d[m], np.maximum(smax(rr - r * (1 + .12 * np.sin(np.arctan2(q[:, 1], q[:, 0]) * 5 + r * 9)), np.abs(h + .10 * (rr / r) ** 2) - .10 - .10 * (1 - rr / r), .10), -9), .16); d[m] = smin(d[m], cone(q, (0, 0, -.7), (0, 0, 0), .20, .34 * r), .25)
    return d
COL, TAB = stacks()
def surface():
    import openvdb as vdb
    def run(boxes, vox):
        g = vdb.FloatGrid(9.0)
        for lo, hi in boxes:
            a = np.floor(np.array(lo) / vox).astype(int); b = np.ceil(np.array(hi) / vox).astype(int)
            for s in range(a[0], b[0], 24): I = np.stack(np.meshgrid(np.arange(s, min(s + 24, b[0])), np.arange(a[1], b[1]), np.arange(a[2], b[2]), indexing='ij'), -1); d = chunks(flesh, I.reshape(-1, 3) * vox).reshape(I.shape[:3]).astype(F32); g.copyFromArray(np.clip(d, -4 * vox, 4 * vox), ijk=(s, int(a[1]), int(a[2])))
        g.background = 4 * vox; p, q = g.convertToQuads(0.); return p * vox, q
    vox = float(A[2]) if len(A) > 2 else .06; v, q = run([((-8.6, -10.2, -6.2), (8.6, 7.2, 13.2))], vox); say('shape', v.shape, v.min(0), v.max(0)); np.savez(W + '/shape.npz', v=v.astype(F32), q=q)
if stage == 'shape': surface(); sys.exit()
def normals(v, q): n = np.zeros_like(v, float); g = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]]) if q.shape[1] == 4 else np.cross(v[q[:, 1]] - v[q[:, 0]], v[q[:, 2]] - v[q[:, 0]]); [np.add.at(n, q[:, i], g) for i in range(q.shape[1])]; return unit(n)
def ppm(path, a): import zlib; a = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); h, w, _ = a.shape; raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, -1)], 1).tobytes(); k = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d)); open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + k(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + k(b'IDAT', zlib.compress(raw, 3)) + k(b'IEND', b''))
def see(name, v, n, c=None, views=None, w=460, h=520):
    """Points thrown on a plate, nearest last. Crude, but quick, and it tells the truth about a shape."""
    out = []
    for eye, at, lens in views or (((0, -26, 1.2), (0, 0, 4.4), 2.4), ((-19, -18, 1.2), (0, -1, 4.4), 2.4), ((-26, 1, 1.2), (0, -1, 4.4), 2.4), ((-14, 21, 5), (0, 0, 4.4), 2.4), ((-8.5, -13, 5.0), (0, -5.0, 5.2), 2.2), ((0, -17, 3), (0, -5, 5.2), 2.2)):
        eye, at = np.array(eye, float), np.array(at, float); f = unit(at - eye); r = unit(np.cross(f, (0, 0, 1))); u = np.cross(r, f); q = v - eye; z = q @ f; s = lens * h / 2 / z; x = (w / 2 + (q @ r) * s).astype(int); y = (h / 2 - (q @ u) * s).astype(int); m = (z > .1) & (x > 0) & (x < w - 1) & (y > 0) & (y < h - 1) & ((n @ f) < .15); li = np.clip(n @ unit(r * -.75 + u * .5 - f * .28), 0, 1) * .85 + .16 * np.clip(n @ (u * .9 - f * .2) + .4, 0, 1.2) + .03; col = (np.ones((len(v), 3)) * .7 if c is None else c * 3.2) * li[:, None]; im = np.tile(np.array([.12, .14, .16]), (h, w, 1)); o = np.argsort(-z[m]); X, Y, Cc = x[m][o], y[m][o], col[m][o]
        for dx, dy in ((-1, 0), (0, -1), (0, 0), (1, 0), (0, 1), (1, 1)): im[Y + dy, X + dx] = Cc
        sea = int(h / 2 - ((np.array([0, 0, 0]) - eye) @ u) * lens * h / 2 / ((np.array([0, 0, 0]) - eye) @ f)); im[min(max(sea, 0), h - 1)] = (.2, .5, .8); out.append(im ** (1 / 2.2))
    k = (len(out) + 2) // 3; out += [out[-1] * 0] * (k * 3 - len(out)); ppm(f'{W}/{name}.png', np.concatenate([np.concatenate(out[i * 3:i * 3 + 3], 1) for i in range(k)], 0))
if stage == 'see': z = np.load(W + '/shape.npz'); see(A[2], z['v'], normals(z['v'], z['q'])); say('seen'); sys.exit()

if stage == 'out': NS = {}; sys.argv = ['', 'x', W]; exec(open('tools/deep.py').read().split('# ================')[0], NS); glb, Mesh, tube, grid, png = [NS[k] for k in ('glb', 'Mesh', 'tube', 'grid', 'png')]  # the same hand-written GLB, and the same tubes
if stage == 'low':
    import bpy
    z = np.load(W + '/shape.npz'); bpy.ops.wm.read_factory_settings(use_empty=True); v, q = z['v'], z['q']; keep = (v[:, 2] > -4.6) | (v[:, 1] < -3.3); q = q[keep[q].all(1)]; use = np.unique(q); re = np.full(len(v), -1); re[use] = np.arange(len(use)); v, q = v[use], re[q]
    me = bpy.data.meshes.new('t'); me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(len(q) * 4); me.loops.foreach_set('vertex_index', q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(len(q)) * 4); me.polygons.foreach_set('loop_total', np.full(len(q), 4)); me.update(calc_edges=True); o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o); o.select_set(True); bpy.context.view_layer.objects.active = o
    h = headish(v); face = ss(-.2, .3, h[:, 1]) * ss(-1.2, -.8, h[:, 2]); deep = ss(-1.2, -2.6, v[:, 2]) * (1 - ss(3.6, 4.4, np.abs(v[:, 0])) * ss(-.4, -1.4, v[:, 1])); hand = ss(3.6, 4.4, np.abs(v[:, 0])) * ss(.6, -.6, v[:, 1]) * ss(3.5, 1.5, v[:, 2]); g = o.vertex_groups.new(name='g'); w = np.clip(.5 - .45 * face + .5 * deep - .12 * reefy(v) - .25 * hand, 0.01, 1)
    for k in range(21): i = np.nonzero(np.round(w * 20) == k)[0]; len(i) and g.add(i.tolist(), k / 20, 'REPLACE')
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = float(A[2] if len(A) > 2 else 34000) / (2 * len(q)); d.vertex_group = 'g'; d.vertex_group_factor = 2.; d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d'); me = o.data; say('low', len(me.polygons))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.uv.smart_project(angle_limit=math.radians(74), island_margin=.002, area_weight=.3, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    get = lambda: (me.uv_layers[0].data.foreach_get('uv', a := np.empty(len(me.loops) * 2, F32)), a.reshape(-1, 2))[1]; uv = get(); n = len(me.polygons); c = np.empty(n * 3, F32); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3); f = np.empty(n * 3, np.int32); me.loops.foreach_get('vertex_index', f); f = f.reshape(-1, 3)
    # islands: the face is looked at hardest, and nobody sees what is under the sea
    U = uv.reshape(-1, 3, 2); key = {}; par = np.arange(n)
    def root(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for i in range(n):
        for a in range(3): k = (int(f[i, a]), round(float(U[i, a, 0]), 5), round(float(U[i, a, 1]), 5)); j = key.setdefault(k, i); par[root(i)] = root(j)
    r = np.array([root(i) for i in range(n)]); hc = headish(c); s_ = np.where((hc[:, 1] > .05) & (hc[:, 2] > -1.1), 1.75, np.where((c[:, 2] < -1.4) & ~((np.abs(c[:, 0]) > 3.8) & (c[:, 1] < -1.2)), .35, 1.)); m = np.zeros(n); k = np.zeros(n); np.add.at(m, r, s_); np.add.at(k, r, 1); U = U * (m[r] / k[r])[:, None, None] + (r % 200)[:, None, None] * 3.; me.uv_layers[0].data.foreach_set('uv', U.astype(F32).ravel()); say('islands', len(np.unique(r)))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0016, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    co = np.empty(len(me.vertices) * 3, F32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); np.savez(W + '/low.npz', v=co, f=f, uv=get().reshape(-1, 3, 2), n=normals(co, f)); say('saved'); sys.exit()
def raster(U, n):
    tri = np.full((n, n), -1, np.int32); bar = np.zeros((n, n, 3), F32); near = np.full((n, n), -9., F32)
    for i, t in enumerate(U * n - .5):
        lo = np.maximum(np.floor(t.min(0) - 2), 0).astype(int); hi = np.minimum(np.ceil(t.max(0) + 2), n - 1).astype(int); x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); (ax_, ay), (bx, by), (cx, cy) = t; D = (bx - ax_) * (cy - ay) - (by - ay) * (cx - ax_)
        if abs(D) < 1e-6: continue
        w1 = ((x - ax_) * (cy - ay) - (y - ay) * (cx - ax_)) / D; w2 = ((bx - ax_) * (y - ay) - (by - ay) * (x - ax_)) / D; w0 = 1 - w1 - w2; h = [abs(D) / max(math.hypot(t[(j + 1) % 3][0] - t[(j + 2) % 3][0], t[(j + 1) % 3][1] - t[(j + 2) % 3][1]), 1e-6) for j in range(3)]; e = np.minimum(np.minimum(w0 * h[0], w1 * h[1]), w2 * h[2]); s_ = np.s_[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]; m = (e > -1.6) & (np.minimum(e, 0) > near[s_])
        near[s_] = np.where(m, np.minimum(e, 0), near[s_]); tri[s_] = np.where(m, i, tri[s_]); bar[s_][m] = np.stack([w0, w1, w2], -1)[m]
    return tri, bar
def spread(a, bad, k=16):
    a = a.copy(); ok = ~bad
    for _ in range(k):
        s = np.zeros_like(a); c = np.zeros(ok.shape, F32)
        for ax_, d in ((0, 1), (0, -1), (1, 1), (1, -1)): r = np.roll(ok, d, ax_); s += np.roll(a, d, ax_) * r[..., None]; c += r
        m = ~ok & (c > 0); a[m] = s[m] / c[m][:, None]; ok |= m
    a[~ok] = a[ok][::97].mean(0); return a
C = lambda *c: np.array(c, F32)
def rings(P, size, k, r0=.34):
    """Round marks, scattered: barnacles in a colony, or what a big sucker leaves."""
    e, i, to = cells(P, size, k); r = np.linalg.norm(to, axis=1); a = r0 * (.55 + .45 * i); return np.exp(-((r - a) / .075) ** 2) * (i > .3), ss(a, a * .5, r) * (i > .3), i
def look(P, N, ao):
    """Relief in units, colour, roughness and where it is lit from inside, for points on the skin."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; H = headish(P); hd = ss(-.15, .35, H[:, 1]) * ss(-1.3, -1.0, H[:, 2]); kr = reefy(P); J = jawish(H); inside = ((np.abs(mouth(H)) < .05) & (H[:, 1] > .3)) | ((hd > .5) & (H[:, 1] > .5) & (H[:, 2] < lip(H[:, 1]) + .03) & (N @ HU < -.4) & (J[:, 2] > lip(J[:, 1]) - .3) & (x / HS < .40)); inside = inside.astype(F32)
    front = ss(.4, -1.2, y) * ss(-3, .2, z) * ss(3.3, 2.0, x) * np.where(z > 3.2, ss(.10, -.38, H[:, 2] + .18 * ss(.4, -.6, H[:, 1])), 1); wob = P + (np.stack([noise(P, 1.3, 40 + i) for i in range(3)], 1) - .5) * .30
    e1, i1, t1 = cells(wob, .46, 3); e2, i2, _ = cells(wob, .21, 11); e3, i3, _ = cells(wob * np.array([1, 1, 1.35]), .095, 23); s1, s2, s3 = ss(.03, .36, e1), ss(.03, .34, e2), ss(.03, .36, e3)
    a1 = np.clip(ss(.2, 1.2, y + .45 * (z - 4)) * (1 - kr) + hd * ss(.12, .34, H[:, 2]) * .9 + ss(3.9, 5.0, x) * ss(1.6, .2, y), 0, 1) * (1 - front); a2 = np.clip(1 - a1 - front, 0, 1); h = .060 * s1 * a1 * (.6 + .7 * i1) + .026 * s2 * (a2 * .8 + .4 * a1) + .010 * s3 * (1 - kr)
    fold = np.abs(noise(wob * np.array([1, 1, 2.2]), 2.3, 70) * 2 - 1); wr = ss(.16, 0, fold) * (1 - kr) * (1 - .7 * a1); h -= .030 * wr; scr = np.zeros(len(P), F32)
    for i in range(16):  # it has been in fights: long parallel cuts, healed white
        c = np.array([h1(i, 1) * 3.4, -1.2 - 6.2 * h1(i, 2), 1.2 + 7 * h1(i, 3)]) if i > 5 else np.array(head(h1(i, 4) * .45, .5 + 1.7 * h1(i, 5), .3 - .5 * h1(i, 6))); d_ = unit(np.array([h1(i, 7) - .5, h1(i, 8) - .5, h1(i, 9) - .2])) * (1.1 if i > 5 else .75)
        for k in (0, 1, 2) if i % 3 else (0,): o = np.array([.13, .05, .10]) * k; d, t = seg(np.stack([P[:, 0] if i % 2 else -P[:, 0], y, z], 1) + (np.stack([noise(P, 1.1, 100 + i), noise(P, 1.1, 120 + i), noise(P, 1.1, 140 + i)], 1) - .5) * .5, c + o - d_, c + o + d_); scr = np.maximum(scr, ss(.050, .012, d / (.3 + .7 * np.sin(pi * np.clip(t, .02, .98)))))
    r1, p1, _ = rings(P, .42, 60); mark = r1 * (hd * ss(.5, .62, fbm(P, .7, 65, 2)) + front * ss(.55, .68, fbm(P, .6, 66, 2)) * .8); h += .016 * mark - .012 * scr
    col_ = ss(.55, .68, fbm(P, .75, 160)) * (1 - inside); col_ = np.clip(col_ * (1 - .3 * kr) + .8 * ss(.52, .60, fbm(P, 1.9, 165)) * (hd * ss(.35, -.05, np.abs(H[:, 2] - .1)) + .5 * front), 0, 1); r2, p2, ib = rings(wob, .115, 61, .42); crust = col_ * np.clip(r2 + .6 * p2, 0, 1); h += crust * .040 - col_ * p2 * .018
    rk = fbm(P, 2.6, 170) - .5; po = ss(.30, .10, np.linalg.norm(cells(wob, .30, 71)[2], axis=1)) * kr; h += kr * (.22 * rk + .05 * (fbm(P, 9, 175, 3) - .5) - .07 * po)
    # colour: slate going to black above, the throat like old rope, weed wherever water stands
    up = ss(-.5, .6, N[:, 2] + .5 * (fbm(P, .5, 130) - .5)); mott = fbm(P, .9, 131); c = mix(C(.075, .078, .070), C(.030, .036, .038), up[:, None]); c = mix(c, C(.013, .018, .021), (ss(.42, .66, mott) * .75)[:, None]); c = mix(c, C(.150, .138, .112) * (.55 + .75 * fbm(P * np.array([1, 1, .25]), 2.2, 135))[:, None], (front * .80)[:, None])
    c = c * (.62 + .55 * (i1 * a1 + i2 * (1 - a1)))[:, None] * (.75 + .5 * fbm(P, 3.5, 150, 3))[:, None]; rust = ss(.56, .72, fbm(P * np.array([1, 1, .35]), 1.1, 180)); c = mix(c, C(.095, .052, .026), (rust * .45 * (1 - kr))[:, None])
    rock = mix(C(.050, .050, .043), C(.125, .118, .095), ss(.35, .75, rk + .5)[:, None]); rock = mix(rock, C(.030, .044, .020), (ss(.50, .66, fbm(P, 1.4, 190)) * .8 * ss(-.2, .5, N[:, 2]))[:, None]); rock = mix(rock, C(.135, .060, .045), (ss(.63, .72, fbm(P, 1.7, 195)) * .6)[:, None]); c = mix(c, rock * (.7 + .6 * noise(P, 4., 197))[:, None], (kr * .95)[:, None])
    c = mix(c, C(.23, .215, .175) * (.45 + .7 * ib)[:, None], (crust * .85)[:, None]); c = mix(c, C(.036, .046, .022), (col_ * (1 - np.clip(r2 + p2, 0, 1)) * .55)[:, None]); c = mix(c, C(.30, .275, .235), (scr * .62 * (1 - kr))[:, None]); c = mix(c, C(.20, .19, .165), (mark * .45)[:, None])
    cal = hd * ss(.36, .50, H[:, 2] + .10 * (fbm(P, 2.4, 230) - .5)) * ss(.45, .56, fbm(P, 1.05, 235, 3)); h += cal * (.05 * noise(P, 9., 236) + .03); c = mix(c, C(.215, .200, .160) * (.45 + .8 * noise(P, 7., 237))[:, None], (cal * .7)[:, None])
    gap = (1 - s1) * a1 + (1 - s2) * (1 - a1) * .6 + wr * .6; c = c * (1 - .55 * np.clip(gap, 0, 1) * (1 - kr))[:, None]; wet = ss(1.6, -.4, z + 1.2 * (fbm(P, .8, 200) - .5)); c = mix(c, C(.024, .030, .020), (wet * .38)[:, None]); c = mix(c, C(.040, .012, .011) * (.35 + .8 * noise(P, 2.4, 210))[:, None], inside[:, None]); rim = ss(.045, 0, np.abs(H[:, 2] - lip(H[:, 1]))) * (H[:, 1] > .4) * hd * (1 - inside); c = mix(c, C(.16, .13, .11), (rim * .5)[:, None]); c = c * (.35 + .65 * ao)[:, None]
    ro = np.clip(.42 + .24 * kr + .22 * crust + .16 * (fbm(P, 2.2, 220, 3) - .5) + .10 * np.clip(gap, 0, 1) - .12 * wet - .08 * front, .2, .95); ro = mix(ro, .24, inside)
    # lit from inside: down in the gills, in the joints of the reef, and in rows of small lamps such as fish have where there is no sun
    gill = .7 * ss(.45, .15, ao) * ss(3.8, 4.8, z) * ss(-3.8, -3.2, y) * ss(.2, -.4, y) * ss(1.1, 1.6, x) * (1 - hd); joint = kr * ss(.42, .16, ao) * .8; row = np.zeros(len(P), F32); th = np.stack([0 * x, y, z], 1)
    for a, b, k in ((head(.0, .25, -.52), head(.0, 2.2, -.40), 9), ((0, -1.4, 4.4), (0, 1.2, 1.2), 11), ((0, -.6, 3.4), (0, 2.0, .4), 9)): a, b = np.asarray(a) * [0, 1, 1], np.asarray(b) * [0, 1, 1]; d, t = seg(th, a, b); u = np.abs((t * k) % 1 - .5) * np.linalg.norm(b - a) / k; row = np.maximum(row, ss(.085, .03, np.hypot(d, u)) * (x > .8) * (t > .01) * (t < .99))
    return h * (1 - inside * .7), c, ro, np.clip(np.maximum.reduce([gill, joint, row * .9]), 0, 1), kr
if stage == 'paint':
    n = int(A[2]) if len(A) > 2 else 2048; z = np.load(W + '/low.npz'); v, f, U, N0 = z['v'], z['f'], z['uv'], z['n']; U = U.copy(); U[..., 1] = 1 - U[..., 1]; tri, bar = raster(U, n); ok = tri >= 0; T = tri[ok]; B = bar[ok][..., None]; P = (v[f[T]] * B).sum(1).astype(F32); N = unit((N0[f[T]] * B).sum(1)).astype(F32); say('texels', len(P))
    def grad(Q, e=.035): K = np.array([(1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)], F32); return unit(sum(k * chunks(flesh, Q + k * e)[:, None] for k in K)).astype(F32)
    d0 = np.clip(chunks(flesh, P), -.15, .15); Q = P - N * d0[:, None]; G = grad(Q); G = np.where(((G * N).sum(1) < .12)[:, None], N, G); say('form'); ao = np.ones(len(P), F32)
    for r, k in ((.12, .40), (.35, .42), (.9, .42), (2., .30)): ao -= k * np.clip(1 - chunks(flesh, Q + G * r) / r, 0, 1) * .8
    ao = np.clip(ao, .05, 1); say('shade'); out = [look(Q[i:i + 300000], G[i:i + 300000], ao[i:i + 300000]) for i in range(0, len(Q), 300000)]; h, c, ro, lit, kr = [np.concatenate([o[i] for o in out]) for i in range(5)]; say('hide')
    e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]; a, b = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]; det = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); Pu, Pv = (e1 * b[:, 1:2] - e2 * a[:, 1:2]) / det[:, None], (e2 * a[:, 0:1] - e1 * b[:, 0:1]) / det[:, None]; nn = unit(np.cross(e1, e2)); vol = (np.cross(Pu, Pv) * nn).sum(1)[:, None]; vol = np.where(np.abs(vol) < 1e-9, 1e-9, vol); gu, gv = np.cross(Pv, nn) / vol, np.cross(nn, Pu) / vol
    Tu, Tv = gu[T], gv[T]; Tu, Tv = Tu - (Tu * N).sum(1)[:, None] * N, Tv - (Tv * N).sum(1)[:, None] * N; k = 1 / np.sqrt(np.maximum((Tu ** 2).sum(1), (Tv ** 2).sum(1)))[:, None]; I = np.zeros((n, n), F32); I[ok] = h; I = spread(I[..., None], ~ok, 3)[..., 0]; hu, hv = ((np.roll(I, -1, 1) - np.roll(I, 1, 1)) * n / 2)[ok], ((np.roll(I, -1, 0) - np.roll(I, 1, 0)) * n / 2)[ok]
    M = np.stack([(G * Tu * k).sum(1), (G * Tv * k).sum(1), (G * N).sum(1)], 1); M[:, 0] -= hu / k[:, 0]; M[:, 1] -= hv / k[:, 0]; M = unit(M); M[:, 2] = np.maximum(M[:, 2], .15); M = unit(M); M[:, 1] *= -1
    def pic(a): o = np.zeros((n, n, a.shape[1]), F32); o[ok] = a; return spread(o, ~ok)
    half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4; np.savez(W + '/skin.npz', n=pic(M * .5 + .5).astype(np.float16), c=half(pic(c)).astype(np.float16), r=half(pic(np.stack([ao, ro, lit], 1))).astype(np.float16), U=U); say('painted'); see('p', Q, unit(G - (hu / k[:, 0])[:, None] * Tu * k - (hv / k[:, 0])[:, None] * Tv * k), c + lit[:, None] * C(.0, .2, .4)); sys.exit()
# ------------------------------------------------------------------ bones: where each turns, and how much of the skin goes with it
BONES = [('root', (0, 1.4, -1.)), ('chest', (0, 1.4, 2.4)), ('neck', (0, .2, 6.3)), ('skull', tuple(HO + HF * .10)), ('maw', tuple(head(0, *HINGE)))] + [(n + s, tuple(np.asarray(p) * [g, 1, 1])) for s, g in (('L', 1), ('R', -1)) for n, p in (('arm', SH), ('fore', EL))]
def weigh(P):
    P = np.asarray(P, float); w = np.zeros((len(P), len(BONES))); x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; H = headish(P); J = jawish(H, OPEN / 2)
    up = ss(.2, 4.6, z); line = lambda a, b: seg(P * 1. * np.where(np.arange(3) == 0, 1, 1), a, b); w[:, 0], w[:, 1] = 1 - up, up
    for g, a, f in ((1, 5, 6), (-1, 7, 8)):  # an arm takes with it whatever hangs from it, less and less towards the flank
        s = np.array([g, 1, 1]); du, tu = seg(P, SH * s, EL * s); df = np.minimum(seg(P, EL * s, WR * s)[0], seg(P, WR * s, (5.5 * g, -4.1, -3.6))[0] * .7); d = np.minimum(du, df); side = P[:, 0] * g; k = ss(3.6, 1.0, d) * ss(1.7, 3.6, side + .25 * np.clip(3 - z, 0, 3)) * ss(7.6, 5.6, z + .2 * np.maximum(y, 0)); e = ss(-.9, .9, (du - df) + .4); w *= (1 - k)[:, None]; w[:, a] += k * (1 - e); w[:, f] += k * e
    n = ss(.9, -2.3, y) * ss(2.2, 4.4, z) * ss(3.4, 2.2, x) * (w[:, 5:].sum(1) < .5); w = w * (1 - n)[:, None]; w[:, 2] += n; t = ss(-.30, .28, H[:, 1]) * ss(-1.35, -.95, H[:, 2]) * ss(1.15, .95, H[:, 0]); w = w * (1 - t)[:, None]; w[:, 3] += t
    g = np.maximum(.06, (J[:, 1] - HINGE[0]) * math.tan(OPEN / 2) * .9); j = ss(-g, g, HINGE[1] - .02 - J[:, 2]) * ss(-.10, .50, J[:, 1] - HINGE[0]) * t; w = w * (1 - j)[:, None]; w[:, 4] += j; return w
def four(w): i = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, i, 1); v[v < .004] = 0; return i, v
def only(n, k): i = [b[0] for b in BONES].index(n); return np.tile([i, 0, 0, 0], (k, 1)), np.tile([1., 0, 0, 0], (k, 1))
out3 = lambda p: np.asarray(p, float)[..., [0, 2, 1]] * [10, 10, -10]
if stage == 'out':
    z = np.load(W + '/low.npz'); k = np.load(W + '/skin.npz'); v, f, U, n = z['v'], z['f'], k['U'], z['n']; key = np.concatenate([f.reshape(-1, 1).astype(float), np.round(U.reshape(-1, 2), 6)], 1); _, at, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vi = f.ravel()[at]; F = inv.reshape(-1, 3); body = Mesh(); wj = four(weigh(v[vi])); body.add(out3(v[vi]), F, U.reshape(-1, 2)[at], (1, 1, 1, 0), wj[0], wj[1], n=out3(n[vi]))
    kit = Mesh(); R = np.random.default_rng(4)
    def tubes(P, r, nu, c, bone=None, loose=0., sq=1., mirror=1):
        P = np.asarray(P, float); V_, F_, uv, o = tube(P, r, nu, squash=sq); n = len(V_); c = np.asarray(c, float); c = np.repeat(c, nu + 1, 0) if c.ndim > 1 else np.tile(c, (n, 1)); l = np.repeat(np.broadcast_to(loose, len(P)), nu + 1); w = only(bone, n) if bone else four(weigh(np.repeat(P, nu + 1, 0))); kit.add(out3(V_), F_, uv * .1, np.concatenate([c, l[:, None]], 1), w[0], w[1], out=out3(o))
    def rim(f, up):
        x = np.linspace(.02, .75, 90); P = np.array([head(q, f, lip(f) + .05) if up else head(*unjaw((q, f, lip(f) - .06))) for q in x]); d = flesh(P, False); i = np.nonzero(d < 0)[0]; return x[i[-1]] if len(i) else .15
    # teeth such as they have in the deep: thin, glassy, too long for the mouth, and no two alike
    for up in (1, 0):
        for i, f in enumerate(np.linspace(.62, 2.26, 13) if up else np.linspace(.66, 2.40, 13)):
            for g in (1, -1):
                if h1(i, g, up) < .24: continue
                z_ = (.06 + .10 * h1(i, g + 5, up) + (.10 if up else .24) * (h1(i, g + 7, up) > .74) + .06 * (f > 1.9)) * (1. if up else 1.15); x = (rim(f, up) if f < 2.2 else .20) - .045; o = .05 * (h1(i, g, 3) - .3); q = [(x, f, lip(f) + .05), (x + o, f + .05, lip(f) - z_ * .55), (x + o * .4, f - .10 * z_, lip(f) - z_)] if up else [unjaw(a) for a in ((x, f, lip(f) - .08), (x + .03 + o, f + .07, lip(f) + z_ * .5), (x + o * .4, f + .02 - .22 * z_, lip(f) + z_))]
                P = np.array([head(*a) for a in catmull(q, 5)]) * [g, 1, 1]; r = np.array([.050, .046, .034, .018, .001]) * (.55 + z_ * 1.5) * HS; tubes(P, r, 6, mix(C(.09, .068, .040), C(.27, .235, .17), np.linspace(0, 1, 5)[:, None]), 'skull' if up else 'maw')
    for g in (1, -1):  # the eye: small for the size of it, and pale
        a = np.linspace(.001, pi * .62, 8); q = np.arange(13) / 12 * 2 * pi; ctr = head(EYE[0] - .012, EYE[1], EYE[2]); X = unit(np.array([.90, -.42, -.05])); Y = unit(np.cross((0, 0, 1), X)); Z = np.cross(X, Y); p = np.array([ctr + .105 * HS * (X * math.cos(i) + (Y * math.cos(j) + Z * math.sin(j)) * math.sin(i)) for i in a for j in q]) * [g, 1, 1]; c = np.array([(.01, .012, .012) if math.sin(i) < .22 else (.55, .62, .58) if math.sin(i) < .60 and i < 1.3 else (.05, .05, .045) for i in a for j in q]); w = only('skull', len(p)); kit.add(out3(p), grid(12, 7), np.full((len(p), 2), .9), np.concatenate([c, np.zeros((len(c), 1))], 1), w[0], w[1], out=out3(ctr * [g, 1, 1]))
    # what is left of ships that met it: a hull's ribs among the columns, masts, a yard with its rags
    wood = C(.075, .058, .042); o_ = np.array([-1.0, 2.0, 0.]); o_[2] = ground(o_) - .1; ax_ = unit(np.array([.86, .30, .34])); up_ = unit(np.array([-.36, .1, .93])); sd = np.cross(ax_, up_)
    for i in range(8):
        for g in (1, -1): t = np.linspace(0, 1, 6); h = (.95 + .35 * h1(i, g)) * (1 if h1(i, g, 2) > .3 else .5); tubes(o_ + ax_ * (i - 3) * .36 + sd * g * (.55 * np.sin(t * 2.2 * h))[:, None] * (1 - .05 * (i - 3) ** 2) + up_ * (1.15 * h * t ** 1.3)[:, None], .055 - .025 * t, 4, wood * (.7 + .5 * h1(i, g, 4)))
    tubes([o_ - ax_ * 1.4, o_ + ax_ * .2, o_ + ax_ * 1.9 + up_ * .25], .09, 5, wood)
    def spar(a, b, r, yards=(), stop=1.):
        a = np.array(a, float); a[2] = ground(a) - .3; b = np.array([b[0], b[1], a[2] + b[2]]); t = np.linspace(0, stop, 7)[:, None]; m = a + (b - a) * t + np.sin(t * pi) * [0, .06, 0]; tubes(m, r * (1 - .6 * t[:, 0]), 5, wood); e = unit(np.cross(b - a, [.35, 1, .1]))
        for at, l0, l1, tilt in yards:
            y_ = a + (b - a) * at; t = np.linspace(-l0, l1, 7)[:, None]; q = y_ + (e + np.array([0, 0, tilt])) * t - np.array([0, 0, .14]) * t ** 2; tubes(q, .038, 4, wood)
            for i in range(5): hang(q[1 + i], R.uniform(.25, .9), R.uniform(.05, .13), C(.10, .092, .078), 4)  # what is left of the sail
        return m
    def line(a, b, sag): t = np.linspace(0, 1, 7)[:, None]; tubes(a * (1 - t) + b * t - np.array([0, 0, 1]) * sag * 4 * t * (1 - t), .016, 3, wood * .6)
    # weed and old line, hanging from every edge and never quite still
    def hang(p, l, w, c, n=5): t = np.linspace(0, 1, n); q = np.asarray(p) + np.stack([.10 * l * np.sin(t * 3 + p[0] * 5), .08 * l * np.sin(t * 2.4 + p[1] * 7), -l * t], 1); a = R.uniform(0, pi); d = np.array([math.cos(a), math.sin(a), 0]) * w; r = (1 - .75 * t ** 2)[:, None] * d; V_ = np.concatenate([q - r, q + r]); F_ = np.array([x for i in range(n - 1) for x in ((i, i + 1, i + n), (i + 1, i + n + 1, i + n))]); wj = [np.repeat(x, 2 * n, 0) for x in four(weigh(np.asarray(p)[None]))]; c = np.tile(np.asarray(c, float) * R.uniform(.6, 1.3), (2 * n, 1)); N_ = np.tile([-math.sin(a), 0, -math.cos(a)], (2 * n, 1)); kit.add(np.tile(out3(V_), (2, 1)), np.concatenate([F_, F_[:, ::-1] + 2 * n]), np.zeros((4 * n, 2)), np.concatenate([np.tile(c, (2, 1)), np.tile(t, 4)[:, None]], 1), *[np.tile(x, (2, 1)) for x in wj], n=np.concatenate([N_, -N_]))
    m = spar((-1.6, 2.6, 0), (-3.9, 3.6, 3.0), .10, ((.62, .9, .55, .25), (.93, .35, .5, -.3))); line(m[6], np.array([-4.2, 1.2, 7.0]), .2); line(m[4], np.array([.6, 3.6, 9.4]), .35); line(m[6], np.array([-.4, 1.0, 9.9]), .3)
    spar((1.4, 2.9, 0), (2.9, 4.1, 1.7), .09, (), .8); spar((1.9, 2.4, 0), (3.5, 2.6, 1.1), .06); spar((3.0, 1.4, 0), (4.9, .9, .9), .07, ((.8, .3, .7, .5),))
    S = v[(n[:, 2] < -.25) & (v[:, 2] > 1.6)]; N_ = headish(S); jaw_ = (N_[:, 1] > .2) & (N_[:, 2] > -1.2); pick = np.concatenate([S[jaw_][R.permutation(jaw_.sum())[:90]], S[~jaw_ & (reefy(S) > .1)][:: max(1, int((~jaw_ & (reefy(S) > .1)).sum() / 95))], S[~jaw_ & (np.abs(S[:, 0]) > 3.2) & (S[:, 1] < 1)][R.permutation(200)[:36]]])
    for p in pick: hang(p + [0, 0, .06], R.uniform(.45, 1.15) ** 2, R.uniform(.012, .034), C(.030, .036, .016) if R.random() < .75 else C(.07, .06, .045))
    P3 = lambda a: png(np.asarray(a, float)); sr = np.asarray(k['c'], float); print('kit', kit.tris())
    glb(W + '/titan.glb', [('skin', body, 'skin'), ('kit', kit, 'kit')], {'skin': dict(c=png(sr, True), n=P3(k['n']), r=P3(k['r'])), 'kit': dict(rough=.5)}, [(n, out3(p)) for n, p in BONES])
