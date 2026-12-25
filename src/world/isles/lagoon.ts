import * as THREE from "three";
import { model } from "../assets";
import { damp, rng, weather } from "../shared";
import { plant, type Spot } from "../kit";
import { choose, cliffs, rooted, type Tower } from "../cliffs";
import { Flame } from "../lights";
import { captain } from "../crew";
import type { Land } from "../land";
import { canvasTexture, cloth, flagFont, halo, Site, type Isle, type Shot } from "./common";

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
  { x: -16, z: -138, r: 33, h: 80, seed: 1, ell: 1.15, rot: 0.2, cave: [1.62, 0.34, 15] }, { x: 34, z: -132, r: 25, h: 57, seed: 2, lean: [2, 5] }, { x: -62, z: -122, r: 25, h: 52, seed: 3, ell: 1.2, rot: -0.5 },
  { x: 72, z: -106, r: 23, h: 44, seed: 4 }, { x: -98, z: -82, r: 22, h: 41, seed: 5, rot: 0.6, ell: 1.2 }, { x: 104, z: -62, r: 21, h: 47, seed: 6, lean: [-4, 2] }, { x: -122, z: -28, r: 17, h: 31, seed: 7 }, { x: 122, z: -6, r: 16, h: 28, seed: 8 },
  { x: 8, z: -178, r: 24, h: 46, seed: 9 }, { x: 64, z: 17, r: 8.5, h: 27, seed: 10, lean: [-1.5, 1] }, { x: -76, z: 66, r: 10, h: 33, seed: 11 }, { x: 116, z: 86, r: 12, h: 40, seed: 12, lean: [-3, 2] }, { x: -104, z: 104, r: 10, h: 24, seed: 13 },
];

/** Struck gold, a little worn. */
const gold = () => { const m = new THREE.MeshStandardMaterial({ color: 0xffc05a, metalness: 1, roughness: 0.3 }); m.userData.rim = 0.3; return weather(m); };
/** One thing in each chest that is the project itself. */
function relic(i: number, au: THREE.Material) {
  const g = new THREE.Group(), ivory = weather(new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.45 })), add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; o.layers.enable(1); g.add(o); return o; }, q = Math.PI / 2;
  const rod = (r: number, l: number) => new THREE.CylinderGeometry(r, r, l, 12);
  if (i === 0) { add(new THREE.BoxGeometry(0.32, 0.32, 0.32), au, 0, 0.0, 0, 0.62, 0.78, 0); add(new THREE.SphereGeometry(0.14, 28, 18), ivory, 0.46, 0.2, 0.05); add(new THREE.TorusGeometry(0.14, 0.036, 14, 36), au, -0.47, 0.1, 0.04, 0.2, 0.35, 0); } // shapes on a canvas
  else if (i === 1) { // the scales
    add(rod(0.018, 0.82), au, 0, 0.02, 0); add(new THREE.CylinderGeometry(0.05, 0.2, 0.07, 28), au, 0, -0.4, 0); add(new THREE.SphereGeometry(0.045, 16, 12), au, 0, 0.45, 0); add(rod(0.014, 0.86), au, 0, 0.36, 0, 0, 0, q + 0.07);
    for (const s of [-1, 1]) { const y = 0.36 + s * 0.03, x = s * 0.42; for (const k of [0, 2.1, 4.2]) { const a = new THREE.Vector3(x, y, 0), b = new THREE.Vector3(x + Math.cos(k) * 0.13, y - 0.36, Math.sin(k) * 0.13), m = a.clone().add(b).multiplyScalar(0.5), o = add(rod(0.004, a.distanceTo(b)), au, m.x, m.y, m.z); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); } add(new THREE.SphereGeometry(0.15, 24, 8, 0, 6.283, Math.PI * 0.62, Math.PI * 0.38), au, x, y - 0.26, 0); }
    (au as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  } else if (i === 2) { // a reel of film: ask, and get a video back
    for (const z of [-0.07, 0.07]) { add(new THREE.TorusGeometry(0.33, 0.026, 12, 48), au, 0, 0, z); add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 24), au, 0, 0, z, q); for (let k = 0; k < 5; k++) { const a = k * 1.2566; add(new THREE.BoxGeometry(0.24, 0.055, 0.022), au, Math.cos(a) * 0.21, Math.sin(a) * 0.21, z, 0, 0, a); } }
    add(rod(0.265, 0.11), weather(new THREE.MeshStandardMaterial({ color: 0x120d0a, roughness: 0.32 })), 0, 0, 0, q);
  } else { // the rules, cut in gold
    add(new THREE.BoxGeometry(0.46, 0.62, 0.07, 1, 1, 1), au); add(new THREE.CylinderGeometry(0.23, 0.23, 0.07, 32, 1, false, -q, Math.PI), au, 0, 0.31, 0, q); const ink = weather(new THREE.MeshStandardMaterial({ color: 0x2a1a08, roughness: 0.7 }));
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry([0.32, 0.26, 0.3, 0.2, 0.31, 0.24][k], 0.022, 0.012), ink, ([0.32, 0.26, 0.3, 0.2, 0.31, 0.24][k] - 0.32) / 2, 0.2 - k * 0.085, 0.033);
  }
  return g;
}
/** Coins heaped in a box, and a few that got away. */
function coins(au: THREE.Material, seed: number) {
  const r = rng(seed), n = 300, im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.0065, 14), au, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) { const out = i > 262, x = (r() * 2 - 1) * 0.37, z = (r() * 2 - 1) * 0.185, mound = 0.1 * (1 - (x / 0.4) ** 2) * (1 - (z / 0.2) ** 2);
    const p = out ? new THREE.Vector3((r() * 2 - 1) * 0.6, 0.006 + r() * 0.008, 0.3 + r() ** 2 * 0.55) : new THREE.Vector3(x, 0.325 + mound + r() * 0.012, z); im.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set((r() - 0.5) * (out ? 0.35 : 1.3), r() * 6, (r() - 0.5) * (out ? 0.35 : 1.3))), new THREE.Vector3(1, 1, 1))); }
  im.castShadow = im.receiveShadow = true; return im;
}

export async function lagoon(land: Land): Promise<Isle> {
  const s = new Site("lagoon", land, 5), { group: g } = s;
  // where each chest stands, following the inside of the beach
  const spots = [-0.86, -0.3, 0.26, 0.82].map((a) => { let r = 50; while (r < 125 && s.y(Math.sin(a) * r, -Math.cos(a) * r) < 0.5) r += 0.5; r += 8; return { a, x: Math.sin(a) * r, z: -Math.cos(a) * r }; });
  const nearChest = (x: number, z: number, r: number) => spots.some((c) => { const f = (x - c.x) * -Math.sin(c.a) + (z - c.z) * Math.cos(c.a), d = Math.hypot(x - c.x, z - c.z); return d < r || (f > 0 && d < 24 && Math.abs((x - c.x) * Math.cos(c.a) + (z - c.z) * Math.sin(c.a)) < 6); });
  const B: [number, number, number, number] = [-190, -200, 190, 110];
  const rock = await cliffs(s, TOWERS), free = (x: number, z: number, r = 3) => TOWERS.every((t) => Math.hypot(x - t.x, z - t.z) > t.r * 1.12 + r);
  const cove = (x: number, z: number) => Math.hypot(x, z) < 118 && z < 60; // the side you see from the water
  const out = (p: Spot, j = 0.5) => ({ ...p, ry: Math.atan2(p.z, -p.x) + (s.rnd() - 0.5) * j }); // leaning towards the light on the water
  const palms: Spot[] = s.scatter(64, B, (x, z, h, k) => h > 2.1 && h < 14 && k < 0.6 && free(x, z, 1) && !nearChest(x, z, 7), [0.8, 1.3], 6, 0.05, 0.1);
  const beachPalms: Spot[] = s.scatter(30, B, (x, z, h, k) => h > 1.4 && h < 3 && k < 0.3 && cove(x, z) && free(x, z, 1) && !nearChest(x, z, 6), [0.85, 1.2], 8, 0.05, 0.12).map((p) => out(p, 1.2));
  const flagArt = await mascot();
  await document.fonts?.load(`400 100px ${flagFont()}`).catch(() => undefined);
  const wreck = (await model("dutch_ship_large_01")).clone(true);
  wreck.position.set(-52, 0.9, 6); wreck.rotation.set(0.36, 0.65, 0.09, "YXZ"); g.add(wreck);
  await Promise.all([
    plant(g, "palm", palms, { split: true, sway: 1, lod: "palm_far" }), plant(g, "palm", beachPalms, { split: true, sway: 1.2, lod: "palm_far", near: 22 }),
    // the forest behind, and what clings to the rock
    plant(g, "grove", s.scatter(330, B, (x, z, h, k) => h > 3 && k < 1.5 && free(x, z) && !nearChest(x, z, 11), [0.75, 1.4], 4.4, 0.75, 0.1), { split: true, sway: 0.3, cut: 1500, from: [34, 80], reflect: false, pick: ["fig_0", "fig_1", "acacia_0", "fig_0", "fig_1", "almond_1", "acacia_1", "fig_1"] }),
    plant(g, "tree", s.scatter(90, B, (x, z, h, k) => h > 3 && k < 1.5 && free(x, z) && !nearChest(x, z, 11), [0.7, 1.3], 6, 0.55, 0.12), { split: true, sway: 0.35, cut: 1500, from: [34, 80], reflect: false }),
    plant(g, "grove", rooted(choose(rock.tops, 120, 5.5, 71), [0.55, 1.05], 72, 0.9), { split: true, sway: 0.3, cut: 1500, from: [34, 80], pick: ["fig_1", "scrub_0", "acacia_1", "fig_0", "fig_1", "almond_1"] }),
    plant(g, "grove", rooted(choose(rock.tops, 300, 2.6, 73, (l) => l.y > 13), [0.8, 1.9], 74, 0.42), { split: true, sway: 0.25, cut: 1500, from: [34, 80], reflect: false, shadow: false, pick: ["scrub_0", "scrub_1"] }),
    plant(g, "grove", choose(rock.lips, 170, 4.4, 75, (l) => l.z < 100).map((l, i) => { const k = 0.7 + (i % 5) * 0.16; return { x: l.x + l.nx * 0.5, y: l.y + 0.2 - (i % 2 ? 6.4 : 10.3) * k, z: l.z + l.nz * 0.5, ry: Math.atan2(l.nx, l.nz), s: k }; }), { split: true, sway: 0.12, cut: 1500, reflect: false, shadow: false, pick: ["vine_0", "vine_1"] }),
    // the edge of the beach: almonds reaching out over it, scrub creeping down the sand
    plant(g, "grove", s.scatter(26, B, (x, z, h, k) => h > 1.5 && h < 3.6 && k < 0.35 && cove(x, z) && free(x, z, 0) && !nearChest(x, z, 8), [0.9, 1.35], 9, 0.75, 0.08).map((p) => out(p, 0.8)), { split: true, sway: 0.4, cut: 1500, from: [34, 80], pick: ["almond_0"] }),
    plant(g, "grove", s.scatter(230, B, (x, z, h, k) => h > 1.7 && h < 6 && k < 0.8 && cove(x, z) && !nearChest(x, z, 5.5), [0.5, 1.5], 1.5, 0.2, 0.2), { split: true, sway: 0.25, cut: 400, reflect: false, pick: ["scrub_0", "scrub_1", "scrub_0"] }),
    plant(g, "anthurium_botany_01", s.scatter(90, B, (x, z, h, k) => h > 1.8 && h < 8 && k < 0.6 && cove(x, z) && !nearChest(x, z, 3.4), [1.6, 3.1], 1.6), { split: true, sway: 0.5, cut: 34, shadow: false, reflect: false }),
    plant(g, "fern_02", s.scatter(170, B, (x, z, h, k) => h > 1.8 && h < 14 && k < 0.9 && cove(x, z) && !nearChest(x, z, 3), [1.5, 3.2], 1.3), { split: true, sway: 0.4, cut: 34, shadow: false, reflect: false }),
    plant(g, "namaqualand_boulder_04", s.scatter(46, B, (x, z, h, k) => h > -1.6 && h < 5 && k < 0.5 && cove(x, z) && !free(x, z, 9) && !nearChest(x, z, 5), [0.5, 2.6], 2.6, 0.45, 0.8), { skin: rock.stone }),
    plant(g, "rock_moss_set_01", s.scatter(26, B, (x, z, h, k) => h > -2 && h < 3 && k < 0.38 && cove(x, z) && !nearChest(x, z, 4), [0.4, 1.3], 4, 0.35, 0.7), { split: true, skin: rock.stone }),
    plant(g, "dead_tree_trunk_02", [s.on(-22, -70, { ry: 0.7, s: 1.2 }), s.on(43, -64, { ry: 2.2, s: 1 }), s.on(-68, -33, { ry: 1.9, s: 1.3 })], {}),
  ]);
  // each chest: flag, crate, barrels, and gold that is really a light
  const chest = await model("treasure_chest"), wood = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 }); wood.userData.grain = 0.03;
  weather(wood);
  const au = gold(), lids: { hinge: THREE.Group; light: Flame; glow: THREE.Sprite; relic: THREE.Group; open: number }[] = [], items: Shot[] = [];
  const kitSpots: Record<string, Spot[]> = { wooden_crate_01: [], wooden_crate_02: [], wine_barrel_01: [], wooden_bucket_01: [] };
  spots.forEach((c, i) => {
    const root = new THREE.Group(), out = -c.a; // +z of the root looks back at the water
    root.position.set(c.x, s.y(c.x, c.z) - 0.05, c.z); root.rotation.y = out; g.add(root);
    const box = chest.clone(true), hinge = new THREE.Group(), K = 1.75; box.scale.setScalar(K); box.rotation.y = 0.16 * (i % 2 ? 1 : -1); root.add(box);
    const lid = box.getObjectByName("treasure_chest_lid")!; hinge.position.set(0, 0.42, -0.26); box.add(hinge); hinge.attach(lid); box.add(coins(au, 40 + i)); const rel = relic(i, i === 1 ? gold() : au); root.add(rel);
    const light = new Flame(0xffb347, 0, 9, 1.6); light.position.set(0, 1.0, 0.15); root.add(light);
    const glow = halo(0xffa63d, 3.4, 1.6); glow.position.set(0, 0.95, 0); root.add(glow);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, 7.2, 10), wood); pole.position.set(-2.1, 3.1, -1.7); pole.rotation.z = 0.035 * (i % 2 ? 1 : -1); pole.castShadow = pole.receiveShadow = true; pole.layers.enable(1); root.add(pole);
    const tex = canvasTexture(1024, 680, (x) => { x.fillStyle = FLAGS[i].bg; x.fillRect(0, 0, 1024, 680); FLAGS[i].draw(x, flagArt); });
    const fl = cloth(tex, 4.5, 3, { hoist: true, wind: 1, tatter: 0.42, seed: i + 1 }); fl.position.set(-2.1 + 2.3, 5.05, -1.7); root.add(fl);
    const w = (x: number, z: number) => { const v = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), out); return [c.x + v.x, c.z + v.z] as const; };
    const put = (n: string, x: number, z: number, o: Partial<Spot> = {}) => { const [a, b] = w(x, z); kitSpots[n].push(s.on(a, b, { ry: s.rnd() * 6, sink: 0.03, ...o })); };
    put("wine_barrel_01", 1.9, -0.9); if (i % 2) put("wine_barrel_01", 2.5, -0.1, { rz: 1.5, y: 0.34 }); put("wooden_crate_01", -1.75, 0.3, { s: 1.3 }); if (i !== 2) put("wooden_crate_02", 1.7, 0.65, { s: 1.2 }); put("wooden_bucket_01", -1.2, 1.1, { s: 1.1 });
    lids.push({ hinge, light, glow, relic: rel, open: 0 });
    // four chests, four set-ups: no two seen from the same side
    const V = [{ e: [3.2, 7.6, 1.5], l: [-0.35, 0, 2.5], fov: 46, turn: 0 }, { e: [-4.6, 5.6, 1.05], l: [0.1, 0, 2.7], fov: 46, turn: -0.5 }, { e: [5.8, 4.2, 1.25], l: [-0.5, -0.2, 2.6], fov: 44, turn: 0.75 }, { e: [-3.0, 7.6, 1.7], l: [0.3, 0, 2.75], fov: 45, turn: -0.25 }][i];
    const eye = w(V.e[0], V.e[1]), look = w(V.l[0], V.l[1]), y0 = s.y(c.x, c.z); fl.rotation.y = V.turn; fl.position.set(-2.1 + 2.3 * Math.cos(V.turn), 5.05, -1.7 - 2.3 * Math.sin(V.turn));
    items.push({ p: [eye[0], Math.max(s.y(eye[0], eye[1]), 0) + V.e[2], eye[1]], l: [look[0], y0 + V.l[2], look[1]], fov: V.fov, dof: 0.3 });
  });
  await Promise.all(Object.entries(kitSpots).map(([n, v]) => plant(g, n, v)));
  { const a = 0.02; let q = 50; while (q < 125 && s.y(Math.sin(a) * q, -Math.cos(a) * q) < 0.1) q += 0.5; await captain("stand", Math.sin(a) * q, s.y(Math.sin(a) * q, -Math.cos(a) * q) - 0.05, -Math.cos(a) * q, Math.PI - 0.5, g); } // at the edge of the water, looking up at the wall
  return {
    id: "lagoon", group: g, items, arrive: { p: [24, 5.4, 70], l: [-9, 13.5, -60], fov: 48 }, moor: { x: 72, z: 44, heading: -0.62 },
    update(t, dt, item) {
      lids.forEach((l, i) => { l.open = damp(l.open, item === i ? 1 : 0, 1.7, dt); const o = l.open; l.hinge.rotation.x = -1.72 - 0.16 * o; l.relic.visible = o > 0.02; l.relic.position.set(0, 0.62 + 0.86 * o + 0.03 * Math.sin(t * 1.1 + i), 0.05); l.relic.scale.setScalar(0.25 + 0.95 * o); l.relic.rotation.y = (1 - o) * 2.4 + 0.42 * Math.sin(t * 0.35 + i); l.light.intensity = 3 + 15 * o; l.glow.material.opacity = 0.05 + 0.26 * o; });
    },
  };
}
