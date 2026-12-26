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
        vec4 A=textureLod(d0,b/${L0.toFixed(2)},0.); float f=smoothstep(.55,.95,A.a)*smoothstep(.62,1.05,uSea); if(f<.01||landH(b)>-6.) return;
        vec3 D=A.xyz+textureLod(d1,b/${L1.toFixed(2)},0.).xyz, W=vec3(uWind.x,0.,uWind.y); float w=6.+8.*uSea*r.w, y=(.5+1.5*r.z)*t*(1.-.55*t)*T; vP=vec3(b.x,0.,b.y)+D+W*w*t*T*.62+vec3(0.,y+.15,0.);
        float far=length(cameraPosition-vP); a=f*smoothstep(0.,.2,t)*smoothstep(1.,.3,t)*.34*smoothstep(B*.5,B*.32,length(b-cameraPosition.xz))*smoothstep(3.,12.,far); if(a<.006) return;
        // drawn out along the wind, however it runs across the picture; end on, it is only a puff
        vec4 c=viewMatrix*vec4(vP,1.); vec2 d=(mat3(viewMatrix)*W).xy; float l=length(d); d=l>1e-3?d/l:vec2(1.,0.); float size=(.7+1.5*r.w)*(.6+1.3*t); c.xy+=(d*q.x*(1.2+3.2*l)+vec2(-d.y,d.x)*q.y)*size; amb=sky(vec3(0.,1.,0.),7.); air=vec4(airColor(normalize(vP-cameraPosition)),airDepth(cameraPosition,vP)); gl_Position=projectionMatrix*c; }`,
    fragmentShader: `precision highp float; precision highp sampler2D; in vec2 q; in float a,sd,t; flat in vec3 amb; flat in vec4 air; in vec3 vP; out vec4 o; uniform vec3 cameraPosition,uSunDir,uSunCol; ${NOISE}
      void main(){ float d=length(q)*2.; if(d>1.) discard; float n=fbm(vec2(q.x*2.2-t*.8,q.y*4.2)+sd*37.)*.6+fbm(vec2(q.x*6.-t*1.6,q.y*13.)+sd*91.)*.4, k=smoothstep(.0,.55,(1.-d*d)*.95-(1.-n)*.95)*a; if(k<.004) discard;
        float mu=max(0.,dot(normalize(vP-cameraPosition),uSunDir)); vec3 c=vec3(.86,.9,.93)*(amb*(.6+.5*n)+uSunCol*(.05+.32*pow(mu,6.))); o=vec4(mix(c,air.rgb,air.a),k); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 9; return me;
}
