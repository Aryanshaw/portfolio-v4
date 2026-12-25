import * as THREE from "three";
import { texture } from "../assets";
import { rng, weather } from "../shared";
import { canvasTexture } from "./common";

/** What is left of a library that the forest has been reading for two hundred years. */
type P3 = [number, number, number]; type RGB = [number, number, number]; type Floor = (x: number, z: number) => number;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Cut stone and grown wood, gathered into one draw. */
export class Heap {
  private p: number[] = []; private n: number[] = []; private t: number[] = []; private c: number[] = []; private i: number[] = [];
  constructor(readonly r: () => number, private k = 0.3) {}
  private v(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: RGB, s = 1) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.t.push(u, v); this.c.push(c[0] * s, c[1] * s, c[2] * s); return this.p.length / 3 - 1; }
  /** A triangle, turned to face the way its corners say it does. */
  private f(a: number, b: number, c: number) { const p = this.p, n = this.n, x = (i: number, j: number, k: number) => p[i * 3 + k] - p[j * 3 + k], ux = x(b, a, 0), uy = x(b, a, 1), uz = x(b, a, 2), vx = x(c, a, 0), vy = x(c, a, 1), vz = x(c, a, 2), d = (k: number) => n[a * 3 + k] + n[b * 3 + k] + n[c * 3 + k]; if ((uy * vz - uz * vy) * d(0) + (uz * vx - ux * vz) * d(1) + (ux * vy - uy * vx) * d(2) < 0) this.i.push(a, c, b); else this.i.push(a, b, c); }
  /** One block: corners knocked about, every edge worn round. 44 triangles. */
  block(w: number, h: number, d: number, at: P3, rot: P3 = [0, 0, 0], tone = 1, worn = 0.06) {
    const r = this.r, M = new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, "YXZ")), V(1, 1, 1)), H = [w / 2, h / 2, d / 2], ou = r() * 7, ov = r() * 7, g = tone * (0.8 + 0.34 * r()), col: RGB = [g * (0.98 + 0.06 * r()), g, g * (0.9 + 0.08 * r())], id: number[][] = [];
    const s = (i: number) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
    for (let i = 0; i < 8; i++) { const q = s(i), j = [r(), r(), r()].map((x) => (x - 0.7) * worn), c = worn * (0.6 + 1.1 * r()); id.push([0, 1, 2].map((a) => { const o = [0, 1, 2].map((b) => q[b] * (H[b] + j[b] - (b === a ? 0 : Math.min(c, H[b] * 0.45)))), N = V(a === 0 ? q[0] : 0, a === 1 ? q[1] : 0, a === 2 ? q[2] : 0).transformDirection(M), [x, y] = a === 0 ? [o[2], o[1]] : a === 1 ? [o[0], o[2]] : [o[0], o[1]]; return this.v(V(o[0], o[1], o[2]).applyMatrix4(M), N, x * this.k + ou, y * this.k + ov, col, q[1] < 0 ? 0.74 : 1); })); }
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const e of [0, 1 << a]) { const k = [e, e | (1 << b), e | (1 << c), e | (1 << b) | (1 << c)].map((i) => id[i][a]); this.f(k[0], k[1], k[2]); this.f(k[1], k[3], k[2]); } for (const m of [0, 1 << a, 1 << b, (1 << a) | (1 << b)]) { const n = m | (1 << c); this.f(id[m][a], id[m][b], id[n][a]); this.f(id[m][b], id[n][b], id[n][a]); } }
    for (const q of id) this.f(q[0], q[1], q[2]); return this;
  }
  /** Root, limb or creeper through some points, thick here and thin there. */
  tube(pts: THREE.Vector3[], rad: number[], n: number, sides: number, col: RGB, knot = 0.12) {
    const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"), L = c.getLength(), T = V(0, 0, 0), N = V(0.3, 0.1, 0.9), B = V(0, 0, 0), P = V(0, 0, 0), q = V(0, 0, 0), ph = this.r() * 9, b0 = this.p.length / 3;
    for (let i = 0; i <= n; i++) {
      const k = i / n, f = k * (rad.length - 1), j = Math.min(rad.length - 2, Math.floor(f)), R = rad[j] + (rad[j + 1] - rad[j]) * (f - j); c.getPoint(k, P); c.getTangent(k, T); B.crossVectors(T, N).normalize(); N.crossVectors(B, T).normalize();
      for (let s = 0; s <= sides; s++) { const a = (s / sides) * 6.2832, e = R * (1 + knot * Math.sin(a * 2 + ph + k * 9) + knot * 0.6 * Math.sin(a * 3 - ph + k * L * 1.7)); q.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); this.v(P.clone().addScaledVector(q, e), q, (s / sides) * Math.max(1, Math.round(R * 5)), k * L * 0.34, col, 0.78 + 0.3 * Math.sin(k * L * 2.1 + ph) ** 2); }
      if (i) for (let s = 0; s < sides; s++) { const o = b0 + (i - 1) * (sides + 1) + s, u = o + sides + 1; this.f(o, u, o + 1); this.f(o + 1, u, u + 1); }
    } return this;
  }
  /** A flagstone: any outline, lying as the ground lies, or as something underneath has left it. */
  flag(poly: [number, number][], y: number, tx: number, tz: number, tone: number, deep = 0.22) {
    const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length, cz = poly.reduce((a, q) => a + q[1], 0) / poly.length, o = this.r() * 5, up = V(-tx, 1, -tz).normalize(), h = (x: number, z: number) => y + (x - cx) * tx + (z - cz) * tz, col: RGB = [tone, tone, tone * 0.93];
    const top = poly.map(([x, z]) => { const X = cx + (x - cx) * 0.94, Z = cz + (z - cz) * 0.94; return this.v(V(X, h(X, Z), Z), up, x * this.k + o, z * this.k + o, col); }), m = this.v(V(cx, y, cz), up, cx * this.k + o, cz * this.k + o, col, 1.05);
    const rim = poly.map(([x, z]) => { const N = V(x - cx, 0, z - cz).normalize(); return [this.v(V(x, h(x, z) - 0.035, z), N, x * this.k + o, z * this.k + o, col, 0.8), this.v(V(x, h(x, z) - deep, z), N, x * this.k + o + 0.05, z * this.k + o, col, 0.4)]; });
    poly.forEach((_, i) => { const j = (i + 1) % poly.length; this.f(m, top[i], top[j]); this.f(top[i], rim[i][0], top[j]); this.f(top[j], rim[i][0], rim[j][0]); this.f(rim[i][0], rim[i][1], rim[j][0]); this.f(rim[j][0], rim[i][1], rim[j][1]); }); return this;
  }
  /** Turned on a wheel, once: a radius for each height, and flutes if it was ever a column. */
  drum(prof: [number, number][], at: P3, rot: P3, tone: number, flute = 0, sides = 20) {
    const M = new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, "YXZ")), V(1, 1, 1)), b = this.p.length / 3, W = sides + 1, chip = this.r() * 9;
    prof.forEach(([R, y], j) => { const [R0, y0] = prof[Math.max(0, j - 1)], [R1, y1] = prof[Math.min(prof.length - 1, j + 1)]; for (let s = 0; s <= sides; s++) { const a = (s / sides) * 6.2832, e = R * (1 - flute * (s % 2) - 0.05 * Math.max(0, Math.sin(a * 2 + chip + y * 3))), ny = R0 - R1, nr = y1 - y0 || 1e-3; this.v(V(Math.cos(a) * e, y, Math.sin(a) * e).applyMatrix4(M), V(Math.cos(a) * nr, ny, Math.sin(a) * nr).normalize().transformDirection(M), (s / sides) * 6.28 * 0.6 * this.k * 2, y * this.k + chip + R * 0.2, [tone, tone, tone * 0.93], (s % 2 && flute ? 0.72 : 1) * (j ? 1 : 0.7)); if (j && s < sides) { const o = b + (j - 1) * W + s; this.f(o, o + W, o + 1); this.f(o + 1, o + W, o + W + 1); } } }); return this;
  }
  done(mat: THREE.Material, into: THREE.Object3D, reflect = true) { const g = new THREE.BufferGeometry(), a = (k: string, v: number[], n: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); a("position", this.p, 3); a("normal", this.n, 3); a("uv", this.t, 2); a("color", this.c, 3); g.setIndex(this.i); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.renderOrder = -1; /* first, so the ground and the wood behind it are never shaded */ if (reflect) m.layers.enable(1); into.add(m); return m; }
}

/** Moss wherever rain can lie, damp running down from it, lichen in between. */
export const overgrown = <T extends THREE.MeshStandardMaterial>(m: T, moss = 1) => { m.userData.rim = 0.1; return weather(m, (s) => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
  { vec3 nw=normalize((vec4(vNormal,0.)*viewMatrix).xyz); float a=fbm(vAirPos.xz*.42+vAirPos.y*.31), b=fbm(vec2((vAirPos.x+vAirPos.z)*2.3,vAirPos.y*1.7)), c=vn(vec2((vAirPos.x-vAirPos.z)*19.,vAirPos.y*17.)), k=smoothstep(.5,.66,a*.55+b*.32+c*.08+nw.y*.1*${moss.toFixed(2)}+.045*${moss.toFixed(2)}), run=smoothstep(.5,.75,fbm(vec2((vAirPos.x+vAirPos.z)*1.1,vAirPos.y*.09)))*(1.-abs(nw.y));
    diffuseColor.rgb*=(.68+.62*b)*(1.-.45*run); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.018,.028,.01),vec3(.062,.088,.026),c*.6+b*.5),k*.8); }`); }, "moss" + moss); };

/** Where the shelves were, and how much of each is still up. Angles from due north of her, in degrees. */
const BAYS = [-104, -86, -68, -50, -32, -14, 14, 32, 50, 68, 86, 104], R = 10.6, rad = Math.PI / 180;
const height = (a: number) => { const q = Math.abs(a); return 19.4 - 0.0007 * (q - 30) ** 2 * (a < 0 ? 1.25 : 0.6) - (a < -60 ? 1.1 : a > 80 ? 2.2 : 0) + 0.55 * Math.sin(a * 0.31) + 0.4 * Math.sin(a * 0.83 + 1); };

const pause = () => new Promise((q) => setTimeout(q));
export async function library(g: THREE.Group, S: { x: number; z: number }, floor: Floor, keep: (x: number, z: number) => boolean) {
  const r = rng(77), st = new Heap(r), pave = new Heap(rng(13), 0.42), wood = new Heap(rng(41), 0.5), books: { m: THREE.Matrix4; c: THREE.Color }[] = [], at = (a: number, q: number, y: number): P3 => [S.x + Math.sin(a * rad) * q, y, S.z - Math.cos(a * rad) * q];
  const E = new THREE.Euler(), Q = new THREE.Quaternion(), hide = [0x4a2417, 0x5c3a1c, 0x2d3324, 0x3a2a3c, 0x6a5530, 0x3c1a16, 0x24323a, 0x71603f], volume = (p: THREE.Vector3, ry: number, tilt: number, w: number, h: number, d: number, flat = 0) => books.push({ m: new THREE.Matrix4().compose(p, Q.setFromEuler(E.set(0, ry, flat ? Math.PI / 2 : tilt, "YXZ")).clone(), flat ? V(d, w, h) : V(w, h, d)), c: new THREE.Color(hide[Math.floor(r() * hide.length)]).multiplyScalar(0.7 + 0.8 * r()) });
  // piers
  for (const a of BAYS) { const [x, , z] = at(a, R, 0), arch = Math.abs(a) === 14, top = arch ? 17.5 : height(a) + 0.5; for (let y = floor(x, z) - 0.5; y < top; ) { const h = 0.5 + 0.22 * r(), last = !arch && top - y < 1.2; st.block(1.04 + 0.1 * r(), h, 1.16 + 0.1 * r(), [x + (r() - 0.5) * 0.06, y + h / 2, z + (r() - 0.5) * 0.06], [last ? (r() - 0.5) * 0.12 : 0, -a * rad + (r() - 0.5) * (last ? 0.5 : 0.05), 0], 0.95, 0.07); y += h; } }
  await pause();
  // the bays between, each with its back wall and what shelves it kept
  for (let b = 0; b < BAYS.length - 1; b++) {
    const a = (BAYS[b] + BAYS[b + 1]) / 2; if (!Math.round(a)) continue; if (b % 3 === 0) await pause(); const W = 2 * R * Math.sin(9 * rad), rc = R * Math.cos(9 * rad), ry = -a * rad, cx = Math.cos(a * rad), cz = Math.sin(a * rad), [bx, , bz] = at(a, rc, 0), gy = floor(bx, bz), put = (u: number, y: number, q: number): P3 => { const p = at(a, rc + q, y); return [p[0] + cx * u, y, p[2] + cz * u]; };
    for (let y = gy - 0.4, k = 0; ; k++) { const h = 0.56 + 0.12 * r(); if (y > height(a) + 0.8) break; for (let u = -W / 2 - (k % 2) * 0.5; u < W / 2; ) { const w = 0.95 + 0.7 * r(), m = u + w / 2, t = height(a + (m / R) / rad) + (r() - 0.5) * 0.7; if (y + h * 0.6 < t && Math.abs(m) < W / 2 + 0.1) st.block(w, h, 0.62, put(m, y + h / 2, 0.72 + (r() - 0.5) * 0.05), [0, ry + (r() - 0.5) * 0.02, 0], 0.62, 0.05); u += w; } y += h; }
    for (let y = 13.35; y < height(a) - 0.7; y += 1.22) {
      if (y < gy + 0.35) continue; const gone = r() < 0.16, half = r() < 0.2 ? -1 : 1, slip = r() < 0.18 ? 0.09 * half : 0; if (gone) continue;
      st.block(W - 0.8, 0.17, 0.95, put(0, y, 0.12), [0, ry, 0], 0.9, 0.05); const dense = r() < 0.2 ? 0.3 : 0.86; void slip;
      for (let u = -W / 2 + 0.62; u < W / 2 - 0.6; ) { const w = 0.07 + 0.13 * r() * r() + 0.03, h = 0.5 + 0.42 * r(), k = r(); if (k > dense) { if (k > 0.97 && u < W / 2 - 1.3) { for (let j = 0, yy = y + 0.085; j < 2 + r() * 3; j++) { const t = 0.08 + 0.09 * r(); volume(V(...put(u + 0.38, yy + t / 2, 0.12)), ry + (r() - 0.5) * 0.4, 0, 0.62, 0.55, t, 1); yy += t; } u += 0.85; } else u += 0.12 + r() * 0.5; continue; } const lean = r() < 0.16 ? (r() - 0.5) * 0.42 : 0; volume(V(...put(u + w / 2, y + 0.085 + (h / 2) * Math.cos(lean), 0.06 + 0.12 * r())), ry, lean, w, h, 0.5 + 0.14 * r()); u += w + 0.012 + Math.abs(lean) * 0.4; }
    }
    st.block(W - 0.1, 0.34, 1.3, put(0, gy + 0.02, -0.1), [0, ry, 0], 0.85, 0.09);
  }
  // the door in the middle is still an arch, though nothing about it says it should be
  { const z = S.z - R * Math.cos(14 * rad), n = 11; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI, q = 2.52 + 0.06 * r(); st.block(0.78, 0.86, 1.2 + 0.1 * r(), [S.x - Math.cos(a) * q, 17.42 + Math.sin(a) * q, z + (r() - 0.5) * 0.08], [0, 0, Math.PI / 2 - a], 1, 0.06); } for (const [x, y, w] of [[-2.1, 19.65, 1.1], [2.2, 19.6, 1.2], [-1.2, 20.45, 1.0], [2.9, 18.9, 0.9], [-2.95, 18.9, 1.0], [2.5, 20.2, 0.8]] as P3[]) st.block(w, 0.56, 0.9, [S.x + x, y, z + 0.05], [0, (r() - 0.5) * 0.1, 0], 0.85, 0.08); for (let k = 0; k < 3; k++) st.block(4.4 - 0.3 * k, 0.3, 0.8, [S.x, floor(S.x, z + 1.4 - k * 0.7) + 0.05 + k * 0.04, z + 1.4 - k * 0.7], [0, (r() - 0.5) * 0.05, 0.01], 0.95, 0.09); }
  // what has come down since
  for (let k = 0; k < 46; k++) { const a = k < 26 ? -112 + r() * 74 : -110 + r() * 225, q = k < 30 ? 9.4 - r() * r() * 4.2 : 12.4 + r() * 3, s = 0.35 + 0.75 * r() ** 2, [x, , z] = at(a, q, 0); if (!keep(x, z) || (q < 9.5 && !keep(x * 0.92 + S.x * 0.08, z + 1.4))) continue; st.block(s * (1 + 0.6 * r()), s * 0.8, s * (0.8 + 0.4 * r()), [x, floor(x, z) + s * 0.16, z], [(r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9], 0.95, 0.08); }
  await pause();
  // crazy paving: where the stones still are, they are the shape their neighbours leave them
  { const P: [number, number][] = [], q = rng(12); for (let j = -9; j < 34; j++) for (let i = -12; i <= 12; i++) P.push([S.x + (i + (j & 1) * 0.5 + (q() - 0.5) * 0.62) * 1.12, S.z + (j + (q() - 0.5) * 0.62) * 0.98]);
    for (const [x, z] of P) { const d = Math.hypot(x - S.x, z - S.z), path = Math.abs(x - S.x - 1.6 * Math.sin((z - S.z) * 0.16)) < 2.1 && z > S.z + 6, patch = Math.sin(x * 0.83 + 1.7) + Math.sin(z * 0.71 - x * 0.35 + 0.6); if ((d > 12.6 && !path) || d < 5.6 || !keep(x, z) || q() < 0.1 + 0.3 * Math.max(0, (d - 9) / 8) + (patch < -0.45 ? 0.75 : 0)) continue;
      let poly: [number, number][] = [[x - 1, z - 1], [x + 1, z - 1], [x + 1, z + 1], [x - 1, z + 1]];
      for (const [a, b] of P) { const dx = a - x, dz = b - z, l = dx * dx + dz * dz; if (!l || l > 5) continue; const side = (p: [number, number]) => (p[0] - x) * dx + (p[1] - z) * dz - l / 2, out: [number, number][] = []; poly.forEach((p, i) => { const n = poly[(i + 1) % poly.length], s = side(p), t = side(n); if (s <= 0) out.push(p); if (s * t < 0) { const k = s / (s - t); out.push([p[0] + (n[0] - p[0]) * k, p[1] + (n[1] - p[1]) * k]); } }); poly = out; if (poly.length < 3) break; }
      if (poly.length < 3) continue; const e = 0.3, y = floor(x, z), up = q() < 0.14 ? 0.16 : 0.03, sx = (floor(x + e, z) - floor(x - e, z)) / (2 * e) + (q() - 0.5) * up * 2, sz = (floor(x, z + e) - floor(x, z - e)) / (2 * e) + (q() - 0.5) * up * 2; pave.flag(poly.map(([a, b]) => [x + (a - x) * 0.93, z + (b - z) * 0.93]), y + 0.035 + q() * 0.045 + up * 0.12 - 0.02, sx, sz, 0.42 + 0.36 * q()); } }
  await pause();
  // the fig: it came for a crack in the wall, and stayed. One strand from the end of each root to the end of a limb
  { const w = wood.r, A = 41, O = at(A, R + 0.2, 19.6), bark: RGB = [0.5, 0.45, 0.37], dir = (a: number) => V(Math.sin(a), 0, -Math.cos(a));
    for (let k = 0; k < 13; k++) { const front = k < 9, off = front ? (k - 4) * 4.6 + (w() - 0.5) * 3 : (k - 10.5) * 12, a = A + off, face = front ? R - 0.78 - 0.12 * w() : R + 1.4, foot = front ? R - 2.2 - w() * 3.4 : R + 4, side = off * (1.7 + 0.5 * w()), P = (ang: number, q: number, y: number) => V(...at(ang, q, y)), on = (ang: number, q: number, h: number) => { const p = P(ang, q, 0); p.y = floor(p.x, p.z) + h; return p; }, turn = (k / 13) * 6.283 + 0.4, tw = turn + 1.5, up = 24.5 + w() * 1.5, reach = 4.5 + 3.5 * w();
      const run = [on(A + side * 1.25, foot, -0.12), on(A + side * 1.08 + 3 * (w() - 0.5), (foot + face) / 2, 0.06), on(A + side * 0.85, face - 0.25, 0.22), P(a + 2.5 * (w() - 0.5), face, 15.6 + w()), P(a * 0.75 + A * 0.25 + 2 * (w() - 0.5), face, 17.4), P(A + off * 0.45, face + 0.25, 19.3), V(O[0], 21, O[2]).addScaledVector(dir(turn), 0.72), V(O[0] + 0.1, up, O[2]).addScaledVector(dir(tw), 0.55), V(O[0], up + 3, O[2]).addScaledVector(dir(tw), reach * 0.45), V(O[0], up + 5.5 + w() * 2, O[2]).addScaledVector(dir(tw), reach)];
      wood.tube(run, [0.05, 0.13, 0.2, 0.2, 0.22, 0.3, 0.46, 0.48, 0.3, 0.1].map((x) => x * (0.75 + 0.5 * w())), 34, 7, bark); }
    for (let k = 0; k < 20; k++) { const a = A + (w() - 0.5) * 46, f = R - 0.72, t = 18.9 + w() * 0.5, y1 = 14.2 + w() * 2.5, P = (o: number, y: number) => V(...at(a + o, f - 0.05 * w(), y)); wood.tube([V(...at(A + (a - A) * 0.5, R - 0.3, 19.3)), P(0, t - 0.4), P(4 * (w() - 0.5), (t + y1) / 2 + 0.6), P(6 * (w() - 0.5), (t + y1) / 2 - 0.6), P(7 * (w() - 0.5), y1)], [0.09, 0.08, 0.06, 0.045, 0.015], 14, 5, bark, 0.05); }
    for (const [x0, z0, x1, z1, x2, z2, q] of [[-13, 20, -9, 21.5, -5.2, 26.5, 0.24], [-14, 27, -10, 28.4, -7.5, 33, 0.2], [13.5, 24, 10.2, 27, 9.6, 32.5, 0.22], [12.6, 15, 10.4, 19.4, 11, 23, 0.16], [-12, 14, -9.7, 17, -10.2, 21, 0.17], [14, 31, 9, 33.5, 5.4, 32.2, 0.17]]) for (let j = 0; j < 2; j++) { const n = 6, T = j ? 0.62 : 1, p = Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * T, u = 1 - t, x = u * u * x0 + 2 * u * t * x1 + t * t * x2 + (w() - 0.5) * 0.5 + j * t * 1.6, z = u * u * z0 + 2 * u * t * z1 + t * t * z2 + (w() - 0.5) * 0.5 - j * t * 1.2; return V(x, floor(x, z) + q * (i === n - 1 ? -0.7 : 0.15 + 0.5 * w()), z); }); wood.tube(p, [q * 1.5, q, q * 0.9, q * 0.6, q * 0.35, q * 0.1].map((v) => v * (j ? 0.6 : 1)), 16, 7, bark); }
    // creepers let down from the fig, since nothing else is overhead, not all of them straight
    for (const [x, z, top, len] of [[7.4, 8.2, 26, 9], [4.6, 5.6, 27, 7], [9.8, 7.6, 26.5, 10.6]]) { const e = (w() - 0.5) * 1.6; wood.tube([V(x, top, z), V(x + e * 0.2, top - len * 0.4, z + 0.2), V(x + e, top - len * 0.75, z), V(x + e * 0.6, top - len, z + 0.3)], [0.05, 0.035, 0.03, 0.012], 10, 4, [0.3, 0.3, 0.22], 0); } }
  const stone = overgrown(new THREE.MeshStandardMaterial({ map: texture("/t/mossy_rock.webp", true), normalMap: texture("/t/mossy_rock_n.webp"), color: 0xb7b19c, roughness: 0.95, vertexColors: true }));
  const bark = overgrown(new THREE.MeshStandardMaterial({ map: texture("/t/rock_face_03.webp", true), normalMap: texture("/t/rock_face_03_n.webp"), color: 0xc4b49a, roughness: 0.95, vertexColors: true }), 0.55);
  return { stone: st, wood, books, volume, finish() {
    st.done(stone, g); wood.done(bark, g); pave.done(stone, g, false).castShadow = false; // flat on the ground: a shadow map only draws lines on it
    const m = weather(new THREE.MeshStandardMaterial({ roughness: 0.82 }), (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vB; varying vec3 vBn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB=position; vBn=normal;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vB; varying vec3 vBn;").replace("#include <color_fragment>", `#include <color_fragment>
      { float y=vB.y+.5, band=smoothstep(.012,.0,abs(abs(y-.5)-.3))+smoothstep(.012,.0,abs(abs(y-.5)-.36)), sp=step(.5,vBn.z); diffuseColor.rgb*=.6+.8*fbm(vec2((vAirPos.x+vAirPos.z)*5.,vAirPos.y*3.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.25,.09),band*sp*.55); if(abs(vBn.y)>.5||vBn.z<-.5) diffuseColor.rgb=vec3(.42,.35,.22)*(.8+.2*sin(vB.x*110.)+.1*sin(vB.x*37.)); diffuseColor.rgb*=1.-.4*smoothstep(.32,.5,abs(vB.x))*sp; }`); }, "tome");
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, books.length); books.forEach((b, i) => { im.setMatrixAt(i, b.m); im.setColorAt(i, b.c); }); im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
  } };
}

/** Five places to put a book down. Returns nothing: the book always lies at the same height, facing out. */
export function stand(kind: number, L: Awaited<ReturnType<typeof library>>, x: number, y: number, z: number, a: number, tilt: number) {
  const st = L.stone, wood = L.wood, r = st.r, out = (f: number, s: number, h: number): P3 => [x + Math.sin(a) * f + Math.cos(a) * s, y + h, z + Math.cos(a) * f - Math.sin(a) * s];
  st.block(1.34, 0.26, 0.98, out(0.05, 0, 0.98), [tilt, a, 0], 1, 0.05); // the slab it leans on
  if (kind === 0) { st.drum([[0.62, -0.4], [0.62, 0.02], [0.6, 0.05]], out(0, 0, 0), [0.03, 0, 0.05], 0.9, 0.09, 28); st.drum([[0.5, 0], [0.5, 0.5], [0.46, 0.54], [0, 0.55]], out(-0.04, 0.05, 0.03), [-0.03, 0.4, 0.02], 1, 0.09, 28); st.drum([[0.48, 0], [0.47, 0.42], [0, 0.44]], out(0.02, -0.03, 0.55), [0.05, 0.9, -0.03], 0.95, 0.09, 28); st.drum([[0.5, 0], [0.5, 1.5], [0, 1.52]], out(-0.7, -1.7, 0.36), [0, a + 0.5, Math.PI / 2 + 0.06], 0.9, 0.09, 28); }
  if (kind === 1) { const P: [number, number][] = [[0.95, -0.3], [0.72, 0.1], [0.56, 0.4], [0.52, 0.8], [0.5, 0.95], [0, 0.97]]; wood.drum(P, [x, y, z], [0, 0.4, 0], 0.5, 0.07, 18); for (let k = 0; k < 7; k++) { const b = k * 0.9 + 0.3, q = 1.3 + 0.7 * wood.r(); wood.tube([V(x + Math.sin(b) * 0.4, y + 0.62, z + Math.cos(b) * 0.4), V(x + Math.sin(b) * 0.68, y + 0.22, z + Math.cos(b) * 0.68), V(x + Math.sin(b + 0.2) * q, y - 0.12, z + Math.cos(b + 0.2) * q)], [0.16, 0.15, 0.04], 7, 6, [0.5, 0.45, 0.37]); } }
  if (kind === 2) { st.block(1.7, 0.34, 1.3, out(0, 0, 0.02), [0, a, 0], 0.9, 0.08); st.block(1.24, 0.34, 0.92, out(-0.02, 0.02, 0.35), [0, a + 0.02, 0], 1, 0.05); st.block(1.06, 0.46, 0.78, out(-0.02, 0, 0.73), [0, a, 0], 0.92, 0.05); }
  if (kind === 3) { st.block(1.5, 0.42, 1.2, out(0, 0, 0.02), [0.03, a + 0.1, 0.02], 0.9, 0.1); let h = 0.23; for (let k = 0; h < 0.86; k++) { const t = 0.1 + 0.09 * r(); L.volume(V(...out((r() - 0.5) * 0.12, (r() - 0.5) * 0.16, h + t / 2)), a + (r() - 0.5) * 0.5 + (k % 2) * Math.PI, 0, 1.05 - 0.12 * r(), 0.78 - 0.08 * r(), t, 1); h += t; } }
  if (kind === 4) { st.drum([[0.78, -0.3], [0.78, 0.08], [0.6, 0.14], [0.42, 0.2], [0.36, 0.3], [0.34, 0.62], [0.42, 0.72], [0.56, 0.78], [0.56, 0.9], [0, 0.92]], [x, y, z], [0.02, a, 0.03], 1, 0, 16); for (let k = 0; k < 3; k++) { const p = Array.from({ length: 8 }, (_, i) => { const t = i / 7, b = k * 2.1 + t * 4.4, q = 0.42 + 0.7 * Math.max(0, 0.3 - t) * 2; return V(x + Math.sin(b) * q, y - 0.1 + t * 0.95, z + Math.cos(b) * q); }); wood.tube(p, [0.09, 0.07, 0.05, 0.02], 18, 5, [0.46, 0.44, 0.32], 0.05); } }
}

// ---- paper

const DRAW: ((c: CanvasRenderingContext2D) => void)[] = [ // something in the margin of each, from the hand that wrote it
  (c) => { for (let k = 0; k < 3; k++) { c.beginPath(); for (let x = 0; x <= 230; x += 4) { const y = 34 + k * 42 + Math.sin(x * 0.055 + k * 2) * 12; if (x) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); } c.beginPath(); c.moveTo(60, 8); c.lineTo(60, 140); c.moveTo(158, 8); c.lineTo(158, 140); c.stroke(); },
  (c) => { for (let k = 0; k < 3; k++) c.strokeRect(24 + k * 14, 84 - k * 34, 180 - k * 28, 32); c.beginPath(); c.moveTo(114, 14); c.lineTo(114, -14); c.moveTo(104, -4); c.lineTo(114, -15); c.lineTo(124, -4); c.stroke(); },
  (c) => { c.beginPath(); c.ellipse(46, 30, 34, 12, 0, 0, 7); c.moveTo(12, 30); c.lineTo(12, 104); c.ellipse(46, 104, 34, 12, 0, Math.PI, 0, true); c.lineTo(80, 30); c.moveTo(96, 66); c.lineTo(146, 66); c.moveTo(134, 56); c.lineTo(147, 66); c.lineTo(134, 76); c.stroke(); for (let k = 0; k < 5; k++) c.strokeRect(164 + k * 14, 22, 9, 90); },
  (c) => { c.beginPath(); c.moveTo(30, 6); c.lineTo(200, 6); c.lineTo(134, 70); c.lineTo(134, 120); c.lineTo(98, 134); c.lineTo(98, 70); c.closePath(); c.stroke(); for (let k = 0; k < 9; k++) { c.beginPath(); c.arc(60 + ((k * 47) % 110), 18 + ((k * 13) % 26), 3, 0, 7); c.stroke(); } },
  (c) => { for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(20, 16 + k * 20); c.bezierCurveTo(70, 16 + k * 20, 60, 66, 100, 66); c.moveTo(140, 66); c.bezierCurveTo(180, 66, 170, 16 + k * 20, 220, 16 + k * 20); c.stroke(); } c.strokeRect(100, 46, 40, 40); },
];
const PW = 512, PH = 672, EDGE = 32;
/** Both open pages and, along the bottom, the ends of all the others. */
export function spread(lines: string[] | null, num: string, fell: string, seed: number) {
  return canvasTexture(PW * 2, PH + EDGE, (c) => {
    const r = rng(300 + seed), W = PW * 2; c.fillStyle = "#e2d3b0"; c.fillRect(0, 0, W, PH);
    const blot = (x: number, y: number, q: number, col: string, a: number) => { const g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.7, `rgba(${col},${a * 0.8})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2); };
    for (let i = 0; i < 70; i++) blot(r() * W, r() * PH, 40 + r() * 190, r() < 0.5 ? "250,240,212" : "150,108,56", 0.035 + r() * 0.05); for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${r() < 0.5 ? "90,60,26" : "255,248,226"},${r() * 0.12})`; c.fillRect(r() * W, r() * PH, 1 + r() * 9, 1); } for (let i = 0; i < 46; i++) blot(r() * W, r() * PH, 1.5 + r() * 4, "112,70,30", 0.28);
    for (let i = 0; i < 120; i++) { const e = Math.floor(r() * 4), t = r(); blot(e < 2 ? t * W : e === 2 ? 0 : W, e === 0 ? 0 : e === 1 ? PH : t * PH, 14 + r() * 38, "104,66,28", 0.1); } // browned where hands and weather got at it
    { const g = c.createLinearGradient(PW - 74, 0, PW + 74, 0); g.addColorStop(0, "rgba(70,42,16,0)"); g.addColorStop(0.5, "rgba(56,32,12,.62)"); g.addColorStop(1, "rgba(70,42,16,0)"); c.fillStyle = g; c.fillRect(PW - 74, 0, 148, PH); }
    c.strokeStyle = "rgba(46,29,14,.8)"; c.lineCap = "round"; const row = (x0: number, x1: number, y: number, a: number) => { c.globalAlpha = a; for (let x = x0; x < x1 - 14; ) { const w = 14 + r() * 46; c.lineWidth = 1.5 + r() * 0.9; c.beginPath(); c.moveTo(x, y); for (let q = x; q < Math.min(x1, x + w); q += 3.4) c.lineTo(q + r() * 1.4, y - (r() < 0.16 ? 11 : 5.5) * r() + (r() < 0.1 ? 6 : 0)); c.stroke(); x += w + 8 + r() * 5; } c.globalAlpha = 1; }; // a hand, not a type: near enough to writing, too far to read
    for (let y = 82, k = 0; y < 590; y += 25, k++) { const draw = lines && y > 268 && y < 440; if (!draw) row(62, k === 6 || y > 565 ? 250 : 452 - r() * 14, y, 0.62 + 0.2 * r()); }
    if (lines) { c.save(); c.translate(140, 282); c.lineWidth = 2.6; c.strokeStyle = "rgba(60,32,14,.86)"; DRAW[seed % DRAW.length](c); c.restore(); }
    else for (let y = 82; y < 590; y += 25) row(PW + 60, W - 62, y, 0.7);
    if (lines) { c.fillStyle = "#27180c"; c.textAlign = "center"; let px = 88; do { c.font = `italic 400 ${px}px ${fell}`; px -= 2; } while (Math.max(...lines.map((l) => c.measureText(l).width)) > 408); lines.forEach((l, i) => c.fillText(l, PW * 1.5 + 6, 312 + (i - (lines.length - 1) / 2) * px * 1.2)); c.font = `400 38px ${fell}`; c.fillText(num, PW * 1.5 + 6, 590); c.fillRect(PW * 1.5 - 36, 512, 84, 2.5); }
    for (let y = PH; y < PH + EDGE; y += 1) { const v = 0.5 + 0.45 * r(); c.fillStyle = `rgb(${196 * v + 30},${166 * v + 22},${116 * v + 14})`; c.fillRect(0, y, W, 1); }
  });
}

/** An open book, one draw: two falls of leaves, corners that have curled in the damp, and a leaf that never settled. */
export function book(seed: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], W = 0.62, H = 0.82, nu = 14, nv = 8, r = rng(900 + seed), c0 = 0.7 + r() * 0.6, c1 = 0.5 + r() * 0.8, V0 = EDGE / (PH + EDGE);
  const top = (d: number, v: number, s: number) => 0.055 + Math.sin(Math.min(1, d * 1.22) * Math.PI * 0.8) * 0.085 * (1 - d * 0.4) + 0.075 * d ** 5 * (v ** 4 * (s > 0 ? c0 : c1) + (1 - v) ** 6 * 0.7) + 0.003 * Math.sin(v * 11 + s + seed) * d;
  const sheet = (f: (i: number, j: number) => [number, number, number, number, number], a: number, b: number) => { const o = pos.length / 3; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const q = f(i / a, j / b); pos.push(q[0], q[1], q[2]); uv.push(q[3], q[4]); if (i < a && j < b) { const k = o + j * (a + 1) + i; idx.push(k, k + a + 1, k + 1, k + 1, k + a + 1, k + a + 2); } } };
  sheet((i, j) => { const d = Math.abs(i * 2 - 1), s = i < 0.5 ? -1 : 1; return [s * d * W * (1 - 0.03 * d ** 5 * j ** 4), top(d, j, s), (j - 0.5) * H, i, V0 + (1 - j) * (1 - V0)]; }, nu * 2, nv); // the two open pages
  for (const j of [1, 0]) sheet((i, k) => { const d = Math.abs(i * 2 - 1), s = i < 0.5 ? -1 : 1; return [s * d * W * (1 + 0.012 * k), (top(d, j, s) - 0.075 * d ** 5 * (j ? (s > 0 ? c0 : c1) : 0.7)) * (1 - k) - 0.01 * k, (j - 0.5) * H, i * 3, V0 * (0.96 - 0.9 * k)]; }, nu * 2, 1); // head and tail of the block
  for (const s of [-1, 1]) sheet((i, k) => [s * W * (1 + 0.012 * k), (top(1, i, s) - 0.075 * (i ** 4 * (s > 0 ? c0 : c1) + (1 - i) ** 6 * 0.7)) * (1 - k) - 0.01 * k, (i - 0.5) * H, i * 2, V0 * (0.96 - 0.9 * k)], nv, 1);
  { const s = -1, lift = 0.1 + 0.05 * r(); sheet((i, j) => [s * (i * W * 0.93), top(i, j, s) + 0.004 + lift * Math.sin(i * 2.4) * i * (0.55 + 0.45 * j), (j - 0.5) * H * 0.99, 0.5 - i * 0.5, V0 + (1 - j) * (1 - V0)], nu, 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Pages that got away: some where they fell, some still coming down. */
export function loose(tex: THREE.Texture, spots: THREE.Matrix4[], air: P3[], into: THREE.Object3D) {
  const g = new THREE.PlaneGeometry(0.42, 0.56, 5, 6); g.rotateX(-Math.PI / 2); const p = g.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.42, z = p.getZ(i) / 0.56; p.setY(i, 0.012 + 0.09 * Math.max(0, x + z - 0.25) ** 2 + 0.05 * Math.max(0, -x - z * 0.6 - 0.2) ** 1.6 + 0.008 * Math.sin(z * 9)); } const u = g.getAttribute("uv"); for (let i = 0; i < u.count; i++) u.setXY(i, 0.5 + u.getX(i) * 0.5, 0.06 + u.getY(i) * 0.94); g.computeVertexNormals();
  const mk = () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide, color: 0xd8cfba }), im = new THREE.InstancedMesh(g, weather(mk()), spots.length); spots.forEach((m, i) => im.setMatrixAt(i, m)); im.receiveShadow = true; im.computeBoundingSphere(); into.add(im);
  const fall = `mat3 rt(float t,float p){ float a=.55*sin(t*1.7+p*7.),b=t*.5+p*20.,c=.5*cos(t*1.3+p*11.); return mat3(cos(b),0.,-sin(b),0.,1.,0.,sin(b),0.,cos(b))*mat3(1.,0.,0.,0.,cos(a),sin(a),0.,-sin(a),cos(a))*mat3(cos(c),sin(c),0.,-sin(c),cos(c),0.,0.,0.,1.); }`;
  const fl = new THREE.InstancedMesh(g, weather(mk(), (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime; ${fall}`).replace("#include <beginnormal_vertex>", "float ph=fract(sin(dot(instanceMatrix[3].xz,vec2(12.99,78.23)))*43758.5), ft=fract(uTime/(15.+9.*ph)+ph); mat3 fr=rt(uTime,ph); vec3 objectNormal=fr*normal;").replace("#include <begin_vertex>", "vec3 transformed=fr*position*smoothstep(0.,.08,ft)*smoothstep(1.,.93,ft)+vec3(sin(uTime*.7+ph*30.)*.9,7.*(1.-ft)+.35*sin(uTime*1.7+ph*7.),cos(uTime*.6+ph*17.)*.9);"); }, "loose"), air.length); air.forEach((a, i) => fl.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...a))); fl.frustumCulled = false; into.add(fl); return fl;
}

/** Leaves on top of the leaves in the ground, with an underside and a curl. */
export function litter(spots: { x: number; y: number; z: number }[], into: THREE.Object3D, seed = 5) {
  const r = rng(seed), g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.5, 0.21, 0.09, -0.12, 0, 0.02, -0.08, -0.21, 0.09, -0.12, 0.15, 0.1, 0.24, 0, 0.04, 0.24, -0.15, 0.1, 0.24, 0, 0.16, 0.55], 3)); g.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 5, 1, 5, 4, 2, 3, 6, 2, 6, 5, 4, 5, 7, 5, 6, 7]); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }); m.userData.rim = 0; weather(m); const im = new THREE.InstancedMesh(g, m, spots.length), q = new THREE.Quaternion(), e = new THREE.Euler(), M = new THREE.Matrix4(), hue = [0x4a3018, 0x5e3f1c, 0x3a2715, 0x544822, 0x34361b, 0x5c2e18], c = new THREE.Color();
  spots.forEach((s, i) => { const k = 0.09 + 0.12 * r(); im.setMatrixAt(i, M.compose(V(s.x, s.y + 0.02 + 0.06 * r(), s.z), q.setFromEuler(e.set((r() - 0.5) * 0.7, r() * 6.283, (r() - 0.5) * 0.7 + (r() < 0.3 ? Math.PI : 0), "YXZ")), V(k, k, k))); im.setColorAt(i, c.set(hue[Math.floor(r() * hue.length)]).multiplyScalar(0.6 + 0.7 * r())); }); im.receiveShadow = true; im.computeBoundingSphere(); into.add(im); return im;
}
