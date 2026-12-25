import * as THREE from "three";
import { model, texture } from "../assets";
import { captain } from "../crew";
import { plant, type Spot } from "../kit";
import type { Land } from "../land";
import { lerp, rng, weather } from "../shared";
import { canvasTexture, cloth, lamp, Site, type Isle, type Shot } from "./common";

/** The hull on the slip. s runs from the stern (-1) to the bow (1), u from the keel (0) to the rail (1). */
const L = 15.5, B = 4.3, V = THREE.Vector3;
const hull = (s: number, u: number, side: number, out = 0) => {
  const a = Math.abs(s), full = Math.pow(Math.max(0, 1 - Math.pow(a, s > 0 ? 2.5 : 4.2)), s > 0 ? 0.75 : 0.6), y0 = 0.5 * Math.pow(a, 3), H = 5.6 + 1.5 * Math.pow(a, 2.4) + (s < -0.5 ? (-s - 0.5) * 2.2 : 0);
  const w = B * full * Math.pow(Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.5), 0.55 + 0.75 * a) * (1 - 0.13 * Math.max(0, u - 0.62) / 0.38) + 0.1;
  return new V(side * (w + out), y0 + u * H, s * L + (s > 0 ? u * u * 1.9 * s * s : -u * 0.6 * a));
};
/** A square timber bent along a line. */
function timber(pts: THREE.Vector3[], w: number, h: number, up: (i: number) => THREE.Vector3) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], off = (Math.sin(pts[0].x * 12.9 + pts[0].y * 78.2 + pts[0].z * 37.7) * 43758.5) % 1; let run = 0;
  pts.forEach((p, i) => {
    const d = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), n = up(i).clone().addScaledVector(d, -up(i).dot(d)).normalize(), b = d.clone().cross(n); if (i) run += p.distanceTo(pts[i - 1]);
    for (const [x, y] of [[-1, -1], [1, -1], [1, -1], [1, 1], [1, 1], [-1, 1], [-1, 1], [-1, -1]]) { const q = p.clone().addScaledVector(b, (x * w) / 2).addScaledVector(n, (y * h) / 2); pos.push(q.x, q.y, q.z); }
    for (let k = 0; k < 4; k++) uv.push(off + k * 0.13, run * 0.22 + off * 3, off + k * 0.13 + 0.11, run * 0.22 + off * 3);
    if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 8 + k * 2, c = i * 8 + k * 2; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  });
  const e = (pts.length - 1) * 8; idx.push(0, 4, 2, 0, 6, 4, e, e + 2, e + 4, e, e + 4, e + 6);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const merge = (gs: THREE.BufferGeometry[]) => { const o = new THREE.BufferGeometry(), idx: number[] = []; let b = 0; for (const g of gs) { for (const i of g.index!.array) idx.push(i + b); b += g.getAttribute("position").count; } for (const k of ["position", "normal", "uv"]) { const n = gs[0].getAttribute(k).itemSize, a = new Float32Array(b * n); let q = 0; for (const g of gs) { a.set(g.getAttribute(k).array as Float32Array, q); q += g.getAttribute(k).array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, n)); } o.setIndex(idx); return o; };

/** The drawings on the table: the same ship as a sheet of lines, and as a screen. */
const drawing = () => canvasTexture(1400, 900, (c) => {
  c.fillStyle = "#e4d8b8"; c.fillRect(0, 0, 1400, 900); for (let i = 0; i < 50; i++) { c.fillStyle = `rgba(96,64,24,${Math.random() * 0.05})`; c.beginPath(); c.arc(Math.random() * 1400, Math.random() * 900, 20 + Math.random() * 110, 0, 7); c.fill(); }
  c.strokeStyle = "rgba(60,48,34,.16)"; c.lineWidth = 1; for (let x = 0; x < 1400; x += 35) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 900); c.stroke(); } for (let y = 0; y < 900; y += 35) { c.beginPath(); c.moveTo(0, y); c.lineTo(1400, y); c.stroke(); }
  c.strokeStyle = "#3a2a1a"; c.lineCap = "round"; c.lineJoin = "round";
  for (let k = 0; k <= 7; k++) { c.lineWidth = k === 7 ? 4 : 1.6; c.beginPath(); for (let i = 0; i <= 60; i++) { const p = hull(i / 30 - 1, k / 7, 1), x = 360 + p.z * 17, y = 400 - p.y * 22; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
  for (let i = 0; i <= 14; i++) { c.lineWidth = 1.4; c.beginPath(); for (let k = 0; k <= 12; k++) { const p = hull(i / 7 - 1, k / 12, 1), x = 360 + p.z * 17, y = 400 - p.y * 22; if (k) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
  for (let i = 0; i <= 8; i++) { c.lineWidth = 1.8; for (const s of [-1, 1]) { c.beginPath(); for (let k = 0; k <= 16; k++) { const p = hull(i / 8 - (s < 0 ? 1 : 0), k / 16, s), x = 360 + p.x * 24, y = 790 - p.y * 26; if (k) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); } }
  // and beside it, an interface, drawn with the same care
  c.lineWidth = 4; c.strokeRect(790, 110, 530, 340); c.lineWidth = 2; c.beginPath(); c.moveTo(790, 150); c.lineTo(1320, 150); c.moveTo(920, 150); c.lineTo(920, 450); c.stroke(); for (let i = 0; i < 5; i++) { c.fillStyle = `rgba(58,42,26,${i ? 0.25 : 0.8})`; c.fillRect(812, 176 + i * 30, 70 - i * 6, 9); }
  c.fillStyle = "rgba(58,42,26,.85)"; c.fillRect(948, 184, 220, 20); c.fillStyle = "rgba(58,42,26,.3)"; for (let i = 0; i < 4; i++) c.fillRect(948, 228 + i * 22, 330 - i * 48, 7); c.strokeRect(948, 340, 110, 38); c.fillStyle = "#8f2f1c"; c.beginPath(); c.arc(1268, 359, 15, 0, 7); c.fill();
  c.strokeStyle = "#8f2f1c"; c.lineWidth = 2; c.beginPath(); c.moveTo(948, 478); c.lineTo(1058, 478); c.moveTo(948, 470); c.lineTo(948, 486); c.moveTo(1058, 470); c.lineTo(1058, 486); c.moveTo(1340, 340); c.lineTo(1340, 378); c.stroke(); c.fillStyle = "#8f2f1c"; c.font = "italic 26px serif"; c.fillText("2 px left", 962, 512); c.fillText("no.", 1200, 372);
});

export async function yard(land: Land): Promise<Isle> {
  const s = new Site("yard", land, 81), { group: g } = s, r = rng(12), Y = 2.5, items: Shot[] = [];
  const own = (m: THREE.MeshStandardMaterial, grain = 0.02) => { m.userData.grain = grain; m.userData.rim = 0.4; m.side = THREE.DoubleSide; return weather(m); }, plank = () => { const t = texture("/t/old_planks_02.webp", true); return t; };
  const raw = own(new THREE.MeshStandardMaterial({ map: plank(), normalMap: texture("/t/old_planks_02_n.webp"), color: new THREE.Color(2.1, 1.75, 1.3), roughness: 0.85 })), aged = own(new THREE.MeshStandardMaterial({ map: plank(), normalMap: texture("/t/old_planks_02_n.webp"), color: new THREE.Color(1.05, 0.9, 0.74), roughness: 0.92 }));
  const tar = own(new THREE.MeshStandardMaterial({ map: plank(), normalMap: texture("/t/old_planks_02_n.webp"), color: 0x4a4c50, roughness: 0.42 }), 0.008), cream = own(new THREE.MeshStandardMaterial({ color: 0xd8cba8, roughness: 0.5 }), 0.008), red = own(new THREE.MeshStandardMaterial({ color: 0x7c2616, roughness: 0.5 }), 0.008);
  const ship = new THREE.Group(); ship.position.set(4, Y + 1.15, 10); ship.rotation.y = 0.0; g.add(ship); // bow to the water
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, into: THREE.Object3D = ship) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.layers.enable(1); into.add(o); return o; };
  // the backbone
  put(timber(Array.from({ length: 25 }, (_, i) => { const q = hull(lerp(-1, 1, i / 24), 0, 0); return new V(0, q.y - 0.12, q.z); }), 0.42, 0.5, () => new V(0, 1, 0)), aged);
  put(timber(Array.from({ length: 11 }, (_, i) => { const q = hull(1, i / 10, 0); return new V(0, q.y, q.z + 0.08); }), 0.36, 0.44, () => new V(0, 0, 1)), aged); put(timber(Array.from({ length: 8 }, (_, i) => { const q = hull(-1, i / 7, 0); return new V(0, q.y, q.z - 0.05); }), 0.36, 0.44, () => new V(0, 0, -1)), aged);
  const ribs: THREE.BufferGeometry[] = []; for (let i = 0; i <= 27; i++) { const st = lerp(-0.965, 0.95, i / 27); for (const sd of [-1, 1]) ribs.push(timber(Array.from({ length: 15 }, (_, k) => hull(st, k / 14, sd, -0.12)), 0.2, 0.24, (k) => hull(st, k / 14, sd, 1).sub(hull(st, k / 14, sd)).setY(0))); } put(merge(ribs), raw);
  // planking goes on from the bow, and stops wherever the day ended
  const N = 15, strake = (k: number, s0: number, s1: number, sd: number) => timber(Array.from({ length: 26 }, (_, i) => hull(lerp(s0, s1, i / 25), (k + 0.5) / N, sd, 0.045)), 0.44, 0.07, (i) => hull(lerp(s0, s1, i / 25), (k + 0.5) / N, sd, 1).sub(hull(lerp(s0, s1, i / 25), (k + 0.5) / N, sd)));
  const bare: THREE.BufferGeometry[] = [], done: Record<string, THREE.BufferGeometry[]> = { tar: [], cream: [], red: [] };
  for (const sd of [-1, 1]) for (let k = 0; k < N; k++) { const start = -0.12 + k * 0.022 + (r() - 0.5) * 0.24 + (k > 11 ? 0.14 : 0), brush = 0.4 + (r() - 0.5) * 0.05 + Math.abs(k - 7) * 0.012; bare.push(strake(k, start, brush, sd)); done[k > 9 && k < 12 ? "cream" : k < 4 ? "red" : "tar"].push(strake(k, brush, 0.992, sd)); }
  put(merge(bare), raw); put(merge(done.tar), tar); put(merge(done.cream), cream); put(merge(done.red), red);
  const rail: THREE.BufferGeometry[] = []; for (const sd of [-1, 1]) rail.push(timber(Array.from({ length: 28 }, (_, i) => hull(lerp(0.02, 0.985, i / 27), 1.01, sd, 0.05)), 0.34, 0.16, () => new V(0, 1, 0))); put(merge(rail), aged);
  const deck: THREE.BufferGeometry[] = []; for (let i = 0; i < 16; i++) { const z = lerp(0.1, 0.86, i / 15), a = hull(z, 0.8, -1, -0.2), b = hull(z, 0.8, 1, -0.2); deck.push(timber([a, a.clone().lerp(b, 0.5).add(new V(0, 0.12, 0)), b], 0.2, 0.2, () => new V(0, 1, 0))); } put(merge(deck), raw);
  // held up by blocks underneath and shores at the sides
  const props: THREE.BufferGeometry[] = []; for (let i = 0; i < 9; i++) { const z = lerp(-0.86, 0.82, i / 8), y = hull(z, 0, 0).y; props.push(timber([new V(-1, -1.05, z * L), new V(1, -1.05, z * L)], 0.6, 1.3, () => new V(0, 1, 0)), timber([new V(-0.7, y - 0.55, z * L), new V(0.7, y - 0.55, z * L)], 0.5, 0.55, () => new V(0, 1, 0))); if (i % 2 === 0) for (const sd of [-1, 1]) { const q = hull(z, 0.6, sd, 0.1); props.push(timber([new V(q.x + sd * 2.6, -1.2, q.z + 0.3), q], 0.2, 0.2, () => new V(0, 0, 1))); } }
  put(merge(props), aged);
  // a walkway along the side you can see
  const walk: THREE.BufferGeometry[] = [], wx = -6.4; for (let i = 0; i < 6; i++) { const z = lerp(-10, 9, i / 5); for (const x of [wx, wx + 1.3]) walk.push(timber([new V(x, -1.2, z), new V(x, 3.5, z)], 0.15, 0.15, () => new V(0, 0, 1))); walk.push(timber([new V(wx - 0.2, 2.35, z), new V(wx + 1.5, 2.35, z)], 0.14, 0.14, () => new V(0, 1, 0)), timber([new V(wx, -0.9, z), new V(wx, 2.3, z + (i < 5 ? 3.6 : -3.6))], 0.09, 0.09, () => new V(1, 0, 0))); }
  for (let k = 0; k < 4; k++) walk.push(timber([new V(wx + 0.08 + k * 0.36, 2.46, -10.6), new V(wx + 0.08 + k * 0.36, 2.44, 0), new V(wx + 0.08 + k * 0.36, 2.46, 9.6)], 0.32, 0.06, () => new V(0, 1, 0))); walk.push(timber([new V(wx, 3.45, -10.4), new V(wx, 3.42, 9.4)], 0.09, 0.09, () => new V(0, 1, 0))); put(merge(walk), aged);
  // the drawing table, under an awning
  const T = { x: -10.5, z: 25.5 }, desk = new THREE.Group(); desk.position.set(T.x, Y, T.z); desk.rotation.y = 0.55; g.add(desk);
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 1.7), aged); top.position.set(0, 1.0, 0); top.rotation.x = 0.17; top.castShadow = top.receiveShadow = true; desk.add(top); const legs: THREE.BufferGeometry[] = []; for (const x of [-1.15, 1.15]) for (const z of [-0.65, 0.65]) legs.push(timber([new V(x, -0.1, z), new V(x * 0.96, 1.0 - z * 0.17, z)], 0.1, 0.1, () => new V(0, 0, 1))); put(merge(legs), aged, desk);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.48, 12, 1), weather(new THREE.MeshStandardMaterial({ map: drawing(), roughness: 0.9, side: THREE.DoubleSide }))); { const p = sheet.geometry.getAttribute("position"); for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * Math.pow(Math.abs(p.getX(i)) / 1.15, 6)); sheet.geometry.computeVertexNormals(); } sheet.rotation.x = -Math.PI / 2 + 0.17; sheet.position.set(0, 1.055, 0); sheet.receiveShadow = true; desk.add(sheet);
  const awn = cloth(canvasTexture(64, 64, (c) => { c.fillStyle = "#cdbf9e"; c.fillRect(0, 0, 64, 64); }), 5.4, 4.2, { wind: 0.35, tatter: 0.3, seed: 5 }); awn.position.set(0, 3.05, -0.5); awn.rotation.x = -Math.PI / 2 + 0.24; desk.add(awn);
  const poles: THREE.BufferGeometry[] = []; for (const [x, z, h] of [[-2.6, 1.5, 2.55], [2.6, 1.5, 2.55], [-2.6, -2.5, 3.6], [2.6, -2.5, 3.6]]) poles.push(timber([new V(x, -0.3, z), new V(x, h, z)], 0.11, 0.11, () => new V(0, 0, 1))); put(merge(poles), aged, desk);
  const l1 = lamp(0xffb066, 9, 8, 0.9); l1.position.set(1.0, 1.42, -0.55); desk.add(l1); const lampAt = desk.localToWorld(new V(1.0, 1.42, -0.55)).sub(g.position); desk.updateMatrixWorld(true);
  // timber waiting, and what a yard collects
  const stack: THREE.BufferGeometry[] = []; for (let i = 0; i < 34; i++) { const row = Math.floor(i / 8), x = 15.5 + (i % 8) * 0.42 + r() * 0.05, z = 16 + r() * 1.2; stack.push(timber([new V(x, Y + 0.2 + row * 0.2, z - 5), new V(x + (r() - 0.5) * 0.1, Y + 0.2 + row * 0.2, z + 5)], 0.36, 0.1, () => new V(0, 1, 0))); } put(merge(stack), raw, g);
  const B4: [number, number, number, number] = [-160, -150, 160, 130], clear = (x: number, z: number) => !(Math.abs(x) < 34 && z > -16 && z < 130);
  const on = (x: number, z: number, o: Partial<Spot> = {}) => s.on(x, z, { ry: r() * 6, sink: 0.03, ...o });
  await Promise.all([
    plant(g, "wooden_barrels_01", [on(-14.5, 22), on(-15.4, 22.8), on(11.5, 24), on(12.3, 24.7)], { split: true, pick: ["barrel01"] }), plant(g, "wooden_crate_01", [on(-6.4, 27.4, { s: 1.3 }), on(12.6, 22.4, { s: 1.4 })]), plant(g, "wooden_crate_02", [on(-15.8, 25.4, { s: 1.3 }), on(-3.6, 22.4, { s: 1.2 })]), plant(g, "wooden_bucket_01", [on(-6.2, 21.4, { s: 1.2 }), on(10, 21, { s: 1.2 }), on(-1.6, 27.4, { s: 1.1 })]),
    plant(g, "wooden_lantern_01", [{ x: lampAt.x, y: lampAt.y - 0.33, z: lampAt.z, s: 1.5 }]),
    plant(g, "grove", s.scatter(300, B4, (x, z, h, k) => h > 2.8 && k < 1.3 && clear(x, z), [0.8, 1.5], 4.6, 0.75, 0.1), { split: true, sway: 0.3, cut: 1500, from: [0, 60], reflect: false, pick: ["fig_0", "acacia_0", "fig_1", "acacia_1", "fig_0", "almond_1"] }),
    plant(g, "palm", s.scatter(34, B4, (x, z, h, k) => h > 1.5 && h < 9 && k < 0.5 && clear(x, z), [0.8, 1.25], 8, 0.05, 0.14), { split: true, sway: 1, lod: "palm_far" }),
    plant(g, "grove", s.scatter(150, [-70, -40, 70, 100], (x, z, h, k) => h > 1.6 && h < 8 && k < 0.8 && Math.abs(x) > 24, [0.5, 1.5], 1.8, 0.2, 0.2), { split: true, sway: 0.25, cut: 300, reflect: false, pick: ["scrub_0", "scrub_1"] }),
    plant(g, "namaqualand_boulder_04", s.scatter(30, B4, (x, z, h) => h > -2 && h < 4 && Math.abs(x) > 26, [0.5, 2.4], 5, 0.4, 0.8)),
  ]);
  const boat = (await model("dutch_ship_medium")).clone(true); boat.position.set(-52, -0.3, 84); boat.rotation.set(0.02, 0.7, 0.03); g.add(boat);
  await captain("stand", T.x + 0.35, Y, T.z + 1.65, Math.PI + 0.55, g); // at the table, back to you
  const at = (x: number, y: number, z: number): [number, number, number] => [4 + x, Y + 1.15 + y, 10 + z];
  items.push({ p: at(-13.5, 0.7, -17), l: at(-0.6, 3.1, -9.2), fov: 45, dof: 0.12, tag: 5.2 }, { p: at(-10.2, 2.9, -7.4), l: at(-0.4, 3.0, -1.4), fov: 48, dof: 0.12, tag: 3.6 }, { p: at(-11.5, 1.0, 9.5), l: at(-1.4, 3.3, 5.4), fov: 44, dof: 0.12, tag: -1.2 }, { p: at(-9, 1.3, 25.5), l: at(-0.4, 4.1, 13), fov: 42, dof: 0.12 }, { p: [T.x + 3.9, Y + 2.15, T.z + 4.6], l: [T.x - 0.25, Y + 1.12, T.z], fov: 40, dof: 0.22 });
  return { id: "yard", group: g, items, arrive: { p: [-19.5, 4.5, 41], l: [2.6, 5.9, 9], fov: 45 }, moor: { x: 44, z: 118, heading: -0.5 }, update(t) { l1.userData.flicker(t); } };
}
