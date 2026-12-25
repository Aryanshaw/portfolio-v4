import * as THREE from "three";
import { model, texture } from "../assets";
import { weather } from "../shared";
import { plant } from "../kit";
import type { Land } from "../land";
import { plume } from "../fx";
import { cloth, lamp, Site, type Isle, type Shot } from "./common";

/** width / height of each drawing */
const RATIO = [0.662, 0.563, 0.727, 0.582, 0.66, 0.705, 0.685, 0.72];

export async function graves(land: Land): Promise<Isle> {
  const s = new Site("graves", land, 21), { group: g } = s;
  const wood = weather(new THREE.MeshStandardMaterial({ map: texture("/t/old_planks_02.webp", true), color: 0x6b625a, roughness: 0.95 }));
  const items: Shot[] = [], lamps: THREE.Group[] = [];
  const spar = (r0: number, r1: number, len: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 10, 6), wood); m.castShadow = m.receiveShadow = true; m.layers.enable(1); return m; };
  RATIO.forEach((r, i) => {
    const side = i % 2 ? 1 : -1, z = 96 - i * 25, x = side * (12.5 + (i % 3) * 1.6), root = new THREE.Group();
    root.position.set(x, 0, z); root.rotation.set(0.03 * side, -side * 0.42, -side * (0.05 + 0.03 * (i % 3)));
    const H = 11.2, W = H * r, mast = spar(0.34, 0.16, 25); mast.position.y = 6; root.add(mast);
    const yard = spar(0.13, 0.13, W + 2.2); yard.rotation.z = Math.PI / 2; yard.position.set(0, 14.2, 0.42); root.add(yard);
    const t = texture(`/d/${i}.webp`, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const c = cloth(t, W, H, { wind: 0.8, tatter: 0.26, seed: 31 + i, tint: 0xf2ebdd }); c.position.set(0, 14.1 - H / 2, 0.55); root.add(c);
    // stays, so the mast is held by something
    const pts: THREE.Vector3[] = []; for (const [a, b] of [[-W / 2 - 1, -5], [W / 2 + 1, 5.5], [0, -7]] as const) pts.push(new THREE.Vector3(0, 17.8, 0), new THREE.Vector3(b, -1, a * 0.4 - 3), new THREE.Vector3(a * 0.9, 14.3, 0.4), new THREE.Vector3(0, 17.8, 0));
    root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x0d0f10, transparent: true, opacity: 0.7 })));
    const l = lamp(0xff9a45, 34, 15, 1.7); l.position.set(-side * (W / 2 + 0.85), 12.4, 0.42); root.add(l); lamps.push(l);
    const line = spar(0.022, 0.022, 1.5); line.position.set(l.position.x, 13.45, 0.42); root.add(line); // hung from the yardarm
    g.add(root);
    items.push({ p: [x - side * 9.4, 3.4, z + 14.8], l: [x - side * 0.8, 8.6, z], fov: 47, dof: 0.12 });
  });
  await plant(g, "wooden_lantern_01", lamps.map((l) => { g.updateMatrixWorld(true); const p = g.worldToLocal(l.getWorldPosition(new THREE.Vector3())); return { x: p.x, y: p.y - 0.36, z: p.z, s: 1.7 }; }));
  // hulls the reef kept
  for (const [n, x, y, z, ry, rx, rz] of [["dutch_ship_medium", -31, -0.6, 58, 0.5, 0.42, 0.06], ["dutch_ship_large_01", 34, -1.6, 22, 2.3, -0.5, -0.1], ["dutch_ship_medium", -36, -2.2, -30, 1.5, 0.2, 0.34], ["dutch_ship_large_01", 30, -3.4, -72, 0.2, 0.3, -0.24]] as const) {
    const w = (await model(n)).clone(true); w.position.set(x, y, z); w.rotation.set(rx, ry, rz, "YXZ"); w.traverse((o) => { if (/sails/.test(o.name)) o.visible = false; }); g.add(w);
  }
  await Promise.all([
    plant(g, "rock_face_01", s.scatter(34, [-150, -130, 150, 130], (x, z, h, k) => Math.abs(x) > 24 && h > 4 && k > 0.8, [2, 4], 14, 0.9, 0.3), { tint: 0x7c8088 }),
    plant(g, "rock_moss_set_01", s.scatter(50, [-150, -130, 150, 130], (x, z, h) => Math.abs(x) > 19 && h > -4 && h < 12, [1.4, 5], 6, 0.2, 0.8), { split: true, tint: 0x6f757c }),
    plant(g, "dead_quiver_trunk", s.scatter(18, [-150, -130, 150, 130], (x, z, h) => h > 2 && h < 30, [2, 3.6], 8, 0.1, 0.4)),
  ]);
  const fog = [plume(16, 9, 14, 40, { dark: [0.9, 0.95, 1], drift: 26, speed: 0.012, alpha: 0.075 }), plume(16, 7, 14, 38, { dark: [0.9, 0.95, 1], drift: -22, speed: 0.01, alpha: 0.07 })];
  fog[0].position.set(-16, 0, 50); fog[1].position.set(14, 0, -30); g.add(...fog);
  return { id: "graves", group: g, items, arrive: { p: [2.5, 4.2, 136], l: [-1.5, 8.6, 60], fov: 40 }, moor: { x: -4, z: 172, heading: 0 }, update(t) { lamps.forEach((l) => l.userData.flicker(t)); } };
}
