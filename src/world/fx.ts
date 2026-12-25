import * as THREE from "three";
import { FOG, NOISE, SKY, U, rng } from "./shared";

/** Specks in the air: embers, fireflies, spray, rain. Moved entirely on the GPU. */
export function specks(n: number, box: [number, number, number], o: { color: number; power: number; size: number; vel: [number, number, number]; wander: number; blink?: number; streak?: boolean; soft?: boolean }) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { p.set([Math.random(), Math.random(), Math.random()], i * 3); r[i] = Math.random(); }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("r", new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, box: { value: new THREE.Vector3(...box) }, vel: { value: new THREE.Vector3(...o.vel) }, col: { value: new THREE.Color(o.color).multiplyScalar(o.power) }, k: { value: 1 }, H: { value: 900 } },
    vertexShader: `attribute float r; uniform float uTime,H; uniform vec3 box,vel; varying float a; varying float vr;
      void main(){ vec3 q=fract(position+vel*uTime*(.6+.8*r)/box); vec3 e=smoothstep(0.,.12,q)*smoothstep(1.,.88,q); a=e.x*e.y*e.z; vr=r;
        vec3 w=(q-vec3(.5,0.,.5))*box+${o.wander.toFixed(2)}*vec3(sin(uTime*(.5+r)+r*40.),sin(uTime*(.7+r)+r*70.)*.6,cos(uTime*(.4+r)+r*90.));
        ${o.blink ? `a*=pow(.5+.5*sin(uTime*(${o.blink.toFixed(2)}+r*1.6)+r*50.),3.);` : ""}
        vec4 mv=modelViewMatrix*vec4(w,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(${o.size.toFixed(3)}*(.5+r)*H/-mv.z,1.,${o.soft ? "600." : "64."}); }`,
    fragmentShader: `uniform vec3 col; uniform float k; varying float a,vr; void main(){ vec2 q=gl_PointCoord-.5; float d=${o.streak ? "length(q*vec2(9.,1.))" : "length(q)"}; float s=smoothstep(.5,0.,d); gl_FragColor=vec4(col*s*s*a*k,1.); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 9;
  return pts;
}

/** Big soft drifting smoke, lit from below if asked. */
export function plume(n: number, h: number, r0: number, r1: number, o: { dark: [number, number, number]; hot?: [number, number, number]; drift?: number; speed?: number; alpha?: number }) {
  const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.PlaneGeometry(1, 1).index; g.setAttribute("position", new THREE.PlaneGeometry(1, 1).getAttribute("position"));
  const r = new Float32Array(n * 2); for (let i = 0; i < n; i++) { r[i * 2] = i / n; r[i * 2 + 1] = Math.random(); }
  g.setAttribute("r", new THREE.InstancedBufferAttribute(r, 2)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, dark: { value: new THREE.Vector3(...o.dark) }, hot: { value: new THREE.Vector3(...(o.hot ?? [0, 0, 0])) } },
    vertexShader: `attribute vec2 r; uniform float uTime; varying vec2 q; varying float t; varying float s_; varying vec3 vP;
      void main(){ t=fract(r.x+uTime*${(o.speed ?? 0.03).toFixed(4)}); s_=r.y; q=position.xy; float R=mix(${r0.toFixed(1)},${r1.toFixed(1)},pow(t,.75));
        vec3 c=vec3(sin(r.y*50.)*R*.35+t*t*${(o.drift ?? 20).toFixed(1)},t*${h.toFixed(1)},cos(r.y*77.)*R*.35); vec4 w=modelMatrix*vec4(c,1.); vP=w.xyz; vec4 mv=viewMatrix*w; float a=r.y*6.28+uTime*.05*(r.y-.5); mv.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*R*2.; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 cameraPosition2; uniform float uTime; uniform vec3 dark,hot,uSunDir,uSunCol; varying vec2 q; varying float t,s_; varying vec3 vP; ${NOISE}${SKY}${FOG}
      void main(){ float d=length(q)*2.; float n=fbm(q*3.+s_*20.+uTime*.04)*.65+fbm(q*9.+s_*9.-uTime*.06)*.35; float a=smoothstep(1.,.15,d+(.5-n)*2.1)*smoothstep(0.,.08,t)*smoothstep(1.,.45,t)*${(o.alpha ?? 0.5).toFixed(2)};
        vec3 c=dark*(sky(vec3(0.,1.,0.),7.)*(.6+.7*n)+uSunCol*.05*(.4+n)); c+=hot*pow(clamp(1.-t,0.,1.),7.)*(1.25-n); if(a<.004)discard; gl_FragColor=vec4(applyAir(c,cameraPosition,vP),a); }`,
  });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 7; me.layers.enable(1);
  return me;
}

/** Light you can see in the air. */
export function beam(len: number, r0: number, r1: number, color: number, power: number) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 40, 1, true); g.translate(0, len / 2, 0); g.rotateX(Math.PI / 2);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, col: { value: new THREE.Color(color).multiplyScalar(power) } },
    vertexShader: "varying float z; varying vec3 n,v,w; void main(){ z=uv.y; vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; n=normalize(mat3(modelMatrix)*normal); v=normalize(cameraPosition-p.xyz); gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: `uniform vec3 col; uniform float uTime; varying float z; varying vec3 n,v,w; ${NOISE} void main(){ float e=pow(clamp(abs(dot(n,v)),0.,1.),2.2); float dust=.7+.6*fbm(w.xz*.05+w.y*.08+uTime*.1); gl_FragColor=vec4(col*e*(.55*pow(clamp(1.-z,0.,1.),1.7)+1.6*exp(-z*13.))*dust,1.); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 8;
  return me;
}

/** Water in the air. Quads drawn out along their own path, lit by the sun and the sky, never adding light of their own. */
function mist(n: number, u: Record<string, THREE.IUniform>, body: string) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), r = new Float32Array(n * 4), rand = rng(5); g.index = q.index; g.setAttribute("position", q.getAttribute("position"));
  for (let i = 0; i < n * 4; i++) r[i] = rand(); g.setAttribute("r", new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `precision highp float; precision highp sampler2D; in vec3 position; in vec4 r; uniform mat4 projectionMatrix,viewMatrix; uniform vec3 cameraPosition; uniform float uTime,uSea; uniform vec2 uWind; uniform sampler2D d0,d1,uBow; out vec2 q; out float a,sd,fine; flat out vec3 amb; flat out vec4 air; ${SKY}${FOG} out vec3 vP;
      float h1(float x){ return fract(sin(x*12.9898)*43758.5453); }
      void main(){ vec3 p=vec3(0.),v=vec3(0.,1.,0.); float size=0.,k=1.; a=0.; sd=r.w; fine=0.; ${body}
        q=position.xy; vP=p; amb=vec3(0.); air=vec4(0.); a*=smoothstep(1.5,9.,length(cameraPosition-p)); if(a<.006){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec4 c=viewMatrix*vec4(p,1.); vec2 d=(mat3(viewMatrix)*v).xy; float l=length(d); d=l>1e-3?d/l:vec2(0.,1.); k=1.+(k-1.)*min(1.,l/6.); c.xy+=(d*position.y*k+vec2(d.y,-d.x)*position.x)*size; amb=sky(vec3(0.,1.,0.),7.); air=vec4(airColor(normalize(p-cameraPosition)),airDepth(cameraPosition,p)); gl_Position=projectionMatrix*c; }`,
    fragmentShader: `precision highp float; precision highp sampler2D; in vec2 q; in float a,sd,fine; flat in vec3 amb; flat in vec4 air; in vec3 vP; out vec4 o; uniform vec3 cameraPosition,uSunDir,uSunCol; uniform float uTime; ${NOISE}
      float beads(vec2 p){ vec2 i=floor(p),f=fract(p),h=h22(i); float r=.05+.3*h12(i+7.)*h.y; return smoothstep(r,r*.45,length((f-.35-.3*h)*vec2(1.,.62))); }
      void main(){ float d=length(q)*2.; if(d>1.) discard; float n=fbm(q*(1.3+sd)+sd*37.)*.6+fbm(q*5.1+sd*91.)*.4, k=mix(smoothstep(1.,.1,d+(.52-n)*2.6),beads(q*(6.+5.*sd)+sd*53.)*smoothstep(1.,.55,d+(.5-n)*1.2),fine)*a; // a cloud of vapour, or a handful of drops if(k<.004) discard;
        vec3 D=normalize(vP-cameraPosition); float mu=max(0.,dot(D,uSunDir)); vec3 c=vec3(.86,.9,.93)*(amb*.85+uSunCol*(.05+.32*pow(mu,6.)+.05*n)); o=vec4(mix(c,air.rgb,air.a),k); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 9; return me;
}
/** Torn off the crests by the wind, wherever the sea nearby is breaking. */
export const spindrift = (n: number, u: Record<string, THREE.IUniform>, L0: number, L1: number) => mist(n, u, `
        float T=1.5+1.3*r.w, x=uTime/T+r.z, t=fract(x), i=floor(x); const float B=190.; vec2 s=vec2(fract(r.x+h1(i+r.w*7.)),fract(r.y+h1(i*1.7+r.z*9.)))*B, b=cameraPosition.xz+mod(s-cameraPosition.xz,B)-B*.5;
        vec4 A=textureLod(d0,b/${L0.toFixed(2)},0.); float f=smoothstep(.35,.8,A.a)*smoothstep(.62,1.05,uSea); if(f>.01){ vec3 D=A.xyz+textureLod(d1,b/${L1.toFixed(2)},0.).xyz; float w=5.+7.*uSea*r.w;
          v=vec3(uWind.x*w,(1.2+2.6*r.z)*(1.-1.5*t),uWind.y*w); p=vec3(b.x,0.,b.y)+D+vec3(uWind.x*w*t*T*.6,(1.2+2.6*r.z)*t*(1.-.75*t)*T*.55+.1,uWind.y*w*t*T*.6);
          fine=step(.6,r.x); size=(.5+1.5*r.w)*(.6+1.5*t); k=2.4; a=f*smoothstep(0.,.18,t)*smoothstep(1.,.35,t)*.42*smoothstep(B*.5,B*.32,length(b-cameraPosition.xz)); }`);
/** Thrown up by the stem. Each drop remembers where the bow was, and how hard it struck, when it left the water. */
export const bowSpray = (n: number, u: Record<string, THREE.IUniform>) => mist(n, u, `
        float T=1.15+.55*r.w, x=uTime/T+r.z, t=fract(x), born=(floor(x)-r.z)*T; int sl=int(mod(floor(born*30.),64.)); vec4 A=texelFetch(uBow,ivec2(sl,0),0), H=texelFetch(uBow,ivec2(sl,1),0);
        if(A.w>.02&&born>0.){ float i=floor(x), s=r.x<.5?-1.:1., e=h1(i+r.y*31.), g=h1(i*2.3+r.w*17.), drop=step(.62,r.y), back=e*e*5.; vec2 fw=H.xy, sd2=vec2(-fw.y,fw.x)*s, hz=sd2*(1.6+3.6*g)*(.6+.5*A.w)+fw*H.z*(.62-.25*e); float up=(2.2+4.6*h1(i*3.1+r.x*13.))*(.45+.62*A.w)*mix(.7,1.,drop), S=t*T;
          p=vec3(A.x,A.y,A.z)+vec3(fw.x,0.,fw.y)*(-back)+vec3(sd2.x,0.,sd2.y)*(.35+back*.36); vec2 dr=hz*S*(1.-.22*S)+uWind*S*S*1.1; p+=vec3(dr.x,up*S-mix(3.4,4.9,drop)*S*S,dr.y); v=vec3(hz.x,up-9.8*S,hz.y);
          fine=drop; size=mix(.8+2.6*t,(.3+.55*g)*(.6+.9*t),drop); k=mix(1.7,2.3,drop); a=smoothstep(0.,.08,t)*smoothstep(1.,.4,t)*min(1.,A.w)*mix(.17,.6,drop); }`);
