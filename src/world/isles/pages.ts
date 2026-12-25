import * as THREE from "three";
import { texture } from "../assets";
import { weather } from "../shared";
import { plant, type Spot } from "../kit";
import { Beam } from "../lights";
import { captain } from "../crew";
import type { Land } from "../land";
import { beam, specks } from "../fx";
import { canvasTexture, lamp, Site, type Isle, type Shot } from "./common";

/** Titles, broken for the page. */
const BOOKS: [string[], string][] = [
  [["Async / await", "isn't enough"], "I"], [["Any system", "library on", "AWS Lambda"], "II"], [["Postgres to", "ClickHouse"], "III"], [["Raw Airbyte data", "to clean", "dbt models"], "IV"], [["ClickHouse", "queries in", "parallel"], "V"],
];
const fell = () => getComputedStyle(document.documentElement).getPropertyValue("--font-fell") || "serif";

function page(lines: string[] | null, num: string) {
  return canvasTexture(640, 840, (c) => {
    const gr = c.createLinearGradient(0, 0, 640, 840); gr.addColorStop(0, "#e9dcbd"); gr.addColorStop(1, "#d3c096"); c.fillStyle = gr; c.fillRect(0, 0, 640, 840);
    for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(110,74,30,${0.02 + Math.random() * 0.05})`; c.beginPath(); c.arc(Math.random() * 640, Math.random() * 840, 10 + Math.random() * 70, 0, 7); c.fill(); }
    c.fillStyle = "#2c1d10"; c.textAlign = "center";
    if (lines) { let px = 104; do { c.font = `italic 400 ${px}px ${fell()}`; px -= 2; } while (Math.max(...lines.map((l) => c.measureText(l).width)) > 520); lines.forEach((l, i) => c.fillText(l, 320, 390 + (i - (lines.length - 1) / 2) * px * 1.22)); c.font = `400 46px ${fell()}`; c.fillText(num, 320, 742); c.fillRect(270, 640, 100, 3); }
    else { c.globalAlpha = 0.62; for (let y = 116; y < 750; y += 31) { let x = 74; while (x < 566) { const w = 16 + Math.random() * 62; if (y > 700 && x > 320) break; c.fillRect(x, y + Math.random() * 1.5, Math.min(w, 566 - x), 8); x += w + 11; } } }
  });
}

/** An open book: two blocks of leaves falling away from the spine. */
function book(left: THREE.Texture, right: THREE.Texture) {
  const g = new THREE.Group();
  for (const [sgn, t] of [[-1, left], [1, right]] as const) {
    const W = 0.62, H = 0.82, a = new THREE.PlaneGeometry(W, H, 16, 1); a.rotateX(-Math.PI / 2);
    const p = a.getAttribute("position") as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / W + 0.5, d = sgn > 0 ? u : 1 - u; p.setXYZ(i, sgn * d * W, 0.045 + Math.sin(Math.min(1, d * 1.25) * Math.PI * 0.78) * 0.075 * (1 - d * 0.35), p.getZ(i)); } a.computeVertexNormals();
    const m = new THREE.Mesh(a, weather(new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide }))); m.castShadow = m.receiveShadow = true; g.add(m);
    const block = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, H * 0.99), weather(new THREE.MeshStandardMaterial({ color: 0xc9b78d, roughness: 1 }))); block.position.set(sgn * W / 2, 0.02, 0); block.castShadow = true; g.add(block);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(W + 0.05, 0.025, H + 0.07), weather(new THREE.MeshStandardMaterial({ color: 0x3d1c12, roughness: 0.7 }))); cover.position.set(sgn * (W / 2 + 0.01), -0.02, 0); cover.castShadow = true; g.add(cover);
  }
  return g;
}

export async function pages(land: Land): Promise<Isle> {
  const s = new Site("pages", land, 45), { group: g } = s, C = { x: 0, z: 22 };
  await document.fonts?.load(`italic 400 90px ${fell()}`).catch(() => undefined);
  const spots = BOOKS.map((_, i) => { const a = (i - 2) * 0.62; return { x: C.x + Math.sin(a) * 9.4, z: C.z - 6 + Math.cos(a) * 9.4, a }; });
  const clear = (x: number, z: number, r = 17) => Math.hypot(x - C.x, z - C.z) > r && !(Math.abs(x) < 6.5 && z > 22 && z < 140), B: [number, number, number, number] = [-170, -170, 170, 150];
  const stone = weather(new THREE.MeshStandardMaterial({ map: texture("/t/mossy_rock.webp", true), normalMap: texture("/t/mossy_rock_n.webp"), color: 0x9b9a86, roughness: 0.95 }));
  stone.userData.rim = 0; weather(stone);
  const items: Shot[] = [], lamps: THREE.Group[] = [], kitl: Spot[] = [];
  const blank = page(null, "");
  spots.forEach((p, i) => {
    const y = s.y(p.x, p.z), geo = new THREE.CylinderGeometry(0.52, 0.72, 1.12, 9, 5), v = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let k = 0; k < v.count; k++) { const n = 1 + 0.06 * Math.sin(v.getX(k) * 9 + v.getY(k) * 7 + i * 2) + 0.05 * Math.sin(v.getZ(k) * 11 + i); v.setX(k, v.getX(k) * n); v.setZ(k, v.getZ(k) * n); } geo.computeVertexNormals();
    const pl = new THREE.Mesh(geo, stone); pl.position.set(p.x, y + 0.46, p.z); pl.castShadow = pl.receiveShadow = true; pl.layers.enable(1); g.add(pl);
    const bk = book(blank, page(...BOOKS[i])); bk.position.set(p.x, y + 1.13, p.z); bk.rotation.set(0.3, p.a, 0, "YXZ"); bk.scale.setScalar(1.12); g.add(bk);
    const l = lamp(0xffa552, 16, 8, 0.9), lx = p.x + Math.cos(p.a) * -1.15 + Math.sin(p.a) * 0.1, lz = p.z + Math.sin(p.a) * 1.15; l.position.set(lx, s.y(lx, lz) + 0.4, lz); g.add(l); lamps.push(l); kitl.push({ x: lx, y: l.position.y - 0.13 * 3, z: lz, s: 3, ry: i });
    items.push({ p: [p.x + Math.sin(p.a) * 2.5 + Math.cos(p.a) * 0.5, y + 2.9, p.z + Math.cos(p.a) * 2.5 - Math.sin(p.a) * 0.5], l: [p.x + Math.cos(p.a) * 0.22, y + 1.22, p.z - Math.sin(p.a) * 0.22], fov: 40, dof: 0.55 });
  });
  for (const [x, z, h] of [[-9.5, 9, 5.6], [-13, 20, 4.7], [10.5, 8, 6.1], [14, 19, 4.9], [-6, -3, 7.2], [6.5, -4, 6.6], [17, 30, 5.4], [-17, 32, 5.2]]) { const y = s.y(x, z) + h, l = lamp(0xffa552, 13, 11, 1.1); l.position.set(x, y, z); g.add(l); lamps.push(l); kitl.push({ x, y: y - 0.36, z, s: 2.4, ry: x }); const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 9, 5), new THREE.MeshBasicMaterial({ color: 0x0b0a08 })); line.position.set(x, y + 4.8, z); g.add(line); } // hung from the canopy
  const Y = s.y(C.x, C.z - 7);
  await Promise.all([
    plant(g, "gothic_statue", [{ x: C.x, y: Y + 1.5, z: C.z - 8, s: 3.7 }]), plant(g, "Lantern_01", kitl),
    plant(g, "modular_fort_01", [{ x: C.x, y: Y - 11.9, z: C.z - 8.6, s: 1 }], { split: true, pick: ["tower_round"] }),
    plant(g, "modular_fort_01", [{ x: -17, y: Y - 3.4, z: C.z - 13, ry: 0.7, rz: 0.1 }, { x: 18, y: Y - 4.6, z: C.z - 12, ry: -0.8, rx: 0.12 }], { split: true, pick: ["wall_thin_straight_03"] }),
    plant(g, "tree", s.scatter(620, B, (x, z, h, k) => h > 2.6 && k < 1.4 && clear(x, z), [0.8, 1.7], 3.1, 0.2, 0.12), { split: true, sway: 0.3, cut: 1500, from: [4, 40] }),
    plant(g, "palm", s.scatter(60, B, (x, z, h, k) => h > 1.6 && h < 14 && k < 0.5 && clear(x, z), [0.8, 1.3], 7, 0.05, 0.15), { split: true, sway: 0.8, lod: "palm_far" }),
    plant(g, "pachira_aquatica_01", s.scatter(130, [-60, -40, 60, 120], (x, z, h, k) => h > 2 && k < 0.9 && clear(x, z, 14), [2, 4.2], 2), { split: true, sway: 0.5, cut: 75, reflect: false }),
    plant(g, "fern_02", s.scatter(260, [-40, -20, 40, 130], (x, z, h, k) => h > 1.7 && k < 0.9 && clear(x, z, 9.5) && Math.abs(x) > 2.4, [1.0, 2.8], 0.8), { split: true, sway: 0.3, cut: 38, shadow: false, reflect: false }),
    plant(g, "calathea_orbifolia_01", s.scatter(120, [-30, 0, 30, 60], (x, z, h) => h > 2 && clear(x, z, 11), [1.4, 2.8], 1.1), { split: true, sway: 0.3, cut: 38, shadow: false, reflect: false }),
    plant(g, "grove", s.scatter(170, [-34, -14, 34, 74], (x, z, h, k) => h > 2 && k < 0.8 && clear(x, z, 12.5) && Math.abs(x) > 3.4, [0.35, 0.95], 1.3, 0.2, 0.2), { split: true, sway: 0.25, cut: 160, reflect: false, pick: ["scrub_0", "scrub_1", "scrub_0"] }),
    plant(g, "anthurium_botany_01", s.scatter(110, [-26, -10, 26, 60], (x, z, h) => h > 2 && clear(x, z, 10.5) && Math.abs(x) > 2.6, [1.2, 2.4], 1.3), { split: true, sway: 0.4, cut: 40, shadow: false, reflect: false }),
    plant(g, "rock_moss_set_01", s.scatter(70, B, (x, z, h) => h > -2 && h < 30 && clear(x, z, 13), [0.5, 2], 4, 0.15, 0.7), { split: true }),
  ]);
  const flies = specks(240, [46, 7, 46], { color: 0xffc46a, power: 5, size: 0.055, vel: [0.2, 0.1, 0.15], wander: 1.3, blink: 0.8 }); flies.position.set(C.x, Y, C.z); g.add(flies);
  await captain("sit", C.x + 5.9, Y + 1.52, C.z - 4.2, 0.5, g); // reading, allegedly
  // one break in the canopy, and she sits in it
  const sun = new Beam(0xffc98a, 4200, 70, 0.21, 0.85, 1.4); sun.position.set(C.x + 17, Y + 34, C.z + 12); sun.aim.position.set(C.x, Y + 4, C.z - 7.5); g.add(sun, sun.aim);
  const shaft = beam(40, 0.6, 6.4, 0xffc98a, 0.3); shaft.position.copy(sun.position); g.add(shaft); shaft.lookAt(sun.aim.position.clone().add(g.position));
  return { id: "pages", group: g, items, arrive: { p: [4.4, Y + 3.5, C.z + 24], l: [0.6, Y + 2.7, C.z - 8], fov: 43 }, moor: { x: 8, z: 172, heading: 0 }, update(t) { lamps.forEach((l) => l.userData.flicker(t)); } };
}
