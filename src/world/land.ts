import * as THREE from "three";
import { breath } from "./warm";
import { manager, texture } from "./assets";
import { weather } from "./shared";
import { HALF, ISLES, type IsleId } from "./layout";

const N = 512;
type Ground = { sand: string; rock: string; top: string; sandTint: [number, number, number]; rockTint: [number, number, number]; topTint: [number, number, number]; beach: number; topAmt: number; lava?: number; rockSat?: number };
const G: Record<IsleId, Ground> = {
  lagoon: { sand: "coast_sand_01", rock: "rock_face_03", top: "forest_leaves_03", sandTint: [2.15, 1.98, 1.7], rockTint: [1.25, 1.2, 1.08], topTint: [0.62, 0.8, 0.4], beach: 3.0, topAmt: 1, rockSat: 0.5 },
  fort: { sand: "damp_beach_sand", rock: "rock_face_03", top: "aerial_grass_rock", sandTint: [0.6, 0.62, 0.64], rockTint: [0.75, 0.8, 0.84], topTint: [0.62, 0.72, 0.6], beach: 1.6, topAmt: 0.75 },
  pages: { sand: "coast_sand_01", rock: "rock_face_03", top: "forest_leaves_03", sandTint: [1.1, 0.98, 0.86], rockTint: [0.7, 0.75, 0.62], topTint: [0.45, 0.6, 0.26], beach: 2.6, topAmt: 1, rockSat: 0.25 },
  graves: { sand: "damp_beach_sand", rock: "rock_face_03", top: "dark_rock", sandTint: [0.5, 0.5, 0.52], rockTint: [0.6, 0.62, 0.66], topTint: [0.5, 0.52, 0.52], beach: 1.4, topAmt: 0.3 },
  forge: { sand: "damp_beach_sand", rock: "dark_rock", top: "dark_rock", sandTint: [0.17, 0.165, 0.17], rockTint: [1.7, 1.62, 1.62], topTint: [1.25, 1.2, 1.2], beach: 2.4, topAmt: 0.45, lava: 1 },
  yard: { sand: "coast_sand_01", rock: "rock_face_03", top: "aerial_grass_rock", sandTint: [1.5, 1.36, 1.14], rockTint: [0.95, 0.95, 0.9], topTint: [0.5, 0.62, 0.36], beach: 3.4, topAmt: 0.95, rockSat: 0.3 },
  films: { sand: "coast_sand_01", rock: "rock_face_03", top: "aerial_grass_rock", sandTint: [1.5, 1.42, 1.3], rockTint: [0.8, 0.82, 0.86], topTint: [0.4, 0.5, 0.34], beach: 3.2, topAmt: 0.5, rockSat: 0.2 },
  harbour: { sand: "damp_beach_sand", rock: "rock_face_03", top: "aerial_grass_rock", sandTint: [0.9, 0.86, 0.8], rockSat: 0.15, rockTint: [0.9, 0.92, 0.96], topTint: [0.42, 0.52, 0.3], beach: 2.2, topAmt: 0.9 },
};

export class Land {
  heights = new Map<IsleId, Float32Array>();
  meshes = new Map<IsleId, THREE.LOD>();
  depth: THREE.DataArrayTexture;
  /** Height of the water at a point in an island's own metres, for what floats there. The world fills it in. */
  sea: (id: IsleId, x: number, z: number) => number = () => 0;
  constructor() {
    const d = new Uint16Array(N * N * ISLES.length).fill(THREE.DataUtils.toHalfFloat(-60));
    const t = (this.depth = new THREE.DataArrayTexture(d, N, N, ISLES.length));
    t.format = THREE.RedFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  }

  async load(id: IsleId) {
    const buf = (await new THREE.FileLoader(manager).setResponseType("arraybuffer").loadAsync(`/land/${id}.bin`)) as ArrayBuffer;
    const raw = new Uint16Array(buf), H = new Float32Array(N * N), layer = ISLES.findIndex((i) => i.id === id), dst = this.depth.image.data as Uint16Array;
    for (let i = 0; i < N * N; i++) { H[i] = (raw[i] / 65535) * 192 - 32; dst[layer * N * N + i] = THREE.DataUtils.toHalfFloat(H[i]); }
    this.depth.addLayerUpdate(layer);
    this.depth.needsUpdate = true;
    this.heights.set(id, H);
    const p = ISLES[layer], m = new THREE.LOD(), whole = await this.build(id, 300), coarse = await this.grid(id, 150), near = this.tiles(whole), far = new THREE.Mesh(coarse, whole.material), mirrored = new THREE.Mesh(coarse, whole.material);
    far.castShadow = mirrored.castShadow = false; m.layers.enable(1); mirrored.layers.set(1); m.add(mirrored); // ripples hide a coarser hill
    m.addLevel(near, 0); m.addLevel(far, 560);
    m.position.set(p.x, 0, p.z);
    m.updateMatrixWorld();
    this.meshes.set(id, m);
    return m;
  }

  /** Ground height at a point given in the island's own metres. */
  at(id: IsleId, x: number, z: number) {
    const H = this.heights.get(id); if (!H) return -60;
    const u = THREE.MathUtils.clamp((x / HALF * 0.5 + 0.5) * N - 0.5, 0, N - 1.001), v = THREE.MathUtils.clamp((z / HALF * 0.5 + 0.5) * N - 0.5, 0, N - 1.001);
    const i = u | 0, j = v | 0, f = u - i, g = v - j, o = j * N + i;
    return (H[o] * (1 - f) + H[o + 1] * f) * (1 - g) + (H[o + N] * (1 - f) + H[o + N + 1] * f) * g;
  }
  /** Height of the ground as drawn: its triangles are wider than the map, and cut across bumps. For things that must touch it. */
  drawn(id: IsleId, x: number, z: number) {
    const Q = 299, c = (2 * HALF) / Q, u = (x + HALF) / c, v = (z + HALF) / c, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, h = (a: number, b: number) => this.at(id, (i + a) * c - HALF, (j + b) * c - HALF);
    return f + g <= 1 ? h(0, 0) * (1 - f - g) + h(1, 0) * f + h(0, 1) * g : h(1, 1) * (f + g - 1) + h(0, 1) * (1 - f) + h(1, 0) * (1 - g);
  }
  slope(id: IsleId, x: number, z: number) { const e = 1.5; return Math.hypot(this.at(id, x + e, z) - this.at(id, x - e, z), this.at(id, x, z + e) - this.at(id, x, z - e)) / (2 * e); }

  /** The same ground cut into squares, so only the ones in the picture, or in the sun's, are drawn. */
  private tiles(whole: THREE.Mesh) {
    const g = whole.geometry, pos = g.getAttribute("position"), ix = g.index!, K = 6, cell = (2 * HALF) / K, lists: number[][] = Array.from({ length: K * K }, () => []), out = new THREE.Group();
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), u = Math.min(K - 1, Math.floor((pos.getX(a) + HALF) / cell)), v = Math.min(K - 1, Math.floor((pos.getZ(a) + HALF) / cell)); lists[v * K + u].push(a, ix.getX(i + 1), ix.getX(i + 2)); }
    const p = new THREE.Vector3();
    for (const l of lists) {
      if (!l.length) continue; const t = new THREE.BufferGeometry(), b = new THREE.Box3(); for (const k in g.attributes) t.setAttribute(k, g.attributes[k]); t.setIndex(l);
      for (const i of l) b.expandByPoint(p.fromBufferAttribute(pos, i)); t.boundingBox = b; t.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(t, whole.material); m.castShadow = whole.castShadow; m.receiveShadow = whole.receiveShadow; out.add(m);
    }
    return out;
  }

  private async grid(id: IsleId, Q: number) { let t0 = performance.now();
    const pos = new Float32Array(Q * Q * 3), nor = new Float32Array(Q * Q * 3), ao = new Float32Array(Q * Q), idx: number[] = [];
    const at = (x: number, z: number) => this.at(id, x, z);
    for (let j = 0; j < Q; j++) { if (performance.now() - t0 > 5) { await breath(); t0 = performance.now(); } for (let i = 0; i < Q; i++) {
      const x = (i / (Q - 1) - 0.5) * 2 * HALF, z = (j / (Q - 1) - 0.5) * 2 * HALF, h = at(x, z), o = j * Q + i;
      pos.set([x, h, z], o * 3);
      const n = new THREE.Vector3(at(x - 1.2, z) - at(x + 1.2, z), 2.4, at(x, z - 1.2) - at(x, z + 1.2)).normalize();
      nor.set([n.x, n.y, n.z], o * 3);
      let occ = 0; for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, r = k % 2 ? 5 : 13; occ += Math.max(0, Math.atan2(at(x + Math.cos(a) * r, z + Math.sin(a) * r) - h, r)); }
      ao[o] = Math.max(0.25, 1 - occ / 8 / 0.85);
      if (i < Q - 1 && j < Q - 1) { const c = (2 * HALF) / (Q - 1), hs = Math.max(h, at(x + c, z), at(x, z + c), at(x + c, z + c)); if (hs > -16) idx.push(o, o + Q, o + 1, o + 1, o + Q, o + Q + 1); }
    } }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("ao", new THREE.BufferAttribute(ao, 1)); g.setIndex(idx);
    return g;
  }

  private async build(id: IsleId, Q: number) {
    const g = await this.grid(id, Q), p = G[id], mat = new THREE.MeshStandardMaterial({ roughness: 1 }); mat.userData.rim = 0.12;
    const u = {
      tS: { value: texture(`/t/${p.sand}.webp`, true) }, tSn: { value: texture(`/t/${p.sand}_n.webp`) }, tR: { value: texture(`/t/${p.rock}.webp`, true) }, tRn: { value: texture(`/t/${p.rock}_n.webp`) }, tT: { value: texture(`/t/${p.top}.webp`, true) }, tTn: { value: texture(`/t/${p.top}_n.webp`) },
      cS: { value: new THREE.Vector3(...p.sandTint) }, cR: { value: new THREE.Vector3(...p.rockTint) }, cT: { value: new THREE.Vector3(...p.topTint) }, uH: { value: this.depth }, uC: { value: new THREE.Vector3(ISLES[ISLES.findIndex((i) => i.id === id)].x, ISLES[ISLES.findIndex((i) => i.id === id)].z, ISLES.findIndex((i) => i.id === id)) }, uBe: { value: new THREE.Vector4(p.beach, p.topAmt, p.lava ?? 0, p.rockSat ?? 1) },
    };
    weather(mat, (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float ao; varying float vAo; varying vec3 vWn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAo=ao; vWn=normal;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>
          varying float vAo; varying vec3 vWn; uniform sampler2D tS,tSn,tR,tRn,tT,tTn; uniform vec3 cS,cR,cT; uniform vec4 uBe; uniform highp sampler2DArray uH; uniform vec3 uC; vec3 gN;
          float hh(vec2 q){ return texture(uH,vec3((q-uC.xy)/480.+.5,uC.z)).r; } float gR; vec3 gE;
          vec3 un(vec3 t){ vec2 n=t.xy*2.-1.; return vec3(n,sqrt(max(0.,1.-dot(n,n)))); }`)
        .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>
          // only wet ground shines: dry ground skips the highlight sums
          void RE_Land(const in IncidentLight l,const in vec3 p,const in vec3 n,const in vec3 v,const in vec3 c,const in PhysicalMaterial m,inout ReflectedLight r){ if(m.roughness<.5) RE_Direct_Physical(l,p,n,v,c,m,r); else r.directDiffuse+=saturate(dot(n,l.direction))*l.color*RECIPROCAL_PI*m.diffuseColor; }
          #undef RE_Direct
          #define RE_Direct RE_Land`)
        .replace("#include <map_fragment>", `
          { vec3 P=vAirPos; vec2 e=vec2(.95,0.); vec3 W=normalize(vec3(hh(P.xz-e)-hh(P.xz+e),1.9,hh(P.xz-e.yx)-hh(P.xz+e.yx))); float dist=length(cameraPosition-P);
            float n1=fbm(P.xz*.035), n2=fbm(P.xz*.21+7.), n3=vn(P.xz*1.7);
            // rock, seen from three sides so cliffs don't smear
            vec3 b=pow(abs(W),vec3(5.)); b/=b.x+b.y+b.z; float k=.085; vec3 jag=vec3(fbm(P.zy*.33),0.,fbm(P.xy*.33+5.))-.47; W=normalize(W+(1.-smoothstep(.6,.85,W.y))*(jag*.9+vec3(0.,.35*(fbm(vec2(P.y*.5,P.x*.12+P.z*.12))-.45),0.)));
            vec3 rc=texture2D(tR,P.zy*k).rgb*b.x+texture2D(tR,P.xz*k).rgb*b.y+texture2D(tR,P.xy*k).rgb*b.z;
            vec3 rf=texture2D(tR,P.zy*k*.23+.3).rgb*b.x+texture2D(tR,P.xz*k*.23+.3).rgb*b.y+texture2D(tR,P.xy*k*.23+.3).rgb*b.z;
            rc=mix(rc,rf,.5); rc=mix(vec3(dot(rc,vec3(.35,.5,.15))),rc,uBe.w)*cR*(.72+.56*n1);
            vec3 qx=texture2D(tRn,P.zy*k).rgb, qy=texture2D(tRn,P.xz*k).rgb, qz=texture2D(tRn,P.xy*k).rgb, nx=un(qx), ny=un(qy), nz=un(qz); float rr=dot(vec3(qx.b,qy.b,qz.b),b);
            // beds of harder and softer stone, and where the rain runs down them
            float bedd=fbm(vec2(P.y*.55+n1*5.,(P.x+P.z)*.02)), run=fbm(vec2((P.x+P.z)*.42,P.y*.035)); rc*=(.58+.86*bedd)*(1.-.5*smoothstep(.52,.74,run)*(1.-b.y));
            vec3 rn=normalize(vec3(0.,nx.y,nx.x)*b.x*2.+vec3(ny.x,0.,ny.y)*b.y*1.8+vec3(nz.x,nz.y,0.)*b.z*2.+W);
            vec3 tc=mix(texture2D(tT,P.xz*.16).rgb,texture2D(tT,P.zx*.043).rgb,.4)*cT*(.62+.8*n2); vec3 qt=texture2D(tTn,P.xz*.16).rgb, tn=un(qt);
            vec3 sc=mix(texture2D(tS,P.xz*.22).rgb,texture2D(tS,P.zx*.051+.4).rgb,.45)*cS*(.86+.28*n2); vec3 qs=texture2D(tSn,P.xz*.22).rgb, sn=un(qs);
            { float ph=dot(P.xz,vec2(.83,.56))*11.+fbm(P.xz*.33)*17., am=smoothstep(.35,.62,n2)*exp(-dist*.05)*smoothstep(.9,1.8,P.y)*(1.-uBe.z); sn.xy+=vec2(.83,.56)*cos(ph)*am*.42; sc*=1.-am*.1*(.5+.5*sin(ph)); } // wind-combed sand
            float flat_=smoothstep(.56,.76,W.y+(n2-.5)*.26);
            float top=flat_*uBe.y*smoothstep(uBe.x-.3,uBe.x+1.8,P.y+(n1-.5)*3.5+(n3-.5)*.8);
            float sand=smoothstep(.62,.8,W.y)*(1.-smoothstep(uBe.x-.2,uBe.x+2.2,P.y+(n1-.5)*3.5+(n3-.5)*1.));
            vec3 c=mix(rc,tc,top); c=mix(c,sc,sand);
            vec3 N=rn; N=mix(N,normalize(vec3(W.x+tn.x*.8,W.y,W.z+tn.y*.8)),top); N=mix(N,normalize(vec3(W.x+sn.x*.55,W.y,W.z+sn.y*.55)),sand);
            // coral heads and weed beds: what makes clear water read as clear
            float bed=smoothstep(.5,.66,fbm(P.xz*.052+3.)+.18*(n2-.5))*smoothstep(-1.3,-2.6,P.y); c=mix(c,mix(vec3(.05,.075,.035),vec3(.12,.085,.05),vn(P.xz*.8))*(.6+n2),bed*.88);
            // the last wave leaves the sand dark and shining
            float reach=.32+.26*sin(uTime*.55+n1*9.)+(n2-.5)*.5; float wet=1.-smoothstep(reach,reach+.55,P.y);
            c*=mix(1.,.44,wet); gR=clamp(mix(mix(rr,qt.b,top),qs.b,sand),.35,1.); gR=mix(gR,.24,wet*.88); // scanned roughness, packed beside the normals
            // weed line on rock at the waterline
            c=mix(c,c*vec3(.42,.5,.3),(1.-sand)*smoothstep(1.7,.2,P.y)*.8);
            if(P.y<.3){ c*=1.+caus(P.xz,uTime)*3.4*exp(-dist*.009)*smoothstep(.2,-.8,P.y)*smoothstep(-13.,-2.,P.y)*clamp(uSunDir.y*2.4,0.,1.); }
            gE=vec3(0.);
            if(uBe.z>0.){ float off=abs(P.x-uC.x-10.-sin((P.z-uC.y)*.05)*13.), run=smoothstep(-4.,8.,P.z-uC.y)*smoothstep(156.,140.,P.z-uC.y); // the river's own light on the rock beside it
              gE+=(c*vec3(3.4,.62,.12)+vec3(.05,.006,.001)*(.3+n2))*exp(-max(0.,off-4.)*.085)*run*(.55+.45*clamp(N.y+.2,0.,1.))*(.9+.1*sin(uTime*2.1+P.z*.2))*1.7*smoothstep(-.3,.9,P.y); }
            diffuseColor.rgb=c*mix(1.,vAo,.75); gN=N; }`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gR;")
        .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(gN,0.)).xyz);")
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=gE;");
    }, "land");
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.castShadow = true; m.layers.enable(1);
    return m;
  }
}
