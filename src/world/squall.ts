import * as THREE from "three";
import { specks } from "./fx";
import { FOG, NOISE, SKY, U, clamp, damp, smooth } from "./shared";
import type { Ship } from "./ship";

const V3 = THREE.Vector3;
const HIGH = 165;
/** The line a spout hangs on, in metres from its foot. Wanders slowly, more the higher it gets. */
const BEND = `vec2 bend(float y,float t){ return vec2(sin(y*3.1+t*.5)*10.*y+sin(y*7.-t*.9)*2.4*y,cos(y*2.6+t*.42)*9.*y); }`;

/** The squall: turning columns of water, rain drawn across the sea, and the odd stroke of light. */
export class Squall {
  root = new THREE.Group(); at = new V3(); /** How deep in it the ship is, 0 to 1. */ storm = 0; /** How hard a spout has hold of her. */ grip = 0;
  private spouts: THREE.Mesh[] = []; private rain: THREE.Points; private rainK: THREE.IUniform; private veil: THREE.Mesh; private bolt: THREE.Mesh; private boltK: THREE.IUniform; private boat = { value: new THREE.Vector4() }; private next = 9; private since = 99; private strokes = 0;

  constructor(low: boolean) {
    // a spout is one sheet that always faces you. How much water you look through, and which side of the turning column you see, is worked out across it: so no seam, no far wall, no edge
    const g = new THREE.PlaneGeometry(2, 1, 1, 48); g.translate(0, 0.5, 0);
    const make = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, k: { value: 0 }, boat: this.boat },
      vertexShader: `uniform float uTime; varying vec4 q; varying vec3 vP; ${BEND} void main(){ float y=uv.y*uv.y*.35+uv.y*.65, h=y*${HIGH.toFixed(1)}; vec2 b=bend(y,uTime); vec4 w=modelMatrix*vec4(b.x,h,b.y,1.); float s=length(modelMatrix[0].xyz);
        float R=(3.3+7.*y+58.*pow(y,3.6)), W=R*1.5+14.*exp(-y*9.); vec3 t=cameraPosition-w.xyz; vec2 r=normalize(vec2(t.z,-t.x)); w.xz+=r*position.x*W*s; vP=w.xyz; q=vec4(position.x*W/R,h,position.x*W,R); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime,k; uniform vec4 boat; uniform vec3 uSunDir,uSunCol; varying vec4 q; varying vec3 vP; ${NOISE}${SKY}${FOG}
        void main(){ float h=q.y, y=h/${HIGH.toFixed(1)}, t=uTime, wob=.20*sin(h*.19-t*1.7+q.x*1.3)+.13*sin(h*.43-t*2.6-q.x*2.1)+.42*(fbm(vec2(q.x*.9+t*.4,h*.07-t*.7))-.5)+.34*(fbm(vec2(q.x*3.1-t*.9,h*.3-t*1.6))-.5); float s=q.x*(1.+wob*.8), in_=max(0.,1.-s*s), c=sqrt(in_), a=asin(clamp(s,-1.,1.));
          float tw=h*.30/(1.+h*.022); vec2 f=vec2((a-tw)*1.6-t*2.5,h*.055+a*.3-t*.7), b=vec2((-a-tw)*1.6-t*2.5+9.4,h*.055-a*.3-t*.7); float n=fbm(f)*.5+fbm(f*vec2(3.1,2.3)+3.)*.32+fbm(f*vec2(8.3,6.1))*.18, m=fbm(b), lump=smoothstep(.32,.62,fbm(vec2(a*.35-t*.5,h*.045-t*.55))); // near side, far side: the same winding seen from within
          float thick=mix(2.3,.95,smoothstep(0.,.32,y))*smoothstep(1.,.55,y+wob*.5), core=1.-exp(-in_*(.22+1.9*smoothstep(.36,.68,n)+.5*m)*thick*(.62+.62*lump));
          float foot=smoothstep(1.,.05,abs(q.z)/(8.+11.*exp(-h*.12))+(.40-fbm(vec2(q.z*.22-t*1.1,h*.24-t*.8))*.7-fbm(vec2(q.z*.8-t*2.,h*.9-t*1.7))*.3)*1.6)*exp(-max(0.,h-3.)*.085)*1.45*smoothstep(1.,.6,abs(q.z)/(q.w*1.5+14.*exp(-y*9.))), al=min(1.,max(core,foot)+.4*min(core,foot));
          vec2 e=vP.xz-boat.xy; float l=clamp(dot(e,boat.zw),-17.,19.), near=length(e-boat.zw*l); al*=mix(1.,smoothstep(2.5,15.,near),1.-smoothstep(28.,42.,vP.y)); al*=smoothstep(5.,30.,distance(vP,cameraPosition))*smoothstep(-2.5,1.5,vP.y)*k; if(al<.003) discard;
          vec3 D=normalize(vP-cameraPosition), amb=sky(vec3(0.,1.,0.),7.); vec2 to=normalize(cameraPosition.xz-vP.xz), sl=normalize(uSunDir.xz+1e-4); float dark=c*c*smoothstep(1.,.5,abs(s)*1.4), turn=dot(vec2(to.y,-to.x),sl)*clamp(s,-1.,1.); vec3 col=amb*(.12+.92*smoothstep(.28,.74,n)-.26*dark*(1.-.5*y))*(1.+.55*turn); /* lit from one side, so it is round */ col=mix(col,amb*(.62+.8*n),smoothstep(.1,.8,foot)*.9); col+=uSunCol*.05*pow(max(0.,dot(D,uSunDir)),3.)*(1.-c); col=mix(col,sky(normalize(vec3(D.x,max(D.y,.06),D.z)),3.5),smoothstep(.22,.85,y)*.92);
          gl_FragColor=vec4(applyAir(col,cameraPosition,vP),al); }` });
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(g, make()); o.frustumCulled = false; o.renderOrder = 7; o.layers.enable(1); o.visible = false; o.scale.setScalar(i ? 0.74 : 1); this.spouts.push(o); this.root.add(o); }
    this.rain = specks(low ? 1400 : 3200, [46, 26, 46], { color: 0xa9c4dc, power: 0.16, size: 0.42, vel: [13, -34, 5], wander: 0, streak: true }); this.rain.layers.set(2); this.rainK = (this.rain.material as THREE.ShaderMaterial).uniforms.k; this.rain.visible = false; this.root.add(this.rain);
    // further off, rain is not drops but curtains; and along the foot of them the wind tears the tops off the waves
    const v = new THREE.CylinderGeometry(88, 88, 96, 40, 1, true); v.translate(0, 34, 0);
    this.veil = new THREE.Mesh(v, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, uniforms: { ...U, k: { value: 0 } }, vertexShader: "varying vec3 vP; varying vec2 q; void main(){ q=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: `uniform float uTime,k; varying vec3 vP; varying vec2 q; ${NOISE}${SKY}${FOG} void main(){ float u=q.x*32., h=vP.y, t=uTime; vec2 p=vec2(u-h*.011,h*.012); float veil=smoothstep(80.,30.,h)*smoothstep(.5,9.,h), thread=.5; if(veil>0.) veil*=smoothstep(.40,.72,fbm(vec2(p.x*.7+t*.05,p.y*.35))); if(veil>0.){ thread=fbm(vec2(p.x*20.,h*.03+t*1.5))*.6+fbm(vec2(p.x*44.,h*.05+t*2.4))*.4; veil*=.42+.55*smoothstep(.25,.80,thread); }
          float drift=0.; if(h<15.) drift=smoothstep(.46,.78,fbm(vec2(u*2.-t*.42,h*.16+.2*sin(u*3.+t))) *.65+fbm(vec2(u*7.-t*1.1,h*.5))*.35)*exp(-max(h,0.)*.27)*smoothstep(-1.5,1.5,h); float a=(veil*.46+drift*.6)*k; if(a<.003) discard; vec3 c=airColor(normalize(vP-cameraPosition)); gl_FragColor=vec4(mix(c*(.74+.30*thread),sky(vec3(0.,1.,0.),7.)*.9,clamp(drift*1.5,0.,1.)),a); }` }));
    this.veil.frustumCulled = false; this.veil.renderOrder = 5; this.veil.visible = false; this.root.add(this.veil);
    // one stroke of lightning, with its branches; turned and mirrored so it is never the same twice running
    const P: number[] = [], K: number[] = [], h = (i: number) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s) - 0.5; }; let id = 0;
    const limb = (x: number, y: number, to: number, w: number, lean: number, deep: number) => { while (y > to) { const dy = 6 + 9 * (h(id++) + 0.5), nx = x + (h(id++) * 1.5 + lean) * dy, ny = Math.max(to, y - dy), w1 = w * 0.94; P.push(x - w, y, 0, x + w, y, 0, nx - w1, ny, 0, nx - w1, ny, 0, x + w, y, 0, nx + w1, ny, 0); K.push(-1, 1, -1, -1, 1, 1); if (deep < 2 && h(id++) > 0.18) limb(nx, ny, Math.max(to, ny - 26 - 60 * (h(id++) + 0.5)), w * 0.45, lean + (h(id++) > 0 ? 0.75 : -0.75), deep + 1); x = nx; y = ny; w = w1; } }; limb(0, 215, -2, 1.9, 0.05, 0);
    const bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute("e", new THREE.Float32BufferAttribute(K, 1)); this.boltK = { value: 0 };
    this.bolt = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: this.boltK }, vertexShader: "attribute float e; varying float v,y; void main(){ v=e; y=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "uniform float k; varying float v,y; void main(){ float d=1.-abs(v); gl_FragColor=vec4(vec3(.62,.74,1.)*(d*d*1.6+d*d*d*d*9.)*k*smoothstep(215.,150.,y),1.); }" })); this.bolt.frustumCulled = false; this.bolt.visible = false; this.root.add(this.bolt);
  }

  update(t: number, dt: number, ship: Ship, cam: THREE.PerspectiveCamera, sailing: boolean, calm: boolean, thunder?: () => void) {
    // it walks slowly round the middle of the sea
    const p = ship.root.position, a = 1.9 + t * 0.0045; this.at.set(Math.sin(a) * 470, 0, -Math.cos(a) * 470); const near = Math.hypot(p.x - this.at.x, p.z - this.at.z); this.storm = sailing ? 1 - smooth(near, 110, 290) : 0; this.boat.value.set(p.x, p.z, ship.fx, ship.fz);
    const show = sailing ? 1 - smooth(near, 950, 1100) : 0;
    this.spouts.forEach((o, i) => {
      const b = t * 0.09 * (i % 2 ? -1 : 1) + i * 2.1, R = 34 + i * 26, k = (o.material as THREE.ShaderMaterial).uniforms.k; o.position.set(this.at.x + Math.cos(b) * R, -1.5, this.at.z + Math.sin(b) * R); k.value = damp(k.value, show, 1.5, dt); o.visible = k.value > 0.004;
      if (!sailing) return; const dx = p.x - o.position.x, dz = p.z - o.position.z, d = Math.hypot(dx, dz), R2 = i ? 30 : 42; if (d < R2) { const f = 1 - d / R2; p.x += (-dx / d) * f * 9 * dt + (-dz / d) * f * 26 * dt; p.z += (-dz / d) * f * 9 * dt + (dx / d) * f * 26 * dt; this.grip = Math.min(1, this.grip + dt * f * 1.4); ship.heading += f * 2.3 * dt; if (d < 9) { p.x += (dx / d) * 60 * dt * 4; p.z += (dz / d) * 60 * dt * 4; } }
    });
    this.grip = damp(this.grip, 0, 0.5, dt);
    this.rain.visible = this.veil.visible = this.storm > 0.03; this.rainK.value = this.storm; ((this.veil.material as THREE.ShaderMaterial).uniforms.k).value = this.storm; this.rain.position.set(cam.position.x, cam.position.y - 15, cam.position.z); this.veil.position.set(cam.position.x, 0, cam.position.z);
    this.since += dt; if (this.storm > 0.4 && t > this.next) { this.next = t + 4 + Math.random() * 7; this.since = 0; this.strokes++; thunder?.(); cam.getWorldDirection(this.bolt.position); const y = Math.atan2(this.bolt.position.x, this.bolt.position.z) + (((this.strokes * 0.618) % 1) - 0.5) * 1.1, D = 520 + 240 * ((this.strokes * 0.381) % 1); this.bolt.position.set(cam.position.x + Math.sin(y) * D, 0, cam.position.z + Math.cos(y) * D); this.bolt.rotation.y = y; this.bolt.scale.x = (this.strokes % 2 ? 1 : -1) * (0.8 + 0.5 * ((this.strokes * 0.73) % 1)); }
    const s = this.since, on = (at: number, fall: number) => (s < at ? 0 : Math.min(1, (s - at) / 0.035) * Math.exp(-(s - at) * fall)), light = Math.max(on(0, 7), 0.8 * on(0.17, 4.2)); // struck twice, the second dying slowly
    if (this.storm > 0.05 && !calm) U.uFlash.value = light * 1.25 * this.storm; this.boltK.value = calm ? 0 : clamp(Math.max(on(0, 13), on(0.17, 9)), 0, 1) * this.storm; this.bolt.visible = this.boltK.value > 0.01;
  }
  /** The foot of the spout nearest a place. */
  foot(i: number) { return this.spouts[i].position; }
  /** What only shows inside it. */
  get weather() { return [this.rain, this.veil, this.bolt]; }
  get columns() { return this.spouts; }
}
