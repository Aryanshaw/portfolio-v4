import * as THREE from "three";
import { model } from "../assets";
import { rng, weather } from "../shared";
import { plant, type Spot } from "../kit";
import { Beam } from "../lights";
import { captain, seatOf } from "../crew";
import type { Land } from "../land";
import { beam, specks } from "../fx";
import { lamp, Site, type Isle, type Shot } from "./common";
import { Bits } from "./dress";
import { book, library, litter, loose, overgrown, spread, stand } from "./library";

/** Titles, broken for the page. */
const BOOKS: [string[], string][] = [
  [["Async / await", "isn't enough"], "I"], [["Any system", "library on", "AWS Lambda"], "II"], [["Postgres to", "ClickHouse"], "III"], [["Raw Airbyte data", "to clean", "dbt models"], "IV"], [["ClickHouse", "queries in", "parallel"], "V"],
];
const fell = () => getComputedStyle(document.documentElement).getPropertyValue("--font-fell") || "serif";

export async function pages(land: Land): Promise<Isle> {
  const s = new Site("pages", land, 45), { group: g } = s, C = { x: 0, z: 22 }, S = { x: 0, z: 14 }, floor = (x: number, z: number) => land.drawn("pages", x, z), pause = () => new Promise((q) => setTimeout(q));
  await document.fonts?.load(`italic 400 90px ${fell()}`).catch(() => undefined);
  const Y = s.y(C.x, C.z - 7), eye: [number, number] = [3.6, 37.6], sit = { a: 0.8, R: 6.86, x: C.x + Math.sin(0.8) * 6.86, z: C.z - 8.6 + Math.cos(0.8) * 6.86 };
  // they were set out in an arc once; frost and roots have had opinions since
  const spots = ([[-1.2, 9.3, -0.12], [-0.6, 11.0, 0.1], [0.03, 10.3, -0.06], [0.52, 11.6, 0.02], [1.2, 9.9, 0.12]] as const).map(([a, q, turn]) => ({ x: S.x + Math.sin(a) * q, z: S.z + 1 + Math.cos(a) * q, a: a * 0.86 + turn }));
  const glade = (x: number, z: number) => 13.4 + 1.8 * Math.sin(Math.atan2(x, z - S.z) * 3 + 1) + 1.1 * Math.sin(Math.atan2(x, z - S.z) * 7), away = (x: number, z: number, q: number) => Math.hypot(x - sit.x, z - sit.z) > q && spots.every((p) => Math.hypot(x - p.x, z - p.z) > q) && spots.every((p) => Math.hypot(x - p.x - Math.sin(p.a) * 2, z - p.z - Math.cos(p.a) * 2) > q * 0.9);
  const open = (x: number, z: number, k = 0) => Math.hypot(x - S.x, z - S.z) > glade(x, z) + k && !(Math.abs(x - eye[0] * 0.6) < 5.5 && z > 22 && z < 140), seen = (x: number, z: number, q: number) => { const ah = eye[1] - z; if (ah > 0 && z > S.z - 2 && Math.abs(x - eye[0] + ah * 0.15) < ah * 0.47 + q * 0.4) return false; return spots.every((p) => { const t = Math.max(0, Math.min(5, (x - p.x) * Math.sin(p.a) + (z - p.z) * Math.cos(p.a))); return Math.hypot(x - p.x - Math.sin(p.a) * t, z - p.z - Math.cos(p.a) * t) > q; }); }, wood = (x: number, z: number) => seen(x, z, 4) && open(x, z, 2.4) && Math.hypot(x - eye[0], z - eye[1]) > 9.5, B: [number, number, number, number] = [-170, -170, 170, 150];
  const L = await library(g, S, floor, (x, z) => away(x, z, 1.35)); await pause();
  const items: Shot[] = [], lamps: THREE.Group[] = [], kitl: Spot[] = [], light = (x: number, y: number, z: number, p: number, d: number, size: number, k: number, ry = 0) => { const l = lamp(0xffa552, p, d, size); l.position.set(x, y, z); g.add(l); lamps.push(l); kitl.push({ x, y: y - 0.13 * k, z, s: k, ry }); };
  const covers = new Bits(), tilt = [0.5, 0.46, 0.52, 0.44, 0.5], sheets: THREE.Texture[] = [];
  for (const [i, p] of spots.entries()) {
    const y = floor(p.x, p.z), at = (f: number, k: number): [number, number] => [p.x + Math.sin(p.a) * f + Math.cos(p.a) * k, p.z + Math.cos(p.a) * f - Math.sin(p.a) * k]; stand(i, L, p.x, y, p.z, p.a, tilt[i]);
    const t = spread(...BOOKS[i], fell(), i); sheets.push(t); const bk = new THREE.Mesh(book(i), weather(new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide }))); bk.position.set(p.x + Math.sin(p.a) * 0.12, y + 1.165, p.z + Math.cos(p.a) * 0.12); bk.rotation.set(tilt[i], p.a, 0, "YXZ"); bk.scale.setScalar(1.12); bk.receiveShadow = false; /* the light comes in so low that a shadow here is only stripes across the words */ g.add(bk); bk.updateMatrix();
    { const q = new THREE.BoxGeometry(1.45, 0.03, 0.96); q.applyMatrix4(new THREE.Matrix4().makeTranslation(0, -0.022, 0).premultiply(bk.matrix)); covers.add(q, i % 2 ? [0.16, 0.06, 0.035] : [0.1, 0.075, 0.05]); const rib = new THREE.BoxGeometry(0.022, 0.004, 0.5); rib.applyMatrix4(new THREE.Matrix4().makeTranslation(0.03, 0.062, 0.32).premultiply(bk.matrix)); covers.add(rib, [0.3, 0.02, 0.015]); }
    const [lx, lz] = at([0.15, 0.55, -0.1, 0.35, 0.5][i], [-1.3, -1.18, -1.4, -1.22, 1.35][i]); light(lx, floor(lx, lz) + 0.39, lz, 17, 8, 0.8, 3, i * 1.3);
    const [px, pz] = at(2.85, 0.1), [qx, qz] = at(0, -0.32); items.push({ p: [px, y + 2.5, pz], l: [qx, y + 1.42, qz], fov: 40, dof: 0.5, shut: true, tag: 0.62 }); await pause();
  }
  light(S.x - 6.45, 16.36, S.z - 7.42, 30, 14, 1.0, 2.6); light(5.3, 17.9, 8.7, 20, 12, 1.0, 2.6, 1); // one left on a shelf, one let down from the fig
  covers.pole([5.3, 18.2, 8.7], [5.9, 25.2, 7.4], 0.016, 0.016, [0.12, 0.1, 0.06], 5);
  { const m = covers.done(g); m.castShadow = m.receiveShadow = false; } L.finish(); await pause();
  const r = rng(9), near = (n: number, f: () => [number, number], ok: (x: number, z: number) => boolean) => { const o: { x: number; y: number; z: number }[] = []; for (let k = 0; k < n * 6 && o.length < n; k++) { const [x, z] = f(); if (ok(x, z)) o.push({ x, y: floor(x, z), z }); } return o; }, polar = (q0: number, q1: number): [number, number] => { const a = r() * 6.283, q = q0 + (q1 - q0) * r(); return [S.x + Math.sin(a) * q, S.z + Math.cos(a) * q]; };
  litter([...near(420, () => { const p = spots[Math.floor(r() * 5)], a = r() * 6.283, q = 0.75 + 2.6 * r() * r(); return [p.x + Math.sin(a) * q, p.z + Math.cos(a) * q]; }, () => true), ...near(420, () => polar(6, 15), (x, z) => Math.sin(x * 1.3) + Math.sin(z * 1.1 + x * 0.4) > 0.1)], g);
  const lie = near(22, () => polar(6.6, 11.5), (x, z) => away(x, z, 1.2)).map((q) => new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y + 0.06, q.z), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.16, r() * 6.283, (r() - 0.5) * 0.16, "YXZ")), new THREE.Vector3(1, 1, 1))), blank = spread(null, "", fell(), 9);
  const drift = loose(blank, lie, [[-3.4, 11.6, 20], [2.6, 11.6, 24], [-7, 11.8, 24.5], [6.2, 12, 14], [0.6, 12.4, 6], [-5, 12.4, 9]], g);
  await pause();
  const she = (await model("gothic_statue")).clone(true); she.position.set(C.x, Y + 1.36, C.z - 8); she.scale.setScalar(3.7); she.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const q = (m.material as THREE.MeshStandardMaterial).clone(); q.metalness = 0; q.metalnessMap = null; q.color.set(0.74, 0.84, 0.88); q.roughness = 1; m.material = overgrown(q, 0.8); m.renderOrder = -1; }); g.add(she);
  const ring = await plant(g, "modular_fort_01", [{ x: C.x, y: Y - 11.9, z: C.z - 8.6, s: 1 }], { split: true, pick: ["tower_round"] }); for (const m of ring) { m.material = overgrown((m.material as THREE.MeshStandardMaterial).clone(), 0.9); m.renderOrder = -1; }
  const all: Promise<unknown>[] = []; for (const go of [
    () => plant(g, "Lantern_01", kitl),
    () => plant(g, "tree", [...s.scatter(460, B, (x, z, h, k) => h > 2.6 && k < 1.4 && wood(x, z), [0.7, 1.9], 3.3, 0.2, 0.2), { x: 7.4, y: 21.4, z: 5.2, s: 1.5, ry: 1, rz: 0.12 }, { x: 9.4, y: 22, z: 2.4, s: 1.35, ry: 2.6, rz: -0.18 }, { x: 4.6, y: 22.6, z: 3.4, s: 1.15, ry: 4.1, rx: -0.14 }], { split: true, sway: 0.3, cut: 1500, from: [4, 40], shadow: "leaves" }),
    () => plant(g, "palm", s.scatter(46, B, (x, z, h, k) => h > 1.6 && h < 14 && k < 0.5 && wood(x, z), [0.8, 1.3], 7, 0.05, 0.25), { split: true, sway: 0.8, lod: "palm_far" }),
    () => plant(g, "pachira_aquatica_01", s.scatter(84, [-38, -18, 38, 60], (x, z, h, k) => h > 2 && k < 0.9 && wood(x, z), [2, 4.4], 2.6, 0.05, 0.2), { split: true, sway: 0.5, cut: 60, shadow: false, reflect: false }),
    () => plant(g, "fern_02", [...s.scatter(130, [-34, -6, 34, 60], (x, z, h, k) => h > 1.7 && k < 0.9 && open(x, z, -2.2) && away(x, z, 2.2), [1.2, 3.2], 0.9, 0.05, 0.3), ...s.scatter(46, [-13, 3, 13, 36], (x, z) => { const d = Math.hypot(x - S.x, z - S.z); return d > 5 && (d < 5.9 || d > 8.6) && d < 12.4 && away(x, z, 1.7) && !(Math.abs(x - 2.5) < 2.4 && z > 24); }, [0.7, 1.9], 0.8, 0.05, 0.3)], { split: true, sway: 0.3, cut: 38, shadow: false, reflect: false }),
    () => plant(g, "calathea_orbifolia_01", s.scatter(64, [-26, -4, 26, 46], (x, z, h) => h > 2 && open(x, z, -1.4) && seen(x, z, 2.6) && away(x, z, 2.3), [1.3, 3.0], 1.2), { split: true, sway: 0.3, cut: 38, shadow: false, reflect: false }),
    () => plant(g, "grove", s.scatter(130, [-34, -14, 34, 74], (x, z, h, k) => h > 2 && k < 0.8 && open(x, z, -0.4) && seen(x, z, 2.8) && away(x, z, 2.4), [0.35, 1.0], 1.3, 0.2, 0.2), { split: true, sway: 0.25, cut: 160, reflect: false, pick: ["scrub_0", "scrub_1", "scrub_0"] }),
    () => plant(g, "grove", [[-92, 11.2, 15.0, 0.42], [-60, 9.86, 14.6, 0.5], [-41, 9.84, 16.2, 0.4], [-23, 9.86, 15.6, 0.46], [24, 9.84, 16.6, 0.36], [59, 9.84, 13.4, 0.55], [77, 9.84, 13.2, 0.5], [-77, 9.84, 13.9, 0.44]].map(([a, q, y, k], i) => ({ x: S.x + Math.sin(a / 57.3) * q, y, z: S.z - Math.cos(a / 57.3) * q, ry: -a / 57.3 + (i % 2) * Math.PI, s: k })), { split: true, sway: 0.1, cut: 160, reflect: false, pick: ["vine_0", "vine_1"] }),
    () => plant(g, "anthurium_botany_01", s.scatter(50, [-22, -2, 22, 46], (x, z, h) => h > 2 && open(x, z, -1.8) && seen(x, z, 2.6) && away(x, z, 2.2), [1.2, 2.6], 1.4), { split: true, sway: 0.4, cut: 40, shadow: false, reflect: false }),
    () => plant(g, "rock_moss_set_01", s.scatter(60, B, (x, z, h) => h > -2 && h < 30 && open(x, z, 1), [0.5, 2], 4, 0.15, 0.7), { split: true }),
  ]) { all.push(go()); await pause(); } await Promise.all(all); // sown one kind at a time: finding room for five hundred trees takes a moment
  const flies = specks(170, [30, 6, 34], { color: 0xffc46a, power: 5, size: 0.05, vel: [0.2, 0.1, 0.15], wander: 1.3, blink: 0.8 }); flies.position.set(C.x, Y - 0.6, C.z - 2); g.add(flies);
  { const { a, x, z } = sit, y = floor(x + Math.sin(a) * 0.44, z + Math.cos(a) * 0.44) - 0.004; await plant(g, "wooden_crate_01", [seatOf(x, y, z, a + 0.05, 1.75)]); await captain("read", x, y, z, a, g, floor); } // reading, allegedly, his back to the wall
  // the low sun finds one way in over the wall, and she stands in it
  const sun = new Beam(0xffcb98, 3000, 70, 0.25, 0.9, 1.4); sun.position.set(S.x + 25, Y + 20, S.z - 7); sun.aim.position.set(S.x - 1, Y + 2.6, S.z + 3); g.add(sun, sun.aim);
  const air: THREE.Object3D[] = []; for (const [x, y, z, ax, az, q, k] of [[25, 20, -7, -1, 3, 3.0, 0.4], [22, 23, -14, -5, 6, 1.3, 0.95], [27, 20, 2, 3, 12, 1.1, 0.8]]) { const b = beam(62, 0.5, q * 1.45, 0xffc080, k); b.position.set(S.x + x, Y + y, S.z + z); g.add(b); b.lookAt(new THREE.Vector3(S.x + ax, Y, S.z + az).add(g.position)); air.push(b); }
  const motes = specks(150, [13, 9, 11], { color: 0xffcf96, power: 0.9, size: 0.03, vel: [0.05, -0.03, 0.04], wander: 0.6 }); motes.position.set(S.x + 4, Y, S.z + 1); g.add(motes);
  // no water can be seen from the glade, so while you are in it nothing here is drawn a second time for the mirror
  let within = false; const twice: THREE.Object3D[] = [], mirror = (cam?: THREE.Vector3) => { const now = !!cam && Math.hypot(cam.x - g.position.x - S.x, cam.z - g.position.z - S.z) < 42; if (now === within) return; within = now; if (!twice.length) g.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.layers.isEnabled(1) && o.layers.isEnabled(0)) twice.push(o); }); for (const o of twice) if (now) o.layers.disable(1); else o.layers.enable(1); };
  const isle: Isle = { id: "pages", group: g, items, alone: true, arrive: { p: [eye[0], Y + 1.7, eye[1]], l: [0.5, Y + 2.75, S.z], fov: 46, shut: true }, moor: { x: 8, z: 172, heading: 0 }, update(t, _dt, _item, cam) { mirror(cam); lamps.forEach((l) => l.userData.flicker(t)); drift.visible = !isle.still; } };
  return isle;
}
