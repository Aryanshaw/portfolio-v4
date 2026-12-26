import * as THREE from "three";

/** Uniforms every material reads. One object, so a change of weather reaches the whole world at once. */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 0.1, -1).normalize() },
  uSunCol: { value: new THREE.Color(1, 0.6, 0.3) },
  uSkyA: { value: null as THREE.Texture | null },
  uSkyB: { value: null as THREE.Texture | null },
  uSkyMix: { value: 0 },
  uSkyRot: { value: new THREE.Vector2() },
  uSkyTintA: { value: new THREE.Color(1, 1, 1) },
  uSkyTintB: { value: new THREE.Color(1, 1, 1) },
  uFog: { value: new THREE.Vector4(0.0006, 0, 60, 1) }, // density, low mist density, mist height, horizon lift
  uFlash: { value: 0 },
  uCover: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
  uGust: { value: new THREE.Vector4(0, 0, 1, 0) }, uGustDir: { value: new THREE.Vector2(1, 0) }, // a breath of wind: where, how wide, how hard, and which way
  uPx: { value: 0.002 }, // one drawn pixel, as a share of the picture's height
};

const HASH = /* glsl */ `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
`;
/** Worked out per pixel. Only for baking. */
export const RAW_NOISE = HASH + /* glsl */ `
float tn(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(mod(i,n)),h12(mod(i+vec2(1,0),n)),f.x),mix(h12(mod(i+vec2(0,1),n)),h12(mod(i+vec2(1,1),n)),f.x),f.y); }
`;
/** The same shapes read from a baked tile: one lookup where there were twenty hashes. */
export const NOISE = HASH + /* glsl */ `
uniform sampler2D uNoise;
float vn(vec2 p){ return texture(uNoise,p*.015625).g; }
float fbm(vec2 p){ return texture(uNoise,p*.03125).r; }
// light gathered by the surface: two drifting nets, bright only where both have a line
float caus(vec2 p,float t){ return min(texture(uNoise,p*.043+t*vec2(.013,.008)).a,texture(uNoise,mat2(.8,.6,-.6,.8)*p*.035-t*vec2(.010,-.013)).a); }
`;

/** Photographed panoramas, log-packed into 8 bits by tools/sky.mjs. Only the upper half exists. */
export const SKY = /* glsl */ `
uniform sampler2D uSkyA; uniform sampler2D uSkyB; uniform float uSkyMix; uniform vec2 uSkyRot;
uniform vec3 uSkyTintA; uniform vec3 uSkyTintB; uniform float uFlash;
vec3 skyDecode(vec3 c){ return (exp2(c*7.592457)-1.)/8.; }
vec3 skyTex(sampler2D t, vec3 d, float rot, float lod){
  vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5+rot, clamp(asin(clamp(d.y,0.,1.))*.63661977,.0015,.998));
  return skyDecode(textureLod(t,uv,lod>0.?lod+log2(float(textureSize(t,0).x))-12.:0.).rgb); // blurs are measured on a picture 4096 wide, whatever came
}
vec3 sky(vec3 d, float lod){
  vec3 a = uSkyMix<.999 ? skyTex(uSkyA,d,uSkyRot.x,lod)*uSkyTintA : vec3(0.);
  vec3 b = uSkyMix>.001 ? skyTex(uSkyB,d,uSkyRot.y,lod)*uSkyTintB : vec3(0.);
  return mix(a,b,uSkyMix) + uFlash*vec3(.55,.65,1.)*(.35+.65*exp(-6.*max(d.y,0.)));
}
`;

/** Air: colour comes from the sky behind the object, so distance always sits in the picture. */
export const FOG = /* glsl */ `
uniform vec4 uFog;
vec3 airColor(vec3 d){ return sky(normalize(vec3(d.x,max(d.y,.0)+.035+1.4*smoothstep(.45,1.,-d.y),d.z)),5.5)*uFog.w; } // straight down there is no bearing to read a horizon at
float airDepth(vec3 cam, vec3 p){
  vec3 r=p-cam; float dist=length(r); vec3 d=r/max(dist,1e-3);
  float o=dist*uFog.x;
  float k=d.y/uFog.z; // low mist, thinning with height
  float m=abs(k)>1e-5 ? (1.-exp(-clamp(k*dist,-40.,40.)))/k : dist;
  return 1.-exp(-o-uFog.y*exp(-max(cam.y,0.)/uFog.z)*max(m,0.));
}
vec3 applyAir(vec3 col, vec3 cam, vec3 p){ return mix(col, airColor(normalize(p-cam)), airDepth(cam,p)); }
`;

/** Fine relief for surfaces without a normal map: a height read three times, tilting the normal by its slope. */
export const RELIEF = /* glsl */ `
float grainH(vec3 p,float k){ return fbm(vec2((p.x+p.z)*k,p.y*k*.22))*.65+fbm(vec2((p.x-p.z)*k*3.1,p.y*k*.8))*.35; }
vec3 relief(vec3 n, vec3 p, float k, float amp){
  vec3 N=normalize((vec4(n,0.)*viewMatrix).xyz), T=normalize(cross(abs(N.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.),N)), B=cross(N,T); float e=.16/k, h=grainH(p,k);
  N=normalize(N-(T*(grainH(p+T*e,k)-h)+B*(grainH(p+B*e,k)-h))*amp/e); return normalize((viewMatrix*vec4(N,0.)).xyz);
}
`;
/** How much sun reaches the far side of something thin. Looks a hand's breadth towards the light, so a leaf doesn't shade itself. */
export const THRU = /* glsl */ `
float thru=1.;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  { vec3 q=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w; vec2 b=abs(q.xy-.5); if(receiveShadow&&max(b.x,b.y)<.5&&q.z<1.) thru=texture(directionalShadowMap[0],vec3(q.xy,q.z-.0007)); }
#endif
`;

/** Wider, even shadow edges. Same pattern for every pixel, so nothing sparkles, and no hard line where the map ends. */
{
  const c = THREE.ShaderChunk as Record<string, string>, src = c.shadowmap_pars_fragment, a = src.indexOf("float phi = interleavedGradientNoise"), b = src.indexOf(") * 0.2;", a); // the published build has no comments, so hold on to code
  if (a < 0 || b < 0) console.error("three has changed its shadow filter: shadows are back to the stock ones");
  else {
    const taps = Array.from({ length: 6 }, (_, i) => { const r = Math.sqrt((i + 0.5) / 6), t = i * 2.399963; return `texture( shadowMap, vec3( shadowCoord.xy + vec2( ${(Math.cos(t) * r).toFixed(4)}, ${(Math.sin(t) * r).toFixed(4)} ) * radius, shadowCoord.z ) )`; });
    c.shadowmap_pars_fragment = src.slice(0, a) + `shadow = ( ${taps.join(" + ")} ) / 6.0; vec2 rim_ = abs( shadowCoord.xy - 0.5 ); shadow = mix( shadow, 1.0, smoothstep( 0.42, 0.5, max( rim_.x, rim_.y ) ) );` + src.slice(b + 8);
  }
}

/** A lamp whose light doesn't reach this spot is skipped, instead of being worked out in full and coming to nothing. */
{
  const c = THREE.ShaderChunk as Record<string, string>, src = c.lights_fragment_begin; let n = 0;
  c.lights_fragment_begin = src.replace(/(get(?:Point|Spot)LightInfo\([\s\S]*?)(RE_Direct\( directLight)/g, (_, a, b) => (n++, `${a}if ( directLight.visible ) ${b}`));
  if (n !== 2) console.error("three has changed its light loop: lamps out of reach are being paid for");
}

const keys = Object.keys(U) as (keyof typeof U)[];

/** Gives a stock material our air, and optionally extra shader edits. */
export function weather<T extends THREE.Material>(mat: T, edit?: (s: THREE.WebGLProgramParametersWithUniforms) => void, key = ""): T {
  const { rim = 0.5, wet = 0, grain = 0, matt = 0 } = mat.userData as { rim?: number; wet?: number; grain?: number; /** Rougher than this, it has no highlight worth the sums. */ matt?: number };
  const thin = /rigging/.test(mat.name);
  mat.onBeforeCompile = (s) => {
    for (const k of keys) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAirPos; uniform float uPx;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        { vec4 ap=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          ap=instanceMatrix*ap;
        #endif
          vAirPos=(modelMatrix*ap).xyz; }${thin ? "\n{ mvPosition.xyz+=normalize(transformedNormal)*clamp(-mvPosition.z*uPx/projectionMatrix[1][1]*1.1-.015,0.,.07); gl_Position=projectionMatrix*mvPosition; }" : ""}`); // a rope is never drawn thinner than about a pixel, or it breaks into dots
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vAirPos; uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunCol;\n${NOISE}${SKY}${FOG}${RELIEF}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
        { vec3 D=normalize(vAirPos-cameraPosition), sk=airColor(D);
        ${rim ? `// the sky catches on an edge, most of all when the sun is behind it
          vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz); gl_FragColor.rgb+=sk*pow(1.-min(1.,abs(dot(wn,D))),4.)*(.22+.78*smoothstep(.1,.95,dot(D,uSunDir)))*${rim.toFixed(2)};` : ""}
        ${wet ? `// ripples of light thrown up off the water
          if(vAirPos.y<4.){ vec3 wc=normalize((vec4(normal,0.)*viewMatrix).xyz); gl_FragColor.rgb+=diffuseColor.rgb*uSunCol*max(uSunDir.y,.12)*caus(vAirPos.xz+vAirPos.y*.7,uTime)*exp(-max(vAirPos.y,0.)*.95)*(.3+.7*clamp(.75-wc.y,0.,1.))*.75; }` : ""}
          gl_FragColor.rgb=mix(gl_FragColor.rgb,sk,airDepth(cameraPosition,vAirPos)); }`);
    if (matt) s.fragmentShader = s.fragmentShader.replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>
          void RE_Matt(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 c,const in PhysicalMaterial m,inout ReflectedLight r){ if(m.roughness<${matt.toFixed(2)}) RE_Direct_Physical(l,p,n,v,c,m,r); else r.directDiffuse+=saturate(dot(n,l.direction))*l.color*RECIPROCAL_PI*m.diffuseColor; }
          #undef RE_Direct
          #define RE_Direct RE_Matt`).replace("#include <lights_fragment_maps>", `
          #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
          { vec3 sky_=getIBLIrradiance(geometryNormal); irradiance+=sky_; if(material.roughness<${matt.toFixed(2)}) radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness); else radiance+=sky_*RECIPROCAL_PI; }
          #endif
`);
    if (grain) s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        { float g1=fbm(vec2((vAirPos.x+vAirPos.z)*7.,vAirPos.y*1.6)), g2=fbm(vAirPos.xz*2.3+vAirPos.y*3.1); diffuseColor.rgb*=.62+.5*g1+.28*g2; roughnessFactor=clamp(roughnessFactor*(.72+.55*g2),.05,1.); }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\nnormal=relief(normal,vAirPos,7.,${grain.toFixed(3)});`);
    edit?.(s);
  };
  mat.customProgramCacheKey = () => `w${rim}${wet}${grain}m${matt}${thin ? "thin" : ""}${key}`;
  return mat;
}

export const damp = THREE.MathUtils.damp;
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;
export const smooth = THREE.MathUtils.smoothstep;

/** Small seeded generator, so the world is the same on every visit. */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quad = new THREE.BufferGeometry();
quad.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const qScene = new THREE.Scene();
const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const qMesh = new THREE.Mesh(quad);
qMesh.frustumCulled = false;
qScene.add(qMesh);

export function blit(r: THREE.WebGLRenderer, mat: THREE.Material, target: THREE.WebGLRenderTarget | null, face = 0, lod = 0) {
  qMesh.material = mat;
  r.setRenderTarget(target, face, lod);
  r.render(qScene, qCam);
}

export function pass(frag: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms,
    vertexShader: "in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: "precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; in vec2 vUv;\n" + frag, ...extra,
  });
}

/** Bakes the tile every shader's noise is read from. Call once, before anything is drawn. */
export function bakeNoise(r: THREE.WebGLRenderer) {
  const t = new THREE.WebGLRenderTarget(1024, 1024, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 4 });
  blit(r, pass(`out vec4 o; ${RAW_NOISE}
    float net(vec2 p,float n){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),q=g+h22(mod(i+g,n))-f; float d=dot(q,q); if(d<a){b=a;a=d;}else if(d<b)b=d; } return sqrt(b)-sqrt(a); }
    void main(){ float s=0.,a=.5,n=32.; for(int i=0;i<5;i++){ s+=a*tn(vUv*n+float(i)*vec2(3.,7.),n); n*=2.; a*=.5; }
      vec2 w=vec2(tn(vUv*20.,20.),tn(vUv*20.+9.,20.))-.5; float e=net(vUv*16.+w*1.1,16.), c=pow(1.-smoothstep(0.,.42,e),2.6)+.35*pow(1.-smoothstep(0.,.5,net(vUv*37.+w*1.4,37.)),2.);
      o=vec4(s,tn(vUv*64.,64.),tn(vUv*128.,128.),min(1.,c)); }`, {}), t);
  U.uNoise.value = t.texture;
}
