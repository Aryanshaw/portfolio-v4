import * as THREE from "three";
import { texture } from "./assets";
import type { Spot } from "./kit";
import type { Site } from "./isles/common";
import { clamp, lerp, rng, smooth, weather } from "./shared";

/**
 * Limestone towers. A height map can't hold a wall that leans over, so each tower is its own surface:
 * a column pushed in and out by buttresses, beds of rock, and the notch the tide cuts at its foot.
 */
export type Tower = { x: number; z: number; r: number; h: number; seed: number; /** stretch along its own x */ ell?: number; rot?: number; lean?: [number, number]; /** a cave: bearing, half width in radians, height */ cave?: [number, number, number] };

const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const n3 = (x: number, y: number, z: number) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), q = (t: number) => t * t * (3 - 2 * t), f = q(x - i), g = q(y - j), h = q(z - k), l = lerp;
  return l(l(l(hash(i, j, k), hash(i + 1, j, k), f), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), f), g), l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), f), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), f), g), h);
};
const fbm3 = (x: number, y: number, z: number, o = 3) => { let a = 0.5, v = 0; for (let i = 0; i < o; i++) { v += a * n3(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; } return v / (1 - 0.5 ** o); };
const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Distance from the tower's axis at a bearing and a height above its foot. Also how hollow the spot is. */
function radius(t: Tower, a: number, y: number, out: { r: number; dent: number }) {
  const c = Math.cos(a), s = Math.sin(a), S = t.seed * 17.3, R = t.r, px = c * R, pz = s * R;
  const slow = fbm3(px * 0.045 + S, y * 0.018, pz * 0.045, 3) - 0.5, rough = fbm3(px * 0.2 + S, y * 0.16, pz * 0.2, 3) - 0.5;
  // joints: the rock splits along cracks into blocks, and each block sits a little further in or out
  const block = (w: number, hgt: number, k: number) => {
    const u = (a * R) / w + slow * 2.6 + n3(px * 0.13 + S, y * 0.11, pz * 0.13) * 0.9, i = Math.floor(u), v = y / hgt + hash(i, t.seed, k) + slow * 1.4, j = Math.floor(v), f = u - i, g = v - j;
    const here = hash(i, j + 50, k + t.seed), side = hash(i + 1, Math.floor(v - hash(i, t.seed, k) + hash(i + 1, t.seed, k)) + 50, k + t.seed), top = hash(i, j + 51, k + t.seed);
    return lerp(lerp(here, side, smooth(f, 0.86, 1)), top, smooth(g, 0.9, 1)) - 0.5;
  };
  const big = block(9.5, 19, 1), small = block(4.1, 6.2, 2), crack = Math.pow(1 - Math.abs(n3(px * 0.12 + S, y * 0.016, pz * 0.12 + 9) * 2 - 1), 9);
  const top = t.h * (1 + slow * 0.34), v = y / top, crown = Math.pow(Math.max(0, 1 - Math.pow(clamp(v, 0, 1), 5.5)), 0.42); // broad, broken heads, no two sides the same height
  const foot = 1 - Math.min(0.2, 2.4 / R) * Math.exp(-(((y - 3.2) / 2.5) ** 2)), lean = 1 - 0.12 * v; // the notch the tide cuts
  const push = slow * R * 0.62 + big * 4.4 + small * 1.9 + rough * 2.2 - crack * 3.4;
  let r = (R * lean + push * smooth(crown, 0.1, 0.8)) * foot, dent = clamp(0.5 - (big * 4.4 + small * 1.9 + rough * 2.2) * 0.13 + crack * 0.7 + (1 - foot) * 2.4, 0, 1);
  if (t.cave) { const [b, hw, hh] = t.cave, q = Math.hypot(turn(a, b) / hw, y / hh) + rough * 0.35 + small * 0.12, k = 1 - smooth(q, 0.66, 1); r -= k * R * 0.5; dent = Math.max(dent, k * 1.6); }
  out.r = Math.max(0.01, r * crown); out.dent = dent;
}

/** One great tower is really several, grown together: shoulders of other heights leaning on the main one. */
function cluster(t: Tower): Tower[] {
  const r = rng(t.seed * 97 + 5), n = t.r > 20 ? 4 : t.r > 14 ? 3 : 2, a0 = r() * 6.283;
  return [t, ...Array.from({ length: n }, (_, i) => { let a = a0 + (i / n) * 6.283 + (r() - 0.5) * 1.1; if (t.cave && Math.abs(turn(a, 1.57)) < 0.75) a += 1.5; const R = t.r * (0.42 + 0.26 * r()), d = t.r * (0.74 + 0.2 * r()); return { x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, r: R, h: t.h * (0.42 + 0.44 * r()), seed: t.seed * 31 + i + 1 }; })];
}

function tower(t: Tower, nu: number, nv: number, ground: (x: number, z: number) => number) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), shade = new Float32Array((nu + 1) * (nv + 1) * 2), idx: number[] = [], o = { r: 0, dent: 0 }, ell = t.ell ?? 1, cr = Math.cos(t.rot ?? 0), sr = Math.sin(t.rot ?? 0), [lx, lz] = t.lean ?? [0, 0], base = Math.min(0, ground(t.x, t.z)) - 5;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = ((i % nu) / nu) * Math.PI * 2, v = j / nv, y = t.h * (v < 0.8 ? v * 1.1 : 0.88 + (v - 0.8) * 1.5); radius(t, a, y, o);
    const X = Math.cos(a) * o.r * ell, Z = Math.sin(a) * o.r, k = j * (nu + 1) + i, top = t.h * (1 + (fbm3(Math.cos(a) * t.r * 0.045 + t.seed * 17.3, y * 0.018, Math.sin(a) * t.r * 0.045, 3) - 0.5) * 0.34), up = Math.min(y, top) + (y < 6 ? (base * (6 - y)) / 6 : 0) + (n3(X * 0.16 + t.seed, 0, Z * 0.16) - 0.5) * 5 * smooth(y, top * 0.86, top);
    const x = t.x + X * cr - Z * sr + lx * (y / t.h) ** 2, z = t.z + X * sr + Z * cr + lz * (y / t.h) ** 2;
    pos.set([x, up, z], k * 3); shade[k * 2] = o.dent; shade[k * 2 + 1] = up - ground(x, z);
    if (i < nu && j < nv) { const q = k + nu + 1; idx.push(k, q, k + 1, k + 1, q, q + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("shade", new THREE.BufferAttribute(shade, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.getAttribute("normal") as THREE.BufferAttribute; // close the seam
  for (let j = 0; j <= nv; j++) { const p = j * (nu + 1), q = p + nu; const x = n.getX(p) + n.getX(q), y = n.getY(p) + n.getY(q), z = n.getZ(p) + n.getZ(q), l = Math.hypot(x, y, z) || 1; n.setXYZ(p, x / l, y / l, z / l); n.setXYZ(q, x / l, y / l, z / l); }
  return g;
}

const join = (list: THREE.BufferGeometry[]) => {
  const out = new THREE.BufferGeometry(), idx: number[] = []; let base = 0;
  for (const g of list) { for (const i of g.index!.array) idx.push(i + base); base += g.getAttribute("position").count; }
  for (const k of ["position", "normal", "shade"]) { const size = list[0].getAttribute(k).itemSize, a = new Float32Array(base * size); let o = 0; for (const g of list) { a.set(g.getAttribute(k).array as Float32Array, o); o += g.getAttribute(k).array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, size)); }
  out.setIndex(idx); return out;
};

/** Pale stone, black where rain runs, rust where it seeps, green on anything flat enough to hold soil. */
function limestone() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.userData.rim = 0.2; m.userData.wet = 1;
  const u = { tR: { value: texture("/t/rock_face_03.webp", true) }, tRn: { value: texture("/t/rock_face_03_n.webp") }, tT: { value: texture("/t/forest_leaves_03.webp", true) } };
  return weather(m, (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 shade; varying vec2 vSh; varying vec3 vWn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSh=shade; vWn=normal;\n#ifdef USE_INSTANCING\nvWn=normalize(mat3(instanceMatrix)*normal);\n#endif\n");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vSh; varying vec3 vWn; uniform sampler2D tR,tRn,tT; vec3 gN; float gR;")
      .replace("#include <map_fragment>", `{ vec3 P=vAirPos, W=normalize(vWn); vec2 b=abs(W.xz)+.001; b=pow(b,vec2(4.)); b/=b.x+b.y;
          vec3 qa=texture2D(tRn,P.zy*.11).rgb, qb=texture2D(tRn,P.xy*.11).rgb, q=qa*b.x+qb*b.y;
          vec3 c=texture2D(tR,P.zy*.11).rgb*b.x+texture2D(tR,P.xy*.11).rgb*b.y, f=texture2D(tR,P.zy*.027+.4).rgb*b.x+texture2D(tR,P.xy*.027+.4).rgb*b.y; c=mix(c,f,.42);
          float l=dot(c,vec3(.35,.5,.15)); c=mix(vec3(l),c,.35)*vec3(2.35,2.22,2.02);
          float big=fbm(P.xz*.03+P.y*.021), mid=fbm(vec2(dot(P.xz,vec2(.7,.7))*.11,P.y*.13)), bed=fbm(vec2(P.y*.62+big*4.,dot(P.xz,vec2(.02,.013))));
          c*=(.74+.5*big)*(.7+.6*bed);
          float steep=1.-smoothstep(.35,.7,W.y);
          #define FACE(fx,fy,o) (fbm(vec2(P.z*fx+o,P.y*fy))*b.x+fbm(vec2(P.x*fx+o+3.,P.y*fy))*b.y)
          float run=FACE(.55,.028,3.)*.62+FACE(1.9,.05,0.)*.38; // rain keeps to the same paths for centuries
          c=mix(c,c*vec3(.2,.21,.23),smoothstep(.5,.68,run)*steep*.86);
          c=mix(c,c*vec3(1.28,.82,.46),smoothstep(.54,.72,FACE(.21,.05,7.))*steep*.62*(1.-smoothstep(.5,.68,run)));
          float soil=smoothstep(.42,.7,W.y+(mid-.5)*.5)*smoothstep(3.5,9.,P.y); vec3 g=texture2D(tT,P.xz*.16).rgb*vec3(.5,.66,.34)*(.5+.9*mid); c=mix(c,g,soil*.92);
          c=mix(c,c*vec3(.5,.66,.34),smoothstep(.55,.75,fbm(P.xz*.12+P.y*.09))*steep*.4*smoothstep(4.,12.,P.y)); // lichen
          c*=mix(1.14,.24,smoothstep(.4,1.,vSh.x))*mix(1.,.12,smoothstep(1.,1.5,vSh.x)); // hollows, and the dark of the cave
          float tide=smoothstep(2.6,.9,P.y+(mid-.5)*1.2); c=mix(c,c*vec3(.3,.31,.25),tide*.85); // the dark band the sea leaves
          float sand=smoothstep(1.5,.0,vSh.y+(mid-.5)*1.4)*step(.3,P.y)*(1.-tide); c=mix(c,vec3(.55,.46,.33)*(.7+.5*mid),sand*.8);
          diffuseColor.rgb=c; gR=mix(clamp(q.b*1.05,.45,1.),.3,tide*.8); vec2 na=qa.xy*2.-1., nb=qb.xy*2.-1.; gN=normalize(W+(vec3(0.,na.y,na.x)*b.x+vec3(nb.x,nb.y,0.)*b.y)*(1.15-.6*soil)); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gR;")
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(gN,0.)).xyz);");
  }, "limestone");
}

export type Ledge = { x: number; y: number; z: number; nx: number; nz: number; up: number; h: number };
/** Raises the towers. Hands back the places a tree could root, and the places a vine could hang from. */
export async function cliffs(s: Site, list: Tower[]) {
  const near: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [], tops: Ledge[] = [], lips: Ledge[] = [], ground = (x: number, z: number) => s.y(x, z);
  for (const t of list.flatMap(cluster)) {
    const nu = Math.round(clamp(t.r * 4.4, 40, 132)), g = tower(t, nu, Math.round(clamp(t.h * 1.15, 26, 84)), ground); near.push(g); if (t.r > 9) far.push(tower(t, 30, 18, ground));
    const p = g.getAttribute("position"), n = g.getAttribute("normal"), sh = g.getAttribute("shade");
    for (let i = 0; i < p.count; i++) { const L = { x: p.getX(i), y: p.getY(i), z: p.getZ(i), nx: n.getX(i), nz: n.getZ(i), up: n.getY(i), h: t.h }; if (sh.getY(i) < 4) continue; if (L.up > 0.66) tops.push(L);
      const d = i - 2 * (nu + 1); if (d >= 0 && L.up > 0.3 && n.getY(d) < 0.22 && L.y > 9) { const q = Math.hypot(n.getX(d), n.getZ(d)) || 1; lips.push({ ...L, nx: n.getX(d) / q, nz: n.getZ(d) / q }); } } // where a ledge turns into a drop
    await new Promise((r) => setTimeout(r)); // one tower a turn, so the title never stutters
  }
  const m = limestone(), a = new THREE.Mesh(join(near), m), b = new THREE.Mesh(join(far), m); a.castShadow = a.receiveShadow = true; b.layers.set(1); s.group.add(a, b);
  return { tops, lips, stone: m };
}

/** Picks places out of a list, keeping them apart. */
export function choose(from: Ledge[], n: number, gap: number, seed: number, ok: (l: Ledge) => boolean = () => true) {
  const r = rng(seed), out: Ledge[] = [];
  for (let k = 0; k < n * 40 && out.length < n; k++) { const l = from[Math.floor(r() * from.length)]; if (l && ok(l) && !out.some((o) => (o.x - l.x) ** 2 + (o.y - l.y) ** 2 + (o.z - l.z) ** 2 < gap * gap)) out.push(l); }
  return out;
}
export const rooted = (l: Ledge[], s: [number, number], seed: number, sink = 0.4): Spot[] => { const r = rng(seed); return l.map((q) => { const k = s[0] + (s[1] - s[0]) * r() ** 1.5; return { x: q.x - q.nx * 0.6, y: q.y - sink * k, z: q.z - q.nz * 0.6, ry: r() * 6.283, s: k }; }); };
