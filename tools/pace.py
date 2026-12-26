"""How smoothly it really runs: each place left to play for three seconds at a fixed size, counting the frames that reach the screen.
  ~/.claude/skills/motion-studio/.venv/bin/python tools/pace.py [--scale 0.7] [--url U] [PLACE ...]      PLACE: an isle id, title or sail
fps, the share of frames that came late (over 21 ms), and the longest gap. Heat, a battery saver and other tabs all show up in it, as they do for a visitor.
"""
import sys, fcntl, time, subprocess
from playwright.sync_api import sync_playwright
a = sys.argv[1:]
def opt(k, d):
    if k not in a: return d
    i = a.index(k); v = a[i + 1]; del a[i:i + 2]; return v
sc, url = float(opt('--scale', '.7')), opt('--url', 'http://localhost:3100/?q=high'); ids = a or ['title', 'sail', 'lagoon', 'fort', 'yard', 'pages', 'graves', 'films', 'forge', 'harbour']
JS = r'''async ([id, sc]) => { const w = __w; w.trip++; w.judge = () => {}; if (id === 'title' || id === 'sail') { const s = w.ship; w.state = { mode: id, isle: null, item: -1, near: null }; s.root.position.set(0, 0, 0); s.heading = .9; s.speed = s.throttle = id === 'sail' ? 11 : 3.2; w.shotAt = w.t; } else { w.state = { mode: 'isle', isle: id, item: -1, near: null }; w.moor(id); w.ship.speed = 0; }
  w.fade = w.fadeTo = 1; w.scale = sc; w.canvasMax = 2e6; w.half = false; w.resize(); w.paused = false; await new Promise((r) => setTimeout(r, 2200)); const g = []; let l = performance.now(); const end = l + 3000; while (l < end) { const n = await new Promise(requestAnimationFrame); g.push(n - l); l = n; } g.shift(); g.shift();
  return `${(1000 * g.length / g.reduce((a, b) => a + b, 0)).toFixed(0)} fps, late ${Math.round(100 * g.filter((x) => x > 21).length / g.length)}%, worst ${Math.max(...g).toFixed(0)} ms`; }'''
lock = open('/tmp/pirate-shoot.lock', 'w'); fcntl.flock(lock, fcntl.LOCK_EX); T = time.time(); busy = lambda: max(int(subprocess.run("ioreg -r -d 1 -c IOAccelerator | grep -o '\"Device Utilization %\"=[0-9]*' | cut -d= -f2", shell=True, capture_output=True, text=True).stdout.split()[0]) for _ in range(6) if not time.sleep(.25))
print(f'chip already {busy()}% busy, low power mode', subprocess.run("pmset -g | awk '/lowpowermode/{print $2}'", shell=True, capture_output=True, text=True).stdout.strip(), 'size', sc)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']); pg = b.new_context(viewport={'width': 1470, 'height': 835}, device_scale_factor=2).new_page()
    L = []; pg.on('console', lambda m: L.append(m.text[:600]) if m.type == 'error' else None); pg.on('pageerror', lambda e: L.append('PAGEERR ' + str(e)[:600]))
    pg.add_init_script("let W; Object.defineProperty(window, '__w', { get: () => W, set: (v) => { W = v; v.loadRest = async () => {}; } })"); pg.goto(url); pg.wait_for_function('()=>window.__w&&__w.fade>.5', timeout=40000)
    pg.evaluate('async i=>{ __w.paused = true; for (const k of i) await __w.loadIsle(k) }', [i for i in ids if i not in ('title', 'sail')]); print(f'loaded {time.time() - T:.0f}s', L[:4], flush=True)
    for i in ids: print(f'{i:8}', pg.evaluate(JS, [i, sc]), flush=True)
    print(f'{time.time() - T:.0f}s'); b.close()
