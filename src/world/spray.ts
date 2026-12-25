import * as THREE from "three";
import { FOG, NOISE, SKY, U } from "./shared";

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
