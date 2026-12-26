import * as THREE from "three";
import { THRU, U, rng, weather } from "../shared";
import { Flame } from "../lights";
import type { Land } from "../land";
import { isle, type IsleId } from "../layout";
import type { Spot } from "../kit";

export type V3 = [number, number, number];
/** A camera set-up in the island's own metres. */
export type Shot = { p: V3; l: V3; fov?: number; dof?: number; /** A wall fills the view: other islands needn't be drawn behind it. */ shut?: boolean; /** lifts the pin above the look point */ tag?: number; /** or puts it somewhere else altogether */ pin?: V3; /** the same thing from a phone held upright, where standing further back isn't enough */ tall?: { p: V3; l: V3; fov?: number; dof?: number } };
export type Isle = { id: IsleId; group: THREE.Group; arrive: Shot; items: Shot[]; moor: { x: number; z: number; heading: number }; update?: (t: number, dt: number, item: number, cam?: THREE.Vector3) => void; /** 1 beside the island, 0 far away. Set by the world. */ near?: number; /** Nothing of the other islands shows from here, so none is drawn while you visit, not even between two shots. */ alone?: boolean; /** No flashes, for people who asked for less motion. */ still?: boolean };

export class Site {
  group = new THREE.Group();
  rnd: () => number;
  constructor(readonly id: IsleId, readonly land: Land, seed = 1) { const i = isle(id); this.group.position.set(i.x, 0, i.z); this.rnd = rng(seed); }
  y(x: number, z: number) { return this.land.at(this.id, x, z); }
  /** A thing standing on the ground at x,z. */
  on(x: number, z: number, o: Partial<Spot> & { sink?: number } = {}): Spot { return { ...o, x, z, y: this.y(x, z) - (o.sink ?? 0) + (o.y ?? 0) }; }
  /** Random spots that satisfy a rule, spaced out from each other. */
  scatter(n: number, box: [number, number, number, number], ok: (x: number, z: number, h: number, s: number) => boolean, s: [number, number], gap = 0, sink = 0.05, tilt = 0): Spot[] {
    const out: Spot[] = [];
    for (let k = 0; k < n * 30 && out.length < n; k++) {
      const x = box[0] + this.rnd() * (box[2] - box[0]), z = box[1] + this.rnd() * (box[3] - box[1]), h = this.y(x, z);
      if (h < -8 || !ok(x, z, h, this.land.slope(this.id, x, z))) continue;
      if (gap && out.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < gap * gap)) continue;
      const sc = s[0] + (s[1] - s[0]) * this.rnd() ** 1.6;
      out.push({ x, z, y: h - sink * sc, ry: this.rnd() * 6.283, s: sc, rx: (this.rnd() - 0.5) * tilt, rz: (this.rnd() - 0.5) * tilt });
    }
    return out;
  }
}

/** Sailcloth hung from its top or its hoist edge: woven, stained, frayed, moving, and lit through. */
export function cloth(map: THREE.Texture, w: number, h: number, o: { hoist?: boolean; wind?: number; tatter?: number; seed?: number; tint?: number } = {}) {
  const g = new THREE.PlaneGeometry(w, h, 44, 30), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide, alphaTest: 0.5, color: o.tint ?? 0xffffff });
  const hoist = o.hoist ? 1 : 0, wind = (o.wind ?? 1).toFixed(3), sd = (o.seed ?? 1).toFixed(1), tat = (o.tatter ?? 0.5).toFixed(3);
  const wave = `
    vec3 wv(vec2 q){ float t=uTime*1.15+${sd}*3.7; float k=${hoist ? "q.x" : "(1.-q.y)"}; float a=k*${wind};
      float z=(sin(q.x*7.+q.y*1.5-t*3.6)*.10+sin(q.x*13.-q.y*4.-t*5.3)*.035)*a*${(hoist ? w * 0.55 : 1.1).toFixed(2)}+${hoist ? "0." : `sin(q.x*3.1416)*sin(q.y*2.6+.3)*${(w * 0.07).toFixed(3)}*(1.+.25*sin(t*.8))`};
      float y=${hoist ? `-k*k*${(h * 0.16).toFixed(3)}+sin(t*2.+q.x*5.)*.05*a` : "0."}; return vec3(0.,y,z); }`;
  weather(mat, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime; varying vec2 vQ; ${wave}`)
      .replace("#include <beginnormal_vertex>", `vec2 q0=uv; vec3 w0=wv(q0),wx=wv(q0+vec2(.02,0.)),wy=wv(q0+vec2(0.,.02)); vec3 objectNormal=normalize(cross(vec3(${(w * 0.02).toFixed(4)},0.,0.)+wx-w0,vec3(0.,${(h * 0.02).toFixed(4)},0.)+wy-w0));
        #ifdef USE_TANGENT
        vec3 objectTangent=vec3(tangent.xyz);
        #endif`)
      .replace("#include <begin_vertex>", "vec3 transformed=position+w0; vQ=uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vQ;")
      .replace("#include <map_fragment>", `
        { vec2 sz=vec2(${w.toFixed(2)},${h.toFixed(2)}); vec2 m=vQ*sz; vec2 sd=vec2(${sd}*7.3,${sd}*3.1);
          vec4 tx=texture2D(map,vQ); float st=fbm(m*.55+sd), fi=fbm(m*3.+sd);
          float edge=min(min(m.x,sz.x-m.x),min(m.y,sz.y-m.y)); float free_=${hoist ? "min(min(m.y,sz.y-m.y),sz.x-m.x)" : "min(m.y,min(m.x,sz.x-m.x))"};
          float al=1.; al*=step((fbm(m*1.7+sd)-.38)*${tat}*2.2+(vn(m*14.)-.5)*.10,free_); al*=1.-step(.715+(1.-${tat})*.2,fbm(m*.9+sd*2.))*step(.3,edge);
          float weave=.93+.07*sin(m.x*190.)*sin(m.y*190.); float seam=1.-.22*smoothstep(.03,.0,abs(fract(m.x/1.25)-.5)*1.25);
          vec3 c=tx.rgb*weave*seam*(.62+.62*st); c=mix(c,c*vec3(.62,.5,.36),smoothstep(.5,.85,fi)*.55); c*=1.-.35*smoothstep(.5,.0,edge);
          diffuseColor.rgb*=c; diffuseColor.a=al*tx.a; }`)
      .replace("#include <opaque_fragment>", `{ ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); outgoingLight+=diffuseColor.rgb*vec3(1.08,1.,.86)*uSunCol*thru*max(0.,-dot(nv,uSunDir))*.24; }\n#include <opaque_fragment>`);
  }, `cloth${w}x${h}${hoist}${wind}${sd}${tat}`);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true; m.layers.enable(1);
  m.customDepthMaterial = undefined;
  return m;
}

/** A picture, or nothing if it can't be had: no island waits on a missing file. */
export const photo = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/** next/font renames families, so ask the page. */
export const flagFont = () => getComputedStyle(document.documentElement).getPropertyValue("--font-flag") || "serif";

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const glowTex = () => canvasTexture(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 24; i++) { const r = i / 24; g.addColorStop(r, `rgba(255,255,255,${(0.92 * Math.exp(-r * r * 60) + 0.2 * Math.pow(1 - r, 3.4)).toFixed(4)})`); } c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
let gt: THREE.Texture | undefined;
/** The halo air gives a flame. Always paired with a real light. */
export function halo(color: number, size: number, power = 1) {
  gt ??= glowTex();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: new THREE.Color(color).multiplyScalar(power), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size); s.renderOrder = 8;
  return s;
}
const wick = () => canvasTexture(32, 64, (c) => { for (let i = 0; i < 40; i++) { const k = i / 39, w = 13 * Math.sin(Math.PI * Math.pow(k, 0.55)) + 0.5, g = c.createRadialGradient(16, 58 - k * 52, 0, 16, 58 - k * 52, w); g.addColorStop(0, `rgba(255,${235 - 70 * k},${170 - 110 * k},.5)`); g.addColorStop(1, "rgba(255,120,20,0)"); c.fillStyle = g; c.fillRect(0, 0, 32, 64); } });
let ft: THREE.Texture | undefined;
export function lamp(color: number, intensity: number, dist: number, size = 1.6) {
  const g = new THREE.Group(), l = new Flame(color, intensity, dist), h = halo(color, size * 1.5, 0.85), f = new THREE.Sprite(new THREE.SpriteMaterial({ map: (ft ??= wick()), color: new THREE.Color(1, 0.86, 0.62).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  f.scale.set(0.055 * size, 0.13 * size, 1); f.renderOrder = 9; h.layers.enable(1); g.add(l, h, f);
  const f2 = f; g.userData.flicker = (t: number, k = 1) => { const f = 0.96 + 0.04 * Math.sin(t * 4.1 + l.id) * Math.sin(t * 2.3 + l.id * 2); // breathes, never blinks
    l.intensity = intensity * f * k; h.material.opacity = f * k; f2.scale.y = 0.13 * size * (0.9 + 0.16 * Math.sin(t * 7.3 + l.id) * Math.sin(t * 4.1 + l.id * 3)); f2.material.opacity = Math.min(1, k); };
  return g;
}
export { U };
