import * as THREE from "three";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { model, texture } from "./assets";
import { THRU, weather } from "./shared";

export type Part = { geo: THREE.BufferGeometry; mat: THREE.Material; m: THREE.Matrix4 };
export type Spot = { x: number; y: number; z: number; ry?: number; s?: number; sy?: number; rx?: number; rz?: number };
/** Multi-material nodes arrive as a group of meshes named x_1, x_2: the node's own name is on the group. */
export const ownerName = (o: THREE.Object3D, root?: THREE.Object3D) => (o.parent && o.parent !== root && o.parent.name && o.parent.name !== "Scene" ? o.parent.name : o.name);
const cache = new Map<string, Promise<Part[][]>>();

/** A model as placeable variants. "split" treats each mesh as its own plant or stone, stood on the origin. */
export function kit(name: string, split = false, sway = 0): Promise<Part[][]> {
  const key = name + split;
  let p = cache.get(key);
  if (!p) cache.set(key, (p = model(name).then((g) => {
    g.updateMatrixWorld(true);
    const parts: { part: Part; o: THREE.Mesh }[] = [];
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) parts.push({ o: m, part: { geo: m.geometry, mat: m.material as THREE.Material, m: m.matrixWorld.clone() } }); });
    if (sway) for (const { part } of parts) swaying(part.mat as THREE.MeshStandardMaterial, sway);
    if (!split) return [parts.map((x) => x.part)];
    const groups = new Map<string, Part[]>();
    for (const { o, part } of parts) { const k = ownerName(o, g).replace(/_(bark|leaves)_/, "_"); groups.set(k, [...(groups.get(k) ?? []), part]); }
    return [...groups].map(([name, v]) => {
      const b = new THREE.Box3();
      for (const q of v) { q.geo.computeBoundingBox(); b.union(q.geo.boundingBox!.clone().applyMatrix4(q.m)); }
      const c = b.getCenter(new THREE.Vector3()), t = new THREE.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z);
      return Object.assign(v.map((q) => ({ ...q, m: t.clone().multiply(q.m) })), { id: name });
    });
  })));
  return p;
}

/** Palm rings, so trunks don't read as pipes. */
const RINGS = `{ vec3 P=vAirPos; float up=1.-smoothstep(.0,.6,abs(normalize((vec4(vNormal,0.)*viewMatrix).xyz).y)); float a=fbm(vec2((P.x+P.z)*5.,P.y*1.1)), b=fbm(vec2((P.x-P.z)*17.,P.y*5.)); float ring=smoothstep(.55,.95,sin(P.y*11.+a*2.5)*.5+.5);
  diffuseColor.rgb*=mix(1.,(.38+.95*a)*(.62+.7*b)*(1.-.4*ring),.35+.65*up); }`;
/** Jungle bark: long furrows, laid on from the two sides of the world so that they run round a trunk without a seam. A little moss where it stays damp. */
const FURROWS = `float furrow(vec2 p){ return fbm(p*vec2(17.,2.7))*.62+fbm(p*vec2(43.,8.3)+.37)*.38; }
float barkH(vec3 p,vec2 w){ return w.x*furrow(p.zy)+w.y*furrow(p.xy+9.1); }`;
const BARK = `float barkUp; vec2 barkW; float barkAt; { vec3 P=vAirPos, n=normalize((vec4(vNormal,0.)*viewMatrix).xyz); barkW=pow(abs(n.xz)+.02,vec2(3.)); barkW/=barkW.x+barkW.y; barkUp=1.-smoothstep(.25,.8,abs(n.y)); barkAt=barkH(P,barkW); float broad=fbm(vec2(P.x-P.z,P.y*.6)*1.7), moss=smoothstep(.5,.78,fbm(P.xz*1.3+P.y*.35));
  diffuseColor.rgb*=mix(.92,(.5+1.02*smoothstep(.22,.72,barkAt))*(.78+.44*broad),.4+.6*barkUp); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.066,.026)*(.5+barkAt),moss*.42); }`;
const BARK_RELIEF = `{ float far=length(cameraPosition-vAirPos); if(far<45.){ vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz), T=normalize(vec3(N.z,.001,-N.x)); float e=.012+far*.0011; N=normalize(N-T*(barkH(vAirPos+T*e,barkW)-barkAt)*(.034*barkUp*(1.-smoothstep(25.,45.,far)))/e); normal=normalize((viewMatrix*vec4(N,0.)).xyz); } }`;

function swaying(mat: THREE.MeshStandardMaterial, k: number) {
  if (mat.userData.sway) return;
  mat.userData.sway = 1;
  mat.side = THREE.DoubleSide; mat.userData.rim = 0; mat.userData.wet = 0; mat.userData.matt = 0.01;
  if (/^(tree|grove)_leaf$/.test(mat.name)) {
    mat.map = texture(mat.name === "tree_leaf" ? "/t/leaves.webp" : "/t/sprays.webp", true); mat.alphaTest = 0.4; mat.alphaToCoverage = true; if (mat.name === "tree_leaf") mat.color.set(1.02, 1.06, 0.84); else mat.color.set(0.6, 0.6, 0.46);
  }
  if (mat.vertexColors) { mat.roughness = 0.9; }
  weather(mat, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; uniform vec4 uGust; uniform vec2 uGustDir; attribute vec3 aRoot; varying vec3 vTint;").replace("#include <begin_vertex>", `#include <begin_vertex>
      { float a=fract(sin(dot(aRoot.xz,vec2(12.99,78.23)))*43758.5), b=fract(a*57.3); vTint=mix(vec3(.72,.82,.7),vec3(1.18,1.04,.8),a)*(.8+.4*b); } // no two the same green
      #ifdef USE_INSTANCING
      { vec3 wp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz, b=(modelMatrix*vec4(aRoot,1.)).xyz; float h=max(0.,wp.y-b.y), ph=b.x*.13+b.z*.17;
        float a=${k.toFixed(3)}*h*h*.012; vec3 off=vec3(sin(uTime*.9+ph)*a+a*.6,0.,cos(uTime*.7+ph)*a*.6)+vec3(1.,.6,.8)*sin(uTime*3.1+wp.x*1.7+wp.z*2.1+wp.y)*${(k * 0.012).toFixed(4)}*min(h,6.);
        if(uGust.w>.01){ vec2 q=(wp.xz-uGust.xy)/uGust.z; float g=uGust.w*exp(-dot(q,q)), up=min(h,9.); off.xz+=uGustDir*g*up*(.2+.07*sin(uTime*7.+ph*3.)); off+=vec3(1.,.7,-.8)*sin(uTime*11.+wp.x*2.3+wp.y*1.9)*g*.05*min(up,4.); }
        mat3 im=mat3(instanceMatrix); transformed+=transpose(im)*off/dot(im[0],im[0]); }
      #endif`);
    if (mat.name === "palm_trunk") s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", RINGS + "\n#include <roughnessmap_fragment>").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif(length(cameraPosition-vAirPos)<60.) normal=relief(normal,vAirPos,5.,.055);");
    else if (/trunk|bark/.test(mat.name)) s.fragmentShader = s.fragmentShader.replace("void main() {", FURROWS + "\nvoid main() {").replace("#include <roughnessmap_fragment>", BARK + "\n#include <roughnessmap_fragment>").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + BARK_RELIEF);
    else s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", "diffuseColor.rgb*=vTint;\n#include <roughnessmap_fragment>");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTint;");
    // a flat spray gives itself away edge on: thin it out as it turns, leaf after leaf and never all at once, and light both its faces as the part of the crown they are
    if (mat.name === "grove_leaf") s.fragmentShader = s.fragmentShader.replace("#include <alphatest_fragment>", "{ vec3 q=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); float t=mix(.13,.42,textureLod(uNoise,vMapUv*.42,0.).g); diffuseColor.a*=smoothstep(t-.07,t+.07,abs(dot(q,normalize(vViewPosition)))); }\n#include <alphatest_fragment>").replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal=normalize(vNormal);").replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularF90=0.;").replace("saturate(dot(n,l.direction))", "max(dot(n,l.direction),.12-.18*dot(n,l.direction))"); // turned from the eye it would otherwise shine like foil
    // a leaf is matt: skip the highlight sums for seven lights, which cost more than everything else in the shot
    s.fragmentShader = s.fragmentShader.replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>
      #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF)
      float leafShadow(sampler2DShadow m,vec2 size,float k,float bias,float r,vec4 c){ vec3 q=c.xyz/c.w; q.z+=bias; vec2 e=abs(q.xy-.5), o=r*.6/size; if(max(e.x,e.y)>.5||q.z>1.) return 1.; return mix(1.,mix((texture(m,q+vec3(o,0.))+texture(m,q-vec3(o,0.)))*.5,1.,smoothstep(.42,.5,max(e.x,e.y))),k); }
      #define getShadow leafShadow
      #endif`);
    // leaves pass light from behind
    s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `{ ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); float g=max(0.,diffuseColor.g-diffuseColor.r*.9);
      outgoingLight+=diffuseColor.rgb*vec3(1.05,1.15,.55)*uSunCol*thru*(max(0.,-dot(nv,uSunDir))*.27+pow(max(0.,dot(normalize(vAirPos-cameraPosition),uSunDir)),6.)*.2)*smoothstep(.0,.03,g);
      outgoingLight+=reflectedLight.indirectDiffuse*.85*smoothstep(.0,.03,g); } // and take in skylight on both faces
      #include <opaque_fragment>`);
  }, "sway" + k + (mat.name === "palm_trunk" ? "p" : /trunk|bark/.test(mat.name) ? "b" : mat.name === "grove_leaf" ? "g" : ""));
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), W = new THREE.Vector3();
export const matrixOf = (s: Spot, out = new THREE.Matrix4()) => out.compose(V.set(s.x, s.y, s.z), Q.setFromEuler(E.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0, "YXZ")), W.set(s.s ?? 1, (s.s ?? 1) * (s.sy ?? 1), s.s ?? 1));

const tints = new Map<string, THREE.Material>();
function tinted(m: THREE.Material, c: number, dull = false) {
  const k = m.uuid + c + dull; let t = tints.get(k) as THREE.MeshStandardMaterial | undefined;
  if (!t) { t = weather((m as THREE.MeshStandardMaterial).clone()); t.color.multiply(new THREE.Color(c)); if (dull) { t.roughness = 1.5; t.metalness = 0; } tints.set(k, t); }
  return t;
}

type Cell = { x: number; z: number; r: number; hi: THREE.InstancedMesh[]; lo: THREE.InstancedMesh[]; near: number; cut: number; /** seen in the water */ mir: boolean; /** Stood in for by one draw of the whole island: see `distant`. */ off?: boolean };
const cells: Cell[] = [];

/** Swaps leaf-by-leaf plants for light ones with distance. Mirrors in the water always use the light ones. */
export function updateLod(cam: THREE.Vector3) {
  for (const c of cells) {
    if (c.off) continue;
    const d = Math.hypot(c.x - cam.x, c.z - cam.z, cam.y * 0.7) - c.r, near = d < c.near;
    for (const m of c.hi) m.visible = near && d < c.cut;
    for (const m of c.lo) { m.visible = d < c.cut && (c.mir || !near); if (near) m.layers.set(1); else { m.layers.set(0); if (c.mir) m.layers.enable(1); } }
  }
}

/** Works out where a thing stands only when it has moved. Nearly everything ashore never does, and there are thousands of them. */
export function settle(root: THREE.Object3D, deep = true) {
  const one = (o: THREE.Object3D) => {
    const was = new Float64Array(10).fill(NaN), sum = o.updateMatrix;
    o.updateMatrix = function () {
      const p = this.position, q = this.quaternion, s = this.scale;
      if (p.x === was[0] && p.y === was[1] && p.z === was[2] && q.x === was[3] && q.y === was[4] && q.z === was[5] && q.w === was[6] && s.x === was[7] && s.y === was[8] && s.z === was[9]) return;
      was[0] = p.x; was[1] = p.y; was[2] = p.z; was[3] = q.x; was[4] = q.y; was[5] = q.z; was[6] = q.w; was[7] = s.x; was[8] = s.y; was[9] = s.z; sum.call(this);
    };
    // asking where something stands takes its "moved" mark away, and then what hangs from it would never hear that it moved: leave the mark on
    const ask = o.updateWorldMatrix; o.updateWorldMatrix = function (up, down, force) { const moved = ask.call(this, up, down, force); if (moved && !down) this.matrixWorldNeedsUpdate = true; return moved; };
  };
  if (deep) root.traverse(one); else one(root);
}

/** The same thing with only the detail that shows from a long way off: `slack` is how far a surface may stray, in the thing's own units. */
async function plainer(geo: THREE.BufferGeometry, slack: number, leaves: boolean) {
  const P = geo.getAttribute("position"), n = P.count, at = new Float32Array(n * 3), out = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { at[i * 3] = P.getX(i); at[i * 3 + 1] = P.getY(i); at[i * 3 + 2] = P.getZ(i); }
  const idx = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: n }, (_, i) => i); Object.assign(out.attributes, geo.attributes); geo.computeBoundingSphere(); out.boundingSphere = geo.boundingSphere;
  if (leaves) { // a crown is a heap of loose cards: keep one in three, and make it as much larger
    const pos = at.slice(), keep: number[] = [], seen = new Uint8Array(n);
    for (let i = 0, c = 0; i < idx.length; c++) {
      const card = new Set<number>([idx[i], idx[i + 1], idx[i + 2]]); let j = i + 3; while (j < idx.length && (card.has(idx[j]) || card.has(idx[j + 1]) || card.has(idx[j + 2]))) { card.add(idx[j]).add(idx[j + 1]).add(idx[j + 2]); j += 3; }
      if (c % 3 === 0) { let x = 0, y = 0, z = 0; for (const v of card) { x += at[v * 3]; y += at[v * 3 + 1]; z += at[v * 3 + 2]; } x /= card.size; y /= card.size; z /= card.size; for (const v of card) if (!seen[v]) { seen[v] = 1; pos[v * 3] = x + (at[v * 3] - x) * 1.6; pos[v * 3 + 1] = y + (at[v * 3 + 1] - y) * 1.6; pos[v * 3 + 2] = z + (at[v * 3 + 2] - z) * 1.6; } for (let k = i; k < j; k++) keep.push(idx[k]); }
      i = j;
    }
    if (keep.length < 30) return geo; out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setIndex(keep); return out;
  }
  await MeshoptSimplifier.ready; let few: Uint32Array = idx; for (let k = slack; k > slack / 40; k /= 2) { few = MeshoptSimplifier.simplify(idx, at, 3, 0, k, ["ErrorAbsolute", "Prune", "Permissive"])[0]; if (few.length >= 48) break; } // a thin trunk would vanish altogether: ask for a little less until something is left
  if (few.length < 48 || few.length > idx.length * 0.8) return geo; out.setIndex(new THREE.BufferAttribute(few as Uint32Array<ArrayBuffer>, 1)); return out;
}

/**
 * An island seen from the next one. Its plants come in patches so that a camera standing among them can skip what is behind it, but from a
 * long way off every patch is in the picture and each one costs a draw. Here every copy of a thing is gathered into a single draw, of a plainer shape.
 * Returns the switch.
 */
export async function distant(g: THREE.Group, from: number, tiny: Set<THREE.Object3D>, pause: () => Promise<unknown>): Promise<(far: boolean) => void> {
  g.updateMatrixWorld(true); const home = g.matrixWorld.clone().invert(), cell = new Map<THREE.Object3D, Cell>(), mine = new Set<Cell>(), sets = new Map<string, THREE.InstancedMesh[]>(), plain = new Set<THREE.InstancedMesh>(), ids = new Map<object, number>(), id = (o: object | null) => { if (!o) return 0; if (!ids.has(o)) ids.set(o, ids.size + 1); return ids.get(o)!; };
  for (const c of cells) for (const m of [...c.hi, ...c.lo]) cell.set(m, c);
  g.traverse((o) => {
    const m = o as THREE.InstancedMesh; if (!m.isInstancedMesh || Array.isArray(m.material) || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || m.instanceMatrix.usage !== THREE.StaticDrawUsage || m.instanceColor) return;
    const c = cell.get(m); if (!c && (!m.visible || tiny.has(m))) return; if (c) mine.add(c);
    if (c && (c.cut < from || (c.lo.length && c.hi.includes(m)))) return; // out of sight from here, or drawn by its light version
    if (Object.keys(m.geometry.attributes).some((k) => k !== "aRoot" && (m.geometry.attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute)) { if (c) mine.delete(c); return; }
    const k = [m.material.uuid, id(m.geometry.attributes.position), id(m.geometry.index), m.layers.mask].join(); sets.set(k, [...(sets.get(k) ?? []), m]);
  });
  // half a metre is about a pixel from there
  const swap: { m: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] = [], SLACK = 0.5, big: THREE.Mesh[] = []; g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && !(m.material as THREE.ShaderMaterial).isShaderMaterial && !tiny.has(m) && !m.geometry.morphAttributes.position && !/rigging/.test(m.material.name) && (m.geometry.index?.count ?? 0) > 6000) big.push(m); });
  for (const m of big) { const far = await plainer(m.geometry, SLACK / m.matrixWorld.getMaxScaleOnAxis(), false); if (far !== m.geometry) swap.push({ m, near: m.geometry, far }); await pause(); }
  const out: THREE.InstancedMesh[] = [], q = new THREE.Matrix4(), local = new THREE.Matrix4();
  for (const set of sets.values()) {
    if (set.length === 1 && !cell.has(set[0])) continue; for (const m of set) if (!cell.has(m)) plain.add(m);
    const a = set[0], n = set.reduce((s, m) => s + m.count, 0); let geo = a.geometry; if ((geo.index?.count ?? 0) > 200) { let k = 0; for (const m of set) for (let j = 0; j < m.count; j++) { m.getMatrixAt(j, q); k = Math.max(k, q.getMaxScaleOnAxis()); } geo = await plainer(geo, SLACK / k, /leaf/.test((a.material as THREE.Material).name)); await pause(); }
    if (geo.getAttribute("aRoot")) { const shape = geo; geo = new THREE.BufferGeometry(); geo.index = shape.index; Object.assign(geo.attributes, shape.attributes); const r = new Float32Array(n * 3); let i = 0; for (const m of set) { r.set((m.geometry.getAttribute("aRoot").array as Float32Array).subarray(0, m.count * 3), i); i += m.count * 3; } geo.setAttribute("aRoot", new THREE.InstancedBufferAttribute(r, 3)); }
    const im = new THREE.InstancedMesh(geo, a.material, n); let i = 0; for (const m of set) { local.multiplyMatrices(home, m.matrixWorld); for (let j = 0; j < m.count; j++) { m.getMatrixAt(j, q); im.setMatrixAt(i++, q.premultiply(local)); } }
    im.layers.mask = a.layers.mask; im.castShadow = false; im.receiveShadow = false; im.computeBoundingSphere(); im.visible = false; im.matrixAutoUpdate = false; out.push(im);
  }
  g.add(...out); for (const m of out) m.matrixWorld.copy(g.matrixWorld);
  return (far) => { for (const s of swap) s.m.geometry = far ? s.far : s.near; for (const m of out) m.visible = far; for (const m of plain) m.visible = !far; for (const c of mine) { c.off = far; if (far) for (const m of [...c.hi, ...c.lo]) m.visible = false; } };
}

type Opts = { split?: boolean; sway?: number; /** "leaves": the trunks of a wood throw none, since the crowns above them already do. */ shadow?: boolean | "leaves"; /** A tint, with the shine of new varnish taken off. */ dull?: number; pick?: (number | string)[]; reflect?: boolean; lod?: string; tint?: number; /** Dress the copies in another stone. */ skin?: THREE.Material; near?: number; cut?: number; /** Where the camera usually stands. Nearest are drawn first, so what they hide is never shaded. */ from?: [number, number] };
/** Draws many copies in a handful of calls, in cells the camera can skip. Spots are dealt round the variants. */
export async function plant(into: THREE.Object3D, name: string, spots: Spot[], o: Opts = {}) {
  const sort = async (n: string) => { const v = await kit(n, o.split, o.sway); return o.pick ? o.pick.map((i) => (typeof i === "number" ? v[i] : v.find((x) => (x as Part[] & { id?: string }).id?.endsWith(i))!)).filter(Boolean) : v; };
  const [vs, far] = await Promise.all([sort(name), o.lod ? sort(o.lod) : null]);
  if (o.from) { const [x, z] = o.from; spots.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)); }
  const SZ = o.lod ? 60 : o.from ? 120 : o.cut ? THREE.MathUtils.clamp(o.cut * 0.6, 28, 110) : 1e5, by = new Map<string, [Spot, number][]>();
  const kinds = o.lod ? vs : [...new Set(vs)], slot = vs.map((v) => (o.lod ? vs.indexOf(v) : kinds.indexOf(v))); // a plant picked twice is still one draw
  spots.forEach((s, i) => { const k = Math.floor(s.x / SZ) + "," + Math.floor(s.z / SZ); by.set(k, [...(by.get(k) ?? []), [s, slot[i % vs.length]]]); });
  const all: THREE.InstancedMesh[] = [];
  const make = (set: Part[][], list: [Spot, number][], reflect: boolean) => set.flatMap((v, i) => {
    const mine = list.filter(([, k]) => k === i).map(([s]) => s);
    return mine.length ? v.map((p) => {
      let geo = p.geo;
      if (o.skin) { geo = p.geo.clone(); geo.setAttribute("shade", new THREE.BufferAttribute(new Float32Array(geo.getAttribute("position").count * 2).map((_, k) => (k % 2 ? 9 : 0.42)), 2)); }
      if (o.sway) {
        geo = new THREE.BufferGeometry(); geo.index = p.geo.index; Object.assign(geo.attributes, p.geo.attributes);
        geo.setAttribute("aRoot", new THREE.InstancedBufferAttribute(new Float32Array(mine.flatMap((s) => [s.x, s.y, s.z])), 3));
      }
      const im = new THREE.InstancedMesh(geo, o.skin ?? (o.dull !== undefined ? tinted(p.mat, o.dull, true) : o.tint === undefined ? p.mat : tinted(p.mat, o.tint)), mine.length);
      mine.forEach((s, j) => im.setMatrixAt(j, matrixOf(s, M).multiply(p.m)));
      im.castShadow = o.shadow === "leaves" ? !/bark|trunk/.test(p.mat.name) : o.shadow !== false; im.receiveShadow = true;
      if (reflect) im.layers.enable(1);
      im.computeBoundingSphere(); into.add(im); all.push(im); // now, while every copy is counted: warm() draws one of them alone, and would measure that
      return im;
    }) : [];
  });
  for (const list of by.values()) {
    const hi = make(kinds, list, !o.lod && o.reflect !== false), lo = far ? make(far, list, o.reflect !== false) : [];
    if (o.lod || o.cut) {
      const x = list.reduce((a, [s]) => a + s.x, 0) / list.length, z = list.reduce((a, [s]) => a + s.z, 0) / list.length;
      cells.push({ x: x + into.position.x, z: z + into.position.z, r: Math.max(...list.map(([s]) => Math.hypot(s.x - x, s.z - z))), hi, lo, near: o.lod ? o.near ?? 16 : 1e9, cut: o.cut ?? 1e9, mir: o.reflect !== false });
    }
  }
  return all;
}
