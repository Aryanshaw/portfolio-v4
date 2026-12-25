import * as THREE from "three";
import { blit, pass, rng } from "./shared";

/**
 * Spectral ocean (Tessendorf). Three wave bands are summed on the GPU by an inverse FFT each frame.
 * The largest waves are also summed on the CPU, from the same spectrum, so a hull rides the sea you see.
 */
const G = 9.81;
export const LENGTHS = [340, 57, 9.7];
const CUT = [0, (2 * Math.PI * 6) / 57, (2 * Math.PI * 6) / 9.7, 1e9];

type Mode = { kx: number; kz: number; w: number; re: number; im: number };

export class Waves {
  readonly n: number;
  disp: THREE.Texture[] = [];
  deriv: THREE.Texture[] = [];
  private modes: Mode[] = [];
  private spec: THREE.WebGLRenderTarget;
  private ping: THREE.WebGLRenderTarget;
  private out: THREE.WebGLRenderTarget[][] = [];
  private mSpec: THREE.RawShaderMaterial;
  private mFft: THREE.RawShaderMaterial;
  private mOut: THREE.RawShaderMaterial;
  private flip = 0;
  private last = 0;
  /** 0..1.6: how rough the sea is here. */
  sea = { value: 1 };

  constructor(private r: THREE.WebGLRenderer, n = 256, wind = 13, dir = 0.6) {
    this.n = n;
    const h0 = this.spectrum(n, wind, dir);
    const type = THREE.HalfFloatType; // plenty at this size, and half the memory traffic
    r.extensions.has("EXT_color_buffer_float");
    const mk = () => new THREE.WebGLRenderTarget(n * 3, n, { count: 2, type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.spec = mk();
    this.ping = mk();
    for (let c = 0; c < 3; c++) {
      this.out.push([0, 1].map(() => new THREE.WebGLRenderTarget(n, n, {
        count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 8,
      })));
    }
    this.mSpec = pass(`
      layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      uniform sampler2D h0; uniform float t; uniform vec3 L; const int N=${n};
      vec2 cm(vec2 x, vec2 y){ return vec2(x.x*y.x-x.y*y.y, x.x*y.y+x.y*y.x); }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy); int c=p.x/N; ivec2 q=ivec2(p.x-c*N,p.y);
        vec2 m=vec2(q.x<N/2?q.x:q.x-N, q.y<N/2?q.y:q.y-N);
        vec2 k=m*6.28318530718/L[c]; float kl=max(length(k),1e-5), ik=1./kl;
        float w=sqrt(${G}*kl)*t; vec4 s=texelFetch(h0,p,0); vec2 e=vec2(cos(w),sin(w));
        vec2 h=cm(s.xy,e)+cm(s.zw,vec2(e.x,-e.y)); vec2 ih=vec2(-h.y,h.x);
        vec2 dx=ih*k.x*ik, dy=h, dz=ih*k.y*ik, dxx=-h*k.x*k.x*ik, dyx=ih*k.x, dxz=-h*k.x*k.y*ik, dyz=ih*k.y, dzz=-h*k.y*k.y*ik;
        a=vec4(dx.x-dz.y,dx.y+dz.x, dy.x-dxz.y,dy.y+dxz.x);
        b=vec4(dyx.x-dyz.y,dyx.y+dyz.x, dxx.x-dzz.y,dxx.y+dzz.x);
      }`, { h0: { value: h0 }, t: { value: 0 }, L: { value: new THREE.Vector3(...LENGTHS) } });
    this.mFft = pass(`
      layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      uniform sampler2D s0, s1; uniform int sub; uniform bool horiz; const int N=${n};
      vec4 tw(vec2 w, vec4 v){ return vec4(w.x*v.x-w.y*v.y,w.x*v.y+w.y*v.x,w.x*v.z-w.y*v.w,w.x*v.w+w.y*v.z); }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy); int c=(p.x/N)*N; int i=horiz?p.x-c:p.y;
        int hs=sub/2; int e=(i/sub)*hs+(i%hs); int o=e+N/2;
        ivec2 pe=horiz?ivec2(c+e,p.y):ivec2(p.x,e), po=horiz?ivec2(c+o,p.y):ivec2(p.x,o);
        float g=6.28318530718*float(i)/float(sub); vec2 w=vec2(cos(g),sin(g));
        a=texelFetch(s0,pe,0)+tw(w,texelFetch(s0,po,0)); b=texelFetch(s1,pe,0)+tw(w,texelFetch(s1,po,0));
      }`, { s0: { value: null }, s1: { value: null }, sub: { value: 2 }, horiz: { value: true } });
    this.mOut = pass(`
      layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      uniform sampler2D s0, s1, prev; uniform int c; uniform float dt, sea; const int N=${n}; const float LA=1.12;
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy), q=ivec2(p.x+c*N,p.y);
        vec4 d=texelFetch(s0,q,0)*sea, g=texelFetch(s1,q,0)*sea; // dx dz dy dxz | dyx dyz dxx dzz
        float j=(1.+LA*g.z)*(1.+LA*g.w)-LA*LA*d.w*d.w;
        float f=texelFetch(prev,p,0).a; f=max(f*exp(-dt*(c==0?.22:.5)), smoothstep(.0,1.,(c==0?.62:.5)-j));
        a=vec4(LA*d.x,d.z,LA*d.y,f); b=vec4(g.xy,LA*g.zw);
      }`, { s0: { value: null }, s1: { value: null }, prev: { value: null }, c: { value: 0 }, dt: { value: 0 }, sea: this.sea });
    this.expose();
  }

  private spectrum(n: number, wind: number, dir: number) {
    const rand = rng(11);
    const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
    const data = new Float32Array(n * 3 * n * 4);
    const fetch = 4e5, wp = 22 * Math.pow((G * G) / (wind * fetch), 1 / 3), alpha = 0.076 * Math.pow((wind * wind) / (fetch * G), 0.22);
    const cands: (Mode & { a: number })[] = [];
    for (let c = 0; c < 3; c++) {
      const dk = (2 * Math.PI) / LENGTHS[c];
      const re = new Float32Array(n * n), im = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const kx = (x < n / 2 ? x : x - n) * dk, kz = (y < n / 2 ? y : y - n) * dk, k = Math.hypot(kx, kz);
        const g1 = gauss(), g2 = gauss();
        if (k < Math.max(CUT[c], 1e-4) || k >= CUT[c + 1]) continue;
        const w = Math.sqrt(G * k), sg = w <= wp ? 0.07 : 0.09;
        const pk = Math.exp(-((w - wp) ** 2) / (2 * sg * sg * wp * wp));
        let S = ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, pk);
        const th = Math.atan2(kz, kx) - dir, cs = Math.cos(th), spread = w < wp ? 7 : Math.max(0.9, 7 * Math.pow(w / wp, -1.9));
        // cos^2s lobe, a little energy going the other way keeps it from looking combed
        const norm = Math.sqrt(spread / Math.PI) * 0.62;
        S *= norm * Math.pow(Math.max(0, 0.5 + 0.5 * cs), spread) + 0.012;
        S *= Math.exp(-k * k * 0.00012);
        const amp = Math.sqrt((2 * S * (G / (2 * w)) * dk * dk) / k) * (c === 0 ? 0.27 : c === 1 ? 0.4 : 0.42);
        re[y * n + x] = g1 * amp; im[y * n + x] = g2 * amp;
        if (c === 0 && k < 0.42) cands.push({ kx, kz, w, re: g1 * amp, im: g2 * amp, a: Math.hypot(g1, g2) * amp });
      }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x, j = ((n - y) % n) * n + ((n - x) % n), o = (y * n * 3 + c * n + x) * 4;
        data[o] = re[i]; data[o + 1] = im[i]; data[o + 2] = re[j]; data[o + 3] = -im[j];
      }
    }
    this.modes = cands.sort((a, b) => b.a - a.a).slice(0, 90);
    const t = new THREE.DataTexture(data, n * 3, n, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }

  private expose() {
    this.disp = this.out.map((o) => o[this.flip].textures[0]);
    this.deriv = this.out.map((o) => o[this.flip].textures[1]);
  }

  update(t: number) {
    const { r, n } = this;
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    this.mSpec.uniforms.t.value = t;
    blit(r, this.mSpec, this.spec);
    let src = this.spec, dst = this.ping;
    for (const h of [true, false]) for (let s = 2; s <= n; s *= 2) {
      const u = this.mFft.uniforms;
      u.s0.value = src.textures[0]; u.s1.value = src.textures[1]; u.sub.value = s; u.horiz.value = h;
      blit(r, this.mFft, dst);
      [src, dst] = [dst, src];
    }
    const prev = this.flip;
    this.flip ^= 1;
    for (let c = 0; c < 3; c++) {
      const u = this.mOut.uniforms;
      u.s0.value = src.textures[0]; u.s1.value = src.textures[1]; u.c.value = c; u.dt.value = dt; u.prev.value = this.out[c][prev].textures[0];
      blit(r, this.mOut, this.out[c][this.flip]);
    }
    this.expose();
  }

  /** Height of the long swell at a point, in metres. */
  height(x: number, z: number, t = this.last) {
    let h = 0;
    for (const m of this.modes) { const p = m.kx * x + m.kz * z + m.w * t; h += 2 * (m.re * Math.cos(p) - m.im * Math.sin(p)); }
    return h * this.sea.value;
  }
}
