import * as THREE from "three";
import { U, NOISE, RAW_NOISE, SKY, FOG, blit, pass } from "./shared";
import { Waves, LENGTHS } from "./waves";
import { ISLES } from "./layout";

const LANDS = ISLES.length;

/** Rings that widen with distance, so triangles stay about the same size on screen. */
function disc(ang: number, rings: number, r0: number, r1: number) {
  const pos = new Float32Array((ang * rings + 1) * 3), idx: number[] = [];
  pos[1] = r0 * 0.5;
  for (let j = 0; j < rings; j++) {
    const r = r0 * Math.pow(r1 / r0, j / (rings - 1));
    const next = r0 * Math.pow(r1 / r0, (j + 1) / (rings - 1)) - r, cell = Math.max(next, (2 * Math.PI * r) / ang);
    for (let i = 0; i < ang; i++) {
      const a = ((i + (j % 2) * 0.5) / ang) * Math.PI * 2, o = (1 + j * ang + i) * 3;
      pos[o] = Math.cos(a) * r; pos[o + 1] = cell; pos[o + 2] = Math.sin(a) * r;
      const a0 = 1 + j * ang + i, a1 = 1 + j * ang + ((i + 1) % ang);
      if (j === 0) idx.push(0, a1, a0);
      else {
        const b0 = a0 - ang, b1 = a1 - ang;
        if (j % 2) idx.push(b0, b1, a0, b1, a1, a0); else idx.push(b0, a1, a0, b0, b1, a1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class Ocean {
  mesh: THREE.Mesh;
  waves: Waves;
  u: Record<string, THREE.IUniform>;
  private refl: THREE.WebGLRenderTarget;
  private vcam = new THREE.PerspectiveCamera();
  private wake: THREE.WebGLRenderTarget[];
  private mWake: THREE.RawShaderMaterial;
  private wakeC = new THREE.Vector2();
  private wi = 0;
  readonly wakeSize = 300;

  constructor(private r: THREE.WebGLRenderer, opts: { n: number; ang: number; rings: number; reflScale: number }) {
    this.waves = new Waves(r, opts.n);
    this.refl = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: false });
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
    this.mWake = pass(`out vec4 o; uniform sampler2D prev; uniform vec2 shift; uniform float dt, size, speed, t; uniform vec4 ship; ${NOISE}
      void main(){ vec2 q=vUv+shift; vec4 p=(q.x<0.||q.y<0.||q.x>1.||q.y>1.)?vec4(0.):texture(prev,q);
        vec2 e=vec2(1./768.,0.); vec4 bl=(texture(prev,q+e)+texture(prev,q-e)+texture(prev,q+e.yx)+texture(prev,q-e.yx))*.25;
        p=mix(p,bl,min(1.,dt*1.3)); p.r*=exp(-dt*.085); p.g*=exp(-dt*.55); p.r=max(0.,p.r-dt*.004);
        vec2 w=(vUv-.5)*size, f=ship.zw, s=vec2(-f.y,f.x); vec2 l=vec2(dot(w,f),dot(w,s)); // along, across
        float k=clamp(speed/14.,0.,1.4), n=vn(w*.9+t*2.)*.7+.5;
        float half_=4.6*sqrt(max(0.,1.-pow(max(0.,(l.x+4.)/21.),2.)))*step(-19.,l.x);
        float hull=smoothstep(1.7,.2,abs(abs(l.y)-half_-.5))*smoothstep(19.,14.,l.x)*smoothstep(-21.,-17.,l.x);
        float bow=smoothstep(3.4,.4,length(l-vec2(16.,0.)))*1.2;
        float stern=smoothstep(4.6,1.,abs(l.y))*smoothstep(-27.,-22.,l.x)*smoothstep(-17.,-20.,l.x);
        p.r=max(p.r,clamp((hull*.75+bow+stern*.95)*k*n,0.,1.)); p.g=max(p.g,clamp((bow+stern*.8)*k*n,0.,1.)); o=p; }`,
      { prev: { value: null }, shift: { value: new THREE.Vector2() }, dt: { value: 0 }, size: { value: this.wakeSize }, speed: { value: 0 }, t: U.uTime, uNoise: U.uNoise, ship: { value: new THREE.Vector4(0, 0, 1, 0) } });

    this.u = {
      ...U,
      d0: { value: null }, d1: { value: null }, d2: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null },
      uFoam: { value: foam.texture }, uRefl: { value: this.refl.texture }, uReflM: { value: new THREE.Matrix4() },
      uWake: { value: null }, uWakeBox: { value: new THREE.Vector4(0, 0, this.wakeSize, 0) },
      uLand: { value: null }, uLandBox: { value: Array.from({ length: LANDS }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) },
      uDeep: { value: new THREE.Color(0.004, 0.03, 0.045) }, uScat: { value: new THREE.Color(0.01, 0.16, 0.17) }, uShal: { value: new THREE.Color(0.06, 0.5, 0.46) },
      uGlow: { value: 0 }, uClear: { value: 0.3 }, uSea: this.waves.sea,
    };
    const land = new THREE.DataArrayTexture(new Uint16Array(LANDS).fill(THREE.DataUtils.toHalfFloat(-60)), 1, 1, LANDS);
    land.format = THREE.RedFormat; land.type = THREE.HalfFloatType; land.needsUpdate = true;
    this.u.uLand.value = land;

    const LAND = `uniform highp sampler2DArray uLand; uniform vec4 uLandBox[${LANDS}];
      float landH(vec2 p){ float h=-60.; for(int i=0;i<${LANDS};i++){ vec2 q=(p-uLandBox[i].xy)/uLandBox[i].z; if(max(abs(q.x),abs(q.y))<1.) h=max(h,texture(uLand,vec3(q*.5+.5,float(i))).r); } return h; }`;
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: this.u, transparent: true, depthWrite: true,
      vertexShader: `precision highp float; precision highp sampler2D; in vec3 position; uniform mat4 projectionMatrix, viewMatrix; uniform vec3 cameraPosition;
        uniform sampler2D d0,d1,d2,uWake; uniform vec4 uWakeBox; ${LAND}
        out vec3 vP; out vec2 vX; out float vH; out float vL;
        void main(){ vec2 x=position.xz+cameraPosition.xz; float cell=position.y, dist=length(position.xz);
          float l=landH(x), amp=mix(.10,1.,smoothstep(1.,14.,-l)); float e=log2(max(cell,.02)); vec3 d=vec3(0.);
          d+=textureLod(d0,x/${LENGTHS[0].toFixed(2)},max(0.,e+log2(${(256 / LENGTHS[0]).toFixed(4)}))).xyz*amp;
          d+=textureLod(d1,x/${LENGTHS[1].toFixed(2)},max(0.,e+log2(${(256 / LENGTHS[1]).toFixed(4)}))).xyz*amp*exp(-dist*.0012);
          d+=textureLod(d2,x/${LENGTHS[2].toFixed(2)},max(0.,e+log2(${(256 / LENGTHS[2]).toFixed(4)}))).xyz*exp(-dist*.06);
          vec2 w=(x-uWakeBox.xy)/uWakeBox.z+.5; if(w.x>0.&&w.y>0.&&w.x<1.&&w.y<1.) d.y+=texture(uWake,w).g*.55;
          d*=1.-smoothstep(3500.,7000.,dist); vX=x; vH=d.y; vL=l; vP=vec3(x.x,0.,x.y)+d; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec3 vP; in vec2 vX; in float vH; in float vL; out vec4 o;
        uniform vec3 cameraPosition; uniform float uTime; uniform vec3 uSunDir, uSunCol, uDeep, uScat, uShal; uniform float uGlow,uSea,uClear;
        uniform sampler2D d0,d1,d2,g0,g1,g2,uFoam,uRefl,uWake; uniform mat4 uReflM; uniform vec4 uWakeBox;
        ${NOISE}${SKY}${FOG}${LAND}
        void main(){
          vec3 toC=cameraPosition-vP; float dist=length(toC); vec3 V=toC/dist;
          vec2 u0=vX/${LENGTHS[0].toFixed(2)}, u1=vX/${LENGTHS[1].toFixed(2)}, u2=vX/${LENGTHS[2].toFixed(2)};
          float gust=.62+.75*smoothstep(.25,.8,fbm(vX*.006+uTime*.012)); // cat's paws: wind never lands evenly
          float land=landH(vX), depth=max(0.,vP.y-land), shoal=mix(.12,1.,smoothstep(1.,14.,-land));
          vec4 a=texture(g0,u0)*shoal, b=texture(g1,u1)*mix(.22,1.,shoal), c=texture(g2,u2)*gust*mix(.7,1.,shoal);
          // the finest ripples are one more, turned, look at the smallest band
          mat2 rot=mat2(.8,.6,-.6,.8); vec4 m=texture(g2,rot*u2*3.7); m.xy=m.xy*rot; float near=exp(-dist*.02);
          // ripples smaller than a pixel can't be drawn, only sparkle: turn them into a duller mirror instead
          float px=max(length(dFdx(vX)),length(dFdy(vX))), fine=exp(-px*3.), mid=exp(-px*.55); near*=fine;
          vec4 g=a+b*mid+c*fine; g.xy+=m.xy*.42*gust*near;
          vec3 N=normalize(vec3(-g.x/(1.+max(-.6,g.z)),1.,-g.y/(1.+max(-.6,g.w))));
          float far=1.-exp(-dist*.0016);
          N=normalize(mix(N,vec3(0.,1.,0.),far*.55));
          if(dot(N,V)<.02) N=normalize(N+V*(.02-dot(N,V)));
          float NV=max(dot(N,V),.001), rough=mix(.05,.26,far)+.03*gust+.12*(1.-fine)+.13*(1.-mid);
          float F=.02+.98*pow(1.-NV,5.*exp(-2.69*rough))/(1.+22.7*pow(rough,1.5));
          vec3 R=reflect(-V,N); R.y=abs(R.y)+.004; R=normalize(R);
          vec3 refl=sky(R,rough*13.+1.);
          vec4 rp=uReflM*vec4(vP.x,0.,vP.z,1.); vec2 ruv=rp.xy/rp.w+N.xz*vec2(.055,.12)*clamp(28./dist+.35,.0,1.);
          vec4 pr=vec4(0.); for(int i=0;i<4;i++){ float s=float(i)-1.5; pr+=texture(uRefl,ruv+vec2(s*.0012,s*.007)*(1.+far*2.)); } pr*=.25;
          refl=mix(refl,pr.rgb/max(pr.a,1e-3),pr.a);

          vec3 L=uSunDir, H=normalize(L+V); float NL=max(dot(N,L),0.), NH=max(dot(N,H),0.);
          float al=mix(.0028,.02,far)+.002+.016*(1.-fine); float dn=NH*NH*(al-1.)+1.; float D=al/(3.14159*dn*dn);
          float FH=.02+.98*pow(1.-max(dot(H,V),0.),5.);
          vec3 spec=uSunCol*min(D*FH*.25/max(.12,NV),60.)*NL*smoothstep(-.02,.04,L.y); spec=min(spec,uSunCol*mix(9.,2.4,1.-fine));

          vec3 amb=sky(vec3(0.,1.,0.),7.5);
          float crest=max(0.,vH+.35);
          float through=pow(max(dot(L,-V),0.),4.)*pow(.5-.5*dot(L,N),3.);
          vec3 scat=uScat*(uSunCol*(crest*1.15*through+.10*NL+.045*pow(NV,2.))+amb*(.30+.12*crest));
          vec3 body=uDeep*(amb+uSunCol*.12)+scat;
          float sh=exp(-depth*.16); vec3 lit=uSunCol*max(L.y,.05)*.55+amb*.8;
          body=mix(body,uShal*lit*.62,sh*sh*.92*(1.-.35*uClear));

          // foam: broken crests, the ship's wake, and the wash on the beach
          float open_=smoothstep(.3,.95,uSea)*shoal*shoal; float c0=texture(d0,u0).a*open_, c1=texture(d1,u1).a*open_, cov=clamp(c0*.85*shoal+c1*.42*shoal*(.5+.5*gust),0.,1.);
          vec3 ft=texture(uFoam,vX*.043+N.xz*.012).rgb, fs=texture(uFoam,rot*vX*.17+uTime*.004).rgb; float tex=mix(ft.r,fs.r,.42);
          vec2 w=(vX-uWakeBox.xy)/uWakeBox.z+.5; vec2 wk=(w.x>0.&&w.y>0.&&w.x<1.&&w.y<1.)?texture(uWake,w).rg:vec2(0.);
          float bn=fbm(vX*.09)*5.; float wash=pow(.5+.5*sin(depth*2.6+uTime*.85+bn),5.)*smoothstep(3.6,.3,depth)*.85+smoothstep(.42,.05,depth)*.95;
          wash*=step(-30.,land)*mix(1.,.3,smoothstep(.08,.7,px)); // thinner than a pixel, it would only be a dashed line
          cov=max(cov,max(wk.r*.96,wash)); float foam=smoothstep(1.-cov,1.-cov+.42,tex)*smoothstep(.02,.22,cov); foam=max(foam,cov*cov*.32);
          foam*=mix(1.,.72,far);
          vec3 fcol=vec3(.86,.9,.92)*(uSunCol*(.16+.62*max(dot(normalize(N+vec3(0.,.6,0.)),L),0.))*.32+amb*.78);

          vec3 col=mix(body,refl,F)+spec*(1.-foam);
          col+=uGlow*vec3(.04,.55,.75)*(foam*.9+wk.g*1.6+c1*.25)*(.5+.5*fs.g);
          col=mix(col,fcol,foam);
          float alpha=clamp(max(max(1.-exp(-depth*mix(.75,.26,uClear)),F),foam),0.,1.); alpha*=smoothstep(.0,.10,depth);
          o=vec4(applyAir(col,cameraPosition,vP),alpha);
        }`,
    });
    this.mesh = new THREE.Mesh(disc(opts.ang, opts.rings, 0.7, 9000), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  private reflScale: number;

  setSize(w: number, h: number) { this.refl.setSize(Math.max(2, Math.round(w * this.reflScale)), Math.max(2, Math.round(h * this.reflScale))); }

  update(t: number, dt: number, ship: { x: number; z: number; fx: number; fz: number; speed: number }) {
    this.waves.update(t);
    const { disp: d, deriv: g } = this.waves, u = this.u;
    u.d0.value = d[0]; u.d1.value = d[1]; u.d2.value = d[2]; u.g0.value = g[0]; u.g1.value = g[1]; u.g2.value = g[2];
    const m = this.mWake.uniforms, S = this.wakeSize;
    m.shift.value.set((ship.x - this.wakeC.x) / S, (ship.z - this.wakeC.y) / S);
    this.wakeC.set(ship.x, ship.z);
    m.dt.value = dt; m.speed.value = ship.speed; m.ship.value.set(0, 0, ship.fx, ship.fz); m.prev.value = this.wake[this.wi].texture;
    this.wi ^= 1;
    blit(this.r, this.mWake, this.wake[this.wi]);
    u.uWake.value = this.wake[this.wi].texture; u.uWakeBox.value.set(ship.x, ship.z, S, 0);
  }

  /** Mirrors the scene in the mean sea plane. The surface then bends that picture by its own slope. */
  reflect(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const v = this.vcam;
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
