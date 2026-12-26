import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LETTER } from "../content";
import { canvasTexture } from "./isles/common";
import { FOG, NOISE, SKY, U, rng, weather } from "./shared";
import type { Waves } from "./waves";

const S = 0.3, V = (x: number, y: number) => new THREE.Vector2(x, y);
/** From the top of the punt, under the foot, up the wall and over the lip. */
const PROFILE = [[0.02, 0.4], [0.16, 0.36], [0.32, 0.17], [0.45, 0.02], [0.55, 0], [0.63, 0.06], [0.675, 0.17], [0.685, 0.34], [0.665, 0.9], [0.65, 1.38], [0.615, 1.58], [0.53, 1.76], [0.41, 1.92], [0.315, 2.08], [0.265, 2.28], [0.238, 2.6], [0.243, 2.68], [0.305, 2.71], [0.318, 2.76], [0.3, 2.81], [0.25, 2.84], [0.245, 2.93], [0.205, 2.96]];

/** Glass blown by mouth. What is behind it shows through; its own colour, the bent edges and the lights are painted on top, so the scene is never drawn twice. */
const glass = (u: Record<string, THREE.IUniform>, layer: "back" | "front") => new THREE.ShaderMaterial({
  uniforms: u, transparent: true, premultipliedAlpha: true, side: layer === "back" ? THREE.BackSide : THREE.FrontSide, depthWrite: layer === "front",
  vertexShader: `varying vec3 vL,vP,vN,amb; ${SKY} void main(){ amb=sky(vec3(0.,1.,0.),7.); vL=position; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }`,
  fragmentShader: `varying vec3 vL,vP,vN,amb; uniform float uTime; uniform vec3 uSunDir,uSunCol,uAx,uSeaAt; uniform vec2 uMid; ${NOISE}${SKY}${FOG}
    vec3 env(vec3 d,float l){ float e=abs(d.y); vec3 c=sky(vec3(d.x,e+.004,d.z),l); return d.y>0.?c:c*(.06+.7*pow(1.-e,5.)); }
    // drops standing on the glass: which way each leans, and how much of the pixel it covers
    vec3 drops(vec2 q,float some){ vec2 i=floor(q),f=fract(q)-.5,h=h22(i); if(h12(i+3.7)>some) return vec3(0.); float r=.14+.2*h.y*h.y; vec2 d=(f-(h-.5)*.4)*vec2(1.,.86)/r; return vec3(d,smoothstep(1.,.8,length(d))); }
    void main(){ vec3 V=normalize(cameraPosition-vP), N=normalize(vN), L=uSunDir; float up=vP.y-uSeaAt.x-dot(uSeaAt.yz,vP.xz-uMid);
      N*=${layer === "back" ? "-1." : "1."}; vec3 T=normalize(cross(uAx,N)); float ang=atan(vL.x,vL.z); vec2 q=vec2(ang*.66,vL.y);
      // it was turned as it cooled: long soft waves round it, and seeds of air
      vec2 w=vec2(fbm(vec2(vL.x*.9+vL.y*.35,vL.z*.9+vL.y*1.9)*5.),fbm(vec2(vL.z*1.1-vL.y*2.3,vL.x*1.1)*4.+3.))-.5; N=normalize(N+T*w.x*.34+uAx*w.y*.3);
      ${layer === "front" ? "vec3 bub=drops(q*vec2(7.,4.6)+3.,.2); N=normalize(N-(T*bub.x+uAx*bub.y)*bub.z*.5);" : ""} float seam=exp(-pow(vL.x*46.,2.))*step(.2,vL.y); N=normalize(N+T*sign(vL.x)*seam*.4);
      vec3 wet=vec3(0.);${layer === "front" ? ` float dry=smoothstep(.012,.05,up); wet=drops(q*13.,.62*smoothstep(.42,.75,fbm(q*2.3+9.))+.03); vec3 fine=drops(q*29.+5.,.5*smoothstep(.35,.7,fbm(q*3.1+4.))); if(wet.z<.05) wet=fine; wet.z*=dry; N=normalize(N+(T*wet.x+uAx*wet.y)*wet.z*.85);` : ""}
      float nv=abs(dot(N,V)), y=vL.y, th=.085+.5*smoothstep(.42,.02,y)+.09*smoothstep(1.9,2.3,y)+.18*smoothstep(.07,.03,abs(y-2.76)); th*=.72+.6*fbm(q*2.+1.);
      vec3 tr=exp(-vec3(3.1,1.55,4.3)*th/max(nv,.2)); float keep=min(tr.r,tr.b); // what it lets through, and the green it adds to that
      vec3 bent=normalize(-V-N*(.18+.75*(1.-nv))), R=reflect(-V,N), H=normalize(V+L); float F=.04+.96*pow(1.-nv,5.), nh=max(dot(N,H),0.);
      vec3 far=env(bent,2.5)+uSunCol*(.42*pow(max(dot(bent,L),0.),22.)); vec3 c=(tr-keep)*vec3(1.35,1.,1.)*far*.62+env(R,1.5)*F*${layer === "back" ? ".55" : "1."};
      c+=(amb*.16+far*.5)*vec3(.8,1.,.62)*exp(-pow((nv-.3)/.085,2.))*.6; /* the bright line just inside an edge */ c+=uSunCol*(min(9.,pow(nh,1500.)*16.)+pow(nh,90.)*.05)*(1.-uCover*.8);
      float a=1.-keep*(1.-F); ${layer === "front" ? `
      c+=(env(normalize(-V+N*.9),2.)*.55*smoothstep(.2,.9,wet.y*.5+.5)+amb*.1)*wet.z*.8; a=mix(a,min(1.,a+.12),wet.z);
      // salt where the spray dried on the upper side, a dark wet band, and the lip of water climbing the glass
      float salt=smoothstep(.46,.8,fbm(q*2.6+2.)+.24*smoothstep(.06,.2,up)*(1.-smoothstep(1.9,2.6,y)))*dry*(1.-wet.z)*(.4+.6*fbm(q*17.)); c=mix(c,vec3(.8,.84,.8)*(amb*.42+uSunCol*.05*max(dot(N,L),0.)),salt*.3); a=mix(a,1.,salt*.3);
      a=mix(a,1.,.35*smoothstep(.03,.0,up)); c+=(amb*.5+env(R,3.)*.4)*exp(-pow((up-.006)/.007,2.));` : ""}
      float ad=airDepth(cameraPosition,vP); if(ad>.02) c=mix(c,airColor(-V)*a,ad); gl_FragColor=vec4(c,a); }`.replace("uniform vec2 uMid;", "uniform vec2 uMid; uniform float uCover;"),
});

/** One sheet for everything that isn't glass: 768 rows of letter, then cork, wax and twine side by side. */
const W = 512, H = 1024, PAPER = 768;
function sheet(c: CanvasRenderingContext2D, font?: string) {
  const r = rng(7), blot = (n: number, x: number, y: number, w: number, h: number, s: [number, number], col: (k: number) => string) => { for (let i = 0; i < n; i++) { c.fillStyle = col(r()); c.beginPath(); c.ellipse(x + r() * w, y + r() * h, s[0] + r() * s[1], (s[0] + r() * s[1]) * 0.7, r() * 3, 0, 7); c.fill(); } };
  c.fillStyle = "#cdb283"; c.fillRect(0, 0, W, PAPER);
  blot(90, 0, 0, W, PAPER, [20, 70], (k) => (k > 0.5 ? "rgba(238,217,170,.09)" : "rgba(118,80,36,.05)")); blot(500, 0, 0, W, PAPER, [0.4, 1.3], () => "rgba(80,50,20,.16)");
  for (const x of [0, W]) { const g = c.createLinearGradient(x, 0, x ? W - 60 : 60, 0); g.addColorStop(0, "rgba(74,42,14,.75)"); g.addColorStop(0.35, "rgba(110,70,28,.28)"); g.addColorStop(1, "rgba(110,70,28,0)"); c.fillStyle = g; c.fillRect(0, 0, W, PAPER); }
  for (const [x, y, q] of [[330, 180, 46], [150, 560, 62]]) { c.strokeStyle = "rgba(96,58,22,.2)"; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y, q, q * 0.82, 0.4, 0, 7); c.stroke(); c.fillStyle = "rgba(120,78,34,.1)"; c.fill(); } // where water got in
  if (font) { // the same letter that opens beside it
    c.font = `31px ${font}`; c.fillStyle = "rgba(38,22,10,.88)"; c.textBaseline = "alphabetic"; let y = 40;
    for (const para of [LETTER.to, ...LETTER.body, LETTER.sign, LETTER.name]) { let line = ""; for (const word of [...para.split(" "), ""]) { if (word && c.measureText(line + word).width < W - 92) { line += word + " "; continue; } if (y < PAPER - 8) { c.save(); c.translate(46 + r() * 5, y + r() * 3); c.rotate((r() - 0.5) * 0.012); c.fillText(line, 0, 0); c.restore(); } y += 33; line = word + " "; } y += 9; }
  }
  c.fillStyle = "#a97b4a"; c.fillRect(0, PAPER, 192, 256); blot(220, 0, PAPER, 192, 256, [1, 5], (k) => (k > 0.6 ? "rgba(212,164,108,.45)" : "rgba(58,32,14,.5)"));
  c.clearRect(192, PAPER, 256, 256); c.fillStyle = "#6b1810"; c.fillRect(192, PAPER + 96, 256, 160); // sealing wax: solid over the lip, and runs that stopped part way down the neck
  for (const [x, y, w] of [[10, 70, 22], [50, 60, 16], [84, 82, 26], [124, 64, 18], [160, 78, 28], [198, 56, 17], [230, 76, 22], [266, 70, 22]]) { c.fillRect(192 + x - w / 2, PAPER + y, w, 110); c.beginPath(); c.ellipse(192 + x, PAPER + y, w * 0.62, w * 0.9, 0, 0, 7); c.fill(); for (const e of [-1, 1]) { c.beginPath(); c.moveTo(192 + x + e * w * 0.5, PAPER + 78); c.quadraticCurveTo(192 + x + e * w * 0.5, PAPER + 98, 192 + x + e * w * 1.3, PAPER + 98); c.lineTo(192 + x, PAPER + 98); c.fill(); } }
  c.save(); c.globalCompositeOperation = "source-atop"; blot(46, 200, PAPER + 100, 240, 150, [3, 12], (k) => (k > 0.5 ? "rgba(150,44,30,.25)" : "rgba(30,4,4,.28)")); c.restore();
  c.fillStyle = "#8a6d43"; c.fillRect(448, PAPER, 64, 256); c.strokeStyle = "rgba(50,32,14,.6)"; c.lineWidth = 4; for (let y = -40; y < 300; y += 14) { c.beginPath(); c.moveTo(448, PAPER + y); c.lineTo(512, PAPER + y + 24); c.stroke(); }
}
/** Moves a part's own 0..1 on to its place in the sheet. */
function place(g: THREE.BufferGeometry, x: number, y: number, w: number, h: number) { const a = g.getAttribute("uv"); for (let i = 0; i < a.count; i++) a.setXY(i, (x + (a.getX(i) * 0.96 + 0.02) * w) / W, 1 - (y + (a.getY(i) * 0.96 + 0.02) * h) / H); return g; }

function scroll() {
  const n = 58, m = 5, len = 1.36, turns = 2.35, pos: number[] = [], uv: number[] = [], idx: number[] = [], r = rng(3), bite = Array.from({ length: n + 1 }, () => [r() * 0.03, r() * 0.03]);
  for (let i = 0; i <= n; i++) { const k = i / n, a = k * turns * 6.2832 + 2.4, q = 0.2 + 0.165 * k + 0.05 * Math.max(0, k - 0.93) / 0.07; for (let j = 0; j <= m; j++) { const e = j / m, y = -len / 2 + bite[i][0] + e * (len - bite[i][0] - bite[i][1]), fl = 1 + 0.05 * Math.abs(e * 2 - 1) ** 3; pos.push(Math.sin(a) * q * fl, y, Math.cos(a) * q * fl); uv.push(1 - e, Math.min(1, (1 - k) * turns * 0.96)); if (i < n && j < m) { const o = i * (m + 1) + j; idx.push(o, o + m + 1, o + 1, o + 1, o + m + 1, o + m + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return place(g, 0, 0, W, PAPER);
}
function twine() {
  const p: THREE.Vector3[] = []; for (let i = 0; i <= 34; i++) { const a = i * 0.46, k = i / 34; p.push(new THREE.Vector3(Math.sin(a) * 0.394, (k - 0.5) * 0.15 + 0.012 * Math.sin(i * 1.7), Math.cos(a) * 0.394)); }
  const e = p[34]; p.push(new THREE.Vector3(e.x * 1.06, e.y + 0.09, e.z * 1.06 + 0.02), new THREE.Vector3(e.x * 1.02 + 0.05, e.y + 0.22, e.z * 1.05 + 0.03));
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 62, 0.017, 4); const a = g.getAttribute("uv"); for (let i = 0; i < a.count; i++) a.setXY(i, a.getY(i), (a.getX(i) * 9) % 1); return place(g, 448, PAPER, 64, 256);
}
function cork() {
  const g = new THREE.LatheGeometry([[0.001, 2.5], [0.18, 2.5], [0.2, 2.8], [0.212, 3.0], [0.216, 3.15], [0.195, 3.2], [0.1, 3.205], [0.001, 3.2]].map(([x, y]) => V(x, y)), 18), p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), chip = y > 3.1 ? Math.max(0, Math.sin(a * 2 + 0.8) * Math.sin(a * 5 + 1)) * 0.05 : 0, k = 1 + 0.03 * Math.sin(a * 7 + y * 9); p.setXYZ(i, x * k * (1 - chip), y - chip * 1.1 * Math.min(1, Math.hypot(x, z) / 0.15), z * k * (1 - chip)); }
  g.computeVertexNormals(); return place(g, 0, PAPER, 192, 256);
}
/** Sealing wax, run down over the lip and broken where someone had second thoughts. */
function wax() {
  const rows = [[0.272, 2.32], [0.263, 2.42], [0.256, 2.54], [0.254, 2.64], [0.318, 2.7], [0.335, 2.76], [0.318, 2.82], [0.274, 2.86], [0.268, 2.94], [0.242, 3.0], [0.216, 3.0]], g = new THREE.LatheGeometry(rows.map(([x, y]) => V(x, y)), 26), p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), up = THREE.MathUtils.smoothstep(y, 2.86, 3.0), k = 1 + 0.02 * Math.sin(a * 5 + y * 9) * (y > 2.65 ? 1 : 0.2); p.setXYZ(i, x * k, y + up * 0.035 * Math.sin(a * 2 + 2.4) * Math.sin(a * 3), z * k); }
  g.computeVertexNormals(); return place(g, 192, PAPER, 256, 256);
}

/** A letter in green glass, adrift. */
export class Bottle {
  root = new THREE.Group();
  /** Neck and foot in the world, for the pointer. */
  neck = new THREE.Vector3(); foot = new THREE.Vector3();
  /** Where it lies in the water and which way it points, for the sea to answer. */
  lie = new THREE.Vector4(1e6, 1e6, 1, 0);
  private u: Record<string, THREE.IUniform> = { ...U, uAx: { value: new THREE.Vector3() }, uSeaAt: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector2() } };
  private tex = Object.assign(canvasTexture(W, H, (c) => sheet(c)), { userData: { live: true } }); private inked = false;
  private m = new THREE.Matrix4(); private x = new THREE.Vector3(); private z = new THREE.Vector3(); private q = new THREE.Quaternion();
  constructor() {
    const shell = new THREE.LatheGeometry(PROFILE.map(([x, y]) => V(x, y)), 34), p = shell.getAttribute("position");
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = 1 + 0.02 * Math.sin(a * 2 + y * 1.3) + 0.012 * Math.sin(a * 3 - y * 2.1); p.setXYZ(i, x * k + 0.03 * Math.sin(y * 1.1), y + 0.02 * x * Math.min(1, y), z * k); }
    const roll = [scroll(), twine()].map((g) => g.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.07).setPosition(0.02, 0.98, -0.07))), inside = new THREE.Mesh(mergeGeometries([...roll, cork(), wax()].map((g) => g.toNonIndexed()))!, weather(new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.86, alphaTest: 0.5, side: THREE.DoubleSide }), (s) => { s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif(diffuseColor.r>diffuseColor.g*4.) roughnessFactor=.3;").replace("#include <opaque_fragment>", "if(diffuseColor.g>diffuseColor.r*.6){ vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.05,1.,.8)*uSunCol*max(0.,-dot(nv,uSunDir))*.16; } else if(diffuseColor.r>diffuseColor.g*4.) outgoingLight+=vec3(.2,.016,.008)*uSunCol*max(0.,.35-dot(normalize((vec4(normal,0.)*viewMatrix).xyz),uSunDir))*(.012+.035*pow(max(0.,dot(normalize(vAirPos-cameraPosition),uSunDir)),3.));\n#include <opaque_fragment>"); }, "letter"));
    inside.receiveShadow = true; const g = new THREE.Group(); g.add(inside);
    (["back", "front"] as const).forEach((l, i) => { const o = new THREE.Mesh(shell, glass(this.u, l)); o.renderOrder = 6 + i * 0.1; g.add(o); });
    g.scale.setScalar(S); g.position.y = -1.55 * S; this.root.add(g); this.root.traverse((o) => { o.frustumCulled = false; });
  }
  /** Fetches the page's own handwriting. Gives up after a moment rather than keep anyone waiting. */
  async hand() { const f = getComputedStyle(document.documentElement).getPropertyValue("--font-hand"); if (f) await Promise.race([document.fonts.load(`31px ${f}`).catch(() => undefined), new Promise((r) => setTimeout(r, 700))]); return f; }
  /** Writes the letter out in it. Called behind the fade, where a slow frame shows nobody anything. */
  async ink() { if (this.inked) return; this.inked = true; const f = await this.hand(); if (f) { sheet((this.tex.image as HTMLCanvasElement).getContext("2d")!, f); this.tex.needsUpdate = true; } }
  /** Held up by its foot and its neck, each on its own piece of water: so the foot is always under and the neck always out. */
  update(t: number, waves: Waves) {
    const p = this.root.position, yaw = 0.42 + 0.2 * Math.sin(t * 0.13) + 0.07 * Math.sin(t * 0.37 + 1), hx = -Math.cos(yaw), hz = Math.sin(yaw), L = 0.37, a = waves.height(p.x - hx * L, p.z - hz * L, t), b = waves.height(p.x + hx * L, p.z + hz * L, t), side = waves.height(p.x - hz * 0.4, p.z + hx * 0.4, t) - (a + b) / 2;
    this.foot.set(p.x - hx * L, a + 0.005 + 0.012 * Math.sin(t * 1.9), p.z - hz * L); this.neck.set(p.x + hx * L, b + 0.325 + 0.022 * Math.sin(t * 1.43 + 1), p.z + hz * L); p.y = (this.foot.y + this.neck.y) / 2;
    const y = (this.u.uAx.value as THREE.Vector3).subVectors(this.neck, this.foot).normalize(); this.x.set(-y.z, 0, y.x).normalize(); this.z.crossVectors(this.x, y); // z is the side that is up
    this.root.quaternion.setFromRotationMatrix(this.m.makeBasis(this.x, y, this.z)).multiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, 0.16 * Math.sin(t * 0.83) + side * 0.5));
    const k = (b - a) / (2 * L), s = side / 0.4; (this.u.uSeaAt.value as THREE.Vector3).set((a + b) / 2, hx * k - hz * s, hz * k + hx * s); (this.u.uMid.value as THREE.Vector2).set(p.x, p.z); this.lie.set(p.x - hx * 0.1, p.z - hz * 0.1, hx, hz);
  }
  /** Is the pointer on it? Generous when it is far away. */
  under(ray: THREE.Ray) { const d = this.root.position.distanceTo(ray.origin), r = 0.22 + d * 0.014; return this.root.visible && d < 90 && ray.distanceSqToSegment(this.foot, this.neck) < r * r; }
}
