"""Who comes to look at a ship by moonlight. Needs only numpy, and borrows its tools from deep.py: run it with Blender's own python.
  W=<work dir>; PYB=<Blender>/Contents/Resources/5.3/python/bin/python3.13
    $PYB tools/folk.py dolphin W    one dolphin, straight: it is bent in the shader
  each leaves W/NAME.glb; then node tools/optimize.mjs W NAME
  Metres, y up, facing +z."""
import sys, os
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
    s = np.linspace(-sink, 1, ns) ; a = np.arange(nc + 1) / nc * 2 * pi; out, back, nrm = unit(out), unit(back), unit(nrm); k = np.clip(s, 0, 1); c = chord(k); h = sweep(k); th = thick(k)
    q = .5 - .5 * np.cos(a); q = q ** 1.15; foil = np.sign(np.sin(a)) * (1.48 * np.sqrt(q) - .63 * q - 1.76 * q**2 + 1.42 * q**3 - .51 * q**4) * .5
    P = np.asarray(base)[None, None] + (s * span)[:, None, None] * out + (h[:, None] + q[None] * c[:, None])[..., None] * back + (foil[None] * (th * c)[:, None])[..., None] * nrm * 2 + (curl * k**2 * span)[:, None, None] * nrm
    u0, v0, u1, v1 = box; uv = np.stack([np.broadcast_to(u0 + (u1 - u0) * k[:, None], (ns, nc + 1)), np.broadcast_to(v0 + (v1 - v0) * q[None], (ns, nc + 1))], -1).reshape(-1, 2); ctr = np.repeat((np.asarray(base)[None] + (s * span)[:, None] * out + (h + .45 * c)[:, None] * back + (curl * k**2 * span)[:, None] * nrm), nc + 1, 0)
    M.add(P.reshape(-1, 3), grid(nc, ns - 1), uv, (*tone, 1), out=ctr)
def dolphin():
    M = Mesh(); nu, w, h = 36, 1024, 512; t = np.unique(np.concatenate([np.linspace(0, .02, 5), np.linspace(.02, .13, 17), np.linspace(.13, .30, 10), np.linspace(.30, .985, 27)])); a = np.arange(nu + 1) / nu * 2 * pi
    # more points round the jaw, where the mouth is drawn
    TT, AA = np.meshgrid(t, a, indexing='ij'); P = skin(TT, AA); uv = np.stack([TT, AA / 2 / pi * .78 + .005], -1); ctr = np.stack([0 * TT, mix(prof(TT, TOP), prof(TT, BOT), .5) * L, NOSE - TT * L], -1)
    e = 1e-4; du = skin(np.clip(TT + e, 0, 1), AA) - skin(np.clip(TT - e, 0, 1), AA); dv = skin(TT, AA + 1e-3) - skin(TT, AA - 1e-3); N = unit(np.cross(du, dv)); N *= np.sign((N * (P - ctr)).sum(-1, keepdims=True) + 1e-9); N[0] = (0, 0, 1)
    M.add(P.reshape(-1, 3), grid(nu, len(t) - 1), uv.reshape(-1, 2), out=ctr.reshape(-1, 3), n=N.reshape(-1, 3))
    # fins: each with a root wide enough to run into the body
    z = lambda t: NOSE - t * L; dark = (1, 1, 1)
    fin(M, (0, .0900 * L, z(.425)), (0, 1, 0), (0, 0, -1), (1, 0, 0), .098 * L, lambda k: L * (.150 * (1 - k) ** .85 * (1 + .55 * np.exp(-k * 9)) + .012 * (1 - k**3) + .001), lambda k: L * (-.060 * np.exp(-k * 9) + .055 * k + .085 * k**2.3), lambda k: .105 + .30 * np.exp(-k * 10), 13, 18, (.02, .82, .30, .99), dark)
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

{'dolphin': dolphin}[stage]()
