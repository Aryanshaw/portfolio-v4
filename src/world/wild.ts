import * as THREE from "three";
import { model } from "./assets";
import { specks } from "./fx";
import { canvasTexture, halo } from "./isles/common";
import { Flame } from "./lights";
import { isle } from "./layout";
import { FOG, NOISE, SKY, U, clamp, damp, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

export type Sight = "serpent" | "spines" | "drake" | "sky" | "ball" | "dutchman" | "spout";
export const SIGHTS: Sight[] = ["serpent", "spines", "drake", "sky", "ball", "dutchman", "spout"];
type V = THREE.Vector3; const V3 = THREE.Vector3;
const mat = (c: number, r: number, o: THREE.MeshStandardMaterialParameters = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o }); m.userData.rim = 0.9; return weather(m); };
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, into: THREE.Object3D, p?: [number, number, number], r?: [number, number, number]) => { const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = true; o.layers.enable(1); o.frustumCulled = false; into.add(o); return o; };
const flat = (pts: [number, number][], depth = 0.12) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); };

/** A long body laid along a moving line, rebuilt every frame. */
class Body {
  geo = new THREE.BufferGeometry(); private pos: Float32Array; private nor: Float32Array;
  constructor(private n: number, private k: number, belly: THREE.Color, back: THREE.Color) {
    this.pos = new Float32Array(n * k * 3); this.nor = new Float32Array(n * k * 3); const col = new Float32Array(n * k * 3), idx: number[] = [], c = new THREE.Color();
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = (j / k) * 6.283, b = smooth(-Math.cos(a), 0.25, 0.62); c.copy(back).lerp(belly, b).multiplyScalar(b > 0.5 ? (i % 2 ? 0.82 : 1) : 0.84 + 0.32 * ((i + j) % 2)); col.set([c.r, c.g, c.b], (i * k + j) * 3); if (i < n - 1) { const o = i * k + j, q = i * k + ((j + 1) % k); idx.push(o, q, o + k, q, q + k, o + k); } }
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3)); this.geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); this.geo.setIndex(idx);
  }
  lay(at: (i: number, out: V) => number) {
    const p = Array.from({ length: this.n }, () => new V3()), r = p.map((q, i) => at(i, q)), d = new V3(), s = new V3(), u = new V3(), up = new V3(0, 1, 0);
    for (let i = 0; i < this.n; i++) { d.copy(p[Math.min(i + 1, this.n - 1)]).sub(p[Math.max(i - 1, 0)]).normalize(); s.crossVectors(d, up).normalize(); u.crossVectors(s, d); for (let j = 0; j < this.k; j++) { const a = (j / this.k) * 6.283, c = Math.cos(a), e = Math.sin(a), o = (i * this.k + j) * 3, x = u.x * c + s.x * e, y = u.y * c + s.y * e, z = u.z * c + s.z * e; this.nor[o] = x; this.nor[o + 1] = y; this.nor[o + 2] = z; this.pos[o] = p[i].x + x * r[i]; this.pos[o + 1] = p[i].y + y * r[i]; this.pos[o + 2] = p[i].z + z * r[i]; } }
    this.geo.getAttribute("position").needsUpdate = this.geo.getAttribute("normal").needsUpdate = true; return p;
  }
}

/** Everything out here that isn't an island. */
export class Wild {
  root = new THREE.Group();
  seen = new Set<Sight>(); onSight?: (s: Sight) => void;
  /** Where the squall is, and how deep in it the ship is, 0 to 1. */
  squall = new V3(0, 0, 0); storm = 0;
  /** Whatever deserves a turn of the head. */
  look: V | null = null; private bolt = 9; private flash = 0; thunder?: () => void; private grip = 0;
  private stare = new Map<Sight, number>(); private spouts: THREE.Mesh[] = []; private rain!: THREE.Points; private rainK!: THREE.IUniform;
  private serp = { g: new THREE.Group(), head: new THREE.Group(), jaw: new THREE.Group(), body: new Body(64, 14, new THREE.Color(0xe6d9a8), new THREE.Color(0x15507f)), t: -1, o: new V3(), d: new V3() };
  private spines = { g: new THREE.Group(), glow: [] as THREE.MeshStandardMaterial[], t: 0 };
  private drake = { g: new THREE.Group(), l: [] as THREE.Group[], r: [] as THREE.Group[], fire: new THREE.Group(), light: null as Flame | null };
  private wall = { g: new THREE.Group(), on: false, k: 0, m: null as THREE.Material | null }; private ball = new THREE.Group(); private dutch = { g: new THREE.Group(), t: -1, d: new V3(), m: [] as THREE.MeshStandardMaterial[] }; private next = 14;

  private built = false; private out = false;
  async build(tick: () => Promise<unknown>) {
    this.root.add(this.serp.g, this.spines.g, this.drake.g, this.wall.g, this.ball, this.dutch.g); for (const g of [this.serp.g, this.spines.g, this.wall.g, this.dutch.g]) g.visible = false;
    this.makeSpouts(); this.makeSerpent(); await tick(); this.makeSpines(); this.makeDrake(); await tick(); this.makeWall(); this.makeBall(); await tick(); await this.makeDutch();
    for (const k of SIGHTS) if (localStorage.getItem("seen-" + k)) this.seen.add(k);
    this.built = true;
  }

  private makeSpouts() {
    const g = new THREE.CylinderGeometry(1, 1, 1, 34, 44, true); g.translate(0, 0.5, 0);
    const make = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, k: { value: 0 } },
      vertexShader: "uniform float uTime; varying vec2 q; varying vec3 vP,vN; void main(){ q=uv; float y=position.y, R=mix(4.2,46.,pow(y,2.3))+9.*exp(-y*26.); float a=atan(position.z,position.x); vec3 c=vec3(sin(y*3.1+uTime*.5)*9.*y+sin(y*7.-uTime*.9)*2.*y,y*150.,cos(y*2.6+uTime*.42)*8.*y); vec3 p=c+vec3(cos(a)*R,0.,sin(a)*R)*(1.+.09*sin(a*5.+y*26.-uTime*6.)); vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=vec3(cos(a),0.,sin(a)); gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: `uniform float uTime,k; uniform vec3 uSunDir,uSunCol; varying vec2 q; varying vec3 vP,vN; ${NOISE}${SKY}${FOG} void main(){ vec2 s=vec2(q.x*7.+q.y*5.-uTime*1.5,q.y*9.-uTime*.7); float n=fbm(s*3.)*.6+fbm(s*vec2(9.,3.))*.4; float e=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vP))),1.2); float foot=exp(-q.y*24.); float a=smoothstep(.2,.56,n+(1.-e)*.3)*smoothstep(1.,.6,q.y)*.93; vec3 c=sky(vec3(0.,1.,0.),7.)*(.1+.5*n*n+.34*e)+vec3(.5)*foot*(.3+n)*length(uSunCol)*.12; gl_FragColor=vec4(applyAir(c,cameraPosition,vP),a*k); }` });
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(g, make()); o.frustumCulled = false; o.renderOrder = 7; o.layers.enable(1); o.visible = false; o.scale.setScalar(i ? 0.72 : 1); this.spouts.push(o); this.root.add(o); }
    this.rain = specks(6000, [60, 30, 60], { color: 0xa9c4dc, power: 0.2, size: 0.3, vel: [9, -34, 4], wander: 0, streak: true }); this.rainK = (this.rain.material as THREE.ShaderMaterial).uniforms.k; this.rain.visible = false; this.root.add(this.rain);
  }

  private makeSerpent() {
    const s = this.serp, skin = mat(0xffffff, 0.34, { vertexColors: true }), blue = mat(0x15507f, 0.36), cream = mat(0xe6d9a8, 0.55), dark = mat(0x0a2338, 0.4), white = mat(0xf4efe0, 0.4), red = mat(0x7a1412, 0.6), eye = weather(new THREE.MeshStandardMaterial({ color: 0x200000, emissive: 0xff3a20, emissiveIntensity: 3 })), h = s.head;
    mesh(s.body.geo, skin, s.g); s.g.add(h);
    const skull = new THREE.SphereGeometry(1, 26, 18); skull.scale(1.5, 1.25, 2.1); mesh(skull, blue, h); const snout = new THREE.SphereGeometry(1, 24, 16); snout.scale(1.35, 0.72, 1.35); mesh(snout, blue, h, [0, -0.05, 1.75]);
    h.add(s.jaw); s.jaw.position.set(0, -0.55, 0.3); const low = new THREE.SphereGeometry(1, 24, 14, 0, 6.283, Math.PI * 0.45, Math.PI * 0.55); low.scale(1.3, 0.95, 2.4); mesh(low, cream, s.jaw, [0, 0.15, 0.75]); const mouth = new THREE.SphereGeometry(1, 18, 10); mouth.scale(1.05, 0.28, 2.0); mesh(mouth, red, h, [0, -0.52, 0.95]);
    for (const x of [-1, 1]) { mesh(new THREE.ConeGeometry(0.16, 0.75, 9), white, h, [x * 0.72, -0.62, 2.55], [Math.PI, 0, 0]); mesh(new THREE.ConeGeometry(0.15, 0.7, 9), white, s.jaw, [x * 0.8, 0.42, 2.35]); for (let k = 0; k < 3; k++) mesh(new THREE.ConeGeometry(0.1, 0.36, 7), white, h, [x * (1.05 - k * 0.03), -0.45, 1.9 - k * 0.55], [Math.PI, 0, 0]);
      mesh(new THREE.SphereGeometry(0.24, 14, 10), eye, h, [x * 1.24, 0.42, 1.02]); mesh(flat([[0, 0], [2.6, 1.7], [2.0, 0.6], [2.9, 0.1], [1.9, -0.4], [2.2, -1.2], [0.2, -0.7]], 0.1), cream, h, [x * 1.2, 0.1, -0.5], [0, x > 0 ? 0.55 : Math.PI - 0.55, 0.12]);
      const w = new THREE.CatmullRomCurve3([new V3(x * 0.9, -0.1, 2.5), new V3(x * 2.1, 0.5, 3.2), new V3(x * 3.2, -0.5, 1.7), new V3(x * 3.9, -1.5, -0.7)]); mesh(new THREE.TubeGeometry(w, 26, 0.075, 7), cream, h); }
    mesh(flat([[-0.35, 0], [-1.5, 2.6], [-0.6, 1.7], [0, 3.7], [0.6, 1.7], [1.5, 2.6], [0.35, 0]], 0.24), dark, h, [0, 0.95, 0.35], [-0.42, 0, 0]);
  }

  private makeSpines() {
    const s = this.spines, bone = (g: number) => { const m = mat(0x15181a, 0.7, { emissive: 0x4fd6ff, emissiveIntensity: 0 }); s.glow[g] = m; return m; };
    const leaf: [number, number][] = [[-1, 0], [-1.35, 0.9], [-0.95, 1.05], [-1.2, 1.95], [-0.62, 1.8], [-0.62, 2.8], [-0.16, 2.5], [0.12, 3.6], [0.36, 2.4], [0.86, 2.55], [0.7, 1.7], [1.25, 1.65], [0.95, 0.9], [1.3, 0.55], [1, 0]];
    for (let i = 0; i < 15; i++) { const u = i / 14, h = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.06 + 0.05)), 1.25) * 4.4 + 0.5, m = bone(i); for (const x of [0, -1, 1]) { const o = mesh(flat(leaf, 0.35), m, s.g, [x * h * 0.62, x ? -1.6 : -1.0, (0.5 - u) * 74 + (x ? 2.4 : 0)], [0, Math.PI / 2, 0]); o.scale.setScalar(h * (x ? 0.5 : 1)); } }
    const back = new THREE.SphereGeometry(1, 40, 18); back.scale(9, 5.2, 40); mesh(back, mat(0x101315, 0.62), s.g, [0, -4.3, 0]);
  }

  private makeDrake() {
    const d = this.drake, hide = mat(0xa8481a, 0.6), belly = mat(0xd8a868, 0.7), web = mat(0x1c3c40, 0.7, { side: THREE.DoubleSide, emissive: 0x401400, emissiveIntensity: 0.5 }), horn = mat(0xe8dcc0, 0.5), b = new THREE.Group(); d.g.add(b);
    const trunk = new THREE.SphereGeometry(1, 22, 16); trunk.scale(1.35, 1.45, 2.9); mesh(trunk, hide, b); const tum = new THREE.SphereGeometry(1, 20, 12); tum.scale(1.08, 1.25, 2.5); mesh(tum, belly, b, [0, -0.34, 0.1]);
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0, 0.4, 2.2), new V3(0, 1.3, 3.7), new V3(0, 1.9, 5), new V3(0, 1.9, 6)]), 18, 0.62, 12), hide, b); const hd = new THREE.SphereGeometry(1, 18, 12); hd.scale(0.72, 0.64, 1.25); mesh(hd, hide, b, [0, 1.95, 6.7]); mesh(new THREE.ConeGeometry(0.46, 1.3, 12), hide, b, [0, 1.8, 7.7], [Math.PI / 2, 0, 0]); for (const x of [-1, 1]) { mesh(new THREE.ConeGeometry(0.17, 1.35, 8), horn, b, [x * 0.42, 2.6, 5.7], [-1.0, 0, 0]); mesh(new THREE.CylinderGeometry(0.42, 0.2, 1.7, 8), hide, b, [x * 0.95, -1.2, -1.5], [0.9, 0, 0]); }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0, 0, -2.2), new V3(0, -0.2, -4.6), new V3(0, 0.6, -7), new V3(0, 1.7, -8.6)]), 22, 0.4, 10), hide, b); const ember = halo(0xff7a1a, 5.5, 3); ember.position.set(0, 2.5, -9.1); b.add(ember); d.light = new Flame(0xff6a1a, 160, 42, 1.5); d.light.position.set(0, 2.2, -9); b.add(d.light);
    for (const x of [-1, 1]) { const a = new THREE.Group(), o = new THREE.Group(); a.position.set(x * 0.9, 0.9, 1); b.add(a); a.add(o); o.position.set(x * 5.6, 0, 0); mesh(flat([[0, 1.1], [5.6, 2.2], [5.6, -3.4], [3.2, -2.5], [0.2, -3.0]].map(([p, q]) => [p * x, q]) as [number, number][], 0.05), web, a, [0, 0, 0], [Math.PI / 2, 0, 0]); mesh(flat([[0, 2.2], [2.6, 3.4], [7.6, -0.6], [5.0, -0.9], [4.6, -3.4], [2.4, -2.3], [0, -3.4]].map(([p, q]) => [p * x, q]) as [number, number][], 0.05), web, o, [0, 0, 0], [Math.PI / 2, 0, 0]);
      mesh(new THREE.CylinderGeometry(0.16, 0.26, 5.8, 8), hide, a, [x * 2.8, 0.05, 1.65], [0, x * -0.19, Math.PI / 2]); d.l.push(a); d.r.push(o); }
    const jet = specks(700, [1.6, 1.6, 15], { color: 0xff7a1c, power: 9, size: 0.42, vel: [0, 0.3, 21], wander: 0.7, soft: true }); jet.position.set(0, 1, 16); d.fire.add(jet); d.fire.visible = false; b.add(d.fire); d.g.scale.setScalar(2.5);
  }

  private makeWall() {
    const w = this.wall, tex = canvasTexture(1536, 640, (c) => { const g = c.createLinearGradient(0, 0, 0, 640); g.addColorStop(0, "#5f86a8"); g.addColorStop(0.55, "#9fb4bd"); g.addColorStop(0.85, "#e6c79c"); g.addColorStop(1, "#e2a26c"); c.fillStyle = g; c.fillRect(0, 0, 1536, 640); for (let i = 0; i < 16; i++) { const x = Math.random() * 1536, y = 40 + Math.random() * 380; for (let k = 0; k < 20; k++) { const q = c.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, "rgba(255,240,220,.2)"); q.addColorStop(1, "rgba(255,240,220,0)"); c.save(); c.translate(x + (Math.random() - 0.5) * 260, y + (Math.random() - 0.5) * 50); c.scale(50 + Math.random() * 80, 20 + Math.random() * 34); c.fillStyle = q; c.fillRect(-1, -1, 2, 2); c.restore(); } } c.strokeStyle = "rgba(60,40,30,.3)"; c.lineWidth = 2; for (let x = 192; x < 1536; x += 192) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 640); c.stroke(); } });
    const m = (w.m = weather(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85, roughness: 1, side: THREE.DoubleSide, transparent: true }))), arc = new THREE.CylinderGeometry(150, 150, 62, 60, 1, true, Math.PI - 0.5, 1.0); mesh(arc, m, w.g, [0, 28, 150]).castShadow = false;
    const step = mat(0xb9a184, 0.9), dark = new THREE.MeshBasicMaterial({ color: 0x020304 }); for (let i = -5; i < 16; i++) mesh(new THREE.BoxGeometry(12 - i * 0.5, 0.55, 3.2), step, w.g, [-6 + i * 1.15 + (12 - i * 0.5) / 2, 0.3 + i * 0.55, 2.3]); mesh(new THREE.BoxGeometry(6.5, 0.5, 4), step, w.g, [14.2, 9.1, 2.4]); mesh(new THREE.PlaneGeometry(2.6, 5), dark, w.g, [14.4, 11.85, 1.25]); for (const [x, y, a, b] of [[14.4, 14.5, 3.2, 0.3], [12.95, 11.9, 0.3, 5.2], [15.85, 11.9, 0.3, 5.2]]) mesh(new THREE.BoxGeometry(a, b, 0.4), step, w.g, [x, y, 1.3]);
    const exit = canvasTexture(256, 96, (c) => { c.fillStyle = "#1b1410"; c.fillRect(0, 0, 256, 96); c.fillStyle = "#f3e3c0"; c.font = "600 58px sans-serif"; c.textAlign = "center"; c.fillText("EXIT", 128, 70); }); mesh(new THREE.PlaneGeometry(1.9, 0.7), weather(new THREE.MeshStandardMaterial({ map: exit, emissive: 0xffffff, emissiveMap: exit, emissiveIntensity: 1.2 })), w.g, [14.4, 15.3, 1.4]);
  }

  private makeBall() {
    const tex = canvasTexture(1024, 512, (c) => { c.fillStyle = "#e9e3d4"; c.fillRect(0, 0, 1024, 512); c.strokeStyle = "rgba(90,80,66,.5)"; c.lineWidth = 4; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(0, i * 64); c.bezierCurveTo(300, i * 64 + 70, 720, i * 64 - 70, 1024, i * 64); c.stroke(); } c.fillStyle = "#8c1c12"; c.beginPath(); c.ellipse(512, 278, 88, 80, 0, 0, 7); c.fill(); for (let k = 0; k < 5; k++) { c.save(); c.translate(512, 236); c.rotate((k - 2) * 0.32); c.beginPath(); c.ellipse(0, -62, 15, 52, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = "#e9e3d4"; for (const x of [482, 544]) { c.beginPath(); c.ellipse(x, 262, 9, 15, 0, 0, 7); c.fill(); } c.lineWidth = 9; c.strokeStyle = "#e9e3d4"; c.beginPath(); c.arc(513, 292, 30, 0.35, 2.8); c.stroke(); });
    const b = mesh(new THREE.SphereGeometry(0.75, 30, 22), weather(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 })), this.ball, [0, 0.95, 0], [0, -Math.PI / 2, 0]); b.name = "ball"; const log = mat(0x5a4632, 0.95); for (let i = 0; i < 7; i++) mesh(new THREE.CylinderGeometry(0.24, 0.27, 4.4 + (i % 3) * 0.4, 9), log, this.ball, [-1.6 + i * 0.53, 0, 0], [Math.PI / 2, 0, 0]); const pole = mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8), log, this.ball, [1.3, 1.7, -1.3], [0.06, 0, 0.05]); void pole; mesh(new THREE.PlaneGeometry(2.4, 1.9, 8, 4), mat(0xcfc3a6, 0.95, { side: THREE.DoubleSide }), this.ball, [0.1, 2.4, -1.3], [0, 0.12, 0]); this.ball.position.set(-150, 0, -330);
  }

  private async makeDutch() {
    const g = (await model("ship_pinnace")).clone(true); g.rotation.y = Math.PI; g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const s = new THREE.MeshStandardMaterial({ map: (m.material as THREE.MeshStandardMaterial).map, color: 0x2f6a5f, emissive: 0x2fae90, emissiveIntensity: 0.0, roughness: 0.8, transparent: true, opacity: 0, alphaTest: 0.02, side: THREE.DoubleSide }); s.userData.rim = 3; m.material = weather(s); m.castShadow = false; m.frustumCulled = false; this.dutch.m.push(s); }); this.dutch.g.add(g); const l = halo(0x58ffd0, 74, 0.16); l.position.y = 10; this.dutch.g.add(l);
  }

  private saw(k: Sight, on: boolean, dt: number, need = 1.6) { if (this.seen.has(k)) return; const s = on ? (this.stare.get(k) ?? 0) + dt : 0; this.stare.set(k, s); if (s > need) { this.seen.add(k); try { localStorage.setItem("seen-" + k, "1"); } catch {} this.onSight?.(k); } }

  update(t: number, dt: number, ship: Ship, waves: Waves, cam: THREE.PerspectiveCamera, mode: string, at: string | null, calm: boolean) {
    if (!this.built) return;
    const p = ship.root.position, sailing = mode === "sail", look = cam.getWorldDirection(new V3()), inView = (q: V, far: number) => { const d = q.clone().sub(cam.position), l = d.length(); return l < far && d.dot(look) / l > 0.72; };
    if (sailing && !this.out) this.next = Math.max(this.next, t + 11); this.out = sailing; // a little quiet water first
    // the squall walks slowly round the middle of the sea
    const a = 1.9 + t * 0.0045; this.squall.set(Math.sin(a) * 470, 0, -Math.cos(a) * 470); const near = Math.hypot(p.x - this.squall.x, p.z - this.squall.z); this.storm = sailing ? 1 - smooth(near, 110, 290) : 0;
    const show = sailing && near < 1100; this.spouts.forEach((o, i) => { const b = t * 0.09 * (i % 2 ? -1 : 1) + i * 2.1, R = 34 + i * 26; o.position.set(this.squall.x + Math.cos(b) * R, -1, this.squall.z + Math.sin(b) * R); o.visible = show; (o.material as THREE.ShaderMaterial).uniforms.k.value = damp((o.material as THREE.ShaderMaterial).uniforms.k.value, show ? 1 : 0, 1.5, dt);
      if (!sailing) return; const dx = p.x - o.position.x, dz = p.z - o.position.z, d = Math.hypot(dx, dz), R2 = i ? 30 : 42; if (d < R2) { const f = 1 - d / R2; p.x += (-dx / d) * f * 9 * dt + (-dz / d) * f * 26 * dt; p.z += (-dz / d) * f * 9 * dt + (dx / d) * f * 26 * dt; this.grip = Math.min(1, this.grip + dt * f * 1.4); ship.heading += f * 2.3 * dt; if (d < 9) { p.x += (dx / d) * 60 * dt * 4; p.z += (dz / d) * 60 * dt * 4; } } });
    this.grip = damp(this.grip, 0, 0.5, dt); this.saw("spout", this.grip > 0.45, dt, 0.5);
    this.rain.visible = this.storm > 0.03; this.rainK.value = this.storm; this.rain.position.set(cam.position.x, cam.position.y - 17, cam.position.z);
    if (this.storm > 0.4 && t > this.bolt) { this.flash = 1; this.bolt = t + 4 + Math.random() * 7; this.thunder?.(); } this.flash = damp(this.flash, 0, 3.6, dt); if (this.storm > 0.05 && !calm) U.uFlash.value = this.flash * 1.2 * this.storm;
    // in the worst of it, something with a very long back
    const s = this.spines; s.g.visible = this.storm > 0.25; if (s.g.visible) { s.t += dt; const b = s.t * 0.055 + 0.6, R = 104, x = p.x + Math.cos(b) * R, z = p.z + Math.sin(b) * R; s.g.position.set(x, waves.height(x, z, t) * 0.5 - 1.5 + 1.4 * Math.sin(s.t * 0.4), z); s.g.rotation.set(0.03 * Math.sin(s.t * 0.5), -b, 0); s.g.scale.setScalar(1.45); const c = (s.t * 0.34) % 3.2; s.glow.forEach((m, i) => (m.emissiveIntensity = Math.max(0, 1 - Math.abs(c * 9 - (14 - i)) / 3.4) * 3.2 * this.storm)); this.saw("spines", inView(s.g.position, 260), dt); }
    // the serpent comes up beside a ship that has been sailing for a while
    const q = this.serp; if (sailing && q.t < 0 && t > this.next && this.storm < 0.1 && Math.hypot(p.x, p.z) < 640) { this.next = t + 70 + Math.random() * 50; q.t = 0; const side = Math.random() < 0.5 ? -1 : 1; q.d.set(ship.fx, 0, ship.fz).applyAxisAngle(new V3(0, 1, 0), side * -0.22); q.o.set(p.x + ship.fx * 58 - ship.fz * side * 46, 0, p.z + ship.fz * 58 + ship.fx * side * 46); }
    q.g.visible = q.t >= 0; if (q.t >= 0) {
      q.t += dt; const T = q.t, up = smooth(T, 0, 2.6) * (1 - smooth(T, 15.5, 19)), sp = 13.5, sx = -q.d.z, sz = q.d.x, len = 84; const line = q.body.lay((i, o) => { const u = i / 63, l = u * len, k = T * sp - l; o.set(q.o.x + q.d.x * k + sx * Math.sin(l * 0.16 - T * 1.5) * 3.2, 0, q.o.z + q.d.z * k + sz * Math.sin(l * 0.16 - T * 1.5) * 3.2); o.y = waves.height(o.x, o.z, t) - 17 * (1 - up) - 1.6 + 5.2 * Math.sin(l * 0.2 - T * 1.7) * smooth(l, 8, 20) + 15 * Math.exp(-((l / 10) ** 2)) * up; return 2.7 * Math.pow(1 - u, 0.55) * (0.72 + 0.28 * smooth(l, 0, 6)) + 0.06; });
      const h = line[0], look2 = q.d.clone().multiplyScalar(10).add(h); look2.lerp(new V3(p.x, 12, p.z), 0.42 * smooth(T, 4, 6) * (1 - smooth(T, 11, 13))); q.head.position.copy(h).add(new V3(0, 0.9, 0)); q.head.lookAt(look2.x, look2.y - 1.5, look2.z); q.head.scale.setScalar(2.05); q.jaw.rotation.x = 0.12 + 0.62 * smooth(T, 5, 5.7) * (1 - smooth(T, 8.4, 9.4)); this.saw("serpent", up > 0.5 && inView(h, 190), dt); if (T > 19.5) q.t = -1;
    }
    // the drake keeps to its mountain
    const f = isle("forge"), d = this.drake, th = t * 0.16; d.g.visible = Math.hypot(cam.position.x - f.x, cam.position.z - f.z) < 900; if (d.g.visible) { const R = 58 + 9 * Math.sin(t * 0.11), y = 78 + 7 * Math.sin(t * 0.23); d.g.position.set(f.x + Math.cos(th) * R, y, f.z + 38 + Math.sin(th) * R * 0.8); d.g.rotation.set(0, -th, 0, "YXZ"); d.g.rotateZ(0.34); const w = Math.sin(t * 2.5) * (0.35 + 0.65 * smooth(Math.sin(t * 0.4), -0.4, 0.3)); d.l.forEach((g, i) => (g.rotation.z = (i ? 1 : -1) * (0.16 + w * 0.6))); d.r.forEach((g, i) => (g.rotation.z = (i ? 1 : -1) * (Math.sin(t * 2.5 - 0.9) * 0.5 - 0.1))); d.fire.visible = (t % 17) > 14.4; this.saw("drake", at === "forge" && inView(d.g.position, 420), dt, 2.2); }
    // sail far enough and you run out of sky
    const w = this.wall, R = Math.hypot(p.x, p.z); if (sailing && !w.on && R > 1330) { w.on = true; const b = Math.atan2(p.x, -p.z); w.g.position.set(Math.sin(b) * 1640, 0, -Math.cos(b) * 1640); w.g.rotation.y = -b; w.g.visible = true; w.k = 0; } if (w.on) { w.k = Math.min(1, w.k + dt * 0.3); if (w.m) (w.m as THREE.MeshStandardMaterial).opacity = w.k; const dx = p.x - w.g.position.x, dz = p.z - w.g.position.z, n = Math.hypot(w.g.position.x, w.g.position.z), out = (p.x * w.g.position.x + p.z * w.g.position.z) / n; if (out > n - 27) { const k = out - (n - 27); p.x -= (w.g.position.x / n) * k; p.z -= (w.g.position.z / n) * k; ship.speed = Math.min(ship.speed, 1); this.saw("sky", true, dt, 0.2); } if (R < 1200 || !sailing || Math.hypot(dx, dz) > 700) { w.on = false; w.g.visible = false; } }
    // a passenger
    const b = this.ball; b.visible = Math.hypot(b.position.x - cam.position.x, b.position.z - cam.position.z) < 700; if (b.visible) { b.position.y = waves.height(b.position.x, b.position.z, t) + 0.1; b.rotation.set(0.07 * Math.sin(t * 1.1), t * 0.03, 0.08 * Math.sin(t * 0.9)); if (sailing) this.saw("ball", inView(b.position, 75), dt, 1); }
    this.attend();
    // and the other ship, which only sails near the graves
    const g = isle("graves"), D = this.dutch, dg = Math.hypot(p.x - g.x, p.z - g.z); if (sailing && D.t < 0 && dg < 520 && dg > 250) { D.t = 0; D.g.position.set(p.x + ship.fx * 135 - ship.fz * 92, 0, p.z + ship.fz * 135 + ship.fx * 92); D.d.set(ship.fz, 0, -ship.fx).multiplyScalar(1).addScaledVector(new V3(ship.fx, 0, ship.fz), -0.35).normalize(); } D.g.visible = D.t >= 0; if (D.t >= 0) { D.t += dt; const k = smooth(D.t, 0, 4) * (1 - smooth(D.t, 17, 22)); D.g.position.addScaledVector(D.d, 9 * dt); D.g.position.y = -9 * (1 - smooth(D.t, 0, 5)) - 14 * smooth(D.t, 17, 22) - 1; D.g.rotation.set(0.05 * Math.sin(t * 0.6), Math.atan2(-D.d.x, -D.d.z), 0.07 * Math.sin(t * 0.8)); for (const m of D.m) { m.opacity = 0.8 * k; m.emissiveIntensity = 0.32 * k; } this.saw("dutchman", k > 0.6 && inView(D.g.position, 330), dt); if (D.t > 23) D.t = dg < 540 ? 24 : -1; }
  }
  private door = new V3();
  private attend() { if (this.wall.on) this.door.set(15, 8, 2).applyQuaternion(this.wall.g.quaternion).add(this.wall.g.position); const q = this.serp, D = this.dutch; this.look = q.t > 1 && q.t < 15 ? q.head.position : this.storm > 0.5 && this.spines.g.visible && !this.seen.has("spines") ? this.spines.g.position : D.t > 2 && D.t < 16 ? D.g.position : this.wall.on && this.wall.k > 0.5 && !this.seen.has("sky") ? this.door : null; }
  /** A bearing for the page: where the weather is. */
  pin(v: V) { return v.copy(this.squall).setY(70); }
  clampSea(m: number) { return clamp(m, 0, 1.6); }
}
