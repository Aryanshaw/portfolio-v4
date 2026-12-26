import * as THREE from "three";
import { FOG, NOISE, SKY, U, clamp, damp, rng, smooth } from "./shared";
import type { Ship } from "./ship";
import { Thunderhead } from "./thunderhead";
import type { Waves } from "./waves";

const V3 = THREE.Vector3;
/** What the world tells the storm (where the story stands, how fast she runs), and what the storm tells the world: the light of a stroke that falls near, and the glow of one that stays in the clouds. */
export const omen = { act: "none" as string, danger: 0, bolt: new THREE.Vector4(0, 1, 0, 0), sheet: new THREE.Vector4(0, 1, 0, 0), /** How far the wall has opened, 0 to 1. */ open: 0, /** How far its shadow has fallen over her, which is well before the rain. */ gloom: 0 };
const HIGH = 165;
/** The line a spout hangs on, in metres from its foot. Wanders slowly, more the higher it gets. */
const BEND = `vec2 bend(float y,float t){ return vec2(sin(y*3.1+t*.5)*10.*y+sin(y*7.-t*.9)*2.4*y,cos(y*2.6+t*.42)*9.*y); }`;

/** The squall: turning columns of water, rain drawn across the sea, and the odd stroke of light. */
export class Squall {
  root = new THREE.Group(); at = new V3(); /** How deep in it the ship is, 0 to 1. */ storm = 0; /** How hard a spout has hold of her. */ grip = 0;
  private spouts: THREE.Mesh[] = []; private rain: THREE.Mesh; private rainK: THREE.IUniform; /** What it looks like from outside. */ head: Thunderhead; private skirt: THREE.Mesh; private level = new V3(); /** Where each spout stands: x, z, how wide its foot is, how strong it is. */ feet = Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 1, 0)); private fell = [new V3(), new V3(), new V3()]; private rush = { value: new V3() }; private was = new V3(); private wind = new V3(); private drift = new THREE.Vector2(); private veil: THREE.Mesh; private bolt: THREE.Mesh; private boltK: THREE.IUniform; private boat = { value: new THREE.Vector4() }; private next = 9; private strokes = 0; private due: { t: number; kind: number }[] = []; private lit = -9; private power = 0; private kind = 0; private way = new V3();

  constructor(low: boolean) {
    this.head = new Thunderhead(low);
    // a spout is one sheet that always faces you. How much water you look through, and which side of the turning column you see, is worked out across it: so no seam, no far wall, no edge
    const g = new THREE.PlaneGeometry(2, 1, 1, 48); g.translate(0, 0.5, 0);
    const make = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, k: { value: 0 }, boat: this.boat },
      vertexShader: `uniform float uTime; varying vec4 q; varying vec3 vP; ${BEND} void main(){ float y=uv.y*uv.y*.35+uv.y*.65, h=y*${HIGH.toFixed(1)}; vec2 b=bend(y,uTime); vec4 w=modelMatrix*vec4(b.x,h,b.y,1.); float s=length(modelMatrix[0].xyz);
        float R=(3.3+7.*y+58.*pow(y,3.6)+5.5*exp(-y*34.)), W=R*1.5+14.*exp(-y*9.); vec3 t=cameraPosition-w.xyz; vec2 r=normalize(vec2(t.z,-t.x)); w.xz+=r*position.x*W*s; vP=w.xyz; q=vec4(position.x*W/R,h,position.x*W,R); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uTime,k; uniform vec4 boat; uniform vec3 uSunDir,uSunCol; varying vec4 q; varying vec3 vP; ${NOISE}${SKY}${FOG}
        void main(){ float h=q.y, y=h/${HIGH.toFixed(1)}, t=uTime, wob=.20*sin(h*.19-t*1.7+q.x*1.3)+.13*sin(h*.43-t*2.6-q.x*2.1)+.42*(fbm(vec2(q.x*.9+t*.4,h*.07-t*.7))-.5)+.34*(fbm(vec2(q.x*3.1-t*.9,h*.3-t*1.6))-.5); float s=q.x*(1.+wob*.8), in_=max(0.,1.-s*s), c=sqrt(in_), a=asin(clamp(s,-1.,1.));
          float tw=h*.30/(1.+h*.022); vec2 f=vec2((a-tw)*1.6-t*2.5,h*.055+a*.3-t*.7), b=vec2((-a-tw)*1.6-t*2.5+9.4,h*.055-a*.3-t*.7); float n=fbm(f)*.5+fbm(f*vec2(3.1,2.3)+3.)*.32+fbm(f*vec2(8.3,6.1))*.18, m=fbm(b), lump=smoothstep(.32,.62,fbm(vec2(a*.35-t*.5,h*.045-t*.55))); // near side, far side: the same winding seen from within
          float thick=mix(3.6,1.7,smoothstep(0.,.32,y))*smoothstep(1.,.55,y+wob*.5), core=1.-exp(-in_*(.22+1.9*smoothstep(.36,.68,n)+.5*m)*thick*(.62+.62*lump));
          float foot=smoothstep(1.,.05,abs(q.z)/(8.+11.*exp(-h*.12))+(.40-fbm(vec2(q.z*.22-t*1.1,h*.24-t*.8))*.7-fbm(vec2(q.z*.8-t*2.,h*.9-t*1.7))*.3)*1.6)*exp(-max(0.,h-3.)*.085)*1.45*smoothstep(1.,.6,abs(q.z)/(q.w*1.5+14.*exp(-y*9.))), al=min(1.,max(core,foot)+.4*min(core,foot));
          vec2 e=vP.xz-boat.xy; float l=clamp(dot(e,boat.zw),-17.,19.), near=length(e-boat.zw*l); al*=mix(1.,smoothstep(2.5,15.,near),1.-smoothstep(28.,42.,vP.y)); al*=smoothstep(5.,30.,distance(vP,cameraPosition))*smoothstep(-1.,2.5,h)*k; if(al<.003) discard;
          vec3 D=normalize(vP-cameraPosition), amb=sky(vec3(0.,1.,0.),7.); vec2 to=normalize(cameraPosition.xz-vP.xz), sl=normalize(uSunDir.xz+1e-4); float afar=smoothstep(160.,420.,distance(vP,cameraPosition)); al*=mix(1.,smoothstep(.62,.34,y),afar); float dark=c*c*smoothstep(1.,.5,abs(s)*1.4), turn=dot(vec2(to.y,-to.x),sl)*clamp(s,-1.,1.); vec3 col=amb*(.12+.92*smoothstep(.28,.74,n)-.26*dark*(1.-.5*y))*(1.+.55*turn); /* lit from one side, so it is round */ col=mix(col,amb*(.62+.8*n),smoothstep(.1,.8,foot)*.9); col+=uSunCol*.05*pow(max(0.,dot(D,uSunDir)),3.)*(1.-c); col=mix(col,sky(normalize(vec3(D.x,max(D.y,.06),D.z)),3.5),smoothstep(.22,.85,y)*.92*(1.-afar)); col*=1.-.55*afar;
          gl_FragColor=vec4(applyAir(col,cameraPosition,vP),al); }` });
    { this.skirt = skirt(low ? 40 : 110, this.feet, this.level); this.root.add(this.skirt); }
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(g, make()); o.frustumCulled = false; o.renderOrder = 7; o.layers.enable(1); o.visible = false; o.scale.setScalar(i ? 0.74 : 1); this.spouts.push(o); this.root.add(o); }
    this.rainK = { value: 0 }; this.rain = downfall(low ? 1000 : 3200, this.fell, this.rush, this.rainK); this.rain.layers.set(2); this.rain.visible = false; this.root.add(this.rain);
    this.root.add(this.head.mesh);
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

  update(t: number, dt: number, ship: Ship, cam: THREE.PerspectiveCamera, sailing: boolean, calm: boolean, waves: Waves, thunder?: (near: number) => void) {
    // it walks slowly round the middle of the sea; once it has hold of a ship it leans after her, but never as far as an island
    const p = ship.root.position, a = 1.9 + t * 0.0045, hunting = /kraken|raiders|giant|escape/.test(omen.act), D = this.drift; this.at.set(Math.sin(a) * 470, 0, -Math.cos(a) * 470);
    { let x = 0, z = 0; if (sailing && hunting) { x = p.x - this.at.x; z = p.z - this.at.z; const X = this.at.x + x, Z = this.at.z + z, R = Math.hypot(X, Z), q = R > 520 ? 520 / R : 1; x = X * q - this.at.x; z = Z * q - this.at.z; } const dx = x - D.x, dz = z - D.y, l = Math.hypot(dx, dz), v = Math.min(l, (omen.act === "escape" ? 12 : hunting ? Math.max(24, ship.speed) : 5) * dt); if (l > 0.01) { D.x += (dx / l) * v; D.y += (dz / l) * v; } this.at.x += D.x; this.at.z += D.y; }
    const near = Math.hypot(p.x - this.at.x, p.z - this.at.z); omen.open = omen.act === "clear" ? Math.min(1, omen.open + dt / 8) : near > 620 || !sailing ? 0 : omen.open; const shut = 1 - omen.open * omen.open * (3 - 2 * omen.open); this.storm = sailing ? (1 - smooth(near, 185, 430)) * shut : 0; this.boat.value.set(p.x, p.z, ship.fx, ship.fz);
    omen.gloom = sailing ? (1 - smooth(near, 215, 560)) * shut : 0;
    { const c = Math.hypot(cam.position.x - this.at.x, cam.position.z - this.at.z), h = this.head; h.k.value = damp(h.k.value, sailing ? shut * (1 - smooth(c, 1750, 2050)) * smooth(c, 190, 350) : 0, 1.2, dt); h.mesh.visible = h.k.value > 0.01; h.mesh.position.set(this.at.x, 0, this.at.z); }
    const show = sailing ? (1 - smooth(near, 1000, 1200)) * shut : 0;
    this.spouts.forEach((o, i) => {
      const b = t * (i % 2 ? -0.05 : 0.07) + i * 2.1, R = 62 + i * 48 + 34 * Math.sin(t * 0.11 + i * 2.4), k = (o.material as THREE.ShaderMaterial).uniforms.k; o.position.x = this.at.x + Math.cos(b) * R; o.position.z = this.at.z + Math.sin(b) * R; if (show > 0.01) { const y = waves.height(o.position.x, o.position.z, t); o.position.y = Math.abs(y - o.position.y) > 16 ? y - 6 : damp(o.position.y, y - 6, 6, dt); } this.level.setComponent(i, o.position.y); /* it stands on the sea there is, hill or hollow */ k.value = damp(k.value, show, 1.5, dt); o.visible = k.value > 0.004; this.feet[i].set(o.position.x, o.position.z, i ? 11 : 15, k.value);
      if (!sailing) return; const dx = p.x - o.position.x, dz = p.z - o.position.z, d = Math.hypot(dx, dz), R2 = i ? 30 : 42; if (d < R2) { const f = 1 - d / R2; p.x += (-dx / d) * f * 9 * dt + (-dz / d) * f * 26 * dt; p.z += (-dz / d) * f * 9 * dt + (dx / d) * f * 26 * dt; this.grip = Math.min(1, this.grip + dt * f * 1.4); ship.heading += f * 2.3 * dt; if (d < 9) { p.x += (dx / d) * 60 * dt * 4; p.z += (dz / d) * 60 * dt * 4; } }
    });
    this.grip = damp(this.grip, 0, 0.5, dt); this.skirt.visible = show > 0.01;
    this.rain.visible = this.veil.visible = this.storm > 0.03; this.rainK.value = this.storm; ((this.veil.material as THREE.ShaderMaterial).uniforms.k).value = this.storm; this.veil.position.set(cam.position.x, 0, cam.position.z);
    { // the wind is never steady: it veers, it drops, it comes again harder. What has fallen is added up, so a change of wind never moves a drop that is already in the air
      const G = 0.62 + 0.38 * Math.sin(t * 0.41) * Math.sin(t * 0.173 + 1) + 0.35 * Math.max(0, Math.sin(t * 0.77 + 2 * Math.sin(t * 0.21))) ** 3, b = 0.55 + 0.5 * Math.sin(t * 0.19) + 0.28 * Math.sin(t * 0.53 + 2), v = 9 + 19 * G * (0.4 + 0.6 * this.storm); this.wind.set(Math.cos(b) * v, -29, Math.sin(b) * v);
      this.fell.forEach((f, i) => { f.addScaledVector(this.wind, dt * (0.84 + 0.16 * i)); f.set(f.x % BOX[0], f.y % BOX[1], f.z % BOX[2]); });
      const c = cam.position, d = this.was.distanceTo(c); if (dt > 1e-3 && d < 6) this.rush.value.lerp(this.way.subVectors(c, this.was).divideScalar(dt).negate().add(this.wind), Math.min(1, dt * 14)); else if (d >= 6) this.rush.value.copy(this.wind); this.was.copy(c);
    }
    this.lightning(t, cam, calm, thunder);
    const h = this.head; if (h.mesh.visible && this.storm < 0.1 && !calm && t > this.next) { this.next = t + 2.5 + Math.random() * 6; if (t - this.lit > 0.4) { this.lit = t; h.spark.set((Math.random() - 0.4) * 460, 130 + Math.random() * 330, 0); } } h.spark.z = calm || this.storm >= 0.1 ? 0 : 1.7 * Math.min(1, (t - this.lit) / 0.04) * Math.exp(-(t - this.lit) * 4.5);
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
  get weather() { return [this.rain, this.veil, this.bolt, this.head.mesh]; }
  get columns() { return this.spouts; }
}

const BOX = [46, 26, 46];
/**
 * Rain, drawn on the finished picture. Each drop is a line from where it is to where it was a moment ago as seen from the lens, which moves too:
 * so it leans with the wind, and at speed it comes straight at the glass from one point ahead.
 */
/**
 * What a spout throws up where it stands: a bowl of torn water that is dragged round it, climbs, leans out and falls back, thickest at the foot, with mist rolling away along the sea.
 * `feet` is shared with the sea, which churns under it.
 */
function skirt(n: number, feet: THREE.Vector4[], level: THREE.Vector3) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), N = n * 3, r = new Float32Array(N * 4), w = new Float32Array(N), rand = rng(17); g.index = q.index; g.setAttribute("position", q.getAttribute("position")); for (let i = 0; i < N * 4; i++) r[i] = rand(); for (let i = 0; i < N; i++) w[i] = i % 3;
  g.setAttribute("r", new THREE.InstancedBufferAttribute(r, 4)); g.setAttribute("w", new THREE.InstancedBufferAttribute(w, 1)); g.instanceCount = N;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, feet: { value: feet }, level: { value: level } },
    vertexShader: `attribute vec4 r; attribute float w; uniform float uTime; uniform vec4 feet[3]; uniform vec3 level; varying vec2 q; varying float a,sd,mist; varying vec3 vP; varying float foot;
      void main(){ vec4 F=feet[int(w+.5)]; gl_Position=vec4(2.,2.,2.,1.); a=0.; if(F.w<.01) return; float R=F.z, low=step(.66,r.w), T=mix(2.3,5.2,low)*(.8+.5*r.z), x=uTime/T+r.y, f=fract(x), sp=fract(sin((floor(x)+r.x*17.)*12.9898)*43758.5453); sd=fract(r.x*7.+floor(x)*.37); mist=low;
        // the thrown part goes up and over; the mist only runs out along the water
        float an=(r.x+sp)*6.2832-(uTime*1.9/(.8+f*1.1))*mix(1.,.35,low)-f*2.2, rad=R*mix(.35+1.55*f*(.55+.75*r.z),.9+2.6*f,low), h=mix(R*(.25+1.25*r.z*r.z)*4.*f*(1.-f)+.6,1.+1.8*f,low);
        float Y=w<.5?level.x:w<1.5?level.y:level.z; vec3 c=vec3(F.x+cos(an)*rad,Y+6.+h,F.y+sin(an)*rad); vP=c; float size=R*mix(.20+.42*f+.16*r.w,.55+1.05*f,low); vec4 v=viewMatrix*vec4(c,1.); vec2 along=(viewMatrix*vec4(sin(an),0.,-cos(an),0.)).xy; float l=length(along); along=l>1e-3?along/l:vec2(1.,0.); q=position.xy;
        v.xy+=(along*q.x*(1.15+1.9*l)+vec2(-along.y,along.x)*q.y*mix(1.,.55,low))*size; foot=h+q.y*size; a=F.w*smoothstep(0.,.12,f)*pow(1.-f,mix(.8,1.4,low))*mix(.72,.34,low)*smoothstep(10.,40.,-v.z); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying vec2 q; varying float a,sd,mist; varying vec3 vP; varying float foot; uniform vec3 uSunCol,uSunDir; uniform float uTime; ${NOISE}${SKY}${FOG}
      void main(){ float d=length(q)*2.; if(d>1.) discard; float n=fbm(vec2(q.x*2.3-uTime*.5,q.y*3.4)+sd*37.)*.55+fbm(vec2(q.x*7.-uTime*1.1,q.y*9.)+sd*71.)*.45, k=smoothstep(.02,mix(.50,.75,mist),(1.-d*d)*1.0-(1.-n)*1.02)*a*smoothstep(-2.5,2.5,foot); if(k<.004) discard;
        vec3 amb=sky(vec3(0.,1.,0.),7.), c=amb*vec3(.95,1.03,.98)*(.40+1.15*n)*mix(1.,.86,mist)+uSunCol*(.02+.10*pow(max(0.,dot(normalize(vP-cameraPosition),uSunDir)),4.))*n; gl_FragColor=vec4(applyAir(c,cameraPosition,vP),k); }` });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 8; me.visible = false; return me;
}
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
