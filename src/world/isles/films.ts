import * as THREE from "three";
import { FILMS, type Film } from "@/films";
import { model, texture } from "../assets";
import { captain } from "../crew";
import { beam, specks } from "../fx";
import { plant, type Spot } from "../kit";
import type { Land } from "../land";
import { Flame } from "../lights";
import { clamp, rng, weather } from "../shared";
import { canvasTexture, halo, lamp, Site, type Isle, type Shot } from "./common";

type C = CanvasRenderingContext2D; const W = 1280, H = 688;
const grad = (c: C, stops: [number, string][], x0 = 0, y0 = 0, x1 = 0, y1 = H) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([k, v]) => g.addColorStop(k, v)); c.fillStyle = g; c.fillRect(0, 0, W, H); };
const glow = (c: C, x: number, y: number, r: number, a: string, b = "rgba(0,0,0,0)") => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, W, H); };
const path = (c: C, p: number[][], fill: string) => { c.fillStyle = fill; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
/** Someone small, for scale. */
const figure = (c: C, x: number, y: number, h: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y - h * 0.92, h * 0.085, 0, 7); c.fill(); path(c, [[x - h * 0.13, y - h * 0.8], [x + h * 0.13, y - h * 0.8], [x + h * 0.17, y - h * 0.28], [x + h * 0.08, y], [x + h * 0.02, y], [x, y - h * 0.26], [x - h * 0.04, y], [x - h * 0.1, y], [x - h * 0.16, y - h * 0.28]], col); };
/** One picture a film, drawn here from scratch: a memory of it, not a still. */
const ART: Record<NonNullable<Film["art"]>, (c: C, r: () => number) => void> = {
  lighthouse(c, r) {
    c.fillStyle = "#050505"; c.fillRect(0, 0, W, H); c.save(); c.beginPath(); c.rect(236, 0, 808, H); c.clip(); grad(c, [[0, "#1a1b1c"], [0.62, "#53575a"], [0.7, "#23282a"], [1, "#0b0d0e"]]); // his square frame
    for (let k = 16; k > 0; k--) { c.strokeStyle = `rgba(240,240,232,${0.05 + 0.2 / k})`; c.lineWidth = 2 + k * 0.9; c.beginPath(); c.arc(640, 206, 10 + k * k * 2.1, 0, 7); c.stroke(); } glow(c, 640, 206, 330, "rgba(255,255,246,.95)", "rgba(255,255,255,0)");
    path(c, [[600, 620], [616, 240], [664, 240], [680, 620]], "#0a0b0c"); path(c, [[604, 244], [604, 226], [676, 226], [676, 244]], "#050506"); path(c, [[616, 186], [640, 160], [664, 186]], "#050506"); path(c, [[236, 688], [236, 604], [330, 566], [450, 590], [560, 560], [720, 572], [840, 604], [930, 578], [1044, 632], [1044, 688]], "#060707");
    for (let i = 0; i < 5; i++) { const x = 300 + r() * 640, y = 90 + r() * 200, s = 12 + r() * 16; c.strokeStyle = "#0c0d0e"; c.lineWidth = 3.4; c.beginPath(); c.moveTo(x - s, y - s * 0.35); c.quadraticCurveTo(x - s * 0.35, y - s * 0.55, x, y); c.quadraticCurveTo(x + s * 0.35, y - s * 0.55, x + s, y - s * 0.35); c.stroke(); } c.restore();
  },
  goat(c, r) {
    grad(c, [[0, "#0d1110"], [0.55, "#39443f"], [0.8, "#1a1f1b"], [1, "#070807"]]); glow(c, 660, 250, 420, "rgba(205,214,196,.62)");
    for (let i = 0; i < 46; i++) { const d = i / 46, x = r() * W, w = 5 + d * d * 44, v = Math.round(60 - d * 54); c.fillStyle = `rgb(${v},${v + 5},${v})`; c.fillRect(x, 0, w, 470 + d * 200); if (d > 0.4 && Math.abs(x - 640) < 190) i--; }
    path(c, [[0, 688], [0, 540], [300, 512], [640, 524], [980, 508], [1280, 546], [1280, 688]], "#080a08");
    path(c, [[548, 540], [552, 452], [540, 412], [566, 398], [690, 396], [724, 372], [738, 338], [770, 326], [796, 346], [820, 372], [812, 388], [780, 388], [768, 408], [752, 440], [744, 540], [726, 540], [722, 460], [596, 462], [574, 540]], "#030403"); c.strokeStyle = "#030403"; c.lineWidth = 9; for (const q of [0, 14]) { c.beginPath(); c.moveTo(754 + q * 0.6, 334); c.bezierCurveTo(748 + q, 286, 712 + q, 258, 676 + q, 268); c.stroke(); } path(c, [[790, 386], [784, 424], [776, 388]], "#030403");
  },
  hand(c) {
    grad(c, [[0, "#120c07"], [1, "#050302"]]); glow(c, 250, 470, 780, "rgba(255,206,128,1)", "rgba(120,70,30,.35)"); c.globalCompositeOperation = "multiply"; grad(c, [[0, "#c9a67c"], [1, "#6a5138"]]); c.globalCompositeOperation = "source-over"; glow(c, 210, 500, 230, "rgba(255,226,160,.9)", "rgba(255,160,60,0)");
    c.filter = "blur(5px)"; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = c.fillStyle = "rgba(6,3,1,.93)"; path(c, [[1280, 420], [1010, 388], [890, 330], [850, 392], [882, 470], [990, 506], [1280, 560]], "rgba(6,3,1,.93)"); // the shadow gets there before he does
    for (const [w, ...p] of [[34, 900, 350, 800, 262, 742, 178, 726, 108], [36, 884, 372, 748, 300, 640, 236, 588, 190], [36, 872, 402, 726, 372, 596, 336, 520, 320], [32, 880, 436, 744, 440, 636, 446, 566, 462], [30, 920, 470, 850, 528, 792, 566, 756, 618]] as number[][]) { c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.stroke(); c.lineWidth = w * 0.72; c.beginPath(); c.moveTo(p[2], p[3]); c.lineTo(p[4], p[5]); c.stroke(); c.lineWidth = w * 0.34; c.beginPath(); c.moveTo(p[4], p[5]); c.lineTo(p[6], p[7]); c.stroke(); } c.filter = "none";
    c.fillStyle = "#0a0604"; c.fillRect(194, 540, 34, 148); path(c, [[211, 536], [200, 510], [211, 470], [222, 510]], "#fff2cc");
  },
  desert(c, r) {
    grad(c, [[0, "#8a4a1c"], [0.42, "#e79a4a"], [0.62, "#f4bd72"], [1, "#a85a22"]]); glow(c, 860, 214, 520, "rgba(255,238,196,.95)", "rgba(255,190,110,0)"); c.fillStyle = "#fff4d8"; c.beginPath(); c.arc(860, 214, 66, 0, 7); c.fill();
    path(c, [[0, 430], [260, 372], [520, 420], [820, 366], [1100, 410], [1280, 384], [1280, 688], [0, 688]], "#c87a35"); path(c, [[0, 520], [300, 454], [690, 540], [1000, 470], [1280, 516], [1280, 688], [0, 688]], "#7c3d16"); path(c, [[0, 688], [0, 560], [420, 610], [690, 540], [560, 688]], "#4a2009");
    c.strokeStyle = "rgba(255,214,150,.35)"; for (let k = 1; k < 9; k++) { c.lineWidth = 2.4; c.beginPath(); c.ellipse(1010, 590, k * 44, k * 13, 0, 0, 7); c.stroke(); } figure(c, 690, 543, 58, "#1c0b03"); for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(255,220,160,${r() * 0.2})`; c.fillRect(r() * W, 380 + r() * 300, 1 + r() * 8, 1); }
  },
  haze(c, r) {
    grad(c, [[0, "#8c3c08"], [0.5, "#f0861c"], [0.72, "#ffb040"], [1, "#8a3a08"]]); for (let i = 0; i < 26; i++) { const d = i / 26, x = r() * W, w = 40 + r() * 110, h = 130 + r() * 330 * (1 - d * 0.3); c.fillStyle = `rgba(${Math.round(196 - d * 150)},${Math.round(98 - d * 84)},${Math.round(22 - d * 18)},.55)`; c.fillRect(x, 520 - h, w, h + 20); } glow(c, 640, 470, 620, "rgba(255,206,110,.72)", "rgba(255,150,40,0)");
    path(c, [[0, 688], [0, 540], [1280, 520], [1280, 688]], "rgba(110,44,6,.85)"); figure(c, 640, 566, 128, "#1d0901"); c.fillStyle = "rgba(29,9,1,.35)"; c.beginPath(); c.ellipse(640, 604, 34, 92, 0, 0, 7); c.fill();
  },
  stairs(c, r) {
    grad(c, [[0, "#3f86bd"], [0.66, "#a9d3e6"], [0.7, "#2f6f8c"], [1, "#16475e"]]); for (let i = 0; i < 9; i++) { const x = r() * W, y = 60 + r() * 300; for (let k = 0; k < 12; k++) glow(c, x + (r() - 0.5) * 190, y + (r() - 0.5) * 44, 34 + r() * 52, "rgba(255,255,255,.22)", "rgba(255,255,255,0)"); }
    c.strokeStyle = "rgba(20,60,86,.25)"; c.lineWidth = 2; for (const x of [330, 700, 1060]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 470); c.stroke(); } // the sky has seams
    for (let k = 0; k < 15; k++) { path(c, [[610 + k * 26, 470 - k * 17], [1090, 470 - k * 17], [1090, 487 - k * 17], [610 + k * 26, 487 - k * 17]], k % 2 ? "#7fb2cb" : "#8fc0d6"); } c.fillStyle = "#04070a"; c.fillRect(1012, 128, 62, 108); figure(c, 900, 285, 74, "#15120e");
  },
  raft(c, r) {
    grad(c, [[0, "#0d2233"], [0.5, "#3e7084"], [0.56, "#17404f"], [1, "#06151d"]]); glow(c, 900, 350, 460, "rgba(255,206,140,.75)", "rgba(255,170,90,0)"); for (let i = 0; i < 190; i++) { const y = 390 + r() * 290; c.fillStyle = `rgba(255,214,150,${r() * 0.3 * (1 - Math.abs(y - 420) / 420)})`; c.fillRect(620 + (r() - 0.5) * 900, y, 10 + r() * 90, 1.6); }
    for (let k = 0; k < 6; k++) path(c, [[150, 560 + k * 12], [620, 548 + k * 12], [626, 558 + k * 12], [150, 571 + k * 12]], k % 2 ? "#1a0f07" : "#28180c"); c.fillStyle = "#e9e2d2"; c.beginPath(); c.arc(470, 470, 82, 0, 7); c.fill(); c.save(); c.beginPath(); c.arc(470, 470, 82, 0, 7); c.clip(); glow(c, 520, 430, 160, "rgba(0,0,0,0)", "rgba(20,14,10,.62)");
    c.fillStyle = "#8e1f14"; c.beginPath(); c.ellipse(470, 476, 45, 50, 0.1, 0, 7); c.fill(); for (let k = 0; k < 5; k++) { c.save(); c.translate(470, 440); c.rotate((k - 2) * 0.3); c.beginPath(); c.ellipse(0, -34 - (k === 2 ? 8 : 0), 8, 27, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = "#e9e2d2"; for (const x of [454, 488]) { c.beginPath(); c.ellipse(x, 468, 5, 8, 0, 0, 7); c.fill(); } c.strokeStyle = "#e9e2d2"; c.lineWidth = 5; c.beginPath(); c.arc(471, 484, 17, 0.35, 2.8); c.stroke(); c.restore(); // he never answered either
  },
  plain(c) { grad(c, [[0, "#2a231c"], [1, "#0d0a08"]]); glow(c, 640, 330, 640, "rgba(255,226,176,.6)"); },
};
function frame(f: Film, seed: number) {
  const css = getComputedStyle(document.documentElement), fell = css.getPropertyValue("--font-fell") || "serif", ui = css.getPropertyValue("--font-ui") || "sans-serif";
  return canvasTexture(W, H, (c) => {
    ART[f.art ?? "plain"](c, rng(seed)); const g = c.createLinearGradient(0, H * 0.62, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.72)"); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = "#fbf3df"; let px = 92; do { c.font = `400 ${px}px ${fell}`; px -= 3; } while (c.measureText(f.title).width > 900); c.fillText(f.title, 56, H - 74); c.font = `500 25px ${ui}`; c.fillStyle = "rgba(251,243,223,.82)"; c.fillText(`${f.by}, ${f.year}`, 60, H - 34);
  });
}

export async function films(land: Land): Promise<Isle> {
  const s = new Site("films", land, 91), { group: g } = s, r = rng(4), S = { x: 0, z: -29, w: 26, h: 13.98, y: 5.2 };
  await document.fonts?.load(`400 90px ${getComputedStyle(document.documentElement).getPropertyValue("--font-fell")}`).catch(() => undefined);
  // before the feature: two photographs of the owner, as grainy as he left them
  const still = (n: string) => { const t = texture(`/me/${n}.webp`, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }, me2 = [still("storm"), still("waves")];
  const reels: THREE.Texture[] = []; for (const [i, f] of FILMS.entries()) { reels.push(frame(f, 11 + i * 7)); await new Promise((q) => setTimeout(q)); }
  // the sail
  const geo = new THREE.PlaneGeometry(S.w, S.h, 40, 20), P = geo.getAttribute("position"); for (let i = 0; i < P.count; i++) { const x = P.getX(i) / S.w, y = P.getY(i) / S.h; P.setZ(i, -1.1 * Math.cos(x * Math.PI) * Math.cos(y * Math.PI) + 0.1 * Math.sin(x * 40) * (0.5 + y)); } geo.computeVertexNormals();
  const u = { fA: { value: reels[0] }, fB: { value: reels[0] }, fK: { value: 1 }, fP: { value: 1 } }, sail = weather(new THREE.MeshStandardMaterial({ color: 0x1c1a17, roughness: 0.95, side: THREE.DoubleSide }), (sh) => {
    Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vF; uniform float uTime;").replace("#include <begin_vertex>", "vF=uv; vec3 transformed=position; transformed.z+=.16*sin(uTime*.8+uv.x*5.)*sin(uv.y*3.1416);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vF; uniform sampler2D fA,fB; uniform float fK,fP;").replace("#include <emissivemap_fragment>", `{ vec2 q=(vF-.5)*1.02+.5; float fr=floor(uTime*18.); q+=(vec2(h12(vec2(fr,1.)),h12(vec2(fr,2.)))-.5)*vec2(.0012,.0022); // the gate never held quite still
      vec3 c=mix(texture2D(fA,q).rgb,texture2D(fB,q).rgb,smoothstep(0.,1.,fK)); vec2 e=smoothstep(vec2(0.),vec2(.012,.02),q)*smoothstep(vec2(1.),vec2(.988,.98),q); float seam=1.-.13*smoothstep(.012,.0,abs(fract(vF.x*12.)-.5)); float weave=.95+.05*sin(vF.x*2200.)*sin(vF.y*1200.);
      float dust=step(.9975,vn(vec2(vF.x*90.+fr*7.,vF.y*50.+fr*3.)))*.0; float line=smoothstep(.0012,.0,abs(vF.x-h12(vec2(floor(uTime*2.),5.))))*step(.72,h12(vec2(floor(uTime*2.),6.)))*.14; float flick=.93+.07*h12(vec2(fr,3.));
      totalEmissiveRadiance+=(c*c*2.3+c*.16+line+dust)*e.x*e.y*seam*weave*flick*fP*(gl_FrontFacing?1.:.28); }`);
  }, "screen");
  const screen = new THREE.Mesh(geo, sail); screen.position.set(S.x, S.y + S.h / 2, S.z); screen.layers.enable(1); screen.castShadow = true; g.add(screen);
  const wood = new THREE.MeshStandardMaterial({ map: texture("/t/old_planks_02.webp", true), color: 0x6d5a45, roughness: 0.95 }); wood.userData.grain = 0.02; weather(wood);
  const spar = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0, m: THREE.Material = wood) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 10), m); o.position.copy(a).lerp(b, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); o.castShadow = o.receiveShadow = true; o.layers.enable(1); g.add(o); return o; }, v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const k of [-1, 1]) { const x = S.x + k * (S.w / 2 + 0.7); spar(v(x, -2, S.z), v(x + k * 0.3, S.y + S.h + 3.4, S.z), 0.3, 0.16); spar(v(x + k * 0.2, S.y + S.h + 1.4, S.z), v(x + k * 7, 0.2, S.z - 7), 0.03); spar(v(x + k * 0.2, S.y + S.h + 1.4, S.z), v(x + k * 6, 0.2, S.z + 9), 0.03); for (let i = 0; i < 6; i++) spar(v(x, S.y + 0.6 + i * 2.35, S.z), v(x - k * 0.78, S.y + 0.5 + i * 2.35, S.z), 0.025); }
  spar(v(-S.w / 2 - 1.6, S.y + S.h + 0.45, S.z - 0.1), v(S.w / 2 + 1.6, S.y + S.h + 0.45, S.z - 0.1), 0.19); spar(v(-S.w / 2 - 1, S.y - 0.35, S.z), v(S.w / 2 + 1, S.y - 0.35, S.z), 0.13);
  // the projector: brass, a lamp, two reels, up on crates
  const J = v(5.4, 0, 21), py = Math.max(0.4, s.y(J.x, J.z)), box = new THREE.Group(); box.position.set(J.x, py + 2.05, J.z); box.lookAt(g.localToWorld(v(S.x, S.y + S.h / 2, S.z))); g.add(box);
  const brass = weather(new THREE.MeshStandardMaterial({ color: 0xb8873e, metalness: 0.95, roughness: 0.34 })), iron = weather(new THREE.MeshStandardMaterial({ color: 0x1b1d1f, metalness: 0.75, roughness: 0.5 })), add = (q: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.layers.enable(1); box.add(o); return o; }, Q = Math.PI / 2;
  add(new THREE.BoxGeometry(0.62, 0.7, 1.0), iron, 0, 0, 0); add(new THREE.CylinderGeometry(0.13, 0.17, 0.55, 24), brass, 0, 0.05, 0.72, Q); add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 24), brass, 0, 0.05, 1.0, Q); add(new THREE.CylinderGeometry(0.2, 0.24, 0.34, 20), iron, 0, 0.5, -0.24); add(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 14), iron, 0, 0.8, -0.24);
  const wheels = [add(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 32), brass, 0.35, 0.72, 0.36, 0, 0, Q), add(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 32), brass, 0.35, -0.42, -0.3, 0, 0, Q)]; for (const w of wheels) for (let k = 0; k < 5; k++) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.075, 14), iron); h.position.set(Math.cos(k * 1.2566) * 0.24, 0, Math.sin(k * 1.2566) * 0.24); w.add(h); }
  const shaft = beam(52, 0.14, 9.4, 0xfff0d2, 0.085); box.add(shaft); shaft.position.set(0, 0.05, 1.05); const lens = halo(0xfff0d0, 1.5, 2.6); lens.position.set(0, 0.05, 1.12); box.add(lens);
  const dust = specks(500, [9, 9, 40], { color: 0xfff0d8, power: 0.5, size: 0.03, vel: [0.1, -0.04, 0.06], wander: 0.5 }); dust.position.set(2.6, 2, -5); g.add(dust);
  // what the picture throws back on the audience
  const wash = [new Flame(0xffffff, 90, 44, 1.2), new Flame(0xffffff, 60, 34, 1.3)]; wash[0].position.set(0, 7, S.z + 5); wash[1].position.set(0, 3, S.z + 14); g.add(...wash);
  const tone = reels.map((t) => { const c = document.createElement("canvas"); c.width = 8; c.height = 4; const x = c.getContext("2d")!; x.drawImage(t.image as HTMLCanvasElement, 0, 0, 8, 4); const d = x.getImageData(0, 0, 8, 4).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k] / 255 / 32; const col = new THREE.Color().setRGB(m[0], m[1], m[2], THREE.SRGBColorSpace), p = Math.max(col.r, col.g, col.b, 0.02); return { col: col.multiplyScalar(1 / p), p: 0.35 + 0.65 * Math.sqrt(p) }; });
  // seats, rows of them, and one taken
  const seats: Spot[] = [], kegs: Spot[] = [], lk: Spot[] = [], lamps: THREE.Group[] = []; for (let row = 0; row < 4; row++) for (let k = -3; k <= 3; k++) { if (r() < 0.24) continue; const x = k * 2.5 + (row % 2) * 1.2 + (r() - 0.5) * 0.6, z = -9 + row * 4.4 + Math.abs(k) * -0.35 + (r() - 0.5) * 0.5; if (Math.hypot(x + 2.4, z - 4.1) < 1.6 || (Math.abs(x + 2.6) < 2 && z > 4) || (x > 6 && z > 1) || (x < -7 && z < -1)) continue; (r() < 0.84 ? seats : kegs).push(s.on(x, z, { ry: (r() - 0.5) * 0.7, s: 1.25, sink: 0.04 })); }
  const me = s.on(-2.4, 4.1, { s: 1.35, ry: 0.1, sink: 0.04 }); seats.push(me);
  const lampAt = (x: number, y: number, z: number, p = 9) => { const l = lamp(0xffa24a, p, 9, 1.0); l.position.set(x, y, z); g.add(l); lamps.push(l); lk.push({ x, y: y - 0.3, z, s: 1.4, ry: x }); }; for (const [x, z] of [[-13, 2], [13.5, -2], [-11, -14], [10.5, 14]]) { const y = Math.max(0.2, s.y(x, z)); spar(v(x, y - 0.5, z), v(x, y + 1.9, z), 0.06); lampAt(x, y + 2.25, z); }
  await Promise.all([
    plant(g, "wooden_crate_01", [...seats, { x: J.x, y: py - 0.05, z: J.z, s: 2.2, ry: 0.1 }, { x: J.x + 0.1, y: py + 0.7, z: J.z, s: 2.0, ry: 0.35 }]), plant(g, "wine_barrel_01", [...kegs, s.on(8.2, 22.4, { sink: 0.03 }), s.on(2.8, 23, { sink: 0.03 })]), plant(g, "wooden_lantern_01", lk),
    plant(g, "palm", [s.on(-26, -14, { s: 1.2, ry: 2.6 }), s.on(-30, -6, { s: 1.0, ry: 2.2 }), s.on(29, -20, { s: 1.25, ry: 0.4 }), s.on(25, -28, { s: 1.0 }), s.on(-24, -26, { s: 0.95, ry: 1 })].filter((q) => q.y > -0.6), { split: true, sway: 1.1, lod: "palm_far", near: 40 }),
    plant(g, "grove", s.scatter(80, [-60, -60, 60, 60], (x, z, h) => h > 1.3 && Math.hypot(x, z) > 17 && Math.abs(x) > 9, [0.5, 1.2], 2.2, 0.2, 0.2), { split: true, sway: 0.3, cut: 300, reflect: false, pick: ["scrub_0", "scrub_1"] }),
    plant(g, "rock_moss_set_01", s.scatter(30, [-90, -80, 90, 90], (x, z, h) => h > -1.6 && h < 0.8, [0.4, 1.5], 5, 0.3, 0.7), { split: true }),
  ]);
  const boat = (await model("dutch_ship_medium")).clone(true); boat.position.set(-58, -0.4, 6); boat.rotation.set(0.04, 1.1, 0.05); g.add(boat);
  await captain("sit", me.x, me.y + 0.62, me.z - 0.12, Math.PI, g);
  const all = [...reels, ...me2], grey = { col: new THREE.Color(0.86, 0.94, 1), p: 0.62 }; let on = 0; const show = (i: number) => { if (i === on) return; u.fA.value = u.fB.value; u.fB.value = all[i]; u.fK.value = 0; on = i; };
  const V: Shot[] = [{ p: [-3.3, me.y + 2.2, 9.6], l: [-0.6, 9.4, S.z], fov: 44, dof: 0.05 }, { p: [9.4, me.y + 1.9, 2], l: [-0.6, 9.6, S.z], fov: 50, dof: 0.05 }, { p: [7.6, py + 2.95, 24.8], l: [0.8, 9, S.z], fov: 36, dof: 0.08 }, { p: [-10.4, me.y + 1.6, -4], l: [0.6, 9.8, S.z], fov: 56, dof: 0.05 }];
  return {
    id: "films", group: g, items: FILMS.map((_, i) => V[i % V.length]), arrive: { p: [-19, 3.0, 60], l: [1.0, 8.6, S.z], fov: 38 }, moor: { x: 46, z: 122, heading: -0.45 },
    update(t, dt, item) {
      show(item >= 0 ? clamp(item, 0, reels.length - 1) : (() => { const k = Math.floor(t / 7); return k % 2 ? ((k - 1) / 2) % reels.length : reels.length + ((k / 2) % 2); })()); u.fK.value = Math.min(1, u.fK.value + dt * 1.3); const T = tone[on] ?? grey, f = 0.92 + 0.08 * Math.sin(t * 21) * Math.sin(t * 13);
      wash.forEach((l, i) => { l.color.lerp(T.col, 1 - Math.exp(-3 * dt)); l.intensity = [90, 60][i] * T.p * f; }); lamps.forEach((l) => l.userData.flicker(t, 0.8)); wheels.forEach((w) => (w.rotation.x = -t * 2.2));
    },
  };
}
