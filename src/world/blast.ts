import * as THREE from "three";
import { FOG, NOISE, SKY, U, blit, clamp, pass, smooth } from "./shared";
import { omen } from "./squall";

/** Sound over the sea, in metres a second. What she hears and what strikes her both come this late. */
const SOUND = 335;
/** How long the cloud of it hangs about, in seconds. */
const LIFE = 24;

/**
 * The sea blown open. In the order it really happens: a light, all at once; a shell of vapour that the shock wrings out of wet air, gone in under a second; a hollow column of water that goes up fast,
 * slows, rolls over at the top and falls back under its own weight; and what falls spreads along the sea as a wall of mist. The waves are the sea's own business (see `blown` in waves.ts).
 * The water in the air is a body, looked through in steps at a quarter of the picture's size and laid over it, behind whatever is nearer.
 */
export class Blast {
  root = new THREE.Group(); /** Where, and when by the world's clock. */ at = new THREE.Vector3(); t0 = -1e3; /** It has just reached her, how hard: 0 to 1. */ onShock?: (hard: number, late: number) => void;
  private rt: THREE.WebGLRenderTarget; private paint: THREE.RawShaderMaterial; private u: Record<string, THREE.IUniform>; private veil: THREE.Mesh; private jet: THREE.Mesh; private from = new THREE.Vector3(); private jetK = { value: 0 }; private felt = true; private age = 1e3; private calm = false; private dir = new THREE.Vector3();

  constructor(low: boolean) {
    this.rt = new THREE.WebGLRenderTarget(low ? 320 : 560, low ? 180 : 315, { type: THREE.HalfFloatType, depthBuffer: false });
    this.paint = pass(`out vec4 o; uniform vec3 eye,at; uniform mat3 look; uniform vec2 ip; uniform float s,seed; uniform vec3 uSunDir,uSunCol; ${NOISE}${SKY}
      float n3(vec3 p){ float i=floor(p.y), f=p.y-i; f=f*f*(3.-2.*f); vec2 a=textureLod(uNoise,(p.xz+i*vec2(37.,17.))*.03125,0.).rg, b=textureLod(uNoise,(p.xz+(i+1.)*vec2(37.,17.))*.03125,0.).rg; return mix(a.r,b.r,f); }
      float up,wide,reach_,surge; // how high the column stands, how thick it is, how far out the mist has got, and how high that is
      // metres inside the water, roughly: less than nothing is outside it
      float body(vec3 p,out float hot){
        float r=length(p.xz), an=atan(p.z,p.x), y=p.y; hot=0.; float lift=up*.9;
        vec3 q=vec3(p.x,p.y-lift,p.z); // the noise rides up with it
        float b1=n3(q*vec3(.050,.034,.050)), b2=n3(q*vec3(.15,.085,.15)+4.), b3=n3(q*vec3(.42,.26,.42)+8.);
        float flare=1.+.55*smoothstep(.35,1.,y/max(up,1.))+.7*exp(-y/9.), col=min(wide*flare-r,up-y+14.*(b1-.5)), hollow=r-wide*flare*.42; col=min(col,mix(hollow+9.,60.,smoothstep(.2,.75,y/max(up,1.))));
        // the head: a ring that rolls outwards over its own neck
        float R=wide*(1.05+.34*min(s,5.)), th=wide*(.72+.12*min(s,5.)); vec2 c=vec2(r-R*.62,(y-up*.90)*1.12); float head=mix(-60.,th-length(c),smoothstep(.35,1.6,s)); float a=atan(c.y,c.x)+s*.9; head+=(n3(vec3(an*5.,a*2.2,length(c)*.06))-.5)*13.;
        // jets thrown out of the crown ahead of the rest
        float jag=pow(n3(vec3(an*4.2,2.,7.)),3.)*62.*exp(-s*.4); if(jag>1.) col=max(col,min(min(wide*.9-abs(r-wide*1.1),up+jag-y),(y-up*.72)*.6)-5.);
        float d=max(col,head);
        // and along the sea, the mist
        if(surge>0.){ vec2 e=vec2(r-reach_*.80,(y-surge*.34)*2.1); float roll=(surge*.92-length(e))+(n3(vec3(an*9.,y*.05-s*.5,r*.03-s*.6))-.45)*surge*1.05; float sheet=min(reach_*.86-r,surge*.40*(.35+.65*smoothstep(0.,reach_,r))-y); d=max(d,max(roll,sheet)); }
        d+=(b1-.5)*17.+(.45-abs(b2*2.-1.))*11.+(b3-.5)*5.; hot=exp(-r*r/(wide*wide*1.6))*exp(-max(0.,y-20.)/70.); return d; }
      void main(){
        vec3 d=look*normalize(vec3((vUv*2.-1.)*ip,-1.)), e=eye-at; o=vec4(0.); up=92.*(1.-exp(-s/1.0)); up-=1.9*pow(max(0.,s-3.4),1.8); up=max(up,4.); wide=9.+13.*(1.-exp(-s/.9))+.9*s; reach_=20.+165.*(1.-exp(-max(0.,s-1.1)/6.)); surge=(6.+20.*(1.-exp(-max(0.,s-1.3)/2.2)))*smoothstep(.9,2.1,s);
        // the light, and the shell of vapour round it
        float near=dot(-e,d), miss=length(e+d*near); vec3 sum=vec3(0.); float T=1.; vec3 white=vec3(9.,8.4,7.4);
        if(near>0.){ sum+=white*(exp(-miss*miss/(500.+3200.*s))*2.+exp(-miss*miss/(9000.+30000.*s))*.22)*exp(-s*4.2); float Rs=${SOUND.toFixed(1)}*s; if(s<.75){ float h=sqrt(max(0.,Rs*Rs-miss*miss)), shell=miss<Rs?1.-exp(-(6.+9.*pow(miss/Rs,6.))/max(h*.25,3.)):0.; float a=shell*smoothstep(.03,.12,s)*smoothstep(.75,.35,s)*.55*step(-2.,(e+d*near).y); vec3 c=sky(vec3(0.,1.,0.),7.)*1.5+white*.35*exp(-s*4.); sum+=T*a*c; T*=1.-a; } }
        float B=dot(e.xz,d.xz), A=dot(d.xz,d.xz), RR=reach_*1.25+wide*3.+40., C=dot(e.xz,e.xz)-RR*RR, D=B*B-A*C; if(D>0.){ D=sqrt(D); float a=max(4.,(-B-D)/A), b=(-B+D)/A, top=max(up+62.,surge*2.); if(d.y<-1e-4) b=min(b,(-12.-e.y)/d.y); if(d.y>1e-4) b=min(b,(top-e.y)/d.y);
          if(b>a){ const int N=${low ? 40 : 64}; float st=${low ? '6.5' : '4.4'}, jit=h12(gl_FragCoord.xy+seed*61.7), x=a+st*jit; vec3 L=normalize(vec3(uSunDir.x,max(uSunDir.y,.2),uSunDir.z)), amb=sky(vec3(0.,1.,0.),7.), rnd=sky(normalize(vec3(d.x,.15,d.z)),6.); float thin=smoothstep(${LIFE.toFixed(1)},9.,s);
            for(int i=0;i<N&&T>.02&&x<b;i++){ vec3 p=e+d*x; float hot,k=body(p,hot); if(k<=0.){ x+=clamp(-k*.7,st,34.)*(.85+.3*jit); continue; } /* a long stride through empty air, short ones through water */ x+=st; k=clamp(k/6.5,0.,1.)*thin*mix(1.,.30,smoothstep(40.,reach_,length(p.xz)))*smoothstep(14.,85.,x); float h2; float shade=clamp(body(p+L*9.,h2)/9.,0.,1.)+clamp(body(p+vec3(0.,13.,0.),h2)/13.,0.,1.)*.6; float al=1.-exp(-k*st*.16);
              vec3 c=vec3(.90,.96,.95)*(mix(rnd*.7,amb*1.25,.55)*(1.85-.72*shade)*(.74+.26*(1.-k))+uSunCol*.10*exp(-shade*2.2))+white*vec3(1.,.66,.34)*hot*(exp(-s*1.9)*1.5+exp(-s*.75)*.16)+white*exp(-s*3.4)*.28; sum+=T*al*c; T*=1.-al; } } }
        o=vec4(sum,1.-T); }`,
      (this.u = { ...U, eye: { value: new THREE.Vector3() }, at: { value: this.at }, look: { value: new THREE.Matrix3() }, ip: { value: new THREE.Vector2() }, s: { value: 0 }, seed: { value: 0 } }));
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, m: { value: this.rt.texture }, at: { value: this.at }, near: { value: 0 }, k: { value: 1 } },
      vertexShader: "uniform float near; varying vec2 q; void main(){ q=position.xy*.5+.5; vec4 c=projectionMatrix*vec4(0.,0.,-near,1.); gl_Position=vec4(position.xy,c.z/c.w,1.); }", // as far off as the front of it, so that ships and shoulders stand before it
      fragmentShader: `uniform sampler2D m; uniform vec3 at; uniform float k; varying vec2 q; ${NOISE}${SKY}${FOG}
        void main(){ vec2 t=1./vec2(textureSize(m,0)); vec4 c=texture2D(m,q)*.4+(texture2D(m,q+t*vec2(.7,.4))+texture2D(m,q+t*vec2(-.4,.7))+texture2D(m,q+t*vec2(-.7,-.4))+texture2D(m,q+t*vec2(.4,-.7)))*.15; c*=k; if(c.a<.002&&c.r<.002) discard; float a=airDepth(cameraPosition,at+vec3(0.,40.,0.))*.34; vec3 air=airColor(normalize(at-cameraPosition)); gl_FragColor=vec4(mix(c.rgb,air*c.a,a),c.a); }` }));
    this.veil.frustumCulled = false; this.veil.renderOrder = 8; this.veil.visible = false;
    // the breath that does it: a thread too bright to look at, in a sleeve of steam
    const g = new THREE.PlaneGeometry(1, 1, 1, 24); this.jet = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...U, a: { value: this.from }, b: { value: this.at }, k: this.jetK },
      vertexShader: "uniform vec3 a,b; uniform float uTime; varying vec2 q; varying float l; void main(){ q=vec2(position.x*2.,position.y+.5); vec3 p=mix(a,b,q.y), f=normalize(b-a), s=normalize(cross(f,cameraPosition-p)); l=length(b-a); p+=s*position.x*mix(13.,30.,q.y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }",
      fragmentShader: `uniform float k,uTime; varying vec2 q; varying float l; ${NOISE} void main(){ float x=abs(q.x), n=fbm(vec2(q.x*1.6,q.y*l*.05-uTime*26.))*.6+fbm(vec2(q.x*4.,q.y*l*.14-uTime*41.))*.4, core=exp(-x*x*(70.+30.*sin(uTime*47.))), sleeve=smoothstep(1.,.1,x+(.5-n)*1.1)*n; vec3 c=vec3(1.,.96,.9)*core*16.+vec3(.45,.72,1.)*(exp(-x*x*9.)*1.6+sleeve*.75); gl_FragColor=vec4(c*k*smoothstep(0.,.03,q.y)*smoothstep(1.,.90,q.y+n*.05),1.); }` }));
    this.jet.frustumCulled = false; this.jet.renderOrder = 9; this.jet.visible = false; this.root.add(this.veil, this.jet);
  }

  get on() { return this.age < LIFE; }
  /** Does it, at a place on the sea, now. */
  fire(t: number, x: number, z: number, calm: boolean) { this.at.set(x, 0, z); this.t0 = t; this.felt = false; this.age = 0; this.calm = calm; }
  /** The sea's part of it, for whoever keeps the list of great waves. */
  get wave() { return { x: this.at.x, z: this.at.z, r: 1, h: 1, t: this.t0, blast: true }; }
  /** The breath, from somewhere to somewhere, 0 to 1. */
  breath(from: THREE.Vector3 | null, to: THREE.Vector3 | null, k: number) { this.jet.visible = !!from && k > 0.01; if (from && to) { this.from.copy(from); if (!this.on) this.at.copy(to).setY(0); this.jetK.value = k * (this.calm ? 0.5 : 1); } }

  /** `ear` is where she is. */
  update(t: number, ear: THREE.Vector3) {
    this.age = t - this.t0; const s = this.age; this.veil.visible = this.on; if (!this.on) return; const D = Math.hypot(ear.x - this.at.x, ear.z - this.at.z), soft = this.calm ? 0.3 : 1;
    if (!this.felt && s > D / SOUND) { this.felt = true; this.onShock?.(clamp(190 / Math.max(60, D), 0.15, 1) * (this.calm ? 0.25 : 1), s); }
    if (s < 2.2) { const k = Math.exp(-s * 2.9) * soft; U.uFlash.value = Math.max(U.uFlash.value, 0.36 * k); this.dir.set(this.at.x - ear.x, 60, this.at.z - ear.z).normalize(); omen.bolt.set(this.dir.x, this.dir.y, this.dir.z, 1.15 * k); } // one light, dying away: never a flicker
  }
  /** Before the picture is drawn. */
  draw(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera) {
    if (!this.on) return; const u = this.u; (u.eye.value as THREE.Vector3).copy(cam.position); (u.look.value as THREE.Matrix3).setFromMatrix4(cam.matrixWorld); const h = Math.tan((cam.fov * Math.PI) / 360); (u.ip.value as THREE.Vector2).set(h * cam.aspect, h); u.s.value = this.age; u.seed.value = (u.seed.value + 0.618) % 1;
    blit(r, this.paint, this.rt); const m = (this.veil.material as THREE.ShaderMaterial).uniforms, D = Math.hypot(cam.position.x - this.at.x, cam.position.z - this.at.z), out = 20 + 165 * (1 - Math.exp(-Math.max(0, this.age - 1.1) / 6)); m.near.value = Math.max(D - Math.min(out * 0.7, D - 95), 60); m.k.value = smooth(LIFE - this.age, 0, 6);
  }
  dispose() { this.rt.dispose(); }
}
