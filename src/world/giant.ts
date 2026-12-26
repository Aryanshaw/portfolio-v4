import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model } from "./assets";
import { DROPS, VAPOUR, type Burst } from "./burst";
import type { Hunt } from "./hunt";
import { U, clamp, damp, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

const V3 = THREE.Vector3;
const NAMES = ["root", "chest", "neck", "skull", "maw", "armL", "foreL", "armR", "foreR"] as const; type Bone = (typeof NAMES)[number];
const UP: Partial<Record<Bone, Bone>> = { chest: "root", neck: "chest", skull: "neck", maw: "skull", armL: "chest", foreL: "armL", armR: "chest", foreR: "armR" };
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), A = new V3(), B = new V3(), E = new THREE.Euler();
/** How deep it stands before it stands up. */
const DEEP = 128;

/** What stands up. A hundred metres of it above the water, and as much again below. It does everything slowly, because it is that far from one end of it to the other. */
export class Giant {
  g = new THREE.Group(); /** Its face, for whoever has to look at it. */ face = new V3(); /** How far up it is, 0 to 1. */ up = 0; /** How hard it is roaring, 0 to 1. */ roar = 0;
  private b = {} as Record<Bone, THREE.Object3D>; private q0 = new Map<Bone, THREE.Quaternion>(); private T = -1; private pulse = { value: -200 }; private lit = { value: 0 }; private wet = { value: 0 }; private inv = { value: new THREE.Matrix4() }; private head = 0; private yaw = 0; private nod = 0; private stepAt = 0; private down = true; private side = 1; private flank = 1; private lift = [0, 0]; private owed = 0; private sinking = false; private body?: THREE.Object3D;
  constructor(private low: boolean, private hunt: Hunt, private air: Burst) { this.g.visible = false; }

  async load() {
    const src = clone(await model("titan")); this.body = src; const by = new Map<string, THREE.Object3D>(); src.traverse((o) => { if (!by.has(o.name)) by.set(o.name, o); });
    src.traverse((o) => {
      const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh) return; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.layers.disable(1); const s = (m.material as THREE.MeshStandardMaterial).clone(), skin = s.name === "skin"; s.userData = { w: 1, rim: skin ? 0.55 : 0.3, wet: 0 }; s.metalness = 0; if (s.normalMap) { s.normalMap.anisotropy = 8; s.normalScale.set(1.05, 1.05); } if (skin && s.map) s.map.anisotropy = 8; if (!skin) s.side = THREE.DoubleSide;
      m.material = weather(s, (sh) => {
        sh.uniforms.uPulse = this.pulse; sh.uniforms.uLit = this.lit; sh.uniforms.uWet = this.wet; sh.uniforms.uInv = this.inv;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vK; uniform mat4 uInv; uniform float uTime;`).replace("#include <skinning_vertex>", `#include <skinning_vertex>${skin ? "" : "\n{ float a=color.a; transformed+=a*a*vec3(sin(uTime*.9+transformed.y*.09+transformed.x*.2),0.,cos(uTime*.7+transformed.y*.07+transformed.x*.13))*1.6; }"}`).replace("#include <project_vertex>", "#include <project_vertex>\nvK=(uInv*modelMatrix*vec4(transformed,1.)).xyz;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vK; uniform float uPulse,uLit,uWet;").replace("#include <roughnessmap_fragment>", skin ? "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*1.05+.12,.46,1.);" : "#include <roughnessmap_fragment>").replace("#include <color_fragment>", skin ? "" : "diffuseColor.rgb*=vColor.rgb;")
          .replace("#include <opaque_fragment>", `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz), amb=sky(vec3(0.,1.,0.),7.); float hang=vAirPos.y; // the sea it stood up in is still running off it: sheets at first, then threads
            float x=atan(vK.x,vK.z)*26.; vec2 q=vec2(x*.17+vK.y*.01,vK.y*.022+uTime*.34); float w=fbm(q)*.5+fbm(q*vec2(4.1,1.7)+7.)*.32+fbm(q*vec2(11.,2.6))*.18; w=smoothstep(.60-.06*uWet,.78-.06*uWet,w)*smoothstep(1.02,.35,nw.y)*(.15+.85*uWet); float th=smoothstep(.50,.68,fbm(vec2(x*.9,vK.y*.03+uTime*.8))*.6+fbm(vec2(x*2.7,vK.y*.06+uTime*1.3))*.4); w=w*(.25+.75*th); w=max(w,uWet*.8*smoothstep(.45,.75,fbm(vec2(x*.30,hang*.07-uTime*.6)))*smoothstep(20.,0.,hang)); outgoingLight=mix(outgoingLight,amb*.60,w*.62);
            ${skin ? "float cr=texture2D(metalnessMap,vMetalnessMapUv).b, d=(length(vK*vec3(.6,1.,.8)+vec3(0.,10.,34.))-uPulse)/17.; outgoingLight+=vec3(.035,.26,.50)*(cr*cr*3.6+cr*.25)*exp(-d*d)*uLit;" : ""} } // a slow light that travels up through it, seen only where it is thin
          #include <opaque_fragment>`);
      }, "titan" + skin); s.needsUpdate = true;
    });
    this.g.add(src); src.updateMatrixWorld(true); for (const n of NAMES) this.b[n] = by.get(n)!; for (const n of NAMES) { const p = UP[n]; if (p) this.b[p].attach(this.b[n]); } for (const n of NAMES) this.q0.set(n, this.b[n].quaternion.clone());
  }
  private bend(n: Bone, x: number, y: number, z: number) { this.b[n].quaternion.setFromEuler(E.set(x, y, z, "YXZ")).multiply(this.q0.get(n)!); }

  get on() { return this.T >= 0; }
  /** Stands up ahead of her and off to one side. */
  begin(ship: Ship, side: number, tall: boolean) { const p = ship.root.position, f = clamp(210 + ship.speed * 11, 270, 430), r = side * (tall ? 58 : 156); this.T = 0; this.side = this.flank = side; this.g.position.set(p.x + ship.fx * f - ship.fz * r, -DEEP, p.z + ship.fz * f + ship.fx * r); this.head = Math.atan2(p.x - this.g.position.x, p.z - this.g.position.z) - side * 1.2; this.yaw = this.nod = this.up = 0; this.lift[0] = this.lift[1] = 0; this.stepAt = 13.2; this.down = true; this.sinking = false; this.wet.value = 1; this.pulse.value = -60; this.g.visible = true; }
  end() { this.T = -1; this.g.visible = false; this.roar = this.up = 0; }
  sink() { this.sinking = true; }

  update(t: number, dt: number, ship: Ship, waves: Waves, calm: boolean, cry: (w: string, k: number) => void) {
    if (this.T < 0 || !this.body) return; const was = this.T; this.T += dt; const T = this.T, g = this.g, p = ship.root.position, sw = calm ? 0.35 : 1;
    // up: the water domes over it, then breaks, and it goes on coming
    const rise = smooth(T, 0, 9); this.up = this.sinking ? Math.max(0, this.up - dt * 0.11) : Math.max(this.up, 0.55 * rise + 0.45 * rise * rise); if (this.sinking && this.up <= 0) return this.end();
    const dx = p.x - g.position.x, dz = p.z - g.position.z, D = Math.hypot(dx, dz) || 1, to = Math.atan2(dx, dz);
    // it wades after her: a step every six seconds or so, and all of it leans into each
    if (T > 10 && !this.sinking) { this.head += clamp(turn(this.head, to - this.flank * 0.8), -1, 1) * 0.10 * dt; const v = 5.5 * smooth(T, 11, 15) * smooth(D, 95, 150); g.position.x += Math.sin(this.head) * v * dt; g.position.z += Math.cos(this.head) * v * dt; }
    if (D < 175 && this.up > 0.2) { // she never runs into it: the wash of it carries her round, and it gives a little ground
      const k = smooth(175 - D, 0, 85), b = Math.atan2(-dx, dz), o = turn(ship.heading, b); if (Math.abs(o) < 1.5) ship.heading -= (Math.sign(o) || 1) * k * (1.5 - Math.abs(o)) * 0.42 * dt; const m = Math.max(k * 13 * dt, 84 - D); g.position.x -= (dx / D) * m; g.position.z -= (dz / D) * m; }
    const breathe = Math.sin(t * 0.75), sway = Math.sin(T * 0.42); g.position.y = -DEEP * (1 - this.up) - 1.5 + 1.2 * breathe * 0.5; g.rotation.y = this.head;
    // the arm that comes out of the sea and goes back into it
    const since = T - this.stepAt, k = this.side > 0 ? 1 : 0, arm = clamp(since, -0.01, 9); let raise = 0; if (since > 0 && !calm) { raise = smooth(arm, 0, 2.5) * (1 - smooth(arm, 2.75, 3.6)); if (arm > 3.42 && this.down) { this.down = false; this.blow(t, waves, cry); } if (since > 7.2) { this.stepAt = T; this.down = true; this.side *= -1; } }
    this.lift[k] = damp(this.lift[k], raise, raise > this.lift[k] ? 2.2 : 7, dt); this.lift[1 - k] = damp(this.lift[1 - k], 0, 2, dt);
    // it looks for what woke it, and finds her
    const see = smooth(T, 5.2, 9), want = clamp(turn(this.head, to) * 0.62, -0.8, 0.8); this.yaw = damp(this.yaw, want * see, 0.75, dt); this.nod = damp(this.nod, see, 0.8, dt);
    const r0 = smooth(T, 9.2, 10.6) * (1 - smooth(T, 13, 14.4)), r1 = smooth(T, 24.5, 25.8) * (1 - smooth(T, 27.6, 29)); this.roar = Math.max(r0, r1 * 0.8); if ((was < 9.5 && T >= 9.5) || (was < 24.8 && T >= 24.8)) { cry("giant", was < 10 ? 1 : 0.7); this.hunt.knock(calm ? 0 : 0.8); }
    const R = this.roar, q = R * (0.012 * Math.sin(t * 23) + 0.008 * Math.sin(t * 37)) * sw, [lr, ll] = this.lift, hunch = 0.30 * (1 - smooth(T, 3, 9));
    this.bend("root", 0.02 * sway * sw, 0, 0.018 * Math.sin(T * 0.31) * sw + (ll - lr) * 0.05); this.bend("chest", hunch + 0.022 * breathe - 0.10 * R + 0.06 * (ll + lr), this.yaw * 0.16, (lr - ll) * 0.06);
    this.bend("neck", hunch * 0.6 - 0.05 * this.nod - 0.16 * R + 0.02 * Math.sin(T * 0.53), this.yaw * 0.34, 0); this.bend("skull", 0.10 * this.nod - 0.20 * R + 0.03 * Math.sin(T * 0.6 + 1), this.yaw * 0.42, this.yaw * -0.10 + 0.03 * Math.sin(T * 0.37)); this.bend("maw", 0.05 + 0.03 * breathe + 0.42 * R + q, 0, 0);
    for (const [s, a, f, l] of [[1, "armL", "foreL", ll], [-1, "armR", "foreR", lr]] as const) { this.bend(a, -0.95 * l + 0.03 * Math.sin(T * 0.42 + s), s * 0.10 * l, s * (0.22 * l + 0.02 * sway)); this.bend(f, -0.75 * l + 0.55 * l * l, 0, 0); }
    g.updateMatrixWorld(); this.inv.value.copy(g.matrixWorld).invert(); 
    { const h = this.b.skull; this.face.setFromMatrixPosition(h.matrixWorld); this.face.x += Math.sin(this.head + this.yaw) * 22; this.face.z += Math.cos(this.head + this.yaw) * 22; this.face.y -= 8; }
    this.wet.value = Math.max(0.12, 1 - smooth(T, 6, 22) * 0.88); this.pulse.value += dt * (R > 0.1 ? 46 : 19); if (this.pulse.value > 190) this.pulse.value = -50; this.lit.value = damp(this.lit.value, (0.34 + 0.8 * R) * smooth(T, 1.5, 6) * this.up, 1.2, dt);
    this.pour(t, dt, waves, R, dx / D, dz / D);
  }
  private blow(t: number, waves: Waves, cry: (w: string, k: number) => void) {
    A.setFromMatrixPosition((this.side > 0 ? this.b.foreL : this.b.foreR).matrixWorld); const x = A.x + Math.sin(this.head) * 34, z = A.z + Math.cos(this.head) * 34, y = waves.height(x, z, t); for (let i = 0; i < 5; i++) this.air.column(t + i * 0.09, x + Math.cos(i * 2.4) * 11, y, z + Math.sin(i * 2.4) * 11, 38 - i * 4, 19, this.low ? 7 : 12);
    this.hunt.wave(t, x, z, 26, 11); this.hunt.knock(0.9); cry("crash", 1);
  }
  /** Water off its back and jaw, white water at its waist, and what its breath does to the sea in front of it. */
  private pour(t: number, dt: number, waves: Waves, R: number, tx: number, tz: number) {
    const g = this.g.position, T = this.T, y = waves.height(g.x, g.z, t), rush = smooth(T, 0.2, 2) * (1 - smooth(T, 8, 13)); this.owed += dt * (this.low ? 0.45 : 1) * (16 + 34 * rush + 60 * R) * (this.sinking ? 1.4 : 1); let n = 0;
    while (this.owed > 1) {
      this.owed -= 1; const s = t * 97.31 + n++ * 7.7, h = Math.abs(Math.sin(s * 12.9898) * 43758.5453) % 1, j = Math.abs(Math.sin(s * 78.233) * 12543.123) % 1, e = h * 6.283, c = Math.cos(e), u = Math.sin(e);
      if (R > 0.15 && j < 0.6) { const l = 12 + 105 * h, w = (j / 0.6 - 0.5) * (14 + l * 0.75), X = g.x + tx * (45 + l) - tz * w, Z = g.z + tz * (45 + l) + tx * w; this.air.emit(t, X, waves.height(X, Z, t) + 0.5, Z, tx * (26 + 20 * h) * R, 3 + 5 * j, tz * (26 + 20 * h) * R, 6 + 8 * h, h > 0.45 ? VAPOUR : DROPS, 1.6); } // the breath of it lies flat along the water
      else if (j > 0.5 && this.lift[0] + this.lift[1] > 0.12) { const o = this.lift[0] > this.lift[1] ? this.b.foreR : this.b.foreL; A.set(0, -14, 14).multiplyScalar(h * 1.6 - 0.1).applyQuaternion(this.g.quaternion); const e2 = o.matrixWorld.elements; this.air.emit(t, e2[12] + A.x + (j - 0.75) * 40, e2[13] + A.y, e2[14] + A.z + c * 6, 0, -2, 0, 4 + 7 * h, h > 0.5 ? DROPS : VAPOUR, 2.6); } // the sea it brought up with it
      else if (j > 0.82 && this.up > 0.3) { B.setFromMatrixPosition(this.b.skull.matrixWorld).sub(this.face); A.copy(this.face).addScaledVector(B, h * 1.5); this.air.emit(t, A.x + (j - 0.9) * 90, A.y - 9, A.z + c * 8, 0, -3, 0, 3 + 4 * h, DROPS, 2.4); }
      else { const r = 47 + 12 * j; this.air.emit(t, g.x + c * r, y - 0.5, g.z + u * r, c * (3 + 6 * rush), (5 + 13 * h) * (0.45 + 0.75 * rush), u * (3 + 6 * rush), 9 + 13 * j, h > 0.72 ? DROPS : VAPOUR, 2.2 + 1.2 * j); }
    }
  }
  /** Lightning where it does the most good: behind it. */
  flash(calm: boolean) { if (calm || this.T < 0) return 0; const T = this.T; let k = 0; for (const [a, p] of [[1.5, 0.8], [3.7, 1], [6.3, 0.75], [9.1, 1], [12.2, 0.7], [16.8, 1], [22.5, 0.8], [28, 0.7]]) { const s = T - a; if (s > 0 && s < 1.6) k = Math.max(k, p * Math.max(Math.min(1, s / 0.035) * Math.exp(-s * 7), s > 0.17 ? 0.85 * Math.exp(-(s - 0.17) * 3.4) : 0)); } return k * 1.25; }
}
export const lightning = (k: number) => { if (k > U.uFlash.value) U.uFlash.value = k; };
