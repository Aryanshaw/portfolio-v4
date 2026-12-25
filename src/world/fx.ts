import * as THREE from "three";
import { FOG, NOISE, SKY, U } from "./shared";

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
