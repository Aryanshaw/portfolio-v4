"""What each place costs the graphics chip, and what for: milliseconds with one thing at a time left out.
  ~/.claude/skills/motion-studio/.venv/bin/python tools/cost.py [ISLE ...] [--url U]     differences under half a millisecond are noise
"""
import sys, fcntl, time
from playwright.sync_api import sync_playwright
a = sys.argv[1:]; url = 'http://localhost:3100/?q=high'
if '--url' in a: i = a.index('--url'); url = a[i + 1]; del a[i:i + 2]
ids = a or ['lagoon', 'harbour', 'pages', 'yard']
JS = r'''async (id) => { const w = __w, gl = w.r.getContext(), px = new Uint8Array(4), r = w.r; w.paused = true; w.trip++;
  if (id === 'title') { const s = w.ship; w.state = { mode: 'title', isle: null, item: -1, near: null }; s.root.position.set(0, 0, 0); s.heading = .9; s.speed = s.throttle = 3.2; w.shotAt = w.t; } else { w.state = { mode: 'isle', isle: id, item: -1, near: null }; w.moor(id); w.ship.speed = 0; }
  w.fade = w.fadeTo = 1; w.scale = .6; w.resize(); for (let i = 0; i < 100; i++) w.step(1 / 60);
  const end = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), go = () => { w.step(1 / 60); w.lastR = NaN; w.draw(); }, ms = () => { go(); end(); const t = performance.now(); for (let i = 0; i < 4; i++) { go(); end(); } return (performance.now() - t) / 4; };
  const base = {}, om = w.ocean.mesh, refl = w.ocean.reflect.bind(w.ocean), P = w.post, pr = P.render.bind(P), D = r.shadowMap, ups = w.isles.get(id)?.group, leaves = []; w.scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.getAttribute('aRoot')) leaves.push(o); });
  const off = { leaves: [() => leaves.forEach((o) => { o.count_ = o.count; o.count = 0; }), () => leaves.forEach((o) => { o.count = o.count_; })], isle: [() => { if (ups) ups.traverse((o) => { if (o.isMesh) { o.l_ = o.layers.mask; o.layers.mask = 0; } }); }, () => { if (ups) ups.traverse((o) => { if (o.isMesh) o.layers.mask = o.l_; }); }],
    mirror: [() => { w.ocean.reflect = () => {}; }, () => { w.ocean.reflect = refl; }], shadows: [() => { D.enabled_ = 1; w.sky.sun.shadow.autoUpdate = false; }, () => { w.sky.sun.shadow.autoUpdate = true; }], fogAO: [() => { P.rich = false; }, () => { P.rich = true; }] };
  const T = { all: [] }; for (const k in off) T[k] = []; for (let q = 0; q < 5; q++) { T.all.push(ms()); for (const k in off) { off[k][0](); T[k].push(ms()); off[k][1](); } }
  const med = (v) => v.sort((x, y) => x - y)[v.length >> 1], all = med(T.all), out = { frame: +all.toFixed(1), without: {} }; for (const k in off) out.without[k] = +(all - med(T[k])).toFixed(1);
  const t0 = performance.now(); for (let i = 0; i < 20; i++) w.step(1 / 60); out.js = +((performance.now() - t0) / 20).toFixed(1); const I = r.info; I.autoReset = false; I.reset(); w.lastR = NaN; w.draw(); out.tris = Math.round(I.render.triangles / 1000) + 'k'; out.draws = I.render.calls; I.reset(); w.ocean.reflect(w.scene, w.cam); out.mirrorTris = Math.round(I.render.triangles / 1000) + 'k'; I.autoReset = true; out.size = P.scene.width + 'x' + P.scene.height; return out; }'''
lock = open('/tmp/pirate-shoot.lock', 'w'); fcntl.flock(lock, fcntl.LOCK_EX); T = time.time()
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']); pg = b.new_context(viewport={'width': 1470, 'height': 835}, device_scale_factor=2).new_page()
    pg.add_init_script("let W; Object.defineProperty(window, '__w', { get: () => W, set: (v) => { W = v; v.loadRest = async () => {}; } })"); pg.goto(url); pg.wait_for_function('()=>window.__w&&__w.fade>.5', timeout=60000); pg.evaluate('async i=>{ for (const k of i) await __w.loadIsle(k) }', [i for i in ids if i != 'title'])
    for i in ids: print(i, f'{time.time() - T:.0f}s', pg.evaluate(JS, i), flush=True)
    b.close()
