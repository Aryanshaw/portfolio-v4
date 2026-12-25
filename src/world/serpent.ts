import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model } from "./assets";
import { THRU, clamp, smooth, weather } from "./shared";
import type { Spray } from "./spray";
import type { Waves } from "./waves";

const V = THREE.Vector3, LONG = 84, N = 34, STEP = 1.5, K = 78, UP = new V(0, 1, 0);
/** How fast it swims, and how many seconds later each metre of it does what the head did. */
const SPEED = 13.5, LATE = 0.028;
const girth = (l: number) => (l < 16 ? 1.45 + 0.05 * l : l < 38 ? 2.35 : Math.max(0.1, 2.35 - (l - 38) * 0.05));

/** Long loose things keep moving when the bone they hang from has stopped. Moved after the bones, so in the world's own metres. */
const SWAY = `#include <skinning_vertex>
  { float a=color.a; vec3 w=transformed; transformed+=a*a*vec3(sin(uTime*2.1+w.z*.5+w.y*.4),.35*sin(uTime*2.7+w.x*.6),cos(uTime*1.7+w.x*.5+w.y*.3))*AMP; }`;
function dress(m: THREE.MeshStandardMaterial) {
  if (m.userData.deep) return; m.userData.deep = 1; m.metalness = 0; m.userData.wet = 0; m.userData.rim = 0.3; const fin = m.name === "fin", kit = m.name === "kit";
  if (m.name === "body" || fin) for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap]) if (t) { t.repeat.set(10, 1); t.anisotropy = 4; }
  if (fin) { m.side = THREE.DoubleSide; m.alphaTest = 0.45; m.roughness = 0.42; }
  weather(m, (s) => {
    if (fin || kit) s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <skinning_vertex>", SWAY.replace("AMP", fin ? ".34" : ".62"));
    s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb*=vColor.rgb;"); // the fourth channel is how loose it hangs, not how clear it is
    if (kit) { s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vK;").replace("#include <roughnessmap_fragment>", "float roughnessFactor=vK.x>.5?.05:roughness;"); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vK;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvK=uv;"); }
    if (kit) s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "if(vK.x>.5) outgoingLight+=diffuseColor.rgb*diffuseColor.r*1.6*pow(clamp(dot(normal,normalize(vViewPosition)),0.,1.),6.);\n#include <opaque_fragment>"); // a little light sent back out of the eye
    else s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `{ ${fin ? `${THRU} vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.2,.8,.55)*(uSunCol*thru*(max(0.,-dot(nw,uSunDir))*.26+.09*pow(max(0.,dot(normalize(vAirPos-cameraPosition),uSunDir)),5.))+sky(vec3(0.,1.,0.),7.)*.14);` : `// a sheet of water still sliding off it
      vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz); vec2 q=vec2((vAirPos.x+vAirPos.z)*2.,vAirPos.y*.4+uTime*1.5); float run=smoothstep(.54,.74,fbm(q))*smoothstep(.95,.3,nw.y)*exp(-max(0.,vAirPos.y-1.)*.09); outgoingLight+=run*(sky(vec3(0.,1.,0.),7.)*.5+uSunCol*.02)*.45;`} }\n#include <opaque_fragment>`);
  }, "deep" + m.name); m.needsUpdate = true;
}

const M = new THREE.Matrix4(), A = new V(), B = new V(), F = new V(), Q = new THREE.Quaternion(), L = new V();
const face = (f: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion) => { A.crossVectors(up, f).normalize(); B.crossVectors(f, A); return out.setFromRotationMatrix(M.makeBasis(A, B, f)); };

/** The serpent. A line is drawn through the water ahead of time and thirty-four joints are laid along it; the skin follows on the GPU. */
export class Serpent {
  g = new THREE.Group(); /** Where the head is, for whoever wants to look at it. */ head = new THREE.Group();
  /** Seconds since it came up; below nought, it is not here. */ t = -1; o = new V(); d = new V();
  private bones: THREE.Object3D[] = []; private hd?: THREE.Object3D; private jaw?: THREE.Object3D; private jaw0 = new V();
  private path = new Float32Array(K * 3); private sea = new Float32Array(9); private pts = Array.from({ length: N }, () => new V()); private qs = Array.from({ length: N }, () => new THREE.Quaternion()); private q0 = new THREE.Quaternion(); private q1 = new THREE.Quaternion(); private aim = new V(); private owed = 0; private n = new V();
  constructor() { this.g.visible = false; this.g.add(this.head); }

  async load() {
    const b = clone(await model("serpent")); const by = new Map<string, THREE.Object3D>(); b.traverse((o) => { by.set(o.name, o); const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.frustumCulled = false; m.receiveShadow = true; const flesh = /head|body/.test(m.name); m.castShadow = flesh; if (flesh) m.layers.enable(1); else m.layers.disable(1); /* the mirror and the sun can do without its teeth */ dress(m.material as THREE.MeshStandardMaterial); } });
    this.bones = Array.from({ length: N }, (_, i) => by.get("s" + i)!); this.hd = by.get("skull"); this.jaw = by.get("maw"); if (this.jaw) this.jaw0.copy(this.jaw.position); this.g.add(b);
  }

  /** Comes up off one bow of a ship heading f. */
  rise(p: THREE.Vector3, fx: number, fz: number, side: number, tall = false) { const f = tall ? 74 : 44, r = side * (tall ? 29 : 36); // a tall screen sees little to the sides
    this.t = 0; this.owed = 0; this.d.set(fx, 0, fz).applyAxisAngle(UP, side * (tall ? 0 : -0.05)); this.o.set(p.x + fx * f - fz * r, 0, p.z + fz * f + fx * r); }

  /** Moves it on. Returns how far up it is, 0 to 1. */
  update(t: number, dt: number, ship: THREE.Vector3, waves: Waves, spray: Spray, foam: (x: number, z: number, r: number, k: number) => void) {
    this.g.visible = this.t >= 0 && !!this.hd; if (!this.g.visible || !this.hd || !this.jaw) return 0;
    this.t += dt; const T = this.t, { d, o, path: P, sea: H } = this, sx = -d.z, sz = d.x, stare = smooth(T, 3.2, 5.4) * (1 - smooth(T, 12.0, 13.8)), back = smooth(T, 3.9, 4.9) * (1 - smooth(T, 4.95, 5.6));
    const at = (l: number) => T * SPEED - l, side = (l: number) => Math.sin(l * 0.16 - T * 1.5) * 3.2;
    for (let i = 0; i < 9; i++) { const k = at(i * 13); H[i] = waves.height(o.x + d.x * k + sx * side(i * 13), o.z + d.z * k + sz * side(i * 13), t); }
    // which way the raised neck leans: along its road, or towards the ship
    this.aim.set(ship.x, 0, ship.z).sub(L.set(o.x + d.x * at(0), 0, o.z + d.z * at(0))).normalize(); const lx = d.x + (this.aim.x - d.x) * stare * 0.75, lz = d.z + (this.aim.z - d.z) * stare * 0.75;
    for (let i = 0; i < K; i++) {
      const l = i * STEP, w = T - l * LATE, e = smooth(w, 0, 2.6) * (1 - smooth(w, 14.2, 16.9)), n1 = Math.exp(-((l / 12) ** 2)) * e, n2 = Math.exp(-((l / 9.5) ** 2)) * e, n3 = Math.exp(-((l / 4.6) ** 2)) * e, k = T * SPEED - l * (1 - 0.6 * n1), s = side(l) * (1 - 0.75 * n1), h = Math.min(7.99, l / 13), j = Math.floor(h), hw = H[j] + (H[j + 1] - H[j]) * (h - j), lean = n3 * (4.2 - 3.4 * back);
      P[i * 3] = o.x + d.x * k + sx * s + lx * lean; P[i * 3 + 1] = hw - 17 * (1 - e) - 1.9 + 4.7 * Math.sin(l * 0.2 - T * 1.7) * smooth(l, 12, 26) + 16.5 * n2 + 0.5 * Math.sin(T * 1.3) * n2; P[i * 3 + 2] = o.z + d.z * k + sz * s + lz * lean;
      // foam and spray wherever the skin goes through the surface
      if (i > 0) { const y1 = P[i * 3 + 1] - hw, y0 = P[i * 3 - 2] - hw, g = girth(l) * 0.35; if ((y1 + g) * (y0 + g) < 0 && l < LONG) { const f = clamp((y0 + g) / (y0 - y1), 0, 1), x = P[i * 3 - 3] + (P[i * 3] - P[i * 3 - 3]) * f, z = P[i * 3 - 1] + (P[i * 3 + 2] - P[i * 3 - 1]) * f, R = girth(l) * 1.5; foam(x, z, R, 0.95); this.owed += dt * 15; if (this.owed > 1) { this.owed -= 1; const a = i * 2.4 + T * 9; spray.emit(t, x + Math.cos(a) * R * 0.7, hw + 0.1, z + Math.sin(a) * R * 0.7, Math.cos(a) * 2.6 + d.x * 5, 4.2 + 3.4 * Math.sin(T * 13 + i) ** 2, Math.sin(a) * 2.6 + d.z * 5, 1.5 + girth(l) * 0.35); } } }
    }
    // the same line again, at the distances the joints were made for: it bends, it never stretches
    for (let i = 0, j = 0, run = 0; i < N; i++) { const want = (i * LONG) / (N - 1); for (;;) { const a = j * 3, s = Math.hypot(P[a + 3] - P[a], P[a + 4] - P[a + 1], P[a + 5] - P[a + 2]); if (run + s < want && j < K - 2) { run += s; j++; continue; } const f = (want - run) / s; this.pts[i].set(P[a] + (P[a + 3] - P[a]) * f, P[a + 1] + (P[a + 4] - P[a + 1]) * f, P[a + 2] + (P[a + 5] - P[a + 2]) * f); break; } }
    const p = this.pts, n = this.n.copy(UP); for (let i = N - 1; i >= 0; i--) { F.copy(p[Math.max(i - 1, 0)]).sub(p[Math.min(i + 1, N - 1)]).normalize(); n.addScaledVector(F, -n.dot(F)).normalize(); face(F, n, this.qs[i]); } // from the tail up, so the back stays the back however steep the neck
    // the head goes where the neck goes, until something is worth looking at
    const fall = Math.max(smooth(T, 12.8, 14.4), 1 - smooth(T, 0.7, 2.6)); L.copy(p[0]).sub(p[1]).normalize(); F.copy(d).setY(-0.10 + 0.06 * Math.sin(T * 1.1)).lerp(L, fall).normalize(); face(F, UP, this.q0); const up = Math.min(1, p[0].y / 15);
    F.set(ship.x, 9, ship.z).sub(p[0]).normalize(); face(F, UP, this.q1); this.q0.rotateTowards(this.q1, Math.min(1.75, this.q0.angleTo(this.q1)) * stare); if (stare > 0) this.q0.multiply(Q.setFromAxisAngle(A.set(0, 0, 1), 0.10 * Math.sin(T * 0.9) * stare)).multiply(Q.setFromAxisAngle(A.set(1, 0, 0), -0.24 * back));
    const roar = smooth(T, 5, 5.7) * (1 - smooth(T, 8.4, 9.4)), shake = roar * (0.03 * Math.sin(T * 27) + 0.02 * Math.sin(T * 41));
    for (let i = 0; i < N; i++) { const b = this.bones[i]; b.position.copy(p[i]); b.quaternion.copy(this.qs[i]); if (i < 5) b.quaternion.slerp(this.q0, (1 - i / 5) ** 1.4); }
    this.hd.position.copy(p[0]); this.hd.quaternion.copy(this.q0); this.head.position.copy(p[0]); this.head.quaternion.copy(this.q0);
    this.jaw.position.copy(this.jaw0).applyQuaternion(this.q0).add(p[0]); this.jaw.quaternion.copy(this.q0).multiply(Q.setFromAxisAngle(A.set(1, 0, 0), 0.03 + 0.025 * Math.sin(T * 1.7) + 0.6 * roar + 0.16 * smooth(T, 10.4, 10.9) * (1 - smooth(T, 11.4, 12)) + shake));
    // it has just come up: the sea is still pouring off its chin and neck
    const wet = smooth(T, 0.6, 1.4) * Math.exp(-Math.max(0, T - 2.2) / 3.6) * up; this.owed += dt * 34 * Math.max(0, wet); while (this.owed > 1) { this.owed -= 1; const h = Math.abs(Math.sin(this.owed * 91.7 + T * 311.7) * 43758.5) % 1, r = Math.abs(Math.sin(T * 173.3) * 9631.7) % 1; if (h < 0.4) L.set((r - 0.5) * 1.6, -1.6, 1 + r * 6).applyQuaternion(this.q0).add(p[0]); else { const i = 1 + Math.floor(h * 6); L.set((r > 0.5 ? 1 : -1) * 1.1, -0.9, 0).applyQuaternion(this.qs[i]).add(p[i]); } spray.emit(t, L.x, L.y, L.z, d.x * 5 + (r - 0.5) * 2, -1, d.z * 5 + (h - 0.5) * 2, 0.55 + 0.6 * r); }
    if (T > 19.5) { this.t = -1; this.g.visible = false; } return smooth(T, 0, 2.6) * (1 - smooth(T, 15.5, 19));
  }
}
