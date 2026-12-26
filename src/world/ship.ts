import * as THREE from "three";
import { model } from "./assets";
import { canvasTexture, halo, lamp } from "./isles/common";
import { THRU, U, clamp, damp, lerp, rng, weather } from "./shared";
import type { Waves } from "./waves";

/** The black flag: a skull over a pair of angle brackets where the bones would be. Frayed where it cracks. */
const jolly = () => canvasTexture(768, 494, (c) => {
  const r = rng(11); c.fillStyle = "#0d0d0e"; c.fillRect(0, 0, 768, 494);
  for (let i = 0; i < 240; i++) { c.fillStyle = r() > 0.5 ? "rgba(70,62,52,.07)" : "rgba(0,0,0,.12)"; c.beginPath(); c.ellipse(r() * 768, r() * 494, 10 + r() * 70, 6 + r() * 30, r() * 3, 0, 7); c.fill(); }
  c.fillStyle = c.strokeStyle = "#ddd3bb"; c.save(); c.translate(372, 214);
  c.beginPath(); c.ellipse(0, -30, 98, 92, 0, 0, 7); c.fill(); c.beginPath(); c.roundRect(-56, 26, 112, 74, 18); c.fill();
  c.fillStyle = "#0c0c0d"; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 40, -18, 27, 31, s * 0.2, 0, 7); c.fill(); } c.beginPath(); c.moveTo(0, 12); c.lineTo(-14, 40); c.lineTo(14, 40); c.fill(); for (const x of [-28, 0, 28]) c.fillRect(x - 3, 64, 6, 36);
  c.lineWidth = 27; c.lineCap = c.lineJoin = "round"; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 158, 28); c.lineTo(s * 236, 104); c.lineTo(s * 158, 180); c.stroke(); } c.beginPath(); c.moveTo(42, 134); c.lineTo(-42, 226); c.stroke(); c.restore();
  c.globalAlpha = 0.16; c.lineWidth = 1; c.strokeStyle = "#000"; for (let x = 0; x < 768; x += 5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 494); c.stroke(); } c.globalAlpha = 1;
  c.fillStyle = "#2a2724"; c.fillRect(0, 0, 16, 494); c.globalCompositeOperation = "destination-out"; let d = 14; for (let y = -4; y < 498; ) { const h = 5 + r() * 16; d = THREE.MathUtils.clamp(d + (r() - 0.5) * 34, 4, 58) + (r() > 0.93 ? 34 : 0); c.beginPath(); c.moveTo(770, y); c.lineTo(768 - d, y + h * r()); c.lineTo(768 - d * 0.7, y + h); c.lineTo(770, y + h); c.fill(); y += h; }
  for (const [x, y, q] of [[640, 120, 9], [604, 392, 13]]) { c.beginPath(); c.ellipse(x, y, q, q * 0.7, 0.5, 0, 7); c.fill(); }
});

/** A sheet of 240 points held at the hoist and thrown about by the wind. It lags in a turn and cracks at the fly, because nothing tells it how to look. */
class Flag {
  mesh: THREE.Mesh; private p: Float32Array; private o: Float32Array; private nr: Float32Array; private links: number[] = []; private turned?: number;
  private readonly n = 20; private readonly m = 12;
  constructor(readonly w: number, readonly h: number) {
    const { n, m } = this, g = new THREE.PlaneGeometry(w, h, n - 1, m - 1); this.p = (g.getAttribute("position") as THREE.BufferAttribute).array as Float32Array; this.nr = (g.getAttribute("normal") as THREE.BufferAttribute).array as Float32Array; this.o = this.p.slice();
    const a = w / (n - 1), b = h / (m - 1); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (i < n - 1) this.links.push(k, k + 1, a); if (j < m - 1) this.links.push(k, k + n, b); if (i < n - 1 && j < m - 1) { const e = Math.hypot(a, b); this.links.push(k, k + n + 1, e, k + 1, k + n, e); } if (i < n - 2) this.links.push(k, k + 2, -a * 2); }
    this.mesh = new THREE.Mesh(g, weather(new THREE.MeshStandardMaterial({ map: jolly(), roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5 }), (h) => { h.fragmentShader = h.fragmentShader.replace("#include <opaque_fragment>", "{ vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.08,1.,.86)*uSunCol*max(0.,-dot(nv,uSunDir))*.24; }\n#include <opaque_fragment>"); }, "flag")); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.layers.enable(1);
  }
  /** Top and foot of the hoist, and the wind, in world axes measured from the ship. */
  step(dt: number, t: number, top: THREE.Vector3, foot: THREE.Vector3, wx: number, wz: number, heading: number, gust: number) {
    const { n, m, p, o, nr, links } = this, d = this.turned === undefined ? 9 : Math.atan2(Math.sin(heading - this.turned), Math.cos(heading - this.turned)); this.turned = heading;
    if (Math.abs(d) > 0.4) { const l = Math.hypot(wx, wz) || 1; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3, e = j / (m - 1), s = (i / (n - 1)) * this.w * 0.96; p[k] = o[k] = top.x + (foot.x - top.x) * e + (wx / l) * s; p[k + 1] = o[k + 1] = top.y + (foot.y - top.y) * e; p[k + 2] = o[k + 2] = top.z + (foot.z - top.z) * e + (wz / l) * s; } } // a cut: start again already flying
    const steps = Math.min(8, Math.max(1, Math.round(dt * 120))), h = Math.min(dt / steps, 1 / 60), l = Math.hypot(wx, wz) || 1, sx = -wz / l, sz = wx / l; if (h < 1e-3) return;
    for (let q = 0; q < steps; q++) {
      const T = t - dt + (q + 1) * h;
      for (let j = 0; j < m; j++) for (let i = 1; i < n; i++) {
        const k = (j * n + i) * 3, u = i / (n - 1), y = j / (m - 1), g = gust * (3.1 * Math.sin(u * 7.5 - T * 7.3 + y * 1.4) + 1.9 * Math.sin(u * 13 - T * 11.9 - y * 2.7) + 1.4 * Math.sin(T * 1.13 + y)), vx = (p[k] - o[k]) / h, vy = (p[k + 1] - o[k + 1]) / h, vz = (p[k + 2] - o[k + 2]) / h;
        const rx = wx + sx * g - vx, ry = gust * 0.9 * Math.sin(T * 2.1 + u * 5) - vy, rz = wz + sz * g - vz, f = (nr[k] * rx + nr[k + 1] * ry + nr[k + 2] * rz) * 3.4, c = 0.75, hh = h * h;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2]; p[k] += vx * h + (nr[k] * f + rx * c) * hh; p[k + 1] += vy * h + (nr[k + 1] * f + ry * c - 5.2) * hh; p[k + 2] += vz * h + (nr[k + 2] * f + rz * c) * hh;
      }
      for (let j = 0; j < m; j++) { const k = j * n * 3, e = j / (m - 1); p[k] = o[k] = top.x + (foot.x - top.x) * e; p[k + 1] = o[k + 1] = top.y + (foot.y - top.y) * e; p[k + 2] = o[k + 2] = top.z + (foot.z - top.z) * e; }
      for (let r = 0; r < 5; r++) for (let i = 0; i < links.length; i += 3) {
        const a = links[i] * 3, b = links[i + 1] * 3, L = Math.abs(links[i + 2]), X = p[b] - p[a], Y = p[b + 1] - p[a + 1], Z = p[b + 2] - p[a + 2], D = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-6; let e = (D - L) / D; if (links[i + 2] < 0) e = e < 0 ? e * 0.05 : 0; // stiff along the thread, soft to fold
        const A = links[i] % n === 0 ? 0 : links[i + 1] % n === 0 ? 1 : 0.5, B = links[i + 1] % n === 0 ? 0 : 1 - A; p[a] += X * e * A; p[a + 1] += Y * e * A; p[a + 2] += Z * e * A; p[b] -= X * e * B; p[b + 1] -= Y * e * B; p[b + 2] -= Z * e * B;
      }
      this.normals();
    }
    const G = this.mesh.geometry; G.getAttribute("position").needsUpdate = G.getAttribute("normal").needsUpdate = true;
  }
  private normals() { const { n, m, p, nr } = this; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3, a = (j * n + Math.min(n - 1, i + 1)) * 3, b = (j * n + Math.max(0, i - 1)) * 3, c = (Math.max(0, j - 1) * n + i) * 3, d = (Math.min(m - 1, j + 1) * n + i) * 3, ax = p[a] - p[b], ay = p[a + 1] - p[b + 1], az = p[a + 2] - p[b + 2], bx = p[c] - p[d], by = p[c + 1] - p[d + 1], bz = p[c + 2] - p[d + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z) || 1; nr[k] = x / l; nr[k + 1] = y / l; nr[k + 2] = z / l; } }
}

/** Finds each sail in the scan and writes, for every point of it: across (-1..1), up (0..1), how far it may move, and its own rhythm. */
function rig(m: THREE.Mesh) {
  const p = m.geometry.getAttribute("position"), n = p.count, idx = m.geometry.index!, at = new Float32Array(n * 3), v = new THREE.Vector3(), up = Array.from({ length: n }, (_, i) => i), top = (a: number) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, same = new Map<string, number>(), out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(at, i * 3); const k = `${Math.round(v.x * 200)},${Math.round(v.y * 200)},${Math.round(v.z * 200)}`, q = same.get(k); if (q === undefined) same.set(k, i); else up[top(i)] = top(q); }
  for (let i = 0; i < idx.count; i += 3) { const a = top(idx.getX(i)); up[top(idx.getX(i + 1))] = a; up[top(idx.getX(i + 2))] = a; }
  const sails = new Map<number, number[]>(); for (let i = 0; i < n; i++) { const r = top(i); const l = sails.get(r); if (l) l.push(i); else sails.set(r, [i]); }
  for (const l of sails.values()) { let lo = 1e9, hi = -1e9; for (const i of l) { lo = Math.min(lo, at[i * 3 + 1]); hi = Math.max(hi, at[i * 3 + 1]); } const wide = new Float32Array(9).fill(0.1), H = hi - lo || 1; for (const i of l) { const b = Math.round(((at[i * 3 + 1] - lo) / H) * 8); wide[b] = Math.max(wide[b], Math.abs(at[i * 3])); } for (const i of l) { const y = (at[i * 3 + 1] - lo) / H, b = y * 8, c = Math.min(7, Math.floor(b)); out.set([clamp(at[i * 3] / lerp(wide[c], wide[c + 1], b - c), -1, 1), y, H > 2 ? 1 : 0.1, (lo * 1.7) % 6.28], i * 4); } }
  m.geometry.setAttribute("aSail", new THREE.BufferAttribute(out, 4));
}
const low = (n: string) => /hull|aft/.test(n);
/** Pinned along the yard and at both lower corners, free everywhere else. */
const BLOW = `uniform float uTime,uFill,uLuff,uUnit; attribute vec4 aSail;
  float blow(vec2 q){ float t=uTime,h=aSail.w,b=(1.-q.x*q.x)*(1.-q.y*q.y*q.y); return aSail.z*(b*(uFill*.5+.075*sin(t*.83+h)+.045*sin(q.x*3.+q.y*5.-t*2.1+h))+uLuff*(1.-q.y)*(.3+.7*b)*(.17*sin(q.x*5.+q.y*3.-t*7.7+h)+.1*sin(q.x*11.-t*12.1+h))*min(1.,3.*(1.-abs(q.x))+q.y)+.05*q.x*q.x*q.x*q.x*sin(3.14159*q.y)*sin(q.y*9.-t*5.3+h)); }`;

const LOCAL = new THREE.Ray(), HULL = new THREE.Box3(new THREE.Vector3(-4.6, 1, -18), new THREE.Vector3(4.6, 9, 18.3)), MASTS = new THREE.Box3(new THREE.Vector3(-4, 9, -11), new THREE.Vector3(4, 24, 12));
export class Ship {
  root = new THREE.Group();
  /** Everything that rocks with the hull. */
  body = new THREE.Group();
  heading = 0; // radians, 0 = -z
  speed = 0;
  throttle = 0;
  /** Running for her life: how far past her best speed she is, 0 to 1. */
  rush = 0;
  rudder = 0;
  /** How far the stem is under, in metres; less than nothing when it hangs in the air. And how hard it last came down, 0 to 1, dying away. */
  dip = 0; slam = 0;
  /** How far she lies over, in radians. */
  get tilt() { return this.roll; }
  /** Less motion, for people who asked. */
  still = false;
  /** Lamplight, against the exposure of the hour. Set by the world. */
  glow = { value: 1 };
  private y = 0; private vy = 0; private pitch = 0; private roll = 0; private vr = 0; private vp = 0;
  private hull = { value: new THREE.Matrix4() }; private line = { value: new THREE.Vector4() }; private fill = { value: 0 }; private luff = { value: 0 };
  private flag?: Flag; private head = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private wind = 0; private lamps: THREE.Object3D[] = [];

  constructor() { this.root.add(this.body); }

  private ready?: Promise<unknown>;
  load() { return (this.ready ??= this.build()); }
  private async build() {
    const g = (await model("ship_pinnace")).clone(true); g.updateMatrixWorld(true);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      const s = m.material as THREE.MeshStandardMaterial, name = m.name + s.name;
      if (/interior/.test(name)) { m.castShadow = false; m.layers.disable(1); } // nobody sees below decks in a mirror
      if (/deck/.test(name)) m.layers.disable(1);
      if (/sail/i.test(name)) {
        rig(m); const unit = { value: 1 / m.getWorldScale(this.a).z }, u = (sh: THREE.WebGLProgramParametersWithUniforms) => { sh.uniforms.uFill = this.fill; sh.uniforms.uLuff = this.luff; sh.uniforms.uUnit = unit; sh.uniforms.uTime = U.uTime; sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + BLOW).replace("#include <begin_vertex>", "vec3 transformed=position; transformed.z+=blow(aSail.xy)*uUnit;"); };
        const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.onBeforeCompile = u; d.customProgramCacheKey = () => "sail-shadow"; m.customDepthMaterial = d;
        s.side = THREE.DoubleSide;
        // canvas is thin: low sun should glow through it
        weather(s, (sh) => {
          u(sh); sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n{ float b0=blow(aSail.xy); objectNormal=normalize(objectNormal-vec3((blow(aSail.xy+vec2(.06,0.))-b0)/(.06*3.6),(blow(aSail.xy+vec2(0.,.06))-b0)/(.06*4.8),0.)*objectNormal.z*1.4); }");
          sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
            { ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); float back=max(0.,-dot(nv,uSunDir)*sign(dot(nv,normalize(cameraPosition-vAirPos))));
              outgoingLight+=diffuseColor.rgb*vec3(1.1,.98,.8)*uSunCol*back*thru*.26; }
            #include <opaque_fragment>`);
        }, "sail");
      } else if (/hull|aft|details/.test(name)) weather(s, (sh) => {
        sh.uniforms.uHull = this.hull; sh.uniforms.uLine = this.line; sh.uniforms.uLamp = this.glow; const lo = low(name);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform mat4 uHull; uniform vec4 uLine; uniform float uLamp;").replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
          float pane=smoothstep(.38,.22,roughnessFactor); vec3 hp=(uHull*vec4(vAirPos,1.)).xyz;
          ${lo ? `if(hp.y<5.2){ float n=fbm(vec2(hp.z*.85,hp.y*2.1)), m=vn(vec2(hp.z*7.,hp.y*9.)), lum=dot(diffuseColor.rgb,vec3(.33)), up=vAirPos.y-uLine.x+hp.z*uLine.y-hp.z*hp.z*uLine.z-hp.x*uLine.w;
            // tar below the wales, weed and barnacles where she is always wet
            float tar=smoothstep(2.75,2.3,hp.y+.5*(n-.5)), weed=smoothstep(2.35,1.5,hp.y+1.1*(n-.5)); vec3 c=vec3(.034,.029,.024)*(.45+1.5*n+.9*min(lum,.6)); c=mix(c,vec3(.03,.043,.016)*(.5+1.5*m),weed*.8); c=mix(c,vec3(.24,.23,.19),smoothstep(.71,.8,m+.12*(n-.5))*weed*.7); diffuseColor.rgb=mix(diffuseColor.rgb,c,tar); metalnessFactor*=1.-tar;
            float wet=1.-smoothstep(.1,.35+1.5*n*n,up); diffuseColor.rgb*=1.-.55*wet; roughnessFactor=mix(mix(roughnessFactor,.8,tar),.2,wet*.85); }` : ""}`)
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          if(pane>0.){ float who=h12(floor(vec2(hp.x*1.05+.5,hp.y*.55))+floor(hp.z*.5)), top=smoothstep(8.2,8.4,hp.y); totalEmissiveRadiance+=vec3(1.,.44,.13)*pane*uLamp*(.5+.85*vn(hp.xy*vec2(3.1,2.3)+hp.z*2.))*mix(step(.24,who)*(.25+.5*who)*(.92+.08*sin(uTime*(.6+.5*who)+who*40.)),2.6+.1*sin(uTime*4.1+hp.x)*sin(uTime*2.3),top); }`);
      }, "hull" + (low(name) ? 1 : 0));
    });
    g.rotation.y = Math.PI; // the scan faces +z
    this.body.add(g);
    // the masthead is wherever the rigging is tallest
    g.updateMatrixWorld(true);
    const top = this.head.set(0, -1, 0), v = new THREE.Vector3(), inv = this.body.matrixWorld.clone().invert();
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !/rigging/.test(m.name)) return; const p = m.geometry.getAttribute("position"); for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); if (v.y > top.y) top.copy(v); } });
    this.flag = new Flag(4.2, 2.7); this.body.add(this.flag.mesh);
    // the two great lanterns on the taffrail, and one light between them for the captain to stand in
    const l = lamp(0xff9c45, 8, 13, 0.1); l.position.set(0, 9.2, 16.4); this.body.add(l); this.lamps.push(l); for (const x of [-1.76, 1.76]) { const h = halo(0xff9440, 2.9, 0.5); h.position.set(x, 9.42, 17.47); h.layers.enable(1); this.body.add(h); this.lamps.push(h); }
    return g;
  }

  /** Is the pointer on her? One box for the hull, one for the masts and canvas. */
  under(ray: THREE.Ray) { const r = LOCAL.copy(ray).applyMatrix4(this.hull.value); return r.intersectsBox(HULL) || r.intersectsBox(MASTS); }
  /** Heels her over: a gun has gone off on one side. */
  kick(side: number) { this.vr += side * 0.05; }
  get fx() { return Math.sin(this.heading); }
  get fz() { return -Math.cos(this.heading); }

  update(dt: number, t: number, waves: Waves) {
    const p = this.root.position;
    this.speed = damp(this.speed, this.throttle, this.rush > 0 || this.speed > 26 ? 0.95 : 0.55, dt);
    this.heading += this.rudder * dt * 0.34 * clamp(this.speed / 9, 0.12, 1);
    p.x += this.fx * this.speed * dt;
    p.z += this.fz * this.speed * dt;
    const at = (f: number, s: number) => waves.height(p.x + this.fx * f - this.fz * s, p.z + this.fz * f + this.fx * s, t);
    const bow = at(14, 0), stern = at(-14, 0), port = at(0, -5), star = at(0, 5), mid = at(0, 0);
    const ty = (bow + stern + port + star + mid) / 5;
    // sprung, so it has weight and arrives late; running, she is through the short waves before they can lift her
    const run = clamp((this.speed - 16) / 22, 0, 1), soft = 1 - 0.38 * run;
    this.vy += ((ty - this.y) * 5 * soft - this.vy * 2.6 * Math.sqrt(soft)) * dt; this.y += this.vy * dt;
    this.vp += ((Math.atan2(bow - stern, 28) * 0.9 + 0.022 * run - this.pitch) * 4 * soft - this.vp * 2.4 * Math.sqrt(soft)) * dt; this.pitch += this.vp * dt;
    { const dip = at(17, 0) - (this.y + 17 * Math.sin(this.pitch)), v = dt > 1e-4 ? (dip - this.dip) / dt : 0; this.dip = dip; this.slam = Math.max(0, this.slam - dt * (0.5 + this.slam * 1.6)); // she comes down off a crest: the sea stops her bow, takes some of her way, and throws itself over it
      if (v > 2.6 && dip > 0.5 && this.slam < 0.25 && !this.still) { const k = clamp((v - 2.2) / 5, 0.15, 1); this.slam = k; this.vp += 0.05 * k; this.vy += 0.55 * k; this.speed *= 1 - 0.05 * k; } }
    const heel = -this.rudder * 0.09 * clamp(this.speed / 12, 0, 1.3 + 0.8 * run) - 0.035;
    this.vr += ((Math.atan2(port - star, 10) * (0.55 + (this.still ? 0 : 0.5) * waves.gale.value) * (1 - 0.3 * run) + heel - this.roll) * 2.4 - this.vr * 1.5) * dt; this.roll += this.vr * dt;
    p.y = this.y - 1.75; // the scan's keel depth leaves her riding high
    this.root.rotation.set(0, -this.heading, 0);
    this.body.rotation.set(this.pitch, 0, this.roll);
    // what the hull, the canvas and the flag need to know
    this.body.updateWorldMatrix(true, false); this.hull.value.copy(this.body.matrixWorld).invert(); this.line.value.set(mid, (bow - stern) / 28, ((bow + stern) / 2 - mid) / 196, (star - port) / 10);
    this.fill.value = damp(this.fill.value, clamp(this.speed / 13, 0, 1.4 + 0.5 * this.rush) * 1.1 - 0.45 - Math.abs(this.rudder) * 0.35, 0.9, dt); this.luff.value = damp(this.luff.value, this.still ? 0 : clamp(Math.abs(this.rudder) * 0.9 + (this.speed < 1 ? 0.12 : 0), 0, 1), 1.4, dt);
    for (const l of this.lamps) { if (l.userData.flicker) { l.userData.flicker(t, this.glow.value); l.children[1].visible = false; } else (l as THREE.Sprite).material.opacity = 0.96 + 0.04 * Math.sin(t * 4.1 + l.position.x) * Math.sin(t * 2.3); }
    if (this.flag) { // the wind comes over the quarter, where the sails say it does, and is slower to turn than she is
      const want = this.heading + 0.5, d = Math.atan2(Math.sin(want - this.wind), Math.cos(want - this.wind)); this.wind += Math.abs(d) > 0.7 ? d : d * (1 - Math.exp(-0.8 * dt)); const w = 6.5 + this.speed * 0.25 + (this.still ? 0 : 1.2 * Math.sin(t * 0.37)), M = this.body.matrixWorld, h = this.head, R = this.flag;
      this.a.set(h.x, h.y - 0.25, h.z).applyMatrix4(M).sub(p); this.b.set(h.x, h.y - 0.25 - R.h, h.z).applyMatrix4(M).sub(p); R.step(dt, t, this.a, this.b, Math.sin(this.wind) * w, -Math.cos(this.wind) * w, this.heading, this.still ? 0.35 : 1);
      R.mesh.matrix.makeTranslation(p.x, p.y, p.z).premultiply(this.hull.value); R.mesh.matrixWorldNeedsUpdate = true;
    }
  }
}
