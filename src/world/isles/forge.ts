import * as THREE from "three";
import { texture } from "../assets";
import { damp, weather } from "../shared";
import { matrixOf, plant, type Spot } from "../kit";
import { Flame } from "../lights";
import { captain } from "../crew";
import { drake } from "../drake";
import type { Land } from "../land";
import { plume, specks } from "../fx";
import { canvasTexture, flagFont, halo, Site, type Isle, type Shot } from "./common";

const STONES: { x: number; z: number; ry: number; words: string[] }[] = [
  { x: -24, z: 128, ry: 0.2, words: ["Python", "TypeScript", "Go"] },
  { x: -44, z: 112, ry: 0.5, words: ["LangGraph", "MCP", "RAG", "Claude"] },
  { x: 34, z: 124, ry: -0.35, words: ["ClickHouse", "Postgres", "Redis", "AWS"] },
];

export async function forge(land: Land): Promise<Isle> {
  const s = new Site("forge", land, 33), { group: g } = s;
  // the river: a channel between its own banks, its outer edge let into the ground so there is never a hem to see
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], K = 120, ACROSS = [-1.5, -1.12, -0.8, -0.4, 0, 0.4, 0.8, 1.12, 1.5], RISE = [-1.3, 0.42, 0.34, 0.08, 0.14, 0.08, 0.34, 0.42, -1.3], midX = (z: number) => 10 + Math.sin(z * 0.05) * 13, wide = (i: number) => 3.1 + 0.9 * Math.sin(i * 0.31) + 0.5 * Math.sin(i * 0.83 + 1) + (i > 98 ? (i - 98) * 0.24 : 0), bed: number[] = [];
  for (let i = 0; i <= K; i++) { const z = 0 + (i / K) * 151, x = midX(z), w = wide(i); bed.push(Math.max(s.y(x, z), s.y(x - w, z), s.y(x + w, z)) - 0.1); }
  for (let i = K; i-- > 0; ) bed[i] = Math.max(bed[i], bed[i + 1] + 0.02); // it only ever runs downhill
  for (let i = 0; i <= K; i++) { const z = (i / K) * 151, x = midX(z), w = wide(i), y = (bed[Math.max(0, i - 1)] + bed[i] * 2 + bed[Math.min(K, i + 1)]) / 4; ACROSS.forEach((d, j) => { const rag = Math.abs(d) > 1 ? 0.55 * Math.sin(i * 0.47 + d * 3) * Math.sin(i * 0.19) + 0.12 * Math.sin(i * 1.1 + d) : 0; let px = x + d * w + rag; if (Math.abs(d) > 1.2) for (let n = 0; n < 3; n++) px = x + d * w + rag + Math.sign(d) * Math.min(7, Math.max(0, y - s.y(px, z)) * 1.3); /* where the ground falls away the bank has spilled down it, and is a slope and not a wall */ pos.push(px, Math.abs(d) > 1.2 ? Math.min(y, s.y(px, z)) - 0.8 : y + RISE[j] + rag * 0.25, z); uv.push(d, (i / K) * 151); if (i < K && j < 8) { const o = i * 9 + j; idx.push(o, o + 9, o + 1, o + 1, o + 9, o + 10); } }); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals();
  const lm = weather(new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.8 }), (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL=uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vL; float lavaRim;").replace("#include <map_fragment>", `
      vec2 fl=vec2(vL.x*3.4,vL.y-uTime*.62); float big=vn(vec2(fl.x*.35+3.,fl.y*.16))-.5, wob=vn(fl*vec2(.6,.42))-.5; vec2 pq=vec2(fl.x+wob*1.6,fl.y*.62+wob*.9);
      float net=texture(uNoise,pq*.030).a, fine=texture(uNoise,pq*.083+.3).a, side=abs(vL.x), bank=smoothstep(.72+big*.3,.95+big*.16,side); lavaRim=bank;
      diffuseColor.rgb*=.55+1.1*mix(fbm(vec2(vL.x*5.,vL.y*1.1)),fbm(vAirPos.zy*vec2(.7,1.1)+vAirPos.x*.5),smoothstep(1.,1.12,side))+.5*bank;`)
      .replace("#include <emissivemap_fragment>", `
      { float skin=smoothstep(-.34,.30,side*.62-.30+big*1.25+smoothstep(30.,150.,vL.y)*.30), crack=smoothstep(.10,.62,net)+.40*smoothstep(.25,.75,fine), wet=smoothstep(.16,.9,vAirPos.y); // plates skin over where it slows, and part along their joints
        float open_=1.-skin, h=clamp(open_*(.78+.5*fine)+crack*(.30+.62*open_),0.,1.); vec3 hot=mix(vec3(.55,.030,.002),vec3(3.6,.52,.035),smoothstep(.10,.50,h)); hot=mix(hot,vec3(8.2,3.1,.62),smoothstep(.55,1.,h));
        float cool=bank*(1.-.75*smoothstep(.45,.8,net)*(1.-smoothstep(.9,1.1,side))); totalEmissiveRadiance+=hot*smoothstep(.02,.16,h)*(1.-cool)*wet+vec3(.30,.022,.002)*(1.-bank)*wet; }`)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif(length(cameraPosition-vAirPos)<70.) normal=relief(normal,vAirPos,2.2,.10-.075*smoothstep(.95,1.1,abs(vL.x)));");
  }, "lava");
  const river = new THREE.Mesh(rg, lm); river.receiveShadow = true; river.layers.enable(1); g.add(river);
  const lights: Flame[] = [];
  for (const z of [36, 78, 112, 138]) { const x = 10 + Math.sin(z * 0.05) * 13, l = new Flame(0xff4a12, 420, 46, 1.7); l.position.set(x, s.y(x, z) + 4.5, z); g.add(l); lights.push(l); }
  const rim = halo(0xff3a0a, 78, 0.5); rim.position.set(0, 88, -24); g.add(rim);
  const smoke = plume(30, 190, 11, 58, { dark: [0.2, 0.19, 0.2], hot: [0.75, 0.115, 0.018], drift: 130, speed: 0.012, alpha: 0.62 }); smoke.position.set(0, 72, -24); g.add(smoke);
  let sea = 151; while (sea > 100 && s.y(midX(sea), sea) < 0.1) sea -= 1; // where it meets the water
  const steam = plume(20, 22, 1.6, 8.5, { dark: [0.62, 0.66, 0.74], hot: [0.55, 0.11, 0.02], drift: 9, speed: 0.05, alpha: 0.42 }); steam.position.set(midX(sea), 0.2, sea + 2); g.add(steam);
  const sparks = specks(420, [34, 40, 130], { color: 0xff6a1c, power: 7, size: 0.075, vel: [2.6, 3.4, 0.8], wander: 1.8 }); sparks.position.set(11, 1, 88); g.add(sparks);
  // carved stones
  const rock = texture("/t/dark_rock.webp", true), rockN = texture("/t/dark_rock_n.webp"), items: Shot[] = [], mats: THREE.MeshStandardMaterial[] = [];
  await document.fonts?.load(`400 100px ${flagFont()}`).catch(() => undefined);
  STONES.forEach((q, i) => {
    const W = 3.1, H = 5.9, geo = new THREE.BoxGeometry(W, H, 1.1, 14, 26, 6), p = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) / H + 0.5, x = p.getX(k), z = p.getZ(k), n = Math.sin(Math.floor(y * 7 + i * 1.3 + (x > 0 ? 0.5 : 0)) * 12.9 + i) * 0.085 + Math.sin(y * 17 + z * 5 + i * 3) * 0.02; const taper = 1 - 0.2 * y ** 2; const face = z > 0.5; p.setX(k, x * taper + (Math.abs(x) > 1.4 ? n * 2.2 : 0)); p.setZ(k, z * (1 - 0.25 * y) + (face ? n * 0.5 : n * 2)); if (y > 0.98) p.setY(k, p.getY(k) + [0.34, 0.3, -0.12, -0.2, -0.7, -0.78, -0.85, -0.6][Math.min(7, Math.floor(((i === 1 ? -x : x) + W / 2) / W * 7.99))] * (0.8 + i * 0.12) + z * 0.3 - 0.1 * Math.sin(x * 3 + i)); }
    geo.computeVertexNormals();
    const words = canvasTexture(512, 974, (c) => { c.fillStyle = "#000"; c.fillRect(0, 0, 512, 974); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; const n = q.words.length; q.words.forEach((w, k) => { let px = 128; do { c.font = `400 ${px}px ${flagFont()}`; px -= 4; } while (c.measureText(w).width > 372); c.fillText(w, 256, 487 + (k - (n - 1) / 2) * 178); }); });
    words.colorSpace = THREE.NoColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: rock, normalMap: rockN, color: 0xb8aca4, roughness: 0.8, emissive: 0xff5a14, emissiveIntensity: 1 });
    weather(m, (sh) => { sh.uniforms.words = { value: words }; sh.uniforms.lit = m.userData.lit = { value: 0.4 };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO=vec3(uv,normal.z);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; uniform sampler2D words; uniform float lit;")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float face=step(.6,vO.z), ink=texture2D(words,vO.xy).r*face; vec2 cut=vec2(texture2D(words,vO.xy+vec2(.0045,0.)).r-texture2D(words,vO.xy-vec2(.0045,0.)).r,texture2D(words,vO.xy+vec2(0.,.0024)).r-texture2D(words,vO.xy-vec2(0.,.0024)).r)*face; float lip_=length(cut); normal=normalize(normal+(tbn[0]*cut.x+tbn[1]*cut.y)*1.5);`)
        .replace("#include <emissivemap_fragment>", `{ vec3 q=vec3(vO.xy*vec2(3.1,5.9),0.); float slag=fbm(q.xy*2.6+vec2(0.,uTime*.05)), pool=smoothstep(.55,1.,ink)*(1.-.75*min(1.,lip_*1.4)), glow=(texture2D(words,vO.xy,3.).r*.4+texture2D(words,vO.xy,4.2).r*.6)*face*(1.-ink); /* the smaller copies the chip keeps are the letters, blurred */
          float pulse=.86+.14*sin(uTime*1.1+vO.y*5.); vec3 metal=mix(vec3(1.5,.14,.012),vec3(4.6,1.45,.24),smoothstep(.34,.62,slag+.10*pool)); diffuseColor.rgb*=1.-.75*max(ink,min(1.,lip_*.8)); totalEmissiveRadiance=(metal*pool+vec3(.85,.10,.012)*min(1.,lip_)*ink+vec3(.34,.055,.01)*glow)*pulse*lit; }`); }, "stone" + i);
    const st = new THREE.Mesh(geo, m); st.position.set(q.x, s.y(q.x, q.z) + H / 2 - 0.55, q.z); st.rotation.set(-0.05, q.ry, 0.03 * (i - 1)); st.castShadow = st.receiveShadow = true; st.layers.enable(1); g.add(st); mats.push(m);
    const l = new Flame(0xff9a5c, 60, 26); l.position.set(q.x + Math.sin(q.ry) * 3.2, s.y(q.x, q.z) + 1.5, q.z + Math.cos(q.ry) * 3.2); g.add(l);
    const d = 8.6, e = q.ry + 0.32 * (i === 2 ? -1 : 1); items.push({ p: [q.x + Math.sin(e) * d, s.y(q.x, q.z) + 1.9, q.z + Math.cos(e) * d], l: [q.x + (i === 2 ? 0.9 : -0.9) * 0.6, s.y(q.x, q.z) + 2.9, q.z], fov: 44, dof: 0.25 });
  });
  // basalt: the mountain cooled into columns, broken off at every height. One mesh for all of them
  const cols: Spot[] = [], stand = (cx: number, cz: number, R: number, h: number, w: number, ok: (x: number, z: number) => boolean = () => true, cut = 0.6, fallen = 0) => {
    for (let a = -Math.ceil(R / w); a <= R / w; a++) for (let b = -Math.ceil(R / w); b <= R / w; b++) {
      const x = cx + (a + b * 0.5) * w * 0.9, z = cz + b * w * 0.78, d = Math.hypot(x - cx, z - cz) / R, q = s.rnd(); if (d > 0.72 + 0.32 * q || !ok(x, z)) continue;
      const y = Math.max(-1.6, s.y(x, z)), tall = Math.max(0.25, h * (1 - d ** 1.5 * cut) * (0.55 + 0.6 * s.rnd())), foot = fallen ? 0.35 : 1.2 + w; cols.push({ x, z, y: y - foot, s: w * 1.03, sy: (tall + foot) / (w * 1.03), ry: 0.52 + fallen * s.rnd() * 6, rx: (cz > 150 ? 0.05 : -0.04) + (s.rnd() - 0.5) * (0.05 + fallen), rz: (s.rnd() - 0.5) * (0.07 + fallen) });
    }
  };
  STONES.forEach((q) => { const nx = Math.sin(q.ry), nz = Math.cos(q.ry), side = (x: number, z: number) => (x - q.x) * nz - (z - q.z) * nx, out = (x: number, z: number) => (x - q.x) * nx + (z - q.z) * nz, free = (x: number, z: number) => Math.hypot(x + 21.4, z - 126.6) > 2.1 && !(x > -23.5 && x < -17 && z > 126); // he needs somewhere to stand
    stand(q.x - nx * 2.6, q.z - nz * 2.6, 4.6, 3.7, 0.95, (x, z) => out(x, z) < -0.9 && free(x, z)); stand(q.x, q.z, 3.3, 0.42, 0.44, (x, z) => Math.abs(side(x, z)) > 1.5 && out(x, z) > -1.2 && out(x, z) < 1.1 && free(x, z) && s.rnd() < 0.6, 0.9, 0.7); });
  stand(-49, 168, 5.5, 8.5, 1.6); stand(-70, 156, 6, 7, 1.8); // stacks off the beach
  stand(-3, 104, 6, 7, 1.6, (x, z) => Math.abs(x - midX(z)) > 6); stand(36, 96, 8, 10, 1.9, (x, z) => Math.abs(x - midX(z)) > 7); stand(-50, 80, 12, 5, 2, undefined, 0.95); stand(56, 74, 11, 5, 2, undefined, 0.95); stand(-22, 64, 9, 4.5, 1.9, undefined, 0.95);
  { const cg = new THREE.CylinderGeometry(0.47, 0.5, 1, 6, 1); cg.translate(0, 0.5, 0); const top = cg.getAttribute("position") as THREE.BufferAttribute; for (let k = 0; k < top.count; k++) if (top.getY(k) > 0.9) top.setY(k, 1 - 0.02 * (1 + top.getX(k) + top.getZ(k) * 0.6));
    const flat = cg.toNonIndexed(); flat.computeVertexNormals(); const cm = new THREE.MeshStandardMaterial({ map: rock, normalMap: rockN, roughness: 0.82, color: 0x8f8a88 }); cm.userData.wet = 0; cm.userData.rim = 0.4; weather(cm, (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n{ vec3 wp=instanceMatrix[3].xyz; float k=length(instanceMatrix[1].xyz), w=length(instanceMatrix[0].xyz); vec2 q=vec2(uv.x*w*1.1,abs(normal.y)>.7?uv.y*w*.5:uv.y*k*.16)+fract(wp.xz*.37); vMapUv=vNormalMapUv=q; }"); }, "basalt");
    const im = new THREE.InstancedMesh(flat, cm, cols.length), c = new THREE.Color(); cols.forEach((q, i) => { im.setMatrixAt(i, matrixOf(q)); im.setColorAt(i, c.setScalar(0.62 + 0.6 * s.rnd())); }); im.castShadow = im.receiveShadow = true; im.layers.enable(1); g.add(im); }
  const B: [number, number, number, number] = [-180, -200, 180, 170], clear = (x: number, z: number) => STONES.every((q) => Math.hypot(x - q.x, z - q.z) > 8 && !(z > q.z && z < q.z + 13 && Math.abs(x - q.x) < 6)) && Math.abs(x - midX(z)) > 11;
  await Promise.all([
    plant(g, "rock_moss_set_01", s.scatter(78, B, (x, z, h) => h > -3 && h < 40 && clear(x, z), [0.7, 4.2], 5, 0.25, 0.9), { split: true, tint: 0x3a3230 }),
    plant(g, "namaqualand_boulder_04", s.scatter(52, B, (x, z, h) => h > -2 && h < 30 && clear(x, z), [0.4, 1.8], 4, 0.25, 1), { tint: 0x4a3c36 }),
  ]);
  { const x = -21.4, z = 126.6, ash = (x: number, z: number) => land.drawn("forge", x, z); await captain("stand", x, ash(x, z), z, 2.35, g, ash); } // as near as the heat allows
  g.add(await drake.load());
  return {
    id: "forge", group: g, items, arrive: { p: [-30, 7, 212], l: [2, 40, 20], fov: 44 }, moor: { x: 74, z: 158, heading: -0.9 },
    update(t, dt, item) { lights.forEach((l, i) => (l.intensity = 420 * (0.82 + 0.18 * Math.sin(t * 2.1 + i * 2) * Math.sin(t * 3.7 + i)))); mats.forEach((m, i) => { const u = m.userData.lit; if (u) u.value = damp(u.value, item === i ? 1.25 : 0.55, 3, dt); }); },
  };
}
