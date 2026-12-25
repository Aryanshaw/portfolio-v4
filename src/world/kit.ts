import * as THREE from "three";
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

/** Palm rings and jungle bark, so trunks don't read as pipes. */
const bark = (rings: boolean) => `{ vec3 P=vAirPos; float up=1.-smoothstep(.0,.6,abs(normalize((vec4(vNormal,0.)*viewMatrix).xyz).y)); float a=fbm(vec2((P.x+P.z)*5.,P.y*1.1)), b=fbm(vec2((P.x-P.z)*17.,P.y*5.)); float ring=${rings ? "smoothstep(.55,.95,sin(P.y*11.+a*2.5)*.5+.5)" : "0."}; float moss=${rings ? "0." : "smoothstep(.5,.7,fbm(P.xz*1.3+P.y*.35))"};
  diffuseColor.rgb*=mix(1.,(.38+.95*a)*(.62+.7*b)*(1.-.4*ring),.35+.65*up); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.075,.022)*(.5+a),moss*.75); }`;

function swaying(mat: THREE.MeshStandardMaterial, k: number) {
  if (mat.userData.sway) return;
  mat.userData.sway = 1;
  mat.side = THREE.DoubleSide; mat.userData.rim = 0; mat.userData.wet = 0;
  if (/^(tree|grove)_leaf$/.test(mat.name)) {
    mat.map = texture(mat.name === "tree_leaf" ? "/t/leaves.webp" : "/t/sprays.webp", true); mat.alphaTest = 0.4; mat.alphaToCoverage = true; if (mat.name === "tree_leaf") mat.color.set(1.02, 1.06, 0.84); else mat.color.set(0.6, 0.6, 0.46);
  }
  if (mat.vertexColors) { mat.roughness = 0.9; }
  weather(mat, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; attribute vec3 aRoot; varying vec3 vTint;").replace("#include <begin_vertex>", `#include <begin_vertex>
      { float a=fract(sin(dot(aRoot.xz,vec2(12.99,78.23)))*43758.5), b=fract(a*57.3); vTint=mix(vec3(.72,.82,.7),vec3(1.18,1.04,.8),a)*(.8+.4*b); } // no two the same green
      #ifdef USE_INSTANCING
      { vec3 wp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz, b=(modelMatrix*vec4(aRoot,1.)).xyz; float h=max(0.,wp.y-b.y), ph=b.x*.13+b.z*.17;
        float a=${k.toFixed(3)}*h*h*.012; vec3 off=vec3(sin(uTime*.9+ph)*a+a*.6,0.,cos(uTime*.7+ph)*a*.6)+vec3(1.,.6,.8)*sin(uTime*3.1+wp.x*1.7+wp.z*2.1+wp.y)*${(k * 0.012).toFixed(4)}*min(h,6.);
        mat3 im=mat3(instanceMatrix); transformed+=transpose(im)*off/dot(im[0],im[0]); }
      #endif`);
    if (/trunk|bark/.test(mat.name)) s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", bark(mat.name === "palm_trunk") + "\n#include <roughnessmap_fragment>").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif(length(cameraPosition-vAirPos)<60.) normal=relief(normal,vAirPos,5.,.055);");
    else s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", "diffuseColor.rgb*=vTint;\n#include <roughnessmap_fragment>");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTint;");
    // a leaf is matt: skip the highlight sums for seven lights, which cost more than everything else in the shot
    s.fragmentShader = s.fragmentShader.replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>
      #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF)
      float leafShadow(sampler2DShadow m,vec2 size,float k,float bias,float r,vec4 c){ vec3 q=c.xyz/c.w; q.z+=bias; vec2 e=abs(q.xy-.5), o=r*.6/size; if(max(e.x,e.y)>.5||q.z>1.) return 1.; return mix(1.,mix((texture(m,q+vec3(o,0.))+texture(m,q-vec3(o,0.)))*.5,1.,smoothstep(.42,.5,max(e.x,e.y))),k); }
      #define getShadow leafShadow
      #endif`).replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>
      void RE_Leaf(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 c,const in PhysicalMaterial m,inout ReflectedLight r){ r.directDiffuse+=saturate(dot(n,l.direction))*l.color*RECIPROCAL_PI*m.diffuseColor; }
      #undef RE_Direct
      #define RE_Direct RE_Leaf`);
    // leaves pass light from behind
    s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `{ ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); float g=max(0.,diffuseColor.g-diffuseColor.r*.9);
      outgoingLight+=diffuseColor.rgb*vec3(1.05,1.15,.55)*uSunCol*thru*(max(0.,-dot(nv,uSunDir))*.27+pow(max(0.,dot(normalize(vAirPos-cameraPosition),uSunDir)),6.)*.2)*smoothstep(.0,.03,g);
      outgoingLight+=reflectedLight.indirectDiffuse*.85*smoothstep(.0,.03,g); } // and take in skylight on both faces
      #include <opaque_fragment>`);
  }, "sway" + k + (mat.name === "palm_trunk" ? "p" : /trunk|bark/.test(mat.name) ? "b" : ""));
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), W = new THREE.Vector3();
export const matrixOf = (s: Spot, out = new THREE.Matrix4()) => out.compose(V.set(s.x, s.y, s.z), Q.setFromEuler(E.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0, "YXZ")), W.set(s.s ?? 1, (s.s ?? 1) * (s.sy ?? 1), s.s ?? 1));

const tints = new Map<string, THREE.Material>();
function tinted(m: THREE.Material, c: number, dull = false) {
  const k = m.uuid + c + dull; let t = tints.get(k) as THREE.MeshStandardMaterial | undefined;
  if (!t) { t = weather((m as THREE.MeshStandardMaterial).clone()); t.color.multiply(new THREE.Color(c)); if (dull) { t.roughness = 1.5; t.metalness = 0; } tints.set(k, t); }
  return t;
}

type Cell = { x: number; z: number; r: number; hi: THREE.InstancedMesh[]; lo: THREE.InstancedMesh[]; near: number; cut: number; /** seen in the water */ mir: boolean };
const cells: Cell[] = [];

/** Swaps leaf-by-leaf plants for light ones with distance. Mirrors in the water always use the light ones. */
export function updateLod(cam: THREE.Vector3) {
  for (const c of cells) {
    const d = Math.hypot(c.x - cam.x, c.z - cam.z, cam.y * 0.7) - c.r, near = d < c.near;
    for (const m of c.hi) m.visible = near && d < c.cut;
    for (const m of c.lo) { m.visible = d < c.cut && (c.mir || !near); if (near) m.layers.set(1); else { m.layers.set(0); if (c.mir) m.layers.enable(1); } }
  }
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
