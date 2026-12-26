import * as THREE from "three";
import { model } from "./assets";
import { DROPS, VAPOUR, WOUND, WOUND_DECL, WOUND_FRAG, near, skin, slack, type Aim, type Burst } from "./burst";
import type { Hunt } from "./hunt";
import { clamp, damp, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

type V = THREE.Vector3; const V3 = THREE.Vector3;
/** Joints in an arm, its length, and how thick it is so far along: the same numbers as tools/deep.py. */
const J = 30, LONG = 50, FAT = 1.3, STEP = LONG / (J - 1), thick = (l: number) => { const s = clamp(1 - l / LONG, 0, 1); return FAT * (0.035 + 2.4 * s ** 1.12 + 0.6 * s ** 8); };
type Pose = "sunk" | "trail" | "tower" | "over" | "cock" | "slam" | "flinch";
/** Where an arm comes up, in the ship's own metres (ahead, to starboard), when, and what it is for. */
const PLAN: { f: number; r: number; at: number; tall: number; square?: boolean; do: [number, Pose][] }[] = [
  { f: 13, r: 52, at: 0.2, tall: 1, square: true, do: [[0, "tower"], [5.7, "cock"], [7.1, "slam"], [9.4, "tower"]] },
  { f: -17, r: -10.5, at: 0.9, tall: 0.86, square: true, do: [[0, "tower"], [3.0, "over"], [15.5, "tower"]] },
  { f: 33, r: 19, at: 1.7, tall: 1, do: [[0, "tower"]] },
  { f: 40, r: 48, at: 1.4, tall: 0.97, square: true, do: [[0, "tower"], [12.9, "cock"], [14.2, "slam"], [16.4, "tower"]] },
  { f: 20, r: -22, at: 2.4, tall: 1, do: [[0, "tower"]] },
  { f: 66, r: 27, at: 2.7, tall: 0.84, do: [[0, "tower"]] },
  { f: 58, r: -22, at: 3.1, tall: 0.8, do: [[0, "tower"]] },
];
type Arm = { base: V; y: number; yTo: number; rise: number; az: number; ka: Float32Array; kb: Float32Array; p: V[]; q: THREE.Quaternion[]; pose: Pose; since: number; up: boolean; hit: number; seed: number; owed: number; hard: number; wet: number; blown: boolean };
/** Its head as a shot knows it: a bag, a brow, and an arch of arms, from here to there and so thick (the last already in the world's metres). */
const SKULL = [[0, 0.1, -7.5, 0, 0, -3.6, 8.6], [-1.6, -0.2, 2.6, 1.6, -0.2, 2.6, 7.2], [0, -1.5, 5, 0, -3, 8, 5]];
const Q = new THREE.Quaternion(), QX = new THREE.Quaternion(), A = new V3(), B = new V3(), X = new V3(1, 0, 0), Y = new V3(0, 1, 0), M = new THREE.Matrix4();

/**
 * Arms out of the deep. Each is a chain of thirty joints that only ever bends, never stretches; a pose is how much it wants to bend at each of them, and
 * the end of it hears of any change later than the root, which is what makes it whip. The skin follows on the GPU, all of them in one draw.
 */
export class Kraken {
  g = new THREE.Group(); head = new THREE.Group(); /** Where the eye is, and how far out of the water, 0 to 1. */ eye = new V3(); seen = 0;
  arms: Arm[] = []; hits = 0; private data!: Float32Array; private tex!: THREE.DataTexture; private mesh?: THREE.InstancedMesh; private T = -1; private o = new V3(); private f = new V3(); private leaving = -1; private hy = -20; private moan = false; private wince = { value: 0 }; private hurtAt = -99; private dive = 99; private push = new V3();
  constructor(private low: boolean, private hunt: Hunt, private air: Burst) { this.g.visible = false; this.head.visible = false; }

  async load() {
    const src = await model("arm"), n = this.low ? 4 : PLAN.length, by = new Map<string, THREE.Mesh>(); src.traverse((o) => { if ((o as THREE.Mesh).isMesh) by.set(o.name, o as THREE.Mesh); });
    this.data = new Float32Array(J * n * 2 * 4); this.tex = new THREE.DataTexture(this.data, J, n * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.tex.userData.solid = true;
    const arm = by.get("arm")!, m = (arm.material as THREE.MeshStandardMaterial).clone(), wet = `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz); vec2 q=vec2((vAirPos.x+vAirPos.z)*1.1,vAirPos.y*.16+uTime*.9); float run=smoothstep(.50,.72,fbm(q)*.6+fbm(q*vec2(3.7,2.1))*.4)*smoothstep(1.,.2,nw.y)*WET; outgoingLight+=run*sky(vec3(0.,1.,0.),7.)*.34; outgoingLight*=.65+.35*smoothstep(-1.5,4.,vAirPos.y); }\n#include <opaque_fragment>`;
    const h = (by.get("head")!.material as THREE.MeshStandardMaterial).clone(); for (const k of [m, h]) { k.userData = { w: 1, rim: 0.55, wet: 0 }; k.metalness = 0; k.metalnessMap = null; k.vertexColors = true; for (const t of [k.map, k.normalMap, k.roughnessMap, k.aoMap]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } }
    h.color.setRGB(1.15, 0.7, 0.55); h.normalScale.setScalar(1.6); // as dark as its arms: this light is all sky
    const frag = (s: THREE.WebGLProgramParametersWithUniforms, k: string) => { Object.assign(s.uniforms, WOUND); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + WOUND_DECL).replace("#include <color_fragment>", "diffuseColor.rgb*=vColor.rgb;").replace("#include <opaque_fragment>", wet.replace("WET", k).replace("#include <opaque_fragment>", WOUND_FRAG + "\n#include <opaque_fragment>")); };
    weather(m, (s) => { frag(s, "vWet"); s.uniforms.uArm = { value: this.tex };
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vWet;");
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform highp sampler2D uArm; varying float vWet; vec3 turnQ(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`)
        .replace("#include <beginnormal_vertex>", `float u_=clamp(position.z/${LONG.toFixed(1)},0.,.99999)*${(J - 1).toFixed(1)}; int i_=int(u_), r_=gl_InstanceID*2; float f_=u_-float(i_); vec4 p0=texelFetch(uArm,ivec2(i_,r_),0), p1=texelFetch(uArm,ivec2(i_+1,r_),0), q0=texelFetch(uArm,ivec2(i_,r_+1),0), q1=texelFetch(uArm,ivec2(i_+1,r_+1),0); if(dot(q0,q1)<0.) q1=-q1;
          vec4 q_=normalize(mix(q0,q1,f_)); vec3 t0=turnQ(q0,vec3(0.,0.,1.))*${STEP.toFixed(4)}, t1=turnQ(q1,vec3(0.,0.,1.))*${STEP.toFixed(4)}; float f2=f_*f_, f3=f2*f_; vec3 mid=(2.*f3-3.*f2+1.)*p0.xyz+(f3-2.*f2+f_)*t0+(-2.*f3+3.*f2)*p1.xyz+(f3-f2)*t1; float sc=mix(p0.w,p1.w,f_); vWet=1.;
          vec3 objectNormal=turnQ(q_,normal);`).replace("#include <begin_vertex>", "vec3 transformed=mid+turnQ(q_,vec3(position.xy*sc,0.));"); }, "arm");
    weather(h, (s) => { frag(s, "(1.-step(.5,vColor.a))*.6"); s.uniforms.uWince = this.wince; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uWince;").replace("#include <map_fragment>", "#include <map_fragment>\n float lid=0.; if(vColor.a>.5){ lid=smoothstep(1.-uWince*1.12-.06,1.-uWince*1.12,abs(vMapUv.y-.9)/.095); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.030,.026)*(.7+.6*fbm(vMapUv*90.)),lid); } else diffuseColor.rgb*=1.-.62*uWince; // the lids meet, and the colour goes out of it").replace("#include <roughnessmap_fragment>", "if(vColor.a<.5) diffuseColor.rgb=pow(diffuseColor.rgb,vec3(1.6))*3.4; // through this much spray its markings would be lost\n#include <roughnessmap_fragment>").replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif(vColor.a<.5) roughnessFactor=clamp(roughnessFactor*.8+.38,.56,1.); // any glossier, and the horizon lies across it like a line").replace("#include <opaque_fragment>", "if(vColor.a>.5) outgoingLight+=(1.-lid)*diffuseColor.rgb*vec3(2.,2.9,3.2)*(.12+.75*pow(clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.)); // a little light sent back out of the eye\n#include <opaque_fragment>"); }, "armhead");
    const mesh = (this.mesh = new THREE.InstancedMesh(arm.geometry, m, n)); for (let i = 0; i < n; i++) mesh.setMatrixAt(i, M.identity()); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; this.g.add(mesh);
    const hd = by.get("head")!, k = new THREE.Mesh(hd.geometry, h); k.position.copy(hd.position); k.quaternion.copy(hd.quaternion); k.scale.copy(hd.scale); k.frustumCulled = false; k.castShadow = false; this.head.scale.setScalar(1.8); this.head.add(k); // compressed, so it carries its own scale
    arm.updateMatrix(); if (!arm.matrix.equals(M.identity())) { const b = arm.geometry.clone(), pa = b.getAttribute("position"), f = new Float32Array(pa.count * 3), v = new V3(); for (let i = 0; i < pa.count; i++) v.fromBufferAttribute(pa, i).applyMatrix4(arm.matrix).toArray(f, i * 3); b.setAttribute("position", new THREE.BufferAttribute(f, 3)); mesh.geometry = b; }
    this.arms = Array.from({ length: n }, (_, i) => ({ base: new V3(), y: -70, yTo: -70, rise: 1, az: 0, ka: new Float32Array(J), kb: new Float32Array(J), p: Array.from({ length: J }, () => new V3()), q: Array.from({ length: J }, () => new THREE.Quaternion()), pose: "sunk" as Pose, since: 0, up: false, hit: 0, seed: i * 1.7, owed: 0, hard: 1, wet: 0, blown: false }));
  }

  /** Comes up round a ship that lies at p, heading f. */
  begin(ship: Ship, tall: boolean) { this.tall = tall; const p = ship.root.position; this.T = 0; this.leaving = -1; this.hits = 0; this.hurtAt = -99; this.dive = 99; this.wince.value = 0; this.o.set(p.x, 0, p.z); this.f.set(ship.fx, 0, ship.fz); this.place(); this.arms.forEach((a) => { a.y = a.yTo = -70; a.pose = "sunk"; a.since = 0; a.hit = 0; a.up = false; a.ka.fill(0); a.kb.fill(0); }); this.g.visible = true; }
  /** They have hold of her, so where she turns, they turn; and a blow falls square to her side, and just short of it. */
  private tall = false;
  private place() { const s = this.f, n = this.tall; for (let i = 0; i < this.arms.length; i++) { const a = this.arms[i], w = PLAN[i], r = n ? Math.sign(w.r) * Math.min(Math.abs(w.r), w.square ? 44 : 16) : w.r, f = n && i !== 1 ? w.f + 24 : w.f; a.base.set(s.x * f - s.z * r, 0, s.z * f + s.x * r); a.az = w.square ? Math.atan2(s.z * w.r, -s.x * w.r) : Math.atan2(-a.base.x, -a.base.z); } }
  /** It has had enough. */
  leave() { if (this.leaving < 0 && this.T >= 0) { this.leaving = this.T; this.moan = true; } }
  end() { this.T = -1; this.g.visible = this.head.visible = false; this.seen = 0; }
  get on() { return this.T >= 0; } /** It has let go. */ get free() { return this.leaving >= 0; } get gone() { return this.leaving >= 0 && this.T - this.leaving > 3.4; }

  /** How far an arm in this pose wants to bend, in radians a metre: towards the ship, and sideways. */
  private want(a: Arm, l: number, t: number, slow: number, out: [number, number]) {
    const s = l / LONG, w = Math.sin(l * 0.17 - t * 1.15 * slow + a.seed * 3), v = Math.sin(l * 0.11 - t * 0.8 * slow + a.seed * 5), tip = smooth(s, 0.62, 1); let k = 0, b = 0;
    switch (a.pose) {
      case "tower": k = -0.016 + (0.020 + 0.022 * Math.sin(a.seed * 2.3)) * smooth(s, 0.3, 0.6) + 0.026 * w + tip * (0.16 + 0.17 * Math.sin(t * 0.5 * slow + a.seed)); b = 0.026 * v + 0.022 * Math.sin(a.seed * 4.1) + tip * (0.05 * v + 0.10 * Math.sin(a.seed * 7)); break;
      case "over": { const l0 = -a.y + 11.5; k = 0.006 + 0.165 * smooth(l, l0, l0 + 4) * (1 - smooth(l, l0 + 10, l0 + 14)) + 0.006 * w + tip * 0.05 * Math.sin(t * 0.7 * slow); b = 0.010 * v + tip * 0.07 * w; break; }
      case "cock": k = -0.034 * smooth(s, 0.25, 0.6) + tip * 0.09; b = 0.006 * v; break;
      case "slam": { const l0 = -a.y - 2, u = Math.min(1, a.since / 0.95); k = (0.172 * smooth(l, l0, l0 + 3) * (1 - smooth(l, l0 + 9, l0 + 13)) - 0.010 * smooth(l, l0 + 13, LONG)) * u * u - 0.05 * tip * Math.sin(Math.PI * u); b = 0.010 * v; break; } // it falls as a tree falls, and the end of it comes last
      case "flinch": k = -0.03 + 0.20 * smooth(s, 0.45, 0.9) + 0.05 * Math.sin(l * 0.5 - t * 9); b = 0.07 * Math.sin(l * 0.4 - t * 7); break;
      case "trail": k = 0.02 * w; b = 0.05 * Math.sin(l * 0.16 - t * 2.2 + a.seed); break;
    }
    out[0] = k; out[1] = b;
  }
  private k2: [number, number] = [0, 0];
  private to(a: Arm, p: Pose) { if (a.pose !== p) { a.pose = p; a.since = 0; a.blown = false; } }

  /** What of it lies under a line from the eye. `far` is how far off the eye saw something there, if it did; `wide` how generous to be. */
  pick(o: V, d: V, far: number, wide: number, out: V, reach = 1e9): Aim | null {
    if (this.T < 0) return null; const g = this.g.position; let score = 1e9, who = -1, joint = 0;
    for (let i = 0; i < this.arms.length; i++) { const a = this.arms[i]; if (a.y < -LONG - 4) continue; for (let j = 5; j < J - 1; j++) { A.copy(a.p[j]).add(g); B.copy(a.p[j + 1]).add(g); if (B.y < -9) continue; const n = near(o, d, A, B), r = thick(j * STEP), s = Math.max(0, n.miss - r) / (slack(n.t) * wide); if (n.t > 0 && n.t - r < reach && s < 1 && s + n.t * 4e-4 < score) { score = s + n.t * 4e-4; who = i; joint = j; } } }
    let head = -1; if (this.head.visible && this.seen > 0.2) for (let i = 0; i < SKULL.length; i++) { const c = SKULL[i]; this.head.localToWorld(A.set(c[0], c[1], c[2])); this.head.localToWorld(B.set(c[3], c[4], c[5])); const n = near(o, d, A, B), s = Math.max(0, n.miss - c[6]) / (slack(n.t) * wide); if (n.t > 0 && n.t - c[6] < reach && s < 1 && s + n.t * 4e-4 < score) { score = s + n.t * 4e-4; head = i; } }
    if (head >= 0) { const c = SKULL[head]; this.head.localToWorld(A.set(c[0], c[1], c[2])); this.head.localToWorld(B.set(c[3], c[4], c[5])); const l = this.head.worldToLocal(skin(o, d, A, B, c[6], far, out).clone()); return { who: "head", i: 0, score, at: (q) => (this.head.localToWorld(q.copy(l)), this.T >= 0 && this.head.visible) }; }
    if (who < 0) return null; const a = this.arms[who], j = joint; A.copy(a.p[j]).add(g); B.copy(a.p[j + 1]).add(g); const l = skin(o, d, A, B, thick(j * STEP), far, out).clone().sub(A).applyQuaternion(Q.copy(a.q[j]).invert()); return { who: "arm", i: who, score, at: (q) => (q.copy(l).applyQuaternion(a.q[j]).add(a.p[j]).add(g), this.T >= 0 && a.y > -LONG - 10) };
  }
  /** It has been hit there. Returns how big a thing was hit, in metres. */
  strike(m: Aim, v: V, t: number, calm: boolean, cry: (w: string, k: number) => void) {
    if (m.who === "head") { this.hits += 2; const l = Math.hypot(v.x, v.z) || 1; this.push.set(v.x / l, 0, v.z / l); this.wince.value = 1; if (this.T - this.hurtAt > 1.2) cry("kraken", 1); this.hurtAt = this.T; this.dive = Math.min(this.dive, this.T + (calm ? 1.6 : 1.1)); }
    else { const a = this.arms[m.i]; if (!a.hit) { a.hit = t; this.hits++; this.to(a, "flinch"); a.yTo = -66; a.rise = 0.75; } }
    if (this.hits >= (this.low ? 3 : 5)) this.leave(); return m.who === "head" ? 10 : 6.5;
  }

  update(t: number, dt: number, ship: Ship, waves: Waves, foam: (x: number, z: number, r: number, k: number) => void, calm: boolean, cry: (w: string, k: number) => void) {
    if (this.T < 0 || !this.mesh) return; this.T += dt; if (this.T >= 0.9 && this.T - dt < 0.9) cry("kraken", 0.85); const T = this.T, p = ship.root.position, slow = calm ? 0.45 : 1; { const e = 1 - Math.exp(-0.8 * dt); this.o.x += (p.x - this.o.x) * (this.leaving < 0 ? e : 0); this.o.z += (p.z - this.o.z) * (this.leaving < 0 ? e : 0); } this.g.position.copy(this.o); this.seen = 0; { const e = 1 - Math.exp(-1.2 * dt); this.f.x += (ship.fx - this.f.x) * e; this.f.z += (ship.fz - this.f.z) * e; this.f.normalize(); this.place(); }
    if (this.moan) { this.moan = false; cry("kraken", 0.7); } const L = this.leaving, off = L >= 0 ? T - L : -1;
    for (let i = 0; i < this.arms.length; i++) {
      const a = this.arms[i];
      const w = PLAN[i]; a.since += dt;
      if (!a.hit) { if (off >= 0) { if (off > i * 0.14) { a.yTo = -66; a.rise = 0.8; this.to(a, "tower"); } } else if (T > w.at) { a.yTo = -LONG * (1 - w.tall * 0.70); a.rise = 1.5; let now: Pose = "tower"; for (let n = 0; n < w.do.length; n++) if (T > w.do[n][0]) now = w.do[n][1]; if (calm && (now === "slam" || now === "cock")) now = "tower"; this.to(a, now); } }
      a.y = damp(a.y, a.yTo, a.rise * slow, dt); const lash = a.pose === "slam" ? 9 : a.pose === "flinch" ? 6 : a.pose === "over" ? 1.5 : 2.4;
      for (let j = 0; j < J; j++) { this.want(a, j * STEP, t, slow, this.k2); const e = 1 - Math.exp(-(lash * (1.25 - 0.75 * (j / J))) * slow * dt); a.ka[j] += (this.k2[0] - a.ka[j]) * e; a.kb[j] += (this.k2[1] - a.kb[j]) * e; }
      // laid out from the root: its pale side is turned to her
      const q = a.q[0].setFromAxisAngle(Y, a.az).multiply(Q.setFromAxisAngle(X, -Math.PI / 2)); a.p[0].set(a.base.x, a.y, a.base.z); q.multiply(Q.setFromAxisAngle(X, 0.10)); let top = -99;
      for (let j = 1; j < J; j++) { const c = a.q[j].copy(a.q[j - 1]).multiply(Q.setFromAxisAngle(X, a.ka[j] * STEP)).multiply(QX.setFromAxisAngle(Y, a.kb[j] * STEP)); A.set(0, 0, 1).applyQuaternion(a.q[j - 1]); B.set(0, 0, 1).applyQuaternion(c); a.p[j].copy(a.p[j - 1]).addScaledVector(A.add(B).normalize(), STEP); top = Math.max(top, a.p[j].y); }
      // where it goes through the surface
      const wx = this.o.x + a.base.x, wz = this.o.z + a.base.z, sea = a.y > -LONG - 14 ? waves.height(wx, wz, t) : 0;
      for (let j = 1; j < J; j++) if (a.p[j - 1].y < sea && a.p[j].y >= sea) { const c = a.p[j], r = thick(j * STEP); foam(this.o.x + c.x, this.o.z + c.z, r * 2.6 + 1.2, 0.95); a.owed += dt * 9; if (a.owed > 1) { a.owed -= 1; const e = T * 7 + i; this.air.emit(t, this.o.x + c.x + Math.cos(e) * r, sea, this.o.z + c.z + Math.sin(e) * r, Math.cos(e) * 3, 3.5 + 2 * Math.sin(T * 13), Math.sin(e) * 3, 2.4 + r, VAPOUR, 1.4); } break; }
      if (!a.up && top > sea) { a.up = true; a.wet = 1; const c = a.p[J - 4]; this.air.column(t, this.o.x + c.x, sea, this.o.z + c.z, 11, 7, this.low ? 14 : 24); cry("crash", 0.45); this.hunt.knock(0.12); }
      if (a.up) { a.wet = Math.max(0, a.wet - dt / 9); a.hard += dt * 26 * a.wet * (this.low ? 0.5 : 1); while (a.hard > 1) { a.hard -= 1; const h = (T * 61.7 + i * 0.37) % 1, j = 9 + Math.floor(h * (J - 11)), c = a.p[j]; if (c.y > sea + 2) this.air.emit(t, this.o.x + c.x, c.y - thick(j * STEP) * 0.7, this.o.z + c.z, 0, -1, 0, 1.1 + 1.8 * ((T * 17.3) % 1), (T * 29) % 1 > 0.45 ? DROPS : VAPOUR, 1.7); } }
      // the blow: along her side, never across her
      if (a.pose === "slam" && a.since > 0.92 && !a.blown) { const c = a.p[J - 9]; { a.blown = true; for (let n = 0; n < (this.low ? 4 : 8); n++) { const j = 13 + n * 2, e = a.p[Math.min(J - 1, j)]; this.air.column(t + n * 0.03, this.o.x + e.x, sea, this.o.z + e.z, 36 - n * 2.6, 9, 13); foam(this.o.x + e.x, this.o.z + e.z, 7, 1); } const side = Math.sign((this.o.x + c.x - p.x) * -ship.fz + (this.o.z + c.z - p.z) * ship.fx) || 1; if (!calm) ship.kick(-side * 5.5); this.hunt.knock(calm ? 0 : 0.9); this.hunt.wave(t, this.o.x + c.x, this.o.z + c.z, 9, 5); cry("crash", 1); } }
      const d = this.data, r0 = i * 2 * J * 4, r1 = r0 + J * 4; for (let j = 0; j < J; j++) { const c = a.p[j], e = a.q[j], o = j * 4; d[r0 + o] = c.x; d[r0 + o + 1] = c.y; d[r0 + o + 2] = c.z; d[r0 + o + 3] = FAT; d[r1 + o] = e.x; d[r1 + o + 1] = e.y; d[r1 + o + 2] = e.z; d[r1 + o + 3] = e.w; }
    }
    this.tex.needsUpdate = true;
    // for a moment, in a trough, the thing itself
    const hurt = T - this.hurtAt; this.wince.value = this.hurtAt < 0 ? 0 : hurt < 1.4 ? Math.max(this.wince.value, smooth(hurt, 0, 0.12)) : damp(this.wince.value, 0.25, 0.8, dt) * (hurt > 60 ? 0 : 1);
    const up = smooth(T, 8.4, 10.6) * (1 - smooth(T, 13.4, 15.4)) * (1 - smooth(T, this.dive, this.dive + 1.9)) * (off >= 0 ? Math.max(0, 1 - off) : 1); this.head.visible = up > 0.01;
    if (this.head.visible) { const l = this.tall ? 58 : 26, r = this.tall ? 25 : 38, x = this.o.x + this.f.x * l - this.f.z * r, z = this.o.z + this.f.z * l + this.f.x * r; this.hy = waves.height(x, z, t); this.head.position.set(x, this.hy - 16 + 19.5 * up + 0.4 * Math.sin(T * 0.9), z); this.head.rotation.y = Math.atan2(-(p.z - this.f.z * 45 - z), p.x - this.f.x * 45 - x) + 0.28; if (hurt < 4) { const e = Math.min(1, hurt / 0.16) * Math.exp(-hurt * 0.9) * slow; this.head.position.addScaledVector(this.push, 8.5 * e); this.head.position.y -= 2 * e; const f = this.head.rotation.y; this.head.rotation.x = (this.push.x * Math.sin(f) + this.push.z * Math.cos(f)) * 0.30 * e; this.head.rotation.z = -(this.push.x * Math.cos(f) - this.push.z * Math.sin(f)) * 0.30 * e; } else this.head.rotation.x = this.head.rotation.z = 0; // it is thrown back, and thinks better of it
      this.eye.copy(this.head.position).setY(this.hy + 6); this.seen = up; foam(x, z, 19, 0.9 * up); }
  }
}
