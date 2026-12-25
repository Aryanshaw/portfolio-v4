import * as THREE from "three";
import { model } from "../assets";
import { weather } from "../shared";
import { plant, type Spot } from "../kit";
import { Beam } from "../lights";
import { captain } from "../crew";
import type { Land } from "../land";
import { specks } from "../fx";
import { canvasTexture, halo, lamp, Site, type Isle } from "./common";
import { fuse } from "./dress";
import { hut, Joinery, light, Moored, net, sweep, type Pane } from "./quay";
import { banks } from "./wrack";

export async function harbour(land: Land): Promise<Isle> {
  const s = new Site("harbour", land, 57), { group: g } = s, q = Math.PI / 2;
  // the light, on its cape
  const L = { x: 94, z: -6, y: s.y(94, -6) }, prof = [[4.3, 0], [4.1, 1], [3.75, 4], [3.2, 11], [2.75, 18], [2.6, 21.2], [3.5, 21.8], [3.5, 22.2], [2.5, 22.25]].map(([r, y]) => new THREE.Vector2(r, y));
  const plaster = weather(new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.92 }), (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `{ vec3 P=vAirPos; float h=P.y-${L.y.toFixed(2)}; float a=atan(P.z+${(0).toFixed(1)},P.x); vec2 u=vec2(P.x*.6+P.z*.6,h*.35); float st=fbm(vec2(u.x*3.,h*.22)), ch=fbm(u*5.); float band=step(7.4,h)*step(h,13.2); vec3 c=mix(diffuseColor.rgb,vec3(.42,.075,.05),band); c*=.45+.75*st; c=mix(c,vec3(.24,.21,.18),smoothstep(.56,.62,ch)*.8); diffuseColor.rgb=c*(1.-.4*smoothstep(3.,0.,h)); }`); }, "plaster");
  const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), plaster); tower.position.set(L.x, L.y - 0.4, L.z); tower.castShadow = tower.receiveShadow = true; tower.layers.enable(1); g.add(tower);
  const own = (m: THREE.MeshStandardMaterial, grain: number, edit?: Parameters<typeof weather>[1], key = "") => { m.userData.grain = grain; return weather(m, edit, key); };
  const iron = own(new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.55, metalness: 0.7 }), 0.008);
  { const parts: THREE.BufferGeometry[] = [], put = (geo: THREE.BufferGeometry, y: number, x = 0, z = 0) => parts.push(geo.translate(L.x + x, L.y + y, L.z + z)); // gallery and lantern room, one casting
    put(new THREE.ConeGeometry(2.3, 1.7, 20), 26.1); put(new THREE.SphereGeometry(0.28, 12, 8), 27.1); put(new THREE.TorusGeometry(3.4, 0.05, 6, 40).rotateX(q), 23); put(new THREE.TorusGeometry(3.4, 0.05, 6, 40).rotateX(q), 22.5);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283, c = Math.cos(a), e = Math.sin(a); put(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), 23.7, c * 1.75, e * 1.75); put(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5), 22.4, c * 3.4, e * 3.4); }
    const m = new THREE.Mesh(fuse(parts), iron); m.castShadow = true; m.layers.enable(1); g.add(m); }
  const eye = halo(0xffe2ae, 15, 3.4); eye.position.set(L.x, L.y + 23.6, L.z); g.add(eye);
  const turn = new THREE.Group(); turn.position.copy(eye.position); g.add(turn);
  for (const k of [0, Math.PI]) { const b = sweep(330, 1.1, 17, 0xffdca4, 1.15); b.rotation.y = k; turn.add(b); }
  const spot = new Beam(0xffdca4, 5200, 420, 0.075, 0.7, 1.15); spot.aim.position.set(0, -26, 300); turn.add(spot, spot.aim);
  // the pier runs out from the quay towards you
  const deck: Spot[] = [], lampSpots: [number, number][] = [], pz = 47;
  for (let i = 0; i < 12; i++) deck.push({ x: -8, y: -1.1, z: pz + i * 3.1, ry: 0 });
  const pierTop = 2.16;
  await plant(g, "modular_wooden_pier", deck, { split: true, pick: ["section_01", "section_03", "section_02"] });
  lampSpots.push([-9.25, pz + 1], [-6.75, pz + 8], [-9.25, pz + 15], [-9.25, pz + 23.5], [-9.25, pz + 29.8]);
  const lamps: THREE.Group[] = [], lk: Spot[] = [], J = new Joinery(5);
  const addLamp = (x: number, y: number, z: number, p = 36, d = 17, into: THREE.Object3D = g) => { const l = lamp(0xff9b45, p, d, 1.5); l.position.set(x, y, z); into.add(l); lamps.push(l); if (into === g) lk.push({ x, y: y - 0.36, z, s: 1.75, ry: x });
    const [h] = l.children.slice(1) as THREE.Sprite[]; h.layers.set(0); const m = new THREE.Sprite(h.material); m.scale.set(0.9, 7, 1); m.position.y = -1.2; m.layers.set(1); l.add(m); }; // only the water sees this: a flame drawn out into the long broken streak that ripples make of it
  for (const [x, z] of lampSpots) { J.pole([x, -3.5, z], [x, pierTop + 2.36, z], 0.1, 0.07, [0.8, 0.7, 0.6]); addLamp(x, pierTop + 2.7, z); }
  const E = { x: -8, z: pz + 34 }, step = 2.48, low = 2.11; // the sections of deck lie at different heights
  // a board, a table and a light at the very end
  const board = canvasTexture(560, 760, (c) => { c.fillStyle = "#15191a"; c.fillRect(0, 0, 560, 760); c.fillStyle = "rgba(255,255,255,.035)"; for (let i = 0; i < 40; i++) c.fillRect(Math.random() * 560, Math.random() * 760, 160, 3 + Math.random() * 22); const f = getComputedStyle(document.documentElement).getPropertyValue("--font-fell"); c.fillStyle = "#eee8d8"; c.textAlign = "center"; c.font = `italic 400 206px ${f}`; c.fillText("Send", 280, 270); c.fillText("word.", 280, 440); c.lineWidth = 5; c.strokeStyle = "#eee8d8"; c.beginPath(); c.moveTo(130, 570); c.quadraticCurveTo(280, 640, 430, 562); c.moveTo(430, 562); c.lineTo(392, 556); c.moveTo(430, 562); c.lineTo(408, 594); c.stroke(); });
  const cb = (await model("standing_chalkboard_01")).clone(true); cb.position.set(E.x + 0.72, step, E.z + 0.2); cb.rotation.y = 0.22; g.add(cb);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.02), weather(new THREE.MeshStandardMaterial({ map: board, emissive: 0xffc890, emissiveMap: board, emissiveIntensity: 0.5, roughness: 0.95 }))); face.position.set(0.005, 0.86, 0.262); face.rotation.x = -0.2; cb.add(face);
  addLamp(E.x - 0.85, step + 0.95, E.z + 0.35, 11, 9);
  for (const [x, z] of [[-24, 34], [13, 31]]) { const y = s.y(x, z); J.pole([x, y - 0.4, z], [x, y + 2.3, z], 0.1, 0.08, [0.8, 0.7, 0.6]); addLamp(x, y + 2.64, z, 30, 18); }
  { const x = E.x + 1.95, z = E.z - 4.45; J.pole([x - 0.36, pierTop + 2.2, z - 0.98], [x, pierTop + 2.78, z], 0.035, 0.03, [0.8, 0.66, 0.5]); addLamp(x, pierTop + 2.3, z, 9, 8); } // over the notice
  // whoever lives here
  const panes: Pane[] = [], at = (x: number, z: number, ry: number, o?: Parameters<typeof hut>[6]) => hut(J, panes, x, Math.min(s.y(x - 2, z + 2), s.y(x + 2, z + 2)), z, ry, o);
  at(-17, 19, 0.35, { lit: [1, 0.7] }); at(3.5, 15, 0.12, { w: 7.4, d: 5, h: 2.9, lit: [0.75, 1.1], porch: true, tint: [0.75, 0.42, 0.34] }); at(21, 20, -0.25, { lit: [1, 0], tint: [0.55, 0.62, 0.66] }); at(38, 13, -0.35, { w: 4.6, lit: [0.9, 0.5] });
  light(g, panes, (x, z) => land.drawn("harbour", x, z));
  // what they left on the pier when they went in
  J.catch_([-8.5, step, 72], 1.45); J.catch_([-8.52, step, 71.1], 1.66); J.catch_([-8.48, step + 0.24, 71.6], 1.52); J.coil(0.3, 4, [-6.95, step, 80.2]); J.coil(0.3, 4, [-7.1, low, 74.4]); J.coil(0.28, 3, [-8.4, 2.21, 68.6]); J.coil(0.3, 4, [-7.2, low, 65.4]);
  for (const [x, y, z] of [[-9.33, 1.9, 70.4], [-9.36, 1.62, 70.55], [-9.32, 1.7, 70.25], [-9.33, 1.8, 63.3], [-9.35, 1.55, 63.45]]) J.float([x, y, z], 0.13, [0.12, 0.42, 0.36]);
  for (const x of [-22.5, -18.4, -14.3]) J.pole([x, -4, 63 + x * 0.12], [x + 0.08, 3.1, 63 + x * 0.12], 0.1, 0.07, [0.6, 0.55, 0.5]);
  { const n = net(8.2, 2.3, 0.5); n.position.set(-18.4, 1.9, 60.8); n.rotation.y = -0.12; g.add(n); J.rope([[-22.5, 3.05, 60.3], [-20.4, 2.62, 60.55], [-18.4, 3.05, 60.8], [-16.4, 2.62, 61.05], [-14.3, 3.05, 61.3]], 0.03, [1.8, 1.5, 1]); }
  const moored = new Moored(g, [{ x: -12.2, z: 71.6, ry: 0.25, to: [-9.3, 1.75, 75.6] }, { x: -12.9, z: 64.4, ry: 0.42, to: [-9.3, 1.75, 69.2], col: 0xffc9a8 }, { x: -2.4, z: 80.6, ry: -2.2, to: [-6.6, 1.75, 77.4], col: 0xcfe3ff }], (x, z) => land.sea("harbour", x, z));
  g.add(banks([{ x: -30, z: 55, w: 60, h: 5, k: 0.6 }, { x: 18, z: 50, w: 74, h: 7, k: 0.5 }, { x: 66, z: 58, w: 80, h: 8, k: 0.5 }]));
  const B: [number, number, number, number] = [-170, -170, 150, 60], clear = (x: number, z: number) => Math.hypot(x - L.x, z - L.z) > 9 && Math.hypot(x + 8, z - 30) > 17 && Math.hypot(x - 3, z - 15) > 9 && Math.hypot(x + 17, z - 19) > 6 && Math.hypot(x - 21, z - 20) > 6 && Math.hypot(x - 38, z - 13) > 6;
  await Promise.all([
    plant(g, "wooden_lantern_01", lk), plant(g, "wooden_crate_01", [{ x: E.x - 0.85, y: step, z: E.z + 0.3, s: 1.5, ry: 0.3 }]),
    plant(g, "wooden_barrels_01", [{ x: E.x - 0.75, y: low, z: E.z - 6 }, s.on(-20, 34), s.on(-21.2, 34.6), s.on(8, 33)], { split: true, pick: ["barrel01"] }),
    plant(g, "wooden_crate_02", [s.on(-18.4, 33, { s: 1.4, ry: 0.6 }), s.on(10, 32.4, { s: 1.4, ry: 2 }), { x: E.x + 0.75, y: step, z: E.z - 9.6, s: 1.3, ry: 0.2 }]),
    plant(g, "coastal_cliff_02", [{ x: 100, y: -2, z: 34, s: 1.9, ry: 0.1 }, { x: 128, y: -2, z: 6, s: 2, ry: 1.3 }], { reflect: false, shadow: false }),
    plant(g, "tree", s.scatter(330, B, (x, z, h, k) => h > 5 && k < 1.2 && clear(x, z), [0.6, 1.25], 3.4, 0.2, 0.12), { split: true, sway: 0.5, cut: 1500, from: [-20, 90], shadow: "leaves", reflect: false }),
    plant(g, "rock_moss_set_01", s.scatter(46, B, (x, z, h) => h > -3 && h < 8 && clear(x, z), [0.6, 2.6], 4, 0.15, 0.8), { split: true, reflect: false }),
  ]);
  const boat = (await model("dutch_ship_medium")).clone(true); boat.position.set(33, -0.2, 66); boat.rotation.set(0, -0.66, 0.02); boat.traverse((o) => (o.castShadow = false)); g.add(boat); // too far out to throw one on anything
  await captain("hang", -8.76, 2.21, 78.74, -Math.PI / 2, g); // waiting, feet over the edge, looking out
  // a notice someone nailed up
  const mug = await new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = "/me/dayoff.webp"; });
  const css = getComputedStyle(document.documentElement), flag = css.getPropertyValue("--font-flag") || "serif", fell = css.getPropertyValue("--font-fell") || "serif"; await document.fonts?.load(`400 90px ${flag}`).catch(() => undefined);
  const wanted = canvasTexture(840, 1160, (c) => {
    c.fillStyle = "#d9c59a"; c.fillRect(0, 0, 840, 1160); for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(92,58,20,${Math.random() * 0.07})`; c.beginPath(); c.arc(Math.random() * 840, Math.random() * 1160, 10 + Math.random() * 120, 0, 7); c.fill(); } for (const [x, y] of [[0, 0], [840, 0], [0, 1160], [840, 1160]]) { const g = c.createRadialGradient(x, y, 0, x, y, 460); g.addColorStop(0, "rgba(60,32,8,.5)"); g.addColorStop(1, "rgba(60,32,8,0)"); c.fillStyle = g; c.fillRect(0, 0, 840, 1160); }
    c.fillStyle = "#241508"; c.textAlign = "center"; c.font = `400 176px ${flag}`; c.fillText("Wanted", 420, 176); if (mug) { c.save(); c.globalCompositeOperation = "multiply"; c.drawImage(mug, 118, 226, 604, 604 * (mug.naturalHeight / mug.naturalWidth)); c.restore(); } c.strokeStyle = "#241508"; c.lineWidth = 5; c.strokeRect(118, 226, 604, 660);
    c.font = `400 82px ${flag}`; c.fillText("Aryan Shaw", 420, 972); c.font = `italic 400 37px ${fell}`; c.fillText("Last seen on his day off.", 420, 1030); c.fillText("Reward: one interesting problem.", 420, 1080);
  });
  const N = { x: E.x + 1.0, z: E.z - 5.2 }, bill = new THREE.Group(); bill.position.set(N.x, pierTop, N.z); bill.rotation.y = -0.42; g.add(bill); J.move([N.x, pierTop, N.z], -0.42);
  for (const x of [-0.62, 0.62]) J.box(0.11, 2.35, 0.11, [0.42, 0.34, 0.27], [x, 1.12, 0]); for (let k = 0; k < 5; k++) J.box(1.42 + ((k * 7) % 3) * 0.03, 0.27, 0.045, [0.5, 0.38, 0.28], [((k * 5) % 3) * 0.02 - 0.02, 1.04 + k * 0.285, 0.06], [0, 0, (k % 2 ? 1 : -1) * 0.011], 0); J.move([0, 0, 0]); J.done(g);
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.35, 10, 12), weather(new THREE.MeshStandardMaterial({ map: wanted, emissive: 0xffc890, emissiveMap: wanted, emissiveIntensity: 0.1, roughness: 0.94, side: THREE.DoubleSide }))); { const p = paper.geometry.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.49, y = p.getY(i) / 0.675; p.setZ(i, 0.05 * Math.max(0, x * 0.6 - y - 0.75) + 0.008 * Math.sin(y * 5)); } paper.geometry.computeVertexNormals(); } paper.position.set(0, 1.6, 0.105); paper.rotation.z = 0.025; paper.receiveShadow = true; bill.add(paper);
  const motes = specks(140, [40, 5, 50], { color: 0x7fe9ff, power: 1.5, size: 0.028, vel: [0.12, 0.05, 0.1], wander: 1, blink: 0.7 }); motes.position.set(-8, 0, 74); g.add(motes);
  const I: Isle = {
    id: "harbour", group: g, arrive: { p: [-17, 2.4, 92.5], l: [6.5, 5.7, 57.7], fov: 44 }, moor: { x: 24, z: 122, heading: -0.7 },
    items: [{ p: [E.x + 1.7, step + 1.42, E.z + 4.3], l: [E.x + 0.35, step + 0.92, E.z], fov: 44, dof: 0.3, tag: 0.95 }, { p: [N.x - 0.55, pierTop + 1.72, N.z + 2.55], l: [N.x + 0.12, pierTop + 1.56, N.z], fov: 42, dof: 0.2, tag: 1.25 }],
    update(t) { turn.rotation.y = I.still ? 0.5 : t * 0.32; lamps.forEach((l) => l.userData.flicker(I.still ? 0 : t)); if (I.near) moored.update(t, I.still); boat.position.y = -0.2 + Math.sin(t * 0.7) * 0.12; boat.rotation.z = 0.02 + Math.sin(t * 0.55) * 0.012; },
  };
  g.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) m.computeBoundingSphere(); }); // measured with every copy present: warm.ts draws one copy at a time, and the renderer would remember the size of that one
  return I;
}
