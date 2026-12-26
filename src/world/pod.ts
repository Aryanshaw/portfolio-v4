import * as THREE from "three";
import { model } from "./assets";
import { FOG, NOISE, SKY, U, clamp, damp, rng, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

type V = THREE.Vector3; const V3 = THREE.Vector3;
/** Metres from its middle to the tip of its beak, and to the notch of its flukes. */
const NOSE = 1.12, TAIL = 1.44;
/** The colour of water that lights up when it is touched, and how far into the night we are: the sea has no light of its own by day. */
export const LIVE = "(vec3(.05,.50,.68)*uLive)", NIGHT = { uLive: { value: 1 } };

/**
 * Bends something long that was modelled straight along z: a wave of the back that grows towards the tail, and over that a steady curve up or down, and to one side.
 * `pose` is curve down, curve sideways, how far round the wave is, how strong it is.
 */
const BEND = `float beat(float s,vec4 q){ float e=.05+.95*pow(clamp((.75-s)/${(0.75 + TAIL).toFixed(2)},0.,1.),1.7); return q.w*e*sin(q.z+s*2.3); }
  void bend(inout vec3 p,inout vec3 n,vec4 q){ float s=p.z, h=beat(s,q), a=atan((beat(s+.05,q)-beat(s-.05,q))*10.); vec2 cs=vec2(cos(a),sin(a)); p=vec3(p.x,h+p.y*cs.x,s-p.y*cs.y); n=vec3(n.x,n.y*cs.x+n.z*cs.y,n.z*cs.x-n.y*cs.y);
    float k=abs(q.x)<1e-3?1e-3:q.x, t=-k*p.z; cs=vec2(cos(t),sin(t)); p=vec3(p.x,-(1.-cs.x)/k+p.y*cs.x,-cs.y/k-p.y*cs.y); n=vec3(n.x,n.y*cs.x+n.z*cs.y,n.z*cs.x-n.y*cs.y);
    k=abs(q.y)<1e-3?1e-3:q.y; t=k*p.z; cs=vec2(cos(t),sin(t)); p=vec3((1.-cs.x)/k+p.x*cs.x,p.y,cs.y/k-p.x*cs.y); n=vec3(n.x*cs.x+n.z*cs.y,n.y,n.z*cs.x-n.x*cs.y); }`;

/**
 * What is under the surface can't be seen through it: at night the sea is drawn solid. So whatever swims there is drawn a second time, laid on the water where a line
 * of sight to it goes in, and lit by what it disturbs. `sea` is the height of the water over it and how that slopes. Wants W, the point in the world; leaves vD, how deep.
 * The nearer parts are laid a little higher, so that they cover the ones behind them.
 */
export const UNDER = `float H=sea.x+dot(W.xz-O.xz,sea.yz), D=(H-W.y); vD=D; vec3 E=W; E.y=H-max(D,0.)*.74; vec3 r=E-cameraPosition; float cy=max(.15,cameraPosition.y-H); vec3 S=D>0.?cameraPosition+r*(cy/(cy+max(D,0.)*.74)):W; vW=S; S-=normalize(r)*(.26-.04*min(D,4.)); gl_Position=projectionMatrix*viewMatrix*vec4(S,1.);`;

type Beast = { p: V; v: V; h: number; pitch: number; roll: number; turn: number; size: number; seed: number; phase: number; amp: number; curl: number; air: boolean; leap: number; next: number; blow: number; cycle: number; wet: number; H: number; sx: number; sz: number; nose: boolean; tail: boolean; owed: number; here: boolean; big: number; lane: number; side: number };
export type Water = { splash: (t: number, x: number, y: number, z: number, vx: number, vz: number, k: number) => void; puff: (t: number, x: number, y: number, z: number, vx: number, vz: number, k: number) => void; drip: (t: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) => void; foam: (x: number, z: number, r: number, k: number) => void; ring?: (x: number, z: number, wide: number) => void; say?: (what: string, loud: number) => void };

/** Where each of them likes to be. In a wide picture the ship keeps to one side, and most of the pod takes the open water on the other: metres from the lens, and how far across, 0 to 1. Those with an `f` ride her bow, in her own metres. */
const WIDE: { d?: number; x?: number; f?: number; r?: number }[] = [{ d: 27, x: 0.34 }, { d: 36, x: 0.6 }, { f: 25, r: 8 }, { d: 45, x: 0.36 }, { d: 31, x: 0.74 }, { f: 21, r: -8.5 }, { d: 57, x: 0.55 }];
const TALL: typeof WIDE = [{ d: 88, x: 0.66 }, { d: 101, x: -0.6 }, { d: 113, x: 0.42 }, { d: 76, x: 0.8 }, { f: 30, r: -7.5 }];
/** A round of a bay, for when she lies at anchor: its middle, how wide each way, how far turned, how many go round, how fast. */
export type Bay = { x: number; z: number; rx: number; rz: number; turn: number; n: number; v: number };
const O = new THREE.Object3D(), A = new V3(), F = new V3();

/** Dolphins. Each keeps its own place beside a ship, breathes when it needs to, and leaves the water when it feels like it. All of them are one draw, and the light of them under water another. */
export class Pod {
  g = new THREE.Group(); private all: Beast[] = []; private body?: THREE.InstancedMesh; private glow?: THREE.InstancedMesh; private pose!: THREE.InstancedBufferAttribute; private sea!: THREE.InstancedBufferAttribute; private n: number; private lively = 0;
  constructor(private low: boolean) { this.n = low ? 4 : 7; this.g.visible = false; }

  async load() {
    const src = (await model("dolphin")).getObjectByProperty("type", "Mesh") as THREE.Mesh, g = src.geometry.clone(), n = this.n, R = rng(77); src.updateWorldMatrix(true, false);
    for (const [k, move] of [["position", true], ["normal", false]] as const) { const a = g.getAttribute(k), f = new Float32Array(a.count * 3), v = new V3(); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); (move ? v.applyMatrix4(src.matrixWorld) : v.transformDirection(src.matrixWorld)).toArray(f, i * 3); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); } // small whole numbers in the file, metres here
    const at = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute("pose", (this.pose = at())); g.setAttribute("sea", (this.sea = at()));
    const m = (src.material as THREE.MeshStandardMaterial).clone(); m.userData = { w: 1, rim: 0.8 }; m.metalness = 0; m.metalnessMap = null; m.aoMap = null; m.vertexColors = false; m.envMapIntensity = 1.5; if (m.map) m.map.anisotropy = 8;
    weather(m, (s) => {
      s.uniforms.uLive = NIGHT.uLive; s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 pose,sea; varying float vWet; varying vec3 vSea;\n${BEND}`).replace("#include <beginnormal_vertex>", "vec3 bp=position, objectNormal=normal; bend(bp,objectNormal,pose); vWet=sea.w; { vec3 o=instanceMatrix[3].xyz; vSea=vec3(sea.x-dot(o.xz,sea.yz),sea.yz); }").replace("#include <begin_vertex>", "vec3 transformed=bp;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vWet; varying vec3 vSea; uniform float uLive;")
        .replace("#include <opaque_fragment>", `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz); float f=fbm(vec2((vAirPos.x+vAirPos.z)*2.6,vAirPos.y*1.3+uTime*2.2)), run=smoothstep(.46,.70,f)*vWet; outgoingLight+=run*(sky(vec3(0.,1.,0.),7.)*.16+uSunCol*.02*max(0.,dot(nw,uSunDir))+${LIVE}*(.05+.10*smoothstep(.4,-.6,nw.y)));
          vec3 V=normalize(cameraPosition-vAirPos), R_=reflect(-V,nw); float g=1.-max(0.,dot(nw,V)); outgoingLight+=uSunCol*(.045*pow(g,2.5)*smoothstep(-.3,.6,nw.y)+.34*pow(max(0.,dot(R_,uSunDir)),26.)); outgoingLight+=${LIVE}*.22*exp(-14.*abs(vAirPos.y-vSea.x-dot(vAirPos.xz,vSea.yz))); } // silver along the wet edge of it, wherever the moon is\n#include <opaque_fragment>`); // water still sheeting off it, with a little of the sea's own light in it
    }, "pod");
    const mesh = (this.body = new THREE.InstancedMesh(g, m, n)); mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const lit = new THREE.ShaderMaterial({ transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, ...NIGHT },
      vertexShader: `attribute vec4 pose,sea; varying float vD,vE; varying vec3 vN,vW,vL; ${BEND} void main(){ vec3 p=position,n=normal; bend(p,n,pose); mat4 M=modelMatrix*instanceMatrix; vec3 W=(M*vec4(p,1.)).xyz, O=M[3].xyz; vN=normalize(mat3(M)*n); vL=position; vE=pose.w; ${UNDER} }`,
      fragmentShader: `varying float vD,vE; varying vec3 vN,vW,vL; uniform float uTime,uLive; uniform vec3 uSunCol; ${NOISE}${SKY}${FOG} void main(){ if(vD<.0) discard; vec3 V=normalize(cameraPosition-vW), n=normalize(vN), up=sky(vec3(0.,1.,0.),7.); float e=1.-abs(dot(n,V)), s=smoothstep(.38,.74,fbm(vL.xz*vec2(5.,2.2)+vec2(0.,uTime*2.6)));
        vec3 c=vec3(.10,.125,.15)*(up*.8+uSunCol*.05)*(.35+.65*max(n.y,0.))*(1.+1.6*smoothstep(-.02,-.14,vL.y)); c+=${LIVE}*(.035+.42*e*e+.22*smoothstep(.75,1.12,vL.z)+.12*smoothstep(-.8,-1.4,vL.z))*(.35+1.1*s)*mix(1.,2.7,smoothstep(8.,38.,distance(vW,cameraPosition))); // a skin of light, brightest where the water is pushed aside; and from far off it is all there is to see
        c*=exp(-vD*vec3(1.6,.80,.70)); float a=.88*exp(-vD*.75)*smoothstep(0.,.05,vD), air=airDepth(cameraPosition,vW); gl_FragColor=vec4(mix(c*smoothstep(0.,.05,vD),airColor(-V)*a,air),a); }` });
    const under = (this.glow = new THREE.InstancedMesh(g, lit, n)); under.instanceMatrix.setUsage(THREE.DynamicDrawUsage); under.frustumCulled = false; under.renderOrder = 5.4; this.g.add(mesh, under);
    this.all = Array.from({ length: n }, (_, i) => ({ p: new V3(0, -9, 0), v: new V3(), h: 0, pitch: 0, roll: 0, turn: 0, size: [1.12, 1.24, 1.05, 1.3, 1.0, 1.16, 1.2][i], seed: R() * 40, phase: R() * 6, amp: 0.1, curl: 0, air: false, leap: 0, next: 0, blow: 0, cycle: R(), wet: 0, H: 0, sx: 0, sz: 0, nose: false, tail: false, owed: 0, here: false, big: 1, lane: i, side: 1 }));
  }
 
  /** Where this one would like to be, in the world. */
  private home(b: Beast, t: number, ship: Ship, cam: THREE.PerspectiveCamera, out: V, bay?: Bay) {
    if (bay) { const a = (t * bay.v * 2) / (bay.rx + bay.rz) - b.lane * 0.30 - 0.05 * Math.sin(t * 0.3 + b.seed), k = 1 + 0.10 * Math.sin(b.seed * 5 + t * 0.12), x = Math.cos(a) * bay.rx * k, z = Math.sin(a) * bay.rz * k, c = Math.cos(bay.turn), e = Math.sin(bay.turn); out.set(bay.x + x * c + z * e, 0, bay.z - x * e + z * c); return; }
    const tall = cam.aspect < 1, w = (tall ? TALL : WIDE)[b.lane % (tall ? TALL : WIDE).length], p = ship.root.position, slow = 1 - smooth(ship.speed, 3, 9), s = b.seed; cam.getWorldDirection(F).setY(0).normalize();
    if (w.f !== undefined) { const f = w.f + 3.2 * Math.sin(t * 0.21 + s), r = w.r! + Math.sign(w.r!) * 1.6 * Math.sin(t * 0.33 + s * 2); out.set(p.x + ship.fx * f - ship.fz * r, 0, p.z + ship.fz * f + ship.fx * r); }
    else { const c = cam.position, hx = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect, sx = (p.x - c.x) * -F.z + (p.z - c.z) * F.x, side = tall ? 1 : sx > 2 ? -1 : 1, d = w.d! + 5 * Math.sin(t * 0.17 + s), x = side * w.x! * hx * d + (2.2 + 4 * slow) * Math.sin(t * (0.23 + 0.12 * slow) + s * 3); out.set(c.x + F.x * d - F.z * x, 0, c.z + F.z * d + F.x * x); }
    if (slow > 0) { const a = t * 0.34 + s; out.x += Math.cos(a) * 7 * slow; out.z += Math.sin(a) * 7 * slow; } // when she hardly moves, they go round
    this.clear(b, out, ship, 9, true);
  }
  /** Never closer to her side than this; and whoever is beside her stays on the side it came up on. */
  private clear(b: Beast, q: V, ship: Ship, room: number, to: boolean) {
    const p = ship.root.position, dx = q.x - p.x, dz = q.z - p.z, f = dx * ship.fx + dz * ship.fz, r = dx * -ship.fz + dz * ship.fx, w = room * (1 - smooth(Math.abs(f), 19, 28));
    if (!to) { if (Math.abs(f) > 28) b.side = Math.sign(r) || 1; else if (r * b.side < w) { const k = b.side * w - r; q.x += -ship.fz * k; q.z += ship.fx * k; } return; }
    const bx = b.p.x - p.x, bz = b.p.z - p.z, bf = bx * ship.fx + bz * ship.fz; if (Math.abs(bf) < 28 && r * b.side < 0) { const g = 34 * (bf < -10 ? -1 : 1), o = b.side * 10; q.x = p.x + ship.fx * g - ship.fz * o; q.z = p.z + ship.fz * g + ship.fx * o; } // round her bow or her stern, never under her
    else if (Math.abs(r) < w) { const k = b.side * w - r; q.x += -ship.fz * k; q.z += ship.fx * k; }
  }

  /** `want` is whether there is any reason for them to be here. */
  update(t: number, dt: number, want: boolean, ship: Ship, waves: Waves, cam: THREE.PerspectiveCamera, calm: boolean, W: Water, bay?: Bay) {
    if (!this.body || !this.glow) return; let any = false; const fast = !bay && ship.speed > 29, N = bay ? Math.min(this.n, bay.n) : this.n; this.lively = damp(this.lively, want && !fast ? 1 : 0, 0.4, dt);
    for (let i = 0; i < this.n; i++) {
      const b = this.all[i], s = b.seed; if (i >= N) { b.here = false; this.hide(i); continue; } let bx = ship.fx * ship.speed, bz = ship.fz * ship.speed; if (bay) { this.home(b, t + 0.25, ship, cam, A, bay); bx = A.x; bz = A.z; this.home(b, t, ship, cam, A, bay); bx = (bx - A.x) * 4; bz = (bz - A.z) * 4; }
      if (!b.here) { if (!want || fast || this.lively < 0.12 + i * 0.09) { this.hide(i); continue; } // up out of the deep, a little behind where it means to be
        b.p.set(1e5, 0, 1e5); this.home(b, t, ship, cam, A, bay); b.p.copy(A); { const p = ship.root.position; b.side = Math.sign((A.x - p.x) * -ship.fz + (A.z - p.z) * ship.fx) || 1; } if (!bay) { b.p.x -= ship.fx * 6; b.p.z -= ship.fz * 6; } if (waves.ground(b.p.x, b.p.z) > -4.5) { this.hide(i); continue; } b.p.y = -4.5; b.v.set(bx, 1.2, bz); b.h = Math.atan2(b.v.x, b.v.z); b.here = true; b.air = false; b.next = t + 2 + i * 2.3; b.leap = 0; b.pitch = 0.2; b.nose = b.tail = false; b.cycle = 0.55; }
      any = true; const gone = !want || fast;
      this.home(b, t, ship, cam, A, bay); const shoal = !bay && waves.ground(b.p.x + b.v.x * 1.2, b.p.z + b.v.z * 1.2) > -3.4; if (shoal) { const p = ship.root.position, r = Math.sign((b.p.x - p.x) * -ship.fz + (b.p.z - p.z) * ship.fx) || 1; A.set(p.x - ship.fz * r * 9, 0, p.z + ship.fx * r * 9); }
      const dx = A.x - b.p.x, dz = A.z - b.p.z, l = Math.hypot(dx, dz) || 1, rel = Math.min(5.5, l * 0.42), vx = bx + (dx / l) * rel, vz = bz + (dz / l) * rel, sp = Math.hypot(vx, vz), cap = Math.min(1, 29 / Math.max(sp, 1e-3));
      if (!b.air) { b.v.x = damp(b.v.x, vx * cap * (gone ? 0.7 : 1), 1.3, dt); b.v.z = damp(b.v.z, vz * cap * (gone ? 0.7 : 1), 1.3, dt); }
      b.p.x += b.v.x * dt; b.p.z += b.v.z * dt; this.clear(b, b.p, ship, 6.6, false); const vh = Math.hypot(b.v.x, b.v.z), h = Math.atan2(b.v.x, b.v.z), fx = Math.sin(b.h), fz = Math.cos(b.h);
      if (vh > 0.8) { const o = Math.atan2(Math.sin(h - b.h), Math.cos(h - b.h)), q = b.h; b.h += o * (1 - Math.exp(-3 * dt)); b.turn = damp(b.turn, clamp((b.h - q) / Math.max(dt, 1e-3), -1.2, 1.2), 4, dt); }
      // the water over it, and how that lies
      const n = NOSE * b.size, e = TAIL * b.size, H0 = waves.height(b.p.x, b.p.z, t), Hf = waves.height(b.p.x + fx * n, b.p.z + fz * n, t), Ht = waves.height(b.p.x - fx * e, b.p.z - fz * e, t); b.H = H0; const sl = clamp((Hf - Ht) / (n + e), -0.3, 0.3); b.sx = fx * sl; b.sz = fz * sl;
      // breathing: up to the surface and under again; the back rolls over like the rim of a wheel
      const deep = gone ? 6 : 1; b.cycle += dt / ((calm ? 5.4 : 3.9) + 1.3 * Math.sin(s * 7)); if (b.cycle > 1) { b.cycle -= 1; b.blow = 0; } const c = b.cycle, up = Math.exp(-(((c - 0.5) / 0.115) ** 2));
      if (!b.air && b.leap <= 0) {
        const y = b.H - (gone ? 5.5 : 0.85 + 0.25 * Math.sin(t * 0.4 + s)) * (1 - up * (gone ? 0 : 1)) - (gone ? 0 : 0.20 * b.size - 0.10), was = b.p.y; b.p.y = damp(b.p.y, y, 7 / deep, dt); b.v.y = clamp((b.p.y - was) / Math.max(dt, 1e-3), -5, 5);
        if (b.blow === 0 && c > 0.47 && b.p.y > b.H - 0.32 * b.size) { b.blow = 1; const k = 0.86 * b.size; W.puff(t, b.p.x + fx * k, b.H + 0.12, b.p.z + fz * k, b.v.x, b.v.z, b.size); W.say?.("blow", 0.5); }
        if (gone && b.p.y < b.H - 4.2) { b.here = false; this.hide(i); continue; }
        // now and then, out altogether; and one of them leaving the water often brings another with it
        if (!gone && !shoal && t > b.next && c > 0.62 && c < 0.8) { b.leap = 0.001; b.big = (calm ? 0.72 : 0.82 + 0.36 * Math.abs(Math.sin(t * 7.7 + s))) * (this.low ? 1.12 : 1); b.next = t + (calm ? 40 : 9) + (calm ? 24 : 12) * Math.abs(Math.sin(t * 3.1 + s)); const o = this.all[(i + 1 + Math.floor(t * 3) % 3) % this.n]; if (o !== b && o.here && !o.air && o.leap <= 0 && o.next > t + 0.5 && Math.sin(t * 5.3) > (calm ? 2 : -0.25)) o.next = Math.min(o.next, t + 0.25); }
      } else {
        // a run at it from below, then nothing holds it but its own weight, until the water takes it back
        const v0 = 6.7 * b.big; if (!b.air) { b.leap += dt; b.v.y = damp(b.v.y, v0, 7, dt); if (b.p.y > b.H - 0.05) { b.air = true; } } else { b.v.y -= 9.81 * dt; if (b.v.y < 0 && b.p.y < b.H - 0.25) { b.v.y *= Math.exp(-3.4 * dt); b.leap += dt; if (b.p.y < b.H - 1.0 || b.v.y > -0.8) { b.air = false; b.leap = 0; b.cycle = 0.72; b.blow = 1; } } }
        b.p.y += b.v.y * dt;
      }
      const flying = b.air && b.p.y > b.H, aim = clamp(Math.atan2(b.v.y, Math.max(vh, 4)) * (b.air || b.leap > 0 ? 1.25 : 1), -1.1, 1.1); b.pitch = damp(b.pitch, aim, b.air || b.leap > 0 ? 9 : 5, dt); const fall = clamp(-b.v.y / 5, -1, 1);
      b.curl = damp(b.curl, flying ? 0.20 + 0.26 * fall : up > 0.2 ? 0.2 * up : 0, 6, dt); b.roll = damp(b.roll, clamp(-b.turn * 0.5, -0.5, 0.5) + (flying ? 0.22 * Math.sin(s * 9) * smooth(b.p.y - b.H, 0, 1.5) : 0.10 * Math.sin(t * 0.7 + s)), 3, dt);
      b.amp = damp(b.amp, flying ? 0.05 : 0.10 + 0.012 * vh + (b.leap > 0 ? 0.08 : 0), 5, dt); b.phase += dt * (flying ? 5 : (calm ? 6 : 8) + vh * 0.25); b.wet = damp(b.wet, flying || b.p.y > b.H - 0.1 ? 0.15 : 1, flying ? 0.9 : 8, dt);
      // what it does to the water
      const cp = Math.cos(b.pitch), sn = Math.sin(b.pitch), ny = b.p.y + sn * n - 0.18 * b.curl * n, ty = b.p.y - sn * e - 0.25 * b.curl * e, X = b.p.x + fx * cp * n, Z = b.p.z + fz * cp * n, x = b.p.x - fx * cp * e, z = b.p.z - fz * cp * e, nose = ny > Hf, tail = ty > Ht;
      if (b.air || b.leap > 0) { if (nose !== b.nose) { if (nose) W.splash(t, X, Hf, Z, b.v.x * 0.5, b.v.z * 0.5, 0.42 * b.size); else { W.splash(t, X, Hf, Z, b.v.x * 0.42, b.v.z * 0.42, 1.05 * b.size * b.big); if (bay) W.ring?.(X, Z, 0.7 * b.size); W.say?.("splash", 0.7); } } if (tail !== b.tail) { W.splash(t, x, Ht, z, b.v.x * 0.45, b.v.z * 0.45, (tail ? 0.55 : 0.7) * b.size); }
        if (flying) { b.owed += dt * 46 * b.wet; while (b.owed > 1) { b.owed -= 1; const q = Math.abs(Math.sin(t * 91.7 + b.owed * 37 + i) * 4375.85) % 1, l = n - (n + e) * q; W.drip(t, b.p.x + fx * cp * l, b.p.y + sn * l - 0.24 * b.size * (1 - q * 0.6), b.p.z + fz * cp * l, b.v.x * 0.86, b.v.y * 0.5, b.v.z * 0.86); } } }
      b.nose = nose; b.tail = tail; const under = b.H - b.p.y; if (!gone && under < 1.5 && under > -0.35) W.foam(b.p.x - fx * 0.7, b.p.z - fz * 0.7, 0.44 * b.size, clamp(0.30 - 0.14 * under + 0.42 * up, 0.08, 0.7) * (0.62 + 0.38 * Math.sin(b.phase))); if (b.air && !flying) W.foam(X, Z, 0.62 * b.size, 0.6);
      O.position.copy(b.p); O.rotation.set(-b.pitch, b.h, b.roll, "YXZ"); O.scale.setScalar(b.size); O.updateMatrix(); this.glow.setMatrixAt(i, O.matrix); if (b.p.y < b.H - 0.75 * b.size && ny < Hf - 0.3 && ty < Ht - 0.3) { O.scale.setScalar(1e-4); O.updateMatrix(); } this.body.setMatrixAt(i, O.matrix); /* wholly under, only the light of it is drawn */ this.pose.setXYZW(i, b.curl, clamp(b.turn * 0.22, -0.25, 0.25), b.phase, b.amp / b.size); this.sea.setXYZW(i, b.H, b.sx, b.sz, b.wet);
    }
    this.g.visible = any; if (any) this.body.instanceMatrix.needsUpdate = this.glow.instanceMatrix.needsUpdate = this.pose.needsUpdate = this.sea.needsUpdate = true;
  }
  private hide(i: number) { O.position.set(0, -900, 0); O.rotation.set(0, 0, 0); O.scale.setScalar(1e-4); O.updateMatrix(); this.body!.setMatrixAt(i, O.matrix); this.glow!.setMatrixAt(i, O.matrix); }
  end() { for (const b of this.all) b.here = false; this.g.visible = false; this.lively = 0; }
}
