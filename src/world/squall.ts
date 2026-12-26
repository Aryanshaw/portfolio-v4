import * as THREE from "three";
import { FOG, NOISE, SKY, U, clamp, damp, rng, smooth } from "./shared";
import type { Ship } from "./ship";

const V3 = THREE.Vector3;
/** What the world tells the storm (where the story stands, how fast she runs), and what the storm tells the world: the light of a stroke that falls near, and the glow of one that stays in the clouds. */
export const omen = { act: "none" as string, danger: 0, bolt: new THREE.Vector4(0, 1, 0, 0), sheet: new THREE.Vector4(0, 1, 0, 0), /** How far the wall has opened, 0 to 1. */ open: 0, /** How far its shadow has fallen over her, which is well before the rain. */ gloom: 0 };
const HIGH = 165;
/** The line a spout hangs on, in metres from its foot. Wanders slowly, more the higher it gets. */
const BEND = `vec2 bend(float y,float t){ return vec2(sin(y*3.1+t*.5)*10.*y+sin(y*7.-t*.9)*2.4*y,cos(y*2.6+t*.42)*9.*y); }`;

/** The squall: turning columns of water, rain drawn across the sea, and the odd stroke of light. */
export class Squall {
  root = new THREE.Group(); at = new V3(); /** How deep in it the ship is, 0 to 1. */ storm = 0; /** How hard a spout has hold of her. */ grip = 0;
  private spouts: THREE.Mesh[] = []; private rain: THREE.Mesh; private rainK: THREE.IUniform; private wall: THREE.Mesh; private wallK: THREE.IUniform; /** A stroke inside the wall, seen from far off: across, up, how bright. */ private spark = new V3(); private fell = [new V3(), new V3(), new V3()]; private rush = { value: new V3() }; private was = new V3(); private wind = new V3(); private drift = new THREE.Vector2(); private veil: THREE.Mesh; private bolt: THREE.Mesh; private boltK: THREE.IUniform; private boat = { value: new THREE.Vector4() }; private next = 9; private strokes = 0; private due: { t: number; kind: number }[] = []; private lit = -9; private power = 0; private kind = 0; private way = new V3();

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
          vec3 D=normalize(vP-cameraPosition), amb=sky(vec3(0.,1.,0.),7.); vec2 to=normalize(cameraPosition.xz-vP.xz), sl=normalize(uSunDir.xz+1e-4); float afar=smoothstep(160.,420.,distance(vP,cameraPosition)); al*=mix(1.,smoothstep(.62,.34,y),afar); float dark=c*c*smoothstep(1.,.5,abs(s)*1.4), turn=dot(vec2(to.y,-to.x),sl)*clamp(s,-1.,1.); vec3 col=amb*(.12+.92*smoothstep(.28,.74,n)-.26*dark*(1.-.5*y))*(1.+.55*turn); /* lit from one side, so it is round */ col=mix(col,amb*(.62+.8*n),smoothstep(.1,.8,foot)*.9); col+=uSunCol*.05*pow(max(0.,dot(D,uSunDir)),3.)*(1.-c); col=mix(col,sky(normalize(vec3(D.x,max(D.y,.06),D.z)),3.5),smoothstep(.22,.85,y)*.92*(1.-afar)); col*=1.-.55*afar;
          gl_FragColor=vec4(applyAir(col,cameraPosition,vP),al); }` });
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(g, make()); o.frustumCulled = false; o.renderOrder = 7; o.layers.enable(1); o.visible = false; o.scale.setScalar(i ? 0.74 : 1); this.spouts.push(o); this.root.add(o); }
    this.rainK = { value: 0 }; this.rain = downfall(low ? 1000 : 3200, this.fell, this.rush, this.rainK); this.rain.layers.set(2); this.rain.visible = false; this.root.add(this.rain);
    // from outside it is a wall: a drum of cloud winding over the sea, spread into a shelf at the top, rain hanging from its foot, an edge that holds the light. One sheet that faces you, on which the round of it is worked out
    const wg = new THREE.PlaneGeometry(2, 1, 1, 1); wg.translate(0, 0.5, 0); this.wallK = { value: 0 };
    this.wall = new THREE.Mesh(wg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, k: this.wallK, spark: { value: this.spark } },
      vertexShader: `varying vec2 q; varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(0.,0.,0.,1.); vec2 d=normalize(vec2(cameraPosition.z-w.z,w.x-cameraPosition.x)); q=vec2(position.x*${(REACH * 3.1).toFixed(1)},position.y*${TOP.toFixed(1)}); w.xz+=d*q.x; w.y+=q.y; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime,k; uniform vec3 uSunDir,uSunCol,spark; varying vec2 q; varying vec3 vP; ${NOISE}${SKY}${FOG}
        // cloud in metres along the drum: heaps with smaller heaps on them
        float heap(vec2 p){ float a=textureLod(uNoise,p*.00030,0.).r, b=textureLod(uNoise,p*.00115+.3,0.).r, c=textureLod(uNoise,mat2(.8,.6,-.6,.8)*p*.0040+.7,0.).r; return a*.46+b*.33+c*.21; }
        void main(){ float h=q.y/${TOP.toFixed(1)}, t=uTime, wob=textureLod(uNoise,vec2(q.x*.00012+.37,h*.11-t*.0004),0.).r-.5;
          float R=${REACH.toFixed(1)}*(1.02-.34*smoothstep(0.,.34,h)+.10*smoothstep(.3,.5,h)+1.9*pow(smoothstep(.42,1.,h),1.6))*(1.+wob*.5), s=q.x/R; if(abs(s)>1.25) discard; float e=clamp(s,-.985,.985), th=asin(e), c=sqrt(1.-e*e);
          // it winds: higher up it is further round, and it climbs as it goes
          float arc=q.x; vec2 p=vec2(arc+t*11.,(q.y+arc*.10)*1.5-t*.8); float n=heap(p), nu=heap(p+vec2(16.,30.)), lay=.5+.5*sin((q.y+arc*.17)*.075+n*13.+wob*5.);
          vec3 D=normalize(vP-cameraPosition), side=vec3(D.z,0.,-D.x), N=normalize(side*-e+vec3(0.,.35-.9*smoothstep(.45,.9,h),0.)-D*c); // which way this part of the drum looks
          float al=smoothstep(1.04,.90,abs(s)+(.48-n)*1.1)*smoothstep(.98,.70,h+(.48-n)*.8), hang=smoothstep(.30,.02,h), ra=arc+q.y*.55, veil=textureLod(uNoise,vec2(ra*.0009+t*.0012,q.y*.0011+t*.004),0.).r*.62+textureLod(uNoise,vec2(ra*.0041-t*.002,q.y*.0008+.4+t*.006),0.).r*.38; /* blown aslant, broad falls with finer ones in them */ al*=mix(1.,smoothstep(.24,.78,veil)*.75+.2,hang)*smoothstep(0.,.02,h)*k; if(al<.004) discard;
          vec3 amb=sky(vec3(0.,1.,0.),7.), air=airColor(D); float relief=clamp((n-nu)*7.,-1.,1.), sun=max(0.,dot(N,uSunDir)+.12), mass=smoothstep(.3,.72,n);
          vec3 col=mix(amb*vec3(.10,.125,.145),air*.30,.12+.30*h*h)*(.6+.5*mass)*(.84+.24*lay)*(1.+.5*relief); col*=mix(1.,.62,smoothstep(.42,.52,h)*smoothstep(.8,.55,h)); // the shelf hangs over its own shadow
          col+=uSunCol*vec3(1.,.93,.86)*sun*(.004+.045*mass*max(0.,.25+relief))*smoothstep(.2,.7,h);
          float mu=max(0.,dot(D,uSunDir)), rim=smoothstep(.75,.15,al/max(k,.01)); col+=uSunCol*(pow(mu,4.)*.05+pow(mu,28.)*.35)*rim; // where it thins, the light comes through
          col=mix(col,air*(.40+.35*veil),hang*.7); { vec2 g=(q-spark.xy)/vec2(150.,85.); col+=vec3(.55,.68,1.)*spark.z*exp(-dot(g,g))*(.2+2.6*n*n)*(1.-.5*hang); }
          gl_FragColor=vec4(mix(col,air,airDepth(cameraPosition,vP)*.55),min(al*1.15,.985)); }` })); this.wall.frustumCulled = false; this.wall.renderOrder = 2; this.wall.visible = false; this.root.add(this.wall);
    // further off, rain is not drops but curtains; and along the foot of them the wind tears the tops off the waves
    const v = new THREE.CylinderGeometry(170, 170, 190, 48, 1, true); v.translate(0, 78, 0); // past the arms and the ships near her, or they would stick out through it
    this.veil = new THREE.Mesh(v, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, uniforms: { ...U, k: { value: 0 } }, vertexShader: "varying vec3 vP; varying vec2 q; void main(){ q=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: `uniform float uTime,k; varying vec3 vP; varying vec2 q; ${NOISE}${SKY}${FOG} void main(){ float u=q.x*62., h=vP.y, t=uTime; vec2 p=vec2(u-h*.026,h*.012); float veil=smoothstep(165.,60.,h)*smoothstep(.5,9.,h), thread=.5; if(veil>0.) veil*=smoothstep(.34,.80,fbm(vec2(p.x*.6+t*.05,p.y*.9+t*.03))); if(veil>0.){ thread=fbm(vec2(p.x*13.,h*.05+t*1.5))*.5+fbm(vec2(p.x*41.,h*.09+t*2.4))*.5; veil*=.74+.26*smoothstep(.25,.80,thread); }
          float drift=0.; if(h<34.) drift=smoothstep(.36,.80,fbm(vec2(u*.55-t*.30,h*.055+.25*sin(u*.9+t*.4)))*.55+fbm(vec2(u*1.9-t*.95,h*.17))*.30+fbm(vec2(u*6.-t*2.1,h*.42))*.15)*exp(-max(h,0.)*.085)*smoothstep(-9.,1.5,h); float a=(veil*.40+drift*.8)*k; if(a<.003) discard; vec3 c=airColor(normalize(vP-cameraPosition)); gl_FragColor=vec4(mix(c*(.86+.16*thread),sky(vec3(0.,1.,0.),7.)*.9,clamp(drift*1.5,0.,1.)),a); }` }));
    this.veil.frustumCulled = false; this.veil.renderOrder = 5; this.veil.visible = false; this.root.add(this.veil);
    // one stroke of lightning, with its branches; turned and mirrored so it is never the same twice running
    const P: number[] = [], K: number[] = [], h = (i: number) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s) - 0.5; }; let id = 0;
    const limb = (x: number, y: number, to: number, w: number, lean: number, deep: number) => { while (y > to) { const dy = 6 + 9 * (h(id++) + 0.5), nx = x + (h(id++) * 1.5 + lean) * dy, ny = Math.max(to, y - dy), w1 = w * 0.94; P.push(x - w, y, 0, x + w, y, 0, nx - w1, ny, 0, nx - w1, ny, 0, x + w, y, 0, nx + w1, ny, 0); K.push(-1, 1, -1, -1, 1, 1); if (deep < 2 && h(id++) > 0.18) limb(nx, ny, Math.max(to, ny - 26 - 60 * (h(id++) + 0.5)), w * 0.45, lean + (h(id++) > 0 ? 0.75 : -0.75), deep + 1); x = nx; y = ny; w = w1; } }; limb(0, 215, -2, 1.9, 0.05, 0);
    const bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute("e", new THREE.Float32BufferAttribute(K, 1)); this.boltK = { value: 0 };
    this.bolt = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: this.boltK }, vertexShader: "attribute float e; varying float v,y; void main(){ v=e; y=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "uniform float k; varying float v,y; void main(){ float d=1.-abs(v); gl_FragColor=vec4(vec3(.62,.74,1.)*(d*d*1.6+d*d*d*d*9.)*k*smoothstep(215.,150.,y),1.); }" })); this.bolt.frustumCulled = false; this.bolt.visible = false; this.root.add(this.bolt);
  }

  update(t: number, dt: number, ship: Ship, cam: THREE.PerspectiveCamera, sailing: boolean, calm: boolean, thunder?: (near: number) => void) {
    // it walks slowly round the middle of the sea; once it has hold of a ship it leans after her, but never as far as an island
    const p = ship.root.position, a = 1.9 + t * 0.0045, hunting = /kraken|raiders|giant|escape/.test(omen.act), D = this.drift; this.at.set(Math.sin(a) * 470, 0, -Math.cos(a) * 470);
    { let x = 0, z = 0; if (sailing && hunting) { x = p.x - this.at.x; z = p.z - this.at.z; const X = this.at.x + x, Z = this.at.z + z, R = Math.hypot(X, Z), q = R > 520 ? 520 / R : 1; x = X * q - this.at.x; z = Z * q - this.at.z; } const dx = x - D.x, dz = z - D.y, l = Math.hypot(dx, dz), v = Math.min(l, (omen.act === "escape" ? 12 : hunting ? Math.max(24, ship.speed) : 5) * dt); if (l > 0.01) { D.x += (dx / l) * v; D.y += (dz / l) * v; } this.at.x += D.x; this.at.z += D.y; }
    const near = Math.hypot(p.x - this.at.x, p.z - this.at.z); omen.open = omen.act === "clear" ? Math.min(1, omen.open + dt / 8) : near > 620 || !sailing ? 0 : omen.open; const shut = 1 - omen.open * omen.open * (3 - 2 * omen.open); this.storm = sailing ? (1 - smooth(near, 185, 430)) * shut : 0; this.boat.value.set(p.x, p.z, ship.fx, ship.fz);
    omen.gloom = sailing ? (1 - smooth(near, 215, 560)) * shut : 0;
    { const c = Math.hypot(cam.position.x - this.at.x, cam.position.z - this.at.z); this.wallK.value = damp(this.wallK.value, sailing ? shut * (1 - smooth(c, 1500, 1800)) * smooth(c, 215, 400) : 0, 1.2, dt); this.wall.visible = this.wallK.value > 0.01; this.wall.position.set(this.at.x, -3, this.at.z); }
    const show = sailing ? (1 - smooth(near, 1000, 1200)) * shut : 0;
    this.spouts.forEach((o, i) => {
      const b = t * (i % 2 ? -0.05 : 0.07) + i * 2.1, R = 62 + i * 48 + 34 * Math.sin(t * 0.11 + i * 2.4), k = (o.material as THREE.ShaderMaterial).uniforms.k; o.position.set(this.at.x + Math.cos(b) * R, -1.5, this.at.z + Math.sin(b) * R); k.value = damp(k.value, show, 1.5, dt); o.visible = k.value > 0.004;
      if (!sailing) return; const dx = p.x - o.position.x, dz = p.z - o.position.z, d = Math.hypot(dx, dz), R2 = i ? 30 : 42; if (d < R2) { const f = 1 - d / R2; p.x += (-dx / d) * f * 9 * dt + (-dz / d) * f * 26 * dt; p.z += (-dz / d) * f * 9 * dt + (dx / d) * f * 26 * dt; this.grip = Math.min(1, this.grip + dt * f * 1.4); ship.heading += f * 2.3 * dt; if (d < 9) { p.x += (dx / d) * 60 * dt * 4; p.z += (dz / d) * 60 * dt * 4; } }
    });
    this.grip = damp(this.grip, 0, 0.5, dt);
    this.rain.visible = this.veil.visible = this.storm > 0.03; this.rainK.value = this.storm; ((this.veil.material as THREE.ShaderMaterial).uniforms.k).value = this.storm; this.veil.position.set(cam.position.x, 0, cam.position.z);
    { // the wind is never steady: it veers, it drops, it comes again harder. What has fallen is added up, so a change of wind never moves a drop that is already in the air
      const G = 0.62 + 0.38 * Math.sin(t * 0.41) * Math.sin(t * 0.173 + 1) + 0.35 * Math.max(0, Math.sin(t * 0.77 + 2 * Math.sin(t * 0.21))) ** 3, b = 0.55 + 0.5 * Math.sin(t * 0.19) + 0.28 * Math.sin(t * 0.53 + 2), v = 9 + 19 * G * (0.4 + 0.6 * this.storm); this.wind.set(Math.cos(b) * v, -29, Math.sin(b) * v);
      this.fell.forEach((f, i) => { f.addScaledVector(this.wind, dt * (0.84 + 0.16 * i)); f.set(f.x % BOX[0], f.y % BOX[1], f.z % BOX[2]); });
      const c = cam.position, d = this.was.distanceTo(c); if (dt > 1e-3 && d < 6) this.rush.value.lerp(this.way.subVectors(c, this.was).divideScalar(dt).negate().add(this.wind), Math.min(1, dt * 14)); else if (d >= 6) this.rush.value.copy(this.wind); this.was.copy(c);
    }
    this.lightning(t, cam, calm, thunder);
    if (this.wall.visible && this.storm < 0.1 && !calm && t > this.next) { this.next = t + 2.5 + Math.random() * 6; if (t - this.lit > 0.4) { this.lit = t; this.spark.set((Math.random() - 0.5) * 420, 60 + Math.random() * 190, 0); } } this.spark.z = calm || this.storm >= 0.1 ? 0 : 1.5 * Math.min(1, (t - this.lit) / 0.04) * Math.exp(-(t - this.lit) * 4.5);
  }
  /** The story has a stroke of its own just now: these wait, so that there are still never more than three in a second. */
  hush(t: number) { this.due.length = 0; this.next = Math.max(this.next, t + 1.5); }
  /**
   * Strokes come in runs: most stay in the cloud, some fall far off, a few fall close and light one side of everything. However many are due, two flashes are
   * never less than 0.36 s apart, so there are never more than three in a second; and there are none for someone who asked for calm.
   */
  private lightning(t: number, cam: THREE.PerspectiveCamera, calm: boolean, thunder?: (near: number) => void) {
    if (this.storm > 0.3 && t > this.next) { const hot = clamp(0.3 + omen.danger * 0.7, 0, 1); this.next = t + (3.2 + Math.random() * 6.5) * (1.15 - 0.55 * hot); let at = t; const n = Math.random() < 0.32 + 0.25 * hot ? 2 + Math.floor(Math.random() * 3) : 1; for (let i = 0; i < n; i++) { const r = Math.random(); this.due.push({ t: at, kind: r < 0.42 ? 0 : r < 0.72 ? 1 : 2 }); at += 0.38 + Math.random() * 0.75; } }
    if (this.storm < 0.05) this.due.length = 0;
    const q = this.due[0]; if (q && t >= q.t && t - this.lit > 0.36) {
      this.due.shift(); this.lit = t; this.kind = q.kind; this.strokes++; const i = this.strokes, y0 = Math.atan2(cam.getWorldDirection(this.way).x, this.way.z), y = y0 + (((i * 0.618) % 1) - 0.5) * (q.kind === 2 ? 1.9 : 1.2), D = q.kind === 2 ? 95 + 90 * ((i * 0.381) % 1) : 420 + 260 * ((i * 0.381) % 1), near = q.kind === 2 ? 1 - (D - 95) / 300 : q.kind === 1 ? 0.35 : 0.12; this.power = near;
      const x = cam.position.x + Math.sin(y) * D, z = cam.position.z + Math.cos(y) * D; this.bolt.position.set(x, -4, z); this.bolt.rotation.y = y; this.bolt.scale.set((i % 2 ? 1 : -1) * (q.kind === 2 ? 0.55 : 0.8 + 0.5 * ((i * 0.73) % 1)), 1, 1);
      omen.sheet.set(Math.sin(y), 0.24, Math.cos(y), 0); this.way.set(Math.sin(y) * D, 78, Math.cos(y) * D).normalize(); omen.bolt.set(this.way.x, this.way.y, this.way.z, 0); if (this.storm > 0.1) thunder?.(near * this.storm);
    }
    const s = t - this.lit, up = Math.min(1, s / 0.03), fall = up * Math.exp(-s * (this.kind === 2 ? 6.5 : 5)), on = calm || s > 1.4 ? 0 : fall * this.storm; // it dies away without flickering
    if (this.storm > 0.05 && !calm) U.uFlash.value = on * [0.14, 0.22, 0.34][this.kind]; omen.sheet.w = on * [2.3, 1.1, 0.8][this.kind]; omen.bolt.w = this.kind === 2 ? on * (0.5 + 0.5 * this.power) : 0;
    this.boltK.value = calm || this.kind === 0 ? 0 : clamp(up * Math.exp(-s * 8), 0, 1) * this.storm; this.bolt.visible = this.boltK.value > 0.01;
  }
  /** The foot of the spout nearest a place. */
  foot(i: number) { return this.spouts[i].position; }
  /** What only shows inside it. */
  get weather() { return [this.rain, this.veil, this.bolt, this.wall]; }
  get columns() { return this.spouts; }
}

/** How far out the wall stands, and how high. */
const REACH = 300, TOP = 330;
const BOX = [46, 26, 46];
/**
 * Rain, drawn on the finished picture. Each drop is a line from where it is to where it was a moment ago as seen from the lens, which moves too:
 * so it leans with the wind, and at speed it comes straight at the glass from one point ahead.
 */
function downfall(n: number, fell: THREE.Vector3[], rush: THREE.IUniform, k: THREE.IUniform) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), r = new Float32Array(n * 4), rand = rng(3); g.index = q.index; g.setAttribute("position", q.getAttribute("position")); for (let i = 0; i < n * 4; i++) r[i] = rand(); g.setAttribute("r", new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uNoise: U.uNoise, uFlash: U.uFlash, fell: { value: fell }, rush, k },
    vertexShader: `attribute vec4 r; uniform float uTime,k,uFlash; uniform vec3 fell[3],rush; varying float a,v; ${NOISE}
      void main(){ const vec3 B=vec3(${BOX.map((x) => x.toFixed(1)).join()}); int c=int(r.w*2.999); vec3 p=mod(r.xyz*B+fell[c]-cameraPosition,B)-B*.5, w=p+cameraPosition; float sheet=smoothstep(.34,.66,fbm(w.xz*.045-fell[1].xz*.04)), d=length(p);
        a=(.10+.9*sheet)*k*smoothstep(.7,2.6,d)*smoothstep(24.,12.,length(p.xz))*smoothstep(13.,9.,abs(p.y)); v=position.y; vec3 e=p-rush*(.028+.020*fract(r.w*7.)); vec4 P=viewMatrix*vec4(w,1.), E=viewMatrix*vec4(e+cameraPosition,1.);
        gl_Position=vec4(2.,2.,2.,1.); if(a<.01||P.z>-.35||E.z>-.35) return; vec4 A=projectionMatrix*P, C=projectionMatrix*E; float asp=projectionMatrix[1][1]/projectionMatrix[0][0]; vec2 l=(C.xy/C.w-A.xy/A.w)*vec2(asp,1.); float L=max(length(l),1e-4); l/=L; vec4 X=mix(A,C,position.y+.5);
        X.xy+=vec2(-l.y/asp,l.x)*position.x*(.0028+.026/d)*X.w; a*=min(1.,.05/L+.35)*(1.+2.2*uFlash); gl_Position=X; }`,
    fragmentShader: "varying float a,v; void main(){ gl_FragColor=vec4(vec3(.62,.72,.78)*a*.40*smoothstep(.5,.0,abs(v)),1.); }" });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 9; return me;
}
