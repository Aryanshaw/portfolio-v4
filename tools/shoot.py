"""Look at any part of the world, from anywhere. Needs the dev server on :3100, or SITE=http://127.0.0.1:PORT for a build that exposes __w.
  ~/.claude/skills/motion-studio/.venv/bin/python tools/shoot.py OUTDIR SPEC [SPEC...] [--low] [--phone] [--ms] [--strip N DT] [--size W H] [--ui]

SPEC, the shots a visitor sees:  title  sail  letter  night/12 (off the harbour, so many seconds in)  maid/gaze+2 (glide ride sink rise gaze dive)  act/kraken+6 (that part of the storm's story, so many seconds in)  lagoon  lagoon/0  fort/2 ...  serpent  storm  spines  drake  sky  ball  dutch
SPEC, a free camera:  NAME=ANCHOR:px,py,pz,lx,ly,lz,fov[,mood[,shadowRadius[,dof]]]
  metres, y up, relative to the anchor and turned with its heading.
  ANCHOR: an isle id | ship | helm (the ship at full sail) | sea (by the ship, but heights measured from the water under the camera) | bottle | captain.ship | captain.ISLE | serpent | spines | drake | sky | ball | dutch
          | maid/gaze+2 | dolphin/0+12 | dolphin/leap | giant+9 | kraken+6 | eye+11 | raiders+8 (so many seconds into its part of the story)
  e.g.  face=captain.lagoon:0.6,1.2,1.8,0,0.9,0,30      hull=ship:12,2,20,0,4,0,40,gold
--waterline    how far waves.height() is from the surface as drawn, in metres, by distance from the camera
--scale S     draw the world at S of the screen's size, as the page does on a slower machine (0.5 is its floor)
--strip N DT   N frames DT seconds apart of each spec, for motion      --ms  GPU milliseconds a frame
--ui           a real page screenshot, words and all, instead of the canvas alone (visitor shots only)
"""
import sys, os, base64, fcntl
from playwright.sync_api import sync_playwright
a = sys.argv[1:]
def opt(k, n=0):
    if k not in a: return None
    i = a.index(k); v = a[i + 1:i + 1 + n]; del a[i:i + 1 + n]; return v or True
wl, scale = opt('--waterline'), opt('--scale', 1)
low, phone, ms, strip, size, ui = opt('--low'), opt('--phone'), opt('--ms'), opt('--strip', 2), opt('--size', 2), opt('--ui')
out, specs = a[0], a[1:]; os.makedirs(out, exist_ok=True)
W, H = (int(size[0]), int(size[1])) if size else ((390, 844) if phone else (1440, 810))
ISLES = ['lagoon', 'fort', 'yard', 'pages', 'graves', 'films', 'forge', 'harbour']
JS = r'''async ([spec, free, ms, n, dt, wl, scale]) => {
  const w = __w, s = w.ship, X = w.wild, V = w.cam.position.constructor, one = 1 / 60;
  w.paused = true; w.trip++; w.hold = null; w.fadeTo = w.fade = 1; w.scale = scale; w.resize(); w.keys.clear(); w.t = 100; w.ocean.waves.last = 100; if (X.hunt) { X.hunt.to('none'); X.hunt.hold = X.hunt.hush = X.hunt.danger = 0; X.hunt.rest = 1e9; X.hunt.armed = false; } /* the storm's story keeps out of every shot but its own */
  const run = (k) => { for (let i = 0; i < k; i++) w.step(one); };
  const sail = (x, z, h) => { w.state = { mode: 'sail', isle: null, item: -1, near: null }; s.root.position.set(x, 0, z); s.heading = h; s.speed = s.throttle = 13; s.rudder = 0; w.shotAt = w.t; w.yaw = 0; w.pitch = .16; };
  const isle = (id, k = -1) => { w.state = { mode: 'isle', isle: id, item: -1, near: null }; w.moor(id); if (k >= 0) { w.state = { ...w.state, item: k }; w.pick(w.isles.get(id).items[k], true); } w.fade = w.fadeTo = 1; w.scale = scale; w.resize(); run(1); w.ocean.waves.sea.value = w.sky.now.sea; run(150); }; // the page changes the sea behind its fade
  const G = (id) => w.isles.get(id).group.position;
  const set = {
    title() { w.state = { mode: 'title', isle: null, item: -1, near: null }; s.root.position.set(0, 0, 0); s.heading = .9; s.speed = s.throttle = 3.2; w.move = 1; w.shotAt = w.t; run(150); },
    sail() { const L = G('lagoon'); sail(L.x * .5, L.z * .5, Math.atan2(L.x, -L.z)); run(150); },
    letter() { w.state = { mode: 'letter', isle: null, item: -1, near: null }; s.root.position.set(0, 0, 0); s.heading = .9; s.speed = 2; w.bottle.root.position.set(21, 0, 40); w.shotAt = w.t; run(150); },
    serpent() { X.dutch.t = -1; sail(100, 100, .4); run(1); X.next = 0; run(60 * 7); },
    storm() { run(1); sail(X.squall.x - 170, X.squall.z - 30, 1.75); run(60 * 9); },
    act(name) { run(1); X.hunt.to('none'); X.hunt.rest = 0; X.hunt.armed = true; X.next = 1e9; sail(X.squall.x * 1.0 - 215, X.squall.z - 150, Math.atan2(215, -150)); const at = name.split('+'), order = ['gathering', 'kraken', 'raiders', 'giant', 'escape', 'clear']; run(5); let n = 0; if (at[0] === 'gathering') run(1); else while (X.act !== at[0] && n++ < 60 * 130) w.step(one); run(Math.round(60 * (+at[1] || 0))); },
    spines() { run(1); X.seen.delete('spines'); sail(X.squall.x - 60, X.squall.z - 20, 1.6); run(60 * 7); },
    sky() { sail(1100, 1130, 2.36); run(120); s.root.position.set(1125, 0, 1125); run(300); w.yaw = .5; w.shotAt = w.t; run(3); },
    ball() { const b = X.ball.position; sail(b.x - 60, b.z + 60, .5); run(30); w.hold = { p: [b.x + 4, 3.4, b.z + 9], l: [b.x, 1.6, b.z], fov: 44 }; run(3); },
    dutch() { const g = G('graves'), R = Math.hypot(g.x, g.z), k = (R - 430) / R; sail(g.x * k, g.z * k, Math.atan2(g.x, -g.z)); run(60 * 8); },
    night(sec) { const g = G('harbour'); sail(g.x + 150, g.z + 330, -1.2); run(Math.round(60 * (+sec || 9))); }, // in the quiet water off the harbour, by moonlight
    maid(at) { X.folk.maids.posed = false; X.folk.maids.end(); const g = G('harbour'), [what, sec] = (at || 'gaze+2').split('+'); sail(g.x + 150, g.z + 330, -1.2); const m = X.folk.maids.all[0]; let n = 0; while (!(m.state === what && m.T >= (+sec || 0)) && n++ < 60 * 90) w.step(one); }, // one of the women: glide ride sink rise gaze dive, so many seconds into it
    drake() { isle('forge'); for (let i = 0; i < 400; i++) { w.step(.1); const p = X.drake.g.position.clone().project(w.cam); if (p.z < 1 && Math.abs(p.x) < .5 && Math.abs(p.y) < .72 && X.drake.g.position.z > G('forge').z + 30) break; } },
  };
  if (spec === 'letter' || free?.anchor === 'bottle') await w.bottle.ink();
  let anchor = null;
  if (free) {
    const id = free.anchor, wild = { serpent: () => X.serp.head, spines: () => X.spines.g, drake: () => X.drake.g, sky: () => X.wall.g, ball: () => X.ball, dutch: () => X.dutch.g };
    const cap = (root) => { let r; root.traverse((o) => { if (!r && o.userData.captain) r = o; }); return r; };
    const [story, sec] = id.split('+'), her = () => { const o = w.ship.root.clone(false), m = X.folk.maids.all[0]; o.position.set(m.p.x, m.H, m.p.z); o.rotation.set(0, m.h, 0); o.updateMatrixWorld(); return o; }, fin = (n) => () => { const o = w.ship.root.clone(false), b = X.folk.pod.all[n]; o.position.set(b.p.x, b.H, b.p.z); o.rotation.set(0, b.h, 0); o.updateMatrixWorld(); return o; }, cast = { giant: () => X.giant.g, kraken: () => X.kraken.g, eye: () => X.kraken.head, raiders: () => { const o = w.ship.root.clone(false); const r = X.raiders.ships[0]; o.position.copy(r.p); o.rotation.y = -r.h; o.updateMatrixWorld(); return o; } };
    if (story.startsWith('maid/')) { set.maid(story.slice(5) + '+' + (sec || 0)); X.folk.maids.posed = true; anchor = her(); }
    else if (story === 'dolphin/leap') { set.night(1); const B = X.folk.pod.all; let n = 0, k = -1; for (; n < 60 * 60 && (k < 0 || n < 60 * 9); n++) { s.throttle = s.speed = 6; w.step(one); k = B.findIndex((b) => b.here && b.air && b.v.y > 1 && b.p.y > b.H); } run(Math.round(60 * (+sec || 0))); anchor = fin(k)(); } // one of them just out of the water, the ship going gently
    else if (story.startsWith('dolphin/')) { set.night(sec || 12); anchor = fin(+story.slice(8))(); }
    else if (cast[story]) { set.act((story === 'eye' ? 'kraken' : story) + '+' + (sec || 0)); anchor = cast[story](); }
    else if (wild[id]) { set[id](); anchor = wild[id](); }
    else if (id === 'helm') { set.title(); s.speed = s.throttle = 13; w.state = { ...w.state, mode: 'sail' }; run(60 * 9); anchor = s.root; }
    else if (id === 'ship' || id === 'sea') { set.title(); anchor = s.root; }
    else if (id === 'bottle') { set.letter(); anchor = w.bottle.root; }
    else if (id.startsWith('captain.')) { const k = id.slice(8); if (k === 'ship') { set.title(); anchor = cap(s.root); } else { isle(k); anchor = cap(w.isles.get(k).group); } if (!anchor) throw Error('no captain at ' + k); }
    else { isle(id); anchor = w.isles.get(id).group; }
  } else { const [id, k] = [spec.split('/')[0], spec.split('/')[1]]; if (set[id]) set[id](k); else isle(id, k === undefined ? -1 : +k); }
  if (free) { free.v0 = [...free.v]; if (free.mood) await w.sky.load(free.mood); }
  const aim = () => { if (!free) return; const v = free.v, o = new V(), d = new V(); anchor.updateWorldMatrix(true, false); o.setFromMatrixPosition(anchor.matrixWorld); d.set(0, 0, 1).transformDirection(anchor.matrixWorld); const y = Math.atan2(d.x, d.z), c = Math.cos(y), e = Math.sin(y), at = (x, h, z) => [o.x + x * c + z * e, o.y + h, o.z - x * e + z * c]; if (free.anchor === 'sea') { const p = at(v[0], 0, v[2]), h = w.ocean.waves.height(p[0], p[2]) - o.y; v[1] = free.v0[1] + h; v[4] = free.v0[4] + h; } w.cam.clearViewOffset(); w.hold = { p: at(v[0], v[1], v[2]), l: at(v[3], v[4], v[5]), fov: v[6] || 40, mood: free.mood || undefined, shadow: free.shadow || 60, dof: free.dof || 0 }; };
  const tick = (d) => { aim(); w.step(d); if (w.hold && X.built) X.update(w.t, d, s, w.ocean.waves, w.cam, w.state.mode, w.state.isle, w.calm); aim(); };
  if (free) { for (let i = 0; i < 40; i++) tick(1e-4); if (free.mood) { w.ocean.waves.sea.value = w.sky.now.sea; for (let i = 0; i < 150; i++) tick(one); } } // another weather brings its own sea, and time to break
  const src = document.querySelector('canvas'), shots = [];
  for (let f = 0; f < n; f++) { if (f) for (let i = 0, k = Math.max(1, Math.round(dt * 60)); i < k; i++) tick(dt / k); w.fade = 1; tick(1e-4); w.draw(); tick(1e-4); w.draw(); shots.push(src.toDataURL('image/png')); }
  let cost = null; if (ms) { const gl = w.r.getContext(), p = new Uint8Array(4), T = []; for (let q = 0; q < 6; q++) { const t = performance.now(); for (let i = 0; i < 6; i++) { tick(one); w.draw(); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); T.push((performance.now() - t) / 6); } const I = w.r.info; I.autoReset = false; I.reset(); w.draw(); cost = Math.min(...T).toFixed(1) + ' ms, ' + Math.round(I.render.triangles / 1000) + 'k tris, ' + I.render.calls + ' draws'; I.autoReset = true; }
  if (wl) { // draws the sea again with each pixel's own place in the world for a colour, and asks the CPU about those places
    const M = w.ocean.mesh, m0 = M.material, W = 480, H = 270, T = new w.post.scene.constructor(W, H, { type: 1015, format: 1023, magFilter: 1003, minFilter: 1003 }), m = m0.clone(); m.uniforms = m0.uniforms; m.transparent = false;
    m.fragmentShader = 'precision highp float; in vec3 vP; in vec2 vX; in float vH; out vec4 o; void main(){ o=vec4(vP,gl_FrontFacing?1.:.5); }'; M.material = m; const hid = []; w.scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite) && o !== M && o.visible) { hid.push(o); o.visible = false; } });
    const V0 = w.r.getClearColor(new w.ocean.u.uDeep.value.constructor()), a0 = w.r.getClearAlpha(); w.r.setRenderTarget(T); w.r.setClearColor(0, 0); w.r.clear(); w.r.render(w.scene, w.cam); const px = new Float32Array(W * H * 4); w.r.readRenderTargetPixels(T, 0, 0, W, H, px); w.r.setClearColor(V0, a0); M.material = m0; hid.forEach((o) => (o.visible = true));
    const bins = [[0, 8], [8, 25], [25, 60], [60, 150], [150, 400]].map(([a, b]) => ({ a, b, n: 0, s: 0, q: 0, m: 0 })), c = w.cam.position, sh = w.ship.root.position;
    for (let y = 2; y < H; y += 5) for (let x = 2; x < W; x += 5) { const i = (y * W + x) * 4; if (px[i + 3] !== 1) continue; const X = px[i], Y = px[i + 1], Z = px[i + 2], d = Math.hypot(X - c.x, Y - c.y, Z - c.z), b = bins.find((b) => d >= b.a && d < b.b); if (!b || Math.hypot(X - sh.x, Z - sh.z) < 45) continue; const e = Y - w.ocean.waves.height(X, Z); b.n++; b.s += e; b.q += e * e; b.m = Math.max(b.m, Math.abs(e)); }
    cost = (cost ? cost + ' ' : '') + 'waterline error, drawn minus CPU: ' + bins.filter((b) => b.n).map((b) => `${b.a}-${b.b} m: mean ${(b.s / b.n).toFixed(3)} rms ${Math.sqrt(b.q / b.n).toFixed(3)} worst ${b.m.toFixed(2)} (${b.n})`).join(' | '); }
  return [shots, cost]; }'''
need = {(s.split('=')[1].split(':')[0] if '=' in s else s).split('/')[0] for s in specs}
need = {n.replace('captain.', '') for n in need}; need = {{'drake': 'forge', 'dutch': 'graves', 'sail': 'lagoon', 'night': 'harbour', 'maid': 'harbour', 'dolphin': 'harbour'}.get(n, n) for n in need}
isles = [i for i in ISLES if i in need]; need = {n.split('+')[0] for n in need}; wild = need & {'act', 'giant', 'kraken', 'eye', 'raiders', 'serpent', 'storm', 'spines', 'sky', 'ball', 'forge', 'graves', 'harbour'}
lock = open('/tmp/pirate-shoot.lock', 'w'); fcntl.flock(lock, fcntl.LOCK_EX)
import re, subprocess, time
for _ in range(40):  # and only when there is memory for it
    if int(re.search(r'free percentage: (\d+)', subprocess.run(['memory_pressure'], capture_output=True, text=True).stdout)[1]) >= 25: break
    time.sleep(5)
#  # one browser at a time: 8 GB
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': W, 'height': H}, has_touch=bool(phone), is_mobile=bool(phone)); L = []; bad = False
    pg.on('console', lambda m: L.append(m.text[:900]) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: L.append('PAGEERR ' + str(e)[:600]))
    pg.goto(f"{os.environ.get('SITE','http://localhost:3100')}/?q={'low' if low else 'high'}")
    try: pg.wait_for_function('([i,x])=>window.__w&&__w.fade>.5&&i.every(k=>__w.isles.has(k))&&(!x||__w.wild.built)', arg=[isles, bool(wild)], timeout=90000)
    except Exception: print('LOAD FAILED', list(dict.fromkeys(L))[:6]); b.close(); sys.exit(1)
    pg.add_style_tag(content='nextjs-portal{display:none!important}'); pg.wait_for_timeout(500)
    for s in specs:
        try: pg.wait_for_function('([i,x])=>window.__w&&__w.fade>.5&&i.every(k=>__w.isles.has(k))&&(!x||__w.wild.built)', arg=[isles, bool(wild)], timeout=90000)  # someone else saving a file reloads the page
        except Exception: pass
        name, free = s.replace('/', '_'), None
        if '=' in s:
            name, r = s.split('=', 1); k, v = r.split(':'); v = v.split(',')
            free = dict(anchor=k, v=[float(x) for x in v[:7]], mood=v[7] if len(v) > 7 else '', shadow=float(v[8]) if len(v) > 8 else 0, dof=float(v[9]) if len(v) > 9 else 0)
        try:
            shots, cost = pg.evaluate(JS, [s, free, bool(ms), int(strip[0]) if strip else 1, float(strip[1]) if strip else 0, bool(wl), float(scale[0]) if scale else 1])
        except Exception as e: print(name, 'FAILED', str(e)[:300]); bad = True; continue
        for i, u in enumerate(shots):
            f = f"{out}/{name}{'_%02d' % i if strip else ''}.png"; open(f, 'wb').write(base64.b64decode(u.split(',')[1]))
        if ui: # the page's own state, so the words match the picture
            pg.evaluate("()=>{__w.onState?.(__w.state);__w.paused=false}"); pg.wait_for_timeout(1200); pg.screenshot(path=f'{out}/{name}.png')
        print(name, cost or 'ok', flush=True)
    log = [l for l in dict.fromkeys(L) if 'DevTools' not in l]; print('LOG', log[:6]); b.close(); sys.exit(1 if bad else 0)
