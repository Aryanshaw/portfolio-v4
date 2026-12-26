import * as THREE from "three";
import { U, SKY, RAW_NOISE as NOISE, blit, clamp, pass, smooth } from "./shared";
import type { Mood } from "./moods";
import type { Ocean } from "./ocean";
import { LENGTHS, RING } from "./waves";

/** Where the fog is cut into four, in metres out. */
const FAR = [0, 14, 45, 140, 600];

// ACES filmic: the fitted RRT and ODT by Stephen Hill
const ACES = `vec3 aces(vec3 c){ const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      c=I*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(O*c,0.,1.); }`;

/** The "lens": bloom, contact shade, lit fog, focus, film response and grade, in one place. */
export class Post {
  scene!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private rays: THREE.WebGLRenderTarget[] = [];
  private ao: THREE.WebGLRenderTarget[] = [];
  private dofRT?: THREE.WebGLRenderTarget; private dof2?: THREE.WebGLRenderTarget;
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
  /** The colours a fog bank takes from the sky round it, after the film has seen it: overhead, towards the light, and away from it. Three pixels, that remember: whatever the sky does behind the fog, these only drift. */
  private mTint = pass(`out vec4 o; uniform sampler2D was; uniform float k,ex; uniform vec3 gain,uSunDir,uSunCol; ${NOISE}${SKY} ${ACES}
    void main(){ int n=int(gl_FragCoord.x); vec3 c=vec3(0.); vec2 h=normalize(uSunDir.xz+1e-4);
      if(n==0){ for(int i=0;i<6;i++){ float a=float(i)*1.0472; c+=sky(normalize(vec3(cos(a),.18,sin(a))),7.); } c=c/6.*.75+sky(vec3(0.,1.,0.),7.5)*.35; }
      else { float s=n==1?1.:-1.; for(int i=0;i<3;i++){ vec2 q=h*s+vec2(-h.y,h.x)*(float(i)-1.)*(n==1?.35:.9); c+=min(sky(normalize(vec3(q.x,.1,q.y)),6.),vec3(4.)); } c/=3.; if(n==1) c+=uSunCol*.035; }
      c=aces(min(c*ex*gain,vec3(1.1))); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,.58+.42*smoothstep(.02,.3,l)); o=vec4(mix(texelFetch(was,ivec2(n,0),0).rgb,c,k),1.); }`, { ...U, was: { value: null }, k: { value: 1 }, ex: { value: 1 }, gain: { value: new THREE.Vector3() } });
  private tint = [0, 1].map(() => new THREE.WebGLRenderTarget(3, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  /**
   * The bank itself, walked through at a sixth of the picture's size. It knows nothing of what stands in it: how much fog hangs in each of four stretches of the
   * way out, and how much light gets into it there. The last pass adds them up as far as whatever it is looking at, so a rope is cut out of the fog as sharp as a hull.
   */
  private mBank = pass(`layout(location=0) out vec4 A; layout(location=1) out vec4 B; uniform sampler2D uNoise; uniform vec3 E,Ls; uniform mat3 M; uniform vec2 ip,io; uniform float bank,t,far0;
    vec2 D(vec3 p,float o){ float y=max(p.y,0.); vec2 q=p.xz; float a=textureLod(uNoise,q*.00052+vec2(y*.0009,-y*.0007)+t*vec2(.0011,.0004),o).r, b=textureLod(uNoise,mat2(.8,.6,-.6,.8)*q*.0017+vec2(-y*.0024,y*.0033)-t*vec2(.0016,-.0021),o).r;
      float n=a*.6+b*.4, low=exp(-max(0.,y-34.*(n-.44))/9.); n=smoothstep(.37,.62,n+.05*low-.05*smoothstep(18.,70.,y)); return vec2((.26+.74*low)*(.1+1.7*n),n); } // it lies on the water, and its top heaves
    void main(){ vec3 w=M*vec3((vUv*2.-1.+io)*ip,-1.); w=normalize(w); vec4 a_,b_,e0=vec4(${FAR.slice(0, 4).map((v) => v.toFixed(1)).join()}), e1=vec4(${FAR.slice(1).map((v) => v.toFixed(1)).join()});
      for(int k=0;k<4;k++){ float d=0.,l=0.; int n=k<2?4:5; for(int i=0;i<n;i++){ float s=mix(e0[k],e1[k],(float(i)+.5)/float(n)); vec3 p=E+w*min(s,E.y/max(1e-4,-w.y)); /* no further than the water */ float o=2.6+max(0.,log2(s*.011)); vec2 a=D(p,o); if(k==3) a.x=max(a.x,.12+.55*exp(-max(p.y,0.)/40.)); /* no gap ever goes as far as the horizon */ a.x*=smoothstep(far0*.4,far0+1.,s);
          float sh=D(p+Ls*16.+vec3(0.,7.,0.),o).y; d+=a.x; l+=a.x*(.17+.7*exp(-2.6*sh)*(1.15-.5*a.y)+.42*smoothstep(-4.,46.,p.y)); } a_[k]=d/float(n); b_[k]=l/max(d,1e-4); } A=a_; B=b_; }`,
    { uNoise: U.uNoise, E: { value: new THREE.Vector3() }, Ls: { value: new THREE.Vector3(0, 0.3, -1) }, M: { value: new THREE.Matrix3() }, ip: { value: new THREE.Vector2() }, io: { value: new THREE.Vector2() }, bank: { value: 0 }, t: U.uTime, far0: { value: 0 } });
  private fog?: THREE.WebGLRenderTarget;
  private final = pass(`out vec4 o; uniform sampler2D s,b,tint,fd,fl; uniform mat3 M; uniform vec3 Ls; uniform vec2 ip,io; uniform float bank,thick,wall; uniform highp sampler2D ry,ao,z; uniform vec3 lift,gain; uniform float ex,sat,bk,asp,vig,near,far,aoK; uniform vec4 wet; uniform vec2 lens; uniform vec3 uSunDir,uSunCol; ${NOISE}${SKY}
    // reads a small picture without letting it bleed over the edge of anything nearer or further
    float soft=0.; vec4 fit(sampler2D m,float L,int c){ ivec2 S=textureSize(m,0); vec2 q=vUv*vec2(S)-.5, f=fract(q); ivec2 i=ivec2(floor(q)); vec4 a=vec4(0.); float w=0.;
      for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec4 v=texelFetch(m,clamp(i+ivec2(x,y),ivec2(0),S-1),0); float d=c==1?v.g:v.a, k=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y)/(.01+soft+abs(d-L)/L)+1e-5; a+=v*k; w+=k; } return a/w; }
    ${ACES}
    void main(){ vec2 q=vUv-.5; float r2=dot(q*vec2(asp,1.),q*vec2(asp,1.))/(.25*(asp*asp+1.)); vec2 ca=q*r2*.0016;
      vec3 c=vec3(texture(s,vUv+ca).r,texture(s,vUv).g,texture(s,vUv-ca).b);
      float d=texture(z,vUv).r, L=near*far/(far-d*(far-near));
      soft=smoothstep(.08,.4,abs(L-lens.x)/L*lens.y);
      if(aoK>0.){ float A=mix(fit(ao,L,1).r,1.,soft); soft*=20.; /* shade is worked out sharp, so it has no place on what is out of focus */ c*=mix(vec3(1.),mix(vec3(A),vec3(1.),.12*vec3(1.2,.95,.8)),aoK*(1.-smoothstep(1.,4.,max(c.r,max(c.g,c.b))*ex))); } // a lamp doesn't fall into its own shade
      if(wet.a>0.) c=mix(c,wet.rgb*(sky(vec3(0.,1.,0.),7.5)+uSunCol*.25*max(uSunDir.y,.1)),wet.a*(1.-exp(-L*.05))); // head under water
      vec3 air=fit(ry,L,3).rgb; if(soft>0.){ vec3 e=vec3(0.); vec2 px=1./vec2(textureSize(ry,0)); for(int i=0;i<12;i++){ float t=float(i)*2.4; e+=texture(ry,vUv+vec2(cos(t),sin(t))*sqrt((float(i)+.5)/12.)*3.*px).rgb; } air=mix(air,e/12.,min(1.,soft*.1)); }
      c+=air*(1.-wet.a)+texture(b,vUv).rgb*bk; c*=ex*(1.-vig*r2*r2*.55); c*=gain; c=aces(c); c+=lift*(1.-c)*(1.-c);
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),l+(c-l)*sat);
      if(bank>.001){ // the fog bank, as far as whatever this pixel sees
        vec3 v=vec3((vUv*2.-1.+io)*ip,-1.); float len=min(L*length(v),${FAR[4].toFixed(1)}), T=1., deep=0.; vec4 D=texture(fd,vUv)*thick, G=texture(fl,vUv), e0=vec4(${FAR.slice(0, 4).map((v) => v.toFixed(1)).join()}), e1=vec4(${FAR.slice(1).map((v) => v.toFixed(1)).join()}); vec2 lit=vec2(0.), all=lit; float U=1., shut=smoothstep(.93,.984,bank);
        for(int k=0;k<4;k++){ float q=D[k]*max(0.,min(len,e1[k])-e0[k]), a=exp(-q), b_=exp(-D[k]*(e1[k]-e0[k])); lit+=T*(1.-a)*vec2(G[k],1.); T*=a; deep+=q; all+=U*(1.-b_)*vec2(G[k],1.); U*=b_; }
        float g=mix(lit.x/max(lit.y,1e-3),all.x/max(all.y,1e-3),shut) /* once it has closed, not even its light tells what is behind it */, mu=dot(normalize(M*v),Ls), a=mix(1.-T*exp(-deep*wall),1.,shut) /* as it closes it thickens right up to the lens, so that shutting altogether is only the last breath of it */; vec3 up=texelFetch(tint,ivec2(0),0).rgb, to=texelFetch(tint,ivec2(1,0),0).rgb, off=texelFetch(tint,ivec2(2,0),0).rgb;
        vec3 f=mix(mix(off,up,.5),to,smoothstep(-.5,1.,mu)*.75)*(.36+1.16*g)+to*((pow(max(0.,mu),5.)*.22+pow(max(0.,mu),40.)*.4)*g); { float k=smoothstep(.12,.42,bank)*step(L,far*.5), y=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(y),c,1.-.3*k)*(1.-.4*k)/(1.+2.2*k*y); } /* no sun gets in here: what stands in it goes dark */ c=mix(c,min(f,vec3(1.)),a); }
      c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
      o=vec4(c,1.); }`,
    { s: { value: null }, b: { value: null }, tint: { value: null }, fd: { value: null }, fl: { value: null }, M: { value: new THREE.Matrix3() }, Ls: { value: new THREE.Vector3() }, ip: { value: new THREE.Vector2() }, io: { value: new THREE.Vector2() }, bank: { value: 0 }, thick: { value: 0 }, wall: { value: 0 }, ry: { value: null }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, ex: { value: 1 }, sat: { value: 1 }, bk: { value: 0.06 }, asp: { value: 1.7 }, vig: { value: 0.8 }, ao: { value: null }, z: { value: null }, near: { value: 0.5 }, far: { value: 1 }, aoK: { value: 0 }, wet: { value: new THREE.Vector4() }, lens: { value: new THREE.Vector2() }, ...U });
  /**
   * Every frame is drawn a fraction of a pixel away from the last one and laid over the ones before, each point followed back to
   * where it stood. A rope a third of a pixel wide comes out whole, leaves stop sparkling, and a smaller picture fills in to the screen's own size.
   */
  /** How far each point of today's picture lets the older ones differ: the darkest and lightest of its neighbourhood, or, away from any edge, what the average and spread of it say. */
  private mBox = pass(`layout(location=0) out vec4 A; layout(location=1) out vec4 B; uniform sampler2D s; uniform highp sampler2D z;
    vec3 Y(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
    void main(){ ivec2 p=ivec2(gl_FragCoord.xy),M=textureSize(s,0)-1; vec3 m=vec3(0.),v=m,lo=vec3(9.),hi=vec3(-9.); float near=1.,away=0.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 g=clamp(p+ivec2(x,y),ivec2(0),M); vec3 c=Y(texelFetch(s,g,0).rgb); m+=c; v+=c*c; lo=min(lo,c); hi=max(hi,c); float d=texelFetch(z,g,0).r; near=min(near,d); away=max(away,d); }
      m/=9.; v=sqrt(max(v/9.-m*m,0.))*1.25+.004; lo-=.002; hi+=.002; if((1.-near)<=(1.-away)*1.12){ lo=max(lo,m-v); hi=min(hi,m+v); } // the edge of something, or a rope, may be one pixel in nine: the average would rub it out
      A=vec4(lo+vec3(0.,.5,.5),1.); B=vec4(hi+vec3(0.,.5,.5),1.); }`, { s: { value: null }, z: { value: null } }); private box!: THREE.WebGLRenderTarget;
  private mTaa = pass(`out vec4 o; uniform float H; uniform sampler2D s,h,lo,hi; uniform highp sampler2D z; uniform vec2 jit; uniform mat4 back,toHull,hullBack,inv,was; uniform float cut; uniform vec3 eye; uniform sampler2D d0,d1,e0,e1,k0,k1; uniform vec4 w0,w1,uRing[4],uRingWas[4]; ${RING}
    float K(sampler2D k,vec4 w,vec2 x){ vec2 q=(x-w.xy)/w.z+.5; return max(abs(q.x-.5),abs(q.y-.5))<.49?textureLod(k,q,0.).g:0.; }
    // water is carried up, down and along by the waves: find which water this is, and where it was
    vec4 sea(vec4 n,vec4 b,float near_){ vec4 w=inv*n; vec3 p=w.xyz/w.w; if(abs(p.y)>16.||distance(p,eye)>320.) return b; vec2 x=p.xz; vec3 d=vec3(0.);
      for(int i=0;i<2;i++){ d=textureLod(d0,x/${LENGTHS[0].toFixed(2)}+H,0.).xyz+textureLod(d1,x/${LENGTHS[1].toFixed(2)}+H,0.).xyz; x=p.xz-d.xz; } d.y+=K(k1,w1,x); if(uRing[0].w>0.) d.y+=ringH(uRing,x); if(abs(d.y-p.y)>near_) return b;
      vec3 e=textureLod(e0,x/${LENGTHS[0].toFixed(2)}+H,0.).xyz+textureLod(e1,x/${LENGTHS[1].toFixed(2)}+H,0.).xyz; e.y+=K(k0,w0,x); if(uRingWas[0].w>0.) e.y+=ringH(uRingWas,x); return was*vec4(p+e-d,1.); }
    vec3 Y(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 R(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
    vec3 old(vec2 uv,vec2 S){ vec2 p=uv*S,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(c-1.)/S,b=(c+w2/w)/S,d=(c+2.)/S; // Catmull-Rom, so what is carried over isn't softened a little more each time
      vec4 q=vec4(texture(h,vec2(b.x,a.y)).rgb,1.)*w.x*w0.y+vec4(texture(h,vec2(a.x,b.y)).rgb,1.)*w0.x*w.y+vec4(texture(h,b).rgb,1.)*w.x*w.y+vec4(texture(h,vec2(d.x,b.y)).rgb,1.)*w3.x*w.y+vec4(texture(h,vec2(b.x,d.y)).rgb,1.)*w.x*w3.y; return max(q.rgb/q.a,0.); }
    void main(){ vec2 S=vec2(textureSize(s,0)), q=(vUv+jit)*S; ivec2 p=ivec2(floor(q)), M=ivec2(S)-1; vec2 f=q-vec2(p)-.5; ivec2 g=ivec2(f.x<0.?-1:1,f.y<0.?-1:1);
      vec3 a=vec3(0.); float W=0.,near=1.; for(int i=0;i<4;i++){ ivec2 k=ivec2(i&1,i>>1)*g; vec2 d=vec2(k)-f; float w=exp(-2.6*dot(d,d)); a+=Y(texelFetch(s,clamp(p+k,ivec2(0),M),0).rgb)*w; W+=w; } a/=W;
      for(int i=0;i<5;i++) near=min(near,texelFetch(z,clamp(p+(i==0?ivec2(0):i==1?ivec2(1,0):i==2?ivec2(-1,0):i==3?ivec2(0,1):ivec2(0,-1)),ivec2(0),M),0).r);
      vec4 n=vec4(vUv*2.-1.,near*2.-1.,1.), l=toHull*n; l/=l.w; bool her=abs(l.x)<14.&&l.y>.4&&l.y<46.&&abs(l.z)<31.; vec4 b=(her?hullBack:back)*n; if(cut<.5) b=sea(n,b,her?.12:.3); vec2 u=b.xy/b.w*.5+.5; // she carries her own picture with her
      if(cut>.5||b.w<=0.||u!=clamp(u,0.,1.)){ o=vec4(R(a),1.); return; }
      float age=texture(h,u).a; vec2 T=vec2(textureSize(h,0)); float move=length((u-vUv)*T); p=clamp(p,ivec2(0),M);
      vec3 c=Y(old(u,T)), A=texelFetch(lo,p,0).rgb-vec3(0.,.5,.5), B=texelFetch(hi,p,0).rgb-vec3(0.,.5,.5), mid=(A+B)*.5, ext=(B-A)*.5+1e-4, k=abs((c-mid)/ext); float far=max(k.x,max(k.y,k.z)); if(far>1.) c=mid+(c-mid)/far; // only as far from today's picture as today's picture allows
      float near_=exp(-2.6*dot(f,f)), w=max(1./(age+1.),mix(.045,.1,min(1.,move*.1))*(.35+.65*near_)); o=vec4(R(mix(c,a,w)),min(age+1.,24.)); }`,
    { s: { value: null }, lo: { value: null }, hi: { value: null }, h: { value: null }, z: { value: null }, jit: { value: new THREE.Vector2() }, back: { value: new THREE.Matrix4() }, toHull: { value: new THREE.Matrix4() }, hullBack: { value: new THREE.Matrix4() }, inv: { value: new THREE.Matrix4() }, was: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, H: { value: 0 }, cut: { value: 1 } });
  /** The world as the shutter smears it: each point drawn out along the way it crossed the lens since the last frame. A quarter of the size, and the ship left out of it, as she travels with us. */
  private mPlate = pass(`out vec4 o; uniform sampler2D s; uniform highp sampler2D z; uniform mat4 toHull; uniform vec2 px; void main(){ vec3 c=(texture(s,vUv+px*vec2(-1.,-1.)).rgb+texture(s,vUv+px*vec2(1.,-1.)).rgb+texture(s,vUv+px*vec2(-1.,1.)).rgb+texture(s,vUv+px).rgb)*.25; float her=0.; for(int i=0;i<5;i++){ vec2 q=vUv+px*3.*(i==0?vec2(0.):i==1?vec2(1.,0.):i==2?vec2(-1.,0.):i==3?vec2(0.,1.):vec2(0.,-1.)); vec4 l=toHull*vec4(q*2.-1.,texture(z,q).r*2.-1.,1.); l/=l.w; if(abs(l.x)<13.&&l.y>1.2&&l.y<46.&&abs(l.z)<24.) her=1.; } o=vec4(c,1.-her); }`, { s: { value: null }, z: { value: null }, toHull: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() } });
  private mSmear = pass(`out vec4 o; uniform sampler2D s; uniform highp sampler2D z; uniform mat4 back; uniform float k,asp,how; void main(){ vec4 me=texture(s,vUv), b=back*vec4(vUv*2.-1.,texture(z,vUv).r*2.-1.,1.); vec2 v=b.w>0.?(vUv-(b.xy/b.w*.5+.5))*k:vec2(0.); float l=length(v*vec2(asp,1.)); if(l>.16) v*=.16/l; l=min(l,.16);
      vec3 c=vec3(0.); float w=1e-3; for(int i=0;i<13;i++){ float t=(float(i)-6.)/12.; vec4 q=texture(s,vUv+v*t); float g=q.a*(1.-.55*abs(t)*1.6); c+=q.rgb*g; w+=g; } vec2 r=(vUv-.5)*vec2(asp,1.); o=vec4(mix(me.rgb,c/w,step(.01,w)),me.a*smoothstep(.0025,.014,l)*smoothstep(.10,.62,length(r))*how); }`, { s: { value: null }, z: { value: null }, back: { value: new THREE.Matrix4() }, k: { value: 1 }, asp: { value: 1.7 }, how: { value: 0 } });
  private smear: THREE.WebGLRenderTarget[] = []; private at = 0; private idle = 0;
  /** How much the speed shows, 0 to 1, and how wet the glass is. */
  haste = 0; drops = 0;
  /** To the screen: a touch of edge (AMD RCAS, MIT) and film grain. */
  private mOut = pass(`out vec4 o; uniform sampler2D s,fast; uniform float t,k,haste,wet,asp; ${NOISE}
    void main(){ ivec2 p=ivec2(gl_FragCoord.xy),M=textureSize(s,0)-1;
      #define T(x,y) texelFetch(s,clamp(p+ivec2(x,y),ivec2(0),M),0).rgb
      vec3 b=T(0,-1),d=T(-1,0),e=T(0,0),f=T(1,0),h=T(0,1), mn=min(min(b,d),min(f,h)), mx=max(max(b,d),max(f,h)), lo=mn/(4.*mx+1e-4), hi=(1.-mx)/(4.*mn-4.-1e-4), l3=max(-lo,hi); float l=max(-.1875,min(max(l3.r,max(l3.g,l3.b)),0.))*k; vec3 c=clamp((l*(b+d+f+h)+e)/(4.*l+1.),0.,1.);
      if(haste>0.){ vec4 m=texture(fast,vUv); c=mix(c,m.rgb,m.a); }
      if(wet>0.){ // a few drops on the glass: each hangs, swells, and is blown off towards the rim
        vec2 g=vUv*vec2(asp,1.)*4.6; for(int j=0;j<2;j++){ vec2 q=g*(j==0?1.:2.3)+float(j)*7.3, i=floor(q), h=h22(i+float(j)*19.); float life=t*(.16+.22*h.x)+h.y*9., n=floor(life), a=fract(life); vec2 h2=h22(i+n*3.1+float(j)*5.); if(h2.x>wet*.30) continue; vec2 away=normalize((i+.5)/(j==0?1.:2.3)-vec2(asp,1.)*2.3+.01), at=.32+.36*h22(i+n*7.7)+away*.22*smoothstep(.5,1.,a)*vec2(1.,1.)-vec2(0.,.12*a*a); vec2 d=fract(q)-at; d*=1.+.16*vec2(sin(d.y*31.+h2.x*40.),sin(d.x*27.+h2.y*40.)); d.y*=.7+.35*h2.x; float R=(.035+.075*h2.y*h2.y)*smoothstep(0.,.12,a)*smoothstep(1.,.78,a), l=length(d)/max(R,1e-3); if(l<1.){ vec2 o_=-d*(1.5-l*l*.5)*.07/vec2(asp,1.); vec3 b_=texture(s,vUv+o_).rgb; c=mix(c,max(b_,c*.9)*(.98+.22*smoothstep(.3,-.9,d.y/R))+.035*smoothstep(.5,.0,length(d/R-vec2(-.3,.4))),smoothstep(1.,.5,l)*.85); } } }
      float y=dot(c,vec3(.2126,.7152,.0722)); c+=(h12(gl_FragCoord.xy+fract(t)*vec2(311.,173.))-.5)*.01*(1.-y*.6); o=vec4(c,1.); }`, { s: { value: null }, fast: { value: null }, haste: { value: 0 }, wet: { value: 0 }, asp: { value: 1.7 }, t: U.uTime, k: { value: 0.5 } });
  private small!: THREE.WebGLRenderTarget; private hist: THREE.WebGLRenderTarget[] = []; private hi = 0; private n = 0; private fresh = true;
  private vp = new THREE.Matrix4(); private was = new THREE.Matrix4(); private body = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private eye = new THREE.Vector3(); private look = new THREE.Vector3(); private v = new THREE.Vector3(); private e8 = 0; private e9 = 0;
  /** How far off is whatever lies under a point of the picture? The chip answers a few frames later, so that nobody waits for it. */
  private mAsk = pass(`out vec4 o; uniform highp sampler2D z; uniform vec2 q; uniform float near,far; void main(){ float d=texture(z,q).r; o=vec4(near*far/(far-d*(far-near)),0.,0.,1.); }`, { z: { value: null }, q: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 1 } });
  private askRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false }); private asked: { x: number; y: number } | null = null; private busy = false; private word = new Float32Array(4); told: { x: number; y: number; depth: number } | null = null;
  ask(x: number, y: number) { this.asked = { x, y }; }
  /** Drawn straight on the finished picture. */
  over: THREE.Object3D[] = [];
  /** Forget the last frames: the next one is somewhere else. */
  cut() { this.fresh = true; }
  /** Leans the lens by less than a pixel, a different way each frame. Undone by `render`. */
  jitter(cam: THREE.PerspectiveCamera) {
    const h = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; }, e = cam.projectionMatrix.elements, i = (this.n = (this.n % 24) + 1);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.e8 = e[8]; this.e9 = e[9]; const x = h(i, 2) / this.small.width, y = h(i, 3) / this.small.height;
    e[8] -= x * 2; e[9] -= y * 2; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); this.mTaa.uniforms.jit.value.set(x, y);
  }
  focus = 60;
  dof = 0;
  occlusion = 0.9;
  /** 0 clear air, 1 nothing but fog. */
  bank = 0;
  /** The iris closing a little when she turns into the sun. */
  iris = 1;
  /** 1 when the lens is under the surface, and the colour down there. */
  under = 0; water = new THREE.Color();

  constructor(private r: THREE.WebGLRenderer, public samples: number, private rich: boolean, ocean: Ocean) { Object.assign(this.mTaa.uniforms, ocean.moved); this.mTaa.uniforms.H.value = 0.5 / ocean.waves.n; }

  setSize(w: number, h: number, W: number, H: number) {
    [this.small, this.box, this.scene, this.dofRT, this.dof2, ...this.rays, ...this.ao, ...this.mips].forEach((t) => t?.dispose());
    this.small = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.box = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    if (this.hist[0]?.width !== W || this.hist[0].height !== H) { this.hist.forEach((t) => t.dispose()); this.fog?.dispose(); this.fog = undefined; this.hist = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false })); this.fresh = true; } // kept when only the drawing size changes, so nobody sees it change
    const z = new THREE.DepthTexture(w, h, THREE.FloatType);
    const small = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } as const; // as bright as half floats, in half the memory
    this.scene = new THREE.WebGLRenderTarget(w, h, { ...small, samples: this.samples, depthTexture: z });
    this.dofRT = this.dof2 = undefined; // only made where the lens is ever open
    const raw = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    const soft = Math.min(1, Math.sqrt(2e6 / (w * h))), a = w * soft, b = h * soft; // haze and soft shade gain nothing past what a two-megapixel picture gives them
    this.rays = [0, 1].map(() => new THREE.WebGLRenderTarget(this.rich ? a >> 2 : 4, this.rich ? b >> 2 : 4, { type: THREE.HalfFloatType, ...raw }));
    this.ao = [0, 1].map(() => new THREE.WebGLRenderTarget(this.rich ? a >> 1 : 4, this.rich ? b >> 1 : 4, { type: THREE.HalfFloatType, format: THREE.RGFormat, ...raw }));
    this.mips = [];
    for (let i = 0; i < 7; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.mips.push(new THREE.WebGLRenderTarget(w, h, { ...small, depthBuffer: false })); }
  }

  /**
   * The fog has a camera of its own. It goes where ours goes, but when ours jumps to another shot, or another sea, it stays where it was and comes round
   * slowly: so the cut happens behind a bank that never flinches. The light in it, and its colours, turn just as slowly.
   */
  private fogged(cam: THREE.PerspectiveCamera, m: Mood, ty: number) {
    const f = this.final.uniforms, b = this.mBank.uniforms, k = this.mTint.uniforms, F = this.eyes, e = cam.matrixWorld.elements, dt = clamp(U.uTime.value - F.t, 0, 0.1), S = U.uSunDir.value;
    const yaw = Math.atan2(-e[8], -e[10]), pitch = Math.asin(clamp(-e[9], -1, 1)), to = [e[13], pitch, ty * cam.aspect, ty, this.e8, this.e9]; F.t = U.uTime.value;
    if (this.clear_) { this.clear_ = false; F.yaw = yaw; F.off.fill(0); F.x = e[12]; F.z = e[14]; this.lit.copy(S); k.k.value = 1; }
    else {
      const dx = e[12] - F.px, dz = e[14] - F.pz; let dy = Math.atan2(Math.sin(yaw - F.py), Math.cos(yaw - F.py)); const jump = dx * dx + dz * dz > 16 || Math.abs(dy) > 0.3 || Math.abs(to[1] - F.was[1]) > 0.2;
      if (jump) { F.off.forEach((o, i) => (F.off[i] = o + F.was[i] - to[i])); dy = 0; } else { const a = F.yaw - F.py, c = Math.cos(a), s = Math.sin(a), q = this.calm ? 0.2 : 1; F.x += (dx * c + dz * s) * q; F.z += (dz * c - dx * s) * q; }
      F.yaw += dy; const q = Math.exp(-2.2 * dt); F.off.forEach((o, i) => (F.off[i] = o * q)); k.k.value = 1 - Math.exp(-1.35 * dt);
    }
    F.px = e[12]; F.pz = e[14]; F.py = yaw; F.was = to; const [y, p, tx, ty2, ox, oy] = to.map((v, i) => v + F.off[i]);
    { const a = F.yaw - yaw, c = Math.cos(a), s = Math.sin(a); this.v.set(S.x * c + S.z * s, S.y, S.z * c - S.x * s); this.lit.lerp(this.v, 1 - Math.exp(-1.6 * dt)).normalize(); }
    const c = Math.cos(F.yaw), s = Math.sin(F.yaw), cp = Math.cos(p), sp = Math.sin(p); (b.M.value as THREE.Matrix3).set(-c, -s * sp, -s * cp, 0, cp, -sp, s, -c * sp, -c * cp); f.M.value.copy(b.M.value);
    this.tint.reverse(); k.was.value = this.tint[1].texture; k.ex.value = m.exposure; k.gain.value.fromArray(m.gain); const { r } = this; blit(r, this.mTint, this.tint[0]);
    if (!this.fog) { const W = this.hist[0].width, H = this.hist[0].height, q = Math.min(0.25, Math.sqrt(126e3 / (W * H))); this.fog = new THREE.WebGLRenderTarget(Math.round(W * q), Math.round(H * q), { count: 2, type: THREE.HalfFloatType, depthBuffer: false }); }
    b.E.value.set(F.x, y, F.z); b.Ls.value.copy(this.lit); f.Ls.value.copy(this.lit); b.ip.value.set(tx, ty2); b.io.value.set(ox, oy); b.bank.value = this.bank; b.far0.value = 110 * (1 - smooth(this.bank, 0, 0.36)); blit(r, this.mBank, this.fog);
    f.tint.value = this.tint[0].texture; f.fd.value = this.fog.textures[0]; f.fl.value = this.fog.textures[1]; f.ip.value.set(ty * cam.aspect, ty); f.io.value.set(this.e8, this.e9); f.wall.value = 14 * Math.max(0, (this.bank - 0.6) / 0.4) ** 3; f.thick.value = 0.022 * smooth(this.bank, 0, 0.4) + 0.02 * smooth(this.bank, 0.5, 1);
  }
  private eyes = { t: 0, x: 0, z: 0, yaw: 0, px: 0, pz: 0, py: 0, was: [0, 0, 1, 1, 0, 0], off: [0, 0, 0, 0, 0, 0] }; private lit = new THREE.Vector3(); private clear_ = true;
  /** Someone who asked for less motion gets a bank that only thickens and thins. */
  calm = false;

  render(cam: THREE.PerspectiveCamera, m: Mood, sun: THREE.DirectionalLight, ship: THREE.Object3D) {
    const { r } = this;
    const z = this.scene.depthTexture!;
    let src: THREE.Texture = this.scene.texture;
    if (this.dof > 0.001) {
      const u = this.mDof.uniforms;
      u.s.value = src; u.z.value = z; u.px.value.set(1 / this.scene.width, 1 / this.scene.height).multiplyScalar(this.scene.height / 900); u.focus.value = this.focus; u.amt.value = this.dof; u.near.value = cam.near; u.far.value = cam.far;
      this.dofRT ??= new THREE.WebGLRenderTarget(this.scene.width, this.scene.height, { type: THREE.HalfFloatType, depthBuffer: false }); blit(r, this.mDof, this.dofRT);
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
    const ty = Math.tan((cam.fov * Math.PI) / 360), sm = sun.shadow.map?.depthTexture, on = this.rich && !!sm;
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
    f.bank.value = this.bank; if (this.bank > 0.001) this.fogged(cam, m, ty); else this.clear_ = true;
    blit(r, this.final, this.small);
    if (this.asked && !this.busy) { const a = this.asked, u2 = this.mAsk.uniforms; this.asked = null; this.busy = true; u2.z.value = z; u2.q.value.set(a.x * 0.5 + 0.5, a.y * 0.5 + 0.5); u2.near.value = cam.near; u2.far.value = cam.far; blit(r, this.mAsk, this.askRT); r.readRenderTargetPixelsAsync(this.askRT, 0, 0, 1, 1, this.word).then(() => { this.told = { ...a, depth: this.word[0] }; }).catch(() => undefined).finally(() => { this.busy = false; }); }
    // where each point was a frame ago, for the world and for the ship, which moves through it
    const q = this.mTaa.uniforms, now = this.hist[(this.hi ^= 1)], e = cam.projectionMatrix.elements, d = cam.getWorldDirection(this.v);
    if (d.dot(this.look) < 0.9 || cam.position.distanceToSquared(this.eye) > 16) this.fresh = true; this.look.copy(d); this.eye.copy(cam.position);
    this.inv.copy(this.vp).invert(); q.back.value.multiplyMatrices(this.was, this.inv); q.inv.value.copy(this.inv); q.was.value.copy(this.was); q.eye.value.copy(cam.position); const M = q.toHull.value.copy(ship.matrixWorld).invert().multiply(this.inv); q.hullBack.value.multiplyMatrices(this.was, this.body).multiply(M); this.was.copy(this.vp); this.body.copy(ship.matrixWorld);
    this.mBox.uniforms.s.value = this.small.texture; this.mBox.uniforms.z.value = z; blit(r, this.mBox, this.box); q.lo.value = this.box.textures[0]; q.hi.value = this.box.textures[1];
    q.s.value = this.small.texture; q.z.value = z; q.h.value = this.hist[this.hi ^ 1].texture; q.cut.value = this.fresh ? 1 : 0; this.fresh = false; blit(r, this.mTaa, now);
    e[8] = this.e8; e[9] = this.e9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const u = this.mOut.uniforms; u.haste.value = this.haste; u.wet.value = this.drops > 0.02 ? this.drops : 0; u.asp.value = now.width / now.height;
    if (this.haste > 0.01) {
      if (this.smear[0]?.width !== now.width >> 2) { this.smear.forEach((t) => t.dispose()); this.smear = [0, 1].map(() => new THREE.WebGLRenderTarget(now.width >> 2, now.height >> 2, { depthBuffer: false })); }
      const a = this.mPlate.uniforms, b = this.mSmear.uniforms, dt = clamp(U.uTime.value - this.at, 1 / 240, 0.1); a.s.value = now.texture; a.z.value = z; a.toHull.value.copy(q.toHull.value); a.px.value.set(1 / now.width, 1 / now.height); blit(r, this.mPlate, this.smear[0]);
      b.s.value = this.smear[0].texture; b.z.value = z; b.back.value.copy(q.back.value); b.k.value = 0.036 / dt; b.asp.value = u.asp.value; b.how.value = this.haste; blit(r, this.mSmear, this.smear[1]); u.fast.value = this.smear[1].texture;
    } else { u.haste.value = 0; if (this.smear.length && U.uTime.value - this.at > 0 && this.haste === 0 && ++this.idle > 1800) { this.smear.forEach((t) => t.dispose()); this.smear = []; this.idle = 0; } } if (this.haste > 0) this.idle = 0; this.at = U.uTime.value;
    u.s.value = now.texture; u.k.value = 0.88; blit(r, this.mOut, null);
    // rain falls too fast to leave anything behind in the last frames, so it goes on top
    const over = this.over.filter((o) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return this.bank < 0.02; }); if (over.length) { const auto2 = r.autoClear, mask = cam.layers.mask; r.autoClear = false; cam.layers.set(2); for (const o of over) r.render(o, cam); cam.layers.mask = mask; r.autoClear = auto2; }
  }
}
