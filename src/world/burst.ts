import * as THREE from "three";
import { FOG, NOISE, SKY, U } from "./shared";

/** What a shot is meant for: a place on a body that moves. `at` says where that is now, or that it has gone under. */
export type Aim = { who: "arm" | "head" | "giant" | "raider"; i: number; /** How near the mark, lowest best. */ score: number; at: (out: THREE.Vector3) => boolean };
/** How a line from the eye (o, d) passes a limb (a to b): how far along the line, how far along the limb, and how wide it misses the middle of it. */
export const NEAR = { t: 0, s: 0, miss: 0 };
export function near(o: THREE.Vector3, d: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = a.x - o.x, wy = a.y - o.y, wz = a.z - o.z, A = ux * ux + uy * uy + uz * uz || 1e-6, B = ux * d.x + uy * d.y + uz * d.z, c1 = wx * ux + wy * uy + wz * uz, c2 = wx * d.x + wy * d.y + wz * d.z, den = A - B * B, cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  let s = den > 1e-6 ? cl((B * c2 - c1) / den) : 0; let t = Math.max(0, c2 + B * s); s = cl((t * B - c1) / A); t = Math.max(0, c2 + B * s); NEAR.t = t; NEAR.s = s; NEAR.miss = Math.hypot(wx + ux * s - d.x * t, wy + uy * s - d.y * t, wz + uz * s - d.z * t); return NEAR;
}
/** How far beside a thing the pointer may be and still mean it: more, the further off it is. */
export const slack = (t: number) => 1.5 + t * 0.03;
/** Where the line meets the limb's skin, or, if it only passes close, the skin nearest to it. If the eye has already seen exactly how far off the skin is, that is better. */
export function skin(o: THREE.Vector3, d: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number, seen: number, out: THREE.Vector3) {
  const { t, s, miss } = near(o, d, a, b), cx = a.x + (b.x - a.x) * s, cy = a.y + (b.y - a.y) * s, cz = a.z + (b.z - a.z) * s; out.set(o.x + d.x * seen, o.y + d.y * seen, o.z + d.z * seen);
  if (seen > 0 && Math.abs(seen - t) < r + 9 && Math.hypot(out.x - cx, out.y - cy, out.z - cz) < r + 8) return out;
  const back = miss < r ? Math.sqrt(r * r - miss * miss) : 0; out.set(o.x + d.x * (t - back), o.y + d.y * (t - back), o.z + d.z * (t - back)); if (miss >= r) { const k = (r * 0.92) / miss; out.set(cx + (out.x - cx) * k, cy + (out.y - cy) * k, cz + (out.z - cz) * k); } return out;
}

/** What a thing in the air is made of. */
export const VAPOUR = 0, DROPS = 1, SMOKE = 2, FIRE = 3, GLOW = 4, SPLINTER = 5, FLASH = 6, SPARK = 7, BALL = 8, CHUNK = 9;

/** Places where a shot has gone in: where (world), and how wide in whole metres, with how hot it still is after the point. And one light, for as long as a thing is going off. Read by whatever can be hit. */
export const SCARS = 6; export const WOUND = { uScar: { value: Array.from({ length: SCARS }, () => new THREE.Vector4()) }, uBlaze: { value: new THREE.Vector4() }, uBlazeR: { value: 10 } };
export const WOUND_DECL = `uniform vec4 uScar[${SCARS}], uBlaze; uniform float uBlazeR;`;
/** Burnt skin with embers in it, and the light of the blast on what is near. Goes in before the light leaves the surface. */
export const WOUND_FRAG = `for(int i=0;i<${SCARS};i++){ vec4 s=uScar[i]; if(s.w<=0.) continue; float r=floor(s.w), hot=fract(s.w), d=length(vAirPos-s.xyz)/r; if(d>1.7) continue; vec2 q=vec2(vAirPos.x+vAirPos.z*.7,vAirPos.y+vAirPos.z*.4)/r; float n=fbm(q*2.6+s.w)*.6+fbm(q*8.+s.w*3.)*.4, c=smoothstep(1.35,.45,d+(n-.5)*1.5); outgoingLight*=1.-.88*c; float e=smoothstep(.95,.15,d+(n-.5)*1.6)*smoothstep(.40,.66,fbm(q*5.+uTime*.05)); outgoingLight+=vec3(1.,.21,.03)*(e*2.6+c*.10)*hot*hot; }
  if(uBlaze.w>.01){ vec3 e=uBlaze.xyz-vAirPos; float l=length(e); vec3 nb=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.,.47,.16)*uBlaze.w*(.22+.78*max(0.,dot(nb,e/max(l,.01))))/(1.+l*l/(uBlazeR*uBlazeR)); }`;

/**
 * Everything the storm's story throws into the air: water by the ton, gunsmoke, fire, splinters, and the glow of a lamp. One draw. A piece is told once
 * where it starts and how fast, and falls by itself on the GPU; the lamps have places of their own and are moved by hand.
 */
export class Burst {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private i = 0; private until = -9; private lit = false;
  constructor(private n: number, private lamps: number) {
    const N = n + lamps, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), at = (v: number) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(N * 4).fill(v), 4); x.setUsage(THREE.DynamicDrawUsage); return x; };
    g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.setAttribute("a", (this.a = at(-99))); g.setAttribute("b", (this.b = at(0))); g.setAttribute("c", (this.c = at(0))); g.instanceCount = N;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 a,b,c; uniform float uTime; varying vec2 q; varying vec4 vC; varying float age,sd; varying vec3 vP; // a: where, when; b: how fast, how wide; c: how long, what of, its number, how it hangs in the air
        void main(){ float t=uTime-a.w; age=t/max(c.x,.01); sd=c.z; q=position.xy; vC=c; vP=a.xyz; if(b.w<=0.||t<0.||age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float K=c.y; bool drop=K<1.5, smoke=K>1.5&&K<2.5, fire=K>2.5&&K<3.5, wood=(K>4.5&&K<5.5)||K>8.5, flash=K>5.5&&K<6.5, spark=K>6.5&&K<7.5, ball=K>7.5&&K<8.5;
          float k=drop?.42:wood?.2:spark?.7:ball?3.2:1.5, r=(1.-exp(-k*t))/k, G=drop?4.6:wood||spark?4.9:ball?-1.2:0.; vP=a.xyz+b.xyz*r; vP.y-=G*t*t*(K<.5?.80:1.); if(smoke||fire) vP+=vec3(-.825,.13,-.565)*t*t*.9*c.w; vec3 v=b.xyz*exp(-k*t); v.y-=2.*G*t; vec4 e=viewMatrix*vec4(vP,1.); vec2 d=(viewMatrix*vec4(v,0.)).xy; float sp=length(d); d=sp>.01&&(drop||spark)?d/sp:wood?vec2(cos(t*7.+sd*40.),sin(t*7.+sd*40.)):fire?vec2(.14*sin(t*7.+sd*30.),1.):vec2(sin(sd*40.),cos(sd*40.));
          float z=b.w*(K<.5?.45+1.5*sqrt(age):drop?.5+1.1*age:smoke?.35+1.9*pow(age,.6):fire?.75+.35*age:ball?.42+.78*pow(age,.42):flash?.7+.5*age:1.); vec2 s=drop?vec2(1.,1.+min(2.2,sp*.11)):K>4.5&&K<5.5?vec2(.12,1.):fire?vec2(1.,1.9):spark?vec2(.13,1.+min(4.,sp*.10)):K>8.5?vec2(.75,1.):vec2(1.); if(spark) z*=max(1.,-e.z*.011); if(K>8.5) z*=max(1.,-e.z*.0025); e.xy+=(d*q.y*s.y+vec2(d.y,-d.x)*q.x*s.x)*z; gl_Position=projectionMatrix*e; }`,
      fragmentShader: `varying vec2 q; varying vec4 vC; varying float age,sd; varying vec3 vP; uniform float uTime; uniform vec3 uSunCol,uSunDir; ${NOISE}${SKY}${FOG}
        void main(){ float d=length(q)*2.; if(d>1.&&(vC.y<2.5||(vC.y>3.5&&vC.y<4.5)||(vC.y>5.5&&vC.y<8.5&&(vC.y<6.5||vC.y>7.5)))) discard; vec3 D=normalize(vP-cameraPosition), amb=sky(vec3(0.,1.,0.),7.); float air=airDepth(cameraPosition,vP), a; vec3 c, on=vec3(0.);
          if(vC.y>8.5){ float n=fbm(q*2.3+sd*41.), m=fbm(q*6.+sd*17.); a=smoothstep(.98,.80,d*.95+(n-.5)*1.7)*smoothstep(1.,.92,age); c=amb*mix(vec3(.10,.07,.065),vec3(.42,.34,.30),m*smoothstep(-.3,.4,q.y+q.x)); on=vec3(1.,.25,.04)*smoothstep(.55,.72,m)*exp(-age*5.)*a*1.4; } // a lump of whatever it was
          else if(vC.y>7.5){ float t=age, n=fbm(q*2.1+sd*37.-vec2(0.,t*.35))*.56+fbm(q*6.3+sd*71.-vec2(0.,t*.8))*.30+fbm(q*15.+sd*13.)*.14, body=smoothstep(1.02,.40,d+(.5-n)*1.5); float hot=clamp((1.-t*1.25)*1.35-(1.-n)*1.15*t-d*.42*(.4+t),0.,1.); float fold=smoothstep(.30,.70,fbm(q*3.4+sd*53.+vec2(t*.5,-t*.9))*.6+fbm(q*9.+sd*29.-vec2(0.,t*1.3))*.4); hot*=.35+.65*fold; a=body*mix(.72,.94,smoothstep(.10,.4,t))*pow(1.-t,.75); /* solid from the start, or ten of them burn a hole in the picture */ c=amb*mix(vec3(.13,.115,.11),vec3(.50,.47,.45),smoothstep(.35,.75,n)); // fire that rolls over and goes to soot
            on=(mix(vec3(.75,.07,.008),vec3(1.,.33,.05),smoothstep(.05,.45,hot))+vec3(1.,.72,.38)*smoothstep(.55,.95,hot)*1.7)*smoothstep(.02,.22,hot)*body*(.16+.84*fold)*1.75*vC.w*(1.-.22*air); }
          else if(vC.y>6.5){ a=0.; c=vec3(0.); float w=max(0.,1.-abs(q.x)*2.); on=mix(vec3(1.,.30,.05),vec3(1.,.80,.50),exp(-age*5.))*w*w*smoothstep(.5,.1,abs(q.y))*pow(1.-age,.8)*4.2*(1.-.3*air); }
          else if(vC.y>5.5){ float s=max(0.,1.-d), f=1.-age; a=0.; c=vec3(0.); on=mix(vec3(1.,.46,.14),vec3(1.,.86,.66),pow(s,3.))*(pow(s,2.2)*.55+pow(s,9.)*4.5)*f*f*vC.w*(1.-.25*air); }
          else if(vC.y>4.5){ a=smoothstep(.5,.4,abs(q.x))*smoothstep(1.,.9,age); c=vec3(.10,.07,.045)*amb*1.6; }
          else if(vC.y>3.5){ float s=max(0.,1.-d); a=0.; c=vec3(0.); on=mix(vec3(1.,.50,.17),vec3(1.,.85,.62),pow(s,6.))*(pow(s,2.6)*.55+pow(s,14.)*5.)*vC.w*(1.-.75*air); }
          else { float n=fbm(q*(vC.y<1.5?3.6:2.6)+sd*37.+(vC.y>1.5?uTime*.10:0.))*.55+fbm(q*(vC.y<1.5?12.:8.)+sd*71.)*.45, body=smoothstep(.98,.08,d+(.5-n)*1.75);
            if(vC.y<.5){ a=body*smoothstep(0.,.07,age)*pow(1.-age,1.2)*.66; c=(amb*.92+uSunCol*(.04+.12*pow(max(0.,dot(D,uSunDir)),6.)))*(.58+.62*n); }
            else if(vC.y<1.5){ float th=vn(q*vec2(44.,24.)+sd*vec2(61.,47.))*.6+vn(q*vec2(83.,51.)+sd*91.)*.4; a=(.85*smoothstep(.64,.78,th)+.35*smoothstep(.45,.7,n)*(1.-age))*smoothstep(1.,.5,d+(.5-n)*1.3)*smoothstep(0.,.05,age)*pow(1.-age,.7)*.62; c=amb*(.95+.4*n)+uSunCol*.05; }
            else if(vC.y<2.5){ a=body*smoothstep(0.,.05,age)*pow(1.-age,1.4)*(vC.w<.05?.58:.80); c=mix(amb*vec3(.50,.50,.52),amb*vec3(.95),n)*(.5+.5*smoothstep(-.4,.5,q.y+n-.5))*(vC.w<.05?.30:1.); if(vC.w<.05) air*=.42; /* burning things smoke black, and it shows a long way off */ on=vec3(1.,.42,.12)*vC.w*exp(-age*22.)*body*2.2; }
            else { float h=q.y+.5, lick=fbm(vec2(q.x*2.2+sd*31.,h*1.7-uTime*1.5))-.5, x=abs(q.x+lick*.9*h)/(.40-.34*h), f=smoothstep(1.,.25,x)*smoothstep(1.,.45,h+lick*1.4)*smoothstep(0.,.14,h)*smoothstep(0.,.15,age)*(1.-age); a=f*.25; c=vec3(.02); on=mix(vec3(.95,.13,.015),vec3(1.,.50,.13),smoothstep(.35,.9,f+lick*.6))*f*3.0*(1.-.55*air); } }
          a*=smoothstep(.6,3.5,distance(vP,cameraPosition)*(vC.y>.5&&vC.y<1.5?.14:1.)); if(a<.004&&dot(on,on)<1e-5) discard; c=mix(c,airColor(D),air); gl_FragColor=vec4(c*a+on,a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  private set(i: number, t: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, kind: number, life: number, hang: number) { this.a.setXYZW(i, x, y, z, t); this.b.setXYZW(i, vx, vy, vz, wide); this.c.setXYZW(i, life, kind, (i * 0.618034) % 1, hang); this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; }
  /** One piece: where, how fast, how many metres wide, of what, and for how many seconds. */
  emit(t: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, kind = VAPOUR, life = 2, hang = 1) { const i = this.i++ % this.n; this.set(i, t, x, y, z, vx, vy, vz, wide, kind, life, hang); this.until = Math.max(this.until, t + life); }
  /** A lamp: how wide its glow, and how bright. */
  lamp(i: number, t: number, x: number, y: number, z: number, wide: number, bright: number) { if (i >= this.lamps) return; this.set(this.n + i, t - 0.5, x, y, z, 0, 0, 0, bright > 0.003 ? wide : 0, GLOW, 1, bright); if (bright > 0.003) this.lit = true; }
  /** A column of water, thrown up by something heavy: a hard white jet inside, and a skirt that falls away from it. */
  column(t: number, x: number, y: number, z: number, high: number, wide: number, n: number) {
    const v = Math.sqrt(high * 11); for (let i = 0; i < n; i++) { const a = i * 2.399963 + x, h = (i * 0.618034) % 1, r = ((i * 0.381966 + 0.1) % 1) ** 0.6, core = i % 3 === 0; this.emit(t + h * 0.12, x + Math.cos(a) * r * wide * 0.35, y, z + Math.sin(a) * r * wide * 0.35, Math.cos(a) * r * wide * (core ? 0.3 : 1.05), v * (core ? 1.05 - 0.25 * h : 0.35 + 0.55 * h) * (1.1 - 0.5 * r), Math.sin(a) * r * wide * (core ? 0.3 : 1.05), wide * (0.45 + 0.55 * h), i % 5 < 2 ? DROPS : VAPOUR, 1.5 + v * 0.055 + 0.6 * h); }
  }
  private flashed = -9; private seed = 1;
  private r() { this.seed = (this.seed * 16807 + 11) % 2147483647; return this.seed / 2147483647; }
  /** A shot goes in, and what it hit is so many metres big. (nx, ny, nz) points out of the wound, towards whoever fired; (wx, wz) is how the thing itself is moving. `sea` is how high the water stands there. Never more than three flashes a second, however fast she fires. */
  blast(t: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, S: number, sea: number, soft: boolean, wx = 0, wz = 0) {
    const r = () => this.r(), X = x + nx * S * 0.22, Y = y + ny * S * 0.22, Z = z + nz * S * 0.22, bright = soft ? 0.35 : 1;
    if (t - this.flashed > 0.36 || t < this.flashed) { this.flashed = t; if (!soft) this.emit(t, x + nx * S * 0.6, y + ny * S * 0.6, z + nz * S * 0.6, wx, 0, wz, S * 4.6, FLASH, 0.24, 1); const b = WOUND.uBlaze.value; b.set(x + nx * S * 0.7, y + ny * S * 0.7 + 1, z + nz * S * 0.7, 26 * bright); WOUND.uBlazeR.value = S * 0.85; }
    for (let i = 0; i < 10; i++) { const a = r() * 6.283, e = r() * 2 - 1, c = Math.sqrt(1 - e * e), k = S * (0.6 + 1.5 * r()); this.emit(t + i * 0.012, X, Y, Z, (nx * 0.7 + Math.cos(a) * c * 0.8) * k + wx, (ny * 0.7 + e * 0.8 + 0.35) * k, (nz * 0.7 + Math.sin(a) * c * 0.8) * k + wz, S * (0.62 + 0.62 * r()), BALL, 1.0 + 1.1 * r(), soft ? 0.6 : 1); }
    for (let i = 0; i < 9; i++) { const a = r() * 6.283, k = S * (0.3 + 0.8 * r()); this.emit(t + 0.12 + i * 0.13, X, Y + S * 0.1, Z, nx * k * 0.6 + Math.cos(a) * k * 0.7 + wx, S * (0.12 + 0.75 * r()), nz * k * 0.6 + Math.sin(a) * k * 0.7 + wz, S * (0.80 + 0.55 * r()), SMOKE, 4 + 2.5 * r(), 0.045); }
    for (let i = 0; i < 16; i++) { const a = r() * 6.283, e = r() * 2 - 1, c = Math.sqrt(1 - e * e), k = 9 + S * (1.2 + 1.9 * r()); this.emit(t, X, Y, Z, (nx * 0.9 + Math.cos(a) * c) * k + wx, (ny * 0.9 + e + 0.3) * k, (nz * 0.9 + Math.sin(a) * c) * k + wz, 0.9 + 0.5 * r(), SPARK, 0.7 + 0.8 * r()); }
    for (let i = 0; i < 9; i++) { // lumps of it, and where each will fall
      const a = r() * 6.283, k = 6 + S * (0.45 + 1.2 * r()), vx = (nx * 0.8 + Math.cos(a) * 0.8) * k + wx, vy = 4 + S * (0.25 + 0.75 * r()), vz = (nz * 0.8 + Math.sin(a) * 0.8) * k + wz, w = 0.25 + S * (0.022 + 0.05 * r() * r()), h = Math.max(0.5, y - sea), T = Math.min(7, (vy + Math.sqrt(vy * vy + 19.6 * h)) / 9.8), R = (1 - Math.exp(-0.2 * T)) / 0.2; this.emit(t + 0.10, X + vx * 0.13, Y + vy * 0.13, Z + vz * 0.13, vx, vy, vz, w * 2.2, CHUNK, T);
      if (i < 6) for (let n = 0; n < 3; n++) this.emit(t + T - 0.05 + n * 0.03, X + vx * R, sea, Z + vz * R, (n - 1) * 1.6, 7 + 5 * r(), (r() - 0.5) * 4, 1.4 + w * 1.6, n === 1 ? DROPS : VAPOUR, 1.3); }
    for (let i = 0; i < 8; i++) { const a = i * 0.785, c = Math.cos(a), u = Math.sin(a), k = S * (1.1 + 0.7 * r()); this.emit(t, x, y, z, -nz * c * k + wx + nx * 2, u * k * 0.9, nx * c * k + wz + nz * 2, S * (0.4 + 0.3 * r()), i % 2 ? DROPS : VAPOUR, 1.0 + 0.4 * r()); } // the water it was wearing leaves it all at once
  }
  clear() { this.a.array.fill(-99); this.b.array.fill(0); this.a.needsUpdate = this.b.needsUpdate = true; this.until = -9; }
  update(t: number, dt = 0.016) { WOUND.uBlaze.value.w *= Math.exp(-7.5 * dt); this.mesh.visible = this.lit || t < this.until; this.lit = false; }
}

/** The way out: a place low down where the storm has torn, and the evening behind it shows. It stands at the horizon in whichever direction it is told, and opens as she nears it. */
export class Break {
  mesh: THREE.Mesh; private k = { value: 0 }; private open = { value: 0 };
  constructor() {
    const g = new THREE.PlaneGeometry(2, 1, 1, 1); g.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, k: this.k, open: this.open }, vertexShader: "varying vec2 q; varying vec3 vP; void main(){ q=vec2(position.x,position.y); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: `varying vec2 q; varying vec3 vP; uniform float uTime,k,open; ${NOISE}${SKY}${FOG} void main(){ float x=q.x, y=q.y, t=uTime; float n=fbm(vec2(x*2.2+t*.006,y*1.6))*.6+fbm(vec2(x*6.1-t*.010,y*4.3+t*.004))*.28+fbm(vec2(x*17.,y*13.))*.12, w=mix(.40,.82,open), lid=mix(.22,.66,open); // ragged at the sides, and under a heavy lid
          float side=smoothstep(w,w-.42,abs(x)+(n-.5)*.75), top=smoothstep(lid,lid-.34,y+(n-.5)*.62+x*x*.10), a=side*top; float ray=smoothstep(.45,.75,fbm(vec2(x*5./(1.15-y*.6)+t*.012,.3)))*smoothstep(1.,.1,abs(x))*exp(-abs(y-lid*.45)*5.)*.35; vec3 c=mix(vec3(1.,.60,.30),vec3(1.,.86,.62),exp(-y*7.)*smoothstep(.7,0.,abs(x)))*(1.15+1.9*exp(-y*9.)*exp(-x*x*5.)); c=mix(c,airColor(normalize(vP-cameraPosition))*1.25,smoothstep(.30,.62,n)*.45*smoothstep(0.,.2,y)); a=min(1.,a+ray*.7)*mix(smoothstep(.0,.16,y),1.,exp(-x*x*(9.-5.*open)))*smoothstep(-.004,.010,y+.10*(fbm(vec2(x*23.,.7))-.5)*abs(x))*k; if(a<.004) discard; gl_FragColor=vec4(c,a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; this.mesh.layers.enable(1);
  }
  /** Towards (x, z) from the eye; how plain it is, and how wide it has opened. */
  update(cam: THREE.Vector3, x: number, z: number, k: number, open: number) { this.k.value = k; this.open.value = open; this.mesh.visible = k > 0.004; if (!this.mesh.visible) return; const b = Math.atan2(x - cam.x, z - cam.z), D = 2600; this.mesh.position.set(cam.x + Math.sin(b) * D, -6, cam.z + Math.cos(b) * D); this.mesh.rotation.y = b + Math.PI; const w = 1500 + 1900 * open; this.mesh.scale.set(w, 620 + 700 * open, 1); }
}
