import * as THREE from "three";
import { model, texture } from "../assets";
import { weather } from "../shared";
import { plant, type Spot } from "../kit";
import { Beam } from "../lights";
import { captain } from "../crew";
import type { Land } from "../land";
import { beam, specks } from "../fx";
import { canvasTexture, halo, lamp, Site, type Isle } from "./common";

export async function harbour(land: Land): Promise<Isle> {
  const s = new Site("harbour", land, 57), { group: g } = s, q = Math.PI / 2;
  // the light, on its cape
  const L = { x: 94, z: -6, y: s.y(94, -6) }, prof = [[4.3, 0], [4.1, 1], [3.75, 4], [3.2, 11], [2.75, 18], [2.6, 21.2], [3.5, 21.8], [3.5, 22.2], [2.5, 22.25]].map(([r, y]) => new THREE.Vector2(r, y));
  const plaster = weather(new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.92 }), (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `{ vec3 P=vAirPos; float h=P.y-${L.y.toFixed(2)}; float a=atan(P.z+${(0).toFixed(1)},P.x); vec2 u=vec2(P.x*.6+P.z*.6,h*.35); float st=fbm(vec2(u.x*3.,h*.22)), ch=fbm(u*5.); float band=step(7.4,h)*step(h,13.2); vec3 c=mix(diffuseColor.rgb,vec3(.42,.075,.05),band); c*=.45+.75*st; c=mix(c,vec3(.24,.21,.18),smoothstep(.56,.62,ch)*.8); diffuseColor.rgb=c*(1.-.4*smoothstep(3.,0.,h)); }`); }, "plaster");
  const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), plaster); tower.position.set(L.x, L.y - 0.4, L.z); tower.castShadow = tower.receiveShadow = true; tower.layers.enable(1); g.add(tower);
  const own = (m: THREE.MeshStandardMaterial, grain: number, edit?: Parameters<typeof weather>[1], key = "") => { m.userData.grain = grain; return weather(m, edit, key); };
  const iron = own(new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.55, metalness: 0.7 }), 0.008);
  const put = (geo: THREE.BufferGeometry, y: number) => { const m = new THREE.Mesh(geo, iron); m.position.set(L.x, L.y + y, L.z); m.castShadow = true; m.layers.enable(1); g.add(m); return m; };
  put(new THREE.ConeGeometry(2.3, 1.7, 20), 26.1); put(new THREE.SphereGeometry(0.28, 12, 8), 27.1); put(new THREE.TorusGeometry(3.4, 0.05, 6, 40).rotateX(q), 23); put(new THREE.TorusGeometry(3.4, 0.05, 6, 40).rotateX(q), 22.5);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283, m = put(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), 23.7); m.position.x += Math.cos(a) * 1.75; m.position.z += Math.sin(a) * 1.75; const r = put(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5), 22.4); r.position.x += Math.cos(a) * 3.4; r.position.z += Math.sin(a) * 3.4; }
  const eye = halo(0xffe2ae, 15, 3.4); eye.position.set(L.x, L.y + 23.6, L.z); g.add(eye);
  const turn = new THREE.Group(); turn.position.copy(eye.position); g.add(turn);
  for (const k of [0, Math.PI]) { const b = beam(330, 1.1, 17, 0xffdca4, 0.17); b.rotation.y = k; turn.add(b); }
  const spot = new Beam(0xffdca4, 5200, 420, 0.075, 0.7, 1.15); spot.aim.position.set(0, -26, 300); turn.add(spot, spot.aim);
  // the pier runs out from the quay towards you
  const deck: Spot[] = [], lampSpots: [number, number][] = [], pz = 47;
  for (let i = 0; i < 12; i++) deck.push({ x: -8, y: -1.1, z: pz + i * 3.1, ry: 0 });
  const pierTop = 2.16;
  await plant(g, "modular_wooden_pier", deck, { split: true, pick: ["section_01", "section_03", "section_02"] });
  for (let i = 0; i < 6; i++) lampSpots.push([-8 + (i % 2 ? 1.25 : -1.25), pz + 1 + i * 6.4]);
  const lamps: THREE.Group[] = [], lk: Spot[] = [];
  const addLamp = (x: number, y: number, z: number, p = 36, d = 17) => { const l = lamp(0xff9b45, p, d, 1.5); l.position.set(x, y, z); g.add(l); lamps.push(l); lk.push({ x, y: y - 0.36, z, s: 1.75, ry: x }); };
  for (const [x, z] of lampSpots) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 7), own(new THREE.MeshStandardMaterial({ color: 0x31271d, roughness: 1 }), 0.03)); post.position.set(x, pierTop + 1.1, z); post.castShadow = true; post.layers.enable(1); g.add(post); addLamp(x, pierTop + 2.7, z); }
  const E = { x: -8, z: pz + 34 };
  // a board, a table and a light at the very end
  const board = canvasTexture(560, 760, (c) => { c.fillStyle = "#15191a"; c.fillRect(0, 0, 560, 760); c.fillStyle = "rgba(255,255,255,.035)"; for (let i = 0; i < 40; i++) c.fillRect(Math.random() * 560, Math.random() * 760, 160, 3 + Math.random() * 22); const f = getComputedStyle(document.documentElement).getPropertyValue("--font-fell"); c.fillStyle = "#eee8d8"; c.textAlign = "center"; c.font = `italic 400 206px ${f}`; c.fillText("Send", 280, 270); c.fillText("word.", 280, 440); c.lineWidth = 5; c.strokeStyle = "#eee8d8"; c.beginPath(); c.moveTo(130, 570); c.quadraticCurveTo(280, 640, 430, 562); c.moveTo(430, 562); c.lineTo(392, 556); c.moveTo(430, 562); c.lineTo(408, 594); c.stroke(); });
  const cb = (await model("standing_chalkboard_01")).clone(true); cb.position.set(E.x + 0.72, pierTop, E.z + 0.2); cb.rotation.y = 0.22; g.add(cb);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.02), weather(new THREE.MeshStandardMaterial({ map: board, emissive: 0xffc890, emissiveMap: board, emissiveIntensity: 0.5, roughness: 0.95 }))); face.position.set(0.005, 0.86, 0.262); face.rotation.x = -0.2; cb.add(face);
  addLamp(E.x - 0.85, pierTop + 0.95, E.z + 0.35, 11, 9); addLamp(E.x - 26, s.y(E.x - 26, 30) + 2.2, 30, 26, 18); addLamp(E.x + 22, s.y(E.x + 22, 27) + 2.2, 27, 26, 18);
  const B: [number, number, number, number] = [-170, -170, 150, 60], clear = (x: number, z: number) => Math.hypot(x - L.x, z - L.z) > 9 && Math.hypot(x + 8, z - 30) > 17;
  await Promise.all([
    plant(g, "wooden_lantern_01", lk), plant(g, "wooden_crate_01", [{ x: E.x - 0.85, y: pierTop, z: E.z + 0.3, s: 1.5, ry: 0.3 }]),
    plant(g, "wooden_barrels_01", [{ x: E.x - 1, y: pierTop, z: E.z - 6 }, s.on(-20, 34), s.on(-21.2, 34.6), s.on(8, 33)], { split: true, pick: ["barrel01"] }),
    plant(g, "wooden_crate_02", [s.on(-18.4, 33, { s: 1.4, ry: 0.6 }), s.on(10, 32.4, { s: 1.4, ry: 2 }), { x: E.x + 0.9, y: pierTop, z: E.z - 9.6, s: 1.3, ry: 0.2 }]),
    plant(g, "modular_fort_01", [{ x: -8, y: 1.4, z: 9, ry: q }, { x: -22.4, y: 1.2, z: 9.6, ry: q }, { x: 6.4, y: 1.2, z: 9.4, ry: q }], { split: true, pick: ["wall_thin_gate_01"] }),
    plant(g, "coastal_cliff_02", [{ x: 100, y: -2, z: 34, s: 1.9, ry: 0.1 }, { x: 128, y: -2, z: 6, s: 2, ry: 1.3 }]),
    plant(g, "tree", s.scatter(330, B, (x, z, h, k) => h > 5 && k < 1.2 && clear(x, z), [0.6, 1.25], 3.4, 0.2, 0.12), { split: true, sway: 0.5, cut: 1500, from: [-20, 90] }),
    plant(g, "rock_moss_set_01", s.scatter(80, B, (x, z, h) => h > -3 && h < 8 && clear(x, z), [0.6, 2.6], 4, 0.15, 0.8), { split: true }),
  ]);
  const boat = (await model("dutch_ship_medium")).clone(true); boat.position.set(-46, -0.2, 78); boat.rotation.set(0, -0.35, 0.02); g.add(boat); addLamp(-34, 8.4, 82, 30, 20);
  await captain("sit", E.x - 1.06, pierTop + 0.02, E.z - 1.9, -Math.PI / 2 - 0.25, g); // waiting, feet over the edge, looking out
  // a notice someone nailed up
  const mug = await new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "/me/dayoff.webp"; });
  const css = getComputedStyle(document.documentElement), flag = css.getPropertyValue("--font-flag") || "serif", fell = css.getPropertyValue("--font-fell") || "serif"; await document.fonts?.load(`400 90px ${flag}`).catch(() => undefined);
  const wanted = canvasTexture(840, 1160, (c) => {
    c.fillStyle = "#d9c59a"; c.fillRect(0, 0, 840, 1160); for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(92,58,20,${Math.random() * 0.07})`; c.beginPath(); c.arc(Math.random() * 840, Math.random() * 1160, 10 + Math.random() * 120, 0, 7); c.fill(); } for (const [x, y] of [[0, 0], [840, 0], [0, 1160], [840, 1160]]) { const g = c.createRadialGradient(x, y, 0, x, y, 460); g.addColorStop(0, "rgba(60,32,8,.5)"); g.addColorStop(1, "rgba(60,32,8,0)"); c.fillStyle = g; c.fillRect(0, 0, 840, 1160); }
    c.fillStyle = "#241508"; c.textAlign = "center"; c.font = `400 176px ${flag}`; c.fillText("Wanted", 420, 176); if (mug) { c.save(); c.globalCompositeOperation = "multiply"; c.drawImage(mug, 118, 226, 604, 604 * (mug.naturalHeight / mug.naturalWidth)); c.restore(); } c.strokeStyle = "#241508"; c.lineWidth = 5; c.strokeRect(118, 226, 604, 660);
    c.font = `400 82px ${flag}`; c.fillText("Aryan Shaw", 420, 972); c.font = `italic 400 37px ${fell}`; c.fillText("Last seen on his day off.", 420, 1030); c.fillText("Reward: one interesting problem.", 420, 1080);
  });
  const N = { x: E.x + 1.0, z: E.z - 5.2 }, bill = new THREE.Group(); bill.position.set(N.x, pierTop, N.z); bill.rotation.y = -0.42; g.add(bill); const oak = own(new THREE.MeshStandardMaterial({ map: texture("/t/old_planks_02.webp", true), color: 0x8a6f52, roughness: 0.95 }), 0.02);
  for (const x of [-0.62, 0.62]) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.35, 0.11), oak); q.position.set(x, 1.12, 0); q.castShadow = true; q.layers.enable(1); bill.add(q); } for (let k = 0; k < 5; k++) { const q = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.27, 0.05), oak); q.position.set(0, 1.04 + k * 0.285, 0.06); q.rotation.z = (k % 2 ? 1 : -1) * 0.008; q.castShadow = q.receiveShadow = true; q.layers.enable(1); bill.add(q); }
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.35, 10, 12), weather(new THREE.MeshStandardMaterial({ map: wanted, roughness: 0.94, side: THREE.DoubleSide }))); { const p = paper.geometry.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.49, y = p.getY(i) / 0.675; p.setZ(i, 0.05 * Math.max(0, x * 0.6 - y - 0.75) + 0.008 * Math.sin(y * 5)); } paper.geometry.computeVertexNormals(); } paper.position.set(0, 1.6, 0.105); paper.rotation.z = 0.025; paper.receiveShadow = true; bill.add(paper); addLamp(N.x + 0.95, pierTop + 2.35, N.z + 0.75, 13, 8);
  const motes = specks(140, [40, 5, 50], { color: 0x7fe9ff, power: 2.4, size: 0.05, vel: [0.12, 0.05, 0.1], wander: 1, blink: 0.7 }); motes.position.set(-8, 0, 74); g.add(motes);
  return {
    id: "harbour", group: g, arrive: { p: [-23, 2.7, 97], l: [21, 11.2, 14], fov: 44 }, moor: { x: 24, z: 122, heading: -0.7 },
    items: [{ p: [E.x + 1.7, pierTop + 1.5, E.z + 4.3], l: [E.x + 0.35, pierTop + 1.0, E.z], fov: 44, dof: 0.3 }, { p: [N.x - 0.55, pierTop + 1.72, N.z + 2.55], l: [N.x + 0.12, pierTop + 1.56, N.z], fov: 42, dof: 0.2 }],
    update(t) { turn.rotation.y = t * 0.32; lamps.forEach((l) => l.userData.flicker(t)); boat.position.y = -0.2 + Math.sin(t * 0.7) * 0.12; boat.rotation.z = 0.02 + Math.sin(t * 0.55) * 0.012; },
  };
}
