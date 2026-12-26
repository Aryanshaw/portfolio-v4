import * as THREE from "three";
import { U, SKY, NOISE, blit, pass, lerp } from "./shared";
import { packed, release, squeeze } from "./squeeze";
import { omen } from "./squall";
import { picture } from "./assets";
import { MOODS, type Mood, type MoodName } from "./moods";

/** Where the sun sits in each photograph, as a fraction of its width. */
const SUN_U = { gold: 0.6118, day: 0.595, storm: 0.2524, night: 0.6006, dusk: 0.6047 };

const rad = Math.PI / 180;
/** Longitude in the panorama's own measure for a compass bearing. */
const azU = (az: number) => { const a = az * rad; return Math.atan2(-Math.cos(a), Math.sin(a)) / (2 * Math.PI) + 0.5; };

export class Sky {
  dome: THREE.Mesh;
  sun = new THREE.DirectionalLight(0xffffff, 1);
  now: Mood = structuredClone(MOODS.gold);
  private tex = new Map<string, Promise<THREE.Texture>>();
  private ready = new Map<string, THREE.Texture>();
  private a: MoodName = "gold";
  private b: MoodName = "gold";
  private mix = 1;
  private eq = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false });
  private mEq: THREE.RawShaderMaterial;
  private pm: THREE.PMREMGenerator;
  private envs = new Map<MoodName, THREE.WebGLRenderTarget>();
  private env?: THREE.WebGLRenderTarget;
  private envAt = "";
  private mEnv = pass(`out vec4 o; uniform samplerCube x, y; uniform float k, lod; uniform int f; void main(){ vec2 q=vUv*2.-1.;
    vec3 d=f==0?vec3(1.,-q.y,-q.x):f==1?vec3(-1.,-q.y,q.x):f==2?vec3(q.x,1.,q.y):f==3?vec3(q.x,-1.,-q.y):f==4?vec3(q.x,-q.y,1.):vec3(-q.x,-q.y,-1.); o=mix(textureLod(x,d,lod),textureLod(y,d,lod),k); }`, { x: { value: null }, y: { value: null }, k: { value: 0 }, lod: { value: 0 }, f: { value: 0 } });
  private moon = { value: 0 }; private gale = { value: 0 }; private eve = { value: 0 };
  /** The colour of deep water with nothing in it. */
  water = { value: new THREE.Color() }; private wc = [0, 0, 0];
  private X = new THREE.Vector3(); private Y = new THREE.Vector3();

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private fine: boolean) {
    this.pm = new THREE.PMREMGenerator(r);
    this.eq.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.mEq = pass(`out vec4 o; uniform vec3 sea; ${SKY}
      void main(){ float a=(vUv.x-.5)*6.2831853,b=(vUv.y-.5)*3.14159265; vec3 d=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b));
      vec3 up=sky(vec3(d.x,abs(d.y),d.z),3.); o=vec4(d.y>=0.?min(up,vec3(9.)):mix(up*.12,sea*2.,.5),1.); }`, { ...U, sea: { value: new THREE.Color(0.01, 0.05, 0.06) } });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...U, uWater: this.water, uMoon: this.moon, uGale: this.gale, uEve: this.eve, uSheet: { value: omen.sheet } }, side: THREE.BackSide, depthWrite: false,
      vertexShader: "precision highp float; in vec3 position; uniform mat4 projectionMatrix,viewMatrix; out vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }",
      fragmentShader: `precision highp float; in vec3 d; out vec4 o; uniform vec3 uSunDir,uSunCol; ${NOISE}${SKY}${`uniform vec4 uFog; uniform vec3 uWater; uniform float uTime,uCover,uMoon,uGale,uEve; uniform vec4 uSheet;`}
        void main(){ vec3 v=normalize(d); vec3 c=sky(vec3(v.x,max(v.y,0.),v.z),0.);
          if(uMoon>0.&&v.y>0.){ // the photograph's moon is a burnt-out blot: hold the glow down, then hang a real one in it, with its seas, and stars round about
            float an=acos(clamp(dot(v,uSunDir),-1.,1.)); vec3 X=normalize(cross(uSunDir,vec3(0.,1.,0.))), Y=cross(X,uSunDir); vec2 m=vec2(dot(v,X),dot(v,Y))/.0155; float w=max(fwidth(m.x),fwidth(m.y));
            float l=dot(c,vec3(.25,.6,.15)), top=.055+.13*exp(-an*24.)+.09*exp(-an*5.); c*=mix(1.,min(1.,top/max(l,1e-4)),uMoon);
            vec2 s=v.xz/(v.y+.35)*46., i=floor(s), h=h22(i), g=s-i-.25-h*.5; float k=h12(i+3.), px=max(.035,length(fwidth(s))*.6); c+=uMoon*vec3(.8+.3*h.x,.95,1.2-.3*h.x)*step(.8,k)*smoothstep(px,px*.25,length(g))*(.03+.55*pow((k-.8)/.2,6.))*(.8+.2*sin(uTime*(1.+3.*h.y)+h.x*40.))*smoothstep(.03,.25,v.y)*smoothstep(.12,.4,an);
            float d=length(m), sea=smoothstep(.36,.6,fbm(m*2.1+4.3)); c=mix(c,vec3(1.,.97,.9)*(1.15-.55*sea)*(.7+.3*sqrt(max(0.,1.-d*d))),uMoon*smoothstep(1.+w,1.-w,d)); }
          if(uEve>0.&&v.y>0.){ // the sun is under: the blue comes down from the top, and the first few stars with it
            float up=smoothstep(.0,.46,v.y), w=max(0.,dot(normalize(v.xz+1e-5),normalize(uSunDir.xz))); c*=mix(vec3(1.),mix(vec3(.34,.44,.72),vec3(.5,.52,.74),w*w),up*uEve)*mix(vec3(1.),vec3(1.2,.74,.5),uEve*w*w*w*smoothstep(.3,.02,v.y));
            vec2 s=v.xz/(v.y+.35)*30., i=floor(s), h=h22(i), g=s-i-.25-h*.5; float k=h12(i+3.), px=max(.03,length(fwidth(s))*.6); c+=uEve*vec3(.9,.95,1.1)*step(.9,k)*smoothstep(px,px*.25,length(g))*(.05+.5*pow((k-.9)/.1,5.))*(.8+.2*sin(uTime*(1.+3.*h.y)+h.x*40.))*smoothstep(.16,.5,v.y)*(1.-.8*w); }
          if(uCover>0.&&v.y>0.){ vec2 q=v.xz/(v.y+.09); float n=fbm(q*.8+uTime*.008)+.35*fbm(q*2.6-uTime*.014); float k=smoothstep(.38,.78,n)*smoothstep(.0,.12,v.y); // low scud, drawn over the photograph
            vec3 g=sky(normalize(vec3(v.x,.22,v.z)),6.); c=mix(c,min(c,g*1.6),uCover); /* no stars through cloud */ c=mix(c,g*mix(1.05,.42,smoothstep(.5,.95,n)),uCover*(.55+.45*k)); }
          if(uGale>0.&&v.y>0.){ // the lid: torn cloud driven low overhead, blackest straight up, and one pale place left near the horizon where the light still gets in
            vec2 q=v.xz/(v.y+.13), W=vec2(-.825,-.565)*uTime; vec2 b=vec2(fbm(q*.55-W*.012),fbm(q*.55+9.-W*.012))-.5; float n1=fbm(q*.85+b*1.9-W*.030), n2=fbm(q*2.3+b*3.2-W*.055), n3=fbm(q*6.1+b*4.-W*.09), n=n1*.52+n2*.31+n3*.17;
            vec3 g=sky(normalize(vec3(v.x,.25,v.z)),6.5); float side=max(0.,dot(normalize(v.xz+1e-5),normalize(uSunDir.xz))), gap=pow(side,2.5)*smoothstep(.02,.07,v.y)*smoothstep(.34,.09,v.y+(n-.5)*.35);
            vec3 lid=g*mix(.34,1.32,smoothstep(.32,.68,n))*mix(1.12,.42,smoothstep(.04,.62,v.y)); lid+=g*vec3(1.05,1.25,1.12)*gap*(.5+1.9*smoothstep(.40,.66,n)); c=mix(c,lid,uGale); }
          if(uSheet.w>0.&&v.y>0.){ vec2 q=v.xz/(v.y+.25); float n=fbm(q*1.7+uTime*.01)*.6+fbm(q*5.3)*.4; c+=vec3(.5,.62,1.)*uSheet.w*pow(max(0.,dot(v,normalize(uSheet.xyz))),22.)*(.15+2.2*n*n); } // a stroke that stays inside the cloud
          c*=1.+(h12(gl_FragCoord.xy)-.5)*.03; // hides 8-bit steps
          vec3 air=sky(normalize(vec3(v.x,max(v.y,0.)+.035,v.z)),5.5)*uFog.w;
          c=mix(c,air,clamp(exp(-max(v.y,0.)*uFog.z*.9)*min(1.,uFog.y*260.+uFog.x*160.),0.,1.));
          if(v.y<0.) c=mix(c,uWater*(sky(vec3(0.,1.,0.),7.5)+uSunCol*.25*max(uSunDir.y,.1))*(1.-.75*smoothstep(0.,-.8,v.y)),smoothstep(0.,-.004,v.y)); // under the horizon there is only water
          o=vec4(c,1.); }`,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.sun.layers.enable(1);
    this.sun.target.layers.enable(1);
    scene.add(this.dome, this.sun, this.sun.target);
  }

  /** The weather as it stands: one mood, or null while it is still between two. */
  get settled(): MoodName | null { return this.mix > 0.985 || this.a === this.b ? this.b : this.mix < 0.015 ? this.a : null; }
  get mostly(): MoodName { return this.mix > 0.5 ? this.b : this.a; }
  load(name: MoodName) {
    const k = MOODS[name].sky;
    if (!this.tex.has(k)) this.tex.set(k, picture(`/sky/${k}${this.fine && this.r.capabilities.maxTextureSize >= 8192 ? "" : "-s"}.webp`).then((t) => {
      t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      this.r.initTexture(t); if (squeeze(this.r, t, false)) release(t); packed(); this.ready.set(k, t); return t;
    }));
    return this.tex.get(k)!;
  }

  /** Blend between two stretches of sea. Falls back to the first until the second sky has arrived. */
  set(a: MoodName, b: MoodName, mix: number) {
    void this.load(a); void this.load(b);
    const ta = this.ready.get(MOODS[a].sky), tb = this.ready.get(MOODS[b].sky);
    if (!ta && !tb) return;
    if (!tb) mix = 0; else if (!ta) mix = 1;
    this.a = a; this.b = b; this.mix = mix;
    const A = MOODS[a] as Mood, B = MOODS[b] as Mood, n = this.now;
    const mixv = (x: number[], y: number[], o: number[]) => x.forEach((v, i) => (o[i] = lerp(v, y[i], mix)));
    for (const k of ["sun", "tint", "fog", "deep", "scat", "shal", "lift", "gain"] as const) mixv(A[k], B[k], n[k]);
    for (const k of ["power", "sea", "gale", "glow", "exposure", "sat", "bloom", "rays", "el", "cover", "clear"] as const) n[k] = lerp(A[k], B[k], mix);
    n.az = A.az + ((((B.az - A.az) % 360) + 540) % 360 - 180) * mix;
    U.uSkyA.value = ta ?? tb!; U.uSkyB.value = tb ?? ta!; U.uSkyMix.value = mix;
    U.uSkyRot.value.set(SUN_U[A.sky] - azU(n.az), SUN_U[B.sky] - azU(n.az));
    U.uSkyTintA.value.fromArray(A.tint); U.uSkyTintB.value.fromArray(B.tint);
    n.deep.forEach((v, i) => (this.wc[i] = v * 1.5 + n.scat[i] * 0.7)); this.water.value.fromArray(this.wc); this.moon.value = (A.sky === "night" ? 1 - mix : 0) + (B.sky === "night" ? mix : 0); U.uFog.value.fromArray(n.fog); U.uCover.value = n.cover; this.gale.value = n.gale; this.eve.value = (a === "twilight" ? 1 - mix : 0) + (b === "twilight" ? mix : 0); this.sun.shadow.intensity = 1 - 0.9 * Math.min(1, n.gale); /* no edges to a shadow under that much cloud */
    const e = n.el * rad, z = n.az * rad;
    U.uSunDir.value.set(Math.sin(z) * Math.cos(e), Math.sin(e), -Math.cos(z) * Math.cos(e));
    U.uSunCol.value.fromArray(n.sun).multiplyScalar(n.power);
  }

  /** Works out a mood's light before the ship gets there. */
  prime(n: MoodName) { this.light(n); }
  /** What a mood's sky does to a surface. Worked out once each, then only ever blended. */
  private light(n: MoodName) {
    let e = this.envs.get(n);
    if (!e && this.ready.has(MOODS[n].sky)) {
      const { a, b, mix } = this; this.set(n, n, 1);
      this.mEq.uniforms.sea.value.fromArray(this.now.scat); blit(this.r, this.mEq, this.eq);
      this.envs.set(n, (e = this.pm.fromEquirectangular(this.eq.texture))); this.set(a, b, mix);
    }
    return e;
  }

  /** For the length of a stroke the light comes from where it fell: shadows, glitter and all. Undone by the next `set`. */
  strike(b: THREE.Vector4) {
    if (b.w < 0.01) return; const k = Math.min(1, b.w * 1.6), d = U.uSunDir.value, p = this.now.power + 13 * b.w; d.lerp(this.X.set(b.x, b.y, b.z), k > 0.25 ? 1 : 0).normalize(); this.now.power = p; this.now.sun = [lerp(this.now.sun[0], 0.62, k), lerp(this.now.sun[1], 0.76, k), lerp(this.now.sun[2], 1, k)]; U.uSunCol.value.fromArray(this.now.sun).multiplyScalar(p); U.uCover.value *= 1 - k;
  }
  update(focus: THREE.Vector3, radius: number) {
    const s = this.sun, d = U.uSunDir.value, c = s.shadow.camera;
    s.color.fromArray(this.now.sun); s.intensity = this.now.power * 0.62;
    // move in whole shadow texels, measured the way the sun sees them, so edges don't crawl
    const px = (radius * 2) / 2048;
    const X = this.X.set(d.z, 0, -d.x).normalize(), Y = this.Y.crossVectors(d, X), x = focus.dot(X), y = focus.dot(Y);
    s.target.position.copy(focus).addScaledVector(X, Math.round(x / px) * px - x).addScaledVector(Y, Math.round(y / px) * px - y);
    s.position.copy(s.target.position).addScaledVector(d, 400);
    s.shadow.radius = THREE.MathUtils.clamp(0.13 / px, 1.5, 3.2);
    s.target.updateMatrixWorld();
    if (c.right !== radius) { c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 50; c.far = 900; c.updateProjectionMatrix(); }
    const A = this.light(this.a), B = this.light(this.b); if (!A || !B) return;
    const key = this.a + this.b + this.mix.toFixed(2); if (key === this.envAt) return;
    this.envAt = key;
    if (this.a === this.b || this.mix > 0.999) this.scene.environment = B.texture;
    else if (this.mix < 0.001) this.scene.environment = A.texture;
    else {
      const E = (this.env ??= this.pm.fromEquirectangular(this.eq.texture)), u = this.mEnv.uniforms, n = E.width;
      u.x.value = A.texture; u.y.value = B.texture; u.k.value = this.mix;
      for (let lod = 0; lod < E.texture.mipmaps!.length; lod++) for (let f = 0; f < 6; f++) { u.lod.value = lod; u.f.value = f; E.viewport.set(0, 0, n >> lod, n >> lod); blit(this.r, this.mEnv, E, f, lod); }
      this.scene.environment = this.env.texture;
    }
  }
}
