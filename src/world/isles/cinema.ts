import * as THREE from "three";
import { NOISE, U, rng, weather } from "../shared";
import type { Spot } from "../kit";
import { matrixOf } from "../kit";
import { canvasTexture } from "./common";
import { Bits, fuse } from "./dress";

/** The furniture of a picture house that packs up when the tide says so. */
type P3 = [number, number, number]; type RGB = [number, number, number]; type Floor = (x: number, z: number) => number;
const WOOD: RGB = [0.24, 0.165, 0.1], PALE: RGB = [0.36, 0.28, 0.19], ROPE: RGB = [0.34, 0.27, 0.17], IRON: RGB = [0.045, 0.047, 0.05], BRASS: RGB = [0.62, 0.4, 0.15], Q = Math.PI / 2;
const indexed = (g: THREE.BufferGeometry) => { if (!g.index) g.setIndex(Array.from({ length: g.getAttribute("position").count }, (_, i) => i)); return g; };
/** A casting: a box nobody could cut a finger on. */
const cast = (w: number, h: number, d: number, r = 0.06) => { const s = new THREE.Shape(), x = w / 2 - 0.015, y = h / 2 - 0.015; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.03, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 3 }); g.translate(0, 0, -(d - 0.03) / 2); return indexed(g); };

let steel_: THREE.MeshStandardMaterial | undefined;
export const steel = () => { if (!steel_) { steel_ = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.4 }); steel_.userData.rim = 0.35; steel_.userData.grain = 0.012; weather(steel_); } return steel_; };
/** The machine. Faces +z, its lens at `LENS`. Both reels turn; hand their angle over every frame. */
export const LENS = new THREE.Vector3(0, 0.06, 1.0);
export function projector(into: THREE.Object3D) {
  const metal = steel();
  const b = new Bits(), green: RGB = [0.05, 0.075, 0.062];
  b.add(cast(0.46, 0.66, 0.62), green, [0, 0, 0.1]).add(cast(0.54, 0.8, 0.52, 0.09), IRON, [0, 0.05, -0.5]).box(0.62, 0.05, 1.3, IRON, [0, -0.38, -0.16]);
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) b.box(0.02, 0.018, 0.34, [0.09, 0.09, 0.09], [s * 0.278, -0.16 + k * 0.075, -0.5], [0, 0, s * 0.5]); // louvres
  b.lathe([[0.15, 0], [0.13, 0.06], [0.1, 0.1], [0.1, 0.42], [0.17, 0.44], [0.17, 0.47], [0.05, 0.56], [0, 0.565]], IRON, [0, 0.43, -0.5]);
  b.lathe([[0.17, 0], [0.17, 0.05], [0.12, 0.07], [0.12, 0.2], [0.145, 0.21], [0.145, 0.27], [0.115, 0.28], [0.115, 0.42], [0.15, 0.44], [0.15, 0.52], [0.128, 0.52], [0.118, 0.42]], BRASS, [0, 0.06, 0.43], [Q, 0, 0], 22);
  b.box(0.012, 0.3, 0.22, BRASS, [0.236, 0.06, 0.2]); for (const [y, z, q] of [[0.27, 0.26, 0.05], [-0.13, 0.24, 0.05], [0.06, 0.05, 0.035], [-0.2, 0.0, 0.035]]) b.lathe([[q, 0], [q, 0.02], [q * 0.7, 0.03], [q * 0.7, 0.1], [q, 0.11], [q, 0.13], [0, 0.13]], BRASS, [0.235, y, z], [0, 0, -Q], 12);
  const up: P3 = [0.4, 0.86, 0.2], dn: P3 = [0.4, -0.12, -0.36]; for (const [a, c] of [[[0.25, 0.28, 0.1], up], [[0.27, -0.05, -0.3], dn]] as [P3, P3][]) { b.pole([a[0], a[1], a[2] - 0.05], [a[0], c[1], c[2] - 0.02], 0.03, 0.024, IRON, 6); b.pole([a[0], c[1], c[2]], [c[0] + 0.07, c[1], c[2]], 0.022, 0.022, BRASS, 8); }
  b.pole([-0.24, -0.08, 0.16], [-0.36, -0.08, 0.16], 0.02, 0.02, BRASS, 8).pole([-0.36, -0.08, 0.16], [-0.37, 0.1, 0.28], 0.014, 0.014, IRON, 6).pole([-0.37, 0.1, 0.28], [-0.47, 0.1, 0.28], 0.024, 0.022, WOOD, 8);
  const film: P3[] = [[0.4, 0.68, 0.46], [0.36, 0.31, 0.27], [0.36, 0.1, 0.3], [0.36, -0.08, 0.28], [0.36, -0.23, 0.05], [0.4, -0.3, -0.2]]; for (let i = 1; i < film.length; i++) { const A = new THREE.Vector3(...film[i - 1]), B = new THREE.Vector3(...film[i]), g = new THREE.BoxGeometry(0.04, 0.004, A.distanceTo(B)); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), B.clone().sub(A).normalize())); const m = A.add(B).multiplyScalar(0.5); b.add(g, [0.03, 0.018, 0.012], [m.x, m.y, m.z]); }
  b.done(into, metal, true);
  const slit = new THREE.Mesh(fuse([-1, 1].flatMap((s) => Array.from({ length: 5 }, (_, k) => new THREE.BoxGeometry(0.004, 0.02, 0.3).translate(s * 0.272, -0.122 + k * 0.075, -0.5))), ["position"]), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.5) })); into.add(slit); // the lamp, getting out where it can
  const reel = (at: P3, wound: number) => { const w = new Bits(), T: RGB = [0.3, 0.26, 0.18]; for (const x of [-0.036, 0.036]) { w.add(new THREE.TorusGeometry(0.44, 0.014, 5, 40), T, [x, 0, 0], [0, Q, 0]); w.add(new THREE.TorusGeometry(0.13, 0.016, 5, 20), T, [x, 0, 0], [0, Q, 0]); for (let k = 0; k < 5; k++) { const a = k * 1.2566, g = new THREE.BoxGeometry(0.008, 0.34, 0.085); g.translate(0, 0.28, 0); g.rotateX(a); w.add(g, T, [x, 0, 0]); } } w.lathe([[0.05, -0.07], [0.05, 0.07], [0, 0.07]], BRASS, [0, 0, 0], [0, 0, Q], 10); w.lathe([[0.06, -0.026], [wound, -0.026], [wound, 0.026], [0.06, 0.026]], [0.05, 0.028, 0.02], [0, 0, 0], [0, 0, Q], 36); const o = new THREE.Group(); o.position.set(...at); w.done(o, metal); into.add(o); return o; };
  return [reel(up, 0.36), reel(dn, 0.24)];
}

/** What the light goes through on its way: five planes, a handful of steps between them, and whatever is hanging there. Corners and lens in the parent's metres. */
export function throwLight(into: THREE.Object3D, lens: THREE.Vector3, corners: THREE.Vector3[], n: number) {
  const base = into.position, W = (v: THREE.Vector3) => v.clone().add(base), L = W(lens), c = corners.map(W), mid = c.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(0.25), axis = mid.clone().sub(L), D = axis.length(); axis.normalize();
  const planes = c.map((v, i) => { const N = v.clone().sub(L).cross(c[(i + 1) % 4].clone().sub(L)).normalize(); if (N.dot(mid.clone().sub(L)) > 0) N.negate(); return new THREE.Vector4(N.x, N.y, N.z, -N.dot(L)); }), end = axis.clone(); planes.push(new THREE.Vector4(end.x, end.y, end.z, -end.dot(L) - D * 0.985));
  const p = [lens, ...corners.map((v) => lens.clone().lerp(v, 0.985))], g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p.flatMap((v) => [v.x, v.y, v.z]), 3)); const idx = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 3, 2, 1, 4, 3]; // wound so the far side can be drawn on its own, whichever way the corners run
  { const a = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])), q = p[3].clone().sub(p[0]); if (a.dot(q) > 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; } g.setIndex(idx);
  const side = c[1].clone().sub(c[0]).normalize(), u = { uTime: U.uTime, uNoise: U.uNoise, P: { value: planes }, L: { value: L }, X: { value: axis }, S: { value: side }, col: { value: new THREE.Color(1, 1, 1) }, k: { value: 1 } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: "varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: `uniform vec4 P[5]; uniform vec3 L,X,S,col; uniform float uTime,k; varying vec3 w; ${NOISE}
      void main(){ vec3 o=cameraPosition,d=normalize(w-o); float a=0.,b=1e4,cap=0.; for(int i=0;i<5;i++){ float q=dot(P[i].xyz,d),h=dot(P[i].xyz,o)+P[i].w; if(q<0.) a=max(a,-h/q); else { float t=-h/max(q,1e-5); if(t<b){ b=t; cap=i==4?1.:0.; } } } if(b<=a) discard;
        vec3 Y=cross(X,S); float s=0., far=exp(-a*.004)*mix(1.,.2*smoothstep(.0,.5,length(cross(d,X))),cap); for(int i=0;i<5;i++){ vec3 p=o+d*mix(a,b,(float(i)+.5)*.2), r=p-L; float z=max(.3,dot(r,X)); vec2 q=vec2(dot(r,S),dot(r,Y))/z; float e=-max(max(dot(P[0].xyz,p)+P[0].w,dot(P[1].xyz,p)+P[1].w),max(dot(P[2].xyz,p)+P[2].w,dot(P[3].xyz,p)+P[3].w));
          float ray=.35+1.3*smoothstep(.25,.8,vn(q*vec2(46.,60.)+uTime*vec2(.21,.13))), smoke=smoothstep(.22,.78,fbm(vec2(p.x*.11+p.z*.05-uTime*.022,p.y*.19-p.z*.06-uTime*.035))); s+=smoothstep(0.,.03,e/z)*ray*(.4+1.15*smoke)*(1./(.5+.045*z*z)+.022); }
        gl_FragColor=vec4(col*k*.026*s*min(b-a,14.)*far,1.); }` });
  const shaft = new THREE.Mesh(g, m); shaft.renderOrder = 8; into.add(shaft);
  // dust: born, lives and dies inside the light
  const r = rng(8), dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, r), 3)); const near = lens.clone().lerp(mid.clone().sub(base), 0.5); dg.boundingSphere = new THREE.Sphere(near, D);
  const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, col: u.col, C: { value: corners }, L: { value: lens } }, vertexShader: `uniform float uTime; uniform vec3 C[4],L; varying float a; void main(){ float h=fract(position.x*91.7+position.y*37.3); vec3 q=fract(position+uTime*vec3(.006+.008*h,-.007*h-.002,.004*(h-.5))); vec3 e=smoothstep(0.,.08,q)*smoothstep(1.,.92,q); float z=.03+.8*q.z*q.z; vec3 p=mix(L,mix(mix(C[0],C[1],q.x),mix(C[3],C[2],q.x),q.y),z); p+=vec3(sin(uTime*.5+h*40.),sin(uTime*.7+h*70.),0.)*.12*min(1.,z*6.);
      vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float px=(.012+.022*h)*1100./-v.z; gl_PointSize=clamp(px,1.4,9.); a=e.x*e.y*e.z*min(1.,px/1.4)*(.45+.55*sin(uTime*(.6+h)+h*50.))*.55/(.25+z*2.2)*smoothstep(1.5,4.,-v.z); }`, fragmentShader: "uniform vec3 col; varying float a; void main(){ float s=smoothstep(.5,.05,length(gl_PointCoord-.5)); gl_FragColor=vec4(col*s*a,1.); }" });
  const dust = new THREE.Points(dg, dm); dust.renderOrder = 9; into.add(dust); return u;
}

/** Six things to sit on, none of which came with the others. Front faces -z, on the ground at 0. */
function kinds() {
  const mk = (f: (b: Bits) => void) => { const b = new Bits(); f(b); return b.done(new THREE.Group()); }, strip = (pts: [number, number][], w: number, cols: RGB[], b: Bits, n = 5) => { for (let k = 0; k < n; k++) { const g = new THREE.PlaneGeometry(w / n, 1, 1, pts.length - 1), p = g.getAttribute("position"); for (let i = 0; i < p.count; i++) { const j = Math.floor(i / 2); p.setXYZ(i, p.getX(i) + (k - (n - 1) / 2) * (w / n), pts[j][1], pts[j][0]); } g.computeVertexNormals(); b.add(g, cols[k % cols.length]); } };
  return [
    mk((b) => { b.box(2.3, 0.07, 0.2, PALE, [0, 0.45, -0.115], [0, 0.01, 0]).box(2.24, 0.07, 0.19, WOOD, [0.03, 0.445, 0.11], [0, -0.015, 0]); for (const x of [-0.8, 0.82]) b.lathe([[0.17, -0.12], [0.165, 0.2], [0.175, 0.41], [0, 0.415]], [0.2, 0.15, 0.1], [x, 0, 0], undefined, 9); }),
    mk((b) => { for (const x of [-0.31, 0.31]) b.pole([x, 0, -0.46], [x, 0.98, 0.5], 0.022, 0.02, PALE, 5).pole([x * 0.92, 0, 0.5], [x * 0.92, 0.46, -0.42], 0.022, 0.02, PALE, 5); b.pole([-0.33, 0.96, 0.48], [0.33, 0.96, 0.48], 0.02, 0.02, PALE, 5).pole([-0.31, 0.45, -0.42], [0.31, 0.45, -0.42], 0.02, 0.02, PALE, 5).pole([-0.29, 0.02, 0.5], [0.29, 0.02, 0.5], 0.018, 0.018, PALE, 5); strip([[0.48, 0.96], [0.33, 0.68], [0.2, 0.46], [0.04, 0.33], [-0.16, 0.3], [-0.32, 0.37], [-0.42, 0.455]], 0.55, [[0.42, 0.36, 0.26], [0.3, 0.09, 0.06]], b); }),
    mk((b) => { b.lathe([[0, 0.4], [0.17, 0.4], [0.185, 0.42], [0.185, 0.45], [0.17, 0.465], [0, 0.465]], WOOD, [0, 0, 0], undefined, 14); for (let k = 0; k < 3; k++) { const a = k * 2.094; b.pole([Math.cos(a) * 0.1, 0.42, Math.sin(a) * 0.1], [Math.cos(a) * 0.21, -0.03, Math.sin(a) * 0.21], 0.022, 0.017, PALE, 6); } }),
    mk((b) => { b.lathe([[0, -1.15], [0.24, -1.14], [0.27, -0.7], [0.25, 0], [0.28, 0.6], [0.26, 1.1], [0, 1.12]], [0.3, 0.26, 0.21], [0, 0.17, 0], [0, 0, Q], 11).lathe([[0.075, 0], [0.05, 0.14], [0, 0.15]], [0.26, 0.22, 0.17], [0.45, 0.36, 0.08], [0.5, 0, 0], 7); }),
    mk((b) => { const red: RGB = [0.24, 0.028, 0.03]; for (const x of [-0.29, 0.29]) { b.add(cast(0.5, 0.11, 0.46, 0.04), red, [x, 0.46, -0.04], [0.05, 0, 0]).add(cast(0.5, 0.62, 0.1, 0.08), red, [x, 0.84, 0.25], [0.18, 0, 0]).box(0.44, 0.02, 0.4, IRON, [x, 0.39, -0.03]); } for (const x of [-0.58, 0, 0.58]) b.box(0.035, 0.62, 0.06, IRON, [x, 0.31, 0.1]).box(0.05, 0.03, 0.44, IRON, [x, 0.015, 0.02]).box(0.06, 0.04, 0.42, WOOD, [x, 0.64, -0.02]); }), // two that were unbolted from somewhere grander
    mk((b) => { const c: RGB = [0.3, 0.12, 0.05]; b.lathe([[0, 0], [0.24, 0.01], [0.33, 0.07], [0.35, 0.12], [0.31, 0.19], [0.14, 0.24], [0, 0.225]], c, [0, 0, 0], undefined, 14).ring(0.345, 0.012, [0.42, 0.33, 0.2], [0, 0.12, 0], [Q, 0, 0]); }),
  ];
}
export type Seat = Spot & { kind: number };
export function seats(list: Seat[], into: THREE.Object3D) { kinds().forEach((k, i) => { const mine = list.filter((s) => s.kind === i); if (!mine.length) return; const m = new THREE.InstancedMesh(k.geometry, k.material, mine.length); mine.forEach((s, j) => m.setMatrixAt(j, matrixOf(s))); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); into.add(m); }); }

/** Carpets that were good once, lying as the sand lies. */
export function rugs(list: { x: number; z: number; w: number; l: number; ry: number; k: number }[], floor: Floor, into: THREE.Object3D) {
  const t = canvasTexture(512, 512, (c) => { const r = rng(21); for (const [y, A, B, D] of [[0, "#5a1712", "#c39a5c", "#1d2736"], [256, "#22344a", "#c8a873", "#6c2018"]] as [number, string, string, string][]) { c.save(); c.translate(0, y); c.fillStyle = A; c.fillRect(0, 0, 512, 256); c.fillStyle = B; c.fillRect(0, 14, 9, 228); c.fillRect(503, 14, 9, 228); const box = (q: number, f: string, w = 3) => { c.strokeStyle = f; c.lineWidth = w; c.strokeRect(q, q * 0.8, 512 - 2 * q, 256 - 1.6 * q); }; box(20, B); box(38, D, 20); box(56, B, 2.5); for (let x = 36; x < 490; x += 22) for (const v of [31, 225]) { c.fillStyle = B; c.beginPath(); c.moveTo(x, v - 6); c.lineTo(x + 7, v); c.lineTo(x, v + 6); c.lineTo(x - 7, v); c.fill(); } for (let v = 52; v < 214; v += 20) for (const x of [38, 474]) { c.fillStyle = B; c.fillRect(x - 4, v - 4, 8, 8); }
      const dia = (x: number, v: number, q: number, f: string) => { c.fillStyle = f; c.beginPath(); for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283, e = q * (k % 2 ? 0.8 : 1); c.lineTo(x + Math.cos(a) * e * 1.5, v + Math.sin(a) * e); } c.fill(); }; dia(256, 128, 60, D); dia(256, 128, 48, B); dia(256, 128, 40, A); dia(256, 128, 20, D); dia(256, 128, 9, B); for (const [x, v] of [[112, 84], [400, 84], [112, 172], [400, 172], [160, 128], [352, 128]]) { dia(x, v, 14, B); dia(x, v, 9, D); }
      for (let i = 0; i < 150; i++) { const x = r() * 512, v = r() * 256, q = 14 + r() * 50, g = c.createRadialGradient(x, v, 0, x, v, q); g.addColorStop(0, `rgba(${r() < 0.6 ? "176,150,112" : "24,16,12"},.13)`); g.addColorStop(1, "rgba(120,100,80,0)"); c.fillStyle = g; c.fillRect(x - q, v - q, 2 * q, 2 * q); } for (let v = 0; v < 256; v += 2) { c.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.09})`; c.fillRect(0, v, 512, 1); } c.restore(); } });
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = 10, m = 6; for (const [q, g] of list.entries()) { const b = pos.length / 3, c = Math.cos(g.ry), s = Math.sin(g.ry); for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const X = (i / n - 0.5) * g.l, Z = (j / m - 0.5) * g.w, x = g.x + X * c + Z * s, z = g.z - X * s + Z * c, e = Math.min(i, n - i, j, m - j); pos.push(x, floor(x, z) + (e ? 0.045 : 0.018) + (e ? 0.022 * Math.max(0, Math.sin(X * 3.1 + q * 2 + Z)) : 0), z); uv.push(i / n, 1 - ((g.k % 2) + 0.01 + 0.98 * (j / m)) / 2); if (i < n && j < m) { const o = b + j * (n + 1) + i; idx.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const o = new THREE.Mesh(g, weather(new THREE.MeshStandardMaterial({ map: t, roughness: 1 }))); o.receiveShadow = true; into.add(o);
}

/** Rope from here to there with some slack in it, and a paper lantern every so often. Nobody lights them while a film is on. */
export function festoon(b: Bits, A: P3, B: P3, sag: number, n: number, seed: number) {
  const r = rng(seed), at = (k: number): P3 => [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k - sag * 4 * k * (1 - k), A[2] + (B[2] - A[2]) * k], hues: RGB[] = [[0.42, 0.1, 0.06], [0.46, 0.38, 0.26], [0.12, 0.2, 0.22], [0.44, 0.28, 0.08]]; for (let i = 0; i < 16; i++) b.pole(at(i / 16), at((i + 1) / 16), 0.013, 0.013, ROPE, 4);
  for (let i = 1; i < n; i++) { const p = at(i / n), q = 0.13 + 0.07 * r(); b.lathe([[0.03, 0], [q * 0.7, -q * 0.35], [q, -q], [q * 0.7, -q * 1.65], [0.035, -q * 2]], hues[Math.floor(r() * 4)], [p[0], p[1] - 0.05, p[2]], [(r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.2], 9); }
}

/** Something to chew. Counter faces +z. Returns where its lantern hangs. */
export function stall(b: Bits, x: number, z: number, ry: number, floor: Floor): P3 {
  const c = Math.cos(ry), s = Math.sin(ry), at = (X: number, Y: number, Z: number): P3 => { const u = x + X * c + Z * s, v = z - X * s + Z * c; return [u, floor(x, z) + Y, v]; }, r = rng(31);
  for (const X of [-1.35, 1.35]) for (const Z of [-0.75, 0.75]) { const p = at(X, 0, Z); b.pole([p[0], floor(p[0], p[2]) - 0.2, p[2]], at(X, Z > 0 ? 2.12 : 2.6, Z), 0.045, 0.036, WOOD, 6); }
  for (let k = 0; k < 9; k++) { const g = new THREE.PlaneGeometry(3.3 / 9, 1, 1, 5), p = g.getAttribute("position"); for (let i = 0; i < p.count; i++) { const j = Math.floor(i / 2), t = Math.min(1, j / 4), X = p.getX(i) + (k - 4) * (3.3 / 9); p.setXYZ(i, X, (j === 5 ? 1.86 - 0.05 * (i % 2 ? 1 : -1) * (k % 2 ? 1 : -1) : 2.66 - 0.56 * t) - 0.11 * Math.sin(t * 3.14) * (1 - (X / 1.8) ** 2) , j === 5 ? 1.03 : -0.86 + 1.88 * t); } g.computeVertexNormals(); b.add(g, k % 2 ? [0.42, 0.36, 0.27] : [0.26, 0.055, 0.04], at(0, 0, 0), [0, ry, 0]); }
  for (let k = 0; k < 6; k++) b.box(2.75, 0.13, 0.03, k % 2 ? WOOD : [0.2, 0.14, 0.09], at(0, 0.16 + k * 0.142, 0.72), [0, ry, (r() - 0.5) * 0.015]); for (let k = 0; k < 3; k++) b.box(2.95, 0.045, 0.22, PALE, at(0, 1.02, 0.42 + k * 0.23), [0, ry, 0]);
  b.lathe([[0.1, 0], [0.24, 0.05], [0.28, 0.17], [0.25, 0.3], [0.27, 0.32], [0.23, 0.3], [0, 0.26]], [0.5, 0.22, 0.09], at(0.75, 1.045, 0.6), undefined, 16); for (let k = 0; k < 26; k++) { const a = r() * 6.28, q = 0.2 * Math.sqrt(r()); b.add(indexed(new THREE.IcosahedronGeometry(0.028 + 0.012 * r(), 0)), [0.62, 0.54, 0.36], at(0.75 + Math.cos(a) * q, 1.35 + (0.2 - q) * 0.4, 0.6 + Math.sin(a) * q)); }
  for (let k = 0; k < 5; k++) b.lathe([[0.03, 0], [0.065, 0.17], [0.055, 0.17], [0, 0.12]], k % 2 ? [0.5, 0.44, 0.34] : [0.36, 0.08, 0.06], at(-0.15 + k * 0.15, 1.045, 0.52 + (k % 2) * 0.16), undefined, 8); for (const [X, h, q] of [[-0.95, 0.27, 0.075], [-0.72, 0.21, 0.09], [-1.15, 0.24, 0.07]]) b.lathe([[0, 0], [q, 0], [q, h * 0.75], [q * 0.6, h * 0.86], [q * 0.65, h], [0, h]], [0.1, 0.16, 0.14], at(X, 1.045, 0.5), undefined, 10);
  return at(-0.4, 1.86, 0.5);
}

/** A tarred board with a frame round it, leaning back on its own leg. The picture faces +z. */
export function poster(b: Bits, x: number, z: number, ry: number, floor: Floor, pic: THREE.Texture, u0: number, into: THREE.Object3D) {
  const y = floor(x, z), M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.14, ry, 0, "YXZ")), new THREE.Vector3(1, 1, 1)), at = (X: number, Y: number, Z: number): P3 => { const v = new THREE.Vector3(X, Y, Z).applyMatrix4(M); return [v.x, v.y, v.z]; }, rot: P3 = [-0.14, ry, 0], w = 1.12, h = 1.62;
  b.box(w + 0.1, h + 0.1, 0.04, [0.09, 0.07, 0.055], at(0, 0.3 + h / 2, 0), rot); for (const X of [-1, 1]) b.box(0.09, h + 0.52, 0.07, WOOD, at(X * (w / 2 + 0.05), h / 2 + 0.16, 0.01), rot); for (const Y of [0.3, 0.3 + h]) b.box(w + 0.24, 0.09, 0.075, PALE, at(0, Y, 0.015), rot); const f = at(0, 1.6, -0.05), e = at(0, 0, -1.0); b.pole(f, [e[0], floor(e[0], e[2]) - 0.05, e[2]], 0.03, 0.03, WOOD, 5);
  const g = new THREE.PlaneGeometry(w - 0.04, h - 0.06, 1, 1), t = g.getAttribute("uv"), span = ((w / h) * 0.72 * 688) / 1280; for (let i = 0; i < 4; i++) t.setXY(i, u0 + (t.getX(i) - 0.5) * span, 0.28 + t.getY(i) * 0.72); // the picture without its title: that is on the sail
  const m = weather(new THREE.MeshStandardMaterial({ map: pic, roughness: 0.9, color: 0xb9ad98 })), o = new THREE.Mesh(g, m); o.position.set(...at(0, 0.3 + h / 2, 0.026)); o.rotation.set(rot[0], rot[1], 0, "YXZ"); o.receiveShadow = true; into.add(o);
}
