import * as THREE from "three";
import { U, NOISE, RAW_NOISE, SKY, FOG, blit, clamp, damp, pass, smooth } from "./shared";
import { Waves, LENGTHS, RING, SHOAL, WIND, gains } from "./waves";
import { ISLES } from "./layout";
import { bowSpray } from "./fx";
import { prow, spindrift } from "./spray";

const LANDS = ISLES.length;

/**
 * Rings round the camera, close enough together to carry a wind wave out to 700 m. Most of the spokes stand where the camera looks.
 * Each vertex holds its place round the ring (-1..1), its distance, and the gap to the next ring.
 */
function disc(ang: number, step: number, wide: number) {
  const R = [0.5]; for (let r = 0.5; r < END; ) { r += r < 700 ? Math.min(wide, Math.max(0.05, r * step)) : wide * Math.pow(1.06, 1 + Math.log(r / 700) / Math.log(1.0075)); R.push(Math.min(r, END)); }
  const rings = R.length, pos = new Float32Array((ang * rings + 1) * 3), idx: number[] = [];
  for (let j = 0; j < rings; j++) for (let i = 0; i < ang; i++) {
    const o = (1 + j * ang + i) * 3, a0 = 1 + j * ang + i, a1 = 1 + j * ang + ((i + 1) % ang);
    pos[o] = ((i + (j % 2) * 0.5) / ang) * 2 - 1; pos[o + 1] = R[j]; pos[o + 2] = j ? R[j] - R[j - 1] : 0.5;
    if (j === 0) idx.push(0, a1, a0);
    else { const b0 = a0 - ang, b1 = a1 - ang; if (j % 2) idx.push(b0, b1, a0, b1, a1, a0); else idx.push(b0, a1, a0, b0, b1, a1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
const END = 9000;

export class Ocean {
  mesh: THREE.Mesh;
  waves: Waves;
  u: Record<string, THREE.IUniform>;
  private refl: THREE.WebGLRenderTarget;
  private vcam = new THREE.PerspectiveCamera();
  private wake: THREE.WebGLRenderTarget[];
  private mWake: THREE.RawShaderMaterial;
  private wakeC = new THREE.Vector2();
  private wi = 0; private owed = 0; private wakeBox = new THREE.Vector4();
  readonly wakeSize = 300;
  /** Places, up to eight, where something beats the water white: x, z, radius in metres, how hard. Shared with the sightings. */
  stir: THREE.Vector4[] = [];
  /** Where the waterspouts stand: x, z, how wide the foot is, how strong. */
  spouts = Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 1, 0));
  /** Where the bow was over the last two seconds, thirty to the second: place and force, then heading and speed. */
  private bow = new THREE.DataTexture(new Float32Array(64 * 2 * 4), 64, 2, THREE.RGBAFormat, THREE.FloatType);
  private slot = -1; private bowY = 0; private slam = 0;

  constructor(private r: THREE.WebGLRenderer, opts: { n: number; ang: number; step: number; wide: number; reflScale: number }) {
    this.waves = new Waves(r, opts.n);
    this.refl = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.reflScale = opts.reflScale;

    const foam = new THREE.WebGLRenderTarget(1024, 1024, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 8 });
    blit(r, pass(`out vec4 o; ${RAW_NOISE}
      float cell(vec2 p, float n){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 q=g+h22(mod(i+g,n))-f; float d=dot(q,q); if(d<a){b=a;a=d;}else if(d<b)b=d; } return sqrt(b)-sqrt(a); }
      void main(){ vec2 w=vec2(tn(vUv*6.,6.),tn(vUv*6.+3.,6.))-.5; w+=.5*(vec2(tn(vUv*17.,17.),tn(vUv*17.+7.,17.))-.5);
        float a=1.-smoothstep(.0,.32,cell(vUv*9.+w*1.3,9.)), b=1.-smoothstep(.0,.3,cell(vUv*24.+w*1.6,24.)), c=1.-smoothstep(0.,.35,cell(vUv*61.+w,61.));
        float n=.55*tn(vUv*5.,5.)+.3*tn(vUv*13.,13.)+.15*tn(vUv*37.,37.);
        float web=max(a*.95,max(b*.72,c*.45)); o=vec4(clamp(web*.62+n*.5-.08,0.,1.), clamp(b*.5+c*.5+n*.3-.1,0.,1.), n, 1.); }`, {}), foam);

    const wt = () => new THREE.WebGLRenderTarget(768, 768, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
    this.wake = [wt(), wt()];
    // foam, height, its speed, and air beaten into the water. The hull pushes the surface up ahead and leaves a hollow behind; the
    // waves it raises run at a third of the ship's own speed, which is what lays a wake open at Kelvin's 19.5 degrees.
    this.mWake = pass(`out vec4 o; uniform sampler2D prev; uniform vec2 shift; uniform float dt, size, speed, t; uniform vec4 ship, stir[8], poke; ${NOISE}
      void main(){ vec2 q=vUv+shift; vec2 e=vec2(1./768.,0.); vec4 z=vec4(0.); float rim=max(abs(vUv.x-.5),abs(vUv.y-.5)); if(rim>.496){ o=z; return; }
        vec4 p=texture(prev,q), n1=texture(prev,q+e), n2=texture(prev,q-e), n3=texture(prev,q+e.yx), n4=texture(prev,q-e.yx), bl=(n1+n2+n3+n4)*.25;
        float dx=size/768., c=min(max(speed,2.5)*.334,.6*dx/max(dt,1e-3)), lap=(bl.g-p.g)*4./(dx*dx);
        vec2 w=(vUv-.5)*size-ship.xy, f=ship.zw, s=vec2(-f.y,f.x), l=vec2(dot(w,f),dot(w,s)); // along, across
        float k=clamp(speed/13.,0.,1.5), n=vn(w*.55+t*1.7)*.6+vn(w*1.9-t*2.3)*.4, side=abs(l.y);
        // the hull's plan at the waterline
        float half_=4.5*sqrt(max(0.,1.-pow(max(0.,(l.x+4.)/21.),2.)))*step(-19.,l.x);
        float push=exp(-dot(l-vec2(15.5,0.),l-vec2(15.5,0.))*.11)-.42*exp(-dot((l-vec2(-19.,0.))*vec2(1.,.8),l-vec2(-19.,0.))*.07);
        float v=p.b+(c*c*lap)*dt, h=p.g; v*=exp(-dt*.16); if(poke.w!=0.){ vec2 d=((vUv-.5)*size-poke.xy)/poke.z; v+=poke.w*(1.-dot(d,d))*exp(-dot(d,d)); } /* down in the middle, up round it: nothing is added to the sea */ v+=dt*k*k*push*15.*(.45+.5*n+.75*sin(t*8.6+2.*vn(w*.2+t))); /* she shoulders the sea in pulses, so the arms break into short crests, one behind the other */ h=(h+v*dt)*exp(-dt*(.17+smoothstep(.4,.496,rim)*4.)); h=mix(h,bl.g,min(.5,dt*1.1)); h=clamp(h,-1.6,1.6);
        // foam opens into holes as it ages, and the water under it stays pale
        vec2 g=vec2(n1.g-n2.g,n3.g-n4.g)/(2.*dx); float fr=mix(p.r,bl.r,min(1.,dt*.9))*exp(-dt*.17)-dt*.012, ar=mix(p.a,bl.a,min(1.,dt*2.2))*exp(-dt*.16);
        float hull=smoothstep(1.5,.1,abs(side-half_-.35))*smoothstep(19.,14.,l.x)*smoothstep(-20.,-16.,l.x)*(.45+.55*smoothstep(-6.,14.,l.x));
        float bow=smoothstep(3.2,.5,length((l-vec2(16.5,0.))*vec2(.8,1.)));
        float wide=vn(w*.13-t*.9), swirl=vn(vec2(l.y*.5+t*.6,t*1.35)), stern=smoothstep(2.6+3.4*wide+1.6*n,.6,side)*(.3+.6*wide+.55*swirl)*smoothstep(-26.,-21.,l.x)*smoothstep(-15.,-18.5,l.x);
        float lip=smoothstep(.3,.62,length(g))*smoothstep(70.,25.,length(l));
        // the two arms: water shouldered aside at the bow keeps tumbling outwards, in short crests set across the arm
        float back=15.5-l.x, arm=2.4+back*.3, wing=0.; if(back>0.&&back<58.&&abs(side-arm)<7.){ float crest=smoothstep(.1,.75,sin(back*.62-side*.9+vn(w*.21)*3.)*.5+n*.75); wing=exp(-pow((side-arm)/(.7+back*.035),2.))*smoothstep(0.,3.,back)*smoothstep(58.,10.,back)*crest; }
        fr=max(fr,clamp((hull*.66*smoothstep(.32,.72,n)+bow*(.45+.8*n)+stern*(.2+.62*smoothstep(.35,.8,n))+wing*.62+lip*(.15+.75*n))*min(k,1.1),0.,1.)); ar=max(ar,clamp((bow*.5+stern*(.25+n)+hull*.5*n+wing*.4)*k,0.,1.));
        for(int i=0;i<8;i++){ vec4 s=stir[i]; if(s.w<=0.) break; float D=length((vUv-.5)*size-s.xy)/s.z, r=smoothstep(1.5,.45,D+(n-.5)*.9)*s.w; fr=max(fr,r*(.3+.8*smoothstep(.3,.7,n))); ar=max(ar,r*.8); } // whatever else has broken the surface
        o=vec4(max(fr,0.),h,v,ar); }`,
      { prev: { value: null }, shift: { value: new THREE.Vector2() }, dt: { value: 0 }, size: { value: this.wakeSize }, speed: { value: 0 }, t: U.uTime, uNoise: U.uNoise, ship: { value: new THREE.Vector4(0, 0, 1, 0) }, poke: { value: new THREE.Vector4(0, 0, 1, 0) }, stir: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } });

    this.u = {
      ...U,
      d0: { value: null }, d1: { value: null }, d2: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null },
      uFoam: { value: foam.texture }, uRefl: { value: this.refl.texture }, uReflM: { value: new THREE.Matrix4() },
      uWake: { value: null }, uWakeBox: { value: new THREE.Vector4(0, 0, this.wakeSize, 0) },
      uLand: { value: null }, uLandBox: { value: Array.from({ length: LANDS }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) },
      uDeep: { value: new THREE.Color(0.004, 0.03, 0.045) }, uScat: { value: new THREE.Color(0.01, 0.16, 0.17) }, uShal: { value: new THREE.Color(0.06, 0.5, 0.46) },
      uGlow: { value: 0 }, uClear: { value: 0.3 }, uSea: this.waves.sea, uGale: this.waves.gale, uSpout: { value: this.spouts },
      uBow: { value: this.bow }, uShip: { value: new THREE.Vector4(1e6, 0, 0, 1) }, uLost: { value: this.waves.lost }, uRing: this.waves.ring, uRingWas: this.waves.ringWas, uGain: { value: new THREE.Vector3(1, 1, 1) }, uHs: { value: 1 }, uBot: { value: new THREE.Vector4(1e6, 1e6, 1, 0) }, uDrop: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 1)) }, uPatch: { value: new THREE.Vector4() }, uDrops: { value: 0 }, uPix: { value: 0.001 }, uYaw: { value: 0 }, uWind: { value: new THREE.Vector2(...(WIND as [number, number])) },
    };
    const land = new THREE.DataArrayTexture(new Uint16Array(LANDS).fill(THREE.DataUtils.toHalfFloat(-60)), 1, 1, LANDS);
    land.format = THREE.RedFormat; land.type = THREE.HalfFloatType; land.needsUpdate = true;
    this.u.uLand.value = land;

    const LAND = `uniform highp sampler2DArray uLand; uniform vec4 uLandBox[${LANDS}];
      float landH(vec2 p){ float h=-60.; for(int i=0;i<${LANDS};i++){ vec2 q=(p-uLandBox[i].xy)/uLandBox[i].z; if(max(abs(q.x),abs(q.y))<1.) h=max(h,texture(uLand,vec3(q*.5+.5,float(i))).r); } return h; }`;
    const n = opts.n, at = (c: number, x: string) => `${x}/${LENGTHS[c].toFixed(2)}+${(0.5 / n).toFixed(7)}`, lod = (c: number) => `max(0.,e+${Math.log2(n / LENGTHS[c]).toFixed(4)})`;
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.u, transparent: true, depthWrite: true, side: THREE.DoubleSide,
      vertexShader: `precision highp float; precision highp sampler2D; in vec3 position; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 cameraPosition; uniform float uYaw;
        uniform sampler2D d0,d1,d2,uWake; uniform vec4 uWakeBox,uShip,uRing[4]; ${LAND} ${RING}
        out vec3 vP; out vec2 vX; out float vH; flat out vec3 vAmb; ${SKY}
        void main(){ float u=position.x, r=position.y, a=uYaw+3.14159265*(.3*u+.7*u*u*u), cell=max(position.z,r*3.14159265*(.3+2.1*u*u)*${(2 / opts.ang).toFixed(6)}), e=log2(cell)-.3;
          vec2 x=vec2(cos(a),sin(a))*r+cameraPosition.xz; float sh=smoothstep(.6,9.,-landH(x));
          vec3 d=textureLod(d0,${at(0, "x")},${lod(0)}).xyz*mix(${SHOAL[0].toFixed(3)},1.,sh)+textureLod(d1,${at(1, "x")},${lod(1)}).xyz*mix(${SHOAL[1].toFixed(3)},1.,sh); if(cell<2.) d+=textureLod(d2,${at(2, "x")},${lod(2)}).xyz;
          vec2 w=(x-uWakeBox.xy)/uWakeBox.z+.5; if(w.x>0.&&w.y>0.&&w.x<1.&&w.y<1.) d.y+=textureLod(uWake,w,0.).g;
          if(uRing[0].w>0.) d.y+=ringH(uRing,x);
          { vec2 q=x+d.xz-uShip.xy, l=vec2(dot(q,uShip.zw),dot(q,vec2(-uShip.w,uShip.z))); vec2 h=vec2((l.x+1.5)/16.5,l.y/3.6); d.y-=3.4*smoothstep(1.,.6,dot(h,h)); } // no sea inside the ship
          d*=1.-smoothstep(4000.,8000.,r); vX=x; vAmb=sky(vec3(0.,1.,0.),7.5); vH=d.y; vP=vec3(x.x,0.,x.y)+d; if(r>${(END - 1).toFixed(1)}) vP.y=max(cameraPosition.y,0.); /* the last ring stands up to the horizon, so no sky shows under it */ gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec3 vP; in vec2 vX; in float vH; flat in vec3 vAmb; out vec4 o;
        uniform vec3 cameraPosition; uniform float uTime; uniform vec3 uSunDir, uSunCol, uDeep, uScat, uShal, uGain; uniform float uGlow,uSea,uGale,uClear,uHs,uPix,uCover; uniform vec4 uSpout[3]; uniform vec2 uWind; uniform vec4 uBot,uDrop[8],uPatch,uRing[4]; uniform int uDrops;
        uniform sampler2D d0,d1,d2,g0,g1,g2,uFoam,uRefl,uWake,uLost; uniform mat4 uReflM; uniform vec4 uWakeBox;
        ${NOISE}${SKY}${FOG}${LAND} ${RING}
        vec4 lost(float w){ return textureLod(uLost,vec2((log2(w)+7.)*.0625,.5),0.); }
        void main(){
          vec2 X1=dFdx(vX), X2=dFdy(vX); vec3 toC=cameraPosition-vP; float dist=length(toC); vec3 V=toC/dist; vec2 vh=normalize(toC.xz+1e-4), vs=vec2(-vh.y,vh.x);
          vec2 u0=${at(0, "vX")}, u1=${at(1, "vX")}, u2=${at(2, "vX")};
          float gust=.66+.68*smoothstep(.25,.8,fbm(vX*.006-uWind*uTime*.05)); // cat's paws: wind never lands evenly
          float land=landH(vP.xz), depth=max(0.,vP.y-land), sh=smoothstep(.6,9.,-land), k0=mix(${SHOAL[0].toFixed(3)},1.,sh), k1=mix(${SHOAL[1].toFixed(3)},1.,sh), k2=gust*mix(.75,1.,sh);
          vec4 b1=texture(g1,u1,.8)*k1, b2=texture(g2,u2,2.)*k2, g=texture(g0,u0)*k0+b1+b2; float pinch=-(b1.z+b1.w)*2.4-(b2.z+b2.w)*.7; // where the smaller waves are squeezed together
          mat2 rot=mat2(.8,.6,-.6,.8); vec4 m=texture(g2,rot*u2*3.7,2.2); m.xy=m.xy*rot; g.xy+=m.xy*.3*k2; // the finest ripples are one more, turned, look at the smallest band
          if(uGale>0.){ // a hard wind roughens the backs of the hills: short steep ripples across it, on top of everything else
            mat2 r2=mat2(.28,.96,-.96,.28); vec4 a=texture(g2,r2*u2*1.63+uTime*.006,0.), b=texture(g2,r2*r2*u2*6.1-uTime*.011,.6); a.xy=a.xy*r2; b.xy=b.xy*r2*r2; g.xy+=(a.xy*.85+b.xy*.45)*uGale*gust; }
          vec2 w=(vX-uWakeBox.xy)/uWakeBox.z+.5; vec4 wk=vec4(0.); if(w.x>.004&&w.y>.004&&w.x<.996&&w.y<.996){ wk=textureLod(uWake,w,0.); vec2 e=vec2(1./768.,0.); g.xy+=vec2(textureLod(uWake,w+e,0.).g-textureLod(uWake,w-e,0.).g,textureLod(uWake,w+e.yx,0.).g-textureLod(uWake,w-e.yx,0.).g)*768./(2.*uWakeBox.z); }
          if(uRing[0].w>0.){ float r0=ringH(uRing,vX); g.xy+=vec2(ringH(uRing,vX+vec2(1.,0.)),ringH(uRing,vX+vec2(0.,1.)))-r0; }
          vec2 S=vec2(g.x/(1.+max(-.65,g.z)),g.y/(1.+max(-.65,g.w))); // slope of the surface along world x and z
          float crisp=0.; if(uDrops>0&&abs(vP.x-uPatch.x)<uPatch.z&&abs(vP.z-uPatch.y)<uPatch.w) for(int i=0;i<uDrops;i++){ vec4 q=uDrop[i]; vec2 b=vP.xz-q.xy; float d=length(b), a=uTime-q.z, l=abs(q.w), R=a*1.25*sqrt(l)+l*.2, e=(d-R)/(l*(1.1+a*.7)); if(e*e<9.){ float k=exp(-e*e)*exp(-a*(q.w<0.?.75:1.3))*smoothstep(0.,.12,a)*smoothstep(0.,l*.5,d)*(q.w<0.?.75:.42), p=6.2832*(d-R)/l; S+=b/max(d,.05)*cos(p)*k; crisp+=k*pow(max(0.,sin(p)),4.); } } // rings where a finger has touched it
          if(uGale>.05&&dist<32.){ // every drop leaves a ring
            float near_=uGale*smoothstep(32.,12.,dist); for(int l=0;l<(dist<16.?2:1);l++){ vec2 c=vP.xz*(l==0?1.15:2.1)+float(l)*17.3, i=floor(c); float ph=h12(i+3.7), T=uTime*(1.5+.7*ph)+ph*9., f=fract(T); vec2 h=h22(i+floor(T)*7.1); if(h.x>.72) continue; vec2 b=fract(c)-.3-.4*h; float d=length(b), e=d-f*.42; S+=b/max(d,.02)*sin(e*46.)*exp(-e*e*260.)*(1.-f)*.55*near_; crisp+=exp(-d*d*420.)*smoothstep(.16,.0,f)*near_*.9; } }
          // where a spout stands on it, the sea is dragged round and in
          float churn=0.; for(int i=0;i<3;i++){ vec4 q=uSpout[i]; if(q.w<=.01) continue; vec2 b=vP.xz-q.xy; float d=length(b)/q.z; if(d>4.6) continue; float an=atan(b.y,b.x), sp=an+2.6*log(max(d,.05)), n=fbm(vec2(sp*3.2,d*2.6)-vec2(uTime*2.3,0.))*.6+vn(vec2(sp*9.,d*7.)-vec2(uTime*5.,uTime*.6))*.4, arm=.5+.5*sin(sp*3.-uTime*3.1+n*2.6);
            churn=max(churn,q.w*max(smoothstep(1.5,.55,d+(n-.5)*.9)*(.72+.5*n),smoothstep(4.4,1.1,d)*smoothstep(.42,.95,arm*.62+n*.62)*.85)); vec2 tn=vec2(-b.y,b.x)/max(length(b),.1); S+=(tn*(n-.5)*1.5+b/max(length(b),.1)*.34*sin(d*7.-uTime*5.+an))*q.w*smoothstep(4.4,1.,d)*smoothstep(.1,.5,d); }
          // where the sea was blown open: the shock runs out over it as a white crack, the skin it has passed is beaten smooth and pale, and the hole boils
          for(int i=0;i<4;i++){ vec4 q=uRing[i]; if(q.w<=0.) break; if(q.z>=0.) continue; vec2 b=vP.xz-q.xy; float d=length(b), t=-q.z, F=335.*t, n=fbm(vX*.06+uTime*vec2(.3,.1))*.6+vn(vX*.31-uTime*.8)*.4, w=5.+16.*t;
            if(t<3.2){ float e=(d-F)/w; churn=max(churn,exp(-e*e)*smoothstep(3.2,1.2,t)*(.55+.6*n)); S+=b/max(d,1.)*exp(-e*e)*.5; churn=max(churn,smoothstep(F,F-60.,d)*exp(-t*1.5)*(.25+.35*n)); }
            float boil=58.+22.*min(t,7.); churn=max(churn,smoothstep(1.05,.45,d/boil+(n-.5)*.7)*(.5+.75*n)*exp(-max(0.,t-6.)*.16)*smoothstep(.1,.5,t));
            churn=max(churn,smoothstep(1.6,5.,ringH(uRing,vX))*smoothstep(560.,260.,d)*(.2+.9*smoothstep(.35,.7,n))*exp(-max(0.,t-9.)*.12)); // its great waves break as they come
          }
          // the bottle: water climbs it, rings run out from it, and a little froth stays where it rubs
          float froth=0., tight=0.; { vec2 b=vP.xz-uBot.xy; if(abs(b.x)+abs(b.y)<2.){ vec2 l=vec2(dot(b,uBot.zw),dot(b,vec2(-uBot.w,uBot.z))), e=l/vec2(1.75,1.); float d=length(e)-.2, n=vn(vX*5.+uTime*.35); vec2 out_=normalize(uBot.zw*e.x/1.75+vec2(-uBot.w,uBot.z)*e.y+1e-5); vec2 lace=d<.3?textureGrad(uFoam,vX*.83+uTime*.004,X1*.83,X2*.83).rg:vec2(0.);
            S+=out_*(sin(d*30.-uTime*4.6+n*1.5)*.13*exp(-max(d,0.)*3.4)*smoothstep(1.3,.5,d)-.35*exp(-max(d,0.)*26.)); tight=exp(-max(d,0.)*9.); float c=smoothstep(.15,-.02,d+(.5-n)*.2)*(.5+.42*n); froth=smoothstep(1.-c,1.25-c,lace.r*.62+lace.g*.4)*smoothstep(.0,.2,c); } }

          // Waves too small for this pixel have been averaged out of S by the mip chain. They are still there: their slope
          // becomes roughness, more of it along the line of sight, where a pixel covers more water.
          float fs=max(1e-3,dist*uPix), fl=fs/max(.03,abs(V.y)); fs=max(fs,fl*.125)*2.8; fl*=2.8; /* the lookups lean to the soft side of the mip chain, so nothing crawls */ vec4 k3=vec4(k0,k1,k2,.3*k2)*uGain.xyzz; k3*=k3;
          vec2 Sx=dFdx(S), Sy=dFdy(S); float mic=.00016+.0022*k3.z+min(.03,.35*(dot(Sx,Sx)+dot(Sy,Sy))), sv=sqrt(mic+.5*dot(lost(fl),k3)), ss=sqrt(mic+.5*dot(lost(fs),k3));
          bool under=!gl_FrontFacing; vec3 N=normalize(vec3(-S.x,1.,-S.y));
          vec3 amb=vAmb, L=uSunDir;
          if(under){ // the ceiling, seen from below: a round window on the sky, and a mirror past its edge
            vec3 T=refract(-V,-N,1.33); float win=dot(T,T)>0.?1.-pow(1.-clamp(dot(T,N),0.,1.),4.):0.; vec3 wc=(uDeep*1.5+uScat*.7)*(amb+uSunCol*.25*max(L.y,.1));
            vec3 c=mix(wc*1.3,dot(T,T)>0.?sky(normalize(vec3(T.x,abs(T.y),T.z)),1.)*vec3(.5,.8,.8):wc,win*.85); o=vec4(mix(wc,c,exp(-dist*.05)),1.); return; }

          // of a rough patch we see mostly the faces turned our way, the more so the lower we look
          float t=max(V.y,.0)/max(1e-3,length(V.xz)), tilt=sv*sv/sqrt(t*t+.64*sv*sv+1e-6);
          vec2 Sr=S-vh*tilt; vec3 Nr=normalize(vec3(-Sr.x,1.,-Sr.y)); if(dot(Nr,V)<.03) Nr=normalize(Nr+V*(.03-dot(Nr,V)));
          float NV=max(dot(N,V),.0), F=.02+.98*pow(1.-max(NV,.012),5.*exp(-2.69*sv))/(1.+22.7*pow(sv,1.5));
          vec3 body0=uDeep*(amb+uSunCol*.12)+uScat*amb*.35;
          vec3 R=reflect(-V,Nr); float open=smoothstep(-.3,.16,R.y); R.y=abs(R.y)+.003; R=normalize(R);
          vec3 refl=min(sky(R,min(6.,3.+(sv+ss)*13.)),vec3(3.5));
          // what stands near: follow the ray to about where the shore is, and look there in the mirrored picture
          float reach=clamp(dist*.55,6.,70.); float ml=clamp((sv+ss)*5.-.2,0.,1.6); vec4 pr=vec4(0.); for(int i=0;i<2;i++){ float s=float(i)*2.-1.; vec2 q=Sr+vh*sv*s*.55+vs*ss*s*.3; vec3 r=reflect(-V,normalize(vec3(-q.x,1.,-q.y))); r.y=abs(r.y)+.002; vec4 h=uReflM*vec4(vP.x+r.x*reach,r.y*reach,vP.z+r.z*reach,1.); pr+=textureLod(uRefl,h.xy/h.w,ml); } pr*=.5;
          refl=mix(refl,pr.rgb/max(pr.a,1e-3),pr.a);
          if(uGale>0.){ // what the hills of it mirror is the torn lid overhead, dark and pale by turns, and the one gap in it: that is where a storm sea gets its silver
            vec2 q=R.xz/(R.y+.16), W=vec2(-.825,-.565)*uTime; float n=fbm(q*.85-W*.030)*.62+fbm(q*2.3-W*.055)*.38, sd=max(0.,dot(normalize(R.xz+1e-5),normalize(uSunDir.xz))), slit=pow(sd,3.)*smoothstep(.62,.04,R.y);
            refl*=mix(1.,mix(.34,1.85,smoothstep(.36,.66,n)),uGale); refl+=uGale*vAmb*vec3(.98,1.12,1.06)*slit*(.55+1.5*smoothstep(.36,.66,n)); }
          refl=mix(body0*1.6+refl*.22,refl,open); // a face turned into the next wave mirrors water

          // the sun, off every facet in the pixel that happens to face it
          vec3 H=normalize(L+V); vec2 hs=-H.xz/max(H.y,.05), d=hs-S; float dv=dot(d,vh), ds=dot(d,vs), qv=sv*sv+mix(.055,.010,uGale)*uCover, qs=ss*ss+mix(.055,.010,uGale)*uCover /* a bright patch of cloud is as wide as it is, so it leaves a sheen, not sparks */, pdf=exp(-.5*min(60.,dv*dv/qv+ds*ds/qs))/(6.2832*sqrt(qv*qs));
          float FH=.02+.98*pow(1.-max(dot(H,V),0.),5.), hy=H.y*H.y; vec3 spec=uSunCol*FH*min(pdf/(4.*max(.14,NV)*hy*hy),420.)*.21*smoothstep(-.02,.04,L.y)*open*mix(1.,mix(.3,.95,uGale),uCover); // behind a lid of cloud there is a bright patch, not a sun

          float NL=max(dot(N,L),0.), crest=clamp(vH/uHs+.42,0.,1.5), back=pow(max(dot(L,-V),0.),3.);
          float thin=smoothstep(.05,.55,-dot(S,vh)*.0+length(S))*crest; // steep and high: little water between us and the light
          vec3 scat=uScat*(uSunCol*(back*pow(.5-.5*dot(L,N),2.)*(1.7*crest*crest+1.4*thin)+.13*NL*(.5+crest)+.05*NV*NV)+amb*(mix(.22,.07,uGale)+.42*crest+uGale*1.15*crest*crest*(.25+.75*thin)));
          vec3 body=uDeep*(amb+uSunCol*.12)+scat;
          float shl=exp(-depth*.16); vec3 lit=uSunCol*max(L.y,.05)*.55+amb*.8;
          body=mix(body,uShal*lit*.62,shl*shl*.92*(1.-.35*uClear));

          // foam: broken crests, the ship's wake, and the wash on the beach
          float c0=texture(d0,u0).a*sh*sh, c1=texture(d1,u1).a*sh*sh, px=min(fl,fs*8.);
          float bn=0., wash=0.; if(land>-6.){ bn=vn(vX*.13)*1.6+vn(vX*.6)*.3; float ph=fract(depth*.36+uTime*.13+bn); wash=smoothstep(0.,.05,ph)*exp(-ph*3.6)*smoothstep(2.9,.3,depth)*.95; /* each wave arrives sharp and leaves lace behind it */ wash=max(wash,smoothstep(.34,.04,depth)*.8)*mix(1.,.3,smoothstep(.4,3.,px)); }
          float cov=max(max(c0*1.7,c1*.6),max(max(wk.r,churn),wash)), foam=0., glow=.5; vec3 fcol=vec3(0.);
          if(max(cov,wk.a)>.02||uSea>1.05){
            vec2 fw=vec2(dot(vX,uWind),dot(vX,vec2(-uWind.y,uWind.x))), pfw=vec2(dot(X1,uWind),dot(X1,vec2(-uWind.y,uWind.x))), qfw=vec2(dot(X2,uWind),dot(X2,vec2(-uWind.y,uWind.x)));
            vec3 ft=textureGrad(uFoam,fw*vec2(.022,.05)+N.xz*.01,pfw*vec2(.022,.05),qfw*vec2(.022,.05)).rgb, fm=textureGrad(uFoam,rot*vX*.11+N.xz*.02,rot*X1*.11,rot*X2*.11).rgb, ff=textureGrad(uFoam,rot*vX.yx*.37+uTime*.003,rot*X1.yx*.37,rot*X2.yx*.37).rgb; glow+=.5*fm.g;
            float air=max(wk.a,c0*.55)*(.35+.9*fm.b); body+=(uShal*.12+uScat*.8+uDeep*2.)*lit*air*.6; // air beaten into the water
            float near=smoothstep(.2,.05,px), tex=mix(ft.r*.42+fm.r*.34+ff.g*.24,ft.r*.26+fm.r*.28+ff.g*.22+ff.r*.24,near), wild=smoothstep(.95,1.2,uSea); vec2 sq=vec2(.006,.075); float streak=textureGrad(uFoam,fw*sq,pfw*sq,qfw*sq).b, torn=0.;
            cov=clamp(c0*(.42+.5*c1+.3*smoothstep(.45,.8,streak)+.85*clamp(pinch,-.45,.6))+c1*.4*gust*(.35+c0),0.,1.);
            if(wild>0.){ sq=vec2(.0085,.11); float gustn=vn(vX*.031+7.); streak=textureGrad(uFoam,(fw+vec2(0.,(vn(vX*.05)-.5)*9.+(vn(vX*.21)-.5)*2.6))*sq,pfw*sq,qfw*sq).b; /* the lines wander, and come and go in patches, or the sea looks combed */ // in a storm: solid white where it breaks, lace as it slides down the back, and at last only lines drawn out by the wind
              float w0=texture(d0,u0+(vec2(fm.b,ft.b)-.5)*.016+(vec2(ff.g,fm.g)-.4)*.004).a*sh*sh, head=smoothstep(.62,1.02,w0+.2*clamp(pinch,-.7,.8)+.16*(crest-.7)+(fm.r-.45)*.5), lace=max(smoothstep(.06,.5,w0),.20+.34*smoothstep(.35,.75,gustn)*smoothstep(-.1,.5,crest)), /* nowhere is it clean */ line=smoothstep(.46,.74,streak+(ff.b-.5)*.34+(fm.g-.35)*.3)*smoothstep(.25,.7,gustn);
              float thin=1.-(.24+.36*lace)*(.74+.38*line), web=smoothstep(thin,thin+mix(.3,.17,near),ft.r*.30+fm.r*.40+ff.r*.30)*lace*mix(.72,1.,smoothstep(.1,.5,w0)), sharp=max(head*(.62+.5*smoothstep(.12,.5,ff.r+fm.g*.4)),max(web*(.45+.4*lace),line*lace*(1.-.5*lace)*.42*smoothstep(.2,.55,ff.g+.3*fm.r)));
              { float m1=textureGrad(uFoam,(fw+vec2(0.,(vn(vX*.043+3.)-.5)*4.))*vec2(.0042,.034),pfw*vec2(.0042,.034),qfw*vec2(.0042,.034)).r, m2=textureGrad(uFoam,(fw+vec2(0.,(fm.b-.5)*1.4))*vec2(.013,.10)+.3,pfw*vec2(.013,.10),qfw*vec2(.013,.10)).r, milk=smoothstep(.24,.84,m1*.45+m2*.33+ff.b*.22)*(.35+.65*smoothstep(-.1,.7,crest)); /* the whole sea is beaten full of air, and the wind has combed it */ body=mix(body,vec3(.62,.72,.70)*(amb*.62+uSunCol*.05),milk*.24*wild); sharp=max(sharp,milk*milk*.26); }
              torn=mix(min(sharp,1.),head*.78+lace*(.14+.3*line),smoothstep(.5,5.,px))*wild; cov*=1.-wild; glow+=head*.3; }
            cov=max(cov,max(max(wk.r,churn),wash)); float hard=smoothstep(1.-cov,1.-cov+mix(.34,.22,near),tex+.05)*smoothstep(.02,.25,cov)*(.45+.55*smoothstep(.2,.75,cov)); foam=mix(max(hard,cov*cov*.25),cov*.55,smoothstep(.5,5.,px)); foam=max(foam,torn); // finer than a pixel, only its share of white is left
            vec3 Nf=normalize(N+vec3(fm.g-ff.r,.6,fm.b-ff.g)*vec3(.9,1.,.9));
            fcol=vec3(.84,.88,.9)*(uSunCol*(.05+.2*max(dot(Nf,L),0.)+.05*back)+amb*(.62+.3*foam))*(.72+.4*tex);
          }

          vec3 col=mix(body,refl,F)+spec*(1.-foam);
          col+=uGlow*vec3(.04,.55,.75)*(foam*.5+wk.a*.3+c1*.2)*glow;
          col=mix(col,fcol,foam*.94);
          if(tight>.01){ col*=1.-.42*tight; col=mix(col,vec3(.8,.88,.9)*(amb*.8+uSunCol*(.02+.1*NL+.05*back)),froth*.6); }
          col+=(amb*.55+uSunCol*.05*max(L.y,.1))*min(crisp,1.)*.5+uGlow*vec3(.03,.4,.55)*min(crisp,1.)*.35; // the crest of a ring catches the light
          float alpha=clamp(max(max(1.-exp(-depth*mix(.75,.26,uClear)),F),foam),0.,1.); alpha*=smoothstep(.0,.07,depth);
          o=vec4(applyAir(col,cameraPosition,vP),alpha);
        }`,
    });
    this.moved.uRing = this.waves.ring; this.moved.uRingWas = this.waves.ringWas;
    this.mesh = new THREE.Mesh(disc(opts.ang, opts.step, opts.wide), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.add((this.drift = spindrift(opts.n > 128 ? 1000 : 380, this.u, LENGTHS[0], LENGTHS[1], LAND)), (this.splash = bowSpray(opts.n > 128 ? 1100 : 320, this.u)), (this.prow = prow(this.u, opts.n <= 128)));
  }
  private reflScale: number; private prow: THREE.Object3D; private drift: THREE.Object3D; private splash: THREE.Object3D; private thrown = 0; private struck = 0;
  private rings: [number, number, number, number][] = [];
  /** A ring in the water, so many metres from crest to crest. A stone's is deeper and lasts longer than a fingertip's. */
  ring(t: number, x: number, z: number, wide: number, stone = false) { this.rings.unshift([x, z, t, stone ? -wide : wide]); this.rings.length = Math.min(8, this.rings.length); }
  private poked = new THREE.Vector4();
  /** Pushes the surface up or down at a place, in metres a second. Rings do the rest. */
  poke(x: number, z: number, r: number, k: number) { this.poked.set(x, z, r, k); }

  /** The shape of the sea now and a frame ago, for whoever has to follow a patch of water from one picture to the next. */
  moved = { d0: { value: null as THREE.Texture | null }, d1: { value: null as THREE.Texture | null }, e0: { value: null as THREE.Texture | null }, e1: { value: null as THREE.Texture | null }, k1: { value: null as THREE.Texture | null }, k0: { value: null as THREE.Texture | null }, w1: { value: new THREE.Vector4(0, 0, 1, 0) }, w0: { value: new THREE.Vector4(0, 0, 1, 0) }, uRing: { value: [] as THREE.Vector4[] }, uRingWas: { value: [] as THREE.Vector4[] } };
  private h = 800;
  setSize(w: number, h: number) { this.h = h; const k = this.reflScale * Math.min(1, Math.sqrt(2.6e6 / (w * h))); this.refl.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))); } // a mirror broken up by waves needs no more than this

  update(t: number, dt: number, ship: { x: number; z: number; fx: number; fz: number; speed: number; /** How deep the stem is in it, in metres, and how hard it just struck. */ dip?: number; slam?: number }) {
    this.waves.update(t); this.owed += dt; const steps = Math.min(3, Math.floor(this.owed * 60 + 0.5)); this.owed = steps === 3 ? 0 : this.owed - steps / 60; this.rings = this.rings.filter((r) => t - r[2] < (r[3] < 0 ? 4.5 : 2.2)); this.rings.forEach((r, i) => (this.u.uDrop.value as THREE.Vector4[])[i].set(...r)); this.u.uDrops.value = this.rings.length; // still water pays for none, and only the patch round them pays for these
    if (this.rings.length) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, z, s, w] of this.rings) { const l = Math.abs(w), k = (t - s) * 1.25 * Math.sqrt(l) + l * (0.2 + 3 * (1.1 + (t - s) * 0.7)); a = Math.min(a, x - k); b = Math.max(b, x + k); c = Math.min(c, z - k); d = Math.max(d, z + k); } (this.u.uPatch.value as THREE.Vector4).set((a + b) / 2, (c + d) / 2, (b - a) / 2, (d - c) / 2); }
    const { disp: d, deriv: g } = this.waves, u = this.u;
    u.d0.value = d[0]; u.d1.value = d[1]; u.d2.value = d[2]; u.g0.value = g[0]; u.g1.value = g[1]; u.g2.value = g[2];
    this.mesh.children[0].visible = this.waves.sea.value > 0.64; this.mesh.children[1].visible = ship.speed > 2.5;
    const m = this.mWake.uniforms, S = this.wakeSize, px = S / 768, X = steps ? Math.round(ship.x / px) * px : this.wakeC.x, Z = steps ? Math.round(ship.z / px) * px : this.wakeC.y; // moved by whole cells, so foam that lies still stays sharp
    const G = gains(this.waves.sea.value), st = this.waves.stat, sw = this.waves.swell; u.uGain.value.set(G[0], G[1], G[2]); u.uHs.value = 4 * Math.sqrt(sw.h * G[0] ** 2 + st[1].h * G[1] ** 2);
    m.shift.value.set((X - this.wakeC.x) / S, (Z - this.wakeC.y) / S);
    this.wakeC.set(X, Z);
    m.dt.value = 1 / 60; /* always the same step: given uneven ones, its waves feed on the difference and blow up */ m.speed.value = ship.speed; m.ship.value.set(ship.x - X, ship.z - Z, ship.fx, ship.fz);
    (m.stir.value as THREE.Vector4[]).forEach((q, i) => { const s = this.stir[i]; if (s) q.set(s.x - X, s.y - Z, s.z, s.w); else q.w = 0; });
    { const q = this.poked, k = m.poke.value as THREE.Vector4; k.set(q.x - X, q.y - Z, Math.max(q.z, 0.5), q.w); if (steps) q.w = 0; }
    for (let i = 0; i < steps; i++) { m.prev.value = this.wake[this.wi].texture; this.wi ^= 1; blit(this.r, this.mWake, this.wake[this.wi]); m.shift.value.set(0, 0); m.poke.value.w = 0; }
    u.uShip.value.set(ship.x, ship.z, ship.fx, ship.fz);
    const bx = ship.x + ship.fx * 17, bz = ship.z + ship.fz * 17, y = this.waves.height(bx, bz, t), rise = dt > 1e-3 ? clamp((y - this.bowY) / dt, -4, 4) : 0, now = Math.floor(t * 30), k = clamp(ship.speed / 13, 0, 1.5);
    this.bowY = y; this.slam = damp(this.slam, clamp(0.3 + rise * 0.55, 0, 1.7), 9, dt); // she throws most when the sea comes up to meet her
    this.drift.visible = this.waves.sea.value > 0.62; // below that nothing is torn off, and asking costs as much as drawing
    const throw_ = clamp(smooth(ship.speed, 15, 34) * (0.5 + 0.24 * clamp((ship.dip ?? 0) + 0.4, 0, 3) + 0.25 * clamp(rise * 0.3, 0, 1)) + (ship.slam ?? 0) * (0.25 + 0.75 * smooth(ship.speed, 6, 20)), 0, 1.5); this.thrown = throw_ > 0.03 ? 2.2 : this.thrown - dt; this.prow.visible = this.thrown > 0; this.struck = k * k * this.slam * (1 - 0.75 * throw_) > 0.02 ? 1.8 : this.struck - dt; this.splash.visible = this.struck > 0; // by speed, and by how much sea there is in front of her
    if (now < this.slot || now - this.slot > 64) this.slot = now - 1;
    if (now > this.slot) { const D = this.bow.image.data as Float32Array; for (; this.slot < now; ) { this.slot++; const o = (this.slot % 64) * 4; D[o] = bx; D[o + 1] = y; D[o + 2] = bz; D[o + 3] = k * k * this.slam * (1 - 0.75 * throw_); D[o + 256] = ship.fx; D[o + 257] = ship.fz; D[o + 258] = ship.speed; D[o + 259] = throw_; } this.bow.needsUpdate = true; }
    const M = this.moved, W = u.uWakeBox.value; M.w0.value.copy(steps > 1 ? this.wakeBox.set(X, Z, S, 0) : W); M.k0.value = this.wake[steps ? this.wi ^ 1 : this.wi].texture; M.e0.value = this.waves.before[0]; M.e1.value = this.waves.before[1]; M.d0.value = d[0]; M.d1.value = d[1];
    u.uWake.value = M.k1.value = this.wake[this.wi].texture; W.set(X, Z, S, 0); M.w1.value.copy(W);
  }

  /** Mirrors the scene in the mean sea plane. The surface then bends that picture by its own slope. */
  reflect(scene: THREE.Scene, cam: THREE.PerspectiveCamera, keep = false) {
    const v = this.vcam, d = cam.matrixWorld.elements; this.u.uYaw.value = Math.atan2(-d[10], -d[8]); this.u.uPix.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / this.h; if (keep) return; // last frame's mirror will do: it knows where it was taken from
    v.copy(cam, false);
    v.matrixAutoUpdate = false;
    const F = new THREE.Matrix4().makeScale(1, -1, 1);
    // mirror world, then flip camera x so triangle winding survives
    v.matrixWorld.copy(cam.matrixWorld).premultiply(F).multiply(new THREE.Matrix4().makeScale(1, -1, 1));
    v.matrixWorldInverse.copy(v.matrixWorld).invert();
    v.matrixWorldAutoUpdate = false;
    v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrix.elements[9] *= -1; const seen = v.projectionMatrix.clone(); // an off-centre frame is off-centre the other way up in the mirror
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.25).applyMatrix4(v.matrixWorldInverse);
    const c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), p = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    c.multiplyScalar(2 / c.dot(q));
    p[2] = c.x; p[6] = c.y; p[10] = c.z + 1; p[14] = c.w;
    this.u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(seen).multiply(v.matrixWorldInverse);
    const shadow = this.r.shadowMap.autoUpdate;
    this.r.shadowMap.autoUpdate = false; this.r.shadowMap.needsUpdate = false;
    v.layers.set(1);
    this.r.setRenderTarget(this.refl);
    this.r.setClearColor(0, 0);
    this.r.clear();
    this.r.render(scene, v);
    this.r.shadowMap.autoUpdate = shadow;
  }
}
