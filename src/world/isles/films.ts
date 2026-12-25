import * as THREE from "three";
import { FILMS, type Film } from "@/films";
import { model, texture } from "../assets";
import { captain, seatOf } from "../crew";
import { plant, type Spot } from "../kit";
import type { Land } from "../land";
import { Flame } from "../lights";
import { clamp, rng, weather } from "../shared";
import { canvasTexture, halo, lamp, Site, type Isle, type Shot, type V3 } from "./common";
import { festoon, LENS, poster, projector, rugs, seats, stall, steel, throwLight, type Seat } from "./cinema";
import { Bits, marks, walk, type Mark } from "./dress";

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

const WHITE = new THREE.Color(1, 0.94, 0.84);
export async function films(land: Land): Promise<Isle> {
  const s = new Site("films", land, 91), { group: g } = s, r = rng(4), S = { x: 0, z: -29, w: 26, h: 13.98, y: 4.9 }, sand = (x: number, z: number) => land.drawn("films", x, z), pause = () => new Promise((q) => setTimeout(q));
  await document.fonts?.load(`400 90px ${getComputedStyle(document.documentElement).getPropertyValue("--font-fell")}`).catch(() => undefined);
  // before the feature: two photographs of the owner, as grainy as he left them
  const still = (n: string) => { const t = texture(`/me/${n}.webp`, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }, me2 = [still("storm"), still("waves")];
  const reels: THREE.Texture[] = []; for (const [i, f] of FILMS.entries()) { reels.push(frame(f, 11 + i * 7)); await pause(); }
  // the sail
  const geo = new THREE.PlaneGeometry(S.w, S.h, 60, 28), P = geo.getAttribute("position"); for (let i = 0; i < P.count; i++) { const x = P.getX(i) / S.w, y = P.getY(i) / S.h; const ex = Math.max(0, Math.abs(x) * 2 - 0.9) * 10, ey = Math.max(0, Math.abs(y) * 2 - 0.9) * 10; P.setZ(i, -1.1 * Math.cos(x * Math.PI) * Math.cos(y * Math.PI) + 0.1 * Math.sin(x * 40) * (0.5 + y)); P.setX(i, P.getX(i) - Math.sign(x) * ex * 0.16 * (1 - Math.abs(Math.cos(y * Math.PI * 7)))); P.setY(i, P.getY(i) - Math.sign(y) * ey * 0.15 * (1 - Math.abs(Math.cos(x * Math.PI * 10)))); } geo.computeVertexNormals();
  const u = { fA: { value: reels[0] }, fB: { value: reels[0] }, fK: { value: 1 }, fP: { value: 1 } }, sail = weather(new THREE.MeshStandardMaterial({ color: 0x1c1a17, roughness: 0.95, side: THREE.DoubleSide }), (sh) => {
    Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vF; uniform float uTime;").replace("#include <begin_vertex>", "vF=uv; vec3 transformed=position; transformed.z+=(.2*sin(uTime*.8+uv.x*5.)+.07*sin(uTime*1.5-uv.x*13.+uv.y*4.))*sin(uv.y*3.1416)*sin(uv.x*3.1416);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vF; uniform sampler2D fA,fB; uniform float fK,fP;\nvec2 patch_(vec2 m,vec2 c,vec2 h,float a){ vec2 q=m-c; q=vec2(q.x*cos(a)+q.y*sin(a),q.y*cos(a)-q.x*sin(a)); vec2 d=abs(q)-h; float e=max(d.x,d.y); return vec2(smoothstep(.03,.0,e),smoothstep(.028,.01,abs(e+.13))*step(.42,fract((q.x+q.y)*2.6))); }").replace("#include <emissivemap_fragment>", `{ vec2 q=(vF-.5)*1.02+.5; float fr=floor(uTime*18.); q+=(vec2(h12(vec2(fr,1.)),h12(vec2(fr,2.)))-.5)*vec2(.0012,.0022); // the gate never held quite still
      vec3 c=mix(texture2D(fA,q).rgb,texture2D(fB,q).rgb,smoothstep(0.,1.,fK)); vec2 e=smoothstep(vec2(0.),vec2(.012,.02),q)*smoothstep(vec2(1.),vec2(.988,.98),q); vec2 m=vF*vec2(26.,14.); float sx=abs(fract(vF.x*12.)-.5), seam=1.-.2*smoothstep(.022,.0,sx)+.07*smoothstep(.02,.034,sx)*smoothstep(.06,.034,sx); vec2 pa=patch_(m,vec2(21.4,10.9),vec2(1.15,.8),.09)+patch_(m,vec2(4.1,11.6),vec2(.7,.95),-.12)+patch_(m,vec2(23.7,3.1),vec2(.8,1.2),.05)+patch_(m,vec2(15.9,1.35),vec2(1.3,.55),-.04); seam*=(1.-.14*min(1.,pa.x))*(1.-.4*min(1.,pa.y)); float fold=cos(uTime*.8+vF.x*5.)*.055+cos(uTime*1.5-vF.x*13.+vF.y*4.)*.06*sin(vF.y*3.1416); seam*=1.+fold+.12*(fbm(vF*vec2(5.,3.))-.5); float weave=.95+.05*sin(vF.x*2200.)*sin(vF.y*1200.);
      float line=smoothstep(.0012,.0,abs(vF.x-h12(vec2(floor(uTime*2.),5.))))*step(.72,h12(vec2(floor(uTime*2.),6.)))*.14; float flick=.93+.07*h12(vec2(fr,3.));
      totalEmissiveRadiance+=(c*c*2.3+c*.16+line)*e.x*e.y*seam*weave*flick*fP*(gl_FrontFacing?1.:.28); }`);
  }, "screen");
  const screen = new THREE.Mesh(geo, sail); screen.position.set(S.x, S.y + S.h / 2, S.z); screen.layers.enable(1); screen.castShadow = true; g.add(screen);
  const wood = new THREE.MeshStandardMaterial({ map: texture("/t/old_planks_02.webp", true), color: 0x6d5a45, roughness: 0.95 }); wood.userData.grain = 0.02; weather(wood);
  const b = new Bits(), v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), MAST: [number, number, number] = [0.17, 0.12, 0.075], ROPE: [number, number, number] = [0.3, 0.25, 0.17], X = S.w / 2, top = S.y + S.h, peg = (a: V3, x: number, z: number) => { const y = sand(x, z); b.pole(a, [x, y + 0.1, z], 0.028, 0.024, ROPE, 5).pole([x + Math.sign(x) * 0.12, y - 0.25, z], [x - Math.sign(x) * 0.1, y + 0.42, z], 0.06, 0.045, MAST, 6); };
  for (const k of [-1, 1]) {
    const x = k * (X + 0.75), foot = sand(x, S.z); b.pole([x, foot - 1, S.z], [x + k * 0.22, top + 3.4, S.z], 0.31, 0.16, MAST, 10); for (const y of [foot + 0.5, S.y + 5, top + 0.1, top + 0.9]) for (let i = 0; i < 4; i++) b.ring(0.3 - 0.006 * (y - foot), 0.028, ROPE, [x + k * 0.012 * (y - foot), y + i * 0.055, S.z], [Math.PI / 2, 0, 0]);
    const h: V3 = [x + k * 0.2, top + 1.6, S.z]; peg(h, x + k * 7, S.z - 7); peg(h, x + k * 6.2, S.z + 8.4); peg(h, x + k * 8.6, S.z + 0.6);
    for (let i = 0; i <= 14; i++) { const y = S.y + (i / 14) * S.h, e = k * (X - 0.02), q = i % 2 ? 0.3 : -0.3; b.pole([e, y, S.z], [x - k * 0.2, y + q, S.z + 0.06], 0.02, 0.02, ROPE, 4); if (i < 14) b.pole([x - k * 0.2, y + q, S.z + 0.06], [e, y + S.h / 14, S.z], 0.02, 0.02, ROPE, 4); }
  }
  b.pole([-X - 1.7, top + 0.5, S.z - 0.12], [X + 1.7, top + 0.44, S.z - 0.12], 0.2, 0.17, MAST, 9).pole([-X - 1, S.y - 0.42, S.z], [X + 1, S.y - 0.38, S.z], 0.13, 0.11, MAST, 8); for (let i = 0; i < 40; i++) { const x = (i / 40 - 0.5) * S.w, y = top - 0.02; b.pole([x, y, S.z], [x + 0.33, y + 0.66, S.z - 0.06], 0.017, 0.017, ROPE, 4).pole([x + 0.33, y + 0.66, S.z - 0.06], [x + 0.65, y, S.z], 0.017, 0.017, ROPE, 4); b.pole([x + 0.3, S.y + 0.03, S.z], [x + 0.62, S.y - 0.5, S.z + 0.08], 0.017, 0.017, ROPE, 4); }
  { const n = 26, q = new THREE.PlaneGeometry(1, 1, n, 1), p = q.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i) * (S.w + 1.2), z = S.z - 0.3 + 0.07 * Math.sin(x * 2.3); p.setXYZ(i, x, p.getY(i) > 0 ? S.y - 0.36 : sand(x, z) - 0.12, z); } q.computeVertexNormals(); b.add(q, [0.06, 0.052, 0.045]); } // an apron of old tarpaulin: nothing beyond should compete
  for (let i = 0; i < 7; i++) { const x = -10.6 + i * 3.5 + (r() - 0.5) * 0.7, y = sand(x, S.z + 0.2), q = 0.34 + 0.07 * r(); b.pole([x, S.y - 0.4, S.z], [x, y + q * 1.25, S.z + 0.12], 0.024, 0.024, ROPE, 4).lathe([[0, -0.05], [q * 0.9, 0], [q, q * 0.4], [q * 0.8, q * 0.95], [q * 0.22, q * 1.25], [q * 0.34, q * 1.5], [0, q * 1.42]], [0.3, 0.255, 0.18], [x, y, S.z + 0.12], [0.08, r() * 6, 0.1 * (r() - 0.5)], 10); } // sandbags, so she doesn't take off
  await pause();
  // the projector, on three legs, with its spare reels beside it
  const J = v(5.4, 0, 21), py = Math.max(0.4, s.y(J.x, J.z)), box = new THREE.Group(); box.position.set(J.x, py + 2.05, J.z); box.lookAt(g.localToWorld(v(S.x, S.y + S.h / 2, S.z))); g.add(box); const wheels = projector(box); box.updateMatrixWorld(true);
  { const head = py + 1.64; b.lathe([[0.17, -0.12], [0.2, 0], [0.2, 0.05], [0.12, 0.07], [0.12, 0.16], [0, 0.16]], [0.1, 0.1, 0.1], [J.x, head, J.z], undefined, 14); for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5, x = J.x + Math.sin(a) * 0.95, z = J.z + Math.cos(a) * 0.95; for (const q of [-0.07, 0.07]) b.pole([x + Math.cos(a) * q * 0.4, sand(x, z) - 0.08, z - Math.sin(a) * q * 0.4], [J.x + Math.sin(a) * 0.12 + Math.cos(a) * q, head - 0.04, J.z + Math.cos(a) * 0.12 - Math.sin(a) * q], 0.03, 0.034, [0.27, 0.18, 0.1], 6); b.pole([J.x + Math.sin(a) * 0.52, head - 0.85, J.z + Math.cos(a) * 0.52], [J.x, head - 0.62, J.z], 0.016, 0.016, [0.4, 0.28, 0.12], 5); } }
  { const cans = new Bits(), y = sand(7.1, 20.4); for (const [x, z, h, n] of [[7.0, 20.3, 0, 5], [7.75, 20.7, 0, 3]] as const) for (let i = 0; i < n; i++) cans.lathe([[0, 0], [0.33, 0], [0.33, 0.055], [0.3, 0.075], [0, 0.075]], i % 2 ? [0.1, 0.1, 0.1] : [0.17, 0.12, 0.06], [x + (r() - 0.5) * 0.07, y + h + i * 0.078, z + (r() - 0.5) * 0.07], undefined, 20); cans.done(g, steel()); }
  const lens = LENS.clone().applyMatrix4(box.matrixWorld).sub(g.position), glow_ = halo(0xfff0d0, 1.25, 2.4); glow_.position.copy(LENS).add(v(0, 0, 0.06)); box.add(glow_);
  const shaft = throwLight(g, lens, [v(-X, S.y, S.z), v(X, S.y, S.z), v(X, top, S.z), v(-X, top, S.z)], 340);
  // what the picture throws back on the audience
  const wash = [new Flame(0xffffff, 150, 62, 1.05), new Flame(0xffffff, 80, 48, 1.1)]; wash[0].position.set(-4, 11, S.z + 7); wash[1].position.set(6, 9.5, S.z + 13); g.add(...wash);
  await pause();
  const tone: { col: THREE.Color; p: number }[] = []; for (const t of reels) { const c = document.createElement("canvas"); c.width = 8; c.height = 4; const x = c.getContext("2d")!; x.drawImage(t.image as HTMLCanvasElement, 0, 0, 8, 4); const d = x.getImageData(0, 0, 8, 4).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k] / 255 / 32; const col = new THREE.Color().setRGB(m[0], m[1], m[2], THREE.SRGBColorSpace), p = Math.max(col.r, col.g, col.b, 0.02); tone.push({ col: col.multiplyScalar(1 / p), p: 0.35 + 0.65 * Math.sqrt(p) }); await pause(); }
  // seats: whatever people carried down here, in what they believed were rows
  const me = { x: -2.4, y: sand(-2.4, 3.66) - 0.006, z: 4.1 }, list: Seat[] = [], crates: Spot[] = [], shade: Mark[] = [], EYES = [[-3.3, 9.6], [9.4, 2], [-10.4, -4], [7.6, 24.8], [me.x, me.z]], face = (x: number, z: number) => Math.atan2(x - S.x, z - S.z);
  const R = [{ x: -4.9, z: -10.2, w: 2.3, l: 3.6, ry: 0.16, k: 0 }, { x: 3.4, z: -12.4, w: 2.2, l: 3.4, ry: -0.1, k: 1 }, { x: 2.2, z: 0.4, w: 2.2, l: 3.5, ry: 0.07, k: 0 }, { x: 5.9, z: -5.4, w: 2.0, l: 3.0, ry: -0.24, k: 1 }], onRug = (x: number, z: number) => R.some((q) => Math.abs(x - q.x) < q.l * 0.45 && Math.abs(z - q.z) < q.w * 0.45); await pause(); rugs(R, sand, g); await pause();
  for (const q of R) for (let i = 0; i < 3; i++) { const x = q.x + (i - 1) * 1.05 + (r() - 0.5) * 0.3, z = q.z + (r() - 0.5) * 1.1; list.push({ x, z, y: sand(x, z) + 0.035, ry: r() * 6, s: 0.95 + 0.25 * r(), sy: 0.8 + 0.3 * r(), kind: 5 }); }
  for (let row = 0; row < 8; row++) for (let x = -8.4 + r() * 1.5; x < 9.2; ) { const k = [0, 1, 1, 2, 3, 4, 1, 2, 0][Math.floor(r() * 9)], w = [2.4, 0.75, 0.75, 0.9, 1.3, 1.3][k], X_ = x + w / 2, z = -13.4 + row * 4.1 + Math.abs(X_) * -0.16 + (r() - 0.5) * 0.7; x += w + 0.35 + r() * (r() < 0.25 ? 2.6 : 0.7); if (r() < 0.12 || onRug(X_, z) || onRug(X_ - w / 2, z) || onRug(X_ + w / 2, z) || EYES.some(([a, c], i) => Math.hypot(X_ - a, z - c) < (i === 4 ? 1.9 : 2.3) + w * 0.3) || (X_ < -6.6 && z > 1) || (row > 5 && (X_ > 3 || (r() < 0.45 && row > 6)))) continue;
    const ry = face(X_, z) + (r() - 0.5) * 0.3; if (k === 3) crates.push(s.on(X_, z, { ry, s: 1.3, sink: 0.05 })); else list.push({ x: X_, z, y: sand(X_, z) - 0.02, ry, s: 1.06 + 0.1 * r(), kind: k }); shade.push({ x: X_ + Math.sin(ry) * 0.34, z: z + Math.cos(ry) * 0.34, w: w * 1.2, l: 1.8, ry, kind: "stain", col: [0.3, 0.31, 0.36], a: 0.85 }); }
  seats(list, g); await pause(); for (const [x, z, w, l] of [[me.x, me.z + 0.5, 1.4, 1.9], [J.x, J.z, 2.3, 2.3], [-11.2, 3.6, 3.6, 2.4], [7.3, 20.5, 1.7, 1.2]]) shade.push({ x, z, w, l, kind: "stain", col: [0.32, 0.33, 0.38], a: 0.8 });
  g.add(marks(sand, [...shade, ...walk([[1.6, 33], [1.2, 24], [0.4, 15], [1.1, 8], [0.2, -3]], 3), ...walk([[2.6, 31], [2.9, 23], [4.6, 18.6]], 5), ...walk([[-9.6, 6.6], [-6.4, 8.2], [-3.6, 6.4], [-2.6, 5.2]], 7), ...walk([[-9.9, 6.4], [-7, 0.6], [-6.4, -7.6]], 11), ...walk([[4.2, 17], [6.9, 9], [8.2, 0], [7.4, -9.5]], 13), ...walk([[1, 20], [-1, 12], [-7.6, 7.4]], 17), ...walk([[-0.6, 33], [-1.2, 25], [0.1, 16]], 19), ...walk([[-1.6, 32], [-4.6, 24], [-7.2, 16.6]], 23), ...walk([[3.4, 24.6], [1.2, 23.6], [-2.4, 21], [-6.4, 17.4]], 29)].map((m) => (m.kind === "foot" ? { ...m, a: 1.9, w: 0.31, l: 0.4 } : m))));
  await pause();
  // off to one side: something to eat, what is on, and lanterns nobody may light until the end
  const hook = stall(b, -11.2, 3.4, 0.5, sand); poster(b, -9.5, 12.6, 0.5, sand, reels[0], 0.5, g); if (reels.length > 1) poster(b, -7.75, 14.1, 0.36, sand, reels[Math.min(3, reels.length - 1)], 0.62, g);
  const pole = (x: number, z: number, h: number): V3 => { const y = sand(x, z); b.pole([x, y - 0.5, z], [x + (r() - 0.5) * 0.2, y + h, z], 0.075, 0.055, MAST, 7); return [x, y + h - 0.1, z]; }, L1 = pole(-14.2, -7, 4.6), L2 = pole(-13.8, 7.6, 4.2), R1 = pole(13.4, -8, 4.6), R2 = pole(12.2, 7.4, 4.4);
  festoon(b, [-X - 0.9, top - 3, S.z], L1, 1.5, 8, 1); festoon(b, L1, L2, 0.9, 8, 2); festoon(b, [X + 0.9, top - 3, S.z], R1, 1.5, 8, 3); festoon(b, R1, R2, 0.9, 8, 4); await pause();
  const lk: Spot[] = [], lamps: THREE.Group[] = [], lampAt = (x: number, y: number, z: number, p: number, d: number) => { const l = lamp(0xff9a42, p, d, 0.8); l.position.set(x, y, z); g.add(l); lamps.push(l); lk.push({ x, y: y - 0.3, z, s: 1.4, ry: x }); }; lampAt(hook[0], hook[1] - 0.2, hook[2], 9, 8); b.pole([hook[0], hook[1] + 0.05, hook[2]], [hook[0], hook[1] + 0.5, hook[2]], 0.01, 0.01, ROPE, 4); { const y = sand(8.3, 21.8); lampAt(8.3, y + 0.31, 21.8, 4, 6); }
  b.done(g, undefined, true); await pause();
  await Promise.all([
    plant(g, "wooden_crate_01", [seatOf(me.x, me.y, me.z, 0.06), ...crates, s.on(-8.9, 4.9, { ry: 0.8, s: 1.3, sink: 0.04 })]), plant(g, "wine_barrel_01", [s.on(-13.6, 4.7, { sink: 0.03 })]), plant(g, "wooden_lantern_01", lk),
    plant(g, "palm", [s.on(-23.5, -15, { s: 1.25, ry: 2.6 }), s.on(-26, -11.5, { s: 0.95, ry: 2.0 }), s.on(-21.4, -19.5, { s: 1.05, ry: 3.3 }), s.on(-33, -21, { s: 1.15, ry: 1 }), s.on(22.8, -17, { s: 1.2, ry: 0.4 }), s.on(25.6, -20.5, { s: 0.9, ry: -0.3 }), s.on(20.6, -25, { s: 1.05, ry: 0.9 }), s.on(34, -13, { s: 1.1, ry: 0.1 })].filter((q) => q.y > -0.6), { split: true, sway: 1.1, lod: "palm_far", near: 30 }),
    plant(g, "grove", s.scatter(90, [-60, -60, 60, 60], (x, z, h) => h > 1.3 && Math.hypot(x, z) > 17 && Math.abs(x) > 11 && Math.hypot(x + 11, z - 5) > 6, [0.5, 1.25], 1.9, 0.2, 0.2), { split: true, sway: 0.3, cut: 300, reflect: false, pick: ["scrub_0", "scrub_1"] }),
    plant(g, "rock_moss_set_01", s.scatter(26, [-90, -80, 90, 90], (x, z, h) => h > -1.6 && h < 0.8 && Math.abs(x - 1) > 7, [0.4, 1.5], 5, 0.3, 0.7), { split: true }),
  ]);
  const boat = (await model("dutch_ship_medium")).clone(true); boat.position.set(-58, -0.4, 6); boat.rotation.set(0.04, 1.1, 0.05); g.add(boat);
  await captain("knees", me.x, me.y, me.z + 0.04, Math.PI, g, sand); // elbows on his knees, watching
  const all = [...reels, ...me2], grey = { col: new THREE.Color(0.86, 0.94, 1), p: 0.62 }; let on = 0; const show = (i: number) => { if (i === on) return; u.fA.value = u.fB.value; u.fB.value = all[i]; u.fK.value = 0; on = i; };
  const seatFor = (i: number): V3 => { const n = FILMS.length, rows = Math.ceil(n / 4), m = Math.ceil(n / rows), row = Math.floor(i / m), k = i % m, w = Math.min(m, n - row * m), z = 1 + (row / Math.max(1, rows - 1)) * 12.5, x = 0.7 + (k - (w - 1) / 2) * 0.163 * (30.2 - z); return [x, sand(x, z) + 0.25, z]; }; // every title gets a place in the rows
  const tall = innerWidth < innerHeight * 0.8, V: Shot[] = tall ? ([[-1, 20], [-4.4, 18.6], [1, 19], [-2.8, 21]] as const).map(([x, z]) => ({ p: [x, sand(x, z) + 2.6, z], l: [0, 8.6, S.z], fov: 50, shut: true })) : [{ p: [-3.3, me.y + 2.2, 9.6], l: [-0.6, 9.4, S.z], fov: 44, dof: 0.05, shut: true }, { p: [9.4, me.y + 1.9, 2], l: [-0.6, 9.6, S.z], fov: 50, dof: 0.05, shut: true }, { p: [7.6, py + 2.95, 24.8], l: [0.8, 9, S.z], fov: 36, dof: 0.08, shut: true }, { p: [-10.4, me.y + 1.6, -4], l: [0.6, 9.8, S.z], fov: 56, dof: 0.05, shut: true }];
  return {
    id: "films", group: g, items: FILMS.map((_, i) => ({ ...V[i % V.length], pin: seatFor(i) })), alone: true, arrive: tall ? { p: [0.5, 3.6, 57], l: [0.4, 6.4, S.z], fov: 45, shut: true } : { p: [0.5, 2.95, 30.2], l: [1.3, 6.9, S.z], fov: 45, shut: true }, moor: { x: 46, z: 122, heading: -0.45 },
    update(t, dt, item) {
      show(item >= 0 ? clamp(item, 0, reels.length - 1) : (() => { const k = Math.floor(t / 7); return k % 2 ? ((k - 1) / 2) % reels.length : reels.length + ((k / 2) % 2); })()); u.fK.value = Math.min(1, u.fK.value + dt * 1.3); const T = tone[on] ?? grey, f = 0.92 + 0.08 * Math.sin(t * 21) * Math.sin(t * 13);
      wash.forEach((l, i) => { l.color.lerp(T.col, 1 - Math.exp(-3 * dt)); l.intensity = [150, 80][i] * T.p * f; }); shaft.col.value.copy(wash[0].color).lerp(WHITE, 0.15); shaft.k.value += ((0.45 + 0.55 * T.p) * f - shaft.k.value) * (1 - Math.exp(-12 * dt)); lamps.forEach((l) => l.userData.flicker(t, 0.8)); wheels.forEach((w, i) => (w.rotation.x = -t * [1.7, 2.5][i]));
    },
  };
}
