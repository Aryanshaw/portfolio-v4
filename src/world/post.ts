import * as THREE from "three";
import { U, SKY, RAW_NOISE as NOISE, blit, pass } from "./shared";
import type { Mood } from "./moods";

/** The "lens": bloom, contact shade, lit fog, focus, film response and grade, in one place. */
export class Post {
  scene!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private rays: THREE.WebGLRenderTarget[] = [];
  private ao: THREE.WebGLRenderTarget[] = [];
  private dofRT!: THREE.WebGLRenderTarget; private dof2?: THREE.WebGLRenderTarget;
  private down = pass(`out vec4 o; uniform sampler2D s; uniform vec2 px; uniform float first, ex;
    // only what is brighter than the film can hold gets to glow
    vec3 T(vec2 q){ vec3 c=texture(s,vUv+q*px).rgb; if(first>.5){ c=min(c,vec3(40.)); float m=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,3.,m*ex)/(1.+m*.05); } return c; }
    void main(){ vec3 a=T(vec2(-1,-1))+T(vec2(1,-1))+T(vec2(-1,1))+T(vec2(1,1)); vec3 b=T(vec2(-2,-2))+T(vec2(2,-2))+T(vec2(-2,2))+T(vec2(2,2)); vec3 c=T(vec2(0,-2))+T(vec2(0,2))+T(vec2(-2,0))+T(vec2(2,0));
      o=vec4(a*.125+b*.03125+c*.0625+T(vec2(0))*.125,1.); }`, { s: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 }, ex: { value: 1 } });
  private up = pass(`out vec4 o; uniform sampler2D s; uniform vec2 px; uniform float k;
    void main(){ vec3 c=texture(s,vUv).rgb*4.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0)continue; float w=(x==0||y==0)?2.:1.; c+=texture(s,vUv+vec2(x,y)*px).rgb*w; } o=vec4(c/16.*k,1.); }`,
    { s: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  /** Fog the sun has to travel through. Walks each line of sight and asks the shadow map whether light reaches that spot. */
  private mRays = pass(`out vec4 o; uniform sampler2D uNoise; uniform highp sampler2D z; uniform sampler2DShadow sm; uniform mat4 sw, cw; uniform vec2 ip, io; uniform float near, far, k, uTime; uniform vec3 uSunDir, uSunCol; uniform vec4 uFog; ${NOISE}
    void main(){ float d=texture(z,vUv).r, L=near*far/(far-d*(far-near)); vec3 v=vec3((vUv*2.-1.+io)*ip,-1.), w=mat3(cw)*v; float len=length(w), end=min(L*len,260.); w/=len; vec3 c=cw[3].xyz;
      float mu=dot(w,uSunDir), ph=.05+.95*.12/pow(1.32-1.13*mu,1.5), j=0., last=0., tau=0., sum=0.;
      { ivec2 g=ivec2(gl_FragCoord.xy); j=(float(((g.x^g.y)&1)<<3|(g.y&1)<<2|(((g.x^g.y)>>1)&1)<<1|((g.y>>1)&1))+.5)/16.; } // sixteen depths over 4 by 4 pixels, which the next pass averages away exactly
      if(k>0.) for(int i=0;i<20;i++){ float t=(float(i)+j)/20.; t=end*t*sqrt(t); float dt=t-last; last=t; vec3 p=c+w*t; if(p.y<-.5) break;
        float dn=(uFog.x*.6+uFog.y*exp(-max(p.y,0.)/uFog.z))*(.35+1.3*texture(uNoise,p.xz*.0011+vec2(uTime*.0016,p.y*.0021)).r);
        vec4 q=sw*vec4(p,1.); float s=1.; if(max(abs(q.x-.5),abs(q.y-.5))<.49&&q.z<1.) s=texture(sm,vec3(q.xy,q.z-.0004));
        tau+=dn*dt; sum+=s*dn*dt*exp(-tau); }
      o=vec4(min(uSunCol*(sum*ph*k),vec3(12.)),L); }`, { z: { value: null }, sm: { value: null }, sw: { value: new THREE.Matrix4() }, cw: { value: new THREE.Matrix4() }, ip: { value: new THREE.Vector2() }, io: { value: new THREE.Vector2() }, near: { value: 0.5 }, far: { value: 1 }, k: { value: 0 }, uTime: U.uTime, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uFog: U.uFog, uNoise: U.uNoise });
  private mRaysBlur = pass(`out vec4 o; uniform highp sampler2D s; void main(){ ivec2 c=ivec2(gl_FragCoord.xy), m=textureSize(s,0)-1; float L=texelFetch(s,c,0).a, w=0.; vec3 a=vec3(0.);
      for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){ vec4 q=texelFetch(s,clamp(c+ivec2(x,y),ivec2(0),m),0); float k=1./(.02+abs(q.a-L)/L); a+=q.rgb*k; w+=k; } o=vec4(a/w,L); }`, { s: { value: null } });
  /** Contact shade: how much of the space just above a surface is taken up by its neighbours. */
  private mAo = pass(`out vec4 o; uniform highp sampler2D z; uniform vec2 ip, io, px; uniform float near, far;
    float D(vec2 q){ float d=texture(z,q).r; return near*far/(far-d*(far-near)); } vec3 V(vec2 q){ return vec3((q*2.-1.+io)*ip,-1.)*D(q); }
    void main(){ vec3 P=V(vUv); float L=-P.z; if(L>170.){ o=vec4(1.,L,0.,1.); return; }
      vec3 r=V(vUv+vec2(px.x,0.))-P, l=P-V(vUv-vec2(px.x,0.)), u=V(vUv+vec2(0.,px.y))-P, d=P-V(vUv-vec2(0.,px.y));
      vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d)); float R=clamp(L*.028,.35,2.6), s=min(R/(L*ip.y*2.),.12);
      ivec2 g=ivec2(gl_FragCoord.xy)&3; float a=float((g.x*5+g.y*3+g.x*g.y*2)&15)*.3927, sum=0.;
      for(int i=0;i<10;i++){ float t=(float(i)+.5+.06*float((g.x+g.y*4)&7))/10.5; a+=2.39996; vec2 q=vUv+vec2(cos(a)*ip.y/ip.x,sin(a))*t*s; vec3 e=V(q)-P; float m=dot(e,e); sum+=max(0.,dot(e,N)-.012*L*.1-.02*R)*smoothstep(R*R,R*R*.2,m)/(m+.02*R*R); }
      o=vec4(mix(clamp(1.-sum*R*.36,0.,1.),1.,smoothstep(70.,170.,L)),L,0.,1.); }`, { z: { value: null }, ip: { value: new THREE.Vector2() }, io: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() }, near: { value: 0.5 }, far: { value: 1 } });
  private mAoBlur = pass(`out vec4 o; uniform highp sampler2D s; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float L=texelFetch(s,c,0).g, a=0., w=0.; ivec2 m=textureSize(s,0)-1;
      for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){ vec2 q=texelFetch(s,clamp(c+ivec2(x,y),ivec2(0),m),0).rg; float k=1./(.004+abs(q.g-L)/L); a+=q.r*k; w+=k; } o=vec4(a/w,L,0.,1.); }`, { s: { value: null } });
  private mDof = pass(`out vec4 o; uniform sampler2D s; uniform highp sampler2D z; uniform vec2 px; uniform float focus, amt, near, far; ${NOISE}
    float D(vec2 q){ float d=texture(z,q).r; return near*far/(far-d*(far-near)); }
    float coc(float d){ return clamp((d-focus)/d*amt,-1.,1.); }
    void main(){ float d0=D(vUv), c0=coc(d0); vec3 c=texture(s,vUv).rgb; float w=1.; float a=0.;
      for(int i=1;i<44;i++){ float f=sqrt(float(i)/44.); /* an even spiral: no noise, so nothing crawls */ a+=2.39996; vec2 q=vUv+vec2(cos(a),sin(a))*f*13.*px; float dq=D(q),k=abs(coc(dq)); if(dq>d0) k=min(k,abs(c0)*1.0+.0); float m=smoothstep(f-.12,f+.12,k); vec3 t=min(texture(s,q).rgb,vec3(9.)); c+=t*m; w+=m; }
      o=vec4(c/w,abs(c0)); }`, { s: { value: null }, z: { value: null }, px: { value: new THREE.Vector2() }, focus: { value: 50 }, amt: { value: 0 }, near: { value: 0.5 }, far: { value: 12000 } });
  /** Forty-three taps leave gaps, and glitter falls through them as a weave. A second, small ring closes them. */
  private mDof2 = pass(`out vec4 o; uniform sampler2D s; uniform vec2 px; void main(){ vec4 a=texture(s,vUv); vec3 c=a.rgb; float w=1.; for(int i=0;i<8;i++){ float t=float(i)*.7854+.3; vec4 q=texture(s,vUv+vec2(cos(t),sin(t))*px*(i%2==0?2.7:1.5)*a.a); float k=step(.12,q.a)*min(1.,q.a/max(a.a,.01)); c+=q.rgb*k; w+=k; } o=vec4(c/w,1.); }`, { s: { value: null }, px: { value: new THREE.Vector2() } });
  private final = pass(`out vec4 o; uniform sampler2D s,b; uniform highp sampler2D ry,ao,z; uniform vec3 lift,gain; uniform float ex,sat,bk,asp,vig,near,far,aoK; uniform vec4 wet; uniform vec2 lens; uniform vec3 uSunDir,uSunCol; ${NOISE}${SKY}
    // reads a small picture without letting it bleed over the edge of anything nearer or further
    float soft=0.; vec4 fit(sampler2D m,float L,int c){ ivec2 S=textureSize(m,0); vec2 q=vUv*vec2(S)-.5, f=fract(q); ivec2 i=ivec2(floor(q)); vec4 a=vec4(0.); float w=0.;
      for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec4 v=texelFetch(m,clamp(i+ivec2(x,y),ivec2(0),S-1),0); float d=c==1?v.g:v.a, k=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y)/(.01+soft+abs(d-L)/L)+1e-5; a+=v*k; w+=k; } return a/w; }
    // ACES filmic: the fitted RRT and ODT by Stephen Hill
    vec3 aces(vec3 c){
      const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      c=I*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(O*c,0.,1.); }
    void main(){ vec2 q=vUv-.5; float r2=dot(q*vec2(asp,1.),q*vec2(asp,1.))/(.25*(asp*asp+1.)); vec2 ca=q*r2*.0016;
      vec3 c=vec3(texture(s,vUv+ca).r,texture(s,vUv).g,texture(s,vUv-ca).b);
      float d=texture(z,vUv).r, L=near*far/(far-d*(far-near));
      soft=smoothstep(.08,.4,abs(L-lens.x)/L*lens.y);
      if(aoK>0.){ float A=mix(fit(ao,L,1).r,1.,soft); soft*=20.; /* shade is worked out sharp, so it has no place on what is out of focus */ c*=mix(vec3(1.),mix(vec3(A),vec3(1.),.12*vec3(1.2,.95,.8)),aoK*(1.-smoothstep(1.,4.,max(c.r,max(c.g,c.b))*ex))); } // a lamp doesn't fall into its own shade
      if(wet.a>0.) c=mix(c,wet.rgb*(sky(vec3(0.,1.,0.),7.5)+uSunCol*.25*max(uSunDir.y,.1)),wet.a*(1.-exp(-L*.05))); // head under water
      vec3 air=fit(ry,L,3).rgb; if(soft>0.){ vec3 e=vec3(0.); vec2 px=1./vec2(textureSize(ry,0)); for(int i=0;i<12;i++){ float t=float(i)*2.4; e+=texture(ry,vUv+vec2(cos(t),sin(t))*sqrt((float(i)+.5)/12.)*3.*px).rgb; } air=mix(air,e/12.,min(1.,soft*.1)); }
      c+=air*(1.-wet.a)+texture(b,vUv).rgb*bk; c*=ex*(1.-vig*r2*r2*.55); c*=gain; c=aces(c); c+=lift*(1.-c)*(1.-c);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),l+(c-l)*sat);
      c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
      o=vec4(c,1.); }`,
    { s: { value: null }, b: { value: null }, ry: { value: null }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, ex: { value: 1 }, sat: { value: 1 }, bk: { value: 0.06 }, asp: { value: 1.7 }, vig: { value: 0.8 }, ao: { value: null }, z: { value: null }, near: { value: 0.5 }, far: { value: 1 }, aoK: { value: 0 }, wet: { value: new THREE.Vector4() }, lens: { value: new THREE.Vector2() }, ...U });
  /**
   * The world is drawn at whatever size the machine can hold, then rebuilt at the screen's own size: edges are found and
   * followed (AMD FSR 1, MIT), so a smaller picture doesn't come out as a blurred one.
   */
  private mUp = pass(`out vec4 o; uniform sampler2D s; uniform float t, fade; ${NOISE}
    void put(vec3 c){ float y=dot(c,vec3(.2126,.7152,.0722)); c+=(h12(gl_FragCoord.xy+fract(t)*vec2(311.,173.))-.5)*.014*(1.-y*.6); o=vec4(c*fade,1.); } float Y(vec3 c){ return c.b*.5+(c.r*.5+c.g); }
    void set(inout vec2 dir,inout float len,float w,float A,float B,float C,float D,float E){ float dc=D-C,cb=C-B,lx=max(abs(dc),abs(cb)),dx=D-B; dir.x+=dx*w; lx=clamp(abs(dx)/max(lx,1e-5),0.,1.); len+=lx*lx*w; float ec=E-C,ca=C-A,ly=max(abs(ec),abs(ca)),dy=E-A; dir.y+=dy*w; ly=clamp(abs(dy)/max(ly,1e-5),0.,1.); len+=ly*ly*w; }
    void tap(inout vec3 a,inout float W,vec2 off,vec2 dir,vec2 len,float lob,float clp,vec3 c){ vec2 v=vec2(dot(off,dir),dot(off,vec2(-dir.y,dir.x)))*len; float d=min(dot(v,v),clp),b=.4*d-1.,g=lob*d-1.; b*=b; g*=g; b=1.5625*b-.5625; float w=b*g; a+=c*w; W+=w; }
    void main(){ vec2 S=vec2(textureSize(s,0)),pp=vUv*S-.5,fp=floor(pp); pp-=fp; ivec2 p=ivec2(fp),M=ivec2(S)-1;
      #define T(x,y) texelFetch(s,clamp(p+ivec2(x,y),ivec2(0),M),0).rgb
      vec3 f=T(0,0),g=T(1,0),j=T(0,1),k=T(1,1); { vec3 d=max(max(f,g),max(j,k))-min(min(f,g),min(j,k)); if(max(d.r,max(d.g,d.b))<.03){ put(mix(mix(f,g,pp.x),mix(j,k,pp.x),pp.y)); return; } } // nothing here to sharpen
      vec3 b=T(0,-1),c=T(1,-1),e=T(-1,0),h=T(2,0),i=T(-1,1),l=T(2,1),n=T(0,2),q=T(1,2);
      float bL=Y(b),cL=Y(c),eL=Y(e),fL=Y(f),gL=Y(g),hL=Y(h),iL=Y(i),jL=Y(j),kL=Y(k),lL=Y(l),nL=Y(n),qL=Y(q); vec2 dir=vec2(0.); float len=0.;
      set(dir,len,(1.-pp.x)*(1.-pp.y),bL,eL,fL,gL,jL); set(dir,len,pp.x*(1.-pp.y),cL,fL,gL,hL,kL); set(dir,len,(1.-pp.x)*pp.y,fL,iL,jL,kL,nL); set(dir,len,pp.x*pp.y,gL,jL,kL,lL,qL);
      float r=dot(dir,dir); dir=r<3.05e-5?vec2(1.,0.):dir/sqrt(r); len*=.5; len*=len; float st=1./max(abs(dir.x),abs(dir.y)); vec2 L2=vec2(1.+(st-1.)*len,1.-.5*len); float lob=.5-.29*len,clp=1./lob; vec3 a=vec3(0.); float W=0.;
      tap(a,W,vec2(0,-1)-pp,dir,L2,lob,clp,b); tap(a,W,vec2(1,-1)-pp,dir,L2,lob,clp,c); tap(a,W,vec2(-1,1)-pp,dir,L2,lob,clp,i); tap(a,W,vec2(0,1)-pp,dir,L2,lob,clp,j); tap(a,W,-pp,dir,L2,lob,clp,f); tap(a,W,vec2(-1,0)-pp,dir,L2,lob,clp,e);
      tap(a,W,vec2(1,1)-pp,dir,L2,lob,clp,k); tap(a,W,vec2(2,1)-pp,dir,L2,lob,clp,l); tap(a,W,vec2(2,0)-pp,dir,L2,lob,clp,h); tap(a,W,vec2(1,0)-pp,dir,L2,lob,clp,g); tap(a,W,vec2(1,2)-pp,dir,L2,lob,clp,q); tap(a,W,vec2(0,2)-pp,dir,L2,lob,clp,n);
      put(clamp(a/W,min(min(f,g),min(j,k)),max(max(f,g),max(j,k)))); }`, { s: { value: null }, t: U.uTime, fade: { value: 1 } });
  private mSharp = pass(`out vec4 o; uniform sampler2D s; uniform float k;
    void main(){ ivec2 p=ivec2(gl_FragCoord.xy),M=textureSize(s,0)-1;
      #define T(x,y) texelFetch(s,clamp(p+ivec2(x,y),ivec2(0),M),0).rgb
      vec3 b=T(0,-1),d=T(-1,0),e=T(0,0),f=T(1,0),h=T(0,1), mn=min(min(b,d),min(f,h)), mx=max(max(b,d),max(f,h)), lo=mn/(4.*mx+1e-4), hi=(1.-mx)/(4.*mn-4.-1e-4), l3=max(-lo,hi); float l=max(-.1875,min(max(l3.r,max(l3.g,l3.b)),0.))*k; vec3 c=(l*(b+d+f+h)+e)/(4.*l+1.); o=vec4(clamp(c,0.,1.),1.); }`, { s: { value: null }, k: { value: 0.8 } });
  private same = false; private small!: THREE.WebGLRenderTarget; private big!: THREE.WebGLRenderTarget;
  focus = 60;
  dof = 0;
  fade = 1;
  occlusion = 0.9;
  /** Set by the world when the machine is struggling: 1 drops the second set of samples, 2 the lit fog and contact shade as well. */
  lean = 0;
  /** The iris closing a little when she turns into the sun. */
  iris = 1;
  /** 1 when the lens is under the surface, and the colour down there. */
  under = 0; water = new THREE.Color();

  constructor(private r: THREE.WebGLRenderer, public samples: number, private rich: boolean) {}

  setSize(w: number, h: number, W: number, H: number) {
    [this.small, this.big, this.scene, this.dofRT, this.dof2, ...this.rays, ...this.ao, ...this.mips].forEach((t) => t?.dispose());
    const flat = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.small = new THREE.WebGLRenderTarget(w, h, flat); this.big = new THREE.WebGLRenderTarget(w, h, flat); this.same = w === W && h === H;
    const z = new THREE.DepthTexture(w, h, THREE.FloatType);
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.lean ? 0 : this.samples, depthTexture: z });
    this.dofRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    this.dof2 = undefined; // only made where the lens is ever open
    const raw = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.rays = [0, 1].map(() => new THREE.WebGLRenderTarget(this.rich ? w >> 2 : 4, this.rich ? h >> 2 : 4, { type: THREE.HalfFloatType, ...raw }));
    this.ao = [0, 1].map(() => new THREE.WebGLRenderTarget(this.rich ? w >> 1 : 4, this.rich ? h >> 1 : 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, ...raw }));
    this.mips = [];
    for (let i = 0; i < 7; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.mips.push(new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })); }
  }

  render(cam: THREE.PerspectiveCamera, m: Mood, sun: THREE.DirectionalLight) {
    const { r } = this;
    const z = this.scene.depthTexture!;
    let src: THREE.Texture = this.scene.texture;
    if (this.dof > 0.001) {
      const u = this.mDof.uniforms;
      u.s.value = src; u.z.value = z; u.px.value.set(1 / this.scene.width, 1 / this.scene.height).multiplyScalar(this.scene.height / 900); u.focus.value = this.focus; u.amt.value = this.dof; u.near.value = cam.near; u.far.value = cam.far;
      blit(r, this.mDof, this.dofRT);
      this.dof2 ??= new THREE.WebGLRenderTarget(this.scene.width, this.scene.height, { type: THREE.HalfFloatType, depthBuffer: false }); this.mDof2.uniforms.s.value = this.dofRT.texture; this.mDof2.uniforms.px.value.copy(u.px.value); blit(r, this.mDof2, this.dof2);
      src = this.dof2.texture;
    }
    this.down.uniforms.ex.value = m.exposure * this.iris;
    let s = src, w = this.scene.width, h = this.scene.height;
    this.mips.forEach((t, i) => { const u = this.down.uniforms; u.s.value = s; u.px.value.set(1 / w, 1 / h); u.first.value = i === 0 ? 1 : 0; blit(r, this.down, t); s = t.texture; w = t.width; h = t.height; });
    const auto = r.autoClear;
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.up.uniforms, t = this.mips[i]; u.s.value = t.texture; u.px.value.set(1 / t.width, 1 / t.height); u.k.value = 0.95; blit(r, this.up, this.mips[i - 1]); }
    r.autoClear = auto;
    const ty = Math.tan((cam.fov * Math.PI) / 360), sm = sun.shadow.map?.depthTexture, on = this.rich && !!sm && this.lean < 2;
    if (on) {
      const e = cam.projectionMatrix.elements; this.mRays.uniforms.io.value.set(e[8], e[9]); this.mAo.uniforms.io.value.set(e[8], e[9]);
      const u = this.mRays.uniforms; u.z.value = z; u.sm.value = sm; u.sw.value.copy(sun.shadow.matrix); u.cw.value.copy(cam.matrixWorld); u.ip.value.set(ty * cam.aspect, ty); u.near.value = cam.near; u.far.value = cam.far; u.k.value = m.rays;
      blit(r, this.mRays, this.rays[0]); this.mRaysBlur.uniforms.s.value = this.rays[0].texture; blit(r, this.mRaysBlur, this.rays[1]);
      const a = this.mAo.uniforms; a.z.value = z; a.ip.value.set(ty * cam.aspect, ty); a.px.value.set(1 / this.ao[0].width, 1 / this.ao[0].height); a.near.value = cam.near; a.far.value = cam.far;
      blit(r, this.mAo, this.ao[0]); this.mAoBlur.uniforms.s.value = this.ao[0].texture; blit(r, this.mAoBlur, this.ao[1]);
    }
    const f = this.final.uniforms;
    f.s.value = src; f.b.value = this.mips[0].texture; f.ry.value = this.rays[1].texture; f.lens.value.set(this.focus, this.dof > 0.001 ? this.dof : 0); f.wet.value.set(...this.water.toArray(), this.under); f.lift.value.fromArray(m.lift); f.gain.value.fromArray(m.gain);
    f.ex.value = m.exposure * this.iris; f.sat.value = m.sat; f.bk.value = m.bloom / 2; f.asp.value = this.scene.width / this.scene.height; f.ao.value = this.ao[1].texture; f.z.value = z; f.near.value = cam.near; f.far.value = cam.far; f.aoK.value = on ? this.occlusion : 0;
    blit(r, this.final, this.small);
    const sh = this.mSharp.uniforms, up = this.mUp.uniforms; sh.s.value = this.small.texture; sh.k.value = this.same ? 0.45 : 0.85; blit(r, this.mSharp, this.big); // sharpened while it is still small
    up.s.value = this.big.texture; up.fade.value = this.fade; blit(r, this.mUp, null); // and only once at the size of the screen
  }
}
