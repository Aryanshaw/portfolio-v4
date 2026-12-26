import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { model } from "./assets";
import { canvasTexture, cloth, halo } from "./isles/common";
import { drake } from "./drake";
import { Folk } from "./folk";
import { Break, Burst, DROPS, FIRE, SCARS, SMOKE, VAPOUR, WOUND, type Aim } from "./burst";
import { BURST, DRAW, Giant, LOOSE } from "./giant";
import { Hunt, LET } from "./hunt";
import { Blast } from "./blast";
import { Kraken } from "./kraken";
import { Raiders } from "./raiders";
import { isle } from "./layout";
import { Serpent } from "./serpent";
import { Spray } from "./spray";
import { Squall, omen } from "./squall";
import { FOG, NOISE, SKY, THRU, U, clamp, damp, rng, smooth, weather } from "./shared";
import type { Ship } from "./ship";
import type { Waves } from "./waves";

export type Sight = "serpent" | "spines" | "drake" | "sky" | "ball" | "dutchman" | "spout" | "mermaid";
export const SIGHTS: Sight[] = ["serpent", "spines", "drake", "sky", "ball", "dutchman", "spout", "mermaid"];
type V = THREE.Vector3; const V3 = THREE.Vector3;
const mat = (c: number, r: number, o: THREE.MeshStandardMaterialParameters = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o }); m.userData.rim = 0.4; return weather(m); };
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, into: THREE.Object3D, p?: [number, number, number], r?: [number, number, number]) => { const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = o.receiveShadow = true; o.layers.enable(1); o.frustumCulled = false; into.add(o); return o; };

/**
 * Where the story of the storm stands. She sails in and it gathers; arms come up round her; black sails close in from astern; something as tall as a hill stands up in the lightning;
 * she runs; and she breaks out of the wall of it into quiet light. The sea, the camera and the score all take their cue from this.
 */
export type Act = "none" | "gathering" | "kraken" | "raiders" | "giant" | "escape" | "clear";
/** Everything out here that isn't an island. */
export class Wild {
  root = new THREE.Group();
  seen = new Set<Sight>(); onSight?: (s: Sight) => void;
  /** Places where something beats the water white, for the sea to draw: x, z, radius, strength. */
  stir = Array.from({ length: 8 }, () => new THREE.Vector4()); private stirs = 0;
  private hunt = new Hunt();
  get act(): Act { return this.hunt.act; } /** How near the worst of it is, 0 to 1. */ get danger() { return this.hunt.danger; } /** What she is running from. */ threat: V | null = null; /** The way out of it. */ get way(): V | null { return this.hunt.way; }
  /** Blows that the camera should feel, 0 to 1, dying away by themselves. */ get shake() { return this.hunt.shake; } /** Single great waves, newest last: see Swell. */ get swell() { return this.hunt.swell; }
  /** A voice, or a blow, for whoever makes the sound: "kraken" or "giant" roar, "hit" (a shot into her side), "crash" (water by the ton), "horn" (theirs), "boom" (a gun of theirs). */ cry?: (what: string, loud: number) => void;
  /** Whatever deserves a turn of the head. */
  look: V | null = null; thunder?: (near: number) => void;
  private stare = new Map<Sight, number>(); private low = typeof location !== "undefined" && (/q=low/.test(location.search) || matchMedia("(pointer: coarse)").matches);
  private sq = new Squall(this.low); spray = new Spray(this.low ? 70 : 150);
  private serp = new Serpent();
  /** What the storm's story is told with. */ air = new Burst(this.low ? 220 : 620, 14); private gap = new Break(); private gapK = 0; private kraken = new Kraken(this.low, this.hunt, this.air); private raiders = new Raiders(this.low, this.hunt, this.air); private giant = new Giant(this.low, this.hunt, this.air); private far = new V3(); private gone = new V3(); private course = 0;
  /** Who swims with her off the harbour. */ folk = new Folk(this.low); /** How much of the eye they have, 0 to 1: the lens comes down to the water for them. */ company = 0;
  private spines = { g: new THREE.Group(), t: 0, up: 0, owed: 0, b: 0, w: 0, pulse: { value: 0 }, lit: { value: 0 }, inv: { value: new THREE.Matrix4() } };
  /** What she is pointing at, if it is something a gun can hurt: whatever lies under a line from the eye, or near enough. `far` is how far off the eye saw something there. `out` is the place on it. */
  aim(o: V, d: V, far: number, out: V, wide = 1, reach = 1e9): Aim | null { if (!this.hunt.on) return null; const a = this.kraken.pick(o, d, far, wide, this.o1, reach), b = this.raiders.pick(o, d, far, wide, this.o2, reach), c = this.giant.pick(o, d, far, wide, this.o3, reach); let m = a; if (b && (!m || b.score < m.score)) m = b; if (c && (!m || c.score < m.score)) m = c; if (m) out.copy(m === a ? this.o1 : m === b ? this.o2 : this.o3); return m; }
  /** A shot that was sent at nothing, on its way from p: has it met anything all the same? */
  struck(p: V, v: V, dt: number, out: V): Aim | null { const l = v.length(); if (!this.hunt.on || l < 1) return null; const m = this.aim(p, this.o4.copy(v).multiplyScalar(1 / l), 0, out, 0.3, l * dt + 1); return m && out.distanceTo(p) < l * dt + 1 ? m : null; }
  /** It has gone in. The thing feels it, and everyone sees it. */
  land(m: Aim, p: V, v: V, t: number) {
    const c = this.hunt.calm, s = this.ship, say = this.say, S = m.who === "giant" ? this.giant.strike(m, v, c, say) : m.who === "raider" ? this.raiders.strike(m, p, v, t) : this.kraken.strike(m, v, t, c, say), q = this.o4.copy(v).multiplyScalar(-1); if (s) q.copy(s.root.position).sub(p); q.normalize(); q.y = Math.max(q.y, 0) + 0.25; q.normalize();
    const sea = this.sea?.height(p.x, p.z, t) ?? 0, r = m.who === "raider" ? this.raiders.ships[m.i] : null; this.air.blast(t, p.x, p.y, p.z, q.x, q.y, q.z, S, sea, c, r ? Math.sin(r.h) * r.v : 0, r ? -Math.cos(r.h) * r.v : 0); this.hunt.knock(0.22); say("hit", 1);
    if (r) return; const w = this.scars[this.scar++ % SCARS]; w.at = m.at; w.t = t; w.r = Math.max(2, Math.round(S * (m.who === "giant" ? 0.42 : 0.36))); w.owed = 0;
  }
  private scars = Array.from({ length: SCARS }, () => ({ at: null as Aim["at"] | null, t: 0, r: 1, owed: 0 })); private scar = 0; private o1 = new V3(); private o2 = new V3(); private o3 = new V3(); private o4 = new V3(); private sea?: Waves;
  /** Where the shots went in, it smokes and drips for a while, and goes where the skin goes. */
  private smoulder(t: number, dt: number, waves: Waves) {
    this.sea = waves; for (let i = 0; i < SCARS; i++) { const w = this.scars[i], u = WOUND.uScar.value[i], q = this.o4; if (!w.at) { u.w = 0; continue; } const age = t - w.t; if (!w.at(q) || age > 14 || age < 0) { w.at = null; u.w = 0; continue; }
      u.set(q.x, q.y, q.z, w.r + 0.985 * Math.exp(-age / 4.5)); const y = waves.height(q.x, q.z, t); if (q.y < y + 0.5) continue; w.owed += dt * (age < 0.5 ? 0 : 3.5 + 9 * Math.exp(-age / 3)) * (this.low ? 0.5 : 1) * smooth(14 - age, 0, 4);
      while (w.owed > 1) { w.owed -= 1; const e = (t * 57.31 + i * 0.37 + w.owed) % 1, f = (t * 23.17 + i * 0.71) % 1, s = w.r; if (e < 0.62) this.air.emit(t, q.x + (f - 0.5) * s, q.y + s * 0.3, q.z + (e - 0.3) * s, (f - 0.5) * 2, 2.5 + s * 0.45, (e - 0.3) * 2, s * (0.7 + 0.7 * f), SMOKE, 2.4 + 1.6 * f, 0.045); else if (e < 0.74 && age < 5) this.air.emit(t, q.x + (f - 0.5) * s * 0.8, q.y, q.z, 0, 1.5, 0, s * (0.45 + 0.4 * f), FIRE, 0.7, 0); else this.air.emit(t, q.x + (f - 0.5) * s, q.y - s * 0.4, q.z, 0, -1.5, 0, 0.8 + s * 0.22, DROPS, 1.8); } }
  }
  /** The giant's last word. */ blast = new Blast(this.low);
  /** Blows the sea open at a place. */
  detonate(t: number, x: number, z: number, calm: boolean) { this.blast.fire(t, x, z, calm); this.hunt.swell = [...this.hunt.swell.filter((q) => !q.blast), this.blast.wave]; }
  /** It has reached her: a wall of air, and only now the sound of it. */
  private shock(hard: number) { const s = this.ship; this.say("blast", hard); if (!s || this.hunt.calm) return; const p = s.root.position, q = this.blast.at, side = Math.sign((q.x - p.x) * -s.fz + (q.z - p.z) * s.fx) || 1; s.kick(-side * 7.5 * hard); this.hunt.knock(hard); s.speed *= 1 - 0.35 * hard; }
  /** The giant's breath, once it has begun to draw it: where it will strike, the light of it, and what it does to the sea. */
  private breathe(t: number, dt: number, ship: Ship, calm: boolean) {
    const g = this.giant, T = this.hunt.act === "giant" ? this.hunt.T : 99, p = ship.root.position, q = g.spot; if (!g.on || !g.fires || T > LOOSE + 1.2) { this.blast.breath(null, null, 0); return; }
    if (T < LOOSE) { const G = g.g.position, side = Math.sign((G.x - p.x) * -ship.fz + (G.z - p.z) * ship.fx) || 1; let f = 165, r = side * 26; for (let i = 0; i < 9; i++) { q.set(p.x + ship.fx * f - ship.fz * r, 0, p.z + ship.fz * f + ship.fx * r); if (Math.hypot(q.x - G.x, q.z - G.z) > 95) break; r -= side * 14; f = Math.max(135, f - 6); } } // well ahead of her, and never under itself
    if (T > BURST - 1) this.sq.hush(t); if (T >= BURST && T - dt < BURST) this.detonate(t, q.x, q.z, calm);
    const k = smooth(T, LOOSE, BURST), a = q.x - g.mouth.x, b = q.z - g.mouth.z, l = Math.hypot(a, b) || 1, w = 30 * (1 - k); this.blast.breath(g.mouth, this.o4.set(q.x + (b / l) * w, 0, q.z - (a / l) * w), g.jet);
  }
  /** Where the waterspouts stand on the sea. */ get feet() { return this.sq.feet; }
  drake = drake;
  /** Anything out here that is painted beforehand. Before each picture. */
  paint(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, t: number) { this.sq.head.draw(r, cam, t); this.blast.draw(r, cam); }
  private wall = { g: new THREE.Group(), on: false, k: 0, m: [] as THREE.Material[] }; private ball = new THREE.Group();
  private dutch = { g: new THREE.Group(), t: -1, d: new V3(), k: { value: 0 }, inv: { value: new THREE.Matrix4() }, lamps: [] as THREE.Sprite[] }; private next = 14;
  get squall() { return this.sq.at; } get storm() { return this.hunt.storm(this.sq.storm); } get spouts() { return this.sq.columns; }

  private built = false; private out = false;
  async build(tick: () => Promise<unknown>) {
    this.root.add(this.blast.root, this.sq.root, this.spray.mesh, this.serp.g, this.spines.g, this.wall.g, this.ball, this.dutch.g, this.air.mesh, this.gap.mesh, this.kraken.g, this.kraken.head, this.raiders.g, this.giant.g, this.folk.g); this.hunt.onAct = (a) => this.turnTo(a); this.blast.onShock = (hard) => this.shock(hard); for (const g of [this.spines.g, this.wall.g, this.ball, this.dutch.g]) g.visible = false;
    await this.serp.load(); await tick(); await this.makeSpines(); await tick(); await this.makeWall(tick); await tick(); await this.makeBall(); await tick(); await this.makeDutch(); await tick(); await this.kraken.load(); await tick(); await this.raiders.load(); await tick(); await this.giant.load(); await tick(); await this.folk.load();
    for (const k of SIGHTS) if (localStorage.getItem("seen-" + k)) this.seen.add(k);
  }
  /** Shows each of them once, far under the sea, so that its first real entrance has nothing left to load. */
  async warm(tick: () => Promise<unknown>) { for (const g of [this.serp.g, this.spines.g, this.wall.g, this.ball, this.dutch.g, this.spray.mesh, this.air.mesh, this.gap.mesh, this.kraken.g, this.kraken.head, this.raiders.g, this.giant.g, ...this.folk.cast, ...this.sq.weather]) { const y = g.position.y; g.position.y = -900; g.visible = true; await tick(); await tick(); g.visible = false; g.position.y = y; } this.built = true; }

  private foam = (x: number, z: number, r: number, k: number) => { if (this.stirs < 8) this.stir[this.stirs++].set(x, z, r, k); };

  private async makeSpines() {
    const s = this.spines, g = (await model("giant")).clone(true); g.rotation.y = Math.PI; g.scale.setScalar(1.12); s.g.add(g);
    g.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; m.frustumCulled = false; const h = m.material as THREE.MeshStandardMaterial; h.metalness = 0; h.userData.wet = 0; h.userData.rim = 0.3; h.normalScale.multiplyScalar(1.5); for (const t of [h.normalMap, h.roughnessMap, h.aoMap]) if (t) { t.repeat.set(11.2, 11.2); t.anisotropy = 8; }
      weather(h, (sh) => {
        sh.uniforms.uPulse = s.pulse; sh.uniforms.uLit = s.lit; sh.uniforms.uInv = s.inv;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vK; uniform mat4 uInv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvK=(uInv*modelMatrix*vec4(position,1.)).xyz;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vK; uniform float uPulse,uLit;").replace("#include <color_fragment>", "diffuseColor.rgb*=vColor.rgb*.42;")
          .replace("#include <opaque_fragment>", `{ vec3 nw=normalize((vec4(normal,0.)*viewMatrix).xyz), amb=sky(vec3(0.,1.,0.),7.); // the sea it lifted runs back off it, and thins into spray
            vec2 q=vec2(vK.z*.55+vK.x*.2,vK.y*.10+uTime*.55); float w=smoothstep(.50,.70,fbm(q)*.55+fbm(q*vec2(4.3,1.9))*.45)*smoothstep(.98,.45,nw.y)*smoothstep(15.,5.,vK.y); w=max(w,smoothstep(.45,.8,fbm(vec2(vK.z*.5,vK.y*.6-uTime*.8)))*smoothstep(3.2,.2,vK.y)); outgoingLight=mix(outgoingLight,amb*.62,w*.75);
            float cr=texture2D(metalnessMap,vMetalnessMapUv).b, d=(vK.z-uPulse)/11.; outgoingLight+=vec3(.05,.30,.55)*(vColor.a*vColor.a*(.35+7.*cr*cr))*exp(-d*d)*uLit; } // a slow light under the bone, seen only through its cracks
          #include <opaque_fragment>`);
      }, "giant"); h.needsUpdate = true;
    });
  }

  private async makeWall(tick: () => Promise<unknown>) {
    const w = this.wall, R = rng(41), W = 1536, H = 640, dab = (c: CanvasRenderingContext2D, x: number, y: number, l: number, h: number, a: number, col: string) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; for (let k = 0; k < 5; k++) { c.globalAlpha = 0.10 + 0.16 * R(); c.beginPath(); c.ellipse((R() - 0.5) * l * 0.4, (R() - 0.5) * h, l * (0.35 + 0.3 * R()), h * (0.10 + 0.16 * R()), 0, 0, 7); c.fill(); } c.restore(); };
    let cx!: CanvasRenderingContext2D; const tex = canvasTexture(W, H, (c) => { cx = c; const g = c.createLinearGradient(0, 0, 0, H); for (const [a, b] of [[0, "#6b8396"], [0.35, "#98a6a9"], [0.62, "#c4b49c"], [0.82, "#d2ab84"], [1, "#c3946e"]] as const) g.addColorStop(a, b); c.fillStyle = g; c.fillRect(0, 0, W, H); });
    // laid on with a wide brush, by people on ladders
    for (let q = 0; q < 6; q++) { await tick(); for (let i = 0; i < 150; i++) { const y = R() * H, k = y / H, warm = clamp((k - 0.35) * 2, 0, 1); dab(cx, R() * W, y, 60 + 90 * R(), 14 + 16 * R(), (R() - 0.5) * 0.16, R() < 0.5 ? `rgb(${108 + 110 * warm},${133 + 48 * warm},${152 - 4 * warm})` : `rgb(${84 + 100 * warm},${108 + 32 * warm},${128 - 18 * warm})`); } }
    for (let i = 0; i < 9; i++) { await tick(); const x = R() * W, y = 90 + R() * 300, s = 0.6 + R() * 0.9; for (let k = 0; k < 46; k++) { const u = (R() - 0.5) * 2, v = R(); dab(cx, x + u * 190 * s, y - v * 46 * s * (1 - u * u) + 16 * s, 34 * s + 30 * R(), 16 * s, -0.1 + 0.25 * (R() - 0.5), v > 0.45 ? (y > 250 ? "#ffe3b8" : "#f1ead9") : v > 0.2 ? "#d9b996" : "#8d8790"); } }
    await tick(); for (let x = 128; x < W; x += 256) { cx.globalAlpha = 1; cx.fillStyle = "rgba(48,34,24,.42)"; cx.fillRect(x, 0, 1.6, H); cx.fillStyle = "rgba(255,240,215,.22)"; cx.fillRect(x + 1.6, 0, 1.6, H); for (let y = 12; y < H; y += 26) { cx.fillStyle = "rgba(52,34,22,.4)"; cx.fillRect(x - 4, y, 1.5, 1.5); cx.fillRect(x + 6, y + 3, 1.5, 1.5); } }
    for (let i = 0; i < 90; i++) { cx.save(); cx.translate(R() * W, H - 4); cx.scale(30 + 90 * R(), 10 + 46 * R() ** 2); const g = cx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, "rgba(52,56,50,.20)"); g.addColorStop(1, "rgba(52,56,50,0)"); cx.fillStyle = g; cx.fillRect(-1, -1, 2, 2); cx.restore(); } // the sea has been at the bottom of it for years
    tex.needsUpdate = true;
    const paint = (solid: boolean) => weather(new THREE.MeshStandardMaterial({ map: tex, color: 0x9a9a9a, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.62, roughness: 1, side: THREE.BackSide, transparent: true, depthWrite: solid }), (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=uv;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;").replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n{ float u=fract(vW.x*6.+.5), sag=sin(u*3.1416); diffuseColor.a*=smoothstep(0.,.20,vW.x)*smoothstep(1.,.80,vW.x)*smoothstep(1.,.66,vW.y); diffuseColor.rgb*=.80+.20*sag; }") // at its ends the paint meets the real thing
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n{ float u=fract(vW.x*6.+.5), sag=sin(u*3.1416), ripple=.5+.5*sin(vW.y*46.+sin(u*7.)*2.+floor(vW.x*6.+.5)*4.); totalEmissiveRadiance*=(.74+.26*sag)*(1.-.13*ripple*exp(-min(u,1.-u)*13.)); totalEmissiveRadiance*=.72+.28*shadeW; }").replace("#include <map_fragment>", "float shadeW=1.;\n#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0\n{ vec3 q=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w; vec2 b=abs(q.xy-.5); if(max(b.x,b.y)<.49&&q.z<1.) shadeW=texture(directionalShadowMap[0],vec3(q.xy,q.z-.002)); }\n#endif\n#include <map_fragment>");
    }, "wall");
    // the middle hides the sea behind it, as a wall should; only its soft ends and top are laid over what is there
    const arc = new THREE.CylinderGeometry(150, 150, 82, 80, 12, true, Math.PI - 0.8, 1.6), ix = arc.getIndex()!.array, uv = arc.getAttribute("uv"), cut: number[][] = [[], []]; for (let q = 0; q < ix.length; q += 3) { const f = [ix[q], ix[q + 1], ix[q + 2]], u = f.map((v) => uv.getX(v)), h = f.map((v) => uv.getY(v)); cut[Math.min(...u) > 0.199 && Math.max(...u) < 0.801 && Math.max(...h) < 0.667 ? 0 : 1].push(...f); }
    cut.forEach((f, q) => { const g = arc.clone(), m = paint(!q); g.setIndex(f); w.m.push(m); const sheet = mesh(g, m, w.g, [0, 38, 150]); sheet.castShadow = false; sheet.renderOrder = q ? 5.5 : 4; });
    // plaster steps, darker where they meet the wall and each other
    const parts: THREE.BufferGeometry[] = [], tone = (g: THREE.BoxGeometry, k: number) => { const p = g.getAttribute("position"), n = g.getAttribute("normal"), c = new Float32Array(p.count * 3); g.computeBoundingBox(); const b = g.boundingBox!; for (let i = 0; i < p.count; i++) { const v = k * (0.62 + 0.38 * smooth(p.getZ(i), b.min.z, b.max.z)) * (n.getY(i) > 0.5 ? 1.08 : 0.55 + 0.3 * smooth(p.getY(i), b.min.y, b.max.y)); c.set([v, v * 0.97, v * 0.92], i * 3); } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; }, box = (a: number, b: number, d: number, x: number, y: number, z: number, k = 1) => { const g = tone(new THREE.BoxGeometry(a, b, d), k); g.translate(x, y, z); parts.push(g); };
    for (let i = -5; i < 16; i++) box(12 - i * 0.5, 0.55, 3.2, -6 + i * 1.15 + (12 - i * 0.5) / 2, 0.3 + i * 0.55, 2.3, 0.88 + 0.12 * R()); box(6.5, 0.5, 4, 14.2, 9.1, 2.4); for (const [x, y, a, b] of [[14.4, 14.5, 3.2, 0.3], [12.95, 11.9, 0.3, 5.2], [15.85, 11.9, 0.3, 5.2]]) box(a, b, 0.5, x, y, 1.3, 0.8); { const leaf = tone(new THREE.BoxGeometry(2.5, 4.9, 0.14), 0.5); leaf.translate(1.25, 0, 0); leaf.rotateY(-1.15); leaf.translate(13.1, 11.85, 1.5); parts.push(leaf); } // left ajar
    mesh(mergeGeometries(parts), mat(0xb9a184, 0.92, { vertexColors: true }), w.g); mesh(new THREE.PlaneGeometry(2.6, 5), new THREE.MeshBasicMaterial({ color: 0x020304 }), w.g, [14.4, 11.85, 1.25]);
    const exit = canvasTexture(256, 96, (c) => { c.fillStyle = "#1b1410"; c.fillRect(0, 0, 256, 96); c.fillStyle = "#f3e3c0"; c.font = "600 58px sans-serif"; c.textAlign = "center"; c.fillText("EXIT", 128, 70); }); mesh(new THREE.PlaneGeometry(1.9, 0.7), weather(new THREE.MeshStandardMaterial({ map: exit, emissive: 0xffffff, emissiveMap: exit, emissiveIntensity: 1.2 })), w.g, [14.4, 15.3, 1.4]);
  }

  private async makeBall() {
    const g = this.ball, R = rng(9), raft = (await model("raft")).clone(true); g.add(raft); raft.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.frustumCulled = false; const s = m.material as THREE.MeshStandardMaterial; s.metalness = 0; for (const t of [s.map, s.normalMap, s.roughnessMap, s.aoMap]) if (t) t.repeat.set(5, 5); weather(s, (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb*=vColor.rgb;").replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n{ float wet=smoothstep(.42,.12,vAirPos.y-RAFT); diffuseColor.rgb*=1.-.45*wet; roughnessFactor=mix(roughnessFactor,.28,wet); }").replace("RAFT", "uRaft").replace("#include <common>", "#include <common>\nuniform float uRaft;"); sh.uniforms.uRaft = this.afloat; }, "raft"); s.needsUpdate = true; });
    // leather gone soft: panels, scuffs, salt, and the face a hand once left on it
    const ink = canvasTexture(1024, 512, (c) => { c.fillStyle = "#c9bfa6"; c.fillRect(0, 0, 1024, 512); for (let i = 0; i < 260; i++) { c.globalAlpha = 0.05 + 0.08 * R(); c.fillStyle = R() < 0.6 ? "#7d6c50" : "#f0e8d4"; c.beginPath(); c.ellipse(R() * 1024, R() * 512, 8 + 60 * R() ** 2, 5 + 26 * R() ** 2, R() * 3, 0, 7); c.fill(); } c.globalAlpha = 1;
      for (let b = 0; b < 6; b++) for (let k = 1; k < 3; k++) { const up = b % 2; c.strokeStyle = "rgba(52,42,30,.8)"; c.lineWidth = 3.2; c.beginPath(); const x = (b * 1024) / 6, w = 1024 / 6; if (up) { c.moveTo(x + (k * w) / 3, 70); c.lineTo(x + (k * w) / 3, 442); } else { const y = 70 + (k * 372) / 3; c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y + (k === 1 ? -14 : 14), x + w, y); } c.stroke(); } for (let b = 0; b < 6; b++) { c.lineWidth = 4.5; c.beginPath(); c.moveTo((b * 1024) / 6, 0); c.lineTo((b * 1024) / 6, 512); c.stroke(); } for (const y of [70, 442]) { c.beginPath(); c.moveTo(0, y); c.lineTo(1024, y); c.stroke(); }
      const X = 598, Y = 278; c.save(); c.translate(X, Y); c.rotate(-0.1); c.fillStyle = "#6d1710"; const blob = (x: number, y: number, a: number, b: number, r: number, al: number) => { for (let k = 0; k < 9; k++) { c.globalAlpha = al * (0.35 + 0.4 * R()); c.beginPath(); c.ellipse(x + (R() - 0.5) * a * 0.3, y + (R() - 0.5) * b * 0.25, a * (0.75 + 0.28 * R()), b * (0.78 + 0.26 * R()), r + (R() - 0.5) * 0.08, 0, 7); c.fill(); } }; blob(0, 14, 58, 54, 0, 0.8); for (const [a, l, q] of [[-0.62, 74, 0.6], [-0.26, 98, 0.75], [0.04, 106, 0.8], [0.33, 94, 0.7]]) { blob(Math.sin(a) * (44 + l * 0.42), -Math.cos(a) * (34 + l * 0.42), 12, l * 0.42, a, q); } blob(70, 6, 13, 34, 1.0, 0.6);
      c.globalAlpha = 0.5; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(-40 + i * 17, 74 + 9 * R(), 2, 12 + 18 * R(), 0, 0, 7); c.fill(); } c.globalAlpha = 0.9; c.fillStyle = "#c4b89e"; for (const x of [-20, 21]) { c.beginPath(); c.ellipse(x, 2, 7, 12, x * 0.006, 0, 7); c.fill(); } c.strokeStyle = "#c4b89e"; c.lineWidth = 6; c.lineCap = "round"; c.beginPath(); c.arc(1, 18, 26, 0.45, 2.6); c.stroke(); c.restore(); c.globalAlpha = 1; for (let i = 0; i < 90; i++) { c.strokeStyle = `rgba(${R() < 0.5 ? "60,46,30" : "236,228,208"},${0.15 + 0.3 * R()})`; c.lineWidth = 0.6 + R(); const x = R() * 1024, y = R() * 512; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 60, y + (R() - 0.5) * 24); c.stroke(); } });
    const b = mesh(new THREE.SphereGeometry(0.42, 32, 22), weather(new THREE.MeshStandardMaterial({ map: ink, bumpMap: ink, bumpScale: 1.6, roughness: 0.82 })), g, [0.35, 0.67, 0.72], [0.16, -1.95, 0.1]); b.name = "ball";
    // a sail that has had too much sun
    const canvas = canvasTexture(512, 448, (c) => { c.fillStyle = "#b9ab8c"; c.fillRect(0, 0, 512, 448); for (let i = 0; i < 120; i++) { c.globalAlpha = 0.06; c.fillStyle = R() < 0.55 ? "#e9dfc6" : "#6f5f45"; c.beginPath(); c.ellipse(R() * 512, R() * 448, 20 + 90 * R(), 10 + 60 * R(), R() * 3, 0, 7); c.fill(); } c.globalAlpha = 1; for (const [x, y, w, h, a, k] of [[330, 250, 84, 70, 0.1, "#9c8a66"], [120, 130, 62, 74, -0.14, "#a39a86"]] as const) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = k; c.fillRect(-w / 2, -h / 2, w, h); c.strokeStyle = "rgba(50,38,24,.7)"; c.lineWidth = 2; c.setLineDash([7, 5]); c.strokeRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8); c.restore(); } });
    const s = cloth(canvas, 2.5, 2.25, { wind: 1.0, tatter: 0.42, seed: 3 }); s.position.set(-0.07, 3.33 - 1.125, -1.33); s.rotation.set(0, 0.04, 0.058); s.frustumCulled = false; g.add(s); g.position.set(-150, 0, -330);
  }
  private afloat = { value: 0 }; private turned = 0;

  private async makeDutch() {
    const D = this.dutch, g = (await model("dutch_ship_large_01")).clone(true); g.rotation.y = Math.PI / 2; g.scale.setScalar(1.12); D.g.add(g);
    g.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const old = m.material as THREE.MeshStandardMaterial, sail = /sail/.test(old.name), hull = /hull/.test(old.name), s = new THREE.MeshStandardMaterial({ map: old.map, normalMap: hull ? old.normalMap : null, normalScale: old.normalScale, color: sail ? 0x9db0aa : 0x6f857f, roughness: 0.7, side: THREE.DoubleSide, alphaToCoverage: true }); s.userData.rim = 0.9;
      m.material = weather(s, (sh) => {
        sh.uniforms.uK = D.k; sh.uniforms.uInv = D.inv; sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vD; uniform mat4 uInv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvD=(uInv*modelMatrix*vec4(position,1.)).xyz;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vD; uniform float uK; float gone,burnt;`).replace("void main() {", "float breach(vec3 p,vec4 b){ return length((vec2(p.z,p.y)-b.xy)*vec2(.8,1.))/b.z+(fbm(p.zy*1.7)-.5)*1.1+(p.x*b.w<0.?9.:0.); }\nvoid main() {")
          .replace("#include <map_fragment>", `#include <map_fragment>
            gone=0.; burnt=0.; ${sail ? "{ float n=fbm(vec2(vD.x*.9+vD.z*.5,vD.y*.42))*.6+fbm(vec2(vD.x*3.1+vD.z,vD.y*.9))*.4; gone=smoothstep(.635,.645,n); burnt=smoothstep(.53,.635,n); }" : hull ? "{ float b=min(min(breach(vD,vec4(-6.,2.6,2.0,1.)),breach(vD,vec4(5.5,2.2,2.6,1.))),min(breach(vD,vec4(-1.,2.4,2.4,-1.)),breach(vD,vec4(8.5,3.0,1.9,-1.)))); gone=smoothstep(1.02,.98,b); burnt=smoothstep(1.5,1.02,b); }" : "gone=smoothstep(.72,.74,fbm(vec2(vD.z*.35,vD.y*.22+vD.x*.3)));"}
            if(gone>.5) discard; float here=smoothstep(.0,.30,uK*1.30-(fbm(vD.zy*.13+vD.x*.1)*.75+.25*fbm(vD.zy*.6))-.02); if(here<.02) discard; diffuseColor.a=here; float gr=dot(diffuseColor.rgb,vec3(.3,.6,.1)); diffuseColor.rgb=mix(vec3(gr),diffuseColor.rgb,.25)*vec3(.80,1.,.95)*(1.-.8*burnt);`)
          .replace("#include <opaque_fragment>", `{ float inner=gl_FrontFacing?0.:1.; ${hull ? "float hold=exp(-length((vD-vec3(0.,2.4,1.))*vec3(.12,.24,.075)))*(.85+.15*sin(uTime*1.7+vD.z*.4)); outgoingLight+=vec3(.12,.95,.70)*hold*(inner*4.2+.10+burnt*1.1);" : sail ? `${THRU} outgoingLight+=diffuseColor.rgb*(uSunCol*.10*thru+vec3(.06,.42,.33)*exp(-vD.y*.07));` : ""} }\n#include <opaque_fragment>`)
          .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n{ vec3 a=airColor(normalize(vAirPos-cameraPosition)); float low=exp(-max(vAirPos.y,0.)*.26); gl_FragColor.rgb=mix(gl_FragColor.rgb,a*vec3(.93,1.02,1.),clamp(.02+.2*low+.6*(1.-uK),0.,1.)); gl_FragColor.a=here*smoothstep(-1.4,.5,vAirPos.y+1.4*(fbm(vAirPos.xz*.35+uTime*.06)-.5)); }");
      }, "dutch" + old.name); m.castShadow = false; m.frustumCulled = false;
    });
    for (const [x, y, z, sz, p] of [[0, 9.6, 15.0, 7, 0.55], [0, 3.2, 2, 30, 0.16]]) { const l = halo(0x58ffd0, sz, p); l.position.set(x, y, z); l.userData.p = p; D.lamps.push(l); D.g.add(l); }
    // the mist it brings with it, combed back along the hull
    const n = this.low ? 8 : 16, q = new THREE.PlaneGeometry(1, 1), f = new THREE.InstancedBufferGeometry(), r = new Float32Array(n * 2); for (let i = 0; i < n; i++) r.set([i / n, (i * 0.618034) % 1], i * 2); f.index = q.index; f.setAttribute("position", q.getAttribute("position")); f.setAttribute("r", new THREE.InstancedBufferAttribute(r, 2)); f.instanceCount = n;
    const mist = new THREE.Mesh(f, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uK: D.k }, vertexShader: "attribute vec2 r; uniform float uTime; varying vec2 q; varying float t,s; varying vec3 vP; void main(){ t=fract(r.x+uTime*.035); s=r.y; q=position.xy; vec4 w=modelMatrix*vec4((s>.5?1.:-1.)*(3.+4.*fract(s*7.))*(1.+t*.8),1.+2.6*fract(s*13.)+t*2.,-19.+t*52.,1.); vec4 c=viewMatrix*w; float z=.7+.7*t+.4*fract(s*5.); c.xy+=position.xy*vec2(21.,9.)*z; vP=w.xyz; vP.y+=position.y*9.*z; gl_Position=projectionMatrix*c; }",
      fragmentShader: `uniform float uTime,uK; varying vec2 q; varying float t,s; varying vec3 vP; ${NOISE}${SKY}${FOG} void main(){ float d=length(q)*2., n=fbm(q*vec2(3.4,2.2)+s*31.+uTime*vec2(.05,.02))*.65+fbm(q*vec2(9.,6.)+s*17.)*.35, a=smoothstep(1.,.1,d+(.5-n)*1.8)*smoothstep(0.,.16,t)*smoothstep(1.,.5,t)*.55*uK*smoothstep(.2,4.5,vP.y); if(a<.004) discard; gl_FragColor=vec4(airColor(normalize(vP-cameraPosition))*vec3(.96,1.03,1.02)*(.90+.22*n),a); }` })); mist.frustumCulled = false; mist.renderOrder = 6; mist.layers.enable(1); D.g.add(mist);
  }

  private saw(k: Sight, on: boolean, dt: number, need = 1.6, forget = 1e3) { if (this.seen.has(k)) return; const was = this.stare.get(k) ?? 0, s = on ? was + dt : Math.max(0, was - dt * forget); /* a ship thrown about by the wind may look away and back */ this.stare.set(k, s); if (s > need) { this.seen.add(k); try { localStorage.setItem("seen-" + k, "1"); } catch {} this.onSight?.(k); } }
  /** Where something has just gone in. */
  hits: { x: number; z: number; r: number; until: number }[] = [];
  private sp = new V3(); private fw = new V3();

  update(t: number, dt: number, ship: Ship, waves: Waves, cam: THREE.PerspectiveCamera, mode: string, at: string | null, calm: boolean) {
    if (!this.built) return; this.tall = cam.aspect < 1;
    const p = ship.root.position, sailing = mode === "sail", look = cam.getWorldDirection(this.fw), inView = (q: V, far: number, y = 0) => { const v = this.sp.copy(q).sub(cam.position), l = v.length(); if (l > far) return false; if (v.dot(look) / l > 0.72) return true; v.copy(q).setY(q.y + y).project(cam); return v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95; }; // the middle of the picture, or anywhere in it
    if (sailing && !this.out) this.next = Math.max(this.next, t + 11); this.out = sailing; this.stirs = 0; /* a little quiet water first */ this.hits = this.hits.filter((h) => h.until > t); for (const h of this.hits) this.foam(h.x, h.z, h.r, 0.9);
    { const x = p.x, z = p.z, h = ship.heading; this.sq.update(t, dt, ship, cam, sailing, calm, waves, this.thunder); if (this.hunt.on && this.act !== "gathering") { p.x = x; p.z = z; ship.heading = h; } } /* once the story has her, no spout can turn her out of it */ this.hunt.calm = calm; this.hunt.update(t, dt, ship, this.sq.storm, sailing); if (/kraken|raiders|giant|escape/.test(this.act)) omen.gloom = Math.max(omen.gloom, this.storm); /* however fast she runs, its shadow keeps up with her until she is through */ this.keepUp(); if (this.hunt.struck(dt)) { this.sq.hush(t); this.thunder?.(0.9); } { const k = this.hunt.flash(); if (k > U.uFlash.value) U.uFlash.value = k; } { const w = this.hunt.way, e = this.hunt.gone; this.gapK = damp(this.gapK, w ? smooth(e, 0, 0.25) : 0, w ? 1 : 0.8, dt); if (w || this.gapK > 0.004) this.gap.update(cam.position, w ? w.x : this.gone.x, w ? w.z : this.gone.z, this.gapK, w ? e * e : 1); else this.gap.mesh.visible = false; if (w) this.gone.set(cam.position.x + (w.x - p.x) * 40, 0, cam.position.z + (w.z - p.z) * 40); } this.tell(t, dt, ship, waves, sailing, calm); this.breathe(t, dt, ship, calm); this.smoulder(t, dt, waves); this.saw("spout", this.sq.grip > 0.45, dt, 0.5);
    if (sailing) for (let i = 0; i < 3; i++) { const f = this.sq.foot(i); if (Math.hypot(f.x - p.x, f.z - p.z) < 150) this.foam(f.x, f.z, i ? 6 : 8.5, 0.9); }
    // in the worst of it, something with a very long back. When the story begins it is ahead of her, and coming: it goes down just before it goes under her
    const s = this.spines, dread = this.act === "gathering", T = this.hunt.T; s.up = damp(s.up, dread ? (T > 0.6 && T < 5.4 ? 1 : 0) : this.storm > 0.25 && !this.hunt.on ? 1 : 0, dread ? 1.1 : this.storm > 0.02 ? 0.7 : 6, dt); s.g.visible = s.up > 0.02; { const bow = ship.heading - Math.PI / 2, off = Math.atan2(Math.sin(s.b - bow), Math.cos(s.b - bow)); if (s.up < 0.03) s.b = bow - 0.8; else { s.w = damp(s.w, 0.055 + 0.13 * smooth(Math.abs(off), 1.1, 1.9), 0.6, dt); s.b += s.w * dt; } } // it crosses ahead of her; and if the wind spins her round, it comes round too
    if (s.g.visible) {
      s.t += dt; if (dread) { const l = 215 - 25 * T, r = 12 + 34 * smooth(l, 20, 200); s.g.position.set(p.x + ship.fx * l - ship.fz * r, 0, p.z + ship.fz * l + ship.fx * r); s.b = Math.atan2(ship.fx + ship.fz * 0.18, -ship.fz + ship.fx * 0.18); } const b = s.b, R = 104, x = dread ? s.g.position.x : p.x + Math.cos(b) * R, z = dread ? s.g.position.z : p.z + Math.sin(b) * R, sw = calm ? 0 : 1; s.g.position.set(x, waves.height(x, z, t) * 0.35 - 0.6 + 1.3 * Math.sin(s.t * 0.4) - 24 * (1 - smooth(s.up, 0.02, 0.95)) - (dread ? 10.5 : 0), z); /* at first only the tips of it show, cutting the water */ s.g.rotation.set(0.022 * Math.sin(s.t * 0.4 + 1) * sw, -b, 0.03 * Math.sin(s.t * 0.27) * sw);
      s.g.updateMatrixWorld(); s.inv.value.copy(s.g.matrixWorld).invert(); s.pulse.value = -75 + ((s.t * 13) % 185); s.lit.value = 0.85 * this.storm * smooth(s.up, 0.5, 1); const c = Math.cos(b), e = Math.sin(b); // along its back is (-e, c); towards the ship is (-c, -e)
      for (let i = 0; i < 4; i++) { const l = -40 + i * 25, w = 11 - Math.abs(l + 4) * 0.12; this.foam(x - e * l - c * w, z + c * l - e * w, 8.5, 0.85 * s.up); }
      s.owed += dt * 13 * s.up; while (s.owed > 1) { s.owed -= 1; const h = (s.t * 7.31) % 1, l = -46 + 84 * ((s.t * 3.77 + h) % 1), w = 12.5 - Math.abs(l + 4) * 0.13, X = x - e * l - c * w, Z = z + c * l - e * w; this.spray.emit(t, X, waves.height(X, Z, t) + 0.3, Z, -c * 2.5 - e * 2, 5 + 5 * h, -e * 2.5 + c * 2, 3 + 3 * h); }
      this.saw("spines", s.up > 0.5 && inView(s.g.position, 260, 6), dt, 1.6, 0.4);
    }
    // the serpent comes up beside a ship that has been sailing for a while
    const q = this.serp; if (sailing && q.t < 0 && t > this.next && !this.hunt.on && this.storm < 0.1 && (this.dutch.t < 0 || this.dutch.t > 23) && Math.hypot(p.x, p.z) < 640) { this.next = t + 70 + Math.random() * 50; q.rise(p, ship.fx, ship.fz, Math.random() < 0.5 ? -1 : 1, cam.aspect < 1); }
    { const up = q.update(t, dt, p, waves, this.spray, this.foam); if (up) this.saw("serpent", up > 0.5 && inView(q.head.position, 190), dt); }
    // the drake keeps to its mountain
    this.drake.update(t, dt, cam, calm); if (this.drake.g.visible) this.saw("drake", at === "forge" && inView(this.drake.g.position, 420), dt, 2.2);
    // sail far enough and you run out of sky
    const w = this.wall, R = Math.hypot(p.x, p.z); if (sailing && !w.on && R > 1330) { w.on = true; const b = Math.atan2(p.x, -p.z); w.g.position.set(Math.sin(b) * 1640, 0, -Math.cos(b) * 1640); w.g.rotation.y = -b; w.g.visible = true; w.k = 0; } if (w.on) { w.k = Math.min(1, w.k + dt * 0.3); for (const m of w.m) m.opacity = w.k; const dx = p.x - w.g.position.x, dz = p.z - w.g.position.z, n = Math.hypot(w.g.position.x, w.g.position.z), out = (p.x * w.g.position.x + p.z * w.g.position.z) / n; if (out > n - 27) { const k = out - (n - 27); p.x -= (w.g.position.x / n) * k; p.z -= (w.g.position.z / n) * k; ship.speed = Math.min(ship.speed, 1); this.saw("sky", true, dt, 0.2); } if (R < 1200 || !sailing || Math.hypot(dx, dz) > 700) { w.on = false; w.g.visible = false; } }
    // a passenger
    const b = this.ball; b.visible = Math.hypot(b.position.x - cam.position.x, b.position.z - cam.position.z) < 700; if (b.visible) { const { x, z } = b.position, to = Math.atan2(cam.position.x - x, cam.position.z - z) + 0.35 * Math.sin(t * 0.11), far = Math.hypot(cam.position.x - x, cam.position.z - z) > 400; this.turned = far ? to : this.turned + Math.atan2(Math.sin(to - this.turned), Math.cos(to - this.turned)) * (1 - Math.exp(-0.25 * dt)); const y = this.turned, c = Math.cos(y), e = Math.sin(y), h = (f: number, r: number) => waves.height(x + r * c + f * e, z - r * e + f * c, t), F = h(1.7, 0), B = h(-1.7, 0), P = h(0, 1.4), S = h(0, -1.4); b.rotation.set(-Math.atan2(F - B, 3.4), y, Math.atan2(P - S, 2.8), "YXZ"); b.position.y = this.afloat.value = (F + B + P + S) / 4 + 0.03; if (sailing) this.saw("ball", inView(b.position, 75), dt, 1); } // four corners on the water, so it lies as the water lies; and it drifts round to keep its passenger facing you
    this.attend();
    // and the other ship, which only sails near the graves
    const g = isle("graves"), D = this.dutch, dg = Math.hypot(p.x - g.x, p.z - g.z); if (sailing && !this.hunt.on && D.t < 0 && dg < 520 && dg > 250) { D.t = 0; const f = cam.aspect < 1 ? 150 : 108, r = cam.aspect < 1 ? 40 : 66; D.g.position.set(p.x + ship.fx * f - ship.fz * r, 0, p.z + ship.fz * f + ship.fx * r); D.d.set(ship.fz, 0, -ship.fx).addScaledVector(new V3(ship.fx, 0, ship.fz), 0.8).normalize(); /* across the bow, and in no hurry to be left behind */ } D.g.visible = D.t >= 0 && D.t < 23; if (D.t >= 0) { D.t += dt; const k = (D.k.value = smooth(D.t, 0, 4.5) * (1 - smooth(D.t, 17, 22))); D.g.position.addScaledVector(D.d, 9 * dt); D.g.position.y = -0.4 - 5 * (1 - smooth(D.t, 0, 6)) - 6 * smooth(D.t, 16, 22); D.g.rotation.set(0.035 * Math.sin(t * 0.6), Math.atan2(-D.d.x, -D.d.z), 0.05 * Math.sin(t * 0.8) + 0.06); D.g.updateMatrixWorld(); D.inv.value.copy(D.g.matrixWorld).invert(); for (const l of D.lamps) l.material.opacity = k * (0.85 + 0.15 * Math.sin(t * 1.7)); this.saw("dutchman", k > 0.6 && inView(D.g.position, 330), dt); if (D.t > 23) D.t = dg < 540 ? 24 : -1; }
    if (this.folk.on) this.next = Math.max(this.next, t + 25); this.folk.update(t, dt, ship, waves, cam, sailing, at === "harbour", calm, !this.hunt.on && this.storm < 0.1 && q.t < 0, isle("harbour"), this.foam); /* the serpent keeps away from company */ { const m = this.folk.woman; if (m && sailing) this.saw("mermaid", inView(m, 110), dt, 3, 0.3); this.company = damp(this.company, m && sailing ? 1 : 0, m ? 0.9 : 0.5, dt); }
    this.blast.update(t, p); this.spray.update(t); this.air.update(t, dt); for (let i = this.stirs; i < 8; i++) this.stir[i].w = 0;
  }
  /** The squall rains only where it stands. Once its story has begun the rain goes where she goes, and when she is through, it stops, wherever that is. */
  private keepUp() {
    if (!this.hunt.on && this.hunt.quiet < 0.004) return; const w = this.sq.weather, k = this.storm; for (let i = 0; i < 2; i++) { const o = w[i] as THREE.Mesh, u = (o.material as THREE.ShaderMaterial).uniforms?.k; if (u) u.value = k; o.visible = k > 0.03; }
    if (this.hunt.quiet > 0.004) for (const o of this.sq.columns) { const u = (o.material as THREE.ShaderMaterial).uniforms.k; u.value *= 1 - this.hunt.quiet; o.visible = u.value > 0.004; }
  }
  /** A part of the story begins. */
  private turnTo(a: Act) { const s = this.ship; if (!s) return; if (a === "kraken") { this.kraken.begin(s, this.tall); this.course = this.clear(s); } if (a === "raiders") this.raiders.begin(s, this.tall); if (a === "giant") { this.giant.begin(s, 1, this.tall); this.raiders.scatter(this.giant.g); } if (a === "escape") this.kraken.end(); if (a === "none") { this.blast.t0 = -1e3; this.blast.breath(null, null, 0); this.hunt.swell = this.hunt.swell.filter((q) => !q.blast); this.kraken.end(); this.raiders.end(); this.giant.end(); this.air.clear(); this.threat = this.look = null; } }
  private ship?: Ship; private tall = false; private boil = 0;
  /** The heading with the most open water ahead of it: clear of the whirling part, and of the islands. */
  private clear(s: Ship) { const p = s.root.position; let best = 1e9, to = s.heading; for (let i = 0; i < 32; i++) { const h = (i / 32) * Math.PI * 2, x = Math.sin(h), z = -Math.cos(h); let c = Math.abs(Math.atan2(Math.sin(h - s.heading), Math.cos(h - s.heading))) * 22; for (let l = 60; l < 720; l += 60) { const X = p.x + x * l, Z = p.z + z * l; c += Math.max(0, 170 - Math.hypot(X - this.squall.x, Z - this.squall.z)) * 0.6 + Math.max(0, Math.hypot(X, Z) - 500) * 0.3; } if (c < best) { best = c; to = h; } } return to; }
  private say = (what: string, loud: number) => this.cry?.(what, loud);
  /** Something far off that she should turn her head to: the camera keeps what it is told to look at well to one side, which suits a serpent at arm's length and loses a giant altogether. */
  private aside(q: V, ship: Ship, by = 0.8) { const p = ship.root.position, b = Math.atan2(q.x - p.x, -(q.z - p.z)), o = Math.atan2(Math.sin(b - ship.heading), Math.cos(b - ship.heading)), s = Math.sign(o) || 1, h = b + s * (this.tall ? 0.4 - by * 0.22 : 0.8 - by); return this.far.set(p.x + Math.sin(h) * 200, q.y, p.z - Math.cos(h) * 200); }
  /** Straight ahead, for eyes that have been somewhere else. */
  private ahead(ship: Ship) { const p = ship.root.position, h = ship.heading + (this.tall ? 0.4 : 0.8); return this.far.set(p.x + Math.sin(h) * 200, 10, p.z - Math.cos(h) * 200); }
  /** Looks so far off the bow, to one side or the other. */
  private glance(ship: Ship, yaw: number) { const p = ship.root.position, h = ship.heading + yaw + (Math.sign(yaw) || 1) * (this.tall ? 0.4 : 0.8); return this.far.set(p.x + Math.sin(h) * 200, 10, p.z - Math.cos(h) * 200); }
  /** Each part of the story, as far as it has got. */
  private tell(t: number, dt: number, ship: Ship, waves: Waves, sailing: boolean, calm: boolean) {
    this.ship = ship; const h = this.hunt, a = h.act, T = h.T, p = ship.root.position, k = this.kraken, r = this.raiders, g = this.giant; if (!h.on) return; this.look = this.threat = null;
    if (a === "escape" ? T < 6 : a === "raiders" ? T >= 6.5 && T < 13 : a === "kraken" ? T < 2 || (T > 15.5 && T < 19) : false) this.look = this.ahead(ship);
    if (a === "gathering") { if (T > 1.5 && T < 6.5) this.look = this.aside(this.spines.g.position, ship, 0.4); if (T > 7) ship.speed = damp(ship.speed, 7, 0.5 * smooth(T, 7, 10), dt);
      const u = smooth(T, 7.2, 8.4) * (1 - smooth(T, 9.6, 11)); if (u > 0) { // it is under her now: the sea goes smooth and pale, and lifts
        const l = (8.7 - T) * 25, x = p.x + ship.fx * l, z = p.z + ship.fz * l; this.foam(x, z, 17, 0.42 * u); if (T - dt < 8 && T >= 8) { h.wave(t, p.x + ship.fx * 30, p.z + ship.fz * 30, 24, 3.2); h.knock(calm ? 0 : 0.18); if (!calm) ship.kick(1.8); this.say("kraken", 0.35); } this.boil += dt * 16 * u; while (this.boil > 1) { this.boil -= 1; const e = t * 41.3 + this.boil * 9, R = 13 * Math.abs(Math.sin(e * 1.7)), X = x + Math.cos(e) * R, Z = z + Math.sin(e) * R; this.air.emit(t, X, waves.height(X, Z, t) + 0.2, Z, 0, 1.2, 0, 4, VAPOUR, 2.2); } } }
    if (k.on) {
      k.update(t, dt, ship, waves, this.foam, calm, this.say); if (a === "kraken") { // held: she swings in its grip, and when it lets her go she is pointing at open water
        ship.speed = damp(ship.speed, 1.6, 1.6, dt); { const e = ship.speed * dt * 0.94 * smooth(T, 0.4, 2.5) * (k.free ? 0 : 1); p.x -= ship.fx * e; p.z -= ship.fz * e; } const d = Math.atan2(Math.sin(this.course - ship.heading), Math.cos(this.course - ship.heading)); ship.heading += clamp(d * 0.4, -0.13, 0.13) * smooth(T, 1.5, 4) * dt; this.threat = this.squall; if (T > LET && k.on) k.leave(); if (k.gone) h.done = true; if (k.seen > 0.3) this.look = this.tall ? this.ahead(ship) : this.aside(k.eye, ship, 0.72);
      } else if (k.gone) k.end();
    }
    if (r.on) { r.update(t, dt, ship, waves, calm, this.say, 4.5); if (a === "raiders") { this.threat = r.lead.p; if (T < 6.5) this.look = this.tall ? this.ahead(ship) : this.aside(r.lead.p, ship, 0.62); } }
    if (g.on) { if (a === "clear" || (a === "escape" && h.gone > 0.62)) g.sink(); g.update(t, dt, ship, waves, calm, this.say); if (g.beaten) { h.eased = true; if (a === "giant" && !g.standing) h.done = true; } this.threat = a === "clear" || (a === "escape" && h.gone > 0.55) ? null : g.g.position; if (a === "giant") { const G = g.g.position, b = Math.atan2(G.x - p.x, -(G.z - p.z)), o = Math.atan2(Math.sin(b - ship.heading), Math.cos(b - ship.heading)), both = smooth(T, DRAW - 1.4, DRAW + 0.4) * (g.beaten && !g.fires ? 0 : 1); this.look = both > 0 ? this.glance(ship, (o - Math.sign(o) * 0.36) * (1 - both) + (0.5 * o + Math.sign(o) * 0.04) * both) : this.aside(G, ship, 0.36); /* from the moment it draws breath, both of them: it, and the place it means */ this.saw("spines", g.up > 0.5, dt, 1.6, 0.4); } }
  }
  private door = new V3();
  private attend() { if (this.wall.on) this.door.set(15, 8, 2).applyQuaternion(this.wall.g.quaternion).add(this.wall.g.position); const q = this.serp, D = this.dutch; if (this.hunt.on) return; this.look = q.t > 1 && q.t < 15 ? q.head.position : this.storm > 0.5 && this.spines.g.visible && !this.seen.has("spines") ? this.spines.g.position : D.t > 2 && D.t < 16 ? D.g.position : this.wall.on && this.wall.k > 0.5 && !this.seen.has("sky") ? this.door : null; }
  /** A bearing for the page: where the weather is. */
  pin(v: V) { return v.copy(this.squall).setY(70); }
  clampSea(m: number) { return clamp(m, 0, 1.6); }
}
