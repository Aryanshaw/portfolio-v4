import * as THREE from "three";
import { FOG, NOISE, SKY, U, rng } from "./shared";

/** Water thrown into the air. One draw for everything that throws it: each drop of the pool is told once where it starts, and falls by itself on the GPU. */
export class Spray {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private i = 0; private until = -9;
  constructor(private n: number) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), at = (v: number) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(v), 4); x.setUsage(THREE.DynamicDrawUsage); return x; };
    g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.setAttribute("a", (this.a = at(-99))); g.setAttribute("b", (this.b = at(0))); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U },
      vertexShader: `attribute vec4 a,b; uniform float uTime; varying vec2 q; varying float age,sd; varying vec3 vP;
        void main(){ float t=uTime-a.w, size=floor(b.w)*.1; sd=fract(b.w); float life=1.25+.7*sd; age=t/life; q=position.xy; vP=a.xyz; if(t<0.||age>=1.||size<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float k=.55, r=(1.-exp(-k*t))/k; vP=a.xyz+b.xyz*r; vP.y-=4.2*t*t; vec3 v=b.xyz*exp(-k*t); v.y-=8.4*t; vec4 c=viewMatrix*vec4(vP,1.); vec2 d=(viewMatrix*vec4(v,0.)).xy; float sp=length(d); d=sp>.01?d/sp:vec2(0.,1.); // drawn out along the way it falls
          size*=.6+1.5*sqrt(age); c.xy+=(d*q.y*(1.+min(1.9,sp*.15))+vec2(d.y,-d.x)*q.x)*size; gl_Position=projectionMatrix*c; }`,
      fragmentShader: `varying vec2 q; varying float age,sd; varying vec3 vP; uniform vec3 uSunCol,uSunDir; ${NOISE}${SKY}${FOG}
        void main(){ float d=length(q)*2.; if(d>1.) discard; float n=fbm(q*4.+sd*37.)*.55+fbm(q*13.+sd*71.)*.45, a=smoothstep(.95,.1,d+(.5-n)*1.7)*smoothstep(0.,.08,age)*pow(1.-age,1.3)*.62; if(a<.004) discard;
          vec3 D=normalize(vP-cameraPosition); vec3 c=(sky(vec3(0.,1.,0.),7.)*.85+uSunCol*(.03+.16*pow(max(0.,dot(D,uSunDir)),6.)))*(.6+.6*n); gl_FragColor=vec4(applyAir(c,cameraPosition,vP),a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  /** One drop: where, how fast, and how wide in metres. */
  emit(t: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) { const i = this.i++ % this.n; this.a.setXYZW(i, x, y, z, t); this.b.setXYZW(i, vx, vy, vz, Math.floor(size * 10) + ((this.i * 0.618034) % 1) * 0.98 + 0.01); this.a.needsUpdate = this.b.needsUpdate = true; this.until = t + 2; }
  update(t: number) { this.mesh.visible = t < this.until && t > this.until - 9; }
}

/**
 * What a gale tears off the crests: long shreds of vapour lying along the wind, low over the water, only where it is breaking and never over the shallows.
 * `land` is the sea's own way of asking how deep it is.
 */
export function spindrift(n: number, u: Record<string, THREE.IUniform>, L0: number, L1: number, land: string) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), r = new Float32Array(n * 4), rand = rng(5); g.index = q.index; g.setAttribute("position", q.getAttribute("position"));
  for (let i = 0; i < n * 4; i++) r[i] = rand(); g.setAttribute("r", new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `precision highp float; precision highp sampler2D; in vec3 position; in vec4 r; uniform mat4 projectionMatrix,viewMatrix; uniform vec3 cameraPosition; uniform float uTime,uSea; uniform vec2 uWind; uniform sampler2D d0,d1; out vec2 q; out float a,sd,t; flat out vec3 amb; flat out vec4 air; out vec3 vP; ${SKY}${FOG}${land}
      float h1(float x){ return fract(sin(x*12.9898)*43758.5453); }
      void main(){ float T=1.6+1.5*r.w, x=uTime/T+r.z, i=floor(x); t=fract(x); sd=h1(i*1.3+r.w*19.); const float B=190.; vec2 s=vec2(fract(r.x+h1(i+r.w*7.)),fract(r.y+h1(i*1.7+r.z*9.)))*B, b=cameraPosition.xz+mod(s-cameraPosition.xz,B)-B*.5; q=position.xy; a=0.; amb=vec3(0.); air=vec4(0.); vP=vec3(0.); gl_Position=vec4(2.,2.,2.,1.);
        vec4 A=textureLod(d0,b/${L0.toFixed(2)},0.); float f=smoothstep(.40,.85,A.a)*smoothstep(.62,1.05,uSea); if(f<.01||landH(b)>-6.) return;
        vec3 D=A.xyz+textureLod(d1,b/${L1.toFixed(2)},0.).xyz, W=vec3(uWind.x,0.,uWind.y); float w=11.+12.*uSea*r.w, y=(.7+3.2*r.z)*t*(1.-.45*t)*T; vP=vec3(b.x,0.,b.y)+D+W*w*t*T*.62+vec3(0.,y+.15,0.);
        float far=length(cameraPosition-vP); a=f*smoothstep(0.,.2,t)*smoothstep(1.,.3,t)*.36*smoothstep(B*.5,B*.32,length(b-cameraPosition.xz))*smoothstep(6.,34.,far); if(a<.006) return;
        // drawn out along the wind, however it runs across the picture; end on, it is only a puff
        vec4 c=viewMatrix*vec4(vP,1.); vec2 d=(mat3(viewMatrix)*W).xy; float l=length(d); d=l>1e-3?d/l:vec2(1.,0.); float size=(1.3+4.6*r.w*r.w)*(.55+1.7*t); c.xy+=(d*q.x*(1.2+1.7*l)+vec2(-d.y,d.x)*q.y)*size; amb=sky(vec3(0.,1.,0.),7.); air=vec4(airColor(normalize(vP-cameraPosition)),airDepth(cameraPosition,vP)); gl_Position=projectionMatrix*c; }`,
    fragmentShader: `precision highp float; precision highp sampler2D; in vec2 q; in float a,sd,t; flat in vec3 amb; flat in vec4 air; in vec3 vP; out vec4 o; uniform vec3 cameraPosition,uSunDir,uSunCol; ${NOISE}
      void main(){ float d=length(q)*2.; if(d>1.) discard; float n=fbm(vec2(q.x*2.2-t*.8,q.y*4.2)+sd*37.)*.6+fbm(vec2(q.x*6.-t*1.6,q.y*13.)+sd*91.)*.4, k=smoothstep(.0,.55,(1.-d*d)*.95-(1.-n)*.95)*a; if(k<.004) discard;
        float mu=max(0.,dot(normalize(vP-cameraPosition),uSunDir)); vec3 c=vec3(.86,.9,.93)*(amb*(.6+.5*n)+uSunCol*(.05+.32*pow(mu,6.))); o=vec4(mix(c,air.rgb,air.a),k); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 9; return me;
}

/**
 * What the stem throws up when she runs, or comes down off a crest. Four things that behave as differently as they look: a thick sheet turned over on either side, heavy drops
 * that leave it at every speed there is and fall as stones do, fine mist that stays behind and holds the light, and the small second splash where a drop lands.
 * All of it is told by the same thirty notes a second of where the stem was, which way she went, how fast, and how deep the bow was in it: nothing runs to a clock.
 */
export function prow(u: Record<string, THREE.IUniform>, L0: number, L1: number, low: boolean) {
  const root = new THREE.Group(), rand = rng(23), HEAD = `precision highp float; precision highp sampler2D; in vec3 position; uniform mat4 projectionMatrix,viewMatrix; uniform vec3 cameraPosition; uniform float uTime; uniform vec2 uWind; uniform sampler2D uBow,d0,d1; ${NOISE}${SKY}${FOG}
    float h1(float x){ return fract(sin(x*12.9898)*43758.5453); }
    void note(float born,out vec4 A,out vec4 H){ float s=born*30.; int i=int(floor(s)); float f=s-floor(s); A=mix(texelFetch(uBow,ivec2(i&63,0),0),texelFetch(uBow,ivec2((i+1)&63,0),0),f); H=mix(texelFetch(uBow,ivec2(i&63,1),0),texelFetch(uBow,ivec2((i+1)&63,1),0),f); }
    float seaH(vec2 x){ vec3 d=vec3(0.); for(int i=0;i<2;i++) d=textureLod(d0,(x-d.xz)/${L0.toFixed(2)},0.).xyz+textureLod(d1,(x-d.xz)/${L1.toFixed(2)},0.).xyz; return d.y; }`,
  FRAG = `precision highp float; precision highp sampler2D; uniform vec3 cameraPosition,uSunDir,uSunCol; uniform float uTime; out vec4 o; ${NOISE}${SKY}
    // water in the air is dark against the light and burns where the light is behind it
    vec3 wet(vec3 p,vec3 amb,float n,float thin){ float mu=max(0.,dot(normalize(p-cameraPosition),uSunDir)); return vec3(.86,.92,.95)*(amb*(.50+.62*n)+uSunCol*(.03+.05*n+(.10*pow(mu,3.)+.32*pow(mu,14.))*thin)); }`;
  const add = (g: THREE.InstancedBufferGeometry | THREE.BufferGeometry, vert: string, frag: string, order: number) => { const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: HEAD + vert, fragmentShader: FRAG + frag })); m.frustumCulled = false; m.renderOrder = order; root.add(m); };
  const many = (n: number) => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), r = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) r[i] = rand(); g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.setAttribute("r", new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n; return g; };
  // the sheet: every point of it left the stem at its own moment (along) with its own share of the throw (up)
  const sheet = new THREE.InstancedBufferGeometry(), sg = new THREE.PlaneGeometry(1, 1, low ? 26 : 44, low ? 8 : 12); sheet.index = sg.index; sheet.setAttribute("position", sg.getAttribute("position")); sheet.setAttribute("r", new THREE.InstancedBufferAttribute(new Float32Array([-1, 0, 0, 0.13, 1, 0, 0, 0.61, -1, 0.5, 0, 0.37, 1, 0.5, 0, 0.83, -1, 1, 0, 0.29, 1, 1, 0, 0.71]), 4)); sheet.instanceCount = 6;
  add(sheet, `in vec4 r; out vec4 q; out vec3 vP; flat out vec3 amb; flat out vec4 air;
    void main(){ float a=(position.x+.5)*1.55, v=position.y+.5, born=uTime-.034-a, in_=r.y; vec4 A,H; note(born,A,H); float P=H.w, wob=vn(vec2(born*7.3+r.w*40.,r.x*3.)), wo2=vn(vec2(born*17.+r.w*70.,v*2.)); vec2 fw=normalize(H.xy+1e-4), sd=vec2(-fw.y,fw.x)*r.x;
      // the inner sheet stands steeper and comes aboard; the outer one is turned well over
      float up=(2.+(10.8+3.*in_)*pow(v,.8))*(.35+.75*P)*(.55+.72*wob), side=(8.5+13.*v)*(.45+.55*P)*(1.-.45*in_)*(.78+.44*wo2), k=.3, dr=(1.-exp(-k*a))/k;
      vec2 hz=sd*side*(1.-.22*a)+fw*H.z*(.93-.12*v-.05*in_); vec3 p=vec3(A.x,A.y-.35,A.z)+vec3(sd.x,0.,sd.y)*(.35+.5*v)-vec3(fw.x,0.,fw.y)*(.4+2.*in_); p.xz+=hz*dr+uWind*a*a*1.6; p.y+=up*a-4.9*a*a; vP=p;
      q=vec4(born*8.5,v,a/1.55,P*smoothstep(0.,.05,a)*smoothstep(A.y-1.3,A.y+.1,p.y)*(1.-.3*in_)); amb=sky(vec3(0.,1.,0.),7.); vec3 c0=vec3(A.x,A.y,A.z); air=vec4(airColor(normalize(c0-cameraPosition)),airDepth(cameraPosition,c0)); gl_Position=q.w<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
    `in vec4 q; in vec3 vP; flat in vec3 amb; flat in vec4 air;
    void main(){ float a=q.z, v=q.y; vec2 m=vec2(q.x,v*4.2-a*1.5); float n1=fbm(m*vec2(.55,.8)), n2=fbm(m*vec2(1.9,1.5)+5.), n3=fbm(m*vec2(6.,3.4)+9.), n=n1*.36+n2*.36+n3*.28; float n4=fbm(m*vec2(15.,8.)+3.); n=n*.80+n4*.20; float th=.24+.30*pow(a,.8)+.16*v*v-.12*min(q.w,1.), k=smoothstep(th,th+mix(.36,.22,a),n)*smoothstep(1.,.55,v+(n2-.5)*.7)*smoothstep(0.,.10,v+(n3-.4)*.2)*smoothstep(.92,.35,a)*min(1.,q.w*1.5); k*=.84; if(k<.01) discard;
      float thin=smoothstep(.95,.25,k); vec3 c=wet(vP,amb,smoothstep(.28,.70,n+(n4-n1)*.7),.45+.55*thin); o=vec4(mix(c,air.rgb,air.a),k); }`, 9);
  // drops: a line from where each is to where it was, so the fast ones are long. A few are a hand wide; most are not
  const THROW = `float T=1.75, x=uTime/T+r.z, a=fract(x)*T, i=floor(x), born=uTime-a; vec4 A,H; note(born,A,H); float P=H.w; vec2 fw=normalize(H.xy+1e-4); float s=r.x<.5?-1.:1., e=h1(i+r.y*31.), g=h1(i*2.3+r.w*17.), f=h1(i*3.7+r.x*13.); vec2 sd=vec2(-fw.y,fw.x)*s;
      float lot=.25+1.15*g*g+.5*f, back=e*e*7.; vec3 v0=vec3(sd.x,0.,sd.y)*(1.5+14.*e*lot)*(.45+.55*P)+vec3(fw.x,0.,fw.y)*H.z*(.95-.3*f)+vec3(0.,(3.+9.*lot*(1.-.35*e))*(.3+.72*P),0.); vec3 p0=vec3(A.x,A.y+.1,A.z)-vec3(fw.x,0.,fw.y)*back+vec3(sd.x,0.,sd.y)*(.5+back*.3); float on=step(r.y*.96+.02,P*1.15);`;
  add(many(low ? 260 : 1000), `in vec4 r; out vec2 q; out float al; out vec3 vP; flat out vec3 amb; flat out vec4 air;
    void main(){ gl_Position=vec4(2.,2.,2.,1.); ${THROW} float dr=(1.-exp(-.35*a))/.35; vec3 p=p0+vec3(v0.x,0.,v0.z)*dr+vec3(uWind.x,0.,uWind.y)*a*a*.7+vec3(0.,v0.y*a-4.9*a*a,0.), v=vec3(v0.x*exp(-.35*a),v0.y-9.8*a,v0.z*exp(-.35*a)); if(on<.5||p.y<p0.y-3.5) return; float w=(.035+.13*pow(r.w,5.)+.03*f)*(1.-.25*a);
      vec3 rel=(v-vec3(fw.x,0.,fw.y)*H.z*.8)*.017; vec4 a0=viewMatrix*vec4(p,1.), a1=viewMatrix*vec4(p-rel,1.); if(a0.z>-.5) return; vec2 l=a1.xy-a0.xy; float L=length(l); l=L>1e-4?l/L:vec2(0.,1.); w=max(w,-a0.z*.0011); vec4 c=mix(a0,a1,position.y+.5); c.xy+=(l*sign(position.y)*w*.5+vec2(-l.y,l.x)*position.x*w); q=position.xy*2.; vP=p; al=min(1.,w/(w+L*.35)+.35)*smoothstep(0.,.04,a)*smoothstep(1.,.86,a/1.75); amb=sky(vec3(0.,1.,0.),7.); air=vec4(airColor(normalize(p-cameraPosition)),airDepth(cameraPosition,p)); gl_Position=projectionMatrix*c; }`,
    `in vec2 q; in float al; in vec3 vP; flat in vec3 amb; flat in vec4 air; void main(){ float d=max(abs(q.x),pow(abs(q.y),4.)), k=smoothstep(1.,.35,d)*al; if(k<.01) discard; float n=.55+.45*q.x; o=vec4(mix(wet(vP,amb,n,.9),air.rgb,air.a),k); }`, 10);
  // mist: what is too fine to fall. It stops almost where it was made, so she leaves it behind her, and it opens as it goes
  add(many(low ? 46 : 150), `in vec4 r; out vec2 q; out float al,sd_,t; out vec3 vP; flat out vec3 amb; flat out vec4 air;
    void main(){ gl_Position=vec4(2.,2.,2.,1.); float T=2.05, x=uTime/T+r.z, a=fract(x)*T, i=floor(x), born=uTime-a; vec4 A,H; note(born,A,H); float P=H.w, e=h1(i+r.y*31.), g=h1(i*2.3+r.w*17.); vec2 fw=normalize(H.xy+1e-4), sd=vec2(-fw.y,fw.x)*(r.x<.5?-1.:1.); t=a/T; if(P<.04) return; float dr=(1.-exp(-2.3*a))/2.3, back=e*13.;
      vec3 p=vec3(A.x,A.y+.4,A.z)-vec3(fw.x,0.,fw.y)*back+vec3(sd.x,0.,sd.y)*(2.2+back*.32); p.xz+=(sd*(9.+13.*g)*(.5+.5*P)+fw*H.z*.80)*dr+uWind*a*(1.2+a*1.3); p.y+=(3.5+7.*g)*(.35+.65*P)*dr*(1.-.25*e)-.5*a*a; float size=(1.2+1.3*r.w)*(.7+1.9*sqrt(t))*(.7+.45*P);
      vec4 c=viewMatrix*vec4(p,1.); float an=r.w*6.28+a*(g-.5)*.8; q=position.xy; c.xy+=mat2(cos(an),sin(an),-sin(an),cos(an))*position.xy*vec2(1.35,1.)*size*1.6; al=P*smoothstep(0.,.10,t)*pow(1.-t,1.3)*.36*smoothstep(3.,14.,-c.z); if(al<.006) return; sd_=r.w+g; vP=p; amb=sky(vec3(0.,1.,0.),7.); air=vec4(airColor(normalize(p-cameraPosition)),airDepth(cameraPosition,p)); gl_Position=projectionMatrix*c; }`,
    `in vec2 q; in float al,sd_,t; in vec3 vP; flat in vec3 amb; flat in vec4 air; void main(){ float d=length(q)*2.; if(d>1.) discard; float n=fbm(q*2.1+sd_*37.)*.5+fbm(q*5.3+sd_*71.-t*.4)*.32+fbm(q*13.+sd_*13.)*.18, k=smoothstep(.10,.62,(1.-d*d)*.92-(1.-n)*(.80+.5*t)+.16)*min(1.,al); if(k<.004) discard; o=vec4(mix(wet(vP,amb,n,1.),air.rgb,air.a),k); }`, 9);
  // and where a drop comes down, it knocks a small crown out of the water
  add(many(low ? 80 : 300), `in vec4 r; out vec2 q; out float al,t,sd_; out vec3 vP; flat out vec3 amb; flat out vec4 air;
    void main(){ gl_Position=vec4(2.,2.,2.,1.); ${THROW} if(on<.5) return; float fall=(v0.y+sqrt(max(0.,v0.y*v0.y+19.6*1.2)))/9.8, b=a-fall; if(b<0.||b>.42) return; float dr=(1.-exp(-.35*fall))/.35; vec2 at=p0.xz+v0.xz*dr+uWind*fall*fall*.7; float y=seaH(at), size=(.35+.85*r.w)*(.5+1.6*b); t=b/.42; vP=vec3(at.x,y,at.y); vec4 c=viewMatrix*vec4(vP,1.); if(c.z>-1.) return; c.xy+=vec2(position.x*1.5,position.y+.42)*size; q=position.xy+vec2(0.,.5); al=.8*(1.-t)*smoothstep(0.,.1,t); sd_=r.w*31.+i; amb=sky(vec3(0.,1.,0.),7.); air=vec4(airColor(normalize(vP-cameraPosition)),airDepth(cameraPosition,vP)); gl_Position=projectionMatrix*c; }`,
    `in vec2 q; in float al,t,sd_; in vec3 vP; flat in vec3 amb; flat in vec4 air; void main(){ float x=q.x*2., rim=.30+.55*x*x, thread=vn(vec2(x*5.+sd_*7.,q.y*1.5-t*2.)), top=rim*(.7+.9*thread)*(1.-.55*t); float k=smoothstep(top,top-.16,q.y)*smoothstep(0.,.07,q.y)*smoothstep(1.,.7,abs(x))*smoothstep(.28+.3*t,.62+.2*t,thread+.35*(1.-q.y))*al; if(k<.01) discard; o=vec4(mix(wet(vP,amb,.6+.4*thread,.8),air.rgb,air.a),k); }`, 8);
  return root;
}
