import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model } from "./assets";
import { FOG, NOISE, SKY, THRU, U, clamp, damp, smooth, weather } from "./shared";
import { Flame } from "./lights";
import { isle } from "./layout";

const V = THREE.Vector3, UP = new V(0, 1, 0), SIZE = 1.3, N = 720, TAU = Math.PI * 2;
/** Its beat, in the island's metres: low across the front of the mountain, climbing round the right, over the crater's shoulder and down again. */
const ROAD = [[-98, 50, 60], [-68, 37, 114], [-12, 33, 133], [48, 38, 114], [92, 56, 52], [90, 84, -30], [44, 108, -88], [-22, 116, -92], [-62, 110, -44], [-88, 84, 8]].map((p) => new V(p[0], p[1], p[2]));
const SPEED = 21;
const lava = { value: new THREE.Color(0, 0, 0) }, heat = { value: 0 }, puff = { value: 0 }, /** Metres to one unit of the packed mesh. */ unit = { value: 1 };

/** Light thrown up from the lava, embers behind the throat, and wings thin enough to see the fire through. */
function dress(m: THREE.MeshStandardMaterial) {
  const web = m.name === "web"; if (m.userData.dressed) return web; m.userData.dressed = 1; const horn = m.name === "horn"; m.metalness = 0; m.userData.wet = 0; m.userData.rim = web ? 0.35 : 0.62; m.side = web ? THREE.DoubleSide : THREE.FrontSide; if (m.map) m.map.anisotropy = 8;
  if (web) { m.transparent = false; m.depthWrite = true; m.alphaTest = 0.45; m.roughness = 0.6; } else if (!horn) { m.aoMapIntensity = 1; m.normalScale.multiplyScalar(1.15); }
  weather(m, (s) => {
    s.uniforms.uLava = lava; s.uniforms.uHeat = heat; s.uniforms.uPuff = puff; s.uniforms.uUnit = unit;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uLava; uniform float uHeat;" + (web ? "float thin;" : horn ? "varying vec2 vK;" : ""));
    if (horn) {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vK;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvK=uv;");
      s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nfloat eye=step(5.,vK.x); if(eye<.5){ float a=vn(vec2(vK.x*46.,vK.y*5.)), b=fbm(vec2(vK.x*9.,vK.y*26.)); diffuseColor.rgb*=(.55+.5*a)*(.55+.95*b); roughnessFactor=.42+.4*a; } else roughnessFactor=.07;")
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=eye*diffuseColor.rgb*diffuseColor.rgb*(1.6+3.*uHeat);");
    }
    if (web) {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float _flow; uniform float uTime,uPuff,uUnit;").replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec3 m=position*uUnit; float w=sin(uTime*7.3+m.x*2.1+m.y*.7-m.z*2.6)*.5+sin(uTime*11.9+m.x*3.7-m.z*4.4)*.28; transformed.y+=_flow*(uPuff+w*.055)/uUnit; } // air held under the skin, and shivering at its hem`);
      s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", "{ vec4 wn=texture2D(normalMap,vNormalMapUv); vec2 q=(wn.xy*2.-1.)*normalScale; thin=wn.b; normal=normalize(tbn*vec3(q,sqrt(max(.05,1.-dot(q,q))))); }");
    }
    s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz); float down=pow(clamp(.5-.5*nw.y,0.,1.),1.6);
        outgoingLight+=diffuseColor.rgb*uLava*down${web || horn ? "" : "*ambientOcclusion"};
        ${web ? `${THRU} float th=thin*thin; outgoingLight+=vec3(1.,.36,.15)*th*uLava*.085*pow(clamp(.5+.5*nw.y,0.,1.),3.); outgoingLight+=vec3(.95,.42,.26)*th*(sky(vec3(0.,1.,0.),7.)*max(0.,-nw.y)*.16+uSunCol*thru*max(0.,-dot(nw,uSunDir))*.16);` : ""}
        ${!web && !horn ? `float em=texture2D(metalnessMap,vMetalnessMapUv).b; outgoingLight+=em*em*uHeat*(vec3(7.,1.25,.12)+vec3(3.,1.5,.5)*em*uHeat);` : ""} }
      #include <opaque_fragment>`);
  }, "drake" + m.name); m.needsUpdate = true; return web;
}

/** What it breathes. Each tongue remembers where the mouth was and which way it faced when it left. */
class Breath {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private i = 0; private owed = 0; private last = new V(); private on = false; private p = new V(); private v = new V();
  constructor(private n: number) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute("position", q.getAttribute("position"));
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute("a", this.a); g.setAttribute("b", this.b); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U },
      vertexShader: `attribute vec4 a,b; uniform float uTime; varying vec2 q; varying float age,sd,spark; varying vec3 vP;
        void main(){ float t=uTime-a.w; sd=b.w; spark=step(sd,.2); float s2=fract(sd*57.31), life=spark>.5?1.6+1.6*s2:2.6+1.8*s2; age=t/life; q=position.xy; vP=a.xyz; if(t<0.||age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float k=spark>.5?1.1:1.75, reach=(1.-exp(-k*t))/k; vec3 w=vec3(sin(sd*91.+t*3.1),sin(sd*53.+t*2.3),cos(sd*77.+t*2.7)); vP=a.xyz+b.xyz*reach+w*(spark>.5?1.6:.75)*min(t,1.6)*.9; vP.y+=spark>.5?1.2*t-1.5*t*t:1.1*t*t*(1.-.16*t);
          vec4 c=viewMatrix*vec4(vP,1.); vec3 vel=b.xyz*exp(-k*t); vec2 d=(viewMatrix*vec4(vel,0.)).xy; float sp=length(d); d=sp>.01?d/sp:vec2(0.,1.); float size, st;
          if(spark>.5){ size=.10+.13*s2; st=1.+min(7.,sp*.22); } else { size=mix(.6,3.0,1.-exp(-t*2.4))*(.75+.5*s2)+t*1.15; st=1.+min(1.6,sp*.055); }
          float an=(sd*6.28+t*(s2-.5)*1.7)*(1.-min(1.,sp*.07)); vec2 r=mat2(cos(an),sin(an),-sin(an),cos(an))*q; c.xy+=(d*r.y*st+vec2(d.y,-d.x)*r.x)*size; gl_Position=projectionMatrix*c; }`,
      fragmentShader: `varying vec2 q; varying float age,sd,spark; varying vec3 vP; uniform float uTime; uniform vec3 uSunCol; ${NOISE}${SKY}${FOG}
        void main(){ float d=length(q)*2.; if(d>1.) discard; if(spark>.5){ float s=smoothstep(1.,.1,d); gl_FragColor=vec4(vec3(9.,2.6,.35)*s*(1.-age)*(1.-age)*(.6+.4*sin(sd*300.+uTime*21.)),0.); return; }
          float n=fbm(q*2.3+sd*31.+vec2(0.,-uTime*.55))*.62+fbm(q*6.7+sd*17.-uTime*.35)*.38, f=age*3.4, body=smoothstep(1.,.12,d+(.52-n)*(1.5+1.3*min(f,1.)))*smoothstep(1.,.72,d);
          float hot=clamp(1.08-f*.92+(n-.5)*2.1-d*.40,0.,1.), fl=body*smoothstep(0.,.42,hot)*(1.-smoothstep(.75,1.15,f)); vec3 fc=mix(vec3(.95,.065,.008),vec3(3.1,.62,.055),smoothstep(.14,.66,hot)); fc=mix(fc,vec3(5.6,2.7,.75),smoothstep(.72,1.,hot));
          float sm=body*smoothstep(.45,1.25,f)*pow(1.-age,1.35)*.40; vec3 sc=vec3(.10,.092,.09)*(sky(vec3(0.,1.,0.),7.)*(1.3+1.8*n)+uSunCol*.10)+vec3(1.3,.22,.03)*(1.-smoothstep(.7,1.7,f))*n; sc=applyAir(sc,cameraPosition,vP);
          gl_FragColor=vec4(fc*fl*.62+sc*sm,clamp(sm+fl*.55,0.,1.)); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.layers.enable(1); this.mesh.visible = false;
  }
  update(t: number, dt: number, power: number, from: THREE.Vector3, dir: THREE.Vector3, drift: THREE.Vector3) {
    if (power > 0.02) { if (!this.on) this.last.copy(from); this.owed += dt * this.n * 0.36 * power; const k = Math.floor(this.owed); this.owed -= k;
      for (let j = 0; j < k; j++) { const i = this.i++ % this.n, h = (x: number) => { const s = Math.sin(this.i * 12.9898 + x * 78.233) * 43758.5453; return s - Math.floor(s); }, f = (j + h(1)) / k; this.p.copy(this.last).lerp(from, f); this.v.set(h(2) - 0.5, h(3) - 0.5, h(4) - 0.5).multiplyScalar(0.17).add(dir).multiplyScalar(54 * (0.72 + 0.45 * h(5)) * (0.55 + 0.45 * power)).add(drift); this.a.setXYZW(i, this.p.x, this.p.y, this.p.z, t - dt * (1 - f)); this.b.setXYZW(i, this.v.x, this.v.y, this.v.z, h(6)); }
      this.a.needsUpdate = this.b.needsUpdate = k > 0 || this.a.version > 0; this.mesh.visible = true; this.until = t + 4.6; }
    this.on = power > 0.02; this.last.copy(from); if (t > this.until || t < this.until - 9) this.mesh.visible = false;
  }
  private until = -9;
}

const Q = new THREE.Quaternion(), R = new THREE.Quaternion(), A = new V(), B = new V(), C = new V();
/** The drake that keeps the forge: how it flies, looks, and loses its temper. */
class Drake {
  /** Belongs to the forge, but keeps the world's own metres. */
  home = new THREE.Group(); /** Turns and tilts with the body. */ g = new THREE.Group(); private root: THREE.Object3D | null = null; private view = new THREE.Frustum(); private pv = new THREE.Matrix4(); private ball = new THREE.Sphere(); private bone = new Map<string, THREE.Object3D>(); private mixer!: THREE.AnimationMixer; private act = new Map<string, THREE.AnimationAction>();
  private at = new Float32Array(N * 3); private yaw = new Float32Array(N); private turn = new Float32Array(N); private climb = new Float32Array(N); private loop = 1;
  private breath: Breath; private glow = new Flame(0xff6a22, 0, 80, 1.6); private f0 = -99; private angry = 0; private hover = 0; private under = false; private stare = 0; private seen = 0;
  constructor(low = typeof location !== "undefined" && (/q=low/.test(location.search) || matchMedia("(pointer: coarse)").matches)) { this.breath = new Breath(low ? 60 : 100); }
  /** Walks the road once and writes down where it bends, smooth enough that nothing ever jerks. */
  private chart() {
    const c = new THREE.CatmullRomCurve3(ROAD, true, "centripetal"); c.arcLengthDivisions = 900; this.loop = c.getLength() / SPEED; let p = c.getSpacedPoints(N).slice(0, N);
    for (let k = 0; k < 3; k++) { const r = 15; const s = p.slice(-r).concat(p, p.slice(0, r)), w = new V(); for (let j = 0; j < 2 * r; j++) w.add(s[j]); p = p.map((_, i) => { w.add(s[i + 2 * r]); const o = w.clone().divideScalar(2 * r + 1); w.sub(s[i]); return o; }); }
    for (let i = 0; i < N; i++) { const a = p[(i + N - 1) % N], b = p[(i + 1) % N], d = b.clone().sub(a); p[i].toArray(this.at, i * 3); this.yaw[i] = Math.atan2(d.x, d.z); this.climb[i] = d.y / d.length(); }
    for (let i = 0; i < N; i++) { const r = 6, d = this.yaw[(i + r) % N] - this.yaw[(i + N - r) % N]; this.turn[i] = Math.atan2(Math.sin(d), Math.cos(d)) / ((2 * r * this.loop) / N); }
  }
  private read(X: Float32Array, u: number, k = 1, o = 0, wrap = false) { const f = (((u % 1) + 1) % 1) * N, i = Math.floor(f) % N, j = (i + 1) % N, a = X[i * k + o]; let d = X[j * k + o] - a; if (wrap) d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * (f - Math.floor(f)); }

  /** Called by the forge while it is being built, so nothing of this is fetched before then. */
  async load() {
    if (this.root) return this.home; const f = isle("forge"); this.home.position.set(-f.x, 0, -f.z); this.chart();     const src = await model("drake"), body = clone(src); body.scale.setScalar(SIZE); this.root = body; this.g.add(body); this.g.rotation.order = "YXZ";
    body.traverse((o) => { this.bone.set(o.name, o); const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.layers.enable(1); const w = dress(m.material as THREE.MeshStandardMaterial); if (w) unit.value = m.skeleton.boneInverses[0].getMaxScaleOnAxis(); } });
    this.mixer = new THREE.AnimationMixer(body); for (const a of src.animations) { const x = this.mixer.clipAction(a.name === "fire" ? THREE.AnimationUtils.makeClipAdditive(a.clone(), 0) : a); x.play(); x.setEffectiveWeight(0); this.act.set(a.name, x); }
    this.home.add(this.g, this.breath.mesh, this.glow); return this.home;
  }

  /** Is it under this ray? Capsules from nose to tail and out along the arms. A stare annoys it; a click annoys it at once. */
  over(ray: THREE.Ray, press = false) {
    this.under = false; if (!this.root || !this.g.visible) return false; const d = ray.origin.distanceTo(this.g.position), slack = d * 0.006;
    for (const [a, b, r] of [["jaw", "neck3", 1.1], ["neck3", "chest", 1.4], ["chest", "tail1", 2.1], ["tail1", "tail4", 1.1], ["tail4", "tail7", 0.7], ["armL", "handL", 1.2], ["armR", "handR", 1.2], ["handL", "f1bL", 1.6], ["handR", "f1bR", 1.6]] as const) { const x = this.bone.get(a), y = this.bone.get(b); if (x && y && ray.distanceSqToSegment(A.setFromMatrixPosition(x.matrixWorld), B.setFromMatrixPosition(y.matrixWorld)) < (r + slack) ** 2) { this.under = true; break; } }
    if (this.under) this.stare = 0.5; if (this.under && press) { this.hover = 1.5; this.angry = 1; } return this.under;
  }

  /** Turns a bone about a line in the world. */
  private swing(b: THREE.Object3D | undefined, q: THREE.Quaternion) { if (!b?.parent) return; b.parent.updateWorldMatrix(true, false); b.parent.matrixWorld.decompose(A, R, B); const p = R.clone(); b.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p)); }

  update(t: number, dt: number, cam: THREE.PerspectiveCamera, calm: boolean) {
    const f = isle("forge"), g = this.g; g.visible = !!this.root && Math.hypot(cam.position.x - f.x, cam.position.z - f.z) < 900; if (!g.visible || !this.root) { this.breath.mesh.visible = false; this.glow.intensity = 0; return; }
    const u = t / this.loop + 0.06, bend = this.read(this.turn, u), rise = this.read(this.climb, u), roll = clamp(Math.atan((bend * SPEED) / 9.8) * 0.82, -0.85, 0.85); // leans as hard as the turn asks
    g.position.set(f.x + this.read(this.at, u, 3, 0), this.read(this.at, u, 3, 1), f.z + this.read(this.at, u, 3, 2)); g.rotation.set(-Math.asin(rise) * 0.75, this.read(this.yaw, u, 1, 0, true), -roll);
    // works its way up, rides the air down
    const pull = calm ? 0 : smooth(rise + 0.09 * Math.sin(t * 0.37) + 0.05 * Math.sin(t * 0.83 + 1), -0.045, 0.075), lean = smooth(Math.abs(bend), 0.10, 0.34) * (bend > 0 ? 1 : 0);
    const set = (n: string, w: number, time: number) => { const a = this.act.get(n); if (a) { a.setEffectiveWeight(w); a.time = time % a.getClip().duration; } }; set("flap", pull, t * 0.94); set("glide", (1 - pull) * (1 - lean), calm ? 0 : t); set("bank", (1 - pull) * lean, calm ? 0 : t); puff.value = 0.10 + 0.20 * pull * Math.sin((t * 0.94 * TAU) / 2.75 - 0.2);
    // its temper: once in a while of its own accord as it crosses the front, and whenever it is stared at
    this.stare -= dt; if (this.stare > 0) this.hover = Math.min(1.5, this.hover + dt); else this.hover = Math.max(0, this.hover - dt * 2); if (this.hover > 0.45) this.angry = 1; else this.angry = damp(this.angry, 0, 0.35, dt);
    const k = u - Math.floor(u); if (!calm && t - this.f0 > 9 && ((this.hover > 0.45 && this.angry > 0.9) || (k > 0.085 && k < 0.1))) { this.f0 = t; this.hover = 0; }
    const e = t - this.f0, fire = e >= 0 && e < 5, blow = fire ? smooth(e, 1.18, 1.5) * (1 - smooth(e, 3.3, 4.1)) : 0; set("fire", fire ? 1 : 0, fire ? Math.min(e, 4.99) : 0); heat.value = fire ? smooth(e, 0.15, 1.1) * (1 - smooth(e, 3.0, 4.8)) : 0;
    cam.updateMatrixWorld(); this.view.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const inSight = this.view.intersectsSphere(this.ball.set(g.position, 30)); if (!inSight && !blow) { this.breath.update(t, dt, 0, C, B, A); this.glow.intensity = 0; return; } // nobody is looking: no need to move a muscle
    this.mixer.update(0); g.updateMatrixWorld(true);
    // the tail comes late to every turn
    for (let i = 2; i <= 7; i++) { const w = this.read(this.turn, u - (i * 0.16) / this.loop) - bend * 0.35; this.swing(this.bone.get("tail" + i), Q.setFromAxisAngle(UP, -w * 0.13)); }
    // and the head goes first: to the next bend, or to whoever is looking
    const head = this.bone.get("head")!; head.updateWorldMatrix(true, false); C.setFromMatrixPosition(head.matrixWorld); const near = 1 - smooth(C.distanceTo(cam.position), 70, 190), front = B.set(0, 1, 0).transformDirection(head.matrixWorld).clone(), to = cam.position.clone().sub(C).normalize(), face = clamp(front.dot(to) * 0.7 + 0.75, 0, 1);
    this.seen = damp(this.seen, calm ? 0 : Math.max(this.angry, near * 0.55 * smooth(Math.sin(t * 0.31 + 0.8), -0.2, 0.5)) * face, 1.5, dt); if (this.seen > 0.01) { const ang = Math.min(front.angleTo(to), 1.25) * this.seen, axis = front.clone().cross(to).normalize(); if (axis.lengthSq() > 0.5) for (const [n, w] of [["neck2", 0.14], ["neck3", 0.18], ["neck4", 0.22], ["neck5", 0.22], ["head", 0.24]] as const) this.swing(this.bone.get(n), Q.setFromAxisAngle(axis, ang * w)); }
    g.updateMatrixWorld(true);
    // fire
    const dir = B.set(0, 1, 0).transformDirection(head.matrixWorld).clone(); C.setFromMatrixPosition(head.matrixWorld); const mouth = C.clone().addScaledVector(dir, 2.35 * SIZE).addScaledVector(UP, -0.42 * SIZE); const y = this.read(this.yaw, u, 1, 0, true);
    this.breath.update(t, dt, blow, mouth, dir, A.set(Math.sin(y), rise, Math.cos(y)).multiplyScalar(SPEED)); this.glow.position.copy(mouth).addScaledVector(dir, 9); this.glow.intensity = blow * 1700 * (0.86 + 0.14 * Math.sin(t * 23) * Math.sin(t * 13.7));
    // lava light from below: the river, the crater, and its own breath
    const x = g.position.x - f.x, z = g.position.z - f.z, zc = clamp(z, 0, 148), off = Math.hypot(x - 10 - Math.sin(zc * 0.05) * 13, z - zc), pit = Math.hypot(x, z + 24); const l = 2.1 * Math.exp(-off / 48) + 2.6 * Math.exp(-pit / 46) + 0.35; lava.value.setRGB(l * 0.46, l * 0.2, l * 0.09);
  }
}
export const drake = new Drake();
