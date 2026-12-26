import * as THREE from "three";
import { Mermaids } from "./mermaid";
import { NIGHT, Pod, LIVE, type Water } from "./pod";
import { FOG, NOISE, SKY, U } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

/** Water thrown up by something the size of a person: a sheet turned up round where it went in, single drops, and breath. One draw; each piece is told once where it starts. */
class Spume {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private i = 0; private until = -9;
  constructor(private n: number) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), at = (v: number) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(v), 4); x.setUsage(THREE.DynamicDrawUsage); return x; };
    g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.setAttribute("a", (this.a = at(-99))); g.setAttribute("b", (this.b = at(0))); g.setAttribute("c", (this.c = at(0))); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...NIGHT },
      vertexShader: `attribute vec4 a,b,c; uniform float uTime,uPx; varying vec2 q; varying vec4 vC; varying float age,al; varying vec3 vP; // a: where, when; b: how fast, how wide; c: how long, what of, its number, how much of the sea's own light is in it
        void main(){ float t=uTime-a.w; age=t/max(c.x,.01); q=position.xy; vC=c; vP=a.xyz; al=1.; if(b.w<=0.||t<0.||age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float k=c.y<.5?2.6:.35, r=(1.-exp(-k*t))/k, G=c.y<.5?-.15:4.9; vP=a.xyz+b.xyz*r; vP.y-=G*t*t; vec3 v=b.xyz*exp(-k*t); v.y-=2.*G*t; vec4 e=viewMatrix*vec4(vP,1.);
          if(c.y>.5&&c.y<1.5){ vec4 e1=viewMatrix*vec4(vP-v*.022,1.); vec2 l=e1.xy-e.xy; float L=length(l); l=L>1e-4?l/L:vec2(0.,1.); float w=b.w, m=-e.z*uPx/projectionMatrix[1][1]*1.3; al=min(1.,w/m); w=max(w,m); al*=w/(w+L*.5)+.25; e=mix(e,e1,position.y+.5); e.xy+=(l*sign(position.y)*.5+vec2(-l.y,l.x)*position.x)*w; } // a drop, drawn out along the way it falls, and never thinner than a pixel
          else { vec2 d=(viewMatrix*vec4(v,0.)).xy; float sp=length(d); d=sp>.01?d/sp:vec2(0.,1.); float z=b.w*(c.y<.5?.45+1.9*pow(age,.55):.55+1.2*sqrt(age)); e.xy+=(d*q.y*(c.y>1.5?1.35:1.1)+vec2(d.y,-d.x)*q.x)*z; } gl_Position=projectionMatrix*e; }`,
      fragmentShader: `varying vec2 q; varying vec4 vC; varying float age,al; varying vec3 vP; uniform float uLive; uniform vec3 uSunCol,uSunDir; ${NOISE}${SKY}${FOG}
        void main(){ float d=length(q)*2., a; if(d>1.&&(vC.y<.5||vC.y>1.5)) discard; vec3 D=normalize(vP-cameraPosition), amb=sky(vec3(0.,1.,0.),7.), c; float mu=max(0.,dot(D,uSunDir)), n=fbm(q*(vC.y<.5?2.2:4.6)+vC.z*37.)*.55+fbm(q*(vC.y<.5?7.:15.)+vC.z*71.)*.45;
          if(vC.y<.5){ a=smoothstep(1.,.1,d+(.5-n)*1.5)*smoothstep(0.,.08,age)*pow(1.-age,1.4)*.30; c=amb*(.75+.5*n)+uSunCol*(.10+.35*pow(mu,5.)); }
          else if(vC.y<1.5){ float x=max(abs(q.x)*2.,pow(abs(q.y)*2.,4.)); a=smoothstep(1.,.3,x)*al*smoothstep(1.,.75,age); c=amb*1.1+uSunCol*(.16+.5*pow(mu,8.)); }
          else { float th=vn(q*vec2(74.,17.)+vC.z*vec2(61.,47.))*.5+vn(q*vec2(131.,41.)+vC.z*91.)*.5; a=(.85*smoothstep(.56+.22*age,.80+.12*age,th*.62+n*.45)+.20*smoothstep(.42,.66,n)*(1.-age))*smoothstep(1.,.45,d+(.5-n)*1.2)*smoothstep(0.,.06,age)*pow(1.-age,.8)*.85; c=amb*(.8+.5*n)+uSunCol*(.09+.22*pow(mu,5.)); }
          c+=${LIVE}*vC.w*exp(-age*2.6)*(.5+n); if(a<.004) discard; gl_FragColor=vec4(applyAir(c,cameraPosition,vP),a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  /** One piece: where, how fast, how wide in metres, of what (0 breath, 1 a drop, 2 a sheet), for how long. */
  emit(t: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number, kind: number, life: number, live = 0) { const i = this.i++ % this.n; this.a.setXYZW(i, x, y, z, t); this.b.setXYZW(i, vx, vy, vz, wide); this.c.setXYZW(i, life, kind, (this.i * 0.618034) % 1, live); this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; this.until = Math.max(this.until, t + life); }
  update(t: number) { this.mesh.visible = t < this.until && t > this.until - 9; }
}

/** In the harbour, in its own metres: the round the dolphins make, and where a woman comes up, on either side of the pier; the second place is for a tall screen. */
const BAY = { right: { x: 9.5, z: 69.5, rx: 11, rz: 7, turn: 0.25, at: [9.5, 78.6], tall: [3.7, 70.2] }, left: { x: -36, z: 67, rx: 12, rz: 7, turn: -0.3, at: [-19.5, 73.2], tall: [-19.5, 73.2] } };

/** Company on a quiet night. They come only to the water off the harbour, only by moonlight, and only when nothing is hunting her. */
export class Folk {
  g = new THREE.Group(); /** Something that wants a sound: "blow" (one of them breathes out), "splash", "click" (they talk), "song" (far off, once each time the others come), and how loud. */ voice?: (what: string, loud: number) => void; /** Rings on the water, for the sea to draw. */ ring?: (x: number, z: number, wide: number) => void;
  /** Whether they are about. */ on = false; /** How much of the night's own light is in the sea, 0 to 1: the weather says. */ set night(k: number) { NIGHT.uLive.value = k; }
  private spume: Spume; private pod: Pod; private maids: Mermaids; private W: Water; private chat = 0; private stamps = 0; private asked = 0; private stir?: Water["foam"]; private now = 0; private said = new Map<string, number>(); private where = ""; private wait = 0; private last = "";
  private eye = new THREE.Vector3(); private bay = { x: 0, z: 0, rx: 1, rz: 1, turn: 0, n: 3, v: 2.7 }; private spot = { at: [[0, 0]] as [number, number][], look: new THREE.Vector3() };
  constructor(private low: boolean) {
    this.spume = new Spume(low ? 180 : 520); this.pod = new Pod(low); this.maids = new Mermaids(low); this.g.add(this.spume.mesh, this.pod.g, this.maids.g); const S = this.spume, few = low ? 0.5 : 1;
    this.W = {
      splash: (t, x, y, z, vx, vz, k) => { const n = Math.round(30 * k * few + 4); for (let i = 0; i < n; i++) { const a = i * 2.399963 + x, h = (i * 0.618034 + z * 0.37 + 9999) % 1, r = 0.25 + 0.75 * ((i * 0.381966) % 1), up = (1.6 + 4.2 * h * (1.15 - 0.6 * r)) * Math.sqrt(k); S.emit(t + 0.03 * h, x + Math.cos(a) * 0.22 * k, y, z + Math.sin(a) * 0.22 * k, vx + Math.cos(a) * r * 2.3 * k, up, vz + Math.sin(a) * r * 2.3 * k, 0.014 + 0.030 * h * h, 1, 0.5 + up * 0.13, 0.35 * h); }
        const m = Math.round(5 * k * few + 2); for (let i = 0; i < m; i++) { const a = i * 2.399963 + z, h = (i * 0.618034 + 0.2) % 1; S.emit(t, x + Math.cos(a) * 0.3 * k, y + 0.05, z + Math.sin(a) * 0.3 * k, vx * 0.9 + Math.cos(a) * 1.3 * k, (1.5 + 2.1 * h) * Math.sqrt(k), vz * 0.9 + Math.sin(a) * 1.3 * k, (0.5 + 0.55 * h) * k, 2, 0.55 + 0.35 * h, 0.30); } S.emit(t, x, y + 0.2, z, vx * 0.5, 0.9, vz * 0.5, 1.0 * k, 0, 1.3, 0.05); },
      puff: (t, x, y, z, vx, vz, k) => { for (let i = 0; i < (low ? 2 : 5); i++) { const h = (i * 0.618034) % 1; S.emit(t + i * 0.035, x, y + 0.05, z, vx * (0.92 - 0.1 * h) + (h - 0.5) * 0.7, 3.4 + 1.8 * h, vz * (0.92 - 0.1 * h) + (h - 0.5) * 0.5, (0.32 + 0.4 * h) * k, 0, 1.1 + 0.5 * h); } },
      drip: (t, x, y, z, vx, vy, vz) => S.emit(t, x, y, z, vx, vy, vz, 0.018 + 0.016 * ((x * 7.3 + 9999) % 1), 1, 0.7, 0.22), foam: (x, z, r, k) => { if ((this.asked++ + this.stamps) % 3 === 0) this.stir?.(x, z, r, k); }, ring: (x, z, w) => this.ring?.(x, z, w), say: (w, l) => { if (this.now - (this.said.get(w) ?? -9) < 1.1) return; this.said.set(w, this.now); this.voice?.(w, l); }, // seven of them breathing would never stop
    };
  }
  async load() { await this.pod.load(); await this.maids.load(); }
  /** One of the women, while she is up and looking. */ get woman() { return this.maids.seen; } /** The one the lens should go down to, the first time. */ get star() { return this.maids.star; }
  /** Everything of theirs, for showing once to the graphics chip before anyone sees it. */
  get cast(): THREE.Object3D[] { return [this.spume.mesh, this.pod.g, ...this.maids.cast]; }

  /** `quiet` when there is no storm and nothing else has come up; `home` is the harbour. */
  update(t: number, dt: number, ship: Ship, waves: Waves, cam: THREE.PerspectiveCamera, sailing: boolean, moored: boolean, calm: boolean, quiet: boolean, home: { x: number; z: number }, foam: Water["foam"]) {
    const p = ship.root.position, d = Math.hypot(p.x - home.x, p.z - home.z), tall = cam.aspect < 1; this.on = sailing && quiet && d < (this.on ? 440 : 400) && NIGHT.uLive.value > (this.on ? 0.62 : 0.74);
    const place = sailing ? "sea" : !moored ? "" : cam.getWorldDirection(this.eye).x > 0.12 ? "right" : "left"; if (place !== this.where) { // nobody vanishes: whoever is about goes under first, and only a cut to another shot takes them at once
      const was = this.where; this.where = place; if (was === "" || !this.g.visible) { this.pod.end(); this.maids.end(); this.wait = 0; } else if (was === "sea" && place) { this.pod.end(); this.maids.end(); this.wait = 0; } else { this.last = was; this.wait = t + 2.6; } }
    if (t < this.wait) { const old = this.last !== "sea"; this.now = t; this.asked = 0; this.stir = foam; if (Math.hypot(p.x - home.x, p.z - home.z) > 700) this.wait = 0; else { this.pod.update(t, dt, false, ship, waves, cam, calm, this.W, old ? this.bay : undefined); this.maids.update(t, dt, false, ship, waves, cam, calm, this.W, old ? this.spot : undefined); } if (t + dt >= this.wait || !this.wait) { this.wait = 0; this.pod.end(); this.maids.end(); } this.spume.update(t); return; }
    this.now = t; this.stamps = (this.stamps + 1) % 3; this.asked = 0; this.stir = foam; // the sea remembers where it was stirred, so each of them need only say so every third frame
    if (place === "sea") { this.pod.update(t, dt, this.on, ship, waves, cam, calm, this.W); this.maids.update(t, dt, this.on, ship, waves, cam, calm, this.W); if (this.on && t > this.chat) { if (this.chat) this.voice?.("click", 0.4); this.chat = t + 6 + 9 * Math.abs(Math.sin(t * 1.7)); } }
    else if (place) { // at anchor: a few of them go round in the dark water beyond the pier, and one woman watches the man who sits at the end of it
      const b = BAY[place as "left" | "right"], B = this.bay; B.x = home.x + b.x; B.z = home.z + b.z; B.rx = b.rx; B.rz = b.rz; B.turn = b.turn; this.pod.update(t, dt, true, ship, waves, cam, calm, this.W, B);
      const at = tall ? b.tall : b.at; this.spot.at[0][0] = home.x + at[0]; this.spot.at[0][1] = home.z + at[1]; this.spot.look.set(home.x - 8.8, 3.1, home.z + 78.7); this.maids.update(t, dt, true, ship, waves, cam, calm, this.W, this.spot);
    }
    this.spume.update(t);
  }
}
