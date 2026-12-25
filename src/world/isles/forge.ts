import * as THREE from "three";
import { texture } from "../assets";
import { damp, weather } from "../shared";
import { plant } from "../kit";
import { Flame } from "../lights";
import { captain } from "../crew";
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
  // the river: a ribbon laid down the groove the terrain already has
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], K = 130;
  for (let i = 0; i <= K; i++) { const z = 2 + (i / K) * 146, cx = 10 + Math.sin(z * 0.05) * 13, w = 3.6 + 1.6 * Math.sin(i * 0.31) + (i > 110 ? (i - 110) * 0.35 : 0); for (const d of [-1, 0, 1]) { const x = cx + d * w; pos.push(x, Math.max(s.y(x, z), s.y(cx, z)) + 0.5 - Math.abs(d) * 0.3, z); uv.push(d, z); } if (i < K) for (const a of [0, 1]) { const o = i * 3 + a; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); } }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals();
  const lm = weather(new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 0.85 }), (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL=uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vL;").replace("#include <emissivemap_fragment>", `
      { vec2 q=vec2(vAirPos.x*.34,vAirPos.z*.2-uTime*(.16-.09*vL.x*vL.x)); float n=fbm(q+fbm(q*1.7+uTime*.03)*1.3), c=fbm(q*3.1+4.); float crust=smoothstep(.40,.62,n*.62+c*.38+abs(vL.x)*.17);
        vec3 hot=mix(vec3(7.5,2.6,.5),vec3(3.,.34,.03),smoothstep(.2,.55,n+abs(vL.x)*.3)); totalEmissiveRadiance+=hot*(1.-crust)*1.5+vec3(.7,.05,.0)*(1.-abs(vL.x))*.5; }`);
  }, "lava");
  const river = new THREE.Mesh(rg, lm); river.layers.enable(1); g.add(river);
  const lights: Flame[] = [];
  for (const z of [36, 78, 112, 138]) { const x = 10 + Math.sin(z * 0.05) * 13, l = new Flame(0xff4a12, 420, 46, 1.7); l.position.set(x, s.y(x, z) + 4.5, z); g.add(l); lights.push(l); }
  const rim = halo(0xff3a0a, 95, 0.9); rim.position.set(0, 88, -24); g.add(rim);
  const smoke = plume(54, 210, 12, 84, { dark: [0.3, 0.27, 0.28], hot: [1.5, 0.25, 0.04], drift: 150, speed: 0.014, alpha: 0.42 }); smoke.position.set(0, 74, -24); g.add(smoke);
  const steam = plume(26, 34, 5, 20, { dark: [1.5, 1.35, 1.3], hot: [0.9, 0.2, 0.05], drift: 26, speed: 0.045, alpha: 0.38 }); steam.position.set(18, 0, 149); g.add(steam);
  const sparks = specks(900, [90, 46, 110], { color: 0xff6a1c, power: 7, size: 0.075, vel: [2.2, 3.2, 0.8], wander: 1.6 }); sparks.position.set(4, 1, 100); g.add(sparks);
  // carved stones
  const rock = texture("/t/dark_rock.webp", true), rockN = texture("/t/dark_rock_n.webp"), items: Shot[] = [], mats: THREE.MeshStandardMaterial[] = [];
  await document.fonts?.load(`400 100px ${flagFont()}`).catch(() => undefined);
  STONES.forEach((q, i) => {
    const W = 3.1, H = 5.9, geo = new THREE.BoxGeometry(W, H, 1.1, 14, 26, 6), p = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) / H + 0.5, x = p.getX(k), z = p.getZ(k), n = Math.sin(x * 2.3 + y * 9 + i) * 0.05 + Math.sin(y * 17 + z * 5 + i * 3) * 0.04; const taper = 1 - 0.2 * y ** 2; const face = z > 0.5; p.setX(k, x * taper + (Math.abs(x) > 1.4 ? n * 2.2 : 0)); p.setZ(k, z * (1 - 0.25 * y) + (face ? n * 0.5 : n * 2)); if (y > 0.98) p.setY(k, p.getY(k) + Math.sin(x * 2.1 + i * 2) * 0.3 - Math.abs(x) * 0.16); }
    geo.computeVertexNormals();
    const words = canvasTexture(512, 974, (c) => { c.fillStyle = "#000"; c.fillRect(0, 0, 512, 974); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; const n = q.words.length; q.words.forEach((w, k) => { let px = 128; do { c.font = `400 ${px}px ${flagFont()}`; px -= 4; } while (c.measureText(w).width > 372); c.fillText(w, 256, 487 + (k - (n - 1) / 2) * 178); }); });
    words.colorSpace = THREE.NoColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: rock, normalMap: rockN, color: 0xb8aca4, roughness: 0.8, emissive: 0xff5a14, emissiveIntensity: 1 });
    weather(m, (sh) => { sh.uniforms.words = { value: words }; sh.uniforms.lit = m.userData.lit = { value: 0.4 };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO=vec3(uv,normal.z);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; uniform sampler2D words; uniform float lit;")
        .replace("#include <emissivemap_fragment>", `{ float f=step(.6,vO.z); float a=texture2D(words,vO.xy).r*f, r=(texture2D(words,vO.xy+vec2(.004,-.003)).r)*f; float g2=0.; for(int i=0;i<8;i++){ float t=float(i)*.785; g2+=texture2D(words,vO.xy+vec2(cos(t),sin(t)*.55)*.03).r; } g2*=f*.125;
          float pulse=.72+.28*sin(uTime*1.3+vO.y*6.)+.25*(fbm(vAirPos.xy*3.+uTime*.3)-.5); diffuseColor.rgb*=1.-.8*max(a,r); totalEmissiveRadiance=vec3(1.,.27,.05)*(a*5.5+g2*.5)*pulse*lit; }`); }, "stone" + i);
    const st = new THREE.Mesh(geo, m); st.position.set(q.x, s.y(q.x, q.z) + H / 2 - 0.55, q.z); st.rotation.set(-0.05, q.ry, 0.03 * (i - 1)); st.castShadow = st.receiveShadow = true; st.layers.enable(1); g.add(st); mats.push(m);
    const back = new Flame(0x8fa4ff, 26, 14, 1.4); back.position.set(q.x - 3.4 * Math.cos(q.ry) * (i === 2 ? -1 : 1), s.y(q.x, q.z) + 5.4, q.z + 1.2); g.add(back); // a little cold on the edge, so the stone has a shape
    const l = new Flame(0xff7a34, 74, 14); l.position.set(q.x + Math.sin(q.ry) * 2.4, s.y(q.x, q.z) + 1.2, q.z + Math.cos(q.ry) * 2.4); g.add(l);
    const d = 8.6, e = q.ry + 0.32 * (i === 2 ? -1 : 1); items.push({ p: [q.x + Math.sin(e) * d, s.y(q.x, q.z) + 1.9, q.z + Math.cos(e) * d], l: [q.x + (i === 2 ? 0.9 : -0.9) * 0.6, s.y(q.x, q.z) + 2.9, q.z], fov: 44, dof: 0.25 });
  });
  const B: [number, number, number, number] = [-180, -200, 180, 170], clear = (x: number, z: number) => STONES.every((q) => Math.hypot(x - q.x, z - q.z) > 8 && !(z > q.z && z < q.z + 13 && Math.abs(x - q.x) < 6)) && Math.abs(x - 10 - Math.sin(z * 0.05) * 13) > 8;
  await Promise.all([
    plant(g, "rock_moss_set_01", s.scatter(120, B, (x, z, h) => h > -3 && h < 40 && clear(x, z), [0.7, 4.2], 5, 0.25, 0.9), { split: true, tint: 0x3a3230 }),
    plant(g, "namaqualand_boulder_04", s.scatter(90, B, (x, z, h) => h > -2 && h < 30 && clear(x, z), [0.4, 1.8], 4, 0.25, 1), { tint: 0x4a3c36 }),
    plant(g, "dead_quiver_trunk", s.scatter(24, B, (x, z, h, k) => h > 2 && h < 22 && k < 0.6 && clear(x, z), [1.4, 3], 9, 0.1, 0.35)),
  ]);
  await captain("hat", -13.5, s.y(-13.5, 121) - 0.02, 121, Math.PI - 0.35, g); // the heat is considerable
  return {
    id: "forge", group: g, items, arrive: { p: [-30, 7, 212], l: [2, 40, 20], fov: 44 }, moor: { x: 74, z: 158, heading: -0.9 },
    update(t, dt, item) { lights.forEach((l, i) => (l.intensity = 420 * (0.82 + 0.18 * Math.sin(t * 2.1 + i * 2) * Math.sin(t * 3.7 + i)))); mats.forEach((m, i) => { const u = m.userData.lit; if (u) u.value = damp(u.value, item === i ? 1.25 : 0.55, 3, dt); }); },
  };
}
