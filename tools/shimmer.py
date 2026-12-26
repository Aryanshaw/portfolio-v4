"""Finds what flickers. Holds each shot, plays it frame by frame and marks every pixel that goes bright-dark-bright.
  ~/.claude/skills/motion-studio/.venv/bin/python tools/shimmer.py OUTDIR [ISLE ...] [--worst] [--url U] [--still] [--shadows]
Per island: NAME.png (as shown), NAME_heat.png (red = flickers), and three numbers:
  shimmer   mean frame-to-frame jump that is undone by the next frame, 0-255   hot   % of pixels where it is over 10
  pulse     the same for the mean of each 1/16 by 1/9 block, worst block (a lamp or a shadow blinking); 'same' is the tool's own error
--worst  the smallest picture the page ever falls back to     --still  no camera drift and no flicker of lamps     --shadows  redraw them every frame, to see whether saving on them shows
"""
import sys, os, base64, fcntl, time
from playwright.sync_api import sync_playwright
a = sys.argv[1:]; worst = '--worst' in a; cam = '--still' not in a; every = '--shadows' in a; url = 'http://localhost:3100/?q=high'
if '--url' in a: i = a.index('--url'); url = a[i + 1]; del a[i:i + 2]
a = [x for x in a if not x.startswith('--')]; out = a[0]; ids = a[1:] or ['lagoon', 'fort', 'yard', 'pages', 'graves', 'films', 'forge', 'harbour', 'title', 'sail']; os.makedirs(out, exist_ok=True)
JS = r'''async ([id, worst, cam, every]) => { const w = __w; w.paused = true; w.trip++; w.fade = w.fadeTo = 1; w.calm = !cam;
  if (id === 'title' || id === 'sail') { const s = w.ship; w.state = { mode: id, isle: null, item: -1, near: null }; s.root.position.set(0, 0, 0); s.heading = .9; s.speed = s.throttle = id === 'sail' ? 11 : 3.2; w.yaw = 0; w.shotAt = w.t; }
  else { w.state = { mode: 'isle', isle: id, item: -1, near: null }; w.moor(id); w.ship.speed = 0; }
  const draw0 = w.draw.bind(w); const draw = () => { if (every) w.lastR = NaN; draw0(); };
  w.scale = worst ? .48 : .75; w.fade = w.fadeTo = 1; w.resize();
  for (let i = 0; i < 60 * 4; i++) w.step(1 / 60); for (let i = 0; i < 24; i++) { w.step(1 / 60); draw(); }
  const src = document.querySelector('canvas'), W = src.width, H = src.height, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
  const grab = () => { x.drawImage(src, 0, 0); const d = x.getImageData(0, 0, W, H).data, o = new Float32Array(W * H); for (let i = 0, j = 0; i < o.length; i++, j += 4) o[i] = .2126 * d[j] + .7152 * d[j + 1] + .0722 * d[j + 2]; return o; };
  const N = 10, sum = new Float32Array(W * H); let A, B, n = 0;
  draw(); const pic = src.toDataURL('image/png');
  for (let k = 0; k < N; k++) { w.step(1 / 60); draw(); const q = grab(); if (B) { for (let i = 0; i < q.length; i++) { const u = q[i] - A[i], v = A[i] - B[i]; if (u * v < 0) sum[i] += Math.min(Math.abs(u), Math.abs(v)); } n++; } B = A; A = q; }
  let tot = 0, hot = 0; const heat = x.createImageData(W, H); for (let i = 0; i < sum.length; i++) { const v = sum[i] / n; tot += v; if (v > 10) hot++; const g = A[i] * .35; heat.data[i * 4] = Math.min(255, g + v * 14); heat.data[i * 4 + 1] = g; heat.data[i * 4 + 2] = g; heat.data[i * 4 + 3] = 255; } x.putImageData(heat, 0, 0); const h = c.toDataURL('image/png');
  const mid = document.createElement('canvas'); mid.width = 320; mid.height = 180; const z = mid.getContext('2d', { willReadFrequently: true }), hist = [];
  const blocks = () => { z.drawImage(src, 0, 0, 320, 180); const d = z.getImageData(0, 0, 320, 180).data, o = new Float32Array(144); for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) { const i = (y * 320 + x) * 4; o[(x / 20 | 0) + (y / 20 | 0) * 16] += (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 400; } return o; };
  draw(); const n0 = blocks(); draw(); const n1 = blocks(), nul = Math.max(...n0.map((v, i) => Math.abs(v - n1[i])));
  for (let k = 0; k < 45; k++) { w.step(1 / 60); draw(); hist.push(blocks()); }
  let pulse = 0, at = ''; for (let b = 0; b < 144; b++) { let v = 0; for (let k = 2; k < 45; k++) { const u = hist[k][b] - hist[k - 1][b], q = hist[k - 1][b] - hist[k - 2][b]; if (u * q < 0) v += Math.min(Math.abs(u), Math.abs(q)); } v = v / 43; if (v > pulse) { pulse = v; at = `${b % 16},${b >> 4}`; } }
  w.calm = false; return { shimmer: +(tot / sum.length).toFixed(3), hot: +(100 * hot / sum.length).toFixed(2), pulse: +pulse.toFixed(3), at, same: +nul.toFixed(4), thirds: w.ship.speed < .25 && w.radius === w.lastR && !/yard|pages|fort/.test(id),  canvas: W + 'x' + H, drawn: w.post.scene.width + 'x' + w.post.scene.height, pic, h }; }'''
lock = open('/tmp/pirate-shoot.lock', 'w'); fcntl.flock(lock, fcntl.LOCK_EX)
T = time.time()
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    pg = b.new_context(viewport={'width': 1470, 'height': 835}, device_scale_factor=2).new_page(); L = []
    pg.on('console', lambda m: L.append(m.text[:900]) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: L.append('PAGEERR ' + str(e)[:600]))
    pg.add_init_script("let W; Object.defineProperty(window, '__w', { get: () => W, set: (v) => { W = v; v.loadRest = async () => {}; } })"); pg.goto(url); pg.wait_for_function('()=>window.__w&&__w.fade>.5', timeout=60000); pg.evaluate('async i=>{ for (const k of i) await __w.loadIsle(k) }', [i for i in ids if i not in ('title', 'sail')])
    pg.wait_for_function('i=>window.__w&&__w.fade>.5&&i.every(k=>__w.isles.has(k))', arg=[i for i in ids if i not in ('title', 'sail')], timeout=60000)
    for i in ids:
        r = pg.evaluate(JS, [i, worst, cam, every])
        for k, s in (('pic', ''), ('h', '_heat')): open(f'{out}/{i}{s}.png', 'wb').write(base64.b64decode(r.pop(k).split(',')[1]))
        print(i, f'{time.time() - T:.0f}s', r, flush=True)
    print('LOG', list(dict.fromkeys(L))[:5]); b.close()
