import * as THREE from "three";
import { FOG, NOISE, SKY, U, blit, pass } from "./shared";

/** How high the storm goes, half the width of the sheet it is shown on and its height, and where the foot of the cloud is, in metres; and in how many slices it is painted. */
const TOP = 560, WIDE = 1150, HIGH = 660, BASE = 66, SLICES = 20;

/**
 * The cyclone seen from outside: a real body of cloud, looked through in steps and lit through its own depth. That is far too dear to do for every pixel of every frame,
 * and from a kilometre away nothing in it moves fast. So it is painted on a small sheet, one slice a frame, and the finished sheet is faded over the one before it.
 */
export class Thunderhead {
  mesh: THREE.Mesh; k = { value: 0 }; /** A stroke inside it: across, up, how bright. */ spark = new THREE.Vector3();
  private rt: THREE.WebGLRenderTarget[]; private n = 0; private full = 0; private eye = new THREE.Vector3(); private seen = new THREE.Vector3(); private side = new THREE.Vector2(1, 0); private at = new THREE.Vector3(); private paint: THREE.RawShaderMaterial; private u: Record<string, THREE.IUniform>;

  constructor(low: boolean) {
    const w = low ? 480 : 896, h = low ? 300 : 560; this.rt = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.paint = pass(`out vec4 o; uniform vec3 eye,at; uniform vec2 side; uniform sampler2D prev; uniform float keep; uniform vec3 uSunDir,uSunCol; uniform float t; ${NOISE}${SKY}
      // solid noise out of the flat tile: two slices of it, each shifted by its own height
      float n3(vec3 p){ float i=floor(p.y), f=p.y-i; f=f*f*(3.-2.*f); vec2 a=textureLod(uNoise,(p.xz+i*vec2(37.,17.))*.03125,0.).rg, b=textureLod(uNoise,(p.xz+(i+1.)*vec2(37.,17.))*.03125,0.).rg; return mix(a.r,b.r,f); }
      vec3 wind_(vec3 p,float r){ float a=t*.010*(1.5-min(1.,r/900.))+p.y*.0004+r*.0009; float c=cos(a), s=sin(a); return vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); }
      // how much cloud there is at a place: towers grown into one another over one flat black foot, a shelf rolled out in front of it, and an anvil drawn off the tallest by the wind
      float lobe(vec3 p,vec2 c,float r,float h){ vec3 q=vec3(p.xz-c,p.y-${BASE.toFixed(1)}).xzy; return (1.-length(q/vec3(r,h,r)))*min(r,h); }
      float cloud(vec3 p,float fine){
        if(p.y<${(BASE - 26).toFixed(1)}||p.y>${TOP.toFixed(1)}) return 0.; float a=t*.0035, ca=cos(a), sa=sin(a); vec2 z=vec2(p.x*ca-p.z*sa,p.x*sa+p.z*ca); vec3 q=vec3(z.x,p.y,z.y);
        float s=max(max(lobe(q,vec2(0.),380.,430.),lobe(q,vec2(-430.,90.),300.,255.)),max(max(lobe(q,vec2(400.,-120.),310.,300.),lobe(q,vec2(150.,360.),290.,345.)),lobe(q,vec2(-190.,-370.),310.,215.)));
        vec2 w=vec2(dot(p.xz,vec2(.9,.44)),dot(p.xz,vec2(-.44,.9))); float far=length((w-vec2(150.,0.))/vec2(1.45,1.)), anv=(26.+34.*smoothstep(620.,0.,far)-abs(p.y-${(TOP - 92).toFixed(1)}-18.*sin(w.x*.006)))*smoothstep(660.,300.,far); s=max(s,min(anv,46.)-smoothstep(200.,650.,far)*34.);
        float r=length(z), roll=26.-length(vec2((r-470.-60.*sin(atan(z.y,z.x)*3.+1.))*.42,p.y-${(BASE + 16).toFixed(1)})); s=max(s,roll);
        s-=smoothstep(720.,1010.,length(p.xz))*260.+smoothstep(${(TOP - 95).toFixed(1)},${(TOP - 5).toFixed(1)},p.y)*230.; /* it thins out before the place where nobody looks for it any more, or that place shows as an edge */
        if(s<-75.) return 0.; vec3 v=wind_(q,r); v.y+=t*-.9; float b1=n3(v*vec3(.0135,.0165,.0135)), b2=n3(v*vec3(.036,.042,.036)+5.); // heaps, and heaps on the heaps
        s+=(b1-.52)*165.+(.40-abs(b2*2.-1.))*62.; if(fine>0.){ float b3=n3(v*vec3(.10,.115,.10)+11.), b4=n3(v*vec3(.27,.30,.27)); s+=(.45-abs(b3*2.-1.))*24.+(b4-.5)*9.; }
        return clamp(s/26.,0.,1.)*smoothstep(${(BASE - 20).toFixed(1)},${(BASE + 10).toFixed(1)},p.y+(b2-.5)*46.);
      }
      float rain(vec3 p){ if(p.y>${(BASE + 24).toFixed(1)}) return 0.; vec2 c=p.xz-vec2(.9,.44)*(${BASE.toFixed(1)}-p.y)*-.6; float r=length(c); float s=n3(vec3(c.x*.010+t*.004,3.,c.y*.010)), f=n3(vec3(c.x*.045+t*.01,7.,c.y*.045)); return smoothstep(560.,330.,r+150.*(.5-s))*(.25+1.1*smoothstep(.34,.70,s*.65+f*.35)); }
      void main(){
        vec3 S=vec3(side.x,0.,side.y), P=at+S*((vUv.x*2.-1.)*${WIDE.toFixed(1)}); P.y=vUv.y*${HIGH.toFixed(1)}; vec3 d=normalize(P-eye), e=eye-at; e.y=eye.y;
        // only through the round of it
        float A=dot(d.xz,d.xz), B=dot(e.xz,d.xz), C=dot(e.xz,e.xz)-1050.*1050., D=B*B-A*C; o=vec4(0.); if(D<0.) return; D=sqrt(D); float a=max(0.,(-B-D)/A), b=(-B+D)/A; if(d.y>1e-4) b=min(b,(${TOP.toFixed(1)}-e.y)/d.y); if(b<=a) return;
        const int N=${low ? 40 : 58}; float st=(b-a)/float(N), x=a+st*h12(gl_FragCoord.xy+fract(t)*61.); vec3 L=normalize(vec3(uSunDir.x,max(uSunDir.y,.10),uSunDir.z)), up=sky(vec3(0.,1.,0.),7.), rnd=sky(normalize(vec3(d.x,.12,d.z)),6.); float T=1., mu=dot(d,L), hg=.55*(1.-.36)/pow(1.36-1.2*mu,1.5)+.45*.60; vec3 sum=vec3(0.);
        for(int i=0;i<N&&T>.015;i++,x+=st){ vec3 p=e+d*x; float k=cloud(p,1.), w=rain(p);
          if(k>.004){ // what is left of the sun when it gets here, and how much open sky it can see
            float q=0.; for(int j=1;j<=3;j++){ float l=float(j*j)*21.; q+=cloud(p+L*l,0.)*(float(2*j-1)*21.); } float lit=exp(-q*.062)+.10*exp(-q*.010), h=clamp((p.y-${BASE.toFixed(1)})/${(TOP - BASE).toFixed(1)},0.,1.), open=mix(.30,1.,smoothstep(.02,1.,h))*(.55+.45*exp(-k*1.8));
            float fold=mix(.18,2.1,smoothstep(.36,.64,n3(vec3(p.x*.011+t*.02,p.y*.022,p.z*.011))*.62+n3(vec3(p.x*.034,p.y*.06-t*.01,p.z*.034+t*.03)+3.)*.38)); // its underside hangs in folds
            vec3 c=mix(vec3(dot(uSunCol,vec3(.3,.5,.2))),uSunCol,.72)*lit*hg*.125*(1.-.5*exp(-k*4.))*smoothstep(-.05,.45,h)+mix(rnd*.34,up*vec3(.86,.96,1.06),h)*open*.36*fold; float al=1.-exp(-k*st*.075); sum+=T*al*c; T*=1.-al; }
          if(w>.01){ float al=1.-exp(-w*st*.0048); sum+=T*al*rnd*(.11+.22*smoothstep(${(BASE + 10).toFixed(1)},0.,p.y))*(.7+.6*w); T*=1.-al; } }
        o=mix(vec4(sum,1.-T),textureLod(prev,vUv,0.),keep); }`, // every sheet leans on the last, so the grain of the steps averages out
      (this.u = { ...U, eye: { value: this.eye }, at: { value: this.at }, side: { value: this.side }, prev: { value: null }, keep: { value: 0 }, t: { value: 0 } }), { depthTest: false });
    const g = new THREE.PlaneGeometry(2, 1); g.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...U, k: this.k, spark: { value: this.spark }, was: { value: null }, now: { value: null }, mixed: { value: 0 } },
      vertexShader: `varying vec2 q; varying vec3 vP; varying vec2 foot; void main(){ vec4 w=modelMatrix*vec4(0.,0.,0.,1.); foot=w.xz; vec2 d=normalize(vec2(w.z-cameraPosition.z,cameraPosition.x-w.x)); q=vec2(position.x*.5+.5,position.y); w.xz+=d*position.x*${WIDE.toFixed(1)}; w.y=position.y*${HIGH.toFixed(1)}; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D was,now; uniform float k,mixed; uniform vec3 spark; varying vec2 q; varying vec3 vP; varying vec2 foot; ${NOISE}${SKY}${FOG}
        void main(){ vec4 c=mix(texture2D(was,q),texture2D(now,q),mixed); float soft=mix(.42,.07,smoothstep(700.,1900.,distance(cameraPosition.xz,foot))), side=min(q.x,1.-q.x), edge=smoothstep(0.,soft,side)*smoothstep(1.,.93,q.y); // from near by the cloud is wider than its sheet: it thins out to the sides there, or the sheet would end in a line down the sky
 c*=edge*k; if(c.a<.003) discard;
          vec2 g=((q-vec2(.5,0.))*vec2(${(WIDE * 2).toFixed(1)},${HIGH.toFixed(1)})-spark.xy)/vec2(190.,120.); c.rgb+=c.a*vec3(.55,.68,1.)*spark.z*exp(-dot(g,g))*(.25+1.3*dot(c.rgb,vec3(.4))/max(c.a,.05));
          vec3 air=airColor(normalize(vP-cameraPosition)); gl_FragColor=vec4(mix(c.rgb,air*c.a,airDepth(cameraPosition,vP)*.45),c.a); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false;
  }

  /** Paints the next slice, if anyone can see it. Call before the picture is drawn. */
  draw(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, t: number) {
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms; const cut = this.seen.distanceToSquared(cam.position) > 1600; this.seen.copy(cam.position); if (cut || !this.mesh.visible) this.full = this.n = 0; if (!this.mesh.visible) return; // the picture has cut to another place: what was painted from the last one is no use here
    do { // the first two sheets are painted at once, behind the fade that brings them in
      if (this.n === 0) { this.eye.copy(cam.position); this.eye.y = Math.max(2, this.eye.y); this.at.copy(this.mesh.position).setY(0); const x = this.at.x - this.eye.x, z = this.at.z - this.eye.z, l = Math.hypot(x, z) || 1; this.side.set(-(z / l), x / l).multiplyScalar(-1); this.u.t.value = t; }
      this.u.prev.value = this.rt[(this.full + 1) % 3].texture; this.u.keep.value = this.full ? 0.7 : 0; const back = this.rt[(this.full + 2) % 3], h = back.height / SLICES; back.scissorTest = true; back.scissor.set(0, this.n * h, back.width, h); const a = r.autoClear; r.autoClear = false; blit(r, this.paint, back); r.autoClear = a;
      if (++this.n === SLICES) { this.n = 0; this.full++; }
    } while (this.full < 2);
    u.was.value = this.rt[this.full % 3].texture; u.now.value = this.rt[(this.full + 1) % 3].texture; u.mixed.value = this.n / SLICES;
  }
  dispose() { this.rt.forEach((x) => x.dispose()); }
}
