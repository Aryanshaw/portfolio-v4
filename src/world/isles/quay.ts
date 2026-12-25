import * as THREE from "three";
import { texture } from "../assets";
import { NOISE, U, rng, weather } from "../shared";
import { fuse } from "./dress";

/** What a small fishing harbour is made of: sawn wood, huts with someone in, skiffs on their painters, nets, ice, and a lighthouse beam. */
type V3 = [number, number, number];
const KEYS = ["position", "normal", "uv", "color"];

let plank: THREE.MeshStandardMaterial | undefined;
/** One wood for everything here. Its colour comes from the vertices. */
export function wood() {
  if (plank) return plank;
  plank = new THREE.MeshStandardMaterial({ map: texture("/t/old_planks_02.webp", true), normalMap: texture("/t/old_planks_02_n.webp"), color: new THREE.Color(2.1, 1.85, 1.55), roughness: 0.92, vertexColors: true, side: THREE.DoubleSide }); plank.userData.rim = 0.3; plank.userData.wet = 1;
  return weather(plank, (s) => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n{ float a=vn(vec2((vAirPos.x+vAirPos.z)*9.,vAirPos.y*3.)), b=fbm(vAirPos.xz*.7+vAirPos.y*.5); diffuseColor.rgb*=.62+.4*a+.35*b; }"); }, "quay");
}

/** Boards, posts, ropes and boxes, fused into one draw, with the grain running along each piece. */
export class Joinery {
  readonly list: THREE.BufferGeometry[] = []; private r: () => number; private at = new THREE.Matrix4();
  constructor(seed = 1) { this.r = rng(seed); }
  /** Everything added next is built round this place. */
  move(p: V3, ry = 0, rz = 0) { this.at.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, "YXZ")), new THREE.Vector3(1, 1, 1)); return this; }
  add(g: THREE.BufferGeometry, col: V3, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], long?: 0 | 1 | 2) {
    if (!g.index) g.setIndex([...Array(g.getAttribute("position").count).keys()]);
    const P = g.getAttribute("position"), N = g.getAttribute("normal"), n = P.count, uv = new Float32Array(n * 2), c = new Float32Array(n * 3), o = this.r() * 7, q = 0.86 + 0.28 * this.r(); g.computeBoundingBox();
    const e = g.boundingBox!.getSize(new THREE.Vector3()).toArray(), L = long ?? e.indexOf(Math.max(...e));
    for (let i = 0; i < n; i++) { const v = [P.getX(i), P.getY(i), P.getZ(i)], m = [Math.abs(N.getX(i)), Math.abs(N.getY(i)), Math.abs(N.getZ(i))], k = m.indexOf(Math.max(...m)), w = [0, 1, 2].filter((a) => a !== k), l = k === L ? w[1] : L, a = w.find((x) => x !== l)!; uv[i * 2] = v[a] * 0.7 + o; uv[i * 2 + 1] = v[l] * 0.7 + o * 1.7; c.set([col[0] * q, col[1] * q, col[2] * q], i * 3); }
    const t = new THREE.BufferGeometry(); t.setIndex(g.index); t.setAttribute("position", P); t.setAttribute("normal", N); t.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); t.setAttribute("color", new THREE.BufferAttribute(c, 3));
    t.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, "YXZ")), new THREE.Vector3(1, 1, 1)).premultiply(this.at)); this.list.push(t); return this;
  }
  box(w: number, h: number, d: number, col: V3, p: V3, r?: V3, long?: 0 | 1 | 2) { return this.add(new THREE.BoxGeometry(w, h, d), col, p, r, long); }
  pole(a: V3, b: V3, r0: number, r1: number, col: V3, n = 7) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = new THREE.CylinderGeometry(r1, r0, l, n, 1), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), "YXZ"); A.add(B).multiplyScalar(0.5); return this.add(g, col, [A.x, A.y, A.z], [e.x, e.y, e.z], 1); }
  rope(pts: V3[], r: number, col: V3, n = 20) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 4), col); }
  /** A rope laid down in turns. */
  coil(R: number, turns: number, p: V3) { const pts: V3[] = [], q = this.r() * 6; for (let i = 0; i <= turns * 7; i++) { const a = (i / 7) * 6.283 + q, k = i / (turns * 7), w = R * (0.94 - 0.34 * k + 0.06 * Math.sin(i * 1.7)); pts.push([p[0] + Math.cos(a) * w, p[1] + 0.03 + k * 0.045 * turns, p[2] + Math.sin(a) * w]); } return this.rope(pts, 0.025, ROPE, turns * 12); }
  /** An open box of ice with the catch on it. */
  catch_(p: V3, ry: number) {
    const c = Math.cos(ry), s = Math.sin(ry), at = (x: number, y: number, z: number): V3 => [p[0] + x * c + z * s, p[1] + y, p[2] - x * s + z * c], B: V3 = [0.75, 0.68, 0.6];
    for (const k of [-1, 1]) { for (const j of [0, 1]) { this.box(0.82, 0.105, 0.022, B, at(0, 0.075 + j * 0.115, k * 0.26), [0, ry, 0]); this.box(0.022, 0.105, 0.5, B, at(k * 0.4, 0.075 + j * 0.115, 0), [0, ry, 0]); } } this.box(0.8, 0.02, 0.5, B, at(0, 0.02, 0), [0, ry, 0]);
    const ice = new THREE.PlaneGeometry(0.77, 0.5, 11, 7).rotateX(-Math.PI / 2), I = ice.getAttribute("position"); for (let i = 0; i < I.count; i++) I.setY(i, 0.19 + 0.055 * this.r()); const flat = ice.toNonIndexed(); flat.computeVertexNormals(); this.add(flat, [2.2, 2.9, 3.6], at(0, 0, 0), [0, ry, 0]);
    for (let i = 0; i < 6; i++) { const f = new THREE.SphereGeometry(1, 8, 6).scale(0.17, 0.028, 0.045), F = f.getAttribute("position"); for (let j = 0; j < F.count; j++) { const x = F.getX(j) / 0.17; if (x < -0.6) F.setZ(j, F.getZ(j) + Math.sign(F.getZ(j)) * (-0.6 - x) * 0.13); } f.computeVertexNormals(); this.add(f, [1.5, 1.9, 2.3], at(-0.24 + (i % 3) * 0.24, 0.255, i < 3 ? -0.1 : 0.12), [0, ry + 1.35 + this.r() * 0.45, 0]); }
    return this;
  }
  float(p: V3, r: number, col: V3) { return this.add(new THREE.SphereGeometry(r, 10, 7), col, p); }
  geometry() { return fuse(this.list, KEYS); }
  done(into: THREE.Object3D, reflect = true) { const m = new THREE.Mesh(this.geometry(), wood()); m.castShadow = m.receiveShadow = true; if (reflect) m.layers.enable(1); into.add(m); return m; }
}
const ROPE: V3 = [2.1, 1.75, 1.15];
export type Pane = { p: THREE.Vector3; n: THREE.Vector3; w: number; h: number; on: number };

/** A fisherman's hut: tarred boards on a stone foot, courses of shingle, a chimney, and whoever is in still up. Front faces +z. */
export function hut(J: Joinery, panes: Pane[], x: number, y: number, z: number, ry: number, o: { w?: number; d?: number; h?: number; pitch?: number; tint?: V3; lit?: number[]; porch?: boolean } = {}) {
  const { w = 5.2, d = 4.2, h = 2.5, pitch = 0.78, tint = [0.6, 0.55, 0.5], lit = [1, 1], porch = false } = o, T: V3 = [0.85, 0.8, 0.72], S: V3 = [1.25, 1.35, 1.45], R: V3 = [0.42, 0.44, 0.46]; J.move([x, y, z], ry, 0.012);
  J.box(w + 0.24, 1.8, d + 0.24, S, [0, -0.62, 0]); J.box(w, h, d, tint, [0, 0.28 + h / 2, 0], undefined, 1);
  const rise = (d / 2) * pitch, top = 0.28 + h, a = Math.atan(pitch), sl = Math.hypot(d / 2 + 0.45, (d / 2 + 0.45) * pitch);
  const gable = new THREE.CylinderGeometry(1, 1, w, 3, 1); { const P: number[] = []; for (const s of [-1, 1]) P.push(s * (w / 2), top, -d / 2, s * (w / 2), top, d / 2, s * (w / 2), top + rise, 0); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex([0, 1, 2, 3, 5, 4]); g.computeVertexNormals(); J.add(g, tint, [0, 0, 0], [0, 0, 0], 1); gable.dispose(); }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const k = (i + 0.5) / 6, zz = s * (d / 2 + 0.45) * (1 - k), yy = top + rise - Math.abs(zz) * pitch + 0.09; J.box(w + 0.7, 0.055, sl / 6 + 0.1, R, [((i * 37) % 5) * 0.012 - 0.02, yy, zz], [s * (a - 0.075), 0, 0], 2); }
  J.pole([-w / 2 - 0.36, top + rise + 0.13, 0], [w / 2 + 0.36, top + rise + 0.13, 0], 0.07, 0.07, T);
  for (const i of [-1, 1]) for (const j of [-1, 1]) J.box(0.15, h, 0.15, T, [i * w / 2, 0.28 + h / 2, j * d / 2]); // corner posts
  J.box(0.62, 1.7, 0.62, S, [w * 0.27, top + rise * 0.75, -d * 0.17]); J.box(0.76, 0.12, 0.76, S, [w * 0.27, top + rise * 0.75 + 0.85, -d * 0.17]);
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry, 0)), put = (lx: number, ly: number, lz: number, W: number, H: number, on: number, side = 0) => { panes.push({ p: new THREE.Vector3(lx, ly, lz).applyMatrix4(m).add(new THREE.Vector3(x, y, z)), n: new THREE.Vector3(side, 0, side ? 0 : 1).applyMatrix4(m), w: W, h: H, on }); };
  const f = d / 2 + 0.03, win = (lx: number, on: number) => { put(lx, 1.78, f, 0.86, 0.8, on); for (const e of [-1, 1]) { J.box(0.09, 1, 0.09, T, [lx + e * 0.47, 1.78, f]); J.box(1.04, 0.09, 0.1, T, [lx, 1.78 + e * 0.45, f]); J.box(0.44, 0.92, 0.04, [0.5, 0.75, 0.72], [lx + e * 0.78, 1.78, f + 0.05], [0, e * 0.35, 0], 1); } J.box(0.035, 0.8, 0.05, T, [lx, 1.78, f + 0.02]); J.box(0.86, 0.035, 0.05, T, [lx, 1.82, f + 0.02]); };
  win(-w * 0.27, lit[0]); put(w * 0.2, 1.22, f, 0.86, 1.86, lit[1]); for (const e of [-1, 1]) J.box(0.11, 2, 0.11, T, [w * 0.2 + e * 0.49, 1.28, f]); J.box(1.1, 0.12, 0.13, T, [w * 0.2, 2.25, f]); J.box(0.84, 1.84, 0.05, [0.5, 0.42, 0.34], [w * 0.2 + 0.68, 1.22, f + 0.36], [0, -1.05, 0], 1); // a door left open
  J.box(1.3, 0.16, 0.5, S, [w * 0.2, 0.2, f + 0.25]); { put(w / 2 + 0.03, 1.78, 0, 0.8, 0.74, lit[1] * 0.8, 1); J.box(0.05, 0.03, 0.8, T, [w / 2 + 0.05, 1.78, 0]); J.box(0.05, 0.74, 0.03, T, [w / 2 + 0.05, 1.78, 0]); }
  if (porch) { for (const e of [-1, 1]) J.box(0.12, 2.1, 0.12, T, [e * w * 0.46, 1.1, f + 1.7]); J.box(w + 0.5, 0.05, 2, R, [0, 2.45, f + 0.86], [0.24, 0, 0], 2); J.pole([-w * 0.5, 2.2, f + 1.7], [w * 0.5, 2.2, f + 1.7], 0.06, 0.06, T); }
  J.move([0, 0, 0]);
}

/** Lit rooms, seen from outside: brightest low down where the lamp stands. And what falls out of them on the ground. */
export function light(into: THREE.Object3D, panes: Pane[], ground: (x: number, z: number) => number) {
  const P: number[] = [], C: number[] = [], I: number[] = [], sp: number[] = [], sc: number[] = [], si: number[] = [];
  for (const { p, n, w, h, on } of panes) {
    const u = new THREE.Vector3(n.z, 0, -n.x); let b = P.length / 3;
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const a = i / 4 - 0.5, e = j / 4 - 0.5, k = on * (0.35 + 1.15 * Math.exp(-((a - 0.12) ** 2) * 7 - (e + 0.22) ** 2 * 6)); P.push(p.x + u.x * a * w, p.y + e * h, p.z + u.z * a * w); C.push(0.95 * k, 0.4 * k, 0.1 * k); if (i < 4 && j < 4) { const o = b + j * 5 + i; I.push(o, o + 1, o + 5, o + 1, o + 6, o + 5); } }
    b = sp.length / 3; const L = h > 1 ? 7 : 5; for (let j = 0; j <= 6; j++) for (let i = 0; i <= 6; i++) { const a = i / 6 - 0.5, e = j / 6, W = w * (1 + e * 3.4), x = p.x + n.x * e * L + u.x * a * W, z = p.z + n.z * e * L + u.z * a * W, k = on * 0.1 * Math.cos(a * 3.14159) ** 1.6 * (1 - e) ** 1.7 * Math.min(1, e * 5 + 0.3); sp.push(x, ground(x, z) + 0.06, z); sc.push(k, k * 0.42, k * 0.12); if (i < 6 && j < 6) { const o = b + j * 7 + i; si.push(o, o + 1, o + 7, o + 1, o + 8, o + 7); } }
  }
  const make = (p: number[], c: number[], i: number[], add: boolean) => { const g = new THREE.BufferGeometry(), m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: add, depthWrite: !add, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: add, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); g.setIndex(i); const me = new THREE.Mesh(g, m); if (!add) me.layers.enable(1); into.add(me); return me; };
  make(P, C, I, false); make(sp, sc, si, true);
}

/** A clinker skiff, 4.4 m: five strakes a side, thwarts, oars, a wet net in the bottom. Water line at y 0, bow at +z. */
export function skiff() {
  const L = 4.4, B = 1.56, n = 14, J = new Joinery(9), keel = (t: number) => -0.2 + 0.5 * Math.max(0, (t - 0.72) / 0.28) ** 2.2, rail = (t: number) => 0.5 + 0.34 * Math.max(0, t - 0.3) ** 2 + 0.16 * Math.max(0, 0.3 - t), beam = (t: number) => (B / 2) * (t < 0.42 ? 0.76 + 0.24 * Math.sin((t / 0.42) * 1.571) : Math.max(0, 1 - ((t - 0.42) / 0.58) ** 2.3) ** 0.86), at = (t: number, v: number, s: number): V3 => [s * beam(t) * Math.sin(v * 1.5) ** 0.72, keel(t) + (rail(t) - keel(t)) * v ** 1.45, (t - 0.5) * L];
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { // each strake laps the one below by the width of a thumb
    const P: number[] = [], I: number[] = []; for (let i = 0; i <= n; i++) for (const e of [0, 1]) { const p = at(i / n, Math.max(0.02, (k + e) / 5 - (e ? 0 : 0.03)), s), lap = e ? 0 : 0.022; P.push(p[0] + s * lap, p[1], p[2]); if (i < n && e === 0) { const o = i * 2; if (s > 0) I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); else I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); J.add(g, k === 4 ? [0.5, 1.15, 1.2] : k < 1 ? [0.5, 0.3, 0.24] : [1.5, 1.55, 1.5], [0, 0, 0], [0, 0, 0], 2);
  }
  { const P: number[] = [0, 0.15, -L / 2], I: number[] = []; for (let i = 0; i <= 12; i++) P.push(...at(0, Math.abs(i / 6 - 1), i < 6 ? -1 : 1)); for (let i = 1; i <= 12; i++) I.push(0, i, i + 1); const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); J.add(g, [1.3, 1.3, 1.25]); }
  const W: V3 = [1.1, 0.9, 0.68]; for (const s of [-1, 1]) J.rope(Array.from({ length: 9 }, (_, i) => { const p = at(i / 8, 1, s); return [p[0], p[1] + 0.01, p[2]] as V3; }), 0.032, W, 14);
  J.pole([0, keel(1) - 0.05, L / 2 - 0.06], [0, rail(1) + 0.12, L / 2 + 0.05], 0.05, 0.04, W);
  { const P: number[] = [], I: number[] = []; for (let i = 0; i <= 8; i++) { const t = 0.02 + (i / 8) * 0.86; for (const s of [-1, 1]) P.push(s * beam(t) * 0.84, 0.13, (t - 0.5) * L); if (i < 8) { const o = i * 2; I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); J.add(g, [0.55, 0.45, 0.36], [0, 0, 0], [0, 0, 0], 2); } // boards above the bilge, so the sea never shows inside
  for (const t of [0.16, 0.45, 0.7]) J.box(beam(t) * 1.86, 0.045, 0.24, W, [0, 0.4, (t - 0.5) * L]);
  for (const s of [-1, 1]) { J.pole([s * 0.3, 0.47, -1.5], [s * 0.2, 0.5, 1.45], 0.024, 0.02, [1.6, 1.3, 0.95], 5); J.box(0.13, 0.016, 0.52, [1.6, 1.3, 0.95], [s * 0.315, 0.465, -1.7]); }
  { const g = new THREE.SphereGeometry(1, 14, 8, 0, 6.2832, 0, 1.57), P = g.getAttribute("position"), r = rng(4); for (let i = 0; i < P.count; i++) { const k = 0.8 + 0.35 * r(); P.setXYZ(i, P.getX(i) * 0.46 * k, P.getY(i) * 0.26 * k, P.getZ(i) * 0.5 * k); } g.computeVertexNormals(); J.add(g, [0.55, 0.75, 0.62], [0.02, 0.13, -0.78]); for (let i = 0; i < 5; i++) J.float([(r() - 0.5) * 0.7, 0.33, -0.78 + (r() - 0.5) * 0.7], 0.065, [2.6, 1.1, 0.5]); }
  J.coil(0.2, 3, [0, 0.42, 1.0]); return J.geometry();
}

/** Boats on their painters. Each rides the sea under it, and is drawn up short by its rope. */
export class Moored {
  private boats: THREE.InstancedMesh; private ropes: THREE.BufferGeometry; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private P = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private B = new THREE.Vector3(); private D = new THREE.Vector3();
  constructor(into: THREE.Object3D, private list: { x: number; z: number; ry: number; to: V3; col?: number }[], private sea: (x: number, z: number) => number) {
    this.boats = new THREE.InstancedMesh(skiff(), wood(), list.length); this.boats.castShadow = this.boats.receiveShadow = true; this.boats.layers.enable(1); this.boats.frustumCulled = false; list.forEach((b, i) => this.boats.setColorAt(i, new THREE.Color(b.col ?? 0xffffff))); into.add(this.boats);
    const n = list.length * 13 * 4, idx: number[] = [], N = new Float32Array(n * 3); for (let k = 0; k < list.length; k++) for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) { const o = k * 52 + i * 4, a = o + j, b = o + ((j + 1) % 4); idx.push(a, a + 4, b, b, a + 4, b + 4); }
    for (let i = 0; i < n; i++) N.set([[0, 1, 0], [1, 0, 0], [0, -1, 0], [-1, 0, 0]][i % 4], i * 3);
    this.ropes = new THREE.BufferGeometry(); this.ropes.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); this.ropes.setAttribute("normal", new THREE.BufferAttribute(N, 3)); this.ropes.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.3), 2)); this.ropes.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => ROPE[i % 3]), 3)); this.ropes.setIndex(idx);
    const r = new THREE.Mesh(this.ropes, wood()); r.frustumCulled = false; into.add(r);
  }
  update(t: number, still = false) {
    const A = this.ropes.getAttribute("position") as THREE.BufferAttribute, T = still ? 0 : t;
    this.list.forEach((b, k) => {
      const w = Math.sin(T * 0.33 + k * 2.1), ry = b.ry + 0.07 * w + 0.03 * Math.sin(T * 0.81 + k), s = Math.sin(ry), c = Math.cos(ry), x = b.x + 0.16 * Math.sin(T * 0.41 + k * 1.3), z = b.z + 0.12 * Math.sin(T * 0.29 + k), h = (f: number, r: number) => this.sea(x + s * f + c * r, z + c * f - s * r), a = h(1.7, 0), e = h(-1.7, 0), l = h(0, 0.7), r = h(0, -0.7);
      this.E.set(Math.atan2(e - a, 3.4) * 0.8, ry, Math.atan2(l - r, 1.4) * 0.55 + (still ? 0 : 0.02 * Math.sin(t * 1.3 + k)), "YXZ"); this.P.set(x, (a + e + l + r) / 4 + 0.02, z); this.boats.setMatrixAt(k, this.M.compose(this.P, this.Q.setFromEuler(this.E), this.S));
      this.B.set(0, 0.56, 2.05).applyMatrix4(this.M); this.D.set(...b.to); const L = this.B.distanceTo(this.D), sag = 0.1 + L * 0.13;
      for (let i = 0; i <= 12; i++) { const u = i / 12, X = this.B.x + (this.D.x - this.B.x) * u, Y = this.B.y + (this.D.y - this.B.y) * u - sag * 4 * u * (1 - u), Z = this.B.z + (this.D.z - this.B.z) * u, o = k * 52 + i * 4; A.setXYZ(o, X, Y + 0.02, Z); A.setXYZ(o + 1, X + 0.02, Y, Z + 0.004); A.setXYZ(o + 2, X, Y - 0.02, Z); A.setXYZ(o + 3, X - 0.02, Y, Z - 0.004); }
    }); this.boats.instanceMatrix.needsUpdate = true; A.needsUpdate = true;
  }
}

/** The light's own beam. Air scatters forwards, so it flares as it swings your way and thins to nothing as it turns its back. */
export function sweep(len: number, r0: number, r1: number, color: number, power: number) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 28, 1, true); g.translate(0, len / 2, 0); g.rotateX(Math.PI / 2);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { ...U, col: { value: new THREE.Color(color).multiplyScalar(power) } },
    vertexShader: "varying vec3 w; flat varying vec3 d,o; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; d=normalize(mat3(modelMatrix)*vec3(0.,0.,1.)); o=modelMatrix[3].xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: `uniform vec3 col; uniform float uTime; varying vec3 w; flat varying vec3 d,o; ${NOISE}
      void main(){ vec3 V=normalize(cameraPosition-w), c=cross(V,d); float sn=max(length(c),.02); vec3 q=w-o; float off=abs(dot(q,c))/sn, k=dot(V,d), z=clamp((dot(q,d)-k*dot(q,V))/(sn*sn)/${len.toFixed(1)},0.,1.); // where this line of sight passes closest to the middle of the beam, and by how much it misses
        float r=mix(${r0.toFixed(2)},${r1.toFixed(2)},z)*.97, e=max(0.,1.-off*off/(r*r)); e*=e*e; float ph=.42+.4*pow(.5+.5*k,3.)+2.*pow(max(k,0.),14.);
        vec3 m=o+d*z*${len.toFixed(1)}; float dust=.4+.9*fbm(vec2(z*17.-uTime*.05,m.y*.03+off*.12))+.5*(fbm(vec2(z*70.+uTime*.05,off*.5))-.4); float far=(.12+.88*exp(-z*9.))*(1.-smoothstep(.1,.75,z))+1.6*exp(-z*90.);
        gl_FragColor=vec4(col*e*ph*far*max(dust,0.)/max(sn,.35),1.); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 8; return me;
}

/** Drying nets between stakes: a mesh that thins to a haze with distance instead of glittering. */
export function net(w: number, h: number, sag: number) {
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!; x.strokeStyle = "#fff"; x.lineWidth = 3.2; for (const s of [-1, 1]) for (let i = -4; i <= 8; i++) { x.beginPath(); for (let k = 0; k <= 16; k++) { const a = k / 16, X = i * 32 + s * a * 128, Y = a * 128; if (k) x.lineTo(X + Math.sin(a * 25.13) * 1.6, Y); else x.moveTo(X, Y); } x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 0.62, h / 0.62); t.anisotropy = 8;
  const g = new THREE.PlaneGeometry(w, h, 20, 6), P = g.getAttribute("position"); for (let i = 0; i < P.count; i++) { const u = P.getX(i) / w + 0.5, v = 0.5 - P.getY(i) / h, b = Math.sin(u * 9.42) ** 2; P.setY(i, P.getY(i) - sag * (1 - Math.abs(Math.cos(u * 9.42))) * (1 - 0.3 * v) - 0.16 * v * Math.sin(u * 13)); P.setZ(i, 0.22 * v * Math.sin(u * 17 + v * 2) * b + 0.1 * v); } g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ alphaMap: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0x8a8464, roughness: 1 }); m.userData.rim = 0.6; const me = new THREE.Mesh(g, weather(m)); me.renderOrder = 6; return me;
}
