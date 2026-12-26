import * as THREE from "three";
import { FOG, NOISE, SKY, U } from "./shared";

/** What a thing in the air is made of. */
export const VAPOUR = 0, DROPS = 1, SMOKE = 2, FIRE = 3, GLOW = 4, SPLINTER = 5;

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
          float k=c.y<1.5?.42:c.y<4.5?1.5:.2, r=(1.-exp(-k*t))/k, G=c.y<1.5?4.6:c.y>4.5?4.9:0.; vP=a.xyz+b.xyz*r; vP.y-=G*t*t*(c.y<.5?.80:1.); if(c.y>1.5&&c.y<3.5) vP+=vec3(-.825,.13,-.565)*t*t*.9*c.w; vec3 v=b.xyz*exp(-k*t); v.y-=2.*G*t; vec4 e=viewMatrix*vec4(vP,1.); vec2 d=(viewMatrix*vec4(v,0.)).xy; float sp=length(d); d=sp>.01&&c.y<1.5?d/sp:c.y>4.5?vec2(cos(t*9.+sd*40.),sin(t*9.+sd*40.)):c.y>2.5&&c.y<3.5?vec2(.14*sin(t*7.+sd*30.),1.):vec2(sin(sd*40.),cos(sd*40.));
          float z=b.w*(c.y<.5?.45+1.5*sqrt(age):c.y<1.5?.5+1.1*age:c.y<2.5?.35+1.9*pow(age,.6):c.y<3.5?.75+.35*age:1.); vec2 s=c.y<1.5?vec2(1.,1.+min(2.2,sp*.11)):c.y>4.5?vec2(.12,1.):c.y>2.5&&c.y<3.5?vec2(1.,1.9):vec2(1.); e.xy+=(d*q.y*s.y+vec2(d.y,-d.x)*q.x*s.x)*z; gl_Position=projectionMatrix*e; }`,
      fragmentShader: `varying vec2 q; varying vec4 vC; varying float age,sd; varying vec3 vP; uniform float uTime; uniform vec3 uSunCol,uSunDir; ${NOISE}${SKY}${FOG}
        void main(){ float d=length(q)*2.; if(d>1.&&vC.y<4.5&&(vC.y<2.5||vC.y>3.5)) discard; vec3 D=normalize(vP-cameraPosition), amb=sky(vec3(0.,1.,0.),7.); float air=airDepth(cameraPosition,vP), a; vec3 c, on=vec3(0.);
          if(vC.y>4.5){ a=smoothstep(.5,.4,abs(q.x))*smoothstep(1.,.9,age); c=vec3(.10,.07,.045)*amb*1.6; }
          else if(vC.y>3.5){ float s=max(0.,1.-d); a=0.; c=vec3(0.); on=mix(vec3(1.,.50,.17),vec3(1.,.85,.62),pow(s,6.))*(pow(s,2.6)*.55+pow(s,14.)*5.)*vC.w*(1.-.75*air); }
          else { float n=fbm(q*(vC.y<1.5?3.6:2.6)+sd*37.+(vC.y>1.5?uTime*.10:0.))*.55+fbm(q*(vC.y<1.5?12.:8.)+sd*71.)*.45, body=smoothstep(.98,.08,d+(.5-n)*1.75);
            if(vC.y<.5){ a=body*smoothstep(0.,.07,age)*pow(1.-age,1.2)*.66; c=(amb*.92+uSunCol*(.04+.12*pow(max(0.,dot(D,uSunDir)),6.)))*(.58+.62*n); }
            else if(vC.y<1.5){ float th=vn(q*vec2(44.,24.)+sd*vec2(61.,47.))*.6+vn(q*vec2(83.,51.)+sd*91.)*.4; a=(.85*smoothstep(.64,.78,th)+.35*smoothstep(.45,.7,n)*(1.-age))*smoothstep(1.,.5,d+(.5-n)*1.3)*smoothstep(0.,.05,age)*pow(1.-age,.7)*.62; c=amb*(.95+.4*n)+uSunCol*.05; }
            else if(vC.y<2.5){ a=body*smoothstep(0.,.05,age)*pow(1.-age,1.4)*.80; c=mix(amb*vec3(.50,.50,.52),amb*vec3(.95),n)*(.5+.5*smoothstep(-.4,.5,q.y+n-.5))*(vC.w<.05?.42:1.); /* burning timber smokes black */ on=vec3(1.,.42,.12)*vC.w*exp(-age*22.)*body*2.2; }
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
  clear() { this.a.array.fill(-99); this.b.array.fill(0); this.a.needsUpdate = this.b.needsUpdate = true; this.until = -9; }
  update(t: number) { this.mesh.visible = this.lit || t < this.until; this.lit = false; }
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
