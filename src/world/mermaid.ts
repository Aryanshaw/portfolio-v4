import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model } from "./assets";
import { LIVE, NIGHT, UNDER, type Water } from "./pod";
import { FOG, NOISE, SKY, U, clamp, damp, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

type V = THREE.Vector3; const V3 = THREE.Vector3, Quat = THREE.Quaternion;
/** From the neck down, one behind the other: these lie along the road her neck has taken. The rest hang from them. */
const LINE = ["neck", "chest", "spine", "hips", "t0", "t1", "t2", "t3", "t4", "t5", "t6", "t7"] as const, LIMBS = ["head", "clavL", "armL", "foreL", "handL", "clavR", "armR", "foreR", "handR", "flukeL", "flukeR"] as const;
const FROM: Record<string, string> = { head: "neck", clavL: "chest", armL: "clavL", foreL: "armL", handL: "foreL", clavR: "chest", armR: "clavR", foreR: "armR", handR: "foreR", flukeL: "t7", flukeR: "t7" };
/** Arms, as turns about her own left, up and front; the right one is the left one in a glass. */
type Arms = [number, number, number][]; // clavicle, upper arm, forearm, hand
const TRAIL: Arms = [[0, 0, 0], [0.24, 0, -0.26], [-0.10, 0, -0.16], [0.1, 0, 0]], SCULL: Arms = [[0, 0, 0.03], [-0.16, 0, 0.34], [-0.34, 0.10, 0.06], [0.16, 0, 0.10]], OVER: Arms = [[0, 0, 0.35], [-2.25, 0, 0.05], [-0.30, 0, -0.10], [0.15, 0, 0]], REACH: Arms = [[0, 0, 0.12], [-1.5, 0, 0.1], [-0.35, 0, -0.1], [0.1, 0, 0]];
const SIDES = [{ m: 1, n: ["clavL", "armL", "foreL", "handL"], f: "flukeL" }, { m: -1, n: ["clavR", "armR", "foreR", "handR"], f: "flukeR" }];
const K = 200, A = new V3(), B = new V3(), X = new V3(), Y = new V3(), Z = new V3(), M = new THREE.Matrix4(), Q = new Quat(), Q2 = new Quat(), E = new THREE.Euler();

/** Scales that begin one by one at the collarbone and shoulder, and are everywhere below. `r` is where a point is when she stands straight, in metres. Gives how far along the scale, how far across, which one it is, how much of it there is; and the slope of it. */
const SCALES = `uniform mat4 uRest; varying vec3 vR;
  vec4 scaly(vec3 r,out vec2 slope,out vec2 co){ float d=.95-r.y, wide=d>0.?mix(.165,.036,clamp((d-.25)/1.45,0.,1.)):.15; co.x=atan(r.x,(r.z-.01)*1.35)*7.0; co.y=d>.25?.25/.0225*1.+(1.-exp(-(d-.25)*1.06))/1.06/.0225:d/.0225; // smaller towards the tail, as she narrows
    float k=floor(co.y), u1=co.x+.5*mod(k-1.,2.), u0=co.x+.5*mod(k,2.), a1=fract(u1)-.5, a0=fract(u0)-.5, t1=co.y-k+1., lim=1.02+.52*(1.-3.6*a1*a1), id; vec2 q; if(t1<lim){ q=vec2(a1,t1/lim); id=h12(vec2(floor(u1),k-1.)); slope=vec2(-2.4*a1,.9-1.6*smoothstep(.75,1.,q.y)); } else { q=vec2(a0,(co.y-k)/1.54); id=h12(vec2(floor(u0),k)); slope=vec2(-2.4*a0,.9); }
    float ax=abs(r.x), arm=smoothstep(-.010,.010,ax-(.126+max(0.,1.30-r.y)*.30)), on=mix(smoothstep(1.385,1.315,r.y+.14*max(0.,.05-ax)-.05*max(0.,ax-.07)),smoothstep(1.07,1.34,r.y),arm); return vec4(q,id,step(id*.94+.03,on)); }`;

/** Everything about how she is lit. One picture holds her face, hair and fins; the scales are worked out where they are seen. */
function dress(m: THREE.MeshStandardMaterial, rest: THREE.Matrix4, sea: { value: THREE.Vector4 }, wet: { value: number }) {
  m.userData = { w: 1, rim: 0.7 }; m.metalness = 0; m.side = THREE.DoubleSide; m.alphaTest = 0.4; m.vertexColors = true; m.envMapIntensity = 1.35; m.roughness = 0.42; if (m.map) m.map.anisotropy = 8;
  weather(m, (s) => {
    s.uniforms.uRest = { value: rest }; s.uniforms.uSea = sea; s.uniforms.uWet = wet; s.uniforms.uLive = NIGHT.uLive;
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime; uniform vec4 uSea; uniform mat4 uRest; varying vec3 vR; varying float vHang;`).replace("#include <skinning_vertex>", `#include <skinning_vertex>\n${SWAY}\nvR=(uRest*vec4(position,1.)).xyz; vHang=color.a;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHang; uniform float uWet,uLive; uniform vec4 uSea;").replace("void main() {", `${SCALES}\nvoid main() {`)
      .replace("#include <color_fragment>", `diffuseColor.rgb*=vColor.rgb; bool leaf=vMapUv.x>.5&&vMapUv.y>.5, hair=vMapUv.x>.5&&vMapUv.y<=.5, eye=vMapUv.x<.125&&vMapUv.y>.70&&vMapUv.y<.825; vec2 slope,co; vec4 sc=vec4(0.); float near_=0.;
        if(!leaf&&!hair&&!eye){ sc=scaly(vR,slope,co); float px=max(length(vec2(dFdx(co.y),dFdy(co.y))),1e-4); near_=smoothstep(1.1,.35,px); sc.w=mix(smoothstep(1.385,1.315,vR.y)*(1.-smoothstep(.13,.17,abs(vR.x)-max(0.,1.30-vR.y)*.30)),sc.w,smoothstep(1.6,.6,px));
          float pale=smoothstep(-.02,.09,vR.z)*smoothstep(-.9,.8,vR.y), edge=smoothstep(.80,.97,sc.y); vec3 c=mix(vec3(.030,.052,.062),vec3(.155,.185,.185),pale*.8+.20*sc.z); c*=.72+.5*sc.z; c=mix(c,vec3(.33,.37,.36),edge*.55*near_*(.4+.6*sc.z)); c*=mix(1.,.55+.6*smoothstep(0.,.35,sc.y),near_); diffuseColor.rgb=mix(diffuseColor.rgb,c,sc.w); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=leaf?.38:hair?.34:eye?.06:mix(.46,.27+.14*sc.z,sc.w);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\nif(sc.w>.0&&near_>0.){ vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition), r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1); vec2 hx=vec2(dFdx(co.x),dFdy(co.x)), hy=vec2(dFdx(co.y),dFdy(co.y)); if(abs(hx.x)+abs(hx.y)<2.){ vec2 h=(slope.x*hx+slope.y*hy)*.0052*near_*sc.w; normal=normalize(abs(det)*normal-sign(det)*(h.x*r1+h.y*r2)); } }`)
      .replace("#include <opaque_fragment>", `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz), V=normalize(cameraPosition-vAirPos), up=sky(vec3(0.,1.,0.),7.);
        if(leaf) outgoingLight+=diffuseColor.rgb*(uSunCol*(max(0.,-dot(nw,uSunDir))*.42+.16*pow(max(0.,-dot(V,uSunDir)),4.))+up*.35); // the moon comes through them
        else if(eye) outgoingLight+=diffuseColor.rgb*up*.9+vec3(.42,.55,.60)*.10*pow(max(0.,dot(normal,normalize(vViewPosition))),10.); // something sent back out of the eye
        else if(hair){ outgoingLight*=.16+min(diffuseColor.g*9.,.9); vec3 T=normalize(cross(nw,cross(vec3(0.,1.,0.),nw)+1e-4)); float a=dot(T,normalize(uSunDir+V)); outgoingLight+=uSunCol*.045*pow(max(0.,1.-a*a),30.)*max(0.,dot(nw,uSunDir)+.35)*(.1+diffuseColor.g*14.); }
        else { float f=1.-max(0.,dot(nw,V)); outgoingLight+=sc.w*mix(vec3(.04,.30,.34),vec3(.34,.22,.46),fract(sc.z*3.+f))*up*(.18+1.1*f*f)*.55; } // the colours that lie in a scale
        if(!leaf&&!hair&&!eye) outgoingLight+=(1.-sc.w)*diffuseColor.rgb*(up*.30+uSunCol*.05*pow(1.-max(0.,dot(nw,V)),2.)); outgoingLight*=1.+.75*smoothstep(8.,36.,distance(cameraPosition,vAirPos)); // far off she would be lost against the sea
        float run=smoothstep(.50,.74,fbm(vec2((vAirPos.x+vAirPos.z)*5.,vAirPos.y*1.6+uTime*1.5)))*uWet; outgoingLight+=run*(up*.35+${LIVE}*.05); outgoingLight+=${LIVE}*.22*exp(-13.*abs(vAirPos.y-uSea.x-dot(vAirPos.xz,uSea.yz))); }\n#include <opaque_fragment>`);
  }, "mermaid"); m.needsUpdate = true;
}
/** Hair and fins go on moving when the bone they hang from has stopped: heavy in the air, and loose in the water, where they also want to rise. */
const SWAY = `{ float a=color.a; vec3 w=transformed; float under=smoothstep(.10,-.25,w.y-uSea.x-dot(w.xz,uSea.yz)); transformed+=a*mix(.045,.17,under)*vec3(sin(uTime*1.9+w.x*5.+w.y*3.1),.5*sin(uTime*1.5+w.x*4.+w.z*4.),cos(uTime*1.6+w.z*5.+w.y*2.7)); }`;

/** How far out from her middle the first one swims, in metres. */
const HULL = 17;
type State = "gone" | "glide" | "ride" | "sink" | "rise" | "gaze" | "dive";
class Mermaid {
  g = new THREE.Group(); state: State = "gone"; T = 0; next = 0; /** Where her neck is. */ p = new V3(); v = new V3(); h = 0; seed: number; look = new V3();
  private bones = new Map<string, THREE.Object3D>(); private at = new Map<string, V>(); private along: number[] = []; private road = new Float32Array(K * 3); private n = 0; private pos = LINE.map(() => new V3()); private qs = LINE.map(() => new Quat()); private hs = LINE.map(() => 0); private world = new Map<string, THREE.Quaternion>(); private phase = 0; private amp = 0.1; private scull = 0; private over = 0; private yaw = 0; private nod = 0; bob = 0; private rear = 0; rode = false; private owed = 0; private fl = 0; private was = [false, false]; H = 0; private sea = { value: new THREE.Vector4() }; private under = { value: new V3() }; private wet = { value: 1 }; private skin!: THREE.Mesh;
  private size: number; private rate: number;
  constructor(src: THREE.Group, i: number) {
    this.seed = i * 2.7 + 1; this.phase = i * 2.1; this.size = [1.08, 1.0][i % 2]; this.rate = [1, 1.17][i % 2]; const b = clone(src) as THREE.Group; let mesh!: THREE.SkinnedMesh; b.traverse((o) => { this.bones.set(o.name, o); if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
    for (const n of [...LINE, ...LIMBS]) { this.at.set(n, this.bones.get(n)!.position.clone()); this.world.set(n, new Quat()); } const N = this.at.get("neck")!; for (const n of LINE) this.along.push(this.at.get(n)!.distanceTo(N) * this.size); this.along.forEach((_, j) => { if (j) this.along[j] = this.along[j - 1] + this.at.get(LINE[j])!.distanceTo(this.at.get(LINE[j - 1])!) * this.size; });
    const j0 = mesh.skeleton.bones[0], rest = new THREE.Matrix4().makeTranslation(j0.position.x, j0.position.y, j0.position.z).multiply(mesh.skeleton.boneInverses[0]).multiply(mesh.bindMatrix); // the file keeps her in small whole numbers; this turns them back to metres
    const m = (mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone()); dress(m, rest, this.sea, this.wet); mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.layers.disable(1); this.skin = mesh;
    const lit = new THREE.ShaderMaterial({ transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, ...NIGHT, uRest: { value: rest }, uSea: this.sea, O: this.under, map: { value: m.map } },
      vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nattribute vec4 color; uniform float uTime; uniform vec4 uSea; uniform vec3 O; uniform mat4 uRest; varying float vD,vA; varying vec3 vN,vW,vR; varying vec2 vU; void main(){ vU=uv; vA=color.a; vR=(uRest*vec4(position,1.)).xyz; vec3 objectNormal=normal; vec3 transformed=position;\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>\n${SWAY} vec3 W=(modelMatrix*vec4(transformed,1.)).xyz; vec3 sea=uSea.xyz; vN=normalize(objectNormal); ${UNDER.replace("sea.x+dot(W.xz-O.xz,sea.yz)", "sea.x+dot(W.xz,sea.yz)")} }`,
      fragmentShader: `varying float vD,vA; varying vec3 vN,vW; varying vec2 vU; uniform sampler2D map; uniform float uTime,uLive; uniform vec3 uSunCol; ${NOISE}${SKY}${FOG}${SCALES} void main(){ if(vD<0.) discard; vec4 t=texture2D(map,vU); if(t.a<.35) discard; bool leaf=vU.x>.5&&vU.y>.5, hair=vU.x>.5&&vU.y<=.5; vec2 sl,co; vec4 sc=scaly(vR,sl,co); if(leaf||hair) sc.w=0.; vec3 V=normalize(cameraPosition-vW), n=normalize(vN)*(gl_FrontFacing?1.:-1.), up=sky(vec3(0.,1.,0.),7.); float e=1.-abs(dot(n,V)), s=smoothstep(.40,.74,fbm(vR.xy*vec2(9.,3.)+vec2(0.,uTime*1.4)));
        vec3 c=hair?t.rgb*vec3(.5):leaf?t.rgb*1.5:mix(t.rgb*.75,vec3(.075,.11,.12)*(.5+.9*sc.z),sc.w); c*=(up*.85+uSunCol*.06)*(.35+.65*max(n.y,0.)); c+=${LIVE}*(hair?.05*s:leaf?.05+.22*t.g*(.3+s):(.02+.40*e*e)*(.35+1.0*s))*mix(1.,2.6,smoothstep(7.,34.,distance(vW,cameraPosition))); c*=exp(-vD*vec3(1.5,.75,.62));
        float a=(leaf?.6:.92)*exp(-vD*.62)*smoothstep(0.,.05,vD), air=airDepth(cameraPosition,vW); gl_FragColor=vec4(mix(c*smoothstep(0.,.05,vD),airColor(-V)*a,air),a); }` });
    lit.side = THREE.DoubleSide; const low = new THREE.SkinnedMesh(mesh.geometry, lit); low.bind(mesh.skeleton, mesh.bindMatrix); low.frustumCulled = false; low.renderOrder = 5.4; mesh.parent!.add(low); low.matrixAutoUpdate = mesh.matrixAutoUpdate; low.position.copy(mesh.position); low.quaternion.copy(mesh.quaternion); low.scale.copy(mesh.scale);
    this.g.add(b); this.g.visible = false;
  }
  /** Lays the road behind her as if she had always been going this way, and puts her at the end of it. */
  place(x: number, y: number, z: number, h: number, up: boolean) { this.p.set(x, y, z); this.h = h; this.n = K; for (let i = 0; i < K; i++) { const l = (K - 1 - i) * 0.05; this.road[i * 3] = x - (up ? 0 : Math.sin(h) * l); this.road[i * 3 + 1] = y - (up ? l : 0); this.road[i * 3 + 2] = z - (up ? 0 : Math.cos(h) * l); } this.hs.fill(h); this.was[0] = this.was[1] = false; }
  /** Takes the rise and fall of the water into the road itself, before she leaves by it. */
  settle() { for (let i = 0; i < this.n; i++) this.road[i * 3 + 1] += this.bob; this.p.y += this.bob; this.bob = 0; }
  side = 1;
  /** Moves all of her, and the road she is on. */
  nudge(x: number, z: number) { for (let i = 0; i < this.n; i++) { this.road[i * 3] += x; this.road[i * 3 + 2] += z; } this.p.x += x; this.p.z += z; }
  /** Makes for a depth of y under water that stands at H. */
  deep(H: number, y: number, k: number) { this.v.y = clamp((H + y - this.p.y) * k, -2.6, 3); }
  to(s: State) { this.state = s; this.T = 0; }
  /** Where her neck goes next: `turn` is which way she heads, `v` how fast. */
  move(dt: number) { this.p.addScaledVector(this.v, dt); const R = this.road, i = (this.n - 2) * 3, d = Math.hypot(this.p.x - R[i], this.p.y - R[i + 1], this.p.z - R[i + 2]); if (d > 0.04) { if (this.n === K) R.copyWithin(0, 3); else this.n++; } const j = (this.n - 1) * 3; R[j] = this.p.x; R[j + 1] = this.p.y; R[j + 2] = this.p.z; }

  /** Lays her along the road, gives her tail its beat, her arms their work, and turns her head. */
  pose(t: number, dt: number, waves: Waves, W: Water, calm: boolean) {
    const R = this.road, s = this.state, up = s === "gaze" || s === "rise" || s === "sink", vh = this.v.length(); this.g.visible = true;
    this.rear = damp(this.rear, s === "ride" ? 1 : 0, s === "ride" ? 1.6 : 2.4, dt); this.amp = damp(this.amp, s === "glide" ? 0.115 : s === "ride" ? 0.085 : s === "dive" ? 0.05 : 0.045, 2, dt); this.phase += dt * (s === "glide" || s === "ride" ? 5.6 + vh * 0.12 : s === "dive" ? 4.4 : 2.1) * (calm ? 0.7 : 1) * this.rate; this.scull = damp(this.scull, up ? 1 : 0, s === "dive" ? 5 : 1.8, dt); this.over = damp(this.over, s === "dive" ? 1 : 0, s === "dive" ? 4.5 : 1.5, dt); const E1 = 1 - Math.exp(-5 * dt);
    for (let j = 0; j < LINE.length; j++) { const o = Math.atan2(Math.sin(this.h - this.hs[j]), Math.cos(this.h - this.hs[j])); this.hs[j] += o * (1 - Math.exp((-4.5 * dt) / (1 + j * 0.45))); }
    // her line, joint by joint, back along the road; when she rides with her head and shoulders up, the rest of her hangs lower the further back it is
    for (let j = 0, i = this.n - 1, run = 0; j < LINE.length; j++) { const want = this.along[j]; for (;;) { const a = i * 3, b = a - 3, l = i > 0 ? Math.hypot(R[a] - R[b], R[a + 1] - R[b + 1], R[a + 2] - R[b + 2]) : 1e9; if (run + l < want && i > 1) { run += l; i--; continue; } const f = l > 1e-5 ? Math.min(1, (want - run) / l) : 0; this.pos[j].set(R[a] + (R[b] - R[a]) * f, R[a + 1] + (R[b + 1] - R[a + 1]) * f + this.bob - this.rear * 0.95 * smooth(want, 0.02, 1.15), R[a + 2] + (R[b + 2] - R[a + 2]) * f); break; } }
    for (let j = 1; j < LINE.length; j++) { const e = smooth(this.along[j], 0.2, 2) ** 1.3, k = Math.sin(this.phase - this.along[j] * 2.5) * this.amp * 2.6 * e + (up ? -0.24 * e * e : 0), h = this.hs[j]; Y.copy(this.pos[j - 1]).sub(this.pos[j]).normalize(); X.set(Math.cos(h), 0, -Math.sin(h)); Z.crossVectors(X, Y).normalize(); this.pos[j].addScaledVector(Z, k); if (up) this.pos[j].addScaledVector(X, 0.10 * e * Math.sin(t * 0.6 + this.seed)); }
    for (let j = 0; j < LINE.length; j++) { const a = this.pos[Math.max(0, j - 1)], b = this.pos[Math.min(LINE.length - 1, j + 1)], h = this.hs[j]; Y.copy(a).sub(b).normalize(); X.set(Math.cos(h), 0, -Math.sin(h)); Z.crossVectors(X, Y).normalize(); X.crossVectors(Y, Z); this.qs[j].setFromRotationMatrix(M.makeBasis(X, Y, Z)); this.set(LINE[j], this.pos[j], this.qs[j]); }
    // the head: slowly, and never further than a neck will go
    A.copy(this.look).sub(this.pos[0]).applyQuaternion(Q.copy(this.qs[1]).invert()).normalize(); const free = s === "glide" ? 0.15 : s === "dive" ? 0.2 : 1, yaw = clamp(Math.atan2(A.x, A.z), -1.35, 1.35) * free, nod = s === "glide" ? 0.95 : s === "ride" ? clamp(Math.asin(clamp(A.y, -1, 1)), 0.2, 1.05) : s === "dive" ? -0.25 : clamp(Math.asin(clamp(A.y, -1, 1)), -0.35, 0.6); this.yaw = damp(this.yaw, yaw, s === "dive" ? 4 : 1.3, dt); this.nod = damp(this.nod, nod, s === "dive" ? 4 : 1.6, dt);
    const nk = this.world.get("neck")!; nk.copy(this.qs[0]).slerp(this.qs[1], 0.5).multiply(Q.setFromEuler(E.set(-this.nod * 0.4, this.yaw * 0.42, 0, "YXZ"))); this.set("neck", this.pos[0], nk); this.limb("head", -this.nod * 0.6, this.yaw * 0.58, -this.yaw * 0.10 + 0.05 * Math.sin(t * 0.5 + this.seed));
    for (const { m, n: names } of SIDES) for (let k = 0; k < 4; k++) { const n = names[k], a = ((s === "glide" || s === "ride") && m * Math.sin(this.seed) > 0.3 && Math.sin(t * 0.5 + this.seed) > 0.2 ? REACH : TRAIL)[k], b = SCULL[k], c = OVER[k], w = this.scull, v = this.over, q = t * 1.25 + this.seed + m * 0.5, stir = w * (k === 1 ? 0.10 : k === 2 ? 0.13 : k ? 0.16 : 0.02); const x = a[0] + (b[0] - a[0]) * w + stir * Math.sin(q - k * 0.7), y = a[1] + (b[1] - a[1]) * w, z = a[2] + (b[2] - a[2]) * w + stir * 0.8 * Math.cos(q - k * 0.7); this.limb(n, x + (c[0] - x) * v, (y + (c[1] - y) * v) * m, (z + (c[2] - z) * v) * m); }
    { const w = Math.cos(this.phase - 2.4 * 2.5) * this.amp * 4; this.fl += (w - this.fl) * E1; for (const { m, f } of SIDES) this.limb(f, -this.fl + (s === "dive" ? 0.35 : 0), 0, m * 0.06 * Math.sin(this.phase)); }
    // the water where she is, how it lies, and what she does to it
    const o = this.pos[1], h0 = (this.H = waves.height(o.x, o.z, t)), hx = waves.height(o.x + 1.2, o.z, t), hz = waves.height(o.x, o.z + 1.2, t), sx = (hx - h0) / 1.2, sz = (hz - h0) / 1.2; this.sea.value.set(h0 - o.x * sx - o.z * sz, sx, sz, 0); this.wet.value = damp(this.wet.value, this.pos[0].y > h0 + 0.1 ? 0.12 : 1, this.pos[0].y > h0 + 0.1 ? 0.35 : 9, dt);
    for (let j = 1; j < LINE.length; j++) { const a = this.pos[j - 1].y - h0, b = this.pos[j].y - h0; if (a * b < 0) { const c = this.pos[j]; W.foam(c.x, c.z, s === "dive" || s === "ride" ? 0.62 : 0.85, s === "dive" ? 0.7 : s === "ride" ? 0.75 : 0.5); if (s === "ride" && !calm && Math.sin(t * 9 + this.seed) > 0.4) { const e = t * 47; W.drip(t, c.x + this.v.x * 0.03, h0 + 0.05, c.z + this.v.z * 0.03, this.v.x * 0.8 + 1.4 * Math.cos(e), 1.4, this.v.z * 0.8 + 1.4 * Math.sin(e)); } if (s === "dive" || s === "rise") { this.owed += dt * 26; while (this.owed > 1) { this.owed -= 1; const e = t * 71 + j; W.drip(t, c.x + 0.2 * Math.cos(e), h0 + 0.05, c.z + 0.2 * Math.sin(e), 0.7 * Math.cos(e), 0.9 + 0.8 * Math.sin(e * 3) ** 2, 0.7 * Math.sin(e)); } } } }
    if (this.wet.value > 0.2 && this.pos[0].y > h0) { this.owed += dt * 22 * this.wet.value; while (this.owed > 1) { this.owed -= 1; const e = t * 53.7; W.drip(t, this.pos[1].x + 0.2 * Math.cos(e), this.pos[1].y + 0.12 * Math.sin(e * 3), this.pos[1].z + 0.2 * Math.sin(e), 0, -0.2, 0); } }
    const tail = this.pos[LINE.length - 1], out = tail.y > h0 - 0.05; if (out !== this.was[0] && s === "dive") { if (!out) { W.splash(t, tail.x, h0, tail.z, 0, 0, 0.55); W.ring?.(tail.x, tail.z, 0.7); W.say?.("splash", 0.4); } } this.was[0] = out; const nose = this.pos[0].y > h0; if (nose !== this.was[1]) { if (!nose) W.splash(t, this.pos[0].x, h0, this.pos[0].z, 0, 0, 0.5); else W.ring?.(this.pos[0].x, this.pos[0].z, 0.6); } this.was[1] = nose;
    this.under.value.copy(o); { let y = -99; for (const q of this.pos) y = Math.max(y, q.y); this.skin.visible = y > h0 - 0.5; } // wholly under, only the light of her is drawn
  }
  private set(n: string, p: V, q: THREE.Quaternion) { const b = this.bones.get(n)!; b.position.copy(p); b.quaternion.copy(q); b.scale.setScalar(this.size); if (this.world.get(n) !== q) this.world.get(n)!.copy(q); }
  private limb(n: string, x: number, y: number, z: number) { const u = FROM[n], q = this.world.get(u)!, b = this.bones.get(n)!; B.copy(this.at.get(n)!).sub(this.at.get(u)!).multiplyScalar(this.size).applyQuaternion(q).add(this.bones.get(u)!.position); b.position.copy(B); this.world.get(n)!.copy(q).multiply(Q2.setFromEuler(E.set(x, y, z, "YXZ"))); b.quaternion.copy(this.world.get(n)!); b.scale.setScalar(this.size); }
  /** How far her neck is above the water. */ get out() { return this.p.y + this.bob - this.H; }
}

/** Two or three women of the sea. They pass her under water, wait ahead of her in the dark, watch her go by, and leave. */
export class Mermaids {
  g = new THREE.Group(); /** One of them who is to be seen just now. */ seen: V | null = null; private all: Mermaid[] = []; private turnOf = 0; /** For looking at them from nearby: they do as they were doing, whoever comes close. */ posed = false;
  constructor(private low: boolean) {}
  async load() { const src = await model("mermaid"); this.all = Array.from({ length: this.low ? 1 : 2 }, (_, i) => new Mermaid(src, i)); for (const m of this.all) this.g.add(m.g); }
  get cast() { return this.all.map((m) => m.g); }
  /** The first of them, the first time, comes up ahead and lets the ship go by behind her, and the lens goes down to her for it. Where she is, while it lasts. */ star: V | null = null; private bold = true;
  end() { this.star = null; for (const m of this.all) { m.state = "gone"; m.g.visible = false; m.next = 0; } this.seen = null; }

  update(t: number, dt: number, want: boolean, ship: Ship, waves: Waves, cam: THREE.PerspectiveCamera, calm: boolean, W: Water, bay?: { at: [number, number][]; look: V }) {
    if (bay) return this.keep(t, dt, waves, calm, W, bay, want); this.seen = this.star = null; const p = ship.root.position, tall = cam.aspect < 1, F = cam.getWorldDirection(X.set(0, 0, 0)).setY(0).normalize(), fx = F.x, fz = F.z, c = cam.position, sd = tall ? 1 : (p.x - c.x) * -fz + (p.z - c.z) * fx > 2 ? -1 : 1;
    for (let i = 0; i < this.all.length; i++) {
      const m = this.all[i];
      m.T += dt; const T = m.T, s = ship.speed, lane = sd * (tall ? 11 : 5.2 + 4.5 * i), ahead = (tall ? 128 : 62) + (4.2 + i) * s;
      if (m.state === "gone") {
        m.g.visible = false; if (!want || s > 21) continue; if (m.next === 0) m.next = t + (this.bold && !i ? 4 : 7) + 13 * i; if (t < m.next) continue; const d = tall ? 60 : this.bold && !i ? 78 : 17, x = c.x + fx * d - fz * lane, z = c.z + fz * d + fx * lane; if (waves.ground(x + fx * 60, z + fz * 60) > -6 || waves.ground(x, z) > -6) { m.next = t + 3; continue; }
        m.place(x, -3.2, z, Math.atan2(ship.fx, ship.fz), false); m.v.set(ship.fx * s, 1.5, ship.fz * s); m.side = Math.sign((x - p.x) * -ship.fz + (z - p.z) * ship.fx) || 1; m.rode = false; m.to("glide"); if (i === this.turnOf) W.say?.("song", 0.5); this.turnOf = (this.turnOf + 1) % this.all.length; continue;
      }
      const dx = m.p.x - c.x, dz = m.p.z - c.z, d = this.posed ? 99 : dx * fx + dz * fz, x = this.posed ? lane : dx * -fz + dz * fx, hx = m.p.x - p.x, hz = m.p.z - p.z, f_ = hx * ship.fx + hz * ship.fz, r_ = hx * -ship.fz + hz * ship.fx, H = waves.height(m.p.x, m.p.z, t);
      if (m.state === "glide") { // past her, a little under the surface, and now and then a shoulder out of it
        const lead = this.bold && !i && !tall && !this.posed, over = clamp(4.5 + s * 0.3, 3, 9), e = lead ? 0 : clamp((lane - x) * 0.5, -2.5, 2.5), g = lead ? clamp((m.side * HULL - r_) * 0.6, -3, 3) : 0, vx = ship.fx * (s + over) - fz * e - ship.fz * g, vz = ship.fz * (s + over) + fx * e + ship.fx * g; m.v.x = damp(m.v.x, vx, 1.4, dt); m.v.z = damp(m.v.z, vz, 1.4, dt); m.deep(H, -0.42 + 0.34 * Math.sin(T * 2.6 + m.seed), 4); m.h = Math.atan2(m.v.x, m.v.z); m.bob = damp(m.bob, 0, 3, dt); m.look.copy(m.p).add(m.v);
        W.foam(m.p.x - Math.sin(m.h) * 1.4, m.p.z - Math.cos(m.h) * 1.4, 0.5, 0.26 + 0.12 * Math.sin(T * 6)); if (lead && want) { if (f_ > 40 + 3.1 * s) m.to("sink"); } else if (!m.rode && want && d > (tall ? 90 : 17) + 4 * i && s < 19 && !this.posed) { m.rode = true; m.to("ride"); } else if (d > ahead || !want || T > 24 || waves.ground(m.p.x + m.v.x * 2, m.p.z + m.v.z * 2) > -5) m.to("sink");
      } else if (m.state === "ride") { // beside her for a while, head and shoulders out, looking up at the lit windows
        const e = clamp((lane - x) * 0.5, -2, 2), g = this.posed ? 0 : clamp(((tall ? 90 : 18) + 4 * i + 1.5 * Math.sin(T * 0.7) - d) * 0.5, -3, 3), vx = ship.fx * (s + g) - fz * e, vz = ship.fz * (s + g) + fx * e; m.v.x = damp(m.v.x, vx, 1.8, dt); m.v.z = damp(m.v.z, vz, 1.8, dt); m.deep(H, 0.27 + 0.07 * Math.sin(T * 1.9 + m.seed), 4); m.h = Math.atan2(m.v.x, m.v.z); m.bob = damp(m.bob, 0, 3, dt); m.look.set(p.x - ship.fx * 6, 7, p.z - ship.fz * 6);
        if (T > (calm ? 14 : 12) + 2 * i || !want || s > 20 || waves.ground(m.p.x + m.v.x * 2, m.p.z + m.v.z * 2) > -5) m.to("glide");
      } else if (m.state === "sink") { // down out of sight, to come up straight
        const k = Math.exp(-1.5 * dt); m.v.x *= k; m.v.z *= k; m.deep(H, -3.0, 1.9); if (T > 1.0 && m.p.y < H - 2.2) { if (!want) { m.state = "gone"; m.next = 0; continue; } m.to("rise"); }
      } else if (m.state === "rise") { m.v.x = damp(m.v.x, 0, 3, dt); m.v.z = damp(m.v.z, 0, 3, dt); const o = H + 0.30 - m.p.y; m.v.y = damp(m.v.y, clamp(o * 1.7, 0.1, 2.1), 3.5, dt); this.face(m, ship, dt); if (o < 0.06) { m.v.set(0, 0, 0); m.to("gaze"); } }
      else if (m.state === "gaze") { const lead = this.bold && !i && !tall && !this.posed; if (lead && f_ < 26 + 3.4 * s) this.star = m.p; m.v.set(0, 0, 0); this.face(m, ship, dt); m.bob = damp(m.bob, H + 0.30 + 0.035 * Math.sin(t * 1.1 + m.seed) - m.p.y, 2.6, dt); if (lead) { if (f_ < -20 - 1.2 * s || T > 34 || !want) { this.bold = false; m.settle(); m.to("dive"); } } else if ((f_ > -12 && f_ < 34 && Math.abs(r_) < 12) || d < (tall ? 56 : 18) + 5 * i + 1.7 * s || T > 26 || !want) { m.settle(); m.to("dive"); } }
      else if (m.state === "dive") { // forward and over, and the rest of her follows by the same road
        const v = 1.45 + 1.25 * smooth(T, 0.2, 1.2), a = Math.PI / 2 - (Math.PI / 2 + 1.35) * smooth(T, 0, 0.98); m.bob = damp(m.bob, -0.5, 2.6, dt); m.v.set(Math.sin(m.h) * Math.cos(a) * v, Math.sin(a) * v, Math.cos(m.h) * Math.cos(a) * v); m.look.copy(m.p).add(m.v); if (m.p.y < H - 4.4) { m.state = "gone"; m.g.visible = false; m.next = t + (calm ? 22 : 12) + 9 * Math.abs(Math.sin(t)); continue; } }
      if (Math.abs(f_) > 30) m.side = Math.sign(r_) || 1; else { const w = 8.5 * (1 - smooth(Math.abs(f_), 20, 30)), k = m.side * w - r_; if (r_ * m.side < w) m.nudge(-ship.fz * k, ship.fx * k); } // the ship's own wash carries her aside, however hard the helm is over
      m.move(dt); m.pose(t, dt, waves, W, calm); if ((m.state === "ride" || m.state === "gaze") && d > 0 && d < (tall ? 100 : 58)) this.seen = m.p;
    }
  }
  /** While she lies at anchor: one of them, alone, out in the harbour. She watches whoever sits on the pier, and when she has seen enough she goes, and comes up somewhere else. */
  private keep(t: number, dt: number, waves: Waves, calm: boolean, W: Water, bay: { at: [number, number][]; look: V }, want: boolean) {
    const m = this.all[0]; m.T += dt; for (let i = 1; i < this.all.length; i++) this.all[i].g.visible = false; if (m.state === "gone") { m.g.visible = false; if (!want) return; if (m.next === 0) { m.next = t; this.turnOf = 0; } if (t < m.next) return; const [x, z] = bay.at[this.turnOf++ % bay.at.length], first = m.next === t; m.H = waves.height(x, z, t); m.place(x, first ? m.H + 0.3 : -3.2, z, Math.atan2(bay.look.x - x, bay.look.z - z), true); m.v.set(0, 0, 0); m.bob = 0; m.to(first ? "gaze" : "rise"); }
    const H = waves.height(m.p.x, m.p.z, t); m.look.copy(bay.look);
    if (m.state === "rise") { const o = H + 0.30 - m.p.y; m.v.set(0, damp(m.v.y, clamp(o * 1.2, 0.1, 0.9), 2.5, dt), 0); if (o < 0.06) { m.v.set(0, 0, 0); m.to("gaze"); } }
    else if (m.state === "gaze") { m.v.set(0, 0, 0); m.bob = damp(m.bob, H + 0.30 + 0.03 * Math.sin(t * 0.9) - m.p.y, 2.6, dt); if (m.T > (calm ? 90 : 38) || !want) { m.h += 0.9; m.settle(); m.to("dive"); W.say?.("song", 0.25); } }
    else { const v = 1.3 + 1.1 * smooth(m.T, 0.2, 1.4), a = Math.PI / 2 - (Math.PI / 2 + 1.35) * smooth(m.T, 0, 1.1); m.bob = damp(m.bob, -0.5, 2.4, dt); m.v.set(Math.sin(m.h) * Math.cos(a) * v, Math.sin(a) * v, Math.cos(m.h) * Math.cos(a) * v); if (m.p.y < H - 4.2) { m.state = "gone"; m.g.visible = false; m.next = t + 16; return; } }
    m.move(dt); m.pose(t, dt, waves, W, calm); this.seen = m.state === "gaze" ? m.p : null;
  }
  /** Turns to her as she comes, and follows her; and, at the last, looks at whoever is watching. */
  private face(m: Mermaid, ship: Ship, dt: number) { const p = ship.root.position, w = Math.atan2(p.x + ship.fx * 6 - m.p.x, p.z + ship.fz * 6 - m.p.z), o = Math.atan2(Math.sin(w - m.h), Math.cos(w - m.h)); m.h += clamp(o * 0.8, -0.55, 0.55) * dt; m.look.set(p.x, 8, p.z); }
}
