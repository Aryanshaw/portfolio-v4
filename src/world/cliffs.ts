import * as THREE from "three";
import { texture } from "./assets";
import type { Spot } from "./kit";
import type { Site } from "./isles/common";
import { clamp, lerp, rng, smooth, weather } from "./shared";

/**
 * Limestone towers. A height map can't hold a wall that leans over, so each tower is its own surface:
 * a stack of beds, hard and soft, split by joints, stepped back at the ledges, and undercut by the tide at its foot.
 */
export type Tower = { x: number; z: number; r: number; h: number; seed: number; /** stretch along its own x */ ell?: number; rot?: number; lean?: [number, number]; /** a cave: bearing, half width in radians, height */ cave?: [number, number, number] };

const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const n3 = (x: number, y: number, z: number) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), q = (t: number) => t * t * (3 - 2 * t), f = q(x - i), g = q(y - j), h = q(z - k), l = lerp;
  return l(l(l(hash(i, j, k), hash(i + 1, j, k), f), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), f), g), l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), f), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), f), g), h);
};
const fbm3 = (x: number, y: number, z: number, o = 3) => { let a = 0.5, v = 0; for (let i = 0; i < o; i++) { v += a * n3(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; } return v / (1 - 0.5 ** o); };
const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** The beds of one tower, from the foot up. Each has a thickness, how far it stands out, and how far the wall has stepped back by then. */
type Bed = { y0: number; y1: number; out: number; back: number };
function beds(t: Tower): Bed[] {
  const r = rng(t.seed * 131 + 7), list: Bed[] = [], thick = clamp(t.h * 0.085, 2.2, 5.2); let y = 0, back = 0, since = 0;
  while (y < t.h) { const d = thick * (0.45 + 1.25 * r() ** 1.4), out = (r() - 0.5) * 2.2; list.push({ y0: y, y1: y + d, out, back }); y += d; since += d; if (since > t.h * 0.17 && y > t.h * 0.2) { back += t.r * (0.035 + 0.075 * r()); since = 0; } }
  return list;
}
/** Distance from the tower's axis at a bearing, in one bed, g of the way up it. Also how hollow the spot is. */
function radius(t: Tower, B: Bed[], j: number, g: number, a: number, over: number, out: { r: number; dent: number }) {
  const b = B[j], y = lerp(b.y0, b.y1, g), S = t.seed * 17.3, R = t.r, px = Math.cos(a) * R, pz = Math.sin(a) * R, v = y / t.h;
  const slow = fbm3(px * 0.05 + S, y * 0.008, pz * 0.05, 3) - 0.5, rough = fbm3(px * 0.24 + S, y * 0.2, pz * 0.24, 3) - 0.5;
  // joints run up through many beds, so blocks line up over each other, but each bed gives way by its own amount
  const joint = (w: number, k: number) => { const u = (a * R) / w + slow * 2.2 + n3(px * 0.11 + S, k * 9, pz * 0.11) * 0.8, i = Math.floor(u), f = u - i; return [i, Math.pow(Math.abs(f - 0.5) * 2, 7)] as const; };
  const [I, J] = joint(8.4, 1), [i2, j2] = joint(3.3, 2), group = Math.floor(j / 3), big = hash(I, group, t.seed) - 0.5, small = hash(i2, j, t.seed + 40) - 0.5, lip = Math.pow(Math.abs(g - 0.5) * 2, 5);
  const gone = v > 0.74 && hash(I, 7, t.seed + 9) < (v - 0.74) * 3.1 ? 1 : 0, crown = Math.pow(Math.max(0, 1 - Math.pow(clamp(v, 0, 1), 15)), 0.5); // whole blocks have gone from the head
  const solid = smooth(crown, 0.15, 0.8), notch = Math.exp(-(((over - 1.5) / 1.35) ** 2)) * (0.65 + 0.7 * n3(px * 0.09, S, pz * 0.09)); // the sea's old line, eaten back under the wall
  const rift = Math.pow(1 - Math.abs(n3(px * 0.1 + S, y * 0.012, pz * 0.1 + 9) * 2 - 1), 11);
  let r = R + (slow * R * 0.5 + big * 4.2 + b.out + small * 1.5 + rough * 1.5 - lip * 0.75 - J * 0.9 - j2 * 0.35 - rift * 3.4 - b.back - gone * R * (0.2 + 0.18 * hash(I, 3, t.seed))) * solid - notch * Math.min(3.1, R * 0.16);
  let dent = clamp(0.3 + lip * 0.42 + J * 0.4 + j2 * 0.12 + rift * 0.8 - big * 0.5 - (b.out + small) * 0.14 - rough * 0.35 + notch * 1.05, 0, 1.25);
  if (t.cave) { const [bearing, hw, hh] = t.cave, q = Math.hypot(turn(a, bearing) / hw, over / hh) + rough * 0.4 + small * 0.16, k = 1 - smooth(q, 0.68, 1); r -= k * R * 0.5; dent = Math.max(dent, k * 1.6); }
  out.r = Math.max(0.01, r * crown); out.dent = dent;
}

/** One great tower is really several, grown together: shoulders of other heights leaning on the main one. */
function cluster(t: Tower): Tower[] {
  const r = rng(t.seed * 97 + 5), n = t.r > 20 ? 4 : t.r > 14 ? 3 : 2, a0 = r() * 6.283;
  return [t, ...Array.from({ length: n }, (_, i) => { let a = a0 + (i / n) * 6.283 + (r() - 0.5) * 1.1; if (t.cave && Math.abs(turn(a, 1.57)) < 0.75) a += 1.5; const R = t.r * (0.42 + 0.26 * r()), d = t.r * (0.74 + 0.2 * r()); return { x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, r: R, h: t.h * (0.42 + 0.44 * r()), seed: t.seed * 31 + i + 1 }; })];
}

function tower(t: Tower, nu: number, coarse: boolean, ground: (x: number, z: number) => number) {
  const B = beds(t), rows: [number, number][] = [], cr = Math.cos(t.rot ?? 0), sr = Math.sin(t.rot ?? 0), ell = t.ell ?? 1, [lx, lz] = t.lean ?? [0, 0], base = Math.min(0, ground(t.x, t.z)) - 5, r = rng(t.seed * 7), dip = r() * 6.283, slant = 0.05 + 0.06 * r();
  B.forEach((b, j) => { if (coarse) rows.push([j, 0.5]); else rows.push([j, 0.02], [j, 0.2], ...(b.y1 - b.y0 > 3.4 ? ([[j, 0.5]] as [number, number][]) : []), [j, 0.82]); }); rows.push([B.length - 1, 1]); // rows follow the beds, so an edge is an edge
  const nv = rows.length - 1, pos = new Float32Array((nu + 1) * (nv + 1) * 3), shade = new Float32Array((nu + 1) * (nv + 1) * 3), idx: number[] = [], o = { r: 0, dent: 0 };
  const at = (a: number, R: number, y: number) => { const X = Math.cos(a) * R * ell, Z = Math.sin(a) * R; return [t.x + X * cr - Z * sr + lx * (y / t.h) ** 2, t.z + X * sr + Z * cr + lz * (y / t.h) ** 2]; };
  for (let i = 0; i <= nu; i++) {
    const a = ((i % nu) / nu) * Math.PI * 2, [wx, wz] = at(a, t.r, 0), floor = Math.max(0, ground(wx, wz)), top = t.h * (0.96 + 0.16 * (n3(Math.cos(a) * 2.2 + t.seed, 5, Math.sin(a) * 2.2) - 0.5));
    for (let q = 0; q <= nv; q++) {
      const [j, g] = rows[q], b = B[j], y0 = lerp(b.y0, b.y1, g), y1 = Math.min(y0, top) + Math.cos(a - dip) * t.r * slant * smooth(y0, 0, 12) * (1 - smooth(y0, t.h * 0.9, t.h)); radius(t, B, j, g, a, y1 - floor, o);
      const [x, z] = at(a, o.r, y0), up = y1 + (y0 < 5 ? (base * (5 - y0)) / 5 : 0) + (n3(x * 0.16 + t.seed, 0, z * 0.16) - 0.5) * 3.4 * smooth(y0, top * 0.9, top), k = q * (nu + 1) + i;
      pos.set([x, up, z], k * 3); shade.set([o.dent, up - ground(x, z), (i / nu) * 6.2832 * t.r], k * 3);
      if (i < nu && q < nv) { const n = k + nu + 1; idx.push(k, n, k + 1, k + 1, n, n + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("shade", new THREE.BufferAttribute(shade, 3)); g.setIndex(idx); g.computeVertexNormals();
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
export function limestone() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.userData.rim = 0.2; m.userData.wet = 1; m.userData.matt = 0.5;
  const u = { tR: { value: texture("/t/rock_face_03.webp", true) }, tRn: { value: texture("/t/rock_face_03_n.webp") }, tT: { value: texture("/t/forest_leaves_03.webp", true) } };
  return weather(m, (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 shade; varying vec3 vSh; varying vec3 vWn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSh=shade; vWn=normal;\n#ifdef USE_INSTANCING\nvWn=normalize(mat3(instanceMatrix)*normal);\n#endif\n");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSh; varying vec3 vWn; uniform sampler2D tR,tRn,tT; vec3 gN; float gR;")
      .replace("#include <map_fragment>", `{ vec3 P=vAirPos, W=normalize(vWn); float steep=1.-smoothstep(.35,.7,W.y);
          #ifdef USE_INSTANCING
          vec2 q0=vec2((P.x+P.z)*.75,P.y);
          #else
          vec2 q0=vSh.zy; // round the wall
          #endif
          float mid=fbm(vec2(q0.x*.13,P.y*.15)); bool fy=abs(W.y)+(mid-.5)*.3>.66, fx=abs(W.x)+(mid-.5)*.7>abs(W.z); vec2 pq=fy?P.xz:fx?P.zy:P.xy; // the flattest of three views, changing over along a ragged line: one reading where two were blended
          vec3 q=texture2D(tRn,pq*.12).rgb, c=mix(texture2D(tR,pq*.12).rgb,texture2D(tR,pq*.029+.4).rgb,.42);
          float l=dot(c,vec3(.35,.5,.15)); c=mix(vec3(l),c,.3)*vec3(2.35,2.24,2.06);
          float big=fbm(P.xz*.03+P.y*.021), bed=fbm(vec2(P.y*.8+big*3.,q0.x*.012));
          c*=(.72+.5*big)*(.6+.8*bed); c*=1.-.42*steep*smoothstep(.57,.66,bed); // thin beds inside the thick ones, and the dark lines between
          float run=fbm(vec2(q0.x*.8,P.y*.03+big)), seep=fbm(vec2(q0.x*.17+7.,P.y*.05)); // rain keeps to the same paths for centuries
          c=mix(c,c*vec3(.24,.25,.27),smoothstep(.52,.68,run)*steep*.8*smoothstep(.1,.7,vSh.x+.25));
          c=mix(c,c*vec3(1.28,.84,.5),smoothstep(.54,.72,seep)*steep*.6);
          float soil=smoothstep(.45,.72,W.y+(mid-.5)*.5)*smoothstep(3.5,9.,P.y); c=mix(c,texture2D(tT,P.xz*.16).rgb*vec3(.5,.66,.34)*(.5+.9*mid),soil*.92);
          c*=mix(1.14,.2,smoothstep(.35,1.05,vSh.x))*mix(1.,.12,smoothstep(1.,1.5,vSh.x)); // hollows, and the dark of the cave
          float edge=(mid-.5)*1.6, tide=smoothstep(2.7,2.1,P.y+edge), weed=smoothstep(1.35,.6,P.y+edge); c=mix(c,vec3(.48,.46,.39)*(.55+.7*mid),smoothstep(3.3,2.8,P.y+edge)*(1.-tide)*.55); c=mix(c,c*vec3(.34,.33,.26),tide*.85); c=mix(c,vec3(.03,.036,.016)*(.5+1.4*mid),weed*.8); // salt above, black below it, weed under that
          float sand=smoothstep(1.5,.0,vSh.y+(mid-.5)*1.4)*step(.3,P.y); c=mix(c,vec3(.55,.46,.33)*(.7+.5*mid),sand*.8);
          diffuseColor.rgb=c; gR=mix(clamp(q.b*1.05,.45,1.),.34,tide*.7); vec2 n2=q.xy*2.-1.; gN=normalize(W+((fy?vec3(n2.x,0.,n2.y):fx?vec3(0.,n2.y,n2.x):vec3(n2.x,n2.y,0.))+vec3(0.,(bed-.5)*.8*steep,0.))*(1.2-.6*soil)); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gR;")
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(gN,0.)).xyz);");
  }, "limestone3");
}

export type Ledge = { x: number; y: number; z: number; nx: number; nz: number; up: number; h: number };
/** Raises the towers. Hands back the places a tree could root, and the places a vine could hang from. */
export async function cliffs(s: Site, list: Tower[]) {
  const near: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [], tops: Ledge[] = [], lips: Ledge[] = [], ground = (x: number, z: number) => s.y(x, z);
  for (const t of list.flatMap(cluster)) {
    const nu = Math.round(clamp(t.r * 3.8, 34, 116)), g = tower(t, nu, false, ground); near.push(g); if (t.r > 9) far.push(tower(t, 26, true, ground));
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
