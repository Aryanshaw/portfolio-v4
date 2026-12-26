import * as THREE from "three";
import { blit, clamp, lerp, pass, rng, smooth } from "./shared";

/**
 * Spectral ocean (Tessendorf). Three wave bands are summed on the GPU by an inverse FFT each frame.
 * The CPU sums the two longer bands again, from the same spectrum, on a coarse grid. So a hull rides the sea you see.
 */
const G = 9.81;
export const LENGTHS = [410, 61, 9.1];
const CUT = [0, (2 * Math.PI * 6) / LENGTHS[1], (2 * Math.PI * 6) / LENGTHS[2], 1e9];
/** Where the wind blows to, and so where the waves run. */
const DIR = 0.6; export const WIND = [-Math.cos(DIR), -Math.sin(DIR)];
/** How hard each band runs, from one number for the weather. Rough water grows in its long waves first; a calm keeps its ripples. */
export const gains = (s: number) => [s < 1 ? Math.pow(s, 1.45) : 1 + (s - 1) * 1.75, s < 1 ? Math.pow(s, 0.95) * smooth(s, 0, 0.3) : 1 + (s - 1) * 0.8, 0.7 * Math.pow(s, 0.6) * smooth(s, 0.02, 0.3)];
/** Sideways pull towards the crests. As much as each sea takes before a crest folds through itself. */
const chop = (s: number) => 1.42 / Math.max(1, 1 + (s - 1) * 0.75);
/** How many deviations from flat a crest must pinch before it breaks. Below a fresh breeze nothing does. */
const breaks = (s: number) => 1.35 + 3.1 * Math.max(0, 1 - s) - 0.45 * Math.max(0, s - 1);
/** The CPU's grids: cells a side, and the shortest wave kept, in cycles across the band's tile. */
const COARSE = [[128, 41], [64, 22]];

type Grid = { n: number; L: number; m: number; at: Int32Array; k: Float64Array; y: Float64Array; x: Float64Array; z: Float64Array; o: Float64Array; /** What a gale adds to each wave, and to the one that runs against it. */ b: Float64Array; rows: number[] };

export class Waves {
  readonly n: number;
  disp: THREE.Texture[] = [];
  /** The same, a frame ago. */
  before: THREE.Texture[] = [];
  deriv: THREE.Texture[] = [];
  private grids: Grid[] = [];
  /** Slope variance of each band made by waves shorter than twice a given footprint: 64 steps of log2(metres) from -7 to 9. */
  lost!: THREE.DataTexture;
  /** Variance of height and of slope for each band at gain 1. */
  stat = [0, 1, 2].map(() => ({ h: 0, s: 0 }));
  /** The same for what a full gale brings: its share in step with the waves already there, and its own. */
  private more = { h1: 0, h2: 0, s1: 0, s2: 0 }; private big!: THREE.DataTexture; private boost!: Float32Array;
  /** 0 to 1: how much of the long, heavy sea of a cyclone runs under the wind waves. */
  gale = { value: 0 };
  /** The gale's part against the wind sea's own gain, so that neither scales the other. */
  private get lift() { return this.gale.value / gains(this.sea.value)[0]; }
  /** Variance of height and of slope in the longest band as it runs now, before its gain. */
  get swell() { const e = this.lift, m = this.more, a = this.stat[0]; return { h: a.h + 2 * e * m.h1 + e * e * m.h2, s: a.s + 2 * e * m.s1 + e * e * m.s2 }; }
  /** Single great waves, running out in rings from wherever something fell or stepped. */
  throws: { x: number; z: number; r: number; h: number; t: number; /** The sea has been blown open here, and `r` and `h` don't apply. */ blast?: boolean }[] = [];
  /** Middle, how far out the crest is now, and how high; now and a frame ago. A blast says how old it is instead, as a number below nothing. */
  ring = { value: Array.from({ length: RINGS }, () => new THREE.Vector4()) }; ringWas = { value: Array.from({ length: RINGS }, () => new THREE.Vector4()) };
  /** Ground under the sea, so waves die on a beach for the CPU too. */
  ground: (x: number, z: number) => number = () => -60;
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

  constructor(private r: THREE.WebGLRenderer, n = 256) {
    this.n = n;
    const h0 = this.spectrum(n);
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
      uniform sampler2D h0,big; uniform float t,gale; uniform vec3 L; const int N=${n};
      vec2 cm(vec2 x, vec2 y){ return vec2(x.x*y.x-x.y*y.y, x.x*y.y+x.y*y.x); }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy); int c=p.x/N; ivec2 q=ivec2(p.x-c*N,p.y);
        vec2 m=vec2(q.x<N/2?q.x:q.x-N, q.y<N/2?q.y:q.y-N);
        vec2 k=m*6.28318530718/L[c]; float kl=max(length(k),1e-5), ik=1./kl;
        float w=sqrt(${G}*kl)*t; vec4 s=texelFetch(h0,p,0); if(c==0&&gale>0.) s*=1.+gale*texelFetch(big,q,0).rrgg; vec2 e=vec2(cos(w),sin(w));
        vec2 h=cm(s.xy,e)+cm(s.zw,vec2(e.x,-e.y)); vec2 ih=vec2(-h.y,h.x);
        vec2 dx=ih*k.x*ik, dy=h, dz=ih*k.y*ik, dxx=-h*k.x*k.x*ik, dyx=ih*k.x, dxz=-h*k.x*k.y*ik, dyz=ih*k.y, dzz=-h*k.y*k.y*ik;
        a=vec4(dx.x-dz.y,dx.y+dz.x, dy.x-dxz.y,dy.y+dxz.x);
        b=vec4(dyx.x-dyz.y,dyx.y+dyz.x, dxx.x-dzz.y,dxx.y+dzz.x);
      }`, { h0: { value: h0 }, big: { value: this.big }, gale: { value: 0 }, t: { value: 0 }, L: { value: new THREE.Vector3(...LENGTHS) } });
    this.mFft = pass(`
      layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      uniform sampler2D s0, s1; uniform int sub; uniform bool horiz, two; const int N=${n};
      vec4 tw(vec2 w, vec4 v){ return vec4(w.x*v.x-w.y*v.y,w.x*v.y+w.y*v.x,w.x*v.z-w.y*v.w,w.x*v.w+w.y*v.z); }
      // one butterfly reads two places; two in a row read four, and save a whole trip through memory
      ivec2 at(ivec2 p,int c,int i){ return horiz?ivec2(c+i,p.y):ivec2(p.x,i); }
      void half_(ivec2 p,int c,int i,int sub,out vec4 a,out vec4 b){ int hs=sub/2, e=(i/sub)*hs+(i%hs); ivec2 pe=at(p,c,e), po=at(p,c,e+N/2); float g=6.28318530718*float(i%sub)/float(sub); vec2 w=vec2(cos(g),sin(g)); a=texelFetch(s0,pe,0)+tw(w,texelFetch(s0,po,0)); b=texelFetch(s1,pe,0)+tw(w,texelFetch(s1,po,0)); }
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy); int c=(p.x/N)*N, i=horiz?p.x-c:p.y;
        if(!two){ half_(p,c,i,sub,a,b); return; }
        int S=sub*2, e=(i/S)*sub+(i%sub); float g=6.28318530718*float(i%S)/float(S); vec2 w=vec2(cos(g),sin(g)); vec4 a0,b0,a1,b1; half_(p,c,e,sub,a0,b0); half_(p,c,e+N/2,sub,a1,b1); a=a0+tw(w,a1); b=b0+tw(w,b1);
      }`, { s0: { value: null }, s1: { value: null }, sub: { value: 2 }, horiz: { value: true }, two: { value: true } });
    this.mOut = pass(`
      layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      uniform sampler2D s0, s1, prev; uniform int c; uniform float dt, sea, LA, cut, wide, gale; uniform vec2 drift; const int N=${n};
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy), q=ivec2(p.x+c*N,p.y);
        vec4 d=texelFetch(s0,q,0)*sea, g=texelFetch(s1,q,0)*sea; // dx dz dy dxz | dyx dyz dxx dzz
        float j=(1.+LA*g.z)*(1.+LA*g.w)-LA*LA*d.w*d.w, born=smoothstep(cut,cut-wide,j);
        // what broke a moment ago slides down the wind, spreads and thins
        vec2 u=(vec2(p)+.5)/float(N)-drift, e=vec2(1./float(N),0.); float f=textureLod(prev,u,0.).a, r=.25*(textureLod(prev,u+e,0.).a+textureLod(prev,u-e,0.).a+textureLod(prev,u+e.yx,0.).a+textureLod(prev,u-e.yx,0.).a);
        f=mix(f,r,min(1.,dt*1.6))*exp(-dt*(c==0?mix(.2,.11,gale):.55)); f=max(f-dt*.012,born);
        a=vec4(LA*d.x,d.z,LA*d.y,f); b=vec4(g.xy,LA*g.zw);
      }`, { s0: { value: null }, s1: { value: null }, prev: { value: null }, c: { value: 0 }, dt: { value: 0 }, sea: { value: 1 }, LA: { value: 1 }, cut: { value: 0 }, gale: { value: 0 }, wide: { value: 0.1 }, drift: { value: new THREE.Vector2() } });
    this.expose();
  }

  private spectrum(n: number) {
    const rand = rng(11);
    const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-9))) * Math.cos(2 * Math.PI * rand());
    const data = new Float32Array(n * 3 * n * 4);
    // two seas at once: what this wind has raised, and an older swell from further round
    const sys = [{ wp: 1.12, a: 0.021, dir: DIR, p: 3.3, s: 9 }, { wp: 0.76, a: 0.0011, dir: DIR - 0.62, p: 5, s: 26 }];
    // a cyclone's own sea: hills of it, 150 m from crest to crest and ten seconds apart, about as steep as water can stand
    const cyclone = (k: number, th: number) => { const w = Math.sqrt(G * k), wp = 0.64, sg = w <= wp ? 0.07 : 0.09, S = ((0.027 * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, Math.exp(-((w - wp) ** 2) / (2 * sg * sg * wp * wp))) * (1 - smooth(w, 0.95, 1.3)), e = 9; return (S * (0.5 * Math.sqrt(e / Math.PI) * Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos(th - DIR - 0.12)), e)) * G) / (2 * w) / k; };
    const density = (k: number, th: number) => {
      const w = Math.sqrt(G * k); let P = 0;
      for (const o of sys) {
        const sg = w <= o.wp ? 0.07 : 0.09, S = ((o.a * G * G) / w ** 5) * Math.exp(-1.25 * (o.wp / w) ** 4) * Math.pow(o.p, Math.exp(-((w - o.wp) ** 2) / (2 * sg * sg * o.wp * o.wp)));
        const e = w < o.wp ? o.s : Math.max(1.1, o.s * Math.pow(w / o.wp, -1.7)); // short waves run more ways at once
        P += S * (o === sys[1] && w > 1.6 ? 0 : 1) * (0.5 * Math.sqrt(e / Math.PI) * Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos(th - o.dir)), e) + 0.004);
      }
      return (P * G) / (2 * w) / k * Math.exp(-k * k * 0.00006);
    };
    const extra = new Float32Array(n * n), both = new Float32Array(n * n * 2); this.boost = extra;
    const steps = 64, lost = new Float32Array(steps * 4), bins = [0, 1, 2].map(() => new Float64Array(steps));
    for (let c = 0; c < 3; c++) {
      const dk = (2 * Math.PI) / LENGTHS[c], re = new Float32Array(n * n), im = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const kx = (x < n / 2 ? x : x - n) * dk, kz = (y < n / 2 ? y : y - n) * dk, k = Math.hypot(kx, kz), g1 = gauss(), g2 = gauss();
        if (k < Math.max(CUT[c], 1e-4) || k >= CUT[c + 1]) continue;
        const P = density(k, Math.atan2(kz, kx)) * dk * dk, amp = 0.5 * Math.sqrt(P);
        re[y * n + x] = g1 * amp; im[y * n + x] = g2 * amp;
        this.stat[c].h += P; this.stat[c].s += P * k * k;
        if (c === 0) { const B = Math.min(2e3, Math.sqrt((cyclone(k, Math.atan2(kz, kx)) * dk * dk) / P)), m = this.more; extra[y * n + x] = B; m.h1 += P * B; m.h2 += P * B * B; m.s1 += P * B * k * k; m.s2 += P * B * B * k * k; }
        bins[c][clamp(Math.floor(((Math.log2(Math.PI / k) + 7) / 16) * steps), 0, steps - 1)] += P * k * k;
      }
      for (let i = 0, sum = 0; i < steps; i++) { sum += bins[c][i]; lost[i * 4 + c] = sum; }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x, j = ((n - y) % n) * n + ((n - x) % n), o = (y * n * 3 + c * n + x) * 4;
        data[o] = re[i]; data[o + 1] = im[i]; data[o + 2] = re[j]; data[o + 3] = -im[j];
      }
      if (c === 0) { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; both[i * 2] = extra[i]; both[i * 2 + 1] = extra[((n - y) % n) * n + ((n - x) % n)]; } this.big = new THREE.DataTexture(both, n, n, THREE.RGFormat, THREE.FloatType); this.big.needsUpdate = true; }
      if (c < 2) this.grids.push(this.grid(c, n, dk, re, im));
    }
    for (let i = 0; i < steps; i++) { const j = Math.min(steps - 1, i + Math.log2(3.7) * 4), a = Math.floor(j), b = Math.min(steps - 1, a + 1); lost[i * 4 + 3] = lerp(lost[a * 4 + 2], lost[b * 4 + 2], j - a); } // the shortest band again, drawn 3.7 times finer
    this.lost = new THREE.DataTexture(Uint16Array.from(lost, THREE.DataUtils.toHalfFloat), steps, 1, THREE.RGBAFormat, THREE.HalfFloatType); this.lost.minFilter = this.lost.magFilter = THREE.LinearFilter; this.lost.needsUpdate = true;
    const t = new THREE.DataTexture(data, n * 3, n, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }

  /** Picks the waves a coarse grid can carry. */
  private grid(c: number, n: number, dk: number, re: Float32Array, im: Float32Array): Grid {
    const [m, top] = COARSE[c], at: number[] = [], k: number[] = [], b: number[] = [], rows = new Set<number>(), half = Math.min(top, n / 2 - 1);
    for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) {
      const q = Math.hypot(i, j); if (!q || q > top) continue;
      const a = ((j + n) % n) * n + ((i + n) % n), z = ((n - j) % n) * n + ((n - i) % n); if (!re[a] && !im[a] && !re[z] && !im[z]) continue;
      rows.add((j + m) % m); at.push(((j + m) % m) * m + ((i + m) % m)); k.push(i / q, j / q, Math.sqrt(G * q * dk), re[a], im[a], re[z], -im[z]); b.push(c ? 0 : this.boost[a], c ? 0 : this.boost[z]);
    }
    const f = () => new Float64Array(m * m);
    return { n: m, L: LENGTHS[c], m: at.length, at: Int32Array.from(at), k: Float64Array.from(k), y: f(), x: f(), z: f(), o: f(), b: Float64Array.from(b), rows: [...rows] };
  }

  private expose() {
    this.disp = this.out.map((o) => o[this.flip].textures[0]);
    this.before = this.out.map((o) => o[this.flip ^ 1].textures[0]);
    this.deriv = this.out.map((o) => o[this.flip].textures[1]);
  }

  update(t: number) {
    const { r, n } = this;
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    this.mSpec.uniforms.t.value = t; this.mSpec.uniforms.gale.value = this.lift; this.rings(t);
    blit(r, this.mSpec, this.spec);
    let src = this.spec, dst = this.ping;
    for (const h of [true, false]) for (let s = 2; s <= n;) {
      const u = this.mFft.uniforms, two = s * 2 <= n; u.two.value = two;
      u.s0.value = src.textures[0]; u.s1.value = src.textures[1]; u.sub.value = s; u.horiz.value = h;
      blit(r, this.mFft, dst);
      [src, dst] = [dst, src]; s *= two ? 4 : 2;
    }
    const prev = this.flip;
    this.flip ^= 1;
    const sea = this.sea.value, g = gains(sea), LA = chop(sea), z = breaks(sea) * (1 - 0.22 * this.gale.value); this.mOut.uniforms.gale.value = this.gale.value;
    for (let c = 0; c < 3; c++) {
      const u = this.mOut.uniforms, dev = LA * g[c] * Math.sqrt(c ? this.stat[c].s : this.swell.s), v = (0.35 * dt) / LENGTHS[c];
      u.sea.value = g[c]; u.LA.value = LA; u.cut.value = 1 - z * dev; u.wide.value = Math.max(1e-4, dev * 0.8); u.drift.value.set(WIND[0] * v, WIND[1] * v);
      u.s0.value = src.textures[0]; u.s1.value = src.textures[1]; u.c.value = c; u.dt.value = dt; u.prev.value = this.out[c][prev].textures[0];
      blit(r, this.mOut, this.out[c][this.flip]);
    }
    this.expose();
  }

  // ---- the same sea again, for the CPU

  /** Something afloat fills the picture: solve the sea for it every frame, not every other one. */
  close = false;
  private rings(t: number) {
    const now = this.ring.value, was = this.ringWas.value; now.forEach((v, i) => was[i].copy(v)); let n = 0;
    for (let i = this.throws.length - 1; i >= 0 && n < RINGS; i--) { const q = this.throws[i], a = t - q.t, R = a * 17; if (q.blast) { if (a > 0.05 && a < 34) now[n++].set(q.x, q.z, -a, smooth(34 - a, 0, 8)); continue; } if (a < 0 || R > q.r || q.h <= 0) continue; const k = 1 - R / q.r; now[n++].set(q.x, q.z, R, q.h * smooth(a, 0, 0.9) * k * (0.4 + 0.6 * k)); }
    for (; n < RINGS; n++) now[n].w = 0;
  }
  private heave(x: number, z: number) { let y = 0; for (const s of this.ring.value) { if (s.w <= 0) break; if (s.z < 0) { y += s.w * blown(Math.hypot(x - s.x, z - s.y), -s.z); continue; } const q = (Math.hypot(x - s.x, z - s.y) - s.z) / 15; y += s.w * (Math.exp(-q * q) - 0.34 * Math.exp(-(q + 1.7) * (q + 1.7))); } return y; }
  private cpuAt = NaN; private cpuSea = NaN; private cpuGale = 0;
  private solve(t: number) {
    const sea = this.sea.value, late = t - this.cpuAt; if (late >= 0 && late < (this.close ? 1e-6 : 0.026) && Math.abs(sea - this.cpuSea) < 0.02 && Math.abs(this.gale.value - this.cpuGale) < 0.02) return; this.cpuAt = t; this.cpuSea = sea; this.cpuGale = this.gale.value;
    const gain = gains(sea), LA = chop(sea), E = this.lift;
    this.grids.forEach((q, c) => {
      const { n, at, k, b, y, x, z, o } = q, s = gain[c], l = LA * s; y.fill(0); x.fill(0); z.fill(0); o.fill(0);
      for (let i = 0, j = 0; i < q.m; i++, j += 7) {
        const p = k[j + 2] * t, C = Math.cos(p), S = Math.sin(p), u = 1 + E * b[i * 2], v = 1 + E * b[i * 2 + 1], r0 = k[j + 3] * u, i0 = k[j + 4] * u, r1 = k[j + 5] * v, i1 = k[j + 6] * v, hr = (r0 + r1) * C - (i0 - i1) * S, hi = (r0 - r1) * S + (i0 + i1) * C, a = at[i];
        // height is the real part and the pull along x the imaginary part of one transform: both are real fields
        y[a] = hr * s - hr * k[j] * l; x[a] = hi * s - hi * k[j] * l; z[a] = -hi * k[j + 1] * l; o[a] = hr * k[j + 1] * l;
      }
      fft2(y, x, n, q.rows); fft2(z, o, n, q.rows);
    });
  }
  private D = [0, 0, 0];
  /** How far the water that rests at a point has been carried: x, up, z. */
  private carry(px: number, pz: number) {
    const D = this.D; D[0] = D[1] = D[2] = 0; const d = clamp((-this.ground(px, pz) - 0.6) / 8.4, 0, 1), sh = d * d * (3 - 2 * d);
    for (let c = 0; c < 2; c++) {
      const q = this.grids[c], n = q.n, m = n - 1, u = (px / q.L) * n, v = (pz / q.L) * n, iu = Math.floor(u), iv = Math.floor(v), f = u - iu, g = v - iv, k = SHOAL[c] + (1 - SHOAL[c]) * sh;
      cubic(f, WX); cubic(g, WZ);
      for (let j = 0; j < 4; j++) for (let i = 0, r = ((iv + j - 1) & m) * n; i < 4; i++) { const a = r + ((iu + i - 1) & m), w = WX[i] * WZ[j] * k; D[0] += q.x[a] * w; D[1] += q.y[a] * w; D[2] += q.z[a] * w; }
    }
    return D;
  }
  /** Height of the drawn surface over a point of the world, in metres. The crests lean, so it first finds which water has ended up there. */
  height(x: number, z: number, t = this.cpuAt) {
    this.solve(Number.isNaN(t) ? this.last : t);
    let a = x, b = z, D = this.D;
    for (let i = 0; i < 6; i++) { D = this.carry(a, b); const ex = x - a - D[0], ez = z - b - D[2]; a += ex; b += ez; if (ex * ex + ez * ez < 1e-5) break; }
    return this.carry(a, b)[1] + this.heave(a, b);
  }
}

const RINGS = 4;
/** A blast: how wide a hole it makes, how much its waves carry, and how much faster than life they run. */
const HOLE = 42, POWER = 150, HASTE = 2.3;
const blown = (r: number, t: number) => { const T = t * HASTE, R = Math.max(r, 8), q = (2.4525 * T * T * HOLE) / (R * R), y = POWER * (HOLE / (R + 20)) * q * q * Math.exp(-1.35 * q) * Math.cos((2.4525 * T * T) / R + 2.6); return 22 * Math.tanh(y / 22) * smooth(t, 0, 1.2) + Math.exp((-r * r) / (HOLE * HOLE)) * (-17 * Math.exp(-t * 0.42) * Math.cos(t * 1.25) * smooth(t, 0, 0.35)); };
/** The height of those single waves over a resting point, for every shader that draws or follows the water. `heave` in here is the same sum. */
export const RING = `
  // The sea after it has been blown open. Waves on deep water sort themselves by length, the long ones running ahead: at a distance r and a time T after a splash you meet the wave whose own speed
  // would have brought it there, k = gT^2/4r^2 (Cauchy and Poisson, 1815). The hole was ${HOLE} m across, so waves of about that size carry the most. The clock runs ${HASTE} times too fast, or nobody would wait for it.
  float blown(float r,float t){ float T=t*${HASTE.toFixed(1)}, R=max(r,8.), q=2.4525*T*T*${HOLE.toFixed(1)}/(R*R), y=${POWER.toFixed(1)}*(${HOLE.toFixed(1)}/(R+20.))*q*q*exp(-1.35*q)*cos(2.4525*T*T/R+2.6); y=22.*tanh(y/22.)*smoothstep(0.,1.2,t); return y+exp(-r*r/${(HOLE * HOLE).toFixed(1)})*(-17.*exp(-t*.42)*cos(t*1.25)*smoothstep(0.,.35,t)); }
  float ringH(vec4 s[${RINGS}],vec2 x){ float y=0.; for(int i=0;i<${RINGS};i++){ if(s[i].w<=0.) break; if(s[i].z<0.){ y+=s[i].w*blown(length(x-s[i].xy),-s[i].z); continue; } float q=(length(x-s[i].xy)-s[i].z)/15.; y+=s[i].w*(exp(-q*q)-.34*exp(-(q+1.7)*(q+1.7))); } return y; }`;
/** What is left of each band's height at the water's edge. The vertex shader reads the same numbers. */
export const SHOAL = [0.14, 0.42];
const WX = [0, 0, 0, 0], WZ = [0, 0, 0, 0];
const cubic = (f: number, w: number[]) => { w[0] = 0.5 * f * (-1 + f * (2 - f)); w[1] = 1 + 0.5 * f * f * (3 * f - 5); w[2] = 0.5 * f * (1 + f * (4 - 3 * f)); w[3] = 0.5 * f * f * (f - 1); };

const TW = new Map<number, { c: Float64Array; s: Float64Array; r: Int32Array }>();
/** In-place inverse FFT of a square. Only the rows that hold anything are swept the first way. */
function fft2(re: Float64Array, im: Float64Array, n: number, rows: number[]) {
  let T = TW.get(n);
  if (!T) { const b = Math.log2(n), r = new Int32Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let j = 0; j < b; j++) v |= ((i >> j) & 1) << (b - 1 - j); r[i] = v; } T = { c: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / n)), s: Float64Array.from({ length: n / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / n)), r }; TW.set(n, T); }
  const { c, s, r } = T;
  const swap = (a: number, b: number) => { const x = re[a], y = im[a]; re[a] = re[b]; im[a] = im[b]; re[b] = x; im[b] = y; };
  for (const row of rows) {
    const o = row * n; for (let i = 0; i < n; i++) if (r[i] > i) swap(o + i, o + r[i]);
    for (let h = 1; h < n; h *= 2) for (let j = 0, w = 0, q = n / (2 * h); j < h; j++, w += q) { const C = c[w], S = s[w]; for (let a = o + j, e = o + n; a < e; a += 2 * h) { const b = a + h, u = re[b], v = im[b], x = u * C - v * S, y = u * S + v * C; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  }
  // the other way, whole rows at a time: the memory is read in the order it lies
  for (let i = 0; i < n; i++) if (r[i] > i) for (let x = 0; x < n; x++) swap(i * n + x, r[i] * n + x);
  for (let h = 1; h < n; h *= 2) for (let j = 0, w = 0, q = n / (2 * h); j < h; j++, w += q) { const C = c[w], S = s[w]; for (let i = j; i < n; i += 2 * h) for (let a = i * n, b = a + h * n, e = a + n; a < e; a++, b++) { const u = re[b], v = im[b], x = u * C - v * S, y = u * S + v * C; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}
