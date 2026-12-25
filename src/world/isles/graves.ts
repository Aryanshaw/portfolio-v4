import * as THREE from "three";
import { model, texture } from "../assets";
import { weather } from "../shared";
import { matrixOf, plant, type Spot } from "../kit";
import type { Land } from "../land";
import { lamp, Site, type Isle, type Shot } from "./common";
import { banks, carcass, crows, driftwood, merge, sail, shoal, spar, TIDE } from "./wrack";

/** width / height of each drawing */
const RATIO = [0.662, 0.563, 0.727, 0.582, 0.66, 0.705, 0.685, 0.72];

/** Timber the worms have been at: plank ends gone, holes you can see through, weed to the tide line. */
const rotten = new Map<THREE.Material, THREE.Material>();
function rot(m: THREE.MeshStandardMaterial) {
  let r = rotten.get(m); if (r) return r;
  const c = m.clone(); c.side = THREE.DoubleSide; c.color.multiply(new THREE.Color(0x9a958c)); c.userData = { ...m.userData, rim: 0.3 };
  rotten.set(m, (r = weather(c, (s) => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
    { vec3 P=vAirPos; float row=floor(P.y*2.6), run=dot(P.xz,vec2(.7,.7)), gone=smoothstep(.5,.62,fbm(vec2(run*.13+3.,P.y*.16+P.x*.05))), end=vn(vec2(run*.55+row*7.3,row*3.1)); if(P.y<7.&&end<gone*.95) discard; diffuseColor.rgb*=1.-.6*gone; }`)
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${TIDE}`); }, "rot")));
  return r;
}

export async function graves(land: Land): Promise<Isle> {
  const s = new Site("graves", land, 21), { group: g } = s, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const wood = driftwood(), items: Shot[] = [], lamps: THREE.Group[] = [], sticks: THREE.BufferGeometry[] = [], lines: THREE.Vector3[] = [], hulls: Spot[] = [], perch: THREE.Vector3[] = [];
  RATIO.forEach((r, i) => {
    const side = i % 2 ? 1 : -1, z = 96 - i * 25, x = side * (12.5 + (i % 3) * 1.6), root = new THREE.Group();
    root.position.set(x, 0, z); root.rotation.set(0.03 * side, -side * 0.42, -side * (0.05 + 0.03 * (i % 3))); root.updateMatrix();
    const H = 11.2, W = H * r, top = 17.6 + ((i * 5) % 4) * 0.7, add = (q: THREE.BufferGeometry) => sticks.push(q.applyMatrix4(root.matrix));
    add(spar(V(0, -4, 0), V(0, top, 0), 0.38, 0.17, { seg: 12, bow: i % 2 ? 0.16 : -0.14, snapped: true, seed: 7 + i })); // no topmast left on any of them
    add(spar(V(-W / 2 - 1.1, 14.2, 0.42), V(W / 2 + 1.1, 14.2, 0.42), 0.15, 0.1, { seg: 6, bow: -0.07, seed: i }));
    const lash = Math.max(3, Math.round(W / 1.05)); for (let k = 0; k <= lash; k++) { const q = new THREE.TorusGeometry(0.16, 0.03, 4, 7); q.rotateY(1.57); q.translate((k / lash - 0.5) * W * 0.985, 14.17, 0.43); add(q); } // every sag in the cloth hangs between two of these
    const t = texture(`/d/${i}.webp`, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const c = sail(t, W, H, { seed: 31 + i, tint: 0xf6f0e4, corner: side }); c.position.set(0, 14.1 - H / 2, 0.55); root.add(c);
    const pts: THREE.Vector3[] = []; for (const [a, b] of [[-W / 2 - 1, -3.4], [W / 2 + 1, 3.6], [0, -4.6]] as const) pts.push(V(0, top - 0.8, 0), V(b, 0.6, a * 0.3 - 2.6), V(a * 0.9, 14.3, 0.4), V(0, top - 0.8, 0));
    lines.push(...pts.map((p) => p.applyMatrix4(root.matrix))); // stays, down to what is left of the hull
    const X = -side * (W / 2 + 0.95), l = lamp(0xff9a45, 84, 17, 1.9); l.children[0].position.set(side * 0.5, 0.2, 1.9); l.position.set(X, 12.3, 0.62); root.add(l); lamps.push(l); // hung clear of the cloth, so its light falls across the near corner
    add(spar(V(X, 14.15, 0.45), V(X, 12.72, 0.62), 0.016, 0.016, { seg: 1 }));
    g.add(root); perch.push(V(side * W * 0.3, 14.38, 0.42).applyMatrix4(root.matrix));
    hulls.push({ x: x - side * 0.6, y: 0.1 - (i % 3) * 0.2, z: z - 0.6, ry: (side > 0 ? 1 : 2.13) + ((i * 37) % 10) * 0.05 - 0.2, rx: 0.06, rz: side * (0.2 + (i % 3) * 0.09), s: 0.86 + (i % 3) * 0.07 });
    items.push({ p: [x - side * 9.4, 3.4, z + 14.8], l: [x - side * 0.8, 8.6, z], fov: 47, dof: 0.12 });
  });
  { const m = new THREE.Mesh(merge(sticks), wood); m.castShadow = m.receiveShadow = true; m.layers.enable(1); g.add(m); }
  { const m = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: 0x0d0f10, transparent: true, opacity: 0.7 })); g.add(m); }
  g.updateMatrixWorld(true); await plant(g, "wooden_lantern_01", lamps.map((l) => { const p = g.worldToLocal(l.getWorldPosition(new THREE.Vector3())); return { x: p.x, y: p.y - 0.36, z: p.z, s: 1.7 }; }));
  // the ships they stood in, down to the ribs, and older ones with no mast at all
  hulls.push({ x: -34, y: -0.5, z: -34, ry: 0.9, rz: 0.24, s: 1.5 }, { x: 31, y: -0.3, z: -70, ry: 2.4, rz: -0.2, s: 1.7 }, { x: 25, y: -0.7, z: 82, ry: 0.5, rx: 0.08, rz: -0.3, s: 1.25 }, { x: -30, y: -0.4, z: 12, ry: 2.7, rz: 0.2, s: 1.15 });
  for (let k = 0; k < 2; k++) { const mine = hulls.filter((_, i) => i % 2 === k), m = new THREE.InstancedMesh(carcass(5 + k * 8), wood, mine.length); mine.forEach((h, i) => m.setMatrixAt(i, matrixOf(h))); m.castShadow = m.receiveShadow = true; m.layers.enable(1); g.add(m); }
  // two the reef took lately
  for (const [n, x, y, z, ry, rx, rz] of [["dutch_ship_medium", -32, -2.3, 60, 0.42, 0.62, 0.17], ["dutch_ship_large_01", 34, -4.4, 24, 2.3, -0.56, -0.26]] as const) {
    const w = (await model(n)).clone(true); w.position.set(x, y, z); w.rotation.set(rx, ry, rz, "YXZ"); w.traverse((o) => { const m = o as THREE.Mesh; if (/sails/.test(o.name)) o.visible = false; else if (m.isMesh && /hull/.test(o.name)) m.material = rot(m.material as THREE.MeshStandardMaterial); }); g.add(w);
  }
  await plant(g, "rock_moss_set_01", s.scatter(60, [-150, -130, 150, 130], (x, z, h, k) => Math.abs(x) > 19 && h > -4 && h < 9 && k < 1.1, [1.4, 5], 6, 0.35, 0.5), { split: true, tint: 0x6f757c });
  shoal(land, s, hulls.map((h) => ({ x: h.x, z: h.z, rx: 3.5 * h.s!, rz: 9 * h.s!, ry: h.ry, top: -0.7, run: 2.4 })).concat([{ x: -32, z: 60, rx: 9.5, rz: 3, ry: 0.42, top: -0.9, run: 1.8 }, { x: 34, z: 24, rx: 13, rz: 4, ry: 2.3, top: -0.9, run: 2 }]), false); // the way between them stays open
  // fog lies on the water between them, lower than the foot of any sail
  g.add(banks([{ x: -36, z: 44, w: 62, h: 3 }, { x: 30, z: 60, w: 54, h: 2.8 }, { x: 4, z: 24, w: 70, h: 2.6, k: 0.8 }, { x: -22, z: -6, w: 64, h: 3 }, { x: 32, z: -24, w: 66, h: 3.4 }, { x: -6, z: -54, w: 84, h: 3.6 }, { x: 14, z: -104, w: 130, h: 7 }, { x: -60, z: -90, w: 120, h: 8 }, { x: 74, z: -10, w: 90, h: 6 }, { x: -76, z: 30, w: 90, h: 6 }]));
  g.add(crows([{ x: -32, y: 19, z: 56, r: 12 }, { x: -30, y: 23, z: 58, r: 17 }, { x: 33, y: 24, z: 26, r: 14 }, { x: 30, y: 28, z: 20, r: 21 }, { x: 0, y: 25, z: -30, r: 26 }, { x: 4, y: 30, z: -40, r: 33 }, ...[0, 2, 5, 7].map((i) => ({ x: perch[i].x, y: perch[i].y, z: perch[i].z, r: 0, s: 1.1 }))]));
  return { id: "graves", group: g, items, arrive: { p: [2.5, 4.2, 136], l: [-1.5, 8.6, 60], fov: 40 }, moor: { x: -4, z: 172, heading: 0 }, update(t) { lamps.forEach((l) => l.userData.flicker(t)); } };
}
