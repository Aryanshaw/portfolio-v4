import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model } from "./assets";
import { DROPS, VAPOUR, WOUND, WOUND_DECL, WOUND_FRAG, near, skin, slack, type Aim, type Burst } from "./burst";
import type { Hunt } from "./hunt";
import { clamp, damp, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

const V3 = THREE.Vector3;
const NAMES = ["root", "chest", "neck", "skull", "maw", "armL", "foreL", "armR", "foreR"] as const; type Bone = (typeof NAMES)[number];
const UP: Partial<Record<Bone, Bone>> = { chest: "root", neck: "chest", skull: "neck", maw: "skull", armL: "chest", foreL: "armL", armR: "chest", foreR: "armR" };
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), A = new V3(), B = new V3(), E = new THREE.Euler();
/** Its limbs as a shot knows them: which bone, from here to there (metres, as it stands in its file) and how thick. */
const LIMBS: [Bone, number[], number][] = [["skull", [0, 68, 32, 0, 49, 70], 15], ["skull", [0, 60, 40, 0, 47, 72], 10], ["maw", [0, 50, 34, 0, 27, 64], 12], ["neck", [0, 70, -2, 0, 62, 24], 25], ["chest", [0, 74, -16, 0, 40, -10], 33], ["chest", [0, 52, 14, 0, 14, 16], 25], ["root", [0, 26, -4, 0, -30, -10], 36], ["chest", [-27, 80, -15, -30, 108, -20], 8],
  ["armL", [31, 63, 3, 57, 31, -3], 14], ["foreL", [57, 31, -3, 55, -7, 23], 11], ["foreL", [55, -7, 23, 53, -34, 42], 10], ["armR", [-31, 63, 3, -57, 31, -3], 14], ["foreR", [-57, 31, -3, -55, -7, 23], 11], ["foreR", [-55, -7, 23, -53, -34, 42], 10]];
/** So many hits, and it has had enough. */
const ENOUGH = 7;
/** When it draws breath, when it lets it go, and when that has gone deep enough to blow the sea open. */
export const DRAW = 16.6, LOOSE = 18.9, BURST = 19.45;
/** How deep it stands before it stands up. */
const DEEP = 128;

/** What stands up. A hundred metres of it above the water, and as much again below. It does everything slowly, because it is that far from one end of it to the other. */
export class Giant {
  g = new THREE.Group(); /** Its face, for whoever has to look at it. */ face = new V3(); /** How far up it is, 0 to 1. */ up = 0; /** How hard it is roaring, 0 to 1. */ roar = 0;
  private b = {} as Record<Bone, THREE.Object3D>; private q0 = new Map<Bone, THREE.Quaternion>(); private T = -1; private pulse = { value: -200 }; private lit = { value: 0 }; private wet = { value: 0 }; private inv = { value: new THREE.Matrix4() }; private head = 0; private yaw = 0; private nod = 0; private stepAt = 0; private down = true; private side = 1; private flank = 1; private lift = [0, 0]; private owed = 0; private sinking = false; private body?: THREE.Object3D;
  /** Shots that have gone in, and whether it has had enough of them. */ hits = 0; beaten = false; private limbs: { b: Bone; a: THREE.Vector3; c: THREE.Vector3; r: number }[] = []; private jolt = [0, 0, 0, 0, 0, 0]; private roarAt = -99; private beatAt = 0; private maw = new V3(); private charge = { value: new THREE.Vector4() };
  /** It means to do it: decided when it draws breath, and nothing stops it after that. */ fires = false; /** Where on the sea it is looking to do it. */ spot = new V3(); /** Where its breath comes out, and how hard, 0 to 1. */ mouth = new V3(); jet = 0;
  constructor(private low: boolean, private hunt: Hunt, private air: Burst) { this.g.visible = false; }

  async load() {
    const src = clone(await model("titan")); this.body = src; const by = new Map<string, THREE.Object3D>(); src.traverse((o) => { if (!by.has(o.name)) by.set(o.name, o); });
    src.traverse((o) => {
      const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh) return; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.layers.disable(1); const s = (m.material as THREE.MeshStandardMaterial).clone(), skin = s.name === "skin"; s.userData = { w: 1, rim: skin ? 1.1 : 0.5, wet: 0 }; s.metalness = 0; if (s.normalMap) { s.normalMap.anisotropy = 8; s.normalScale.set(1.05, 1.05); } if (skin && s.map) s.map.anisotropy = 8; if (!skin) s.side = THREE.DoubleSide;
      m.material = weather(s, (sh) => {
        sh.uniforms.uPulse = this.pulse; sh.uniforms.uLit = this.lit; sh.uniforms.uWet = this.wet; sh.uniforms.uInv = this.inv; Object.assign(sh.uniforms, WOUND); sh.uniforms.uCharge = this.charge; sh.uniforms.uMouth = { value: this.mouth };
        sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vK; uniform mat4 uInv; uniform float uTime;`).replace("#include <skinning_vertex>", `#include <skinning_vertex>${skin ? "" : "\n{ float a=color.a; transformed+=a*a*vec3(sin(uTime*.9+transformed.y*.09+transformed.x*.2),0.,cos(uTime*.7+transformed.y*.07+transformed.x*.13))*1.6; }"}`).replace("#include <project_vertex>", "#include <project_vertex>\nvK=(uInv*modelMatrix*vec4(transformed,1.)).xyz;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vK; uniform float uPulse,uLit,uWet; uniform vec4 uCharge; uniform vec3 uMouth;" + WOUND_DECL).replace("#include <roughnessmap_fragment>", skin ? "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*1.05+.12,.46,1.);" : "#include <roughnessmap_fragment>").replace("#include <color_fragment>", skin ? "" : "diffuseColor.rgb*=vColor.rgb;")
          .replace("#include <opaque_fragment>", `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz), amb=sky(vec3(0.,1.,0.),7.); float hang=vAirPos.y; // the sea it stood up in is still running off it: sheets at first, then threads
            float x=atan(vK.x,vK.z)*26.; vec2 q=vec2(x*.17+vK.y*.01,vK.y*.022+uTime*.34); float w=fbm(q)*.5+fbm(q*vec2(4.1,1.7)+7.)*.32+fbm(q*vec2(11.,2.6))*.18; w=smoothstep(.60-.06*uWet,.78-.06*uWet,w)*smoothstep(1.02,.35,nw.y)*(.15+.85*uWet); float th=smoothstep(.50,.68,fbm(vec2(x*.9,vK.y*.03+uTime*.8))*.6+fbm(vec2(x*2.7,vK.y*.06+uTime*1.3))*.4); w=w*(.25+.75*th); w=max(w,uWet*.8*smoothstep(.45,.75,fbm(vec2(x*.30,hang*.07-uTime*.6)))*smoothstep(20.,0.,hang)); outgoingLight=mix(outgoingLight,amb*.60,w*.62);
            ${skin ? "float cr=texture2D(metalnessMap,vMetalnessMapUv).b, d=(length(vK*vec3(.6,1.,.8)+vec3(0.,10.,34.))-uPulse)/17.; outgoingLight+=vec3(.035,.26,.50)*(cr*cr*3.6+cr*.25)*exp(-d*d)*uLit; if(uCharge.x>.002){ float rise=vK.y-mix(-6.,112.,uCharge.y)+9.*(fbm(vec2(vK.x*.06,vK.z*.06+uTime*.7))-.5), lit=smoothstep(7.,-26.,rise), edge=exp(-rise*rise/90.); outgoingLight+=vec3(.05,.42,1.)*uCharge.x*((cr*cr*9.+cr*1.4)*lit+(cr*5.+.10)*edge); float m=length(vAirPos-uMouth); outgoingLight+=vec3(.16,.55,1.)*uCharge.z*exp(-m*m/520.)*(.35+diffuseColor.rgb*9.); }" : ""} } // a slow light that travels up through it, seen only where it is thin
          ${WOUND_FRAG}
          #include <opaque_fragment>`);
      }, "titan" + skin); s.needsUpdate = true;
    });
    this.g.add(src); src.updateMatrixWorld(true); for (const n of NAMES) this.b[n] = by.get(n)!; for (const n of NAMES) { const p = UP[n]; if (p) this.b[p].attach(this.b[n]); } for (const n of NAMES) this.q0.set(n, this.b[n].quaternion.clone());
    src.updateMatrixWorld(true); this.maw.copy(this.b.skull.worldToLocal(new V3(0, 42, 66))); for (const [b, l, r] of LIMBS) this.limbs.push({ b, r, a: this.b[b].worldToLocal(new V3(l[0], l[1], l[2])), c: this.b[b].worldToLocal(new V3(l[3], l[4], l[5])) });
  }
  private bend(n: Bone, x: number, y: number, z: number) { this.b[n].quaternion.setFromEuler(E.set(x, y, z, "YXZ")).multiply(this.q0.get(n)!); }

  private reach(a: Bone, f: Bone, s: number, l: number, T: number, sway: number) { this.bend(a, -0.95 * l + 0.03 * Math.sin(T * 0.42 + s), s * 0.10 * l, s * (0.22 * l + 0.02 * sway)); this.bend(f, -0.75 * l + 0.55 * l * l, 0, 0); }

  get on() { return this.T >= 0; }
  /** Stands up ahead of her and off to one side. */
  begin(ship: Ship, side: number, tall: boolean) { const p = ship.root.position, f = clamp(235 + ship.speed * 11, 290, 450), r = side * (tall ? 58 : 156); this.T = 0; this.side = this.flank = side; this.g.position.set(p.x + ship.fx * f - ship.fz * r, -DEEP, p.z + ship.fz * f + ship.fx * r); this.head = Math.atan2(p.x - this.g.position.x, p.z - this.g.position.z) - side * 1.2; this.yaw = this.nod = this.up = 0; this.lift[0] = this.lift[1] = 0; this.stepAt = 12.6; this.down = true; this.sinking = this.beaten = false; this.fires = false; this.jet = 0; this.charge.value.set(0, 0, 0, 0); this.hits = 0; this.jolt.fill(0); this.roarAt = -99; this.wet.value = 1; this.pulse.value = -60; this.g.visible = true; }
  end() { this.T = -1; this.g.visible = false; this.roar = this.up = 0; }
  sink() { this.sinking = true; } /** Not yet turned to go. */ get standing() { return !this.sinking; }

  /** What of it lies under a line from the eye: see the kraken's. */
  pick(o: THREE.Vector3, d: THREE.Vector3, far: number, wide: number, out: THREE.Vector3, reach = 1e9): Aim | null {
    if (this.T < 0 || this.up < 0.08) return null; const g = this.g.position; A.copy(g).setY(40); if (near(o, d, A, A).miss > 150) return null; let score = 1e9, best = -1;
    for (let i = 0; i < this.limbs.length; i++) { const l = this.limbs[i], m = this.b[l.b].matrixWorld; A.copy(l.a).applyMatrix4(m); B.copy(l.c).applyMatrix4(m); if (A.y < -l.r && B.y < -l.r) continue; const n = near(o, d, A, B), s = Math.max(0, n.miss - l.r) / (slack(n.t) * wide * 2), k = s + (n.t - Math.sqrt(Math.max(0, l.r * l.r - n.miss * n.miss))) * 8e-4; if (n.t > 0 && n.t - l.r < reach && s < 1 && o.y + d.y * n.t > -6 && k < score) { score = k; best = i; } }
    if (best < 0) return null; const l = this.limbs[best], b = this.b[l.b]; A.copy(l.a).applyMatrix4(b.matrixWorld); B.copy(l.c).applyMatrix4(b.matrixWorld); const q = b.worldToLocal(skin(o, d, A, B, l.r, far, out).clone()); return { who: "giant", i: best, score, at: (p) => (p.copy(q).applyMatrix4(b.matrixWorld), this.T >= 0) };
  }
  /** It has been hit there. It takes it as something that size does: late, and with all of it. Returns how big a thing was hit. */
  strike(m: Aim, v: THREE.Vector3, calm: boolean, cry: (w: string, k: number) => void) {
    const b = this.limbs[m.i].b, l = Math.hypot(v.x, v.z) || 1, c = Math.cos(this.head), e = Math.sin(this.head), side = (v.x * c - v.z * e) / l, on = (v.x * e + v.z * c) / l, j = this.jolt, k = calm ? 0.4 : 1, face = b === "skull" || b === "maw" || b === "neck"; this.hits++;
    if (face) { j[1] += (side * 1.9 + (Math.abs(side) < 0.3 ? 0.7 * this.flank : 0)) * k; j[3] -= 1.15 * k; } else j[1] += side * 0.5 * k; j[5] += (face ? 0.30 : 0.62) * k * (Math.sign(side) || 1); j[3] -= 0.25 * k * (on < 0 ? 1 : -1);
    if (b !== "root" && this.T - this.stepAt > 0.25 && this.T - this.stepAt < 2.75) this.stepAt = this.T - 2.75; // whatever it was lifting, it drops
    if (this.hits >= (this.low ? 5 : ENOUGH) && !this.beaten) { this.beaten = true; this.beatAt = this.T; this.roarAt = this.T; cry("giant", 1); } else if (this.hits % 3 === 1 && this.T - this.roarAt > 5 && (this.T < 8 || this.T > 14.5)) { this.roarAt = this.T + 0.25; cry("giant", 0.85); }
    return face ? 21 : 24;
  }

  update(t: number, dt: number, ship: Ship, waves: Waves, calm: boolean, cry: (w: string, k: number) => void) {
    if (this.T < 0 || !this.body) return; const was = this.T; this.T += dt; const T = this.T, g = this.g, p = ship.root.position, sw = calm ? 0.35 : 1;
    // up: the water domes over it, then breaks, and it goes on coming
    const rise = smooth(T, 0, 9); this.up = this.sinking ? Math.max(0, this.up - dt * 0.11) : Math.max(this.up, 0.55 * rise + 0.45 * rise * rise); if (this.sinking && this.up <= 0) return this.end();
    const dx = p.x - g.position.x, dz = p.z - g.position.z, D = Math.hypot(dx, dz) || 1, to = Math.atan2(dx, dz);
    // it wades after her: a step every six seconds or so, and all of it leans into each
    if (T > 10 && !this.sinking && !this.beaten && !this.fires) { this.head += clamp(turn(this.head, to - this.flank * 0.8), -1, 1) * 0.10 * dt; const v = 5.5 * smooth(T, 11, 15) * smooth(D, 95, 150); g.position.x += Math.sin(this.head) * v * dt; g.position.z += Math.cos(this.head) * v * dt; }
    { const ahead = -(dx * ship.fx + dz * ship.fz), v = clamp((205 - ahead) * 0.4, 0, 30) * smooth(T, 8, 12) * (1 - smooth(T, BURST + 1, BURST + 4)); if (v > 0 && !this.sinking && ahead > -60) { g.position.x += ship.fx * v * dt; g.position.z += ship.fz * v * dt; } } // however she runs, it is not to be passed yet
    if (D < 175 && this.up > 0.2) { // she never runs into it: the wash of it carries her round, and it gives a little ground
      const k = smooth(175 - D, 0, 85), b = Math.atan2(-dx, dz), o = turn(ship.heading, b); if (Math.abs(o) < 1.5) ship.heading -= (Math.sign(o) || 1) * k * (1.5 - Math.abs(o)) * 0.42 * dt; const m = Math.max(k * 13 * dt, 84 - D); g.position.x -= (dx / D) * m; g.position.z -= (dz / D) * m; }
    { const j = this.jolt; for (let i = 0; i < 6; i += 2) { const w = i === 4 ? 1.7 : 2.7; j[i + 1] += (-w * w * j[i] - 1.1 * w * j[i + 1]) * dt; j[i] += j[i + 1] * dt; } } if (this.beaten && !(this.fires && T < BURST + 2)) { this.beatAt = this.fires ? Math.max(this.beatAt, BURST + 2) : this.beatAt; this.head += clamp(turn(this.head, to + Math.PI), -1, 1) * 0.30 * smooth(T, this.beatAt + 1, this.beatAt + 4) * dt; if (T > this.beatAt + 3) this.sinking = true; } // it has had enough, and goes back where it came from
    // the breath: drawn in for two seconds and a half, held, and let go
    if (was < DRAW && T >= DRAW && !this.beaten && !this.sinking) { this.fires = true; cry("charge", 1); } if (this.fires && was < LOOSE && T >= LOOSE) cry("breath", 1);
    const C = this.fires ? smooth(T, DRAW, LOOSE - 0.25) * (1 - smooth(T, LOOSE + 0.6, LOOSE + 2.2)) : 0, J = this.fires ? smooth(T, LOOSE - 0.3, LOOSE + 0.12) * (1 - smooth(T, LOOSE + 1.0, LOOSE + 2.6)) : 0; this.jet = this.fires ? smooth(T, LOOSE, LOOSE + 0.10) * (1 - smooth(T, LOOSE + 0.85, LOOSE + 1.05)) : 0;
    this.charge.value.set(this.fires ? smooth(T, DRAW, DRAW + 0.5) * (1 - smooth(T, LOOSE + 0.7, LOOSE + 3)) * (0.5 + 0.8 * C) : 0, smooth(T, DRAW, LOOSE - 0.2), Math.max(this.jet * 2.2, 0.9 * smooth(T, LOOSE - 0.7, LOOSE) * C), 0);
    const breathe = Math.sin(t * 0.75), sway = Math.sin(T * 0.42); g.position.y = -DEEP * (1 - this.up) - 1.5 + 1.2 * breathe * 0.5; g.rotation.y = this.head;
    // the arm that comes out of the sea and goes back into it
    const since = T - this.stepAt, k = this.side > 0 ? 1 : 0, arm = clamp(since, -0.01, 9); let raise = 0; if (since > 0 && !calm) { raise = smooth(arm, 0, 2.5) * (1 - smooth(arm, 2.75, 3.6)); if (arm > 3.42 && this.down) { this.down = false; this.blow(t, waves, cry); } if (since > 7.2 && (!this.fires || T > BURST + 9)) { this.stepAt = T; this.down = true; this.side *= -1; } }
    this.lift[k] = damp(this.lift[k], raise, raise > this.lift[k] ? 2.2 : 7, dt); this.lift[1 - k] = damp(this.lift[1 - k], 0, 2, dt);
    // it looks for what woke it, and finds her
    const see = smooth(T, 5.2, 9), aim = C + J > 0.01, want = aim ? clamp(turn(this.head, Math.atan2(this.spot.x - g.position.x, this.spot.z - g.position.z)), -1.15, 1.15) : clamp(turn(this.head, to) * 0.62, -0.8, 0.8); this.yaw = damp(this.yaw, want * see, aim ? 1.6 : 0.75, dt); this.nod = damp(this.nod, see, 0.8, dt);
    const r0 = smooth(T, 9.2, 10.6) * (1 - smooth(T, 13, 14.4)), r1 = smooth(T, 24.5, 25.8) * (1 - smooth(T, 27.6, 29)); const r2 = smooth(T, this.roarAt, this.roarAt + 0.8) * (1 - smooth(T, this.roarAt + 2.1, this.roarAt + 3.3)); this.roar = Math.max(r0, r1 * 0.8, r2 * 0.9); if ((was < 9.5 && T >= 9.5) || (was < 24.8 && T >= 24.8)) { cry("giant", was < 10 ? 1 : 0.7); this.hunt.knock(calm ? 0 : 0.8); }
    const R = this.roar, q = R * (0.012 * Math.sin(t * 23) + 0.008 * Math.sin(t * 37)) * sw, lr = this.lift[0], ll = this.lift[1], hunch = 0.30 * (1 - smooth(T, 3, 9)), jy = this.jolt[0], jp = this.jolt[2], js = this.jolt[4];
    this.bend("root", 0.02 * sway * sw, 0, 0.018 * Math.sin(T * 0.31) * sw + (ll - lr) * 0.05 - js * 0.55); const back = C * (1 - J); this.b.chest.scale.setScalar(1 + 0.05 * back); this.bend("chest", -0.17 * back + 0.05 * J + 0.35 * jp + hunch + 0.022 * breathe - 0.10 * R + 0.06 * (ll + lr), this.yaw * 0.16 + 0.25 * jy, (lr - ll) * 0.06 - js * 0.35);
    this.bend("neck", -0.24 * back + 0.02 * J + hunch * 0.6 - 0.05 * this.nod - 0.16 * R + 0.02 * Math.sin(T * 0.53) + 0.35 * jp, this.yaw * 0.34 + 0.4 * jy, 0); this.bend("skull", -0.34 * back + 0.07 * J + 0.10 * this.nod - 0.20 * R + 0.03 * Math.sin(T * 0.6 + 1) + 0.6 * jp, this.yaw * 0.42 + 0.75 * jy, 0.45 * jy + this.yaw * -0.10 + 0.03 * Math.sin(T * 0.37)); this.bend("maw", 0.05 + 0.03 * breathe + 0.42 * R + 0.80 * J - 0.05 * back + q, 0, 0);
    this.reach("armL", "foreL", 1, ll, T, sway); this.reach("armR", "foreR", -1, lr, T, sway);
    g.updateMatrixWorld(); this.inv.value.copy(g.matrixWorld).invert(); 
    { const h = this.b.skull; this.face.setFromMatrixPosition(h.matrixWorld); this.face.x += Math.sin(this.head + this.yaw) * 22; this.face.z += Math.cos(this.head + this.yaw) * 22; this.face.y -= 8; }
    this.mouth.copy(this.maw).applyMatrix4(this.b.skull.matrixWorld);
    this.wet.value = Math.max(0.12, 1 - smooth(T, 6, 22) * 0.88); this.pulse.value += dt * (R > 0.1 ? 46 : 19); if (this.pulse.value > 190) this.pulse.value = -50; this.lit.value = damp(this.lit.value, (0.34 + 0.8 * R) * smooth(T, 1.5, 6) * this.up, 1.2, dt);
    this.pour(t, dt, waves, R, dx / D, dz / D); if (C > 0.05 && J < 0.3) this.draw(t, dt, waves, C);
  }
  private blow(t: number, waves: Waves, cry: (w: string, k: number) => void) {
    A.setFromMatrixPosition((this.side > 0 ? this.b.foreL : this.b.foreR).matrixWorld); const x = A.x + Math.sin(this.head) * 34, z = A.z + Math.cos(this.head) * 34, y = waves.height(x, z, t); for (let i = 0; i < 5; i++) this.air.column(t + i * 0.09, x + Math.cos(i * 2.4) * 11, y, z + Math.sin(i * 2.4) * 11, 38 - i * 4, 19, this.low ? 7 : 12);
    this.hunt.wave(t, x, z, 26, 11); this.hunt.knock(0.9); cry("crash", 1);
  }
  /** The air goes in, and takes the mist off the sea with it. */
  private draw(t: number, dt: number, waves: Waves, C: number) {
    const g = this.g.position; this.drawn += dt * (this.low ? 22 : 62) * C; let n = 0; while (this.drawn > 1) { this.drawn -= 1; const s = t * 53.7 + n++ * 3.3, a = (Math.abs(Math.sin(s * 12.9898) * 43758.5453) % 1) * 6.283, h = Math.abs(Math.sin(s * 78.233) * 12543.123) % 1, r = 75 + 130 * h, x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r, v = 30 + 26 * h; this.air.emit(t, x, waves.height(x, z, t) + 2, z, -Math.cos(a) * v, 5 + 8 * h, -Math.sin(a) * v, 9 + 10 * h, VAPOUR, 1.5); }
  }
  private drawn = 0;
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
}
