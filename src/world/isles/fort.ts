import * as THREE from "three";
import { U, damp, weather } from "../shared";
import { plant, type Spot } from "../kit";
import { captain } from "../crew";
import type { Land } from "../land";
import { plume, specks } from "../fx";
import { along, bluff } from "./bluff";
import { blaze, bursts, downpour, merge, sail, shoal, spar } from "./wrack";
import { Flame } from "../lights";
import { canvasTexture, flagFont, halo, lamp, Site, type Isle, type Shot } from "./common";

type C = CanvasRenderingContext2D;
/** A device for each job, taken from what was built there. */
const JOBS: { name: string; years: string; bg: string; ink: string; mark: (c: C) => void }[] = [
  { name: "Atrean", years: "2023 - 2025", bg: "#6d1f1b", ink: "#ecdcba", mark: (c) => { for (let r = 0; r < 9; r++) for (let k = 0; k < 9; k++) { const on = Math.hypot(k - 4, r - 4) < 4.4; c.globalAlpha = on ? 1 : 0.16; c.fillRect(-171 + k * 38, -171 + r * 38, 27, 27); } c.globalAlpha = 1; } }, // rows, and the ones that answer
  { name: "Instead", years: "2025 - 2026", bg: "#1d3340", ink: "#e6dfc8", mark: (c) => { c.lineWidth = 13; for (let k = 0; k < 7; k++) { c.beginPath(); c.arc(8 * Math.sin(k * 2), 7 * Math.cos(k * 3), 24 + k * 25, 0.3 * k, 0.3 * k + 6.283 - (k % 3 ? 0 : 0.5)); c.stroke(); } } }, // tree rings: memory
  { name: "SurgeGrowth", years: "2026 - now", bg: "#c8922a", ink: "#140d04", mark: (c) => { c.lineWidth = 20; c.lineCap = "round"; for (let k = 0; k < 5; k++) { c.beginPath(); for (let x = -170; x <= 170; x += 6) { const u = (x + 170) / 340, y = 110 - k * 26 - Math.pow(u, 2.2) * (70 + k * 38) + Math.sin(u * 9 + k) * 7; if (x === -170) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); } } }, // a swell, rising
];

/** The cliff, at the tide and at the brink. */
const FOOT: [number, number][] = [[-101, 26], [-93, 52], [-80, 73], [-58, 87], [-34, 92], [-8, 90], [16, 92], [40, 90], [60, 81], [78, 64], [90, 46], [101, 22]];
const BRINK: [number, number][] = [[-84, 22], [-74, 43], [-65, 60], [-50, 70.5], [-32, 72], [-8, 71.5], [16, 72], [38, 71.5], [50, 64], [62, 50], [71, 38], [84, 17]];

export async function fort(land: Land): Promise<Isle> {
  const s = new Site("fort", land, 9), { group: g } = s, Y = 23.9, Z = 60;
  const P = "modular_fort_01", put = (pick: string, v: Spot[]) => plant(g, P, v, { split: true, pick: [pick] });
  await document.fonts?.load(`400 100px ${flagFont()}`).catch(() => undefined);
  const q = Math.PI / 2, wall: Spot[] = [-29.1, -14.55, 0, 14.55, 29.1].map((x) => ({ x, y: Y - 0.4, z: Z, ry: q }));
  const box: [number, number, number, number] = [-130, -130, 130, 140], foot = along(FOOT, 46, 5);
  const stones = s.scatter(26, box, (x, z, h) => h > -4 && h < 3 && z > 84 && x < 84 && !(z > 98 && Math.abs(x - 6) < 34), [1, 2.6], 5, 0.3, 0.7).concat(foot.filter((_, i) => i % 2).map((p, i) => ({ x: p.x + p.nx * 1.5, y: -1.6, z: p.z + p.nz * 1.5, s: 1.7 + ((i * 7) % 5) * 0.4, ry: i * 2.4, rx: 0.3 }))); // what has come down, lying where it fell
  await Promise.all([
    put("wall_thick_straight_02", wall),
    put("tower_round", [{ x: -44, y: Y - 1.2, z: Z - 2, ry: 0.4 }, { x: 44, y: Y - 1.2, z: Z - 2, ry: 2.1 }, { x: 4, y: Y - 0.2, z: 14, ry: 1, s: 1.35, sy: 1.5 }]),
    put("wall_thin_straight_02", [{ x: -44, y: Y - 0.6, z: Z - 17 }, { x: 44, y: Y - 0.6, z: Z - 17 }, { x: -44, y: Y - 0.4, z: Z - 32 }, { x: 44, y: Y - 0.6, z: Z - 32 }]),
    plant(g, "cannon_01", [-21.8, -7.3, 7.3, 21.8].map((x) => ({ x, y: Y + 7.55, z: Z + 0.9, s: 1.25 }))),
    bluff(s, FOOT, BRINK),
    plant(g, "rock_face_01", s.scatter(26, box, (x, z, h) => h > -5 && h < 1 && z < 40, [2, 5], 12, 0.4, 0.4), {}),
    plant(g, "rock_moss_set_01", stones, { split: true }),
    plant(g, "tree", s.scatter(26, box, (x, z, h, k) => h > 21 && k < 0.5 && z < 24 && Math.hypot(x - 4, z - 14) > 16, [0.5, 0.85], 6), { split: true, sway: 1.6 }),
    plant(g, "wooden_barrels_01", [{ x: 9, y: Y, z: Z + 5.4 }, { x: 24, y: Y, z: Z + 5 }], { split: true, pick: ["barrel01"] }),
    plant(g, "wooden_crate_01", [{ x: 10.4, y: Y, z: Z + 5.8, s: 1.4, ry: 0.4 }]),
  ]);
  const items: Shot[] = [], torches: THREE.Group[] = [], iron: THREE.BufferGeometry[] = [], v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  JOBS.forEach((j, i) => {
    const x = (i - 1) * 14.55;
    const t = canvasTexture(512, 1024, (c) => {
      c.fillStyle = j.bg; c.fillRect(0, 0, 512, 1024); c.fillStyle = c.strokeStyle = j.ink; c.lineWidth = 7; c.strokeRect(34, 34, 444, 956);
      c.save(); c.translate(256, 356); c.scale(0.98, 0.98); j.mark(c); c.restore();
      c.textAlign = "center"; let px = 132; do { c.font = `400 ${px}px ${flagFont()}`; px -= 4; } while (c.measureText(j.name).width > 404); c.fillText(j.name, 256, 746); c.font = `400 54px ${flagFont()}`; c.fillText(j.years, 256, 840);
    });
    const b = sail(t, 3.7, 7.1, { seed: 11 + i, thru: 0.05, wind: 1.15, fray: 0.8, corner: i % 2 ? -1 : 1 }); b.position.set(x, Y + 4.55, Z + 2.8); g.add(b);
    iron.push(spar(v(x - 2.2, Y + 8.1, Z + 2.75), v(x + 2.2, Y + 8.1, Z + 2.75), 0.07, 0.07, { seg: 1 }), ...[-1.9, 1.9].map((d) => spar(v(x + d, Y + 8.16, Z + 1), v(x + d, Y + 8.12, Z + 2.8), 0.045, 0.045, { seg: 1 })));
    for (const d of i === 2 ? [-1, 1] : [-1]) { const l = lamp(0xff8a2e, 92, 19, 2.6), X = x + d * 7.27; l.position.set(X, Y + 3.9, Z + 4.3); g.add(l); torches.push(l); iron.push(spar(v(X, Y + 4.85, Z + 1), v(X, Y + 4.95, Z + 4.45), 0.05, 0.035, { seg: 1 }), spar(v(X, Y + 3.6, Z + 1), v(X, Y + 4.9, Z + 3.4), 0.035, 0.03, { seg: 3, bow: 0 }), spar(v(X, Y + 4.95, Z + 4.24), v(X, Y + 4.3, Z + 4.24), 0.014, 0.014, { seg: 1 })); }
    items.push({ p: [x + 3.4, Y + 2.5, Z + 13.2], l: [x + 0.9, Y + 4.5, Z + 2.7], fov: 42, dof: 0.18, shut: true });
  });
  await plant(g, "wooden_lantern_01", torches.map((l) => ({ x: l.position.x, y: l.position.y - 0.42, z: l.position.z - 0.06, s: 1.9 })));
  { const m = new THREE.Mesh(merge(iron), weather(new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.6, metalness: 0.5 }))); m.castShadow = true; g.add(m); }
  { // rooms behind the arrow loops: one lit sheet inside the thickness of the wall, seen only where the stone is open
    const m = new THREE.Mesh(new THREE.PlaneGeometry(74, 5.4), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, vertexShader: "varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "uniform float uTime; varying vec2 p; float h(float x){ return fract(sin(x*91.7)*4375.5); } void main(){ float c=floor(p.x/3.64+.5), on=step(.42,h(c)), f=.86+.14*sin(uTime*(5.+3.*h(c+3.))+c)*sin(uTime*3.1+c*2.); float bar=smoothstep(.035,.05,abs(fract(p.x/.42)-.5)*.42)*smoothstep(.035,.05,abs(fract(p.y/.8)-.5)*.8); vec3 w=mix(vec3(.2,.035,.006),vec3(1.,.36,.07),smoothstep(1.9,-1.,p.y+.35*sin(p.x*1.7))); gl_FragColor=vec4((w*on*f*.62+vec3(.012,.014,.018))*bar,1.); }" }));
    m.position.set(0, Y + 2.2, Z - 0.6); g.add(m);
  }
  await captain("hat", 10.2, 31.2205, Z + 0.86, 0.3, g, (_x, z) => 31.249 - (z - 60) * 0.03); // up in the embrasure, holding on to his cap
  const rain = downpour(1500); g.add(rain);
  // beacons on the towers, and the sea coming over the rocks
  const fires: { l: Flame; h: THREE.Sprite; p: number }[] = []; for (const [x, y, z, k] of [[-44, Y + 12.6, Z - 2, 1], [44, Y + 12.6, Z - 2, 1], [4, Y + 19.4, 14, 1.3]]) { const l = new Flame(0xff7a22, 900 * k, 74, 1.55); l.position.set(x, y + 1.4, z); g.add(l); const h = halo(0xff8a34, 15 * k, 1.9); h.position.copy(l.position); g.add(h); const sp = specks(22, [7, 9, 3], { color: 0xff6a18, power: 5, size: 0.1, vel: [4.2, 4.4, 0.6], wander: 0.4 }); sp.position.set(x + 2, y + 2, z); g.add(sp); const sm = plume(9, 26, 1.6, 9, { dark: [0.16, 0.16, 0.18], hot: [1.6, 0.4, 0.05], drift: 26, speed: 0.07, alpha: 0.4 }); sm.position.set(x + 1.5, y + 4, z); g.add(sm); fires.push({ l, h, p: 900 * k }); }
  g.add(blaze(fires.map((f, i) => ({ x: f.l.position.x, y: f.l.position.y - 1.6, z: f.l.position.z, h: i === 2 ? 7.5 : 6 }))));
  // the sea at the foot: the bed raised so that it breaks there, and thrown up where it hits
  shoal(land, s, along(FOOT, 60, 2).map((p) => ({ x: p.x + p.nx, z: p.z + p.nz, rx: 3, top: -0.9, run: 3.4 })).concat(stones.map((p) => ({ x: p.x, z: p.z, rx: (p.s ?? 1) * 1.1, top: -0.5, run: 1.6 }))));
  const surf = bursts([[-61, 1.1], [-30, 1.25], [2, 0.95], [27, 1.3], [58, 1.1]].map(([x, k]) => { const p = along(FOOT, 200, 1).reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)); return { x: p.x + p.nx * 2.2, y: -0.4, z: p.z + p.nz * 2.2, nx: p.nx, nz: p.nz, k }; })); g.add(surf);
  let next = 5, flash = 0, struck = -9;
  const me: Isle = {
    id: "fort", group: g, items, arrive: { p: [-30, 8, 148], l: [5, 25.5, 56], fov: 42 }, moor: { x: 26, z: 168, heading: -0.35 },
    update(t, dt) {
      torches.forEach((l) => l.userData.flicker(t)); fires.forEach((f, i) => { const k = 0.82 + 0.18 * Math.sin(t * 7.3 + i * 2) * Math.sin(t * 4.1 + i); f.l.intensity = f.p * k; f.h.material.opacity = k; });
      const wet = me.near ?? 0; rain.visible = wet > 0.02; rain.amount.value = wet; surf.visible = wet > 0.3 && !me.still; // the storm stays over its own water
      if (t > next) { flash = 1; struck = t; next = t + 5 + Math.random() * 9; }
      flash = damp(flash, 0, 3.4, dt); const since = t - struck, echo = Math.max(0, 1 - Math.abs(since - 0.34) * 9) * 0.45; // one stroke, one soft echo
      U.uFlash.value = me.still ? 0 : (flash * Math.min(1, since * 24) + echo) * 1.25 * (me.near ?? 0);
    },
  };
  return me;
}
