import * as THREE from "three";
import { texture } from "../assets";
import { rng, weather } from "../shared";
import type { Site } from "./common";

const hash = (x: number, y: number) => { let h = Math.imul(x + 911, 374761393) + Math.imul(y + 577, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
const fbm = (x: number, y: number) => vn(x, y) * 0.54 + vn(x * 2.1 + 5, y * 2.1) * 0.29 + vn(x * 4.3, y * 4.3 + 9) * 0.17;

/**
 * A sea cliff from the water to the grass: three faces with a ledge between each, split along its beds and joints.
 * foot and top are the same line seen at the tide and at the brink, in the island's own metres.
 */
export async function bluff(s: Site, foot: [number, number][], top: [number, number][]) {
  const curve = (p: [number, number][]) => new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal"), F = curve(foot), T = curve(top), len = F.getLength(), nu = Math.round(len / 1.02);
  // where along the climb each row falls: [height, distance in] at the corners, and rows between them
  const rows = [13, 5, 12, 5, 11, 3], nv = rows.reduce((a, b) => a + b, 0), pos = new Float32Array((nu + 1) * (nv + 1) * 3), dent = new Float32Array((nu + 1) * (nv + 1)), idx: number[] = [], f = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, m = u * len; F.getPoint(u, f); T.getPoint(u, t); let nx = f.x - t.x, nz = f.z - t.z; const W = Math.hypot(nx, nz); nx /= W; nz /= W;
    const a = fbm(m * 0.045, 3), b = fbm(m * 0.05, 11), c = fbm(m * 0.16, 21), brink = s.y(t.x, t.z), y1 = 4.5 + 7 * a + 1.6 * c, y2 = Math.max(y1 + 3, brink - 10.5 + 7 * b);
    const K: [number, number][] = [[-5, 0], [y1, 0.05], [y1 + 0.7, 0.24 + 0.36 * b], [y2, 0.32 + 0.34 * b], [y2 + 0.8, 0.62 + 0.3 * a], [brink + 0.35, 0.93], [brink - 0.9, 1.06]];
    let o = i * (nv + 1);
    for (let k = 0, j = 0; k < rows.length; k++) for (let q = 0; q < rows[k] + (k === rows.length - 1 ? 1 : 0); q++, j++, o++) {
      const h = q / rows[k], y = K[k][0] + (K[k + 1][0] - K[k][0]) * h, d = K[k][1] + (K[k + 1][1] - K[k][1]) * h, face = k % 2 ? 0.45 : 1, end = k === 5 ? 0.35 * (1 - h) : k === 4 ? 1 - 0.65 * h * h : 1;
      // beds lie a little off level; each splits into blocks that stand in or out of line
      const bv = y / 2.3 + fbm(m * 0.02, 1) * 3 + m * 0.012, bed = Math.floor(bv), g = bv - bed, jv = m / (4.2 + 3 * hash(bed, 7)) + hash(bed, 3) * 5, joint = Math.floor(jv), e = jv - joint, lip = Math.pow(Math.abs(g - 0.5) * 2, 8), gap = Math.pow(Math.abs(e - 0.5) * 2, 10), rift = Math.pow(1 - Math.abs(vn(m * 0.085, y * 0.03 + 40) * 2 - 1), 7);
      const out = ((hash(joint, bed) - 0.5) * 1.5 + (hash(bed, 91) - 0.5) * 2.2 - lip * 0.18 - gap * 0.3 - rift * 3.2 + (fbm(m * 0.23, y * 0.2) - 0.5) * 3.4) * face * end;
      pos[o * 3] = f.x - nx * W * d + nx * out; pos[o * 3 + 1] = y + (k % 2 ? (fbm(m * 0.4, d * 14) - 0.5) * 1.7 : 0) * end; pos[o * 3 + 2] = f.z - nz * W * d + nz * out;
      dent[o] = Math.min(1, lip * 0.5 + gap * 0.6 + rift * 0.9 + (k % 2 ? 0.25 * (1 - h) : 0) + Math.max(0, -out) * 0.12);
      if (i < nu && j < nv) { const n = o + nv + 1; idx.push(o, n, o + 1, o + 1, n, n + 1); }
    }
    if (i % 60 === 59) await new Promise((r) => setTimeout(r)); // a slice a turn
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("dent", new THREE.BufferAttribute(dent, 1)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }); mat.userData.rim = 0.25; mat.userData.matt = 0.5;
  const uni = { tR: { value: texture("/t/rock_face_03.webp", true) }, tRn: { value: texture("/t/rock_face_03_n.webp") } };
  weather(mat, (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float dent; varying float vD; varying vec3 vWn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvD=dent; vWn=normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vD; varying vec3 vWn; uniform sampler2D tR,tRn; vec3 gN; float gR;")
      .replace("#include <map_fragment>", `{ vec3 P=vAirPos, W=normalize(vWn); vec3 b=pow(abs(W),vec3(4.)); b/=b.x+b.y+b.z; float along=dot(P.xz,vec2(.8,.6));
          vec3 qx=texture2D(tRn,P.zy*.13).rgb, qz=texture2D(tRn,P.xy*.13).rgb, qy=texture2D(tRn,P.xz*.13).rgb;
          vec3 c=texture2D(tR,P.zy*.13).rgb*b.x+texture2D(tR,P.xy*.13).rgb*b.z+texture2D(tR,P.xz*.13).rgb*b.y, f=texture2D(tR,P.zy*.031+.4).rgb*b.x+texture2D(tR,P.xy*.031+.4).rgb*b.z+texture2D(tR,P.xz*.031).rgb*b.y; c=mix(c,f,.4); c=mix(vec3(dot(c,vec3(.35,.5,.15))),c,.4)*vec3(.98,1.02,1.06);
          float big=fbm(P.xz*.035+P.y*.02), mid=fbm(vec2(along*.3,P.y*.3)), steep=1.-smoothstep(.45,.75,W.y);
          float bed=fbm(vec2(P.y*.8+big*3.,along*.02)), part=fract(P.y*.435+big*1.2+(mid-.5)*.25); c*=(.5+.95*bed)*(.75+.5*big); c*=1.-.5*steep*smoothstep(.1,.0,abs(part-.5)); // beds, and the dark partings between them
          float run=fbm(vec2(along*.6,P.y*.03))*.62+fbm(vec2(along*2.1,P.y*.05))*.38, wet=smoothstep(.47,.62,run)*steep; c*=1.-.55*wet;
          c=mix(c,c*vec3(1.35,.86,.5),smoothstep(.56,.72,fbm(vec2(along*.19+7.,P.y*.05)))*steep*.5*(1.-wet)); // iron
          float turf=smoothstep(.55,.8,W.y+(mid-.5)*.5)*smoothstep(5.,9.,P.y); c=mix(c,vec3(.026,.034,.020)*(.45+1.3*mid),turf*.9);
          c*=1.-.72*smoothstep(.12,.95,vD);
          float tide=smoothstep(4.4,1.4,P.y+(mid-.5)*2.6), weed=smoothstep(1.9,.5,P.y+(mid-.5)*1.8); c*=1.-.5*tide; c=mix(c,vec3(.02,.028,.012)*(.5+1.4*mid),weed*.75); // what the sea keeps black
          float rill=smoothstep(.56,.74,fbm(vec2(along*2.4,P.y*.22+uTime*.75)))*max(wet,tide*.7)*steep; c+=vec3(.03,.036,.04)*rill; // rain finding its way down
          diffuseColor.rgb=c; diffuseColor.rgb*=1.-.8*smoothstep(.35,.8,W.y); gR=mix(mix(.66,.27,max(wet,tide)),.97,smoothstep(.3,.7,W.y)); vec2 nx=qx.xy*2.-1., ny=qy.xy*2.-1., nz=qz.xy*2.-1.; gN=normalize(W+(vec3(0.,nx.y,nx.x)*b.x+vec3(ny.x,0.,ny.y)*b.y+vec3(nz.x,nz.y,0.)*b.z)*(1.7-1.2*turf)); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gR;")
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(gN,0.)).xyz);");
  }, "bluff");
  const me = new THREE.Mesh(g, mat); me.castShadow = me.receiveShadow = true; me.layers.enable(1); s.group.add(me);
  return me;
}

/** Points along a line, for things that gather at the foot of it. */
export const along = (p: [number, number][], n: number, seed = 1) => { const c = new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal"), r = rng(seed); return Array.from({ length: n }, (_, i) => { const u = (i + 0.15 + 0.7 * r()) / n, q = c.getPoint(u), t = c.getTangent(u); return { x: q.x, z: q.z, nx: -t.z, nz: t.x }; }); };
