import * as THREE from "three";
import { model, texture } from "../assets";
import { captain } from "../crew";
import { plant, type Spot } from "../kit";
import type { Land } from "../land";
import { lerp, rng, weather } from "../shared";
import { limestone } from "../cliffs";
import { plume, specks } from "../fx";
import { Bits, boulders, fuse, marks, walk, type Mark } from "./dress";
import { canvasTexture, cloth, lamp, photo, Site, type Isle, type Shot } from "./common";

/** The hull on the slip. s runs from the stern (-1) to the bow (1), u from the keel (0) to the rail (1). */
const L = 15.5, B = 4.3, V = THREE.Vector3;
const hull = (s: number, u: number, side: number, out = 0) => {
  const a = Math.abs(s), full = Math.pow(Math.max(0, 1 - Math.pow(a, s > 0 ? 2.5 : 4.2)), s > 0 ? 0.75 : 0.6), y0 = 0.5 * Math.pow(a, 3), H = 5.6 + 1.5 * Math.pow(a, 2.4) + (s < -0.5 ? (-s - 0.5) * 2.2 : 0);
  const w = B * full * Math.pow(Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.5), 0.55 + 0.75 * a) * (1 - 0.13 * Math.max(0, u - 0.62) / 0.38) + 0.1;
  return new V(side * (w + out), y0 + u * H, s * L + (s > 0 ? u * u * 1.9 * s * s : -u * 0.6 * a));
};
/** A square timber bent along a line. */
function timber(pts: THREE.Vector3[], w: number, h: number, up: (i: number) => THREE.Vector3) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], off = (Math.sin(pts[0].x * 12.9 + pts[0].y * 78.2 + pts[0].z * 37.7) * 43758.5) % 1; let run = 0;
  pts.forEach((p, i) => {
    const d = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), n = up(i).clone().addScaledVector(d, -up(i).dot(d)).normalize(), b = d.clone().cross(n); if (i) run += p.distanceTo(pts[i - 1]);
    for (const [x, y] of [[-1, -1], [1, -1], [1, -1], [1, 1], [1, 1], [-1, 1], [-1, 1], [-1, -1]]) { const q = p.clone().addScaledVector(b, (x * w) / 2).addScaledVector(n, (y * h) / 2); pos.push(q.x, q.y, q.z); }
    for (let k = 0; k < 4; k++) uv.push(off + k * 0.13, run * 0.22 + off * 3, off + k * 0.13 + 0.11, run * 0.22 + off * 3);
    if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 8 + k * 2, c = i * 8 + k * 2; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  });
  for (const [e, s] of [[0, -1], [(pts.length - 1) * 8, 1]]) { const b = pos.length / 3; for (const k of [0, 2, 4, 6]) { pos.push(...pos.slice((e + k) * 3, (e + k) * 3 + 3)); uv.push(off + (k === 2 || k === 4 ? 0.05 : 0), off * 3 + (k > 2 ? 0.02 : 0)); } if (s < 0) idx.push(b, b + 2, b + 1, b, b + 3, b + 2); else idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const merge = (gs: THREE.BufferGeometry[]) => fuse(gs);

/** One strake of planking, laid edge to edge with its neighbours, its corners on the hull itself. hs: place along the ship, place in the hull (strake + how far up it), side. */
const STRAKES = 15, WALE = new Set([5, 6, 10]);
function plankRow(k: number, s0: number, s1: number, sd: number) {
  const n = 26, out = WALE.has(k) ? 0.13 : 0.06, pos: number[] = [], uv: number[] = [], hs: number[] = [], idx: number[] = [], seed = (k * 0.377 + (sd > 0 ? 0.19 : 0)) % 1; let run = 0, last: THREE.Vector3 | undefined;
  for (let i = 0; i <= n; i++) {
    const st = lerp(s0, s1, i / n), a = hull(st, k / STRAKES, sd, out), b = hull(st, (k + 1) / STRAKES, sd, out), c = hull(st, (k + 1) / STRAKES, sd, -0.02), d = hull(st, k / STRAKES, sd, -0.02); if (last) run += last.distanceTo(a); last = a;
    [[a, 0], [b, 1], [b, 1], [c, 1], [c, 1], [d, 0], [d, 0], [a, 0]].forEach(([v, f]) => { const q = v as THREE.Vector3; pos.push(q.x, q.y, q.z); uv.push(seed + (f as number) * 0.115, run * 0.2 + seed * 3); hs.push(st, k + (f as number) * 0.998 + 0.001, sd); });
    if (i) for (let e = 0; e < 4; e++) { const u = (i - 1) * 8 + e * 2, w = i * 8 + e * 2; if (sd > 0) idx.push(u, u + 1, w, u + 1, w + 1, w); else idx.push(u, w, u + 1, u + 1, w, w + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("hs", new THREE.Float32BufferAttribute(hs, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** The sky has no lower half: what faces the ground is lit by sand, and little of it. */
const UNDER = "#include <aomap_fragment>\n{ float dn=smoothstep(.25,-.65,(vec4(normal,0.)*viewMatrix).y); reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.46,.35,.24),dn); reflectedLight.indirectSpecular*=1.-.85*dn; }";
/** The planking at every stage of the job: bare oak with chalk on it, seams stopped with oakum, a first thin coat, and finished at the bow. */
function skin(map: THREE.Texture, normalMap: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 1, side: THREE.DoubleSide }); m.userData.rim = 0.1;
  return weather(m, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 hs; varying vec3 vS;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvS=hs;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vS; float gR;").replace("#include <map_fragment>", `{ vec3 tx=texture2D(map,vMapUv).rgb; float l=dot(tx,vec3(.3,.55,.15)), k=floor(vS.y), f=vS.y-k, z=vS.x*15.5, id=k+vS.z*20.;
        float L=5.2+1.7*fract(sin(k*12.9)*43.7), bt=(z+fract(sin(id*78.2)*43758.5)*L)/L, pl=fract(sin((id*3.1+floor(bt))*127.1)*43758.5), jt=abs(fract(bt+.5)-.5)*L; // each strake is several planks, butted end to end
        float seam=min(f,1.-f)*.42, fs=(vS.x+.965)*14.099, dz=(fs-floor(fs+.5))*1.1, up=(f-.5)*.42, nail=min(length(vec2(dz-.05,up-.1)),length(vec2(dz+.05,up+.1)));
        vec3 oak=mix(vec3(.40,.265,.14),vec3(.54,.40,.235),pl)*(.42+1.75*l); float g=fbm(vec2(z*.9+id,f*9.)); oak*=.82+.36*g; vec3 c=oak; gR=.86;
        float open=smoothstep(.016,.006,min(seam,jt)), n1=vn(vec2(f*13.+k*5.,z*1.3+id)), n2=fbm(vec2(z*.33+vS.z*4.,vS.y*.5));
        float day=vS.x-(.33+.016*abs(k-7.)+.055*(vn(vec2(k*3.7+vS.z,1.))-.5)+.05*(n1-.5)); // where the brush stopped
        float pay=smoothstep(-.2,-.12,day); c=mix(c,vec3(.62,.55,.42)*(.7+.5*g),smoothstep(.034,.012,min(seam,jt))*pay*.42); c*=1.-.86*open*(1.-pay*.55); // seams black until they are stopped
        c*=1.-.62*smoothstep(.024,.014,nail); c*=1.-.3*smoothstep(.022,.0,abs(nail-.024))*(1.-pay);
        if(day<-.02&&k==9.){ c=mix(c,vec3(.86,.85,.8),smoothstep(.006,.002,abs(up+.05+.004*sin(z*2.)))*.7*step(.3,vn(vec2(z*3.,2.)))); } // a snapped chalk line, and ticks where the ribs are
        if(day<-.02){ c=mix(c,vec3(.86,.85,.8),smoothstep(.009,.004,abs(dz))*step(.36,f)*step(f,.62)*step(.45,fract(k*.37))*.65); }
        vec3 pt; float gl; bool wale=k==5.||k==6.||k==10.;
        if(k<5.){ pt=vec3(.17,.05,.03); gl=.66; } else if(wale||k>=13.){ pt=vec3(.026,.022,.019); gl=.42; } else if(k==12.){ pt=vec3(.29,.18,.065); gl=.6; } else { pt=oak*vec3(.56,.40,.27); gl=.5; } // red lead below, tar on the wales and the rail, one ochre line, oil on the rest
        float coat=smoothstep(-.004,.012,day)*mix(.72,1.,smoothstep(.0,.3,day)); float thin=smoothstep(.3,.75,l*2.2+n1*.35)*(1.-smoothstep(.05,.42,day)); coat*=1.-.55*thin;
        pt*=(.62+.55*n2+.35*(l*2.-.4))*(.86+.28*vn(vec2(f*22.+k,z*.7)));
        float damp_=smoothstep(.07,.0,day)*step(0.,day); c=mix(c,pt,coat); gR=mix(gR,mix(gl,.24,damp_*.7)+.25*(n1-.5),coat);
        c*=1.-.35*smoothstep(1.4,.0,vS.y)*(.5+n2); diffuseColor.rgb=c*(gl_FrontFacing?1.:.55); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(gR,.12,1.);").replace("#include <aomap_fragment>", UNDER);
  }, "planked");
}

/** On the table: one word off a page, picked up like a thing, and the ship she would like to be, underneath. */
const drawing = (word: HTMLImageElement | null) => canvasTexture(1400, 900, (c) => {
  c.fillStyle = "#e9e0c6"; c.fillRect(0, 0, 1400, 900); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(96,64,24,${Math.random() * 0.04})`; c.beginPath(); c.arc(Math.random() * 1400, Math.random() * 900, 20 + Math.random() * 110, 0, 7); c.fill(); }
  c.strokeStyle = "rgba(60,48,34,.14)"; c.lineWidth = 1; for (let x = 0; x < 1400; x += 35) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 900); c.stroke(); } for (let y = 0; y < 900; y += 35) { c.beginPath(); c.moveTo(0, y); c.lineTo(1400, y); c.stroke(); }
  c.strokeStyle = "rgba(58,42,26,.85)"; c.lineCap = "round"; c.lineJoin = "round";
  for (let k = 0; k <= 7; k++) { c.lineWidth = k === 7 ? 3.5 : 1.6; c.beginPath(); for (let i = 0; i <= 60; i++) { const p = hull(i / 30 - 1, k / 7, 1), x = 700 + p.z * 30, y = 850 - p.y * 22; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
  for (let i = 0; i <= 14; i++) { c.lineWidth = 1.4; c.beginPath(); for (let k = 0; k <= 12; k++) { const p = hull(i / 7 - 1, k / 12, 1), x = 700 + p.z * 30, y = 850 - p.y * 22; if (k) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
  if (word) { const w = 1100, h = (w * word.naturalHeight) / word.naturalWidth; c.shadowColor = "rgba(40,28,14,.45)"; c.shadowBlur = 14; c.shadowOffsetY = 5; c.drawImage(word, 240, 90, w, h); c.shadowColor = "transparent"; }
  c.strokeStyle = c.fillStyle = "#8f2f1c"; c.lineWidth = 4; c.beginPath(); c.moveTo(196, 330); c.lineTo(240, 330); c.moveTo(196, 318); c.lineTo(196, 342); c.moveTo(240, 318); c.lineTo(240, 342); c.stroke(); c.font = "italic 38px serif"; c.fillText("2 px", 120, 385);
});
/** Paint on boards: what is on it, on planks laid edge to edge, thinner where the wood drank it, and gone at the corners. */
function painted(src: string, w: number, h: number, glow: number) {
  const m = new THREE.MeshStandardMaterial({ map: texture(src, true), roughness: 0.62 }); m.userData.rim = 0.05;
  return weather(m, (s) => { s.uniforms.sz = { value: new THREE.Vector3(w, h, glow) }; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 sz;").replace("#include <map_fragment>", `#include <map_fragment>
    { vec2 p=vMapUv*sz.xy; float k=p.y/.36, f=fract(k), id=floor(k), seam=min(f,1.-f)*.36, bt=abs(fract((p.x+id*2.33)/6.1)-.5)*6.1; float grain=vn(vec2(p.x*2.2+id*9.,p.y*70.)), tone=vn(vec2(id*3.7,p.x*.35));
      vec3 wood=vec3(.30,.20,.115)*(.6+.8*grain); float edge=min(min(p.x,sz.x-p.x),min(p.y,sz.y-p.y)), worn=smoothstep(.022,.006,edge-.09*smoothstep(.42,.8,fbm(p*vec2(2.6,6.)+id*5.)))+.6*smoothstep(.79,.82,fbm(p*vec2(1.6,9.)+id*3.)); diffuseColor.rgb*=.86+.16*grain+.14*(tone-.5); diffuseColor.rgb=mix(diffuseColor.rgb,wood,clamp(worn,0.,1.)); diffuseColor.rgb*=1.-.55*smoothstep(.011,.003,seam)-.3*smoothstep(.009,.003,bt); }`).replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*sz.z;"); }, "sign"); // a little of its own light: five lamps cannot reach every board
}

export async function yard(land: Land): Promise<Isle> {
  const s = new Site("yard", land, 81), { group: g } = s, r = rng(12), Y = 1.95, items: Shot[] = [], lit: ReturnType<typeof lamp>[] = [];
  const own = (m: THREE.MeshStandardMaterial, grain = 0.02) => { m.userData.grain = grain; m.userData.rim = 0.1; m.side = THREE.DoubleSide; return weather(m, (s) => { s.fragmentShader = s.fragmentShader.replace("#include <aomap_fragment>", UNDER); }, "yard"); }, plank = () => { const t = texture("/t/old_planks_02.webp", true); return t; };
  const raw = own(new THREE.MeshStandardMaterial({ map: plank(), normalMap: texture("/t/old_planks_02_n.webp"), color: new THREE.Color(2.1, 1.75, 1.3), roughness: 0.85 })), aged = own(new THREE.MeshStandardMaterial({ map: plank(), normalMap: texture("/t/old_planks_02_n.webp"), color: new THREE.Color(1.05, 0.9, 0.74), roughness: 0.92 }));
  const sand = (x: number, z: number) => land.drawn("yard", x, z), SX = 4, SZ = 10, SY = Y + 1.15, foot = (x: number, z: number) => sand(SX + x, SZ + z) - SY; // the ground, seen from the ship
  const ship = new THREE.Group(); ship.position.set(SX, SY, SZ); ship.rotation.y = 0.0; g.add(ship); // bow to the water
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, into: THREE.Object3D = ship) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.layers.enable(1); into.add(o); return o; };
  // the backbone
  put(timber(Array.from({ length: 25 }, (_, i) => { const q = hull(lerp(-1, 1, i / 24), 0, 0); return new V(0, q.y - 0.12, q.z); }), 0.42, 0.5, () => new V(0, 1, 0)), aged);
  put(timber(Array.from({ length: 11 }, (_, i) => { const q = hull(1, i / 10, 0); return new V(0, q.y, q.z + 0.08); }), 0.36, 0.44, () => new V(0, 0, 1)), aged); put(timber(Array.from({ length: 8 }, (_, i) => { const q = hull(-1, i / 7, 0); return new V(0, q.y, q.z - 0.05); }), 0.36, 0.44, () => new V(0, 0, -1)), aged);
  const ribs: THREE.BufferGeometry[] = []; for (let i = 0; i <= 27; i++) { const st = lerp(-0.965, 0.95, i / 27); for (const sd of [-1, 1]) ribs.push(timber(Array.from({ length: 15 }, (_, k) => { const q = hull(st, k / 14, sd, -0.23); if (q.x * sd < 0.03) q.x = 0.03 * sd; return q; }), 0.2, 0.24, (k) => hull(st, k / 14, sd, 1).sub(hull(st, k / 14, sd)).setY(0))); } put(merge(ribs), raw);
  // planking goes on from the bow, and stops wherever the day ended
  const strakes: THREE.BufferGeometry[] = []; for (const sd of [-1, 1]) for (let k = 0; k < STRAKES; k++) strakes.push(plankRow(k, -0.12 + k * 0.022 + (r() - 0.5) * 0.24 + (k > 11 ? 0.14 : 0), 0.992, sd)); put(fuse(strakes, ["position", "normal", "uv", "hs"]), skin(raw.map!, raw.normalMap!));
  const rail: THREE.BufferGeometry[] = []; for (const sd of [-1, 1]) rail.push(timber(Array.from({ length: 28 }, (_, i) => hull(lerp(0.02, 0.985, i / 27), 1.01, sd, 0.05)), 0.34, 0.16, () => new V(0, 1, 0))); put(merge(rail), aged);
  const deck: THREE.BufferGeometry[] = []; for (let i = 0; i < 16; i++) { const z = lerp(0.1, 0.86, i / 15), a = hull(z, 0.8, -1, -0.2), b = hull(z, 0.8, 1, -0.2); deck.push(timber([a, a.clone().lerp(b, 0.5).add(new V(0, 0.12, 0)), b], 0.2, 0.2, () => new V(0, 1, 0))); } put(merge(deck), raw);
  const rest = () => new Promise((r) => setTimeout(r)); await rest();
  // held up by cribs of crossed baulks underneath, wedged tight, and by shores at the sides. All of it stands on the sand
  const props: THREE.BufferGeometry[] = []; for (let i = 0; i < 9; i++) {
    const z = lerp(-0.86, 0.82, i / 8), y1 = hull(z, 0, 0).y - 0.36, y0 = foot(0, z * L) - 0.12, n = Math.max(2, Math.round((y1 - y0) / 0.36)), h = (y1 - y0) / n, zz = z * L;
    for (let k = 0; k < n; k++) { const y = y0 + (k + 0.5) * h, j = () => (r() - 0.5) * 0.09; if ((n - k) % 2) props.push(timber([new V(-0.78 + j(), y, zz + j()), new V(0.78 + j(), y, zz + j())], 0.42, h, () => new V(0, 1, 0))); else for (const x of [-0.52, 0.52]) props.push(timber([new V(x + j(), y, zz - 0.62 + j()), new V(x + j(), y, zz + 0.62 + j())], 0.36, h, () => new V(0, 1, 0))); }
    if (i % 2 === 0) for (const sd of [-1, 1]) { const q = hull(z, 0.6, sd, 0.12), fx = q.x + sd * 2.5, fz = q.z + 0.3, fy = foot(fx, fz); props.push(timber([new V(fx + sd * 0.07, fy - 0.12, fz), q], 0.21, 0.21, () => new V(0, 0, 1)), timber([new V(fx - 0.1 * sd, fy + 0.03, fz - 0.5), new V(fx - 0.1 * sd, fy + 0.03, fz + 0.5)], 0.42, 0.1, () => new V(0, 1, 0))); }
  }
  put(merge(props), aged);
  // the ways she will go down: two greased baulks on sleepers, out past the tide
  const ways: THREE.BufferGeometry[] = [], lay = (x: number, z: number) => foot(x, z); for (const x of [-1.62, 1.62]) { const run = Array.from({ length: 24 }, (_, i) => lerp(-14, 66, i / 23)); ways.push(timber(run.map((z) => new V(x, Math.max(lay(x, z), -4.6) + 0.24, z)), 0.36, 0.26, () => new V(0, 1, 0))); } for (let z = -13.4; z < 66; z += 2.3) ways.push(timber([new V(-2.3 + r() * 0.3, lay(-2, z) + 0.05, z), new V(2.1 + r() * 0.4, lay(2, z) + 0.05, z + (r() - 0.5) * 0.3)], 0.3, 0.2, () => new V(0, 1, 0))); put(merge(ways), aged);
  await rest();
  // a staging along the side you can see: spruce poles, lashed, short boards lapped over each other, and a ladder up to it
  const WOOD: [number, number, number] = [0.16, 0.1, 0.06], POLE: [number, number, number] = [0.185, 0.128, 0.078], FRESH: [number, number, number] = [0.5, 0.36, 0.2], ROPE: [number, number, number] = [0.38, 0.3, 0.18], IRON: [number, number, number] = [0.06, 0.056, 0.052], TAR: [number, number, number] = [0.018, 0.015, 0.013];
  const bits = new Bits(), stage = new Bits(), wx = -6.4, deckY = 2.35, lash = (x: number, y: number, z: number, R = 0.075) => { for (let i = -1; i < 2; i++) stage.ring(R + 0.02, 0.013, ROPE, [x, y + i * 0.026, z], [Math.PI / 2 + i * 0.16, 0, 0]); };
  for (let i = 0; i < 6; i++) { const z = lerp(-10, 9, i / 5), j = () => (r() - 0.5) * 0.12; for (const x of [wx, wx + 1.35]) { const top = x === wx ? 3.55 + r() * 0.25 : 2.75 + r() * 0.3; stage.pole([x + j(), foot(x, z) - 0.3, z + j()], [x, top, z + j()], 0.085, 0.06, POLE, 8); lash(x, deckY - 0.06, z); } stage.pole([wx - 0.35, deckY - 0.06, z + 0.07], [wx + 1.75, deckY - 0.03, z + 0.07], 0.06, 0.05, POLE, 7); if (i < 5) { const up = i % 2; stage.pole([wx - 0.05, foot(wx, z) + (up ? 0.25 : deckY - foot(wx, z) - 0.2), z], [wx - 0.05, up ? deckY - 0.2 : foot(wx, z + 3.8) + 0.25, z + 3.8], 0.045, 0.035, POLE, 6); lash(wx, 3.4, z, 0.06); } }
  const boards: THREE.BufferGeometry[] = []; for (let k = 0; k < 4; k++) for (let z = -10.7, n = 0; z < 9; n++) { const len = Math.min(3.6 + r() * 1.3, 10 - z), x = wx + 0.12 + k * 0.34 + (r() - 0.5) * 0.05, h = deckY + 0.05 + (n % 2) * 0.05; boards.push(timber([new V(x, h, z), new V(x + (r() - 0.5) * 0.06, h + (r() - 0.5) * 0.03, z + len)], 0.3, 0.05, () => new V(0, 1, 0))); z += len - 0.25; } put(merge(boards), raw);
  stage.pole([wx - 0.02, 3.38, -10.5], [wx, 3.42, -1], 0.04, 0.032, POLE, 6); stage.pole([wx - 0.04, 3.4, -1.7], [wx, 3.36, 9.5], 0.04, 0.03, POLE, 6);
  { const zf = 11.9, zt = 9.75, xf = wx + 0.35, y0 = foot(xf, zf) - 0.05, y1 = 3.4; for (const e of [0, 0.44]) stage.pole([xf + e, y0, zf], [xf + e * 0.88 + 0.03, y1, zt], 0.036, 0.03, POLE, 7); for (let i = 1; i < 11; i++) { const t = i / 11, y = lerp(y0, y1, t), z = lerp(zf, zt, t); stage.pole([xf - 0.03, y, z], [xf + 0.47 - 0.05 * t, y + 0.01, z], 0.019, 0.017, WOOD, 6); } }
  // left on the staging: two buckets, a coil, a maul, a strip of oakum
  stage.coil(0.2, 5, ROPE, [wx + 0.9, deckY + 0.12, 3.4], 3); stage.pole([wx + 0.35, deckY + 0.17, -1.2], [wx + 1.0, deckY + 0.15, -0.95], 0.018, 0.018, FRESH, 6); stage.add(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 9), WOOD, [wx + 1.0, deckY + 0.17, -0.95], [Math.PI / 2, 1.2, 0]);
  stage.done(ship, undefined, true);
  // the drawing table, under an awning
  const T = { x: -10.5, z: 25.5 }, desk = new THREE.Group(), me = new V(-0.32, 0, 1.135).applyAxisAngle(new V(0, 1, 0), 0.55).add(new V(T.x, 0, T.z)), low = (await captain("lean", me.x, 0, me.z, Math.PI + 0.55, g, sand)).position.y; desk.position.set(T.x, low - 0.003, T.z); desk.rotation.y = 0.55; g.add(desk); // he has both hands on the drawing, his back to you; the table is set to his height
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 1.7), aged); top.position.set(0, 1.0, 0); top.rotation.x = 0.17; top.castShadow = top.receiveShadow = true; desk.add(top); const legs: THREE.BufferGeometry[] = []; for (const x of [-1.15, 1.15]) for (const z of [-0.65, 0.65]) legs.push(timber([new V(x, -0.5, z), new V(x * 0.96, 1.0 - z * 0.17, z)], 0.1, 0.1, () => new V(0, 0, 1))); put(merge(legs), aged, desk);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.48, 12, 1), weather(new THREE.MeshStandardMaterial({ map: drawing(await photo("/y/word.webp")), color: 0xe2ddd2, roughness: 0.95, side: THREE.DoubleSide }))); { const p = sheet.geometry.getAttribute("position"); for (let i = 0; i < p.count; i++) p.setZ(i, 0.05 * Math.pow(Math.abs(p.getX(i)) / 1.15, 6)); sheet.geometry.computeVertexNormals(); } sheet.rotation.x = -Math.PI / 2 + 0.17; sheet.position.set(0, 1.0445, 0); sheet.receiveShadow = true; desk.add(sheet);
  const awn = cloth(canvasTexture(64, 64, (c) => { c.fillStyle = "#cdbf9e"; c.fillRect(0, 0, 64, 64); }), 5.4, 4.2, { wind: 0.35, tatter: 0.3, seed: 5 }); awn.position.set(0, 3.05, -0.5); awn.rotation.x = -Math.PI / 2 + 0.24; desk.add(awn);
  const poles: THREE.BufferGeometry[] = []; for (const [x, z, h] of [[-2.6, 1.5, 2.55], [2.6, 1.5, 2.55], [-2.6, -2.5, 3.6], [2.6, -2.5, 3.6]]) poles.push(timber([new V(x, -0.8, z), new V(x, h, z)], 0.11, 0.11, () => new V(0, 0, 1))); put(merge(poles), aged, desk);
  const l1 = lamp(0xffb066, 6.5, 13, 0.9); l1.position.set(1.0, 1.42, -0.55); desk.add(l1); const lampAt = desk.localToWorld(new V(1.0, 1.42, -0.55)).sub(g.position); desk.updateMatrixWorld(true);
  await rest();
  // timber waiting: sawn planks on bearers with sticks between, so the air gets round them
  const stack: THREE.BufferGeometry[] = [], G0 = (x: number, z: number) => sand(x, z), sx = 15.6, sz = 15.5, base = Math.max(...[-4, -1.3, 1.3, 4].flatMap((d) => [0, 3.4].map((e) => G0(sx + e, sz + d)))) + 0.24;
  for (const d of [-4, -1.3, 1.3, 4]) { stack.push(timber([new V(sx - 0.35, G0(sx, sz + d) + 0.04, sz + d), new V(sx + 3.6, G0(sx + 3.4, sz + d) + 0.04, sz + d)], 0.3, 0.3, () => new V(0, 1, 0))); for (let k = 0; k < 5; k++) stack.push(timber([new V(sx - 0.2, base + 0.125 + k * 0.15, sz + d + 0.02 * k), new V(sx + 3.3 - k * 0.2, base + 0.125 + k * 0.15, sz + d)], 0.07, 0.035, () => new V(0, 1, 0))); }
  for (let k = 0; k < 6; k++) for (let i = 0; i < 8 - Math.floor(k / 2); i++) { const x = sx + i * 0.42 + (r() - 0.5) * 0.05, z = sz + (r() - 0.5) * 0.7, l = 4.4 + r() * 0.8; stack.push(timber([new V(x, base + 0.05 + k * 0.15, z - l), new V(x + (r() - 0.5) * 0.08, base + 0.05 + k * 0.15, z + l)], 0.37, 0.105, () => new V(0, 1, 0))); } put(merge(stack), raw, g);
  // where the work is. Sawing: a log on trestles with the cut half run
  const at0 = (x: number, z: number, y = 0): [number, number, number] => [x, sand(x, z) + y, z], litter: Mark[] = [], horse = (x: number, z: number, ry: number, h = 0.72, w = 0.95) => { const c = Math.cos(ry), e = Math.sin(ry), q = (u: number, y: number, v: number): [number, number, number] => { const X = x + u * c + v * e, Z = z - u * e + v * c; return [X, (y ? sand(x, z) + y : sand(X, Z) - 0.04), Z]; }; bits.pole(q(-w / 2, h, 0), q(w / 2, h, 0), 0.055, 0.05, WOOD, 6); for (const u of [-0.36, 0.36]) for (const v of [-0.27, 0.27]) bits.pole(q(u * w * 1.1, 0, v), q(u * w * 0.95, h + 0.02, v * 0.1), 0.033, 0.03, WOOD, 6); return sand(x, z) + h; };
  { const a = horse(-1.9, 28.2, 0.25), b = horse(0.7, 27.6, 0.2), p = (t: number, u: number, y: number): [number, number, number] => [lerp(-2.6, 1.5, t) + u * 0.22, lerp(a, b, t) + y, lerp(28.4, 27.45, t) + u * 0.97]; // a plank being shaped, an adze sunk in it, and the plane lying on top
    const W: THREE.BufferGeometry[] = [timber([new V(...p(0, -0.1, 0.1)), new V(...p(0.5, -0.06, 0.1)), new V(...p(1, -0.16, 0.1))], 0.3, 0.075, () => new V(0, 1, 0)), timber([new V(...p(0.02, 0.24, 0.09)), new V(...p(0.9, 0.22, 0.09))], 0.2, 0.05, () => new V(0, 1, 0))]; put(merge(W), raw, g);
    bits.box(0.32, 0.075, 0.075, FRESH, p(0.55, -0.06, 0.18), [0, 0.3, 0]); bits.box(0.03, 0.12, 0.06, IRON, p(0.55, -0.06, 0.24), [0, 0.3, 0.5]); bits.pole(p(0.2, -0.1, 0.15), p(0.05, 0.1, 0.72), 0.02, 0.016, FRESH, 6); bits.box(0.1, 0.03, 0.2, IRON, p(0.2, -0.1, 0.17), [0.35, 0.9, 0]);
    litter.push({ x: -0.6, z: 28.5, w: 3.6, l: 2.4, ry: 0.2, kind: "dust", col: [1.42, 1.3, 1.05], a: 0.8 }, ...[[-1.2, 28.7], [0.2, 28.4], [-0.4, 27.2], [1.1, 27.2], [-2.3, 27.6]].map(([x, z], i): Mark => ({ x, z, w: 1.5, l: 1.5, ry: i * 1.7, kind: "curls", col: [1.62, 1.42, 1.02], a: 1 })));
    for (let i = 0; i < 34; i++) { const q = r(), x = -0.7 + (r() + r() - 1) * 2.1, z = 28.1 + (r() + r() - 1) * 1.3; const o = new THREE.TorusGeometry(0.035 + 0.04 * q, 0.014, 3, 9, 3.6 + q * 2.2); o.scale(1, 1, 1.9); bits.add(o, [0.66, 0.5, 0.29], at0(x, z, 0.03), [r() * 3, r() * 6, r() * 3]); } }
  // the light is going and the work is not done: lanterns set where the hands were. One in her belly, so the ribs show against it
  { const P = (x: number, y: number, z: number, power: number, reach: number) => { const l = lamp(0xffa552, power, reach, 0.9); l.position.set(SX + x, SY + y + 0.286, SZ + z); g.add(l); lit.push(l); }, post = (x: number, z: number, h: number, arm: number) => { const y = foot(x, z), X = SX + x, Z = SZ + z; bits.pole([X, SY + y - 0.4, Z], [X + 0.05, SY + y + h, Z], 0.05, 0.036, POLE, 7); bits.pole([X - 0.05, SY + y + h - 0.12, Z], [X + arm, SY + y + h - 0.04, Z + 0.05], 0.026, 0.02, POLE, 6); bits.pole([X + 0.05, SY + y + h - 0.5, Z], [X + arm * 0.6, SY + y + h - 0.08, Z + 0.03], 0.018, 0.016, POLE, 5); bits.pole([X + arm * 0.92, SY + y + h - 0.05, Z + 0.05], [X + arm * 0.92, SY + y + h - 0.32, Z + 0.05], 0.008, 0.008, ROPE, 4); return y + h - 0.86; };
    P(0, 0.14, -5.2, 16, 13); P(wx + 0.75, deckY + 0.1, 1.9, 15, 11); P(-5.9 + 0.83, post(-5.9, 15.4, 2.7, 0.9), 15.45, 20, 14); }
  // the sign painter's corner: pieces of pages, painted up large and stood out to dry
  const boards_ = [{ src: "/y/lake.webp", x: -17.5, z: 11.5, ry: -0.1, w: 6.6, h: 3.57, up: 0.75, glow: 0.2 }, { src: "/y/shapes.webp", x: -8.7, z: -0.8, ry: -0.3, w: 4.1, h: 3.33, up: 0.7, glow: 0.26 }, { src: "/y/tiles.webp", x: SX + wx - 0.42, z: 5.4, ry: -Math.PI / 2, w: 5.9, h: 3.09, glow: 0.2, hang: SY + deckY - 0.12 }, { src: "/y/game.webp", x: SX + wx - 0.42, z: 14.2, ry: -Math.PI / 2, w: 5.8, h: 1.93, glow: 0.09, hang: SY + deckY - 0.12 }].map((q) => {
    const tilt = q.hang ? 0 : -0.13, y = q.hang ? q.hang - q.h : sand(q.x, q.z) + q.up!, M = new THREE.Matrix4().compose(new V(q.x, y, q.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, q.ry, 0, "YXZ")), new V(1, 1, 1)), at = (u: number, v: number, d: number): [number, number, number] => { const p = new V(u, v, d).applyMatrix4(M); return [p.x, p.y, p.z]; }, rot: [number, number, number] = [tilt, q.ry, 0], W = q.w / 2;
    const o = put(new THREE.PlaneGeometry(q.w, q.h), painted(q.src, q.w, q.h, q.glow), g); o.position.set(...at(0, q.h / 2, 0.035)); o.rotation.set(tilt, q.ry, 0, "YXZ"); bits.box(q.w, q.h, 0.05, WOOD, at(0, q.h / 2, 0), rot); for (const u of [-0.32, 0.32]) bits.box(0.14, q.h + 0.06, 0.07, WOOD, at(u * q.w, q.h / 2, -0.06), rot);
    if (q.hang) for (const u of [-0.36, 0.36]) bits.pole(at(u * q.w, q.h - 0.12, 0.05), at(u * q.w, q.h + 0.2, -0.05), 0.022, 0.022, ROPE, 5).ring(0.05, 0.02, ROPE, at(u * q.w, q.h - 0.14, 0.05), [0, q.ry, 0]);
    else { for (const u of [-W * 0.74, W * 0.74]) { const top = at(u, q.h + 0.35, -0.12), low = at(u, -q.up! - 0.3, -0.12), back = at(u * 0.8, 0, -1.7), hold = at(u, q.h * 0.8, -0.14); bits.pole(low, top, 0.075, 0.06, POLE, 7).pole([back[0], sand(back[0], back[2]) - 0.15, back[2]], hold, 0.06, 0.05, POLE, 7); } bits.pole(at(-W * 0.86, -0.06, 0.02), at(W * 0.86, -0.06, 0.02), 0.07, 0.07, POLE, 7); }
    return { ...q, y, at }; });
  { const L = (n: number, u: number, d: number, power: number, reach: number) => { const q = boards_[n], [x, , z] = q.at(u, 0, d), l = lamp(0xffa552, power, reach, 0.9); l.position.set(x, sand(x, z) + 0.286, z); g.add(l); lit.push(l); }; L(0, 2.1, 2.1, 22, 14); L(1, 1.5, 1.5, 12, 10); const x = SX + wx - 1.75, y = SY + deckY - 0.95, z = 9.6; bits.pole([SX + wx, SY + deckY - 0.02, z], [x - 0.1, SY + deckY + 0.02, z], 0.045, 0.035, POLE, 6).pole([x, SY + deckY, z], [x, y + 0.42, z], 0.008, 0.008, ROPE, 4); const l = lamp(0xffa552, 24, 14, 0.9); l.position.set(x, y + 0.1, z); g.add(l); lit.push(l); }
  // round logs with the bark on, and one squared off beside them
  { const bark: [number, number, number][] = [[0.115, 0.085, 0.06], [0.14, 0.1, 0.068], [0.1, 0.078, 0.058]]; [[14.6, 25.6, 0], [15.25, 25.7, 0], [15.95, 25.75, 0], [14.95, 25.65, 1], [16.75, 26.1, 0]].forEach(([x, z, up], i) => { const R = 0.3 + 0.03 * (i % 3), a: [number, number, number] = [x - 0.5, sand(x - 0.5, z - 3) + R * 0.9 + up * 0.52, z - 3], b: [number, number, number] = [x + 0.5, sand(x + 0.5, z + 3) + R * 0.9 + up * 0.52, z + 3]; bits.pole(a, b, R, R * 0.86, bark[i % 3], 12); const d = new V(...b).sub(new V(...a)).normalize(); for (const [e, q] of [[a, -0.012], [b, 0.012]] as const) bits.pole([e[0], e[1], e[2]], [e[0] + d.x * q, e[1] + d.y * q, e[2] + d.z * q], R * 0.9, R * 0.88, FRESH, 12); }); }
  // tar: an iron pot over a small fire by the part being painted, brushes, and its smoke
  const pot = { x: -3.4, z: 21.6 }, py = sand(pot.x, pot.z), fire = lamp(0xff7a2a, 12, 8, 0.6);
  bits.lathe([[0.001, 0.2], [0.14, 0.21], [0.25, 0.3], [0.285, 0.44], [0.25, 0.58], [0.235, 0.62], [0.27, 0.65], [0.262, 0.665], [0.222, 0.63], [0.225, 0.56]], IRON, [pot.x, py + 0.12, pot.z], [0, 0, 0], 18); bits.add(new THREE.CircleGeometry(0.235, 16), TAR, [pot.x, py + 0.69, pot.z], [-Math.PI / 2, 0, 0]); for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4, X = Math.cos(a), Z = Math.sin(a); bits.pole([pot.x + X * 0.68, sand(pot.x + X * 0.68, pot.z + Z * 0.68) - 0.05, pot.z + Z * 0.68], [pot.x - X * 0.05, py + 1.72, pot.z - Z * 0.05], 0.03, 0.022, WOOD, 6); bits.pole([pot.x + Math.cos(a) * 0.24, py + 0.77, pot.z + Math.sin(a) * 0.24], [pot.x, py + 1.55, pot.z], 0.006, 0.006, IRON, 4); }
  for (let i = 0; i < 6; i++) { const a = i * 1.05; bits.pole([pot.x + Math.cos(a) * 0.42, py + 0.05, pot.z + Math.sin(a) * 0.42], [pot.x + Math.cos(a) * 0.04, py + 0.13, pot.z + Math.sin(a) * 0.04], 0.04, 0.028, i % 2 ? [0.03, 0.025, 0.022] : WOOD, 6); } for (let i = 0; i < 9; i++) bits.lathe([[0.001, 0.09], [0.07, 0.08], [0.1, 0.03], [0.08, 0], [0.001, 0]], [0.24, 0.225, 0.2], at0(pot.x + Math.cos(i * 0.7) * 0.5, pot.z + Math.sin(i * 0.7) * 0.5, -0.02), [0, i, 0], 7);
  fire.position.set(pot.x, py + 0.2, pot.z); g.add(fire); const smoke = plume(9, 6.5, 0.16, 1.5, { dark: [0.42, 0.42, 0.44], drift: 3.4, speed: 0.085, alpha: 0.26 }); smoke.position.set(pot.x, py + 0.8, pot.z); smoke.layers.set(0); g.add(smoke);
  { const [bx, by, bz] = at0(pot.x + 1.15, pot.z + 0.35); bits.box(0.9, 0.05, 0.26, WOOD, [bx, by + 0.3, bz], [0, 0.4, 0]); for (const e of [-0.36, 0.36]) bits.box(0.05, 0.32, 0.24, WOOD, [bx + e * 0.92, by + 0.13, bz - e * 0.39], [0, 0.4, 0]); for (let i = 0; i < 3; i++) { const x = bx - 0.24 + i * 0.22, z = bz + 0.1 - i * 0.09; bits.pole([x, by + 0.345, z - 0.16], [x + 0.03, by + 0.345, z + 0.12], 0.014, 0.017, FRESH, 6); bits.box(0.07, 0.03, 0.12, i ? [0.235, 0.066, 0.036] : TAR, [x + 0.035, by + 0.345, z + 0.18], [0, 0.1, 0]); } }
  litter.push({ x: pot.x, z: pot.z, w: 2.4, l: 2.2, kind: "stain", col: [0.3, 0.28, 0.27], a: 0.85 }, { x: pot.x + 1.5, z: pot.z - 0.9, w: 1.2, l: 0.9, ry: 1, kind: "stain", col: [0.12, 0.1, 0.09], a: 0.9 });
  // rope in its turns, an anchor stone, spare blocks by the bow
  bits.coil(0.42, 9, ROPE, at0(1.6, 24.4), 5); bits.coil(0.34, 6, ROPE, at0(-13.7, 23.1), 8); bits.pole(at0(1.95, 24.7, 0.02), at0(4.2, 26.9, 0.02), 0.024, 0.024, ROPE, 5);
  { const [x, h, z] = at0(9.8, 20.4); for (let i = 0; i < 5; i++) bits.box(0.34 + 0.05 * (i % 2), 0.27, 1.1 - 0.1 * i, i % 2 ? WOOD : [0.26, 0.175, 0.1], [x + (i % 3) * 0.42 - (i > 2 ? 0.63 : 0) + (i > 2 ? 0.2 : 0), h + 0.11 + (i > 2 ? 0.27 : 0), z + 0.1 * (i % 2)], [0, 0.08 * (i - 2), 0]); }
  bits.done(g); await rest();
  // what feet and sledges have done to the ground, and what fell off the work
  for (let i = 0; i < 16; i++) { const z = lerp(-4, 26, i / 15), sd = i % 2 ? -1 : 1; litter.push({ x: SX + sd * (1.6 + r() * 2.6), z, w: 3 + r() * 1.6, l: 2.4 + r() * 1.4, ry: r() * 6, kind: "dust", col: [1.4, 1.27, 1.02], a: 0.55 + 0.4 * r() }, { x: SX - 2.4 - r() * 3.4, z: z + r(), w: 1.4, l: 1.4, ry: r() * 6, kind: "curls", col: [1.5, 1.32, 0.98], a: 0.9 }); }
  for (const e of [-0.55, 0.55]) for (let i = 0; i < 22; i++) { const t = i / 21, x = lerp(13.6, -8, t) + e * 0.35, z = lerp(24, 37, t) + 3 * Math.sin(t * 3) + e * 0.9; litter.push({ x, z, w: 0.4, l: 1.35, ry: Math.atan2(-1.03, 0.62 + 0.43 * Math.cos(t * 3)), kind: "rut", a: 0.75 }); } // a sledge has come and gone with the logs
  litter.push(...walk([[-10.9, 27.2], [-8, 27.6], [-4.8, 27.9], [-2.7, 28.9]], 3), ...walk([[-9.9, 27.5], [-7.2, 25.4], [-4.9, 23], [-4.2, 22.6]], 5), ...walk([[-3, 22.8], [-2.6, 25.4], [-1.6, 27.1]], 6), ...walk([[-16, 38], [-13.5, 33], [-11.6, 28.4]], 7), ...walk([[13.4, 20], [8, 23.6], [2.6, 26.6]], 9));
  await rest(); const near = marks(sand, litter); g.add(near); const dust = specks(110, [34, 9, 34], { color: 0xffdcae, power: 0.2, size: 0.034, vel: [0.22, 0.05, 0.12], wander: 0.7 }); dust.position.set(-4, 1.6, 22); g.add(dust);
  const tall = (l: Spot[]) => l.map((p, i) => ({ ...p, sy: 0.78 + 0.5 * ((i * 0.618) % 1), rx: (p.rx ?? 0) + 0.08 * Math.sin(i * 2.4), rz: (p.rz ?? 0) + 0.08 * Math.sin(i * 3.7) }));
  const B4: [number, number, number, number] = [-160, -150, 160, 130], clear = (x: number, z: number) => !(Math.abs(x) < 34 && z > -16 && z < 130);
  const on = (x: number, z: number, o: Partial<Spot> = {}) => s.on(x, z, { ry: r() * 6, sink: 0.03, ...o });
  await Promise.all([
    plant(g, "wine_barrel_01", [on(-14.6, 21.9, { s: 1.05 }), on(-15.45, 22.6, { s: 1.05 }), on(-5.0, 20.7), on(9.2, 22.3, { s: 1.05 })], { dull: 0xdcf0e0 }), plant(g, "wooden_crate_02", [on(-13.6, 24.6, { s: 1.15, ry: 0.5 })], { dull: 0xb4d4c0 }), plant(g, "wooden_bucket_01", [on(-2.0, 21.0, { s: 0.95 }), { x: SX + wx + 0.55, y: SY + deckY + 0.12, z: SZ + 6.2, s: 0.9 }, { x: SX + wx + 0.8, y: SY + deckY + 0.12, z: SZ + 5.7, s: 0.85, ry: 2 }], { dull: 0xc4dccc }),
    plant(g, "wooden_lantern_01", [lampAt, ...lit.map((l) => l.position)].map((p, i) => ({ x: p.x, y: p.y - 0.286, z: p.z, s: 1.5, ry: i * 1.3 }))),
    plant(g, "grove", tall(s.scatter(300, B4, (x, z, h, k) => h > 2.8 && k < 1.3 && clear(x, z), [0.8, 1.5], 4.6, 0.75, 0.1)), { split: true, sway: 0.3, cut: 1500, from: [0, 60], reflect: false, shadow: "leaves", pick: ["fig_0", "acacia_0", "fig_1", "acacia_1", "fig_0", "almond_1"] }),
    plant(g, "palm", s.scatter(34, B4, (x, z, h, k) => h > 1.5 && h < 9 && k < 0.5 && clear(x, z), [0.8, 1.25], 8, 0.05, 0.14), { split: true, sway: 1, lod: "palm_far" }),
    plant(g, "grove", s.scatter(150, [-70, -40, 70, 100], (x, z, h, k) => h > 1.6 && h < 8 && k < 0.8 && Math.abs(x) > 24, [0.5, 1.5], 1.8, 0.42, 0.2), { split: true, sway: 0.25, cut: 300, reflect: false, pick: ["scrub_0", "scrub_1"] }),
  ]);
  boulders(g, s.scatter(30, B4, (x, z, h) => h > -2 && h < 4 && Math.abs(x) > 26, [0.6, 2.8], 5, 0.3, 0.8), limestone(), 8);
  const boat = (await model("dutch_ship_medium")).clone(true); boat.position.set(-52, -0.3, 84); boat.rotation.set(0.02, 0.7, 0.03); g.add(boat);
  const eye = (n: number, far: number, fov: number, side = 0, rise = 0): Shot => { const q = boards_[n], m = q.h / 2; return { p: q.at(side, m + rise, far), l: q.at(side * 0.15, m - q.h * 0.16, 0), fov, dof: 0.1, pin: q.at(0, q.h + 0.35, 0), tall: { p: q.at(0, m, q.w * 1.52), l: q.at(0, m - q.w * 0.36, 0), fov: 60, dof: 0 } }; };
  items.push(eye(0, 8.2, 40, -1.1, -0.3), eye(1, 6.9, 41, 0.7, -0.1), eye(2, 6.2, 44, 1.0, -0.2), eye(3, 5.4, 44, -0.9, -0.1), { p: [T.x + 3.0, low + 3.05, T.z + 2.05], l: [T.x - 0.1, low + 0.86, T.z + 0.05], fov: 38, dof: 0.18, pin: [T.x, low + 1.5, T.z], tall: { p: [T.x + 3.5, low + 2.95, T.z + 3.6], l: [T.x + 0.15, low + 0.35, T.z + 0.1], fov: 50, dof: 0 } });
  return { id: "yard", group: g, items, arrive: { p: [-21.6, 5.9, 38], l: [-3.1, 4.8, 8], fov: 47, shut: true, tall: { p: [-15.5, 9.6, 48], l: [-8.8, 1.2, 8], fov: 60 } }, moor: { x: 44, z: 118, heading: -0.5 }, update(t, dt, item, cam) { l1.userData.flicker(t); fire.userData.flicker(t); lit.forEach((l, i) => { l.userData.flicker(t); if (i === 0 || i > 3) l.visible = item >= 0; }); /* only five lamps burn at once: from the beach they are the desk, the fire, the staging, the bow and the lake */ const c = !cam || Math.hypot(cam.x - g.position.x, cam.z - g.position.z) < 150; smoke.visible = dust.visible = near.visible = c; } };
}
