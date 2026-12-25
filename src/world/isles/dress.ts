import * as THREE from "three";
import { THRU, U, rng, weather } from "../shared";
import type { Spot } from "../kit";
import { matrixOf } from "../kit";

/** What lies about a place: flags, marks in the sand, loose stone, and small things made of turned and sawn wood. */
type RGB = [number, number, number];

/** Joins indexed pieces into one, keeping the attributes named. */
export function fuse(gs: THREE.BufferGeometry[], keys = ["position", "normal", "uv"]) {
  const o = new THREE.BufferGeometry(), n = gs.reduce((a, g) => a + g.getAttribute("position").count, 0), idx = new Uint32Array(gs.reduce((a, g) => a + g.index!.count, 0)); let b = 0, q = 0;
  for (const g of gs) { const I = g.index!.array; for (let i = 0; i < I.length; i++) idx[q++] = I[i] + b; b += g.getAttribute("position").count; }
  for (const k of keys) { const s = gs[0].getAttribute(k).itemSize, a = new Float32Array(n * s); let w = 0; for (const g of gs) { a.set(g.getAttribute(k).array as Float32Array, w); w += g.getAttribute(k).array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  o.setIndex(new THREE.BufferAttribute(idx, 1)); return o;
}

let bitMat: THREE.MeshStandardMaterial | undefined;
/** Many small painted, sawn or turned things that end up as a single draw. */
export class Bits {
  private list: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, col: RGB, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0]) {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, "YXZ")), new THREE.Vector3(1, 1, 1)));
    const n = g.getAttribute("position").count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(col, i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); this.list.push(g); return this;
  }
  box(w: number, h: number, d: number, col: RGB, p: [number, number, number], r?: [number, number, number]) { return this.add(new THREE.BoxGeometry(w, h, d), col, p, r); }
  /** A pole, a rope or a rod from one point to another. */
  pole(a: [number, number, number], b: [number, number, number], r0: number, r1: number, col: RGB, sides = 7) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = new THREE.CylinderGeometry(r1, r0, l, sides, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); const m = A.add(B).multiplyScalar(0.5); return this.add(g, col, [m.x, m.y, m.z]);
  }
  lathe(pts: [number, number][], col: RGB, p: [number, number, number], r?: [number, number, number], sides = 14) { return this.add(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sides), col, p, r); }
  ring(R: number, r: number, col: RGB, p: [number, number, number], rot?: [number, number, number], arc = Math.PI * 2) { return this.add(new THREE.TorusGeometry(R, r, 5, 18, arc), col, p, rot); }
  /** Rope laid down in turns. */
  coil(R: number, turns: number, col: RGB, p: [number, number, number], seed = 1) { const q = rng(seed); for (let i = 0; i < turns; i++) this.ring(R * (0.72 + 0.28 * q()), 0.024, col, [p[0] + (q() - 0.5) * 0.05, p[1] + 0.024 + i * 0.03, p[2] + (q() - 0.5) * 0.05], [Math.PI / 2 + (q() - 0.5) * 0.12, 0, 0]); return this; }
  /** A bound book lying down. */
  book(w: number, h: number, d: number, col: RGB, p: [number, number, number], ry = 0) { const c = Math.cos(ry), s = Math.sin(ry), at = (x: number, y: number, z: number): [number, number, number] => [p[0] + x * c + z * s, p[1] + y, p[2] - x * s + z * c]; this.box(w, 0.014, d, col, at(0, 0.007, 0), [0, ry, 0]); this.box(w, 0.014, d, col, at(0, h - 0.007, 0), [0, ry, 0]); this.box(0.016, h, d, col, at(-w / 2, h / 2, 0), [0, ry, 0]); return this.box(w - 0.03, h - 0.028, d - 0.03, [0.62, 0.52, 0.36], at(0, h / 2, 0), [0, ry, 0]); }
  scroll(l: number, r: number, p: [number, number, number], rot: [number, number, number], tape: RGB) { this.add(new THREE.CylinderGeometry(r, r, l, 9), [0.66, 0.55, 0.37], p, rot); return this.add(new THREE.CylinderGeometry(r * 1.06, r * 1.06, 0.03, 9, 1, true), tape, p, rot); }
  done(into: THREE.Object3D, mat?: THREE.Material, reflect = false) {
    if (!bitMat) { bitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide }); bitMat.userData.grain = 0.03; bitMat.userData.rim = 0.12; weather(bitMat, (s) => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n{ float a=vn(vec2((vAirPos.x+vAirPos.z)*26.,vAirPos.y*2.2)), b=vn(vAirPos.xz*3.1+vAirPos.y*1.3); diffuseColor.rgb*=.5+.62*a+.42*b; }"); }, "bits"); }
    const m = new THREE.Mesh(fuse(this.list, ["position", "normal", "color"]), mat ?? bitMat); m.castShadow = m.receiveShadow = true; if (reflect) m.layers.enable(1); into.add(m); return m;
  }
}

/** A flag that hangs from its hoist and is thrown into folds by the wind, with a fly worn down to threads. */
export function banner(map: THREE.Texture, w: number, h: number, seed: number) {
  const g = new THREE.PlaneGeometry(w, h, 42, 14), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5 }), sd = seed.toFixed(1);
  const wave = `uniform float uTime; varying vec2 vQ; varying float vF;
    vec3 wv(vec2 q){ float t=uTime*.95+${sd}*5.3, k=q.x, g=.72+.28*sin(t*.41+sin(t*.23)*2.), a=pow(k,.85)*${(w * 0.062).toFixed(3)}*(.6+.55*g);
      float p=k*8.4-t*2.6+(1.-q.y)*1.9, z=sin(p+.55*sin(p))*a+sin(k*17.-q.y*4.6-t*4.4)*a*.2+sin(k*3.1-t*.9+q.y*1.3)*a*.8; z+=sin(q.y*15.)*.045*exp(-k*7.); // gathers where it is lashed
      return vec3(-k*${(w * 0.075).toFixed(3)},-k*k*${(h * 0.2).toFixed(3)}*(1.45-g)-(1.-q.y)*.0+cos(p)*a*.16,z); }`;
  const bend = (s: { vertexShader: string }) => { s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${wave}`).replace("#include <begin_vertex>", "vec3 transformed=position+wv(uv); vQ=uv; vF=sin(uv.x*8.4-(uTime*.95+" + sd + "*5.3)*2.6+(1.-uv.y)*1.9);"); };
  const fray = `{ vec2 m=vQ*vec2(${w.toFixed(2)},${h.toFixed(2)}); float bite=.03+.3*smoothstep(.45,.75,fbm(vec2(m.y*.5+${sd}*3.7,2.)))+.09*vn(vec2(m.y*9.,${sd}))+.045*vn(vec2(m.y*31.,4.)), fly=${w.toFixed(2)}-m.x;
      float al=step(bite,fly); al*=step(.012+.03*vn(vec2(m.x*9.,${sd})),min(m.y,${h.toFixed(2)}-m.y)); float slit=abs(m.y-${(h * (0.22 + 0.06 * (seed % 3))).toFixed(2)}-.05*sin(m.x*5.)); al*=1.-step(slit,.022*smoothstep(.62,.0,fly)); if(al<.5) discard; }`;
  weather(mat, (s) => {
    bend(s);
    s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", `vec3 w0=wv(uv),wx=wv(uv+vec2(.012,0.)),wy=wv(uv+vec2(0.,.03)); vec3 objectNormal=normalize(cross(vec3(${(w * 0.012).toFixed(4)},0.,0.)+wx-w0,vec3(0.,${(h * 0.03).toFixed(4)},0.)+wy-w0));`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vQ; varying float vF;")
      .replace("#include <map_fragment>", `${fray} { vec2 m=vQ*vec2(${w.toFixed(2)},${h.toFixed(2)}); vec3 c=texture2D(map,vQ).rgb; float st=fbm(m*.5+${sd}*7.), fi=fbm(m*2.6+${sd}*3.), fly=${w.toFixed(2)}-m.x;
          c=mix(c,vec3(dot(c,vec3(.3,.55,.15)))*1.25+.02,.16+.2*smoothstep(.45,.7,st)); // sun and salt take the dye out unevenly
          c*=(.74+.5*st)*(.9+.2*fi); c*=1.-.3*smoothstep(.05,.0,abs(fract(m.y/${(h / 3).toFixed(3)}+.5)-.5)*.6); // three breadths of bunting, sewn
          c*=1.-.35*smoothstep(.5,.0,fly)*fi; float hem=smoothstep(.17,.15,m.x); c=mix(c,vec3(.5,.42,.3)*(.6+.6*fi),hem); c*=1.-.55*smoothstep(.02,.0,abs(m.x-.17)); c*=.78+.22*smoothstep(-1.,.2,vF); diffuseColor.rgb*=c; }`)
      .replace("#include <opaque_fragment>", `{ ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.08,1.,.86)*uSunCol*thru*max(0.,-dot(nv,uSunDir))*.26; }\n#include <opaque_fragment>`);
  }, `banner${w}x${h}${sd}`);
  const m = new THREE.Mesh(g, mat), d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); // its shadow is bent the same way, or the cloth would shade itself in stripes
  d.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; bend(s); }; d.customProgramCacheKey = () => `bannerD${w}x${h}${sd}`; m.customDepthMaterial = d;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), w * 0.7); m.castShadow = m.receiveShadow = true; m.layers.enable(1); return m;
}

/** Marks on the ground. foot: one print. rut: a groove, run end to end. weed, curls, stain, dust: what lies on it. */
export type Mark = { x: number; z: number; w: number; l: number; ry?: number; kind: "foot" | "rut" | "weed" | "curls" | "stain" | "dust" | "shell"; col?: RGB; a?: number; flip?: boolean };
const KINDS = ["foot", "rut", "weed", "curls", "stain", "dust", "shell"];
let sheet: THREE.Texture | undefined;
/** Height in red, cover in green. Seven stamps on one sheet. */
function stamps() {
  const C = 256, mk = (bg: string) => { const c = document.createElement("canvas"); c.width = C * 4; c.height = C * 2; const x = c.getContext("2d", { willReadFrequently: true })!; x.fillStyle = bg; x.fillRect(0, 0, C * 4, C * 2); return x; }, H = mk("#808080"), A = mk("#000"), r = rng(77), at = (i: number, f: (x: CanvasRenderingContext2D) => void, on: CanvasRenderingContext2D[]) => { for (const x of on) { x.save(); x.beginPath(); x.rect((i % 4) * C, Math.floor(i / 4) * C, C, C); x.clip(); x.translate((i % 4) * C, Math.floor(i / 4) * C); f(x); x.restore(); } };
  const pit = (x: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, v: number, rot = 0) => { x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${v},${v},${v},1)`); g.addColorStop(0.4, `rgba(${v},${v},${v},.9)`); g.addColorStop(0.62, "rgba(128,128,128,.6)"); g.addColorStop(0.8, "rgba(156,156,156,.55)"); g.addColorStop(1, "rgba(128,128,128,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); };
  at(0, (x) => { pit(x, 124, 200, 52, 52, 56); pit(x, 134, 146, 42, 64, 92, 0.06); pit(x, 128, 74, 66, 74, 60, -0.12); }, [H]);
  at(1, (x) => { const g = x.createLinearGradient(0, 0, C, 0); [[0, 128], [0.2, 128], [0.33, 176], [0.42, 84], [0.5, 70], [0.58, 84], [0.67, 176], [0.8, 128], [1, 128]].forEach(([o, v]) => g.addColorStop(o, `rgb(${v},${v},${v})`)); x.fillStyle = g; x.fillRect(0, 0, C, C); }, [H]);
  const lines = (i: number, n: number, f: () => [number, number, number, number, number]) => { const L = Array.from({ length: n }, () => [...f(), r()]); at(i, (x) => { const cov = x === A; x.lineCap = "round"; for (const [a, b, len, w, ang, q] of L) { x.strokeStyle = cov ? `rgb(${150 + q * 105},${150 + q * 105},${150 + q * 105})` : `rgb(${160 + q * 80},${160 + q * 80},${160 + q * 80})`; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + Math.cos(ang + 0.7 * (q - 0.5)) * len * 0.5, b + Math.sin(ang + 1.6 * (q - 0.5)) * len * 0.5, a + Math.cos(ang) * len, b + Math.sin(ang) * len); x.stroke(); } }, [A, H]); };
  const disk = (k: number) => { const a = r() * 6.283, q = Math.pow(r(), 0.95) * k; return [128 + Math.cos(a) * q, 128 + Math.sin(a) * q]; };
  lines(2, 130, () => { const p = [20 + r() * 200, 128 + (r() + r() + r() - 1.5) * 62]; return [p[0], p[1], 14 + r() * 46, 1.5 + r() * 4.5, (r() - 0.5) * 1.6]; });
  at(3, () => undefined, [A]); { const L = Array.from({ length: 120 }, () => [...disk(108), 3 + r() * 8, r() * 6.283, 2 + r() * 3, r()]); at(3, (x) => { for (const [a, b, q, s, w, v] of L) { const e = x === A ? 150 + v * 105 : 150 + v * 100; x.strokeStyle = `rgb(${e},${e},${e})`; x.lineWidth = w; x.beginPath(); x.arc(a, b, q, s, s + 2.2 + v * 3); x.stroke(); } }, [A, H]); }
  const blot = (i: number, n: number, k: number, al: number) => at(i, (x) => { for (let j = 0; j < n; j++) { const [a, b] = disk(k), q = (1 - Math.hypot(a - 128, b - 128) / 150) * (14 + r() * 38), g = x.createRadialGradient(a, b, 0, a, b, q); g.addColorStop(0, `rgba(255,255,255,${al})`); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(a, b, q, 0, 7); x.fill(); } }, [A]);
  blot(4, 70, 84, 0.34); blot(5, 90, 88, 0.13);
  { const L = Array.from({ length: 60 }, () => [...disk(112), 2 + r() * 5, r() * 3, r()]); at(6, (x) => { for (const [a, b, q, s, v] of L) { const e = x === A ? 255 : 190 + v * 60; x.fillStyle = `rgb(${e},${e},${e})`; x.beginPath(); x.ellipse(a, b, q, q * 0.65, s, 0, 7); x.fill(); } }, [A, H]); }
  const h = H.getImageData(0, 0, C * 4, C * 2), a = A.getImageData(0, 0, C * 4, C * 2).data; for (let i = 0; i < a.length; i += 4) h.data[i + 1] = a[i]; H.putImageData(h, 0, 0);
  const t = new THREE.CanvasTexture(H.canvas); t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return t;
}
/** Darkens or lightens the ground already drawn, by the slope of each stamp towards the sun. One draw, no lights to add up. */
export function marks(ground: (x: number, z: number) => number, list: Mark[]) {
  sheet ??= stamps();
  const pos: number[] = [], uv: number[] = [], ax: number[] = [], col: number[] = [], idx: number[] = [];
  for (const m of list) {
    const c = Math.cos(m.ry ?? 0), s = Math.sin(m.ry ?? 0), n = Math.max(1, Math.min(5, Math.ceil(Math.max(m.w, m.l) / 0.8))), k = KINDS.indexOf(m.kind), b = pos.length / 3, tint = m.col ?? [1, 1, 1];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = i / n, e = j / n, X = (a - 0.5) * m.w, Z = (e - 0.5) * m.l, x = m.x + X * c + Z * s, z = m.z - X * s + Z * c; pos.push(x, ground(x, z) + 0.014, z); uv.push(((k % 4) + 0.01 + 0.98 * (m.flip ? 1 - a : a)) / 4, 1 - (Math.floor(k / 4) + 0.01 + 0.98 * e) / 2); ax.push(c, s, m.flip ? -1 : 1); col.push(...tint, m.a ?? 1); if (i < n && j < n) { const o = b + j * (n + 1) + i, q = o + n + 1; idx.push(o, q, o + 1, o + 1, q, q + 1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("ax", new THREE.Float32BufferAttribute(ax, 3)); g.setAttribute("tint", new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { t: { value: sheet }, uSunDir: U.uSunDir },
    vertexShader: "attribute vec3 ax; attribute vec4 tint; varying vec2 q; varying vec3 A; varying vec4 T; varying float d; void main(){ q=uv; A=ax; T=tint; vec4 w=modelMatrix*vec4(position,1.); d=length(w.xyz-cameraPosition); gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `uniform sampler2D t; uniform vec3 uSunDir; varying vec2 q; varying vec3 A; varying vec4 T; varying float d;
      void main(){ float near=smoothstep(70.,28.,d); vec4 c=texture2D(t,q); vec2 e=vec2(.0045,.009); float hu=(texture2D(t,q+vec2(e.x,0.)).r-texture2D(t,q-vec2(e.x,0.)).r)*A.z, hv=-(texture2D(t,q+vec2(0.,e.y)).r-texture2D(t,q-vec2(0.,e.y)).r);
        vec2 gr=vec2(A.x*hu+A.y*hv,-A.y*hu+A.x*hv), s=uSunDir.xz/max(.35,uSunDir.y); float lit=clamp(1.-dot(gr,s)*2.,.35,1.7)*(1.-.9*clamp(.5-c.r,0.,.5)); gl_FragColor=vec4(mix(vec3(1.),mix(vec3(lit),T.rgb*lit,c.g)*1.,near*T.a),1.); }`,
  });
  const me = new THREE.Mesh(g, mat); me.renderOrder = -2; return me;
}
/** A line of prints from one place to another, with a walker's small errors. */
export function walk(path: [number, number][], seed: number, step = 0.62): Mark[] {
  const r = rng(seed), c = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z))), L = c.getLength(), out: Mark[] = [];
  for (let i = 0, d = 0; d < L; i++, d += step * (0.9 + 0.2 * r())) { const p = c.getPointAt(Math.min(1, d / L)), t = c.getTangentAt(Math.min(1, d / L)), s = i % 2 ? 1 : -1; out.push({ x: p.x - t.z * 0.11 * s, z: p.z + t.x * 0.11 * s, w: 0.27, l: 0.34, ry: Math.atan2(-t.x, -t.z) + (r() - 0.5) * 0.2 - s * 0.12, kind: "foot", flip: i % 2 === 1, a: 0.75 + 0.25 * r() }); }
  return out;
}

/** Weathered blocks: a ball cut by a few planes, its corners worn. About 500 triangles where the scan had 3,000. */
export function boulders(into: THREE.Object3D, spots: Spot[], mat: THREE.Material, seed = 1, reflect = false) {
  const nu = 20, nv = 12, kinds = 4;
  for (let k = 0; k < kinds; k++) {
    const mine = spots.filter((_, i) => i % kinds === k); if (!mine.length) continue;
    const r = rng(seed * 31 + k), cut = Array.from({ length: 11 }, () => { const u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u); return [q * Math.cos(a), u * 0.9, q * Math.sin(a), 0.5 + 0.42 * r()]; }), pos = new Float32Array((nu + 1) * (nv + 1) * 3), sh = new Float32Array((nu + 1) * (nv + 1) * 3), idx: number[] = [], sx = 1 + 0.5 * r(), sy = 0.62 + 0.25 * r();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = ((i % nu) / nu) * 6.2832, b = (j / nv) * Math.PI, x = Math.sin(b) * Math.cos(a), y = Math.cos(b), z = Math.sin(b) * Math.sin(a), o = j * (nu + 1) + i; let R = 0; for (const [p, q, s, d] of cut) { const t = Math.max(0.05, x * p + y * q + z * s) / d; R += t ** 44; } R = Math.min(1.15, R ** (-1 / 44)) * (1 + 0.05 * Math.sin(x * 9 + k) * Math.sin(y * 11) * Math.sin(z * 8)); pos.set([x * R * sx, y * R * sy + 0.35, z * R], o * 3); sh.set([0.6 - 0.16 * y, (y * R * sy + 0.35) * 1.5, 0], o * 3); if (i < nu && j < nv) { const q = o + nu + 1; idx.push(o, o + 1, q, o + 1, q + 1, q); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("shade", new THREE.BufferAttribute(sh, 3)); g.setIndex(idx); g.computeVertexNormals(); const n = g.getAttribute("normal"); for (let j = 0; j <= nv; j++) { const p = j * (nu + 1), q = p + nu, v = new THREE.Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize(); n.setXYZ(p, v.x, v.y, v.z); n.setXYZ(q, v.x, v.y, v.z); }
    const im = new THREE.InstancedMesh(g, mat, mine.length); mine.forEach((s, i) => im.setMatrixAt(i, matrixOf(s))); im.castShadow = im.receiveShadow = true; if (reflect) im.layers.enable(1); into.add(im);
  }
}
