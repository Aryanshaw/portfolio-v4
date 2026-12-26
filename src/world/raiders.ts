import * as THREE from "three";
import { model } from "./assets";
import { DROPS, FIRE, SMOKE, SPLINTER, VAPOUR, near, skin, slack, type Aim, type Burst } from "./burst";
import type { Hunt } from "./hunt";
import { THRU, clamp, damp, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

type V = THREE.Vector3; const V3 = THREE.Vector3;
/** Where each means to be, in her own metres (ahead, to starboard): how it begins, and how far up it gets. */
const LINE = [{ f0: -34, r0: 150, f1: 36, r1: 47, at: 0 }, { f0: 40, r0: 215, f1: 96, r1: 84, at: 1 }, { f0: -20, r0: -150, f1: 74, r1: -70, at: 3 }];
const SIZE = 1.42, turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
type Raider = { p: V; h: number; v: number; y: number; roll: number; pitch: number; vr: number; hp: number; burn: number; mast: number; load: number; k: number; owed: number; lost: number; caught: number; wake: number };
type Shot = { p: V; v: V; on: boolean; near: boolean };
const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), S = new V3(), A = new V3(), B = new V3();

/** Black sails out of the rain. One ship drawn three times over: each heels, fires, burns and loses a mast by itself. */
export class Raiders {
  g = new THREE.Group(); ships: Raider[] = []; private hulls: THREE.InstancedMesh[] = []; private hurt!: THREE.InstancedBufferAttribute; private balls!: THREE.InstancedMesh; private shots: Shot[] = []; private T = -1; private n: number; private rnd = 0; private shotsFired = 0; private wide = 1;
  constructor(low: boolean, private hunt: Hunt, private air: Burst) { this.n = low ? 1 : 3; this.g.visible = false; }

  async load() {
    const src = await model("dutch_ship_medium"), n = this.n; src.updateMatrixWorld(true); this.hurt = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.hurt.setUsage(THREE.DynamicDrawUsage);
    src.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const old = m.material as THREE.MeshStandardMaterial, sail = /sail/.test(old.name), hull = /hull/.test(old.name), g = new THREE.InstancedBufferGeometry(); g.index = m.geometry.index; for (const [k, a] of Object.entries(m.geometry.attributes)) g.setAttribute(k, a); g.setAttribute("aHurt", this.hurt); g.instanceCount = n;
      const s = new THREE.MeshStandardMaterial({ map: old.map, normalMap: old.normalMap, normalScale: old.normalScale, roughnessMap: hull ? old.roughnessMap : null, color: sail ? 0x2b2826 : hull ? 0x4a423c : 0x3a332c, roughness: hull ? 0.8 : 0.9, side: sail ? THREE.DoubleSide : THREE.FrontSide, alphaTest: sail ? 0.5 : 0 }); s.name = "raider" + (sail ? "sail" : hull ? "hull" : "rope"); s.userData.rim = 0.7; const inv = { value: m.matrixWorld.clone() };
      weather(s, (sh) => {
        sh.uniforms.uBody = inv; const y0 = `(uBody*vec4(position,1.)).xyz`;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aHurt; uniform mat4 uBody; varying vec3 vD; varying vec4 vH; float falls_(vec3 b){ return step(4.9,b.y)*step(abs(b.x+.9),${sail ? "3.2" : "1.9"}); } vec3 swing_(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c); }`)
          .replace("#include <beginnormal_vertex>", "vec3 b_=" + y0 + "; float fall_=falls_(b_)*aHurt.x; vec3 objectNormal=swing_(normalize(mat3(uBody)*normal),fall_);")
          .replace("#include <begin_vertex>", `vD=b_; vH=aHurt; ${sail ? "{ float a=uTime*1.7+aHurt.z*9.; b_.x+=.16*sin(a+b_.y*.7+b_.z)*smoothstep(.0,1.,fract(b_.y*.13)); }" : ""} vec3 transformed=vec3(0.,4.9,0.)+swing_(b_-vec3(0.,4.9,0.),fall_)-vec3(0.,1.6*abs(sin(fall_)),0.);`).replace("varying vec3 vAirPos;", "varying vec3 vAirPos; uniform float uTime;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vD; varying vec4 vH;")
          .replace("#include <map_fragment>", `#include <map_fragment>\n float seed=vH.z*17.; ${sail ? "{ float n=fbm(vec2(vD.z*.9+seed,vD.y*.40))*.55+fbm(vec2(vD.z*3.6+seed,vD.y*1.3))*.45; if(n+vH.y*.10>.70) discard; float g=dot(diffuseColor.rgb,vec3(.33)); diffuseColor.rgb=vec3(g)*vec3(1.,.95,.90)*(.55+.9*fbm(vec2(vD.z*.5+seed,vD.y*.3))); diffuseColor.rgb*=1.-.8*smoothstep(.60,.695,n+vH.y*.10); }" : "diffuseColor.rgb*=.55+.6*fbm(vec2(vD.x*.6+seed,vD.y*1.4)); diffuseColor.rgb*=1.-.7*vH.y*smoothstep(.45,.6,fbm(vec2(vD.x*.5+seed,vD.y*.6)));"}`)
          .replace("#include <opaque_fragment>", `${sail ? `{ ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*(sky(vec3(0.,1.,0.),7.)*.16+uSunCol*.10*thru*max(0.,-dot(nv,uSunDir)))+vec3(1.,.33,.07)*vH.y*.035*exp(-max(0.,vD.y-6.)*.22); }` : hull ? "{ float wet=1.-smoothstep(-.2,2.2,vD.y); outgoingLight*=1.-.45*wet; vec2 w=vec2(vD.x*1.25+vD.z*1.05,vD.y*.95-.15); vec2 f=abs(fract(w)-.5), g=abs(fract(w*vec2(3.,3.))-.5); float pane=step(8.9,-vD.x)*step(3.3,vD.y)*step(vD.y,5.3)*smoothstep(.30,.27,f.x)*smoothstep(.36,.32,f.y)*(1.-.75*smoothstep(.36,.46,max(g.x,g.y)))*step(.3,h12(floor(w)+seed)); outgoingLight+=vec3(1.,.42,.12)*(pane*.9+vH.y*.40*smoothstep(.56,.72,fbm(vec2(vD.x*.9,vD.y*1.1-uTime*.5)))*smoothstep(2.6,4.6,vD.y)); }" : "outgoingLight+=vec3(1.,.33,.07)*vH.y*.03*exp(-max(0.,vD.y-6.)*.2);"}\n#include <opaque_fragment>`);
      }, s.name);
      const i = new THREE.InstancedMesh(g, s, n); i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.frustumCulled = false; i.castShadow = false; i.receiveShadow = false; this.hulls.push(i); this.g.add(i);
    });
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 10, 7), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.5, metalness: 0.5 }), 10); this.balls.frustumCulled = false; this.g.add(this.balls); this.shots = Array.from({ length: 10 }, () => ({ p: new V3(0, -999, 0), v: new V3(), on: false, near: false }));
    this.ships = LINE.slice(0, n).map(() => ({ p: new V3(), h: 0, v: 0, y: 0, roll: 0, pitch: 0, vr: 0, hp: 2, burn: 0, mast: 0, load: 3, k: 0, owed: 0, lost: -1, caught: -1, wake: 0 }));
  }
  private dice() { this.rnd = (this.rnd * 16807 + 11) % 2147483647; return this.rnd / 2147483647; }
  get on() { return this.T >= 0; } /** The one worth looking at. */ get lead() { return this.ships[0]; }
  begin(ship: Ship, tall: boolean) { const p = ship.root.position; this.T = 0; this.rnd = 7; this.shotsFired = 0; this.wide = tall ? 0.5 : 1; this.ships.forEach((s, i) => { const l = LINE[i]; s.p.set(p.x + ship.fx * l.f0 - ship.fz * l.r0, 0, p.z + ship.fz * l.f0 + ship.fx * l.r0); s.h = ship.heading - Math.sign(l.r0) * 0.25; s.v = ship.speed + 6; s.y = s.roll = s.pitch = s.vr = 0; s.hp = 2; s.burn = s.mast = 0; s.load = 3.4 + i * 1.3; s.lost = -1; s.caught = -1; s.owed = 0; }); for (const b of this.shots) b.on = false; this.g.visible = true; }
  end() { this.T = -1; this.g.visible = false; }
  /** Breaks off: something worse has come. One of them was over it when it rose. */
  scatter(at: THREE.Object3D | null) { this.ships.forEach((s, i) => { if (s.lost < 0) s.lost = 0; if (at && i === Math.min(1, this.n - 1)) s.caught = 0; }); this.over = at; }
  private over: THREE.Object3D | null = null;

  /** Wood coming apart, on something that is itself under way. With a ship of theirs, there is powder about, and it burns. */
  private split(s: Raider | null, t: number, x: number, y: number, z: number, n: number, wx: number, wz: number) { for (let i = 0; i < n; i++) { const a = i * 2.4, h = this.dice(); this.air.emit(t, x, y, z, wx + Math.cos(a) * (2 + 6 * h), 3 + 7 * this.dice(), wz + Math.sin(a) * (2 + 6 * h), (s ? 0.6 : 0.35) + (s ? 1.5 : 0.8) * h, SPLINTER, 1.5); } for (let i = 0; i < 5; i++) this.air.emit(t, x, y, z, wx + (this.dice() - 0.5) * 5, 2 + 2 * i, wz + (this.dice() - 0.5) * 5, (s ? 5 : 2.6) + i, i || !s ? SMOKE : FIRE, 1.6 + 0.3 * i, s ? 0.6 : 0); if (s) s.vr += 0.22; }
  /** What of them lies under a line from the eye: see the kraken's. A hull, and the masts over it. */
  pick(o: V, d: V, far: number, wide: number, out: V, reach = 1e9): Aim | null {
    if (this.T < 0) return null; let score = 1e9, who = -1, part = 0;
    for (let i = 0; i < this.ships.length; i++) { const s = this.ships[i]; if (s.k < 0.3 || s.caught >= 0) continue; for (let n = 0; n < 2; n++) { this.span(s, n); const c = near(o, d, A, B), r = n ? 3.2 : 4.6, m = Math.max(0, c.miss - r) / (slack(c.t) * wide * (n ? 0.7 : 1.3)), k = m + c.t * 4e-4 + n * 0.1; if (c.t > 0 && c.t - r < reach && m < 1 && k < score) { score = k; who = i; part = n; } } }
    if (who < 0) return null; const s = this.ships[who]; this.span(s, part); skin(o, d, A, B, part ? 1.5 : 4, far, out); const f = Math.sin(s.h), g = -Math.cos(s.h), x = out.x - s.p.x, y = Math.max(2.5, out.y - s.p.y), z = out.z - s.p.z, l = clamp(x * f + z * g, -14, 14), r = clamp(-x * g + z * f, -4.4, 4.4); return { who: "raider", i: who, score, at: (q) => { const f = Math.sin(s.h), g = -Math.cos(s.h); q.set(s.p.x + f * l - g * r, s.p.y + y, s.p.z + g * l + f * r); return this.T >= 0 && s.k > 0; } };
  }
  private span(s: Raider, n: number) { const f = Math.sin(s.h), g = -Math.cos(s.h); if (n) { A.set(s.p.x, s.p.y + 7, s.p.z); B.set(s.p.x, s.p.y + 24, s.p.z); } else { A.set(s.p.x - f * 12, s.p.y + 3.5, s.p.z - g * 12); B.set(s.p.x + f * 12, s.p.y + 3.5, s.p.z + g * 12); } }
  strike(m: Aim, p: V, v: V, t: number) { const s = this.ships[m.i], fx = Math.sin(s.h), fz = -Math.cos(s.h); s.hp--; this.split(s, t, p.x, Math.max(p.y, s.p.y + 3), p.z, 14, fx * s.v, fz * s.v); if (s.hp <= 1) s.burn = Math.max(s.burn, 0.35); if (s.hp <= 0) { s.burn = 1; if (s.mast === 0) s.mast = 0.01 * (-v.x * fz + v.z * fx > 0 ? -1 : 1); if (s.lost < 0) s.lost = 0; } return 9; }

  private fire(s: Raider, t: number, ship: Ship, waves: Waves, cry: (w: string, k: number) => void, calm: boolean) {
    const b = this.shots.find((q) => !q.on); if (!b) return; const p = ship.root.position, fx = Math.sin(s.h), fz = -Math.cos(s.h), side = Math.sign((p.x - s.p.x) * -fz + (p.z - s.p.z) * fx) || 1, d = (this.dice() - 0.5) * 12; this.shotsFired++; b.near = this.shotsFired % 4 === 3;
    b.p.set(s.p.x + fx * d - fz * side * 4.4, s.p.y + 4.6, s.p.z + fz * d + fx * side * 4.4); const D = Math.hypot(p.x - b.p.x, p.z - b.p.z), T = clamp(D / 62, 0.7, 3); // most of them fall just short of her, or just ahead
    const lead = b.near ? (this.dice() - 0.5) * 16 : (this.dice() - 0.3) * 44, out = b.near ? 0 : (this.dice() < 0.7 ? 1 : -1) * (11 + 9 * this.dice()), X = p.x + ship.fx * (ship.speed * T + lead) + (b.p.x - p.x) / D * out, Z = p.z + ship.fz * (ship.speed * T + lead) + (b.p.z - p.z) / D * out, Y = b.near ? p.y + 5.5 : waves.height(X, Z, t); b.v.set((X - b.p.x) / T, (Y - b.p.y) / T + 4.9 * T, (Z - b.p.z) / T); b.on = true;
    A.copy(b.v).normalize(); for (let g = 0; g < (calm ? 1 : 3); g++) { const o = (g - 1) * 4.2; for (let i = 0; i < 8; i++) { const h = this.dice(), k = 3 + i * 2.6; this.air.emit(t + g * 0.09 + i * 0.006, b.p.x + fx * o + A.x, b.p.y, b.p.z + fz * o + A.z, A.x * k + fx * s.v * 0.8, 0.8 + h * 1.5, A.z * k + fz * s.v * 0.8, 3.2 + 3.2 * h, SMOKE, 2.2 + 1.4 * h, i < 4 ? 2.4 : 0.2); } } s.vr -= side * 0.07; cry("boom", clamp(70 / D, 0.25, 0.8));
  }

  update(t: number, dt: number, ship: Ship, waves: Waves, calm: boolean, cry: (w: string, k: number) => void, first: number) {
    if (this.T < 0) return; this.T += dt; if (this.T >= 1.2 && this.T - dt < 1.2) cry("horn", 0.8); const T = this.T, p = ship.root.position; let shown = 0;
    for (let i = 0; i < this.ships.length; i++) {
      const s = this.ships[i], l = LINE[i], come = smooth(T, l.at, 11 + l.at), fx = Math.sin(s.h), fz = -Math.cos(s.h); let hidden = false;
      if (s.lost < 0) { // racing her: it steers for its place in the line, and gets there a little late
        const f = l.f0 + (l.f1 - l.f0) * come + (this.wide < 1 ? 45 * come : 0) + 7 * Math.sin(T * 0.45 + i * 2), r = (l.r0 + (l.r1 - l.r0) * come) * this.wide + 5 * Math.sin(T * 0.31 + i), X = p.x + ship.fx * f - ship.fz * r, Z = p.z + ship.fz * f + ship.fx * r, dx = X - s.p.x, dz = Z - s.p.z, ahead = dx * ship.fx + dz * ship.fz, across = -dx * ship.fz + dz * ship.fx;
        s.v = damp(s.v, clamp(ship.speed + ahead * 0.5, 3, 56), 1.1, dt); s.h += turn(s.h, ship.heading + clamp(across * 0.028, -0.5, 0.5)) * (1 - Math.exp(-1.5 * dt)); s.load -= dt; if (s.load < 0 && T > first) { s.load = 3.0 + 1.6 * this.dice(); this.fire(s, t, ship, waves, cry, calm); }
      } else { const dx = s.p.x - p.x, dz = s.p.z - p.z, far = Math.hypot(dx, dz); s.lost += dt; s.v = damp(s.v, s.hp <= 0 ? 2.5 : 15, 0.7, dt); s.h += clamp(turn(s.h, Math.atan2(dx, -dz)), -1, 1) * 0.30 * smooth(s.lost, 0, 2) * (s.hp <= 0 ? 0.3 : 1) * dt; if (far > 430 || s.lost > 34) hidden = true; } // it has seen what is behind her, and wants none of it
      if (s.mast) s.mast = Math.sign(s.mast) * Math.min(1.75, Math.abs(s.mast) + (0.05 + Math.abs(Math.sin(s.mast)) * 1.5) * dt * 1.2);
      s.p.x += fx * s.v * dt; s.p.z += fz * s.v * dt; const bow = waves.height(s.p.x + fx * 11, s.p.z + fz * 11, t), stern = waves.height(s.p.x - fx * 11, s.p.z - fz * 11, t), port = waves.height(s.p.x + fz * 4, s.p.z - fx * 4, t), star = waves.height(s.p.x - fz * 4, s.p.z + fx * 4, t), Y = (bow + stern + port + star) / 4; s.y = damp(s.y, Y, 5, dt); s.pitch = damp(s.pitch, Math.atan2(bow - stern, 22) * 0.95, 3.5, dt); s.vr += ((Math.atan2(port - star, 8) * 0.6 - 0.10 * Math.sin(ship.heading - s.h) - 0.09 + (s.hp <= 0 ? Math.sign(s.mast) * -0.30 : 0) - s.roll) * 3 - s.vr * 1.5) * dt; s.roll += s.vr * dt; s.p.y = s.y - 0.5 - (s.hp <= 0 ? 2.2 * smooth(s.lost, 1, 12) + 30 * smooth(s.lost, 13, 32) : 0) - (s.lost > 28 ? 40 * smooth(s.lost, 28, 34) : 0);
      let roll = s.roll, pitch = s.pitch; if (s.caught >= 0 && this.over) { // it was lying over the thing's shoulder
        s.caught += dt; const c = s.caught; A.set(46, 79, 12).applyMatrix4(this.over.matrixWorld); const slip = Math.max(0, c - 6.4), k = smooth(A.y, -6, 3); if (c < 0.05) { s.p.x = A.x; s.p.z = A.z; } if (slip <= 0) { s.p.x += (A.x - s.p.x) * Math.min(1, dt * 3); s.p.z += (A.z - s.p.z) * Math.min(1, dt * 3); s.p.y = Math.max(s.p.y, A.y); s.wake = s.p.y; roll += k * (0.75 * smooth(c, 1.5, 5.5)); pitch += k * 0.35 * smooth(c, 1, 5); } else { B.set(1, 0, 0.5).transformDirection(this.over.matrixWorld); s.p.x += B.x * dt * (8 + slip * 6); s.p.z += B.z * dt * (8 + slip * 6); const y = s.wake + 3 * slip - 4.9 * slip * slip; roll += 0.75 + slip * 0.65; pitch += 0.35 + slip * 0.2; if (y < s.y - 3 && s.wake > -500) { this.air.column(t, s.p.x, s.y, s.p.z, 26, 17, 26); cry("crash", 0.7); s.wake = -999; } s.p.y = y; if (s.wake < -500) { s.p.y = -80; hidden = true; } } s.vr = 0; }
      s.k = hidden ? 0 : Math.min(1, s.k + dt * 2); if (!hidden) shown++;
      E.set(roll, -s.h + Math.PI / 2, pitch, "YXZ"); M.compose(s.p, Q.setFromEuler(E), S.setScalar(hidden ? 0 : SIZE)); for (const h of this.hulls) h.setMatrixAt(i, M); this.hurt.setXYZW(i, s.mast, s.burn, i * 0.37 + 0.13, 0);
      // a lantern at the stern and one at the masthead: all you see of them at first
      A.set(-10.4, 7.0, 0).applyMatrix4(M); const far = hidden ? 0 : 1; this.air.lamp(i * 2, t, A.x, A.y, A.z, 9, far * (0.95 + 0.05 * Math.sin(t * 5 + i))); A.set(3.4, 6.1, 1.6).applyMatrix4(M); this.air.lamp(i * 2 + 1, t, A.x, A.y, A.z, 6, far * 0.6);
      if (!hidden) { s.owed += dt * (9 + s.v * 0.7 + 46 * s.burn); while (s.owed > 1) { s.owed -= 1; const h = this.dice(); if (s.burn && h < 46 * s.burn / (9 + s.v * 0.7 + 46 * s.burn)) { A.set((this.dice() - 0.5) * 9, 3.9 + 1.4 * this.dice(), (this.dice() - 0.5) * 3).applyMatrix4(M); this.air.emit(t, A.x, A.y, A.z, fx * s.v * 1.3, 3.4, fz * s.v * 1.3, 2.2 + 2.6 * this.dice(), FIRE, 0.45 + 0.5 * this.dice(), 0); if (this.dice() < 0.2) this.air.emit(t, A.x, A.y + 3, A.z, fx * s.v, 5, fz * s.v, 3.5, SMOKE, 2.6, 0); } else { const sd = this.dice() < 0.5 ? 1 : -1, b = 12.5 - 5 * this.dice(); this.air.emit(t, s.p.x + fx * b - fz * sd * 2.4, s.y + 0.4, s.p.z + fz * b + fx * sd * 2.4, fx * s.v * 0.5 - fz * sd * 4, 2.5 + s.v * 0.16 * this.dice(), fz * s.v * 0.5 + fx * sd * 4, 2.2 + 2.4 * this.dice(), this.dice() < 0.4 ? DROPS : VAPOUR, 1.4); } } }
    }
    for (const h of this.hulls) h.instanceMatrix.needsUpdate = true; this.hurt.needsUpdate = true;
    let flying = false; for (let i = 0; i < this.shots.length; i++) {
      const b = this.shots[i]; flying ||= b.on;
      if (b.on) { b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); const near = Math.hypot(b.p.x - p.x, b.p.z - p.z), y = b.p.y - p.y; if (b.near && near < 5.5 && y > 0 && y < 9) { b.on = false; this.split(null, t, b.p.x, b.p.y, b.p.z, 18, ship.fx * ship.speed, ship.fz * ship.speed); const side = Math.sign((b.p.x - p.x) * -ship.fz + (b.p.z - p.z) * ship.fx) || 1; if (!calm) ship.kick(side * 1.6); this.hunt.knock(calm ? 0 : 0.55); cry("hit", 1); } else if (b.p.y < waves.height(b.p.x, b.p.z, t)) { b.on = false; this.air.column(t, b.p.x, b.p.y, b.p.z, 15, 4.6, 15); this.hunt.knock(calm ? 0 : 0.12 * clamp(24 / near, 0, 1)); cry("crash", 0.5 * clamp(40 / near, 0.2, 1)); } }
      M.makeTranslation(b.p.x, b.on ? b.p.y : -999, b.p.z); this.balls.setMatrixAt(i, M);
    } this.balls.instanceMatrix.needsUpdate = true;
    if (!shown && !flying) this.end();
  }
}
