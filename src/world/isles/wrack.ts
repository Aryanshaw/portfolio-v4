import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { texture } from "../assets";
import { HALF, ISLES } from "../layout";
import type { Land } from "../land";
import { FOG, NOISE, SKY, THRU, U, rng, weather } from "../shared";
import type { Site } from "./common";

/** What the weather and the tide leave: hung cloth, rotten timber, spray, rain, fire in the wind, fog on the water, crows. */

const V3 = THREE.Vector3;
const AIR = `uniform float uTime; uniform vec3 uSunDir,uSunCol; ${NOISE}${SKY}${FOG}`;
/** Many small cards drawn in one call, placed by their own vertex shader. */
function cards(n: number, at: Record<string, [number, (i: number) => number[]]>, vert: string, frag: string, o: { add?: boolean; order?: number; geo?: THREE.BufferGeometry; solid?: boolean; /** Not seen, only stands in the way. */ ghost?: boolean; mirror?: boolean; uniforms?: Record<string, THREE.IUniform> } = {}) {
  const g = new THREE.InstancedBufferGeometry(), q = o.geo ?? new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.instanceCount = n;
  for (const [k, [size, f]] of Object.entries(at)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => f(i)).flat()), size));
  const m = new THREE.ShaderMaterial({ transparent: !o.solid, depthWrite: !!(o.solid || o.ghost), colorWrite: !o.ghost, side: THREE.DoubleSide, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { ...U, ...o.uniforms }, vertexShader: AIR + vert, fragmentShader: AIR + frag });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = o.order ?? 9; if (o.mirror) me.layers.enable(1);
  return me;
}

/**
 * Heavy cloth lashed to a yard. It sags between its lashings, fills a little, and one loose foot corner lifts.
 * The picture on it is kept clean: stains, seams and fraying stay out at the hems.
 */
export function sail(map: THREE.Texture, w: number, h: number, o: { seed?: number; tint?: number; wind?: number; thru?: number; fray?: number; corner?: number } = {}) {
  const sd = (o.seed ?? 1).toFixed(1), wind = (o.wind ?? 1).toFixed(3), W = w.toFixed(3), H = h.toFixed(3), n = Math.max(3, Math.round(w / 1.05)), side = (o.corner ?? 1) > 0 ? "q.x" : "(1.-q.x)", fr = (o.fray ?? 1).toFixed(3);
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.94, side: THREE.DoubleSide, alphaTest: 0.5, color: o.tint ?? 0xffffff }); mat.userData.rim = 0.18;
  weather(mat, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      uniform float uTime; varying vec2 vQ;
      vec3 wv(vec2 q){ float k=1.-q.y, t=uTime+${sd}*3.7, e=abs(q.x-.5)*2., pin=smoothstep(0.,.12,k), c=smoothstep(.55,1.,k)*smoothstep(.55,1.,${side}); c*=c;
        float lash=1.-abs(cos(3.14159*${n}.*q.x)); vec3 d=vec3(0.);
        d.y-=lash*.13*exp(-k*9.);
        d.z+=${W}*.105*sin(3.14159*q.x)*sin(min(k*1.9,2.6))*(1.+.22*sin(t*.63)+.1*sin(t*1.07));
        d.z+=pin*${wind}*(sin(q.x*5.5+k*2.6-t*1.15)*.13*k+sin(q.x*11.-k*5.-t*1.9)*.035*k+cos(3.14159*${2 * n}.*q.x)*.05*exp(-k*3.2)+sin(q.x*27.+k*2.)*.035*smoothstep(.55,1.,e));
        d.x-=(q.x-.5)*${W}*(.05*sin(3.14159*k)+.035*k); d.y+=sin(3.14159*q.x)*.026*${H}*k*k;
        float lift=c*(.62+.3*sin(t*.9)+.12*sin(t*2.3)); d.z+=lift*.95; d.y+=lift*.5; d.x-=${(o.corner ?? 1) > 0 ? "" : "-"}lift*.35; return d; }`)
      .replace("#include <beginnormal_vertex>", `vec2 q0=uv; vec3 w0=wv(q0),wx=wv(q0+vec2(.02,0.)),wy=wv(q0+vec2(0.,.02)); vec3 objectNormal=normalize(cross(vec3(${(w * 0.02).toFixed(4)},0.,0.)+wx-w0,vec3(0.,${(h * 0.02).toFixed(4)},0.)+wy-w0));
        #ifdef USE_TANGENT
        vec3 objectTangent=vec3(tangent.xyz);
        #endif`)
      .replace("#include <begin_vertex>", "vec3 transformed=position+w0; vQ=uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vQ;")
      .replace("#include <map_fragment>", `
        { vec2 sz=vec2(${W},${H}), m=vQ*sz, sd=vec2(${sd}*7.3,${sd}*3.1); vec4 tx=texture2D(map,vQ);
          float side=min(m.x,sz.x-m.x), edge=min(side,min(m.y,sz.y-m.y)), foot=m.y, big=fbm(m*.7+sd), fine=vn(vec2(m.x*13.,m.y*2.2)+sd), thread=vn(vec2(m.x*46.,m.y*1.7)+sd);
          float cut=${fr}*max((smoothstep(.42,.72,big)*.34+(fine-.35)*.1+thread*.16)*smoothstep(1.1,.0,foot)*step(foot,1.1)*step(foot,side*3.+.2), 0.);
          float al=step(cut,foot)*step(${fr}*(smoothstep(.56,.76,fbm(m*1.3+sd))*.2+(vn(vec2(m.x*2.,m.y*19.)+sd)-.45)*.05),side);
          float hem=1.-smoothstep(.16,.2,side), stitch=smoothstep(.022,.012,abs(side-.2))*step(.45,fract(m.y*5.5)), old=smoothstep(1.5,.1,edge);
          vec3 c=tx.rgb*(1.-.07*vn(m*vec2(46.,5.)+sd)*old-.05*vn(m*vec2(5.,46.))); c*=1.-hem*.16; c*=1.-.5*stitch;
          c*=mix(vec3(1.),mix(vec3(.62,.52,.38),vec3(1.),smoothstep(.3,.62,fbm(m*2.1+sd*2.))),old*.75); c*=1.-.42*smoothstep(1.3,.0,foot)*(.4+big); // rust from the lashings, damp climbing from the foot
          diffuseColor.rgb*=c; diffuseColor.a=al*tx.a; }`)
      .replace("#include <opaque_fragment>", `{ ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.08,1.,.86)*uSunCol*thru*max(0.,-dot(nv,uSunDir))*${(o.thru ?? 0.24).toFixed(3)}; }\n#include <opaque_fragment>`);
  }, `sail${W}x${H}${sd}${wind}${n}${o.thru}${fr}${side}`);
  const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 30, 22), mat); me.receiveShadow = false; me.layers.enable(1); // its shadow would be that of a flat board, sliding over the picture
  return me;
}

/** Weathered wood that the tide reaches: weed below, barnacles above it, bleached and split where the sun gets. */
export function driftwood() {
  const m = new THREE.MeshStandardMaterial({ map: texture("/t/old_planks_02.webp", true), color: 0xb0a89c, roughness: 0.95, side: THREE.DoubleSide }); m.userData.grain = 0.05;
  return weather(m, (s) => { s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${TIDE}`); }, "drift");
}
export const TIDE = `{ vec3 P=vAirPos; float n=fbm(P.xz*.8+P.y*.5), m=vn(P.xz*7.+P.y*11.), wet=smoothstep(3.1,.7,P.y+n*1.4), weed=smoothstep(1.2,.3,P.y+(n-.5)*2.4);
  diffuseColor.rgb*=1.-.5*wet; vec2 bp=vec2((P.x+P.z)*15.,P.y*15.), i=floor(bp), h=h22(i); float b=smoothstep(.4,.24,length(bp-i-.5-(h-.5)*.35)/(.55+.6*h.y))*step(.3,h.x)*smoothstep(.55,.7,fbm(vec2((P.x-P.z)*1.7,P.y*1.9)))*smoothstep(-.1,.35,P.y)*smoothstep(1.9,1.,P.y+(n-.5)*2.2);
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.012,.02,.008),vec3(.055,.075,.022),m*m),weed*.92); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.11,.098)*(.5+.6*h.y),b*.6); roughnessFactor=mix(roughnessFactor,.72,max(wet*.6,weed)); }`;

/** A square timber bent along a line, thinner at its far end, broken off if asked. */
export function timber(pts: THREE.Vector3[], w: number, h: number, up: THREE.Vector3, o: { end?: number; broken?: boolean } = {}) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = pts.length - 1, off = Math.abs(pts[0].x * 0.37 + pts[0].z * 0.73) % 1; let run = 0;
  pts.forEach((p, i) => {
    const d = pts[Math.min(i + 1, n)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), a = up.clone().addScaledVector(d, -up.dot(d)).normalize(), b = d.clone().cross(a), k = 1 + ((o.end ?? 1) - 1) * (i / n); if (i) run += p.distanceTo(pts[i - 1]);
    [[-1, -1], [1, -1], [1, -1], [1, 1], [1, 1], [-1, 1], [-1, 1], [-1, -1]].forEach(([x, y], c) => { const q = p.clone().addScaledVector(b, (x * w * k) / 2).addScaledVector(a, (y * h * k) / 2); if (o.broken && i === n) q.addScaledVector(d, [0.5, -0.1, -0.1, 0.32, 0.32, -0.28, -0.28, 0.5][c] * w * 1.5); pos.push(q.x, q.y, q.z); });
    for (let k2 = 0; k2 < 4; k2++) uv.push(off + k2 * 0.13, run * 0.2 + off * 3, off + k2 * 0.13 + 0.11, run * 0.2 + off * 3);
    if (i) for (let k2 = 0; k2 < 4; k2++) { const a1 = (i - 1) * 8 + k2 * 2, c = i * 8 + k2 * 2; idx.push(a1, a1 + 1, c, a1 + 1, c + 1, c); }
  });
  const e = n * 8; idx.push(0, 4, 2, 0, 6, 4, e, e + 2, e + 4, e, e + 4, e + 6);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** A round spar from a to b, bowed a little, sound or snapped at the top. */
export function spar(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, o: { seg?: number; bow?: number; snapped?: boolean; seed?: number } = {}) {
  const L = a.distanceTo(b), n = o.seg ?? 8, g = new THREE.CylinderGeometry(r1, r0, L, 9, n), p = g.getAttribute("position") as THREE.BufferAttribute, r = rng(o.seed ?? 1), jag = Array.from({ length: 10 }, () => r() * r()); jag[9] = jag[0];
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / L + 0.5; p.setX(i, p.getX(i) + Math.sin(y * 3.14) * (o.bow ?? 0)); if (o.snapped && y > 0.999) { const q = Math.hypot(p.getX(i), p.getZ(i)) < r1 * 0.5; p.setY(i, p.getY(i) + (q ? -0.25 : jag[i % 10] * 1.7)); } }
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()), new V3(1, 1, 1))); g.computeVertexNormals(); return g;
}
export const merge = (g: THREE.BufferGeometry[]) => mergeGeometries(g)!;

/** What is left of a hull after a hundred winters: ribs, a stem, a few strakes still nailed on. 18 m by 6, water at 0. */
export function carcass(seed: number) {
  const r = rng(seed), g: THREE.BufferGeometry[] = [], L = 9, N = 8, K = -1.25, half = (s: number) => 3.1 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.7)), 0.62) + 0.16, top = (s: number) => 2.15 + 2.1 * Math.pow(Math.abs(s), 1.8);
  const at = (s: number, t: number, side: number, out = 0) => new V3(side * (half(s) * Math.pow(Math.sin(Math.min(1, t * 1.3) * 1.5708), 0.75) * (1 - 1.5 * Math.max(0, t - 0.6) ** 1.25) + out), K + (top(s) - K) * Math.pow(t, 1.55), s * L);
  const cut = new Map<string, number>();
  for (let i = -N; i <= N; i++) for (const side of [-1, 1]) {
    const s = (i / N) * 0.93, k = r() < 0.14 ? 0.5 : 0.84 + 0.13 * Math.sin(i * 0.8 + seed + side) + 0.1 * r(); cut.set(i + "," + side, k);
    g.push(timber(Array.from({ length: 6 }, (_, j) => at(s + (r() - 0.5) * 0.006, 0.12 + ((k - 0.12) * j) / 5, side)), 0.34, 0.3, new V3(0, 0, 1), { end: 0.5, broken: true }));
  }
  g.push(timber([[-1.4, 0.84], [0, 0.93], [1.2, 0.985], [2.6, 1.05], [4.2, 1.15]].map(([y, z]) => new V3(0, y, z * L)), 0.42, 0.5, new V3(0, 0, 1), { end: 0.7, broken: true }), timber([[-2.4, -0.93], [0, -0.97], [1.9, -1.02], [2.9, -1.05]].map(([y, z]) => new V3(0.1, y, z * L)), 0.4, 0.46, new V3(0, 0, 1), { end: 0.8, broken: true }));
  for (const side of [-1, 1]) for (const t of side < 0 ? [0.42, 0.5, 0.57, 0.64, 0.71, 0.78, 0.85] : [0.42, 0.5, 0.57, 0.64, 0.78]) for (let i = -N; i < N - 1; i++) {
    let j = i; while (j < N && Math.min(cut.get(j + "," + side)!, cut.get(j + 1 + "," + side)!) > t - 0.02 && j - i < 11) j++;
    if (j - i >= 2 && r() < 1.25 - t) { g.push(timber(Array.from({ length: j - i + 1 }, (_, q) => at(((i + q) / N) * 0.93, t + (r() - 0.5) * 0.004, side, 0.2)), 0.07, 0.36, new V3(0, 1, 0.01), { broken: true })); i = j; }
  }
  // weed hung from the strakes to dry
  for (let i = 0; i < 26; i++) { const side = r() < 0.5 ? -1 : 1, s = (r() * 2 - 1) * 0.86, p = at(s, 0.7 + 0.1 * r(), side, 0.27), l = 0.35 + 0.7 * r(), w = 0.05 + 0.05 * r(), q = new THREE.PlaneGeometry(w, l, 1, 2); q.translate(0, -l / 2, 0); q.rotateY(1.57 + r() - 0.5); q.rotateZ(side * 0.12); q.translate(p.x, p.y, p.z); g.push(q); }
  return merge(g);
}

/** Raises the sea bed under a thing, in the map the sea reads, so waves shorten, break and leave lace round it. Costs nothing to draw. If solid, ships run aground on it too. */
export function shoal(land: Land, s: Site, list: { x: number; z: number; rx: number; rz?: number; ry?: number; top: number; run: number }[], solid = true) {
  const H = land.heights.get(s.id); if (!H) return; const N = Math.sqrt(H.length), c = (2 * HALF) / N, layer = ISLES.findIndex((i) => i.id === s.id), D = land.depth.image.data as Uint16Array;
  for (const q of list) {
    const rz = q.rz ?? q.rx, R = Math.max(q.rx, rz) + q.run * 3, cs = Math.cos(q.ry ?? 0), sn = Math.sin(q.ry ?? 0), i0 = Math.max(0, Math.floor((q.x - R + HALF) / c)), i1 = Math.min(N - 1, Math.ceil((q.x + R + HALF) / c)), j0 = Math.max(0, Math.floor((q.z - R + HALF) / c)), j1 = Math.min(N - 1, Math.ceil((q.z + R + HALF) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * c - HALF - q.x, z = (j + 0.5) * c - HALF - q.z, a = x * cs - z * sn, b = x * sn + z * cs, e = Math.max(0, Math.hypot(a / q.rx, b / rz) - 1) * Math.min(q.rx, rz), o = j * N + i, h = H[o] + (q.top - H[o]) * Math.exp(-((e / q.run) ** 2));
      if (H[o] < q.top && h > H[o]) { if (solid) H[o] = h; D[layer * N * N + o] = THREE.DataUtils.toHalfFloat(h); }
    }
  }
  land.depth.addLayerUpdate(layer); land.depth.needsUpdate = true;
}

/**
 * The sea thrown up a rock face. Four sheets of water stand one behind the other along the wall: each is worked out as water that left the foot of it over half a second,
 * every hand's breadth at its own speed, so it climbs in fingers, thins, tears and comes down again. Between them a few handfuls of loose drops.
 */
export function bursts(sites: { x: number; y: number; z: number; nx: number; nz: number; k?: number }[], each = 16, ghost = false): THREE.Mesh {
  const r = rng(17), me = cards(sites.length * each, { r: [4, () => [r(), r(), r(), r()]], site: [4, (i) => { const s = sites[Math.floor(i / each)]; return [s.x, s.y, s.z, (Math.floor(i / each) * 0.377) % 1]; }], face: [4, (i) => { const s = sites[Math.floor(i / each)]; return [s.nx, s.nz, s.k ?? 1, ghost ? 2 : i % each]; }] }, `
    attribute vec4 r,site,face; varying vec2 m; varying vec4 g_; varying float wd,sheet,q_; varying vec3 vP,amb; float h1(float x){ return fract(sin(x*12.9898)*43758.5453); }
    void main(){ const float T=7.7; float x=uTime/T+site.w, c=floor(x), hit=(.62+.38*h1(c*1.7+site.w*31.))*sqrt(face.z), s=fract(x)*T; vec2 tn=vec2(-face.y,face.x); sheet=step(face.w,3.5); amb=sky(vec3(0.,1.,0.),7.); m=position.xy; wd=dot(vec2(1.3,.4),tn); q_=position.x; vec4 e;
      if(sheet>.5){ s-=face.w*.09; g_=vec4(s,h1(c*3.1+face.w*7.7+site.w*13.),hit,face.w); if(s<0.||s>5.2){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])), al=vec3(tn.x,0.,tn.y); if(dot(al,right)<0.) { al=-al; wd=-wd; } al=normalize(al+right*.45); float W=18., H=17.;
        float go=wd*s*s*.3; m=vec2(position.x*W+go,(position.y+.5)*H-1.2); vec4 w=modelMatrix*vec4(site.xyz+vec3(face.x,0.,face.y)*(face.w*1.15-.6+.35*s)+al*m.x+vec3(0.,m.y,0.),1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; return; }
      float life=1.3+1.1*r.w; s-=r.z*.4; g_=vec4(s/life,r.w,hit,face.w); if(s<0.||s>life){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float a=(r.x-.5)*2.; vec3 v=vec3(face.x*(1.5+3.*r.y)+tn.x*a*3.6,(5.+8.5*r.w*(1.-.6*a*a))*hit,face.y*(1.5+3.*r.y)+tn.y*a*3.6), p=site.xyz+vec3(tn.x*a*2.6,0.,tn.y*a*2.6)+v*s+vec3(1.1,-4.4,.35)*s*s; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; v.y-=8.8*s;
      vec2 d=(mat3(viewMatrix)*v).xy; float l=length(d); d=l>.01?d/l:vec2(0.,1.); e=viewMatrix*w; e.xy+=(d*position.y*(1.+min(.8,l*.07))+vec2(d.y,-d.x)*position.x)*(.9+1.7*s)*face.z; gl_Position=projectionMatrix*e; }`, `
    varying vec2 m; varying vec4 g_; varying float wd,sheet,q_; varying vec3 vP,amb;
    float drops(vec2 p){ vec2 i=floor(p),f=fract(p),h=h22(i); float r=.05+.2*h12(i+7.)*h.y; return step(.52,h12(i+3.))*smoothstep(r,r*.3,length((f-.2-.6*h)*vec2(1.,.45))); }
    void main(){ float k,lit;
      if(sheet<.5){ float d=length(m)*2.; if(d>1.) discard; float n=fbm(m*3.+g_.y*37.); k=max(drops(m*mat2(.9,.43,-.43,.9)*(9.+7.*g_.y)+g_.y*53.),drops(m*(17.+5.*g_.y)+g_.y*31.)*.8)*smoothstep(1.,.4,d+(.5-n)*1.3)*smoothstep(0.,.08,g_.x)*smoothstep(1.,.5,g_.x)*.75; lit=.9; }
      else { float s=g_.x, y=m.y, sd=g_.y*41., open=1.+.26*s, X=(m.x-wd*s*s*.3)/open, e=X/(4.4+.5*g_.w), env=max(0.,1.-e*e);
        float v=(5.4+9.6*sqrt(env)*(.18+1.05*vn(vec2(X*.5+sd,sd))))*g_.z*(1.-.07*g_.w), top=v*s-3.5*s*s, q=max(0.,s-.55), low=v*.86*q-3.5*q*q-.6*exp(-q*3.5), mid=(top+low)*.5, tall=max(top-low,.8), P=(y-low)/tall;
        vec2 u=vec2(X,(y-mid)/(1.+.3*s)); float n1=fbm(u*vec2(.75,.5)+sd), n2=fbm(u*vec2(2.3,1.5)-sd), n3=fbm(u*vec2(7.,4.4)+sd*2.), n=n1*.42+n2*.34+n3*.24, old=clamp(s/3.1,0.,1.);
        float edge=smoothstep(-.16,.22,P+(n2-.5)*.7)*smoothstep(1.12,.72,P+(n2-.5)*.8+(n3-.5)*.35)*smoothstep(0.,.45,env+(n1-.5)*.6), th=mix(.2,.66,pow(old,.8)); k=edge*smoothstep(th,th+mix(.3,.17,old),n)*smoothstep(2.9,1.5,s)*smoothstep(0.,.1,s)*.86;
        // what hangs in the air after it and goes off down the wind, and what runs back down in threads
        float hang=4.2*g_.z+.6*s, fog=fbm(vec2(m.x*.16-wd*s*.34+sd,y*.15-s*.11))*.6+fbm(vec2(m.x*.43-wd*s*.6,y*.4-s*.2)+sd)*.4, puff=exp(-pow((m.x-wd*s*s*.3)/(2.9+.85*s),2.)-pow((y-hang)/(2.3+.6*s),2.)); fog=smoothstep(.36,.78,fog)*puff*smoothstep(.35,1.3,s)*smoothstep(5.,1.8,s)*.25; /* thin, or the cracks of the rock behind look drawn on it */
        float run=smoothstep(.5,.78,fbm(vec2(X*2.6+sd+y*.06,(y+2.4*s*s)*.33))*.55+fbm(vec2(X*7.+sd,(y+2.9*s*s)*.6))*.45)*smoothstep(1.,1.7,s)*smoothstep(3.8,2.2,s)*smoothstep(v*v*.072+1.,v*v*.03,y)*env*.26;
        k=1.-(1.-k)*(1.-fog)*(1.-run); k*=smoothstep(-.3,1.3,y+(n1*.3+n2*.3+n3*.4-.5)*3.)*smoothstep(15.6,10.,y)*smoothstep(.5,.36,abs(q_)); lit=.55+.6*n+.2*edge*(1.-old)-.25*smoothstep(.0,.7,(n2-fbm((u+vec2(.35,.6))*vec2(2.3,1.5)-sd))*-2.); }
      if(k<${ghost ? ".3" : ".004"}) discard; vec3 c=vec3(.88,.93,.96)*(amb*lit+uSunCol*.05); gl_FragColor=vec4(applyAir(c,cameraPosition,vP),k); }`, { order: ghost ? 10 : 9, ghost });
  if (!ghost) me.add(bursts(sites, 1, true)); // the third sheet again, for its depth alone: or the lens would lay the shade of the cracks behind it over solid white water
  return me;
}

/** Rain as falling lines, in sheets that cross the wind. */
export function downpour(n: number) {
  const r = rng(3), k = { value: 1 };
  const me = cards(n, { r: [4, () => [r(), r(), r(), r()]] }, `
    attribute vec4 r; uniform float k; varying float a,u; varying vec3 amb;
    void main(){ vec3 B=vec3(46.,24.,46.), v=vec3(6.5,-27.,3.5)*(.85+.3*r.w), p=mod(r.xyz*B+v*uTime-cameraPosition,B)-B*.5; vec3 w=p+cameraPosition; float dist=length(p);
      float sheet=smoothstep(.36,.68,fbm(w.xz*.05-vec2(6.5,3.5)*uTime*.06)); a=(.16+.84*sheet)*k*smoothstep(1.2,4.,dist)*smoothstep(24.,13.,length(p.xz))*smoothstep(12.,8.,abs(p.y)); u=position.y; amb=sky(vec3(0.,1.,0.),7.);
      vec4 e=viewMatrix*vec4(w,1.); vec2 d=normalize((mat3(viewMatrix)*v).xy+vec2(0.,1e-3)); float wd=.007+dist*.0008; e.xy+=d*position.y*(.7+.9*r.w)+vec2(d.y,-d.x)*position.x*wd; if(a<.01) e=vec4(0.,0.,9.,1.); gl_Position=projectionMatrix*e; }`, `
    varying float a,u; varying vec3 amb; void main(){ gl_FragColor=vec4(amb*vec3(.95,1.,1.04)*a*.8*smoothstep(.5,.1,abs(u)),1.); }`, { add: true, order: 10, uniforms: { k } });
  return Object.assign(me, { amount: k });
}

/** Fire leaning in the wind: a hot heart, tongues that tear off, and nothing round about it. */
export function blaze(list: { x: number; y: number; z: number; h: number }[]) {
  return cards(list.length * 2, { at: [4, (i) => { const f = list[i >> 1]; return [f.x, f.y, f.z, f.h * (i % 2 ? 0.72 : 1)]; }], sd: [2, (i) => [i * 3.71, i % 2]] }, `
    attribute vec4 at; attribute vec2 sd; varying vec2 q,s; varying vec3 vP;
    void main(){ q=vec2(position.x*2.,position.y+.5); s=sd; vec4 w=modelMatrix*vec4(at.xyz,1.); vec3 d=normalize(vec3(cameraPosition.x-w.x,0.,cameraPosition.z-w.z)), x=vec3(d.z,0.,-d.x); w.xyz+=x*(position.x*at.w*.86+(sd.y-.5)*.5)+vec3(0.,q.y*at.w,0.)+d*(.3+sd.y*.4); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, `
    varying vec2 q,s; varying vec3 vP;
    void main(){ float t=uTime*(1.+.13*s.y)+s.x*5., n=fbm(vec2(q.x*1.5+s.x,q.y*2.1-t*1.75))-.5, m=fbm(vec2(q.x*3.6-s.x,q.y*4.6-t*3.1))-.5, up=q.y;
      float x=q.x-up*up*.42*(.7+.3*sin(t*.9))+(n*1.9+m*.8)*up*1.15, w=.52*pow(max(0.,1.-up),.62)*smoothstep(-.06,.16,up)+.02, b=1.-abs(x)/w+m*1.5*up-up*.25, edge=smoothstep(1.,.86,abs(q.x))*smoothstep(1.,.88,up);
      float a=smoothstep(.0,.3,b)*edge, h=clamp(b*1.05-up*.35,0.,1.); vec3 c=mix(vec3(1.5,.17,.015),vec3(3.6,1.15,.16),smoothstep(.05,.5,h)); c=mix(c,vec3(5.,3.1,1.25),smoothstep(.45,.95,h)); gl_FragColor=vec4(c*a*(1.-airDepth(cameraPosition,vP))*.85,1.); }`, { add: true, order: 8 });
}

/** Low banks of fog lying on still water, never higher than h. */
export function banks(list: { x: number; z: number; w: number; h: number; k?: number }[], drift = 3) {
  return cards(list.length, { at: [4, (i) => [list[i].x, list[i].z, list[i].w, list[i].h]], k: [2, (i) => [list[i].k ?? 1, i * 1.7]] }, `
    attribute vec4 at; attribute vec2 k; varying vec2 q; varying float a,s; varying vec3 vP;
    void main(){ q=vec2(position.x*2.,position.y+.5); s=k.y; vec4 w=modelMatrix*vec4(at.x+sin(uTime*.035+k.y*2.)*${drift.toFixed(1)},0.,at.y,1.); vec3 d=normalize(vec3(cameraPosition.x-w.x,0.,cameraPosition.z-w.z)); w.xyz+=vec3(d.z,0.,-d.x)*position.x*at.z; w.y=-.25+q.y*at.w; vP=w.xyz; a=k.x*smoothstep(9.,30.,length(cameraPosition-w.xyz)); gl_Position=projectionMatrix*viewMatrix*w; }`, `
    varying vec2 q; varying float a,s; varying vec3 vP;
    void main(){ float n=fbm(vec2(vP.x*.09+vP.z*.05-uTime*.05+s,q.y*1.1+s))*.62+fbm(vec2(vP.x*.31-vP.z*.1-uTime*.09,q.y*2.6-uTime*.03+s))*.38; float top=1.-smoothstep(.12,.62,q.y+(.5-n)*1.5), k=top*smoothstep(0.,.13,q.y)*smoothstep(1.,.35,abs(q.x))*a; if(k<.004) discard;
      gl_FragColor=vec4(airColor(normalize(vP-cameraPosition))*(1.02+.22*n),k); }`, { order: 7 });
}

/** Crows. Some wheel, some sit it out on a yard with their wings shut. All of it on the GPU. */
export function crows(list: { x: number; y: number; z: number; /** radius of the circle; 0 sits */ r: number; s?: number }[]) {
  const P = [0, 0.02, 0.36, 0, 0.09, 0.12, 0, 0.06, -0.2, 0, 0.0, -0.5, 0.075, 0.02, 0.05, -0.075, 0.02, 0.05, 0, -0.07, 0.02, 0.06, 0.01, -0.5, -0.06, 0.01, -0.5], tri = [0, 4, 1, 0, 1, 5, 0, 6, 4, 0, 5, 6, 1, 4, 2, 1, 2, 5, 4, 6, 2, 5, 2, 6, 2, 7, 8]; // body and tail
  for (const s of [-1, 1]) { const b = P.length / 3; P.push(s * 0.05, 0.04, 0.16, s * 0.05, 0.04, -0.14, s * 0.34, 0.05, 0.2, s * 0.34, 0.03, -0.12, s * 0.74, 0.03, 0.04, s * 0.66, 0.02, -0.14); tri.push(b, b + 2, b + 1, b + 1, b + 2, b + 3, b + 2, b + 4, b + 3, b + 3, b + 4, b + 5); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(tri);
  return cards(list.length, { at: [4, (i) => [list[i].x, list[i].y, list[i].z, list[i].r]], k: [2, (i) => [i * 2.399, list[i].s ?? 1]] }, `
    attribute vec4 at; attribute vec2 k; varying vec3 vP;
    void main(){ float sit=step(at.w,.01), t=uTime*(3.6+fract(k.x)*1.2)/max(at.w,4.)*1.6+k.x*3., beat=smoothstep(-.25,.55,sin(uTime*.37+k.x*4.)), f=sin(uTime*(7.4+fract(k.x*7.))+k.x*9.)*mix(.16,1.,beat)+.14; vec3 p=position; float o=abs(p.x), wing=smoothstep(.06,.1,o);
      p.y+=(o*f*.85+max(0.,o-.34)*f*.5)*wing*(1.-sit); if(sit>.5){ p.x*=mix(1.,.16,wing); p.z-=wing*o*.55; p.y+=.03*wing; p=vec3(p.x*1.15,p.y*1.1+p.z*.42+.1,p.z*.88-p.y*.4); }
      float a=mix(t,k.x*3.,sit), roll=(1.-sit)*.35; p.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p.xy; vec3 f3=vec3(-sin(a),0.,cos(a)), x3=vec3(f3.z,0.,-f3.x); vec3 c=at.xyz+vec3(cos(a),0.,sin(a))*at.w; c.y+=(1.-sit)*sin(t*1.7+k.x)*1.4;
      vec4 w=modelMatrix*vec4(c+(x3*p.x+vec3(0.,p.y,0.)+f3*p.z)*k.y,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, `
    varying vec3 vP; void main(){ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); gl_FragColor=vec4(applyAir(sky(vec3(0.,1.,0.),7.)*(.035+.04*abs(n.y)),cameraPosition,vP),1.); }`, { geo: g, solid: true, order: 0, mirror: true });
}
