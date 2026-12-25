import * as THREE from "three";
import { U, damp } from "../shared";
import { plant, type Spot } from "../kit";
import { captain } from "../crew";
import type { Land } from "../land";
import { plume, specks } from "../fx";
import { Flame } from "../lights";
import { canvasTexture, cloth, flagFont, halo, lamp, Site, type Isle, type Shot } from "./common";

type C = CanvasRenderingContext2D;
/** A device for each job, taken from what was built there. */
const JOBS: { name: string; years: string; bg: string; ink: string; mark: (c: C) => void }[] = [
  { name: "Atrean", years: "2023 - 2025", bg: "#6d1f1b", ink: "#ecdcba", mark: (c) => { for (let r = 0; r < 9; r++) for (let k = 0; k < 9; k++) { const on = Math.hypot(k - 4, r - 4) < 4.4; c.globalAlpha = on ? 1 : 0.16; c.fillRect(-171 + k * 38, -171 + r * 38, 27, 27); } c.globalAlpha = 1; } }, // rows, and the ones that answer
  { name: "Instead", years: "2025 - 2026", bg: "#1d3340", ink: "#e6dfc8", mark: (c) => { c.lineWidth = 13; for (let k = 0; k < 7; k++) { c.beginPath(); c.arc(8 * Math.sin(k * 2), 7 * Math.cos(k * 3), 24 + k * 25, 0.3 * k, 0.3 * k + 6.283 - (k % 3 ? 0 : 0.5)); c.stroke(); } } }, // tree rings: memory
  { name: "SurgeGrowth", years: "2026 - now", bg: "#8a6414", ink: "#1c1408", mark: (c) => { c.lineWidth = 20; c.lineCap = "round"; for (let k = 0; k < 5; k++) { c.beginPath(); for (let x = -170; x <= 170; x += 6) { const u = (x + 170) / 340, y = 110 - k * 26 - Math.pow(u, 2.2) * (70 + k * 38) + Math.sin(u * 9 + k) * 7; if (x === -170) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); } } }, // a swell, rising
];

export async function fort(land: Land): Promise<Isle> {
  const s = new Site("fort", land, 9), { group: g } = s, Y = 23.9, Z = 60;
  const P = "modular_fort_01", put = (pick: string, v: Spot[]) => plant(g, P, v, { split: true, pick: [pick] });
  await document.fonts?.load(`400 100px ${flagFont()}`).catch(() => undefined);
  const q = Math.PI / 2, wall: Spot[] = [-29.1, -14.55, 0, 14.55, 29.1].map((x) => ({ x, y: Y - 0.4, z: Z, ry: q }));
  const box: [number, number, number, number] = [-130, -130, 130, 140];
  await Promise.all([
    put("wall_thick_straight_02", wall),
    put("tower_round", [{ x: -44, y: Y - 1.2, z: Z - 2, ry: 0.4 }, { x: 44, y: Y - 1.2, z: Z - 2, ry: 2.1 }, { x: 4, y: Y - 0.2, z: 14, ry: 1, s: 1.35, sy: 1.5 }]),
    put("wall_thin_straight_02", [{ x: -44, y: Y - 0.6, z: Z - 17 }, { x: 44, y: Y - 0.6, z: Z - 17 }, { x: -44, y: Y - 0.4, z: Z - 32 }, { x: 44, y: Y - 0.6, z: Z - 32 }]),
    plant(g, "cannon_01", [-21.8, -7.3, 7.3, 21.8].map((x) => ({ x, y: Y + 7.55, z: Z + 0.9, s: 1.25 })).concat([{ x: -10, y: Y, z: Z + 6.5, s: 1.25 }])),
    plant(g, "coastal_cliff_02", [{ x: -34, y: -2.5, z: 82, s: 2.1, ry: 0.12 }, { x: 40, y: -3, z: 84, s: 2, ry: -0.1 }, { x: 88, y: -3, z: 42, s: 2.1, ry: 1.25 }, { x: -88, y: -3, z: 40, s: 2.1, ry: -1.2 }]),
    plant(g, "rock_face_01", s.scatter(26, box, (x, z, h) => h > -5 && h < 1 && z < 40, [2, 5], 12, 0.4, 0.4), {}),
    plant(g, "rock_moss_set_01", s.scatter(60, box, (x, z, h) => h > -3 && h < 24 && z > 20 && !(z > 34 && z < 96 && Math.abs(x) < 60 && h > 6), [1, 3.6], 4, 0.1, 0.8), { split: true }),
    plant(g, "tree", s.scatter(26, box, (x, z, h, k) => h > 21 && k < 0.5 && z < 24 && Math.hypot(x - 4, z - 14) > 16, [0.5, 0.85], 6), { split: true, sway: 1.6 }),
    plant(g, "wooden_barrels_01", [{ x: 9, y: Y, z: Z + 5.4 }, { x: 24, y: Y, z: Z + 5 }], { split: true, pick: ["barrel01"] }),
    plant(g, "wooden_crate_01", [{ x: 10.4, y: Y, z: Z + 5.8, s: 1.4, ry: 0.4 }, { x: -25, y: Y, z: Z + 5, s: 1.4, ry: 1.1 }]),
  ]);
  const items: Shot[] = [], torches: THREE.Group[] = [];
  JOBS.forEach((j, i) => {
    const x = (i - 1) * 14.55;
    const t = canvasTexture(512, 1024, (c) => {
      c.fillStyle = j.bg; c.fillRect(0, 0, 512, 1024); c.fillStyle = c.strokeStyle = j.ink; c.lineWidth = 7; c.strokeRect(34, 34, 444, 956);
      c.save(); c.translate(256, 356); c.scale(0.98, 0.98); j.mark(c); c.restore();
      c.textAlign = "center"; let px = 132; do { c.font = `400 ${px}px ${flagFont()}`; px -= 4; } while (c.measureText(j.name).width > 404); c.fillText(j.name, 256, 746); c.font = `400 54px ${flagFont()}`; c.fillText(j.years, 256, 840);
    });
    const b = cloth(t, 3.7, 7.1, { wind: 0.85, tatter: 0.32, seed: 11 + i }); b.position.set(x, Y + 4.55, Z + 2.75); g.add(b);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.3, 8).rotateZ(q), new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.7, metalness: 0.5 })); rod.position.set(x, Y + 8.1, Z + 2.75); rod.castShadow = true; g.add(rod);
    for (const d of i === 2 ? [-1, 1] : [-1]) { const l = lamp(0xff8a2e, 62, 17, 2.6); l.position.set(x + d * 7.27, Y + 3.9, Z + 3.2); g.add(l); torches.push(l); }
    items.push({ p: [x + 3.4, Y + 2.5, Z + 13.2], l: [x + 0.9, Y + 4.5, Z + 2.7], fov: 42, dof: 0.18 });
  });
  await plant(g, "wooden_lantern_01", torches.map((l) => ({ x: l.position.x, y: l.position.y - 0.42, z: l.position.z - 0.06, s: 1.9 })));
  await captain("hat", 8.6, Y + 8.05, Z + 1.0, 0.25, g); // on the wall, holding on to his cap
  const rain = specks(9000, [60, 30, 60], { color: 0xa9c4dc, power: 0.2, size: 0.3, vel: [5, -34, 3], wander: 0, streak: true }); g.add(rain);
  // beacons on the towers, and the sea coming over the rocks
  const fires: { l: Flame; h: THREE.Sprite; p: number }[] = []; for (const [x, y, z, k] of [[-44, Y + 12.6, Z - 2, 1], [44, Y + 12.6, Z - 2, 1], [4, Y + 19.4, 14, 1.3]]) { const l = new Flame(0xff7a22, 900 * k, 74, 1.55); l.position.set(x, y + 1.4, z); g.add(l); const h = halo(0xff8a34, 15 * k, 1.9); h.position.copy(l.position); g.add(h); const sp = specks(90, [2.2, 6, 2.2], { color: 0xff7a22, power: 8, size: 0.34, vel: [1.6, 5.2, 0.3], wander: 0.3, soft: true }); sp.position.set(x, y, z); g.add(sp); const sm = plume(12, 26, 1.6, 9, { dark: [0.16, 0.16, 0.18], hot: [1.6, 0.4, 0.05], drift: 26, speed: 0.07, alpha: 0.4 }); sm.position.set(x, y + 1.5, z); g.add(sm); fires.push({ l, h, p: 900 * k }); }
  const surf = [-1, 0, 1].map((k) => { const q = plume(9, 11, 3, 11, { dark: [1.5, 1.6, 1.7], drift: 5, speed: 0.16, alpha: 0.42 }); q.position.set(k * 44 + 6, -1, 104 - Math.abs(k) * 5); g.add(q); return q; });
  let next = 5, flash = 0, struck = -9;
  const me: Isle = {
    id: "fort", group: g, items, arrive: { p: [-30, 8, 148], l: [5, 25.5, 56], fov: 42 }, moor: { x: 26, z: 168, heading: -0.35 },
    update(t, dt, _i, cam) {
      torches.forEach((l) => l.userData.flicker(t)); fires.forEach((f, i) => { const k = 0.82 + 0.18 * Math.sin(t * 7.3 + i * 2) * Math.sin(t * 4.1 + i); f.l.intensity = f.p * k; f.h.material.opacity = k; }); surf.forEach((q, i) => { q.scale.y = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.55 + i * 2.2)); });
      const wet = me.near ?? 0; rain.visible = wet > 0.02; (rain.material as THREE.ShaderMaterial).uniforms.k.value = wet; // the storm stays over its own water
      if (cam) rain.position.set(cam.x - g.position.x, cam.y - 17, cam.z - g.position.z);
      if (t > next) { flash = 1; struck = t; next = t + 5 + Math.random() * 9; }
      flash = damp(flash, 0, 3.4, dt); const since = t - struck, echo = Math.max(0, 1 - Math.abs(since - 0.34) * 9) * 0.45; // one stroke, one soft echo
      U.uFlash.value = me.still ? 0 : (flash * Math.min(1, since * 24) + echo) * 1.25 * (me.near ?? 0);
    },
  };
  return me;
}
