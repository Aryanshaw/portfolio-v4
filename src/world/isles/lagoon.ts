import * as THREE from "three";
import { model } from "../assets";
import { damp, rng, weather } from "../shared";
import { plant, type Spot } from "../kit";
import { choose, cliffs, rooted, type Tower } from "../cliffs";
import { Flame } from "../lights";
import { captain } from "../crew";
import type { Land } from "../land";
import { canvasTexture, flagFont, halo, Site, type Isle, type Shot } from "./common";
import { banner, Bits, boulders, marks, walk, type Mark } from "./dress";

const INK = "#efe6d2";
type Ctx = CanvasRenderingContext2D;
const word = (c: Ctx, s: string, y: number, px: number, col = INK) => { c.fillStyle = col; c.font = `400 ${px}px ${flagFont()}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(s, 512, y); };

const mascot = () => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "/p/oldguy-mascot.svg"; });

/** One flag a product: a field, one device, the name. */
const FLAGS: { bg: string; draw: (c: Ctx, art: HTMLImageElement | null) => void }[] = [
  { bg: "#5b2147", draw: (c) => { c.save(); c.translate(512, 262); // the solids that float on Melina's canvas
      c.fillStyle = INK; const h = 118; c.beginPath(); c.moveTo(0, -h); c.lineTo(h * 0.87, -h / 2); c.lineTo(0, 0); c.lineTo(-h * 0.87, -h / 2); c.fill(); c.globalAlpha = 0.72; c.beginPath(); c.moveTo(-h * 0.87, -h / 2 + 8); c.lineTo(-6, 6); c.lineTo(-6, h); c.lineTo(-h * 0.87, h / 2); c.fill(); c.globalAlpha = 0.45; c.beginPath(); c.moveTo(h * 0.87, -h / 2 + 8); c.lineTo(6, 6); c.lineTo(6, h); c.lineTo(h * 0.87, h / 2); c.fill();
      c.globalAlpha = 1; c.beginPath(); c.arc(214, -40, 52, 0, 7); c.fill(); c.lineWidth = 22; c.strokeStyle = INK; c.beginPath(); c.arc(-214, 10, 46, 0, 7); c.stroke(); c.restore(); word(c, "Melina", 516, 158); } },
  { bg: "#0f3a2a", draw: (c) => { c.save(); c.translate(512, 250); c.strokeStyle = c.fillStyle = "#d9e86a"; c.lineWidth = 20; c.lineCap = "round"; c.beginPath(); c.moveTo(0, -140); c.lineTo(0, 140); c.moveTo(-180, -92); c.lineTo(180, -92); c.moveTo(-74, 146); c.lineTo(74, 146); c.stroke();
      for (const s of [-1, 1]) { c.lineWidth = 8; c.beginPath(); c.moveTo(180 * s, -92); c.lineTo(112 * s, 44); c.moveTo(180 * s, -92); c.lineTo(248 * s, 44); c.stroke(); c.beginPath(); c.arc(180 * s, 44, 70, 0, Math.PI); c.fill(); } c.restore(); word(c, "Vindex", 516, 158); } },
  { bg: "#a2470f", draw: (c, art) => { if (art) c.drawImage(art, 512 - 190, 34, 380, 380 * (art.naturalHeight / art.naturalWidth || 1)); word(c, "oldguy", 536, 158); } },
  { bg: "#14235e", draw: (c) => { c.save(); c.translate(512, 330); for (let i = 5; i >= 0; i--) { c.save(); c.translate((i - 2.5) * 44, -i * 24 - 50); c.transform(1, -0.2, 0, 1, 0, 0); c.fillStyle = i === 0 ? INK : ["#d4342c", "#e2963a", "#7f8fd6"][i % 3]; c.fillRect(-88, -92, 176, 196); c.fillStyle = "#14235e"; if (i === 0) for (let k = 0; k < 6; k++) c.fillRect(-64, -58 + k * 25, [118, 84, 104, 58, 96, 70][k], 9); c.restore(); } c.restore(); word(c, "TVA", 548, 168); } },
];

/** The ring of towers. The tallest stands behind the beach, and has the cave. */
const TOWERS: Tower[] = [
  { x: -16, z: -138, r: 33, h: 80, seed: 1, ell: 1.15, rot: 0.2, cave: [1.62, 0.34, 15] }, { x: 34, z: -132, r: 25, h: 57, seed: 2, lean: [2, 5], cave: [1.95, 0.3, 9] }, { x: -62, z: -122, r: 25, h: 52, seed: 3, ell: 1.2, rot: -0.5 },
  { x: 72, z: -106, r: 23, h: 44, seed: 4, cave: [2.3, 0.26, 12] }, { x: -98, z: -82, r: 22, h: 41, seed: 5, rot: 0.6, ell: 1.2 }, { x: 104, z: -62, r: 21, h: 47, seed: 6, lean: [-4, 2] }, { x: -122, z: -28, r: 17, h: 31, seed: 7 }, { x: 122, z: -6, r: 16, h: 28, seed: 8 },
  { x: 8, z: -178, r: 24, h: 46, seed: 9 }, { x: 64, z: 17, r: 8.5, h: 27, seed: 10, lean: [-1.5, 1] }, { x: -76, z: 66, r: 10, h: 33, seed: 11 }, { x: 116, z: 86, r: 12, h: 40, seed: 12, lean: [-3, 2] }, { x: -104, z: 104, r: 10, h: 24, seed: 13 },
];

/** Struck gold, a little worn. */
const gold = () => { const m = new THREE.MeshStandardMaterial({ color: 0xffc05a, metalness: 1, roughness: 0.3 }); m.userData.rim = 0.3; return weather(m); };
const WOOD: [number, number, number] = [0.21, 0.14, 0.085], PALE: [number, number, number] = [0.42, 0.3, 0.18], ROPE: [number, number, number] = [0.36, 0.28, 0.17], IRON: [number, number, number] = [0.13, 0.122, 0.112], RED: [number, number, number] = [0.33, 0.045, 0.03], PAPER: [number, number, number] = [0.5, 0.4, 0.26];
type Scene = { group: THREE.Group; marks: Mark[]; /** 0 to 1 while someone is looking. */ show?: (k: number, t: number, dt: number) => void };
/** Something drawn that arrives a stroke at a time: its alpha holds when each part was made. */
function reveal(map: THREE.Texture, w: number, h: number, glow = 0) {
  const k = { value: 0 }, mat = new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide }); mat.userData.rim = 0.2;
  weather(mat, (s) => { s.uniforms.uK = k; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uK;").replace("#include <map_fragment>", `{ vec4 c=texture2D(map,vMapUv); float on=smoothstep(c.a-.03,c.a,uK*1.04); vec3 bare=vec3(.6,.53,.4)*(.72+.45*fbm(vMapUv*7.))*(.94+.06*sin(vMapUv.x*900.)*sin(vMapUv.y*700.)); diffuseColor.rgb=mix(bare,c.rgb*(.85+.25*fbm(vMapUv*19.)),on*step(c.a,.985)); }`).replace("#include <emissivemap_fragment>", glow ? `{ vec4 c=texture2D(map,vMapUv); vec2 e=min(vMapUv,1.-vMapUv); totalEmissiveRadiance+=c.rgb*vec3(1.25,1.,.68)*${glow.toFixed(2)}*uK*smoothstep(.0,.07,min(e.x,e.y))*(.95+.05*sin(uTime*23.)); }` : ""); }, "reveal" + glow);
  const g = new THREE.PlaneGeometry(w, h, 14, 8), p = g.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w, y = p.getY(i) / h; p.setZ(i, -0.07 * (1 - 4 * x * x) * (1 - 4 * y * y) + 0.012 * Math.sin(x * 21 + y * 5)); } g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return { m, k };
}
/** Paints with a clock: each call says when, 0 to 1. */
function timed(w: number, h: number, draw: (c: Ctx, when: (t: number) => void) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!, a = document.createElement("canvas"); a.width = w; a.height = h; const y = a.getContext("2d")!; y.fillStyle = "#fff"; y.fillRect(0, 0, w, h);
  let t = 0; const both = new Proxy(x, { get: (o, k) => { const v = o[k as keyof Ctx] as unknown; return typeof v === "function" ? (...q: unknown[]) => { if (/^(fill|stroke)/.test(k as string)) { const s = `rgb(${t},${t},${t})`; y.fillStyle = s; y.strokeStyle = s; } (y[k as keyof Ctx] as unknown as (...z: unknown[]) => void)(...q); return (v as (...z: unknown[]) => void).apply(o, q); } : v; }, set: (o, k, v) => { (o as unknown as Record<string, unknown>)[k as string] = v; if (k !== "fillStyle" && k !== "strokeStyle") (y as unknown as Record<string, unknown>)[k as string] = v; return true; } }) as Ctx;
  draw(both, (q) => { t = Math.round(q * 250); });
  const I = x.getImageData(0, 0, w, h), A = y.getImageData(0, 0, w, h).data; for (let i = 0; i < A.length; i += 4) I.data[i + 3] = A[i];
  const T = new THREE.DataTexture(new Uint8Array(I.data.buffer), w, h); T.flipY = true; T.colorSpace = THREE.SRGBColorSpace; T.generateMipmaps = true; T.minFilter = THREE.LinearMipmapLinearFilter; T.magFilter = THREE.LinearFilter; T.anisotropy = 4; T.needsUpdate = true; return T;
}

/** Each chest stands in a scene that says what the project is. y is the ground under a point of the scene. */
const SCENES: ((y: (x: number, z: number) => number, au: THREE.Material) => Scene)[] = [
  // Melina, a canvas you talk to: sailcloth laced to a frame, a speaking trumpet turned on it, and shapes that arrive as you watch
  (y, au) => {
    const group = new THREE.Group(), b = new Bits(), brass = new Bits(), X = 1.55, Z = -3.0, g = y(X, Z), ry = 0.2, c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, w: number): [number, number, number] => [X + u * c + w * s, g + v, Z - u * s + w * c], W = 2.3, H = 1.62, L = 1.2;
    for (const e of [-1, 1]) { b.pole(at(e * (W / 2 + 0.16), -0.35, 0.06), at(e * (W / 2 + 0.06), L + H + 0.5, -0.24), 0.055, 0.04, WOOD); b.pole(at(e * (W / 2 + 0.2), -0.35, -1.3), at(e * (W / 2 + 0.04), L + H + 0.2, -0.2), 0.045, 0.035, WOOD); }
    for (const v of [L - 0.12, L + H + 0.12]) b.pole(at(-W / 2 - 0.36, v, -0.02 - (v - L) * 0.1), at(W / 2 + 0.36, v + 0.05, -0.02 - (v - L) * 0.1), 0.042, 0.036, WOOD);
    for (let i = 0; i <= 9; i++) { const u = (i / 9 - 0.5) * (W - 0.1); b.pole(at(u, L + H - 0.03, -0.2), at(u + 0.1, L + H + 0.15, -0.22), 0.008, 0.008, ROPE, 4); b.pole(at(u, L + 0.03, -0.02), at(u + 0.1, L - 0.15, -0.01), 0.008, 0.008, ROPE, 4); }
    const art = timed(768, 540, (x, when) => {
      const ink = "#2a2320", poly = (p: number[][], f: string) => { x.fillStyle = f; x.beginPath(); p.forEach(([a, q], i) => (i ? x.lineTo(a, q) : x.moveTo(a, q))); x.closePath(); x.fill(); x.stroke(); }; x.lineWidth = 7; x.lineJoin = "round"; x.lineCap = "round"; x.strokeStyle = ink;
      when(0.1); x.fillStyle = "#c98b2b"; x.beginPath(); x.arc(166, 150, 78, 0, 7); x.fill(); x.stroke(); when(0.24); x.lineWidth = 26; x.strokeStyle = "#7a2440"; x.beginPath(); x.arc(610, 150, 62, 0, 7); x.stroke();
      x.lineWidth = 7; x.strokeStyle = ink; when(0.38); poly([[384, 150], [488, 205], [384, 260], [280, 205]], "#dcc59a"); when(0.48); poly([[280, 205], [384, 260], [384, 392], [280, 336]], "#a83c26"); when(0.58); poly([[488, 205], [384, 260], [384, 392], [488, 336]], "#6d2418");
      when(0.7); x.fillStyle = "#2f5a58"; x.beginPath(); x.moveTo(120, 420); x.lineTo(196, 288); x.lineTo(272, 420); x.closePath(); x.fill(); x.stroke(); when(0.82); x.lineWidth = 6; x.beginPath(); x.moveTo(214, 178); x.quadraticCurveTo(262, 164, 292, 186); x.moveTo(478, 176); x.quadraticCurveTo(516, 146, 540, 148); x.stroke(); when(0.93); x.lineWidth = 13; x.strokeStyle = "#c98b2b"; x.beginPath(); x.moveTo(540, 398); for (let i = 1; i < 9; i++) x.quadraticCurveTo(540 + i * 17 - 8, 398 + (i % 2 ? -34 : 34), 540 + i * 17, 398); x.stroke();
    }), pic = reveal(art, W, H); pic.m.position.set(...at(0, L + H / 2, -0.11)); pic.m.rotation.set(-0.1, ry, 0, "YXZ"); group.add(pic.m);
    // the trumpet, on a forked stick, its bell to the canvas
    const T: [number, number, number] = [2.0, y(2.0, 0.55), 0.55]; b.pole([T[0], T[1] - 0.3, T[2]], [T[0], T[1] + 1.18, T[2]], 0.035, 0.028, WOOD); for (const e of [-1, 1]) b.pole([T[0], T[1] + 1.12, T[2]], [T[0] + e * 0.09, T[1] + 1.34, T[2] - e * 0.05], 0.022, 0.014, WOOD, 6);
    brass.lathe([[0.034, -0.46], [0.046, -0.45], [0.026, -0.4], [0.03, -0.2], [0.045, 0.02], [0.075, 0.2], [0.13, 0.34], [0.2, 0.42], [0.206, 0.425]], [1, 1, 1], [T[0] - 0.05, T[1] + 1.36, T[2] - 0.06], [Math.PI / 2 - 0.16, Math.PI + 0.5, 0], 20); brass.ring(0.07, 0.01, [1, 1, 1], [T[0] + 0.03, T[1] + 1.26, T[2] + 0.02], [0, 0.5 + Math.PI / 2, 0]);
    // pots of colour, one knocked over
    ([[1.4, 0.75, "#c98b2b"], [1.62, 1.05, "#a83c26"], [1.22, 1.12, "#2f5a58"]] as const).forEach(([x, z, col], i) => { const k = new THREE.Color(col), h = y(x, z); b.lathe([[0.001, 0], [0.09, 0], [0.12, 0.07], [0.112, 0.15], [0.12, 0.165], [0.1, 0.16], [0.098, 0.13]], [0.3, 0.2, 0.13], [x, h - 0.01, z]); b.add(new THREE.CircleGeometry(0.1, 12), [k.r, k.g, k.b], [x, h + 0.125, z], [-Math.PI / 2, 0, 0]); if (i < 2) b.pole([x + 0.03, h + 0.1, z], [x + 0.16, h + 0.36, z - 0.05], 0.009, 0.006, PALE, 5); });
    b.done(group); brass.done(group, au); { const col = new THREE.Color("#a83c26"); return { group, marks: [{ x: 1.75, z: 1.2, w: 0.7, l: 0.5, ry: 0.6, kind: "stain", col: [col.r * 2, col.g * 1.6, col.b * 1.6], a: 0.8 }, ...walk([[1.0, 4.2], [1.8, 2.6], [2.1, 1.2]], 4)], show: (k) => { pic.k.value = 0.3 + 0.7 * k; } }; }
  },
  // Vindex, two hundred thousand orders and the three that decide it: files by the stack, three sheets drawn out and weighted, and the scales
  (y, au) => {
    const group = new THREE.Group(), b = new Bits(), brass = new Bits(), r = rng(21), cloths: [number, number, number][] = [[0.2, 0.045, 0.03], [0.09, 0.075, 0.05], [0.05, 0.085, 0.06], [0.24, 0.15, 0.07]];
    const pile = (x: number, z: number, n: number, ry0: number) => { let h = y(x, z) - 0.02; for (let i = 0; i < n; i++) { const t = 0.055 + 0.075 * r(), w = 0.46 + 0.12 * r(), q: [number, number, number] = [x + (r() - 0.5) * 0.07, h, z + (r() - 0.5) * 0.07], ry = ry0 + (r() - 0.5) * 0.5; if (i % 3 === 2) { b.box(w, t, 0.34, PAPER, [q[0], h + t / 2, q[2]], [0, ry, 0]); b.box(w + 0.01, t + 0.008, 0.035, RED, [q[0], h + t / 2, q[2]], [0, ry, 0]); b.box(0.035, t + 0.008, 0.35, RED, [q[0], h + t / 2, q[2]], [0, ry, 0]); } else b.book(w, t, 0.36, cloths[Math.floor(r() * 4)], q, ry); h += t; } return h; };
    const top = pile(1.75, -0.3, 9, 0.2); pile(2.35, -0.1, 7, 1.2); pile(1.95, 0.42, 5, -0.4); pile(2.75, -0.75, 13, 0.5); pile(1.35, -0.95, 8, 0.1); pile(3.05, 0.35, 3, 0.9); pile(-1.55, -0.55, 6, 0.4);
    for (let i = 0; i < 9; i++) b.scroll(0.55 + 0.2 * r(), 0.032 + 0.018 * r(), [(r() - 0.5) * 1.05, 0.72 + 0.16 * r(), (r() - 0.5) * 0.3], [r() * 0.3, r() * 6, 1.25 + 0.5 * r()], RED); // more of them in the chest
    // a plank desk, low enough to kneel at
    const D: [number, number, number] = [-0.75, y(-0.75, 1.55) + 0.42, 1.55], ry = -0.3, c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, w: number): [number, number, number] => [D[0] + u * c + w * s, D[1] + v, D[2] - u * s + w * c];
    for (const k of [-1, 0, 1]) b.box(1.75, 0.05, 0.27, k ? WOOD : [0.23, 0.145, 0.085], at(k * 0.01, 0, k * 0.28), [0, ry, 0]); for (const e of [-0.68, 0.68]) b.box(0.07, 0.62, 0.74, WOOD, at(e, -0.33, 0), [0, ry, 0]);
    for (let i = 0; i < 3; i++) { const p = new THREE.PlaneGeometry(0.31, 0.43, 4, 5), q = p.getAttribute("position"); for (let j = 0; j < q.count; j++) q.setZ(j, 0.02 * Math.max(0, (Math.abs(q.getX(j)) + Math.abs(q.getY(j)) - 0.24) / 0.13) ** 2); p.computeVertexNormals(); const u = -0.55 + i * 0.42, rr = ry + [0.12, -0.05, 0.16][i]; b.add(p, PAPER, at(u, 0.03, 0.05), [-Math.PI / 2, rr, 0]); for (let k = 0; k < 7; k++) b.box([0.21, 0.23, 0.18, 0.23, 0.2, 0.22, 0.12][k], 0.002, 0.009, k === [2, 4, 3][i] ? RED : [0.12, 0.09, 0.06], at(u, 0.034, -0.09 + k * 0.045), [0, rr, 0]); brass.add(new THREE.CylinderGeometry(0.032, 0.036, 0.024, 12), [1, 1, 1], at(u - 0.09, 0.043, -0.1)); }
    // the scales, a hair out of level
    const S: [number, number, number] = [1.75, top, -0.3], rod = (a: [number, number, number], e: [number, number, number], q: number) => brass.pole(a, e, q, q, [1, 1, 1], 8), hy = S[1] + 0.78; brass.lathe([[0.001, 0], [0.13, 0], [0.13, 0.025], [0.05, 0.05], [0.024, 0.09], [0.018, 0.3], [0.03, 0.34], [0.016, 0.38], [0.016, 0.76], [0.034, 0.8], [0.001, 0.85]], [1, 1, 1], S);
    const yaw = -0.55, arm = (e: number, d: number): [number, number, number] => [S[0] + Math.cos(yaw) * 0.34 * e, hy + d, S[2] - Math.sin(yaw) * 0.34 * e]; rod(arm(-1, 0.03), arm(1, -0.03), 0.011); for (const e of [-1, 1]) { const T = arm(e, -0.03 * e); for (const k of [0, 2.1, 4.2]) rod(T, [T[0] + Math.cos(k) * 0.11, T[1] - 0.34, T[2] + Math.sin(k) * 0.11], 0.0028); brass.lathe([[0.001, -0.045], [0.06, -0.038], [0.105, -0.015], [0.125, 0.006]], [1, 1, 1], [T[0], T[1] - 0.345, T[2]], [0, 0, 0], 18); }
    b.done(group); brass.done(group, au); return { group, marks: [...walk([[-2.4, 4.6], [-1.8, 3.2], [-1.2, 2.3]], 6)] };
  },
  // oldguy, ask and get a short video back: a magic lantern on a crate, throwing chapters onto a sail between two bamboo poles
  (y, au) => {
    const group = new THREE.Group(), b = new Bits(), brass = new Bits(), X = 0.95, Z = -2.65, g = y(X, Z), ry = 0.95, c = Math.cos(ry), s = Math.sin(ry), at = (u: number, v: number, w: number): [number, number, number] => [X + u * c + w * s, g + v, Z - u * s + w * c], W = 2.1, H = 1.28, L = 0.85, BAM: [number, number, number] = [0.42, 0.33, 0.15];
    for (const e of [-1, 1]) { const x = e * (W / 2 + 0.13); b.pole(at(x, -0.4, 0), at(x + e * 0.05, L + H + 0.42, 0), 0.036, 0.028, BAM); for (let i = 0; i < 8; i++) b.ring(0.036, 0.006, [0.3, 0.22, 0.09], at(x + e * 0.006 * i, 0.12 + i * 0.32, 0), [Math.PI / 2, 0, 0]); b.pole(at(x + e * 0.045, L + H + 0.3, 0), at(x + e * 0.75, 0, -0.5), 0.007, 0.007, ROPE, 4); b.pole(at(x + e * 0.75, -0.12, -0.52), at(x + e * 0.79, 0.16, -0.5), 0.02, 0.015, WOOD, 5); }
    b.pole(at(-W / 2 - 0.22, L + H + 0.04, 0), at(W / 2 + 0.22, L + H + 0.04, 0), 0.02, 0.018, BAM, 6);
    // three frames of one short answer: the file, the way through it, the end of it
    const film = canvasTexture(640, 384, (x) => { const v = x.createRadialGradient(320, 192, 60, 320, 192, 400); v.addColorStop(0, "#d9c79a"); v.addColorStop(1, "#7c6235"); x.fillStyle = v; x.fillRect(0, 0, 640, 384); x.strokeStyle = x.fillStyle = "#24170c"; x.lineWidth = 6; x.lineCap = "round"; x.strokeRect(54, 60, 210, 226); [130, 90, 150, 60, 120, 100].forEach((w, i) => { x.globalAlpha = i === 2 ? 1 : 0.6; x.fillStyle = i === 2 ? "#8c2a12" : "#24170c"; x.fillRect(80 + (i % 3) * 14, 90 + i * 32, w, 10); }); x.globalAlpha = 1; x.beginPath(); x.moveTo(288, 162); x.bezierCurveTo(340, 120, 350, 220, 402, 176); x.stroke(); x.beginPath(); x.moveTo(418, 164); x.lineTo(390, 162); x.lineTo(402, 190); x.fill(); x.beginPath(); x.arc(506, 172, 70, 0, 7); x.stroke(); x.beginPath(); x.moveTo(484, 134); x.lineTo(546, 172); x.lineTo(484, 210); x.closePath(); x.fill(); x.fillRect(54, 326, 532, 5); x.fillStyle = "#8c2a12"; x.fillRect(54, 322, 214, 13); x.beginPath(); x.arc(268, 328, 13, 0, 7); x.fill(); });
    const pic = reveal(film, W, H, 0.85); pic.m.position.set(...at(0, L + H / 2, 0.01)); pic.m.rotation.set(0, ry, 0); group.add(pic.m); pic.k.value = 0.45;
    // the lantern: a tin box with a chimney and a brass snout
    const P: [number, number, number] = [1.75, 0, -0.1], gy = y(P[0], P[2]), yaw = Math.atan2(X - P[0], Z - P[2]), f = [Math.sin(yaw), Math.cos(yaw)], q = (u: number, v: number, w: number): [number, number, number] => [P[0] + f[1] * u + f[0] * w, gy + v, P[2] - f[0] * u + f[1] * w];
    for (let i = 0; i < 4; i++) b.box(0.62, 0.15, 0.78, [0.25 + 0.05 * (i % 2), 0.17 + 0.03 * (i % 2), 0.1], q(0, 0.06 + i * 0.158, 0), [0, yaw, 0]); for (const u of [-0.29, 0.29]) for (const w of [-0.36, 0.36]) b.box(0.07, 0.66, 0.07, WOOD, q(u * 1.04, 0.3, w * 1.04), [0, yaw, 0]);
    b.box(0.3, 0.34, 0.4, IRON, q(0, 0.82, -0.04), [0, yaw, 0]); b.box(0.34, 0.025, 0.44, IRON, q(0, 1.0, -0.04), [0, yaw, 0]); b.lathe([[0.06, 0], [0.06, 0.2], [0.095, 0.21], [0.095, 0.24], [0.03, 0.3], [0.001, 0.3]], IRON, q(0, 1.0, -0.08)); b.lathe([[0.001, 0], [0.012, 0], [0.012, 0.1], [0.001, 0.1]], WOOD, q(0.2, 0.86, -0.1), [0, yaw, 0]);
    brass.lathe([[0.1, 0], [0.1, 0.05], [0.066, 0.06], [0.066, 0.2], [0.08, 0.21], [0.08, 0.25], [0.06, 0.25]], [1, 1, 1], q(0, 0.84, 0.15), [Math.PI / 2, yaw, 0], 18); brass.pole(q(0.17, 0.86, -0.1), q(0.27, 0.86, -0.1), 0.01, 0.01, [1, 1, 1], 6); brass.pole(q(0.27, 0.86, -0.1), q(0.27, 0.97, -0.04), 0.01, 0.01, [1, 1, 1], 6);
    // reels, one on the crate and the rest in the chest, and a stool for whoever asked
    const reel = (p: [number, number, number], rot: [number, number, number]) => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, "YXZ")); for (const e of [-0.035, 0.035]) { const o = new THREE.Vector3(0, 0, e).applyMatrix4(m); brass.ring(0.2, 0.013, [1, 1, 1], [p[0] + o.x, p[1] + o.y, p[2] + o.z], rot); for (let k = 0; k < 3; k++) { const d = new THREE.Vector3(Math.cos(k * 1.047) * 0.2, Math.sin(k * 1.047) * 0.2, e).applyMatrix4(m), a: [number, number, number] = [p[0] + d.x, p[1] + d.y, p[2] + d.z], n: [number, number, number] = [p[0] + 2 * o.x - d.x, p[1] + 2 * o.y - d.y, p[2] + 2 * o.z - d.z]; brass.pole(a, n, 0.011, 0.011, [1, 1, 1], 5); } } const z = new THREE.CylinderGeometry(0.155, 0.155, 0.06, 20); z.rotateX(Math.PI / 2); b.add(z, [0.02, 0.016, 0.014], p, rot); };
    reel(q(-0.17, 0.84, -0.25), [0.25, yaw + 1.1, 0]); reel([-0.32, 0.86, 0.02], [-0.5, 0.35, 0]); reel([0.1, 0.84, 0.1], [-1.1, 0.2, 0.2]); reel([0.42, 0.87, -0.05], [-0.4, -0.5, 0]);
    const K: [number, number, number] = [2.65, y(2.65, -0.75), -0.75]; b.lathe([[0.001, 0.46], [0.17, 0.46], [0.18, 0.44], [0.17, 0.41], [0.001, 0.41]], WOOD, K); for (let i = 0; i < 3; i++) b.pole([K[0] + Math.cos(i * 2.1) * 0.09, K[1] + 0.42, K[2] + Math.sin(i * 2.1) * 0.09], [K[0] + Math.cos(i * 2.1) * 0.2, K[1] - 0.05, K[2] + Math.sin(i * 2.1) * 0.2], 0.022, 0.017, WOOD, 6);
    b.done(group); brass.done(group, au); return { group, marks: [...walk([[4.4, 2.6], [3.5, 0.9], [2.9, -0.2]], 8)], show: (k) => { pic.k.value = 0.4 + 0.6 * k; } };
  },
  // TVA, your own rules, enforced on the change: the rules cut in stone, and a gate that crates must pass
  (y, au) => {
    const group = new THREE.Group(), b = new Bits(), brass = new Bits();
    // the stone
    const slab = new THREE.Group(), h = 2.15, w = 1.25, shape = new THREE.Shape(); shape.moveTo(-w / 2, -0.5); shape.lineTo(w / 2, -0.5); shape.lineTo(w / 2 - 0.02, h - 0.62); shape.lineTo(w / 2 - 0.13, h - 0.5); shape.lineTo(w / 2 - 0.17, h - 0.24); shape.lineTo(0.12, h - 0.04); shape.lineTo(-w / 2 + 0.2, h); shape.lineTo(-w / 2 + 0.03, h - 0.09); shape.lineTo(-w / 2 - 0.02, 0.6); shape.lineTo(-w / 2, -0.5);
    const cutTex = canvasTexture(512, 1024, (x) => { x.fillStyle = "#5d5c57"; x.fillRect(0, 0, 512, 1024); const r = rng(9); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() < 0.5 ? "38,37,33" : "128,124,112"},${r() * 0.12})`; x.beginPath(); x.arc(r() * 512, r() * 1024, 2 + r() * 26, 0, 7); x.fill(); } const line = (a: number, y0: number, l: number, col: string) => { x.fillStyle = "rgba(170,165,150,.5)"; x.fillRect(a + 3, y0 + 4, l, 15); x.fillStyle = col; x.fillRect(a, y0, l, 14); }; [330, 262, 300, 208, 318, 246, 286].forEach((l, i) => { const y0 = 322 + i * 74; line(112, y0, l * 0.9, i === 3 ? "#a8301a" : "#1c1a17"); x.strokeStyle = i === 3 ? "#a8301a" : "#c79a3a"; x.lineWidth = 9; x.beginPath(); if (i === 3) { x.moveTo(60, y0 - 8); x.lineTo(84, y0 + 20); x.moveTo(84, y0 - 8); x.lineTo(60, y0 + 20); } else { x.moveTo(56, y0 + 6); x.lineTo(68, y0 + 18); x.lineTo(88, y0 - 10); } x.stroke(); }); x.strokeStyle = "#1c1a17"; x.lineWidth = 12; x.beginPath(); x.arc(256, 186, 62, 0, 7); x.moveTo(256, 124); x.lineTo(256, 248); x.moveTo(194, 186); x.lineTo(318, 186); x.stroke(); });
    const stone = new THREE.MeshStandardMaterial({ map: cutTex, roughness: 0.95 }); stone.userData.grain = 0.03; stone.userData.rim = 0.3; weather(stone); const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 12 }), uv = sg.getAttribute("uv"), ps = sg.getAttribute("position"); for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / (w + 0.1) + 0.5, ps.getY(i) / (h + 0.3)); const sm = new THREE.Mesh(sg, stone); sm.castShadow = sm.receiveShadow = true; slab.add(sm); slab.position.set(1.75, y(1.75, -1.35), -1.35); slab.rotation.set(-0.12, -0.2, 0.045, "YXZ"); group.add(slab);
    // a gate across a plank path: the bar is down
    for (let i = 0; i < 9; i++) { const x = 0.95 + i * 0.42; b.box(0.4, 0.045, 1.0, i % 2 ? PALE : [0.35, 0.25, 0.15], [x, y(x, 1.35) + 0.012, 1.35], [0, (i * 37 % 7 - 3) * 0.018, (i % 3 - 1) * 0.02]); }
    const g = y(2.3, 0.7), g2 = y(2.3, 2.0); b.box(0.15, 1.75, 0.15, WOOD, [2.3, g + 0.55, 0.7]); b.box(0.13, 1.5, 0.13, WOOD, [2.3, g2 + 0.42, 2.0]); b.box(0.2, 0.05, 0.2, WOOD, [2.3, g + 1.45, 0.7]);
    for (let i = 0; i < 7; i++) b.pole([2.4, g + 1.06, 0.36 + i * 0.27], [2.4, g + 1.06 + 0.004, 0.36 + (i + 1) * 0.27], 0.042 - i * 0.002, 0.04 - i * 0.002, i % 2 ? [0.62, 0.55, 0.42] : RED, 9); b.box(0.2, 0.22, 0.24, IRON, [2.4, g + 1.02, 0.28]); brass.lathe([[0.001, 0.17], [0.03, 0.165], [0.05, 0.12], [0.065, 0.04], [0.09, 0.0], [0.08, 0.0]], [1, 1, 1], [2.3, g + 1.16, 0.93], [0, 0, 0], 16);
    // one passed and sealed, one waiting, one sent back
    const crate = (x: number, z: number, k: number, ry: number, tip: number) => { const gy = y(x, z) + (tip ? 0.0 : 0.05), T = new THREE.Matrix4().compose(new THREE.Vector3(x, gy, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, tip, "YXZ")), new THREE.Vector3(1, 1, 1)), put = (o: THREE.BufferGeometry, col: [number, number, number], p: [number, number, number], rot: [number, number, number] = [0, 0, 0], into = b) => { o.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, "YXZ")).setPosition(...p)); o.applyMatrix4(T); into.add(o, col); }; const L = k * 1.35;
      for (let i = 0; i < 4; i++) for (const e of [-1, 1]) { const c: [number, number, number] = i % 2 ? [0.25, 0.165, 0.095] : [0.205, 0.135, 0.078]; put(new THREE.BoxGeometry(L, k * 0.235, 0.025), c, [0, k * (0.125 + i * 0.25), (e * k) / 2]); put(new THREE.BoxGeometry(0.025, k * 0.235, k), c, [(e * L) / 2, k * (0.125 + i * 0.25), 0]); } for (let i = 0; i < 4; i++) put(new THREE.BoxGeometry(L + 0.02, 0.025, k * 0.235), [0.235, 0.155, 0.09], [0, k + 0.01, (i - 1.5) * k * 0.25]); for (const e of [-1, 1]) for (const d of [-1, 1]) put(new THREE.BoxGeometry(0.08, k, 0.03), WOOD, [e * (L / 2 - 0.05), k / 2, d * (k / 2 + 0.02)]); return put; };
    crate(3.1, 1.35, 0.54, 0.05, 0); const ok = crate(1.5, 1.38, 0.52, -0.08, 0); ok(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 18), [1, 1, 1], [0, 0.28, 0.29], [Math.PI / 2, 0, 0], brass); const no = crate(3.35, -0.35, 0.52, 0.3, 0.42); for (const e of [-1, 1]) no(new THREE.BoxGeometry(0.62, 0.075, 0.012), RED, [0, 0.26, 0.279], [0, 0, e * 0.62]);
    b.done(group); brass.done(group, au); return { group, marks: [{ x: 3.2, z: 0.5, w: 0.7, l: 1.3, ry: -0.6, kind: "rut", a: 0.8 }, ...walk([[1.0, 4.6], [1.7, 3.2], [2.1, 2.3]], 12)] };
  },
];

/** A cobble. */
function lump(r: number, seed: number) { const g = new THREE.SphereGeometry(r, 8, 6), p = g.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 0.9 + 0.16 * Math.sin(x * 3 + seed) * Math.cos(z * 4 + seed * 2); p.setXYZ(i, x * r * k * 1.2, y * r * k * 0.72, z * r * k); } g.computeVertexNormals(); return g; }
/** Coins heaped in a box, and a few that got away. */
function coins(au: THREE.Material, seed: number) {
  const r = rng(seed), n = 170, im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.034, 0.034, 0.0075, 9), au, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) { const out = i > 150, x = (r() * 2 - 1) * 0.37, z = (r() * 2 - 1) * 0.185, mound = 0.1 * (1 - (x / 0.4) ** 2) * (1 - (z / 0.2) ** 2);
    const p = out ? new THREE.Vector3((r() * 2 - 1) * 0.6, 0.006 + r() * 0.008, 0.3 + r() ** 2 * 0.55) : new THREE.Vector3(x, 0.325 + mound + r() * 0.012, z); im.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set((r() - 0.5) * (out ? 0.35 : 1.3), r() * 6, (r() - 0.5) * (out ? 0.35 : 1.3))), new THREE.Vector3(1, 1, 1))); }
  im.receiveShadow = true; return im;
}

export async function lagoon(land: Land): Promise<Isle> {
  const s = new Site("lagoon", land, 5), { group: g } = s;
  // where each chest stands, following the inside of the beach
  const spots = [-0.86, -0.3, 0.26, 0.82].map((a) => { let r = 50; while (r < 125 && s.y(Math.sin(a) * r, -Math.cos(a) * r) < 0.5) r += 0.5; r += 8; return { a, x: Math.sin(a) * r, z: -Math.cos(a) * r }; });
  const nearChest = (x: number, z: number, r: number) => spots.some((c) => { const f = (x - c.x) * -Math.sin(c.a) + (z - c.z) * Math.cos(c.a), d = Math.hypot(x - c.x, z - c.z), up = (x - c.x) * -0.961 + (z - c.z) * 0.276, off = Math.abs((x - c.x) * 0.276 + (z - c.z) * 0.961); return d < r || (r >= 8 && up > 0 && up < 17 && off < 7) || (f > 0 && d < 24 && Math.abs((x - c.x) * Math.cos(c.a) + (z - c.z) * Math.sin(c.a)) < 6); });
  const B: [number, number, number, number] = [-190, -200, 190, 110];
  const rock = await cliffs(s, TOWERS), free = (x: number, z: number, r = 3) => TOWERS.every((t) => Math.hypot(x - t.x, z - t.z) > t.r * 1.12 + r);
  const cove = (x: number, z: number) => Math.hypot(x, z) < 118 && z < 60; // the side you see from the water
  const out = (p: Spot, j = 0.5) => ({ ...p, ry: Math.atan2(p.z, -p.x) + (s.rnd() - 0.5) * j }); // leaning towards the light on the water
  const palms: Spot[] = s.scatter(64, B, (x, z, h, k) => h > 2.1 && h < 14 && k < 0.6 && free(x, z, 1) && !nearChest(x, z, 7), [0.8, 1.3], 6, 0.05, 0.1);
  const beachPalms: Spot[] = s.scatter(30, B, (x, z, h, k) => h > 1.4 && h < 3 && k < 0.3 && cove(x, z) && free(x, z, 1) && !nearChest(x, z, 6), [0.85, 1.2], 8, 0.05, 0.12).map((p) => out(p, 1.2));
  // the ring of rock is a wall: what grows on the far side of it is only seen from over it
  const seen = (x: number, z: number) => { const d = Math.hypot(x, z), a = Math.atan2(x, -z); return !TOWERS.some((t) => t.r > 15 && Math.hypot(t.x, t.z) < d - t.r * 0.8 && Math.abs(Math.atan2(Math.sin(a - Math.atan2(t.x, -t.z)), Math.cos(a - Math.atan2(t.x, -t.z)))) < Math.asin(Math.min(1, (t.r * 0.72) / Math.hypot(t.x, t.z)))); };
  boulders(g, [...s.scatter(40, B, (x, z, h, k) => h > -1.6 && h < 5 && k < 0.5 && cove(x, z) && !free(x, z, 9) && !nearChest(x, z, 5), [0.7, 3.2], 2.6, 0.3, 0.8), ...s.scatter(34, B, (x, z, h, k) => h > -2 && h < 3 && k < 0.38 && cove(x, z) && !nearChest(x, z, 4), [0.3, 1.1], 4, 0.3, 0.9)], rock.stone, 3);
  const flagArt = await mascot();
  await document.fonts?.load(`400 100px ${flagFont()}`).catch(() => undefined);
  const wreck = (await model("dutch_ship_large_01")).clone(true);
  wreck.position.set(-52, 0.9, 6); wreck.rotation.set(0.36, 0.65, 0.09, "YXZ"); g.add(wreck);
  wreck.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const c = (m.material as THREE.MeshStandardMaterial).clone(); c.userData = { ...c.userData, wet: 0 }; m.material = weather(c); if (/rigging/.test(m.name)) { m.layers.set(0); m.castShadow = false; } }); // light off the water, but not a net of fire on black timber
  const tall = (l: Spot[]) => l.map((p, i) => ({ ...p, sy: 0.74 + 0.62 * ((i * 0.618) % 1), rx: (p.rx ?? 0) + 0.12 * Math.sin(i * 2.4), rz: (p.rz ?? 0) + 0.12 * Math.sin(i * 3.7) })); // no two the same height or lean
  const wood = tall(s.scatter(330, B, (x, z, h, k) => h > 3 && k < 1.5 && free(x, z) && !nearChest(x, z, 11), [0.75, 1.4], 4.4, 0.75, 0.1).filter((p) => seen(p.x, p.z))); // only its front rows throw a shadow anyone sees
  await Promise.all([
    plant(g, "palm", palms, { split: true, sway: 1, lod: "palm_far", reflect: false }), plant(g, "palm", beachPalms, { split: true, sway: 1.2, lod: "palm_far", near: 22 }),
    // the forest behind, and what clings to the rock
    ...[true, false].map((front) => plant(g, "grove", wood.filter((p, i) => p.y < 5.2 === front && (front || i % 3 > 0)), { split: true, sway: 0.3, cut: 1500, from: [34, 80], reflect: false, shadow: front ? "leaves" : false, pick: front ? ["fig_0", "fig_1", "acacia_0", "almond_1"] : ["fig_0", "fig_1", "acacia_0"] })),
    plant(g, "tree", tall(s.scatter(90, B, (x, z, h, k) => h > 3 && k < 1.5 && free(x, z) && !nearChest(x, z, 11), [0.7, 1.3], 6, 0.55, 0.12).filter((p) => seen(p.x, p.z))), { split: true, sway: 0.35, cut: 1500, from: [34, 80], reflect: false, shadow: "leaves" }),
    plant(g, "grove", tall(rooted(choose(rock.tops, 96, 5.5, 71), [0.5, 1.15], 72, 0.9)), { split: true, sway: 0.3, cut: 1500, from: [34, 80], reflect: false, shadow: "leaves", pick: ["fig_1", "scrub_0", "scrub_1", "fig_0", "fig_1", "almond_1"] }),
    plant(g, "grove", rooted(choose(rock.tops, 190, 2.6, 73, (l) => l.y > 13), [0.8, 1.9], 74, 0.42), { split: true, sway: 0.25, cut: 1500, from: [34, 80], reflect: false, shadow: false, pick: ["scrub_0", "scrub_1"] }),
    plant(g, "grove", choose(rock.lips, 170, 4.4, 75, (l) => l.z < 100).map((l, i) => { const k = 0.7 + (i % 5) * 0.16; return { x: l.x + l.nx * 0.5, y: l.y + 0.2 - (i % 2 ? 6.4 : 10.3) * k, z: l.z + l.nz * 0.5, ry: Math.atan2(l.nx, l.nz), s: k }; }), { split: true, sway: 0.12, cut: 1500, reflect: false, shadow: false, pick: ["vine_0", "vine_1"] }),
    // the edge of the beach: almonds reaching out over it, scrub creeping down the sand
    plant(g, "grove", s.scatter(26, B, (x, z, h, k) => h > 1.5 && h < 3.6 && k < 0.35 && cove(x, z) && free(x, z, 0) && !nearChest(x, z, 8), [0.9, 1.35], 9, 0.75, 0.08).map((p) => out(p, 0.8)), { split: true, sway: 0.4, cut: 1500, from: [34, 80], pick: ["almond_0"] }),
    plant(g, "grove", s.scatter(230, B, (x, z, h, k) => h > 1.7 && h < 6 && k < 0.8 && cove(x, z) && !nearChest(x, z, 5.5), [0.5, 1.5], 1.5, 0.2, 0.2), { split: true, sway: 0.25, cut: 400, reflect: false, pick: ["scrub_0", "scrub_1", "scrub_0"] }),
    plant(g, "anthurium_botany_01", s.scatter(90, B, (x, z, h, k) => h > 1.8 && h < 8 && k < 0.6 && cove(x, z) && !nearChest(x, z, 3.4), [1.6, 3.1], 1.6), { split: true, sway: 0.5, cut: 34, shadow: false, reflect: false }),
    plant(g, "fern_02", s.scatter(170, B, (x, z, h, k) => h > 1.8 && h < 14 && k < 0.9 && cove(x, z) && !nearChest(x, z, 3), [1.5, 3.2], 1.3), { split: true, sway: 0.4, cut: 34, shadow: false, reflect: false }),
    plant(g, "dead_tree_trunk_02", [s.on(-9.5, -69, { ry: 0.25, s: 1.2, sink: 0.34 }), s.on(43, -64, { ry: 2.2, s: 1, sink: 0.3 }), s.on(-68, -33, { ry: 1.9, s: 1.3, sink: 0.34 })], { reflect: false, cut: 90 }),
  ]);
  // each chest: a flag, a scene, and gold that is really a light
  const chest = await model("treasure_chest"), au = gold(), props = new Bits(), prints: Mark[] = [], lids: { hinge: THREE.Group; light: Flame; glow: THREE.Sprite; open: number; scene: Scene; near: THREE.Mesh[]; at: THREE.Vector3 }[] = [], items: Shot[] = [];
  const rest = () => new Promise((r) => setTimeout(r)); // a scene a turn, so nobody's frame waits for them
  for (const [i, c] of spots.entries()) {
    await rest(); const root = new THREE.Group(), out = -c.a, ground = (x: number, z: number) => land.drawn("lagoon", x, z); // +z of the root looks back at the water
    root.position.set(c.x, ground(c.x, c.z) - 0.09, c.z); root.rotation.y = out; g.add(root); root.updateMatrixWorld(true);
    const w = (x: number, z: number) => { const v = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), out); return [c.x + v.x, c.z + v.z] as const; }, y = (x: number, z: number) => ground(...w(x, z)) - root.position.y;
    const box = chest.clone(true), hinge = new THREE.Group(), K = 1.75; box.scale.setScalar(K); box.rotation.set(0.02, 0.16 * (i % 2 ? 1 : -1), 0.03 * (i - 1.5)); root.add(box);
    const lid = box.getObjectByName("treasure_chest_lid")!; hinge.position.set(0, 0.42, -0.26); box.add(hinge); hinge.attach(lid); box.add(coins(au, 40 + i));
    const light = new Flame(0xffb347, 0, 7, 1.7); light.position.set(0, 1.0, 0.15); root.add(light); const glow = halo(0xffa63d, 2.6, 1.2); glow.position.set(0, 0.9, 0); root.add(glow);
    const scene = SCENES[i](y, au); root.add(scene.group); const near: THREE.Mesh[] = []; for (const q of [box, scene.group]) q.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.layers.set(0); if (m.castShadow) near.push(m); } });
    // the pole is a spar with its bark off, a block at the head, and stones to hold it
    const lean = 0.035 * (i % 2 ? 1 : -1), P = w(-2.1, -1.7), py = ground(...P), V3 = (h: number): [number, number, number] => [P[0] - Math.sin(lean) * h * Math.cos(out), py + h, P[1] + Math.sin(lean) * h * Math.sin(out)];
    props.pole(V3(-0.5), V3(6.9), 0.085, 0.05, [0.23, 0.16, 0.1], 9); props.box(0.13, 0.2, 0.1, [0.1, 0.065, 0.04], V3(6.72), [0, out, 0]); for (let k = 0; k < 9; k++) props.ring(0.078, 0.011, ROPE, V3(3.2 + (k > 4 ? 2.9 : 0) + k * 0.022), [Math.PI / 2, 0, 0]); for (let k = 0; k < 6; k++) props.add(lump(0.15 + 0.05 * (k % 3), i * 9 + k), [0.2, 0.18, 0.15], [P[0] + Math.cos(k * 1.05) * 0.24, py + 0.03, P[1] + Math.sin(k * 1.05) * 0.24]);
    const tex = canvasTexture(1024, 680, (x) => { x.fillStyle = FLAGS[i].bg; x.fillRect(0, 0, 1024, 680); FLAGS[i].draw(x, flagArt); }), fl = banner(tex, 4.5, 3, i + 1); root.add(fl);
    prints.push(...scene.marks.map((m) => { const [x, z] = w(m.x, m.z); return { ...m, x, z, ry: (m.ry ?? 0) + out }; }));
    // hauled up from the water: two grooves, and the feet of whoever pulled
    for (const e of [-0.5, 0.5]) for (let d = 1.1; d < 7.4; d += 1.2) { const [x, z] = w(e + 0.25 * Math.sin(d * 0.35), d); prints.push({ x, z, w: 0.34, l: 1.22, ry: out + 0.06 * Math.cos(d * 0.35), kind: "rut", a: 0.95 - d * 0.07 }); }
    prints.push(...walk([[0.2, 8], [-0.3, 5], [0.1, 2.4], [0.5, 1.4]], i + 30).map((m) => { const [x, z] = w(m.x, m.z); return { ...m, x, z, ry: (m.ry ?? 0) + out }; }));
    lids.push({ hinge, light, glow, open: 0, scene, near, at: new THREE.Vector3(c.x + g.position.x, 0, c.z + g.position.z) });
    // four chests, four set-ups: no two seen from the same side
    const V = [{ e: [3.2, 7.6, 1.5], l: [-1.0, 0, 2.35], fov: 47, turn: 0 }, { e: [-4.6, 5.6, 1.25], l: [0.1, 0, 2.6], fov: 47, turn: -0.5 }, { e: [5.8, 4.2, 1.45], l: [-0.5, -0.45, 2.45], fov: 48, turn: 0.75 }, { e: [-3.0, 7.6, 1.7], l: [0.85, 0, 2.55], fov: 46, turn: -0.25 }][i];
    const eye = w(V.e[0], V.e[1]), look = w(V.l[0], V.l[1]), y0 = s.y(c.x, c.z); fl.rotation.y = V.turn; fl.position.set(-2.1 + 2.3 * Math.cos(V.turn), 5.05, -1.7 - 2.3 * Math.sin(V.turn));
    items.push({ p: [eye[0], Math.max(s.y(eye[0], eye[1]), 0) + V.e[2], eye[1]], l: [look[0], y0 + V.l[2], look[1]], fov: V.fov, dof: 0.3, shut: true });
  }
  await rest();
  props.done(g, undefined, true);
  // what the last high tide left: weed and broken shell along one line, all round the cove
  for (let a = -1.35, k = 0; a < 1.3; a += 0.0215, k++) { let r = 50; while (r < 125 && s.y(Math.sin(a) * r, -Math.cos(a) * r) < 0.93 + 0.17 * Math.sin(a * 23) + 0.08 * Math.sin(a * 61)) r += 0.4; if (r > 124) continue; const q = s.rnd(), x = Math.sin(a) * r, z = -Math.cos(a) * r; prints.push({ x, z, w: 1.5 + q, l: 0.55 + 0.5 * q, ry: -a + (q - 0.5) * 0.5, kind: "weed", col: [0.3, 0.24, 0.15], a: 0.55 + 0.45 * s.rnd() }); if (k % 2) prints.push({ x: x * (1 + 0.03 * (q - 0.3)), z: z * (1 + 0.03 * (q - 0.3)), w: 1.3, l: 1.3, ry: q * 6, kind: "shell", col: [1.5, 1.45, 1.35], a: 0.8 }); }
  prints.push(...walk([[-46, -30], [-50.5, -38], [-53, -46], [-54.7, -50.2]], 17));
  await rest(); g.add(marks((x, z) => land.drawn("lagoon", x, z), prints)); await rest();
  { const x = -54.8, z = -50.6, sand = (x: number, z: number) => land.drawn("lagoon", x, z); await captain("stand", x, sand(x, z) - 0.004, z, -1.75, g, sand); } // past the first chest, looking up at the wall
  return {
    id: "lagoon", group: g, items, arrive: { p: [24, 5.4, 70], l: [-9, 13.5, -60], fov: 48, shut: true }, moor: { x: 72, z: 44, heading: -0.62 },
    update(t, dt, item, cam) {
      lids.forEach((l, i) => { const o = (l.open = damp(l.open, item === i ? 1 : 0, 1.7, dt)); l.hinge.rotation.x = -1.72 - 0.16 * o; l.light.intensity = 3 + 11 * o; l.glow.material.opacity = 0.04 + 0.16 * o; l.scene.show?.(o, t, dt); const on = item === i || !cam || Math.hypot(l.at.x - cam.x, l.at.z - cam.z) < 112; if (l.near[0].castShadow !== on) for (const m of l.near) m.castShadow = on; }); // from the water their shadows are a few pixels; they are on before the camera sets off
    },
  };
}
