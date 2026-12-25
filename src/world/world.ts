import * as THREE from "three";
import { U, bakeNoise, clamp, damp, lerp } from "./shared";
import { Sky } from "./sky";
import { Ocean } from "./ocean";
import { Post } from "./post";
import { Ship } from "./ship";
import { Land } from "./land";
import { Lights } from "./lights";
import { Sound } from "./sound";
import { manager } from "./assets";
import { updateLod } from "./kit";
import { type MoodName } from "./moods";
import { ISLES, isle, type IsleId } from "./layout";
import type { Isle, Shot } from "./isles/common";
import { lagoon } from "./isles/lagoon";
import { fort } from "./isles/fort";
import { graves } from "./isles/graves";
import { forge } from "./isles/forge";
import { pages } from "./isles/pages";
import { harbour } from "./isles/harbour";
import { yard } from "./isles/yard";
import { films } from "./isles/films";
import { Bottle } from "./bottle";
import { captain } from "./crew";
import { Wild } from "./wild";

const BUILD: Record<IsleId, (l: Land) => Promise<Isle>> = { lagoon, fort, graves, forge, pages, harbour, yard, films };
export type Mode = "title" | "sail" | "voyage" | "isle" | "letter";
export type State = { mode: Mode; isle: IsleId | null; item: number; near: IsleId | null };
const COST: Partial<Record<IsleId | "sea", [number, number]>> = { sea: [0.48, 0.54], lagoon: [0.7, 1.1], fort: [0.38, 0.47], yard: [0.62, 0.83], pages: [0.6, 0.77], graves: [0.55, 1.1], films: [0.55, 0.8], forge: [0.55, 0.92], harbour: [0.58, 0.88] };
/** Something with a place on screen: a pin to click. */
export type Pin = { id: string; x: number; y: number; on: boolean; far: number };

/** Starts and stops with no jerk, and never hurries in the middle. */
const ease = (t: number) => t * t * (3 - 2 * t);
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
type Pose = { p: THREE.Vector3; l: THREE.Vector3; fov: number; dof: number };
const pose = (): Pose => ({ p: new THREE.Vector3(), l: new THREE.Vector3(), fov: 40, dof: 0 });

export class World {
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(38, 1, 0.5, 14000);
  r: THREE.WebGLRenderer;
  lights: Lights; sky: Sky; ocean: Ocean; post: Post; ship = new Ship(); land = new Land(); sound = new Sound();
  isles = new Map<IsleId, Isle>(); bottle = new Bottle(); wild = new Wild(); private skipTo?: () => void;
  t = 0; ms = 16; paused = false;
  state: State = { mode: "title", isle: null, item: -1, near: null };
  onState?: (s: State) => void;
  onPins?: (p: Pin[]) => void;
  keys = new Set<string>();
  steer = 0;
  calm = false; // reduced motion
  hold: null | { p: [number, number, number]; l: [number, number, number]; fov?: number; mood?: MoodName; dof?: number; shadow?: number } = null;
  private raf = 0; private last = 0; private ro: ResizeObserver; private scale = 1; private made = new Map<IsleId, Promise<void>>();
  private now = pose(); private from = pose(); private to = pose(); private move = 1; private moveT = 2.6; private shotAt = 0;
  private yaw = 0; private pitch = 0.16; private yawV = 0; private look = new THREE.Vector2(); private lookNow = new THREE.Vector2();
  private push = 0; private radius = 52; private from_ = 52;
  private fade = 0; private fadeTo = 1; private trip = 0; private fv = new THREE.Vector3(); private dead = false;

  constructor(private canvas: HTMLCanvasElement, private quality: "high" | "low" = "high") {
    const hi = quality === "high";
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false, depth: false });
    this.r.toneMapping = THREE.NoToneMapping;
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; // the lens does its own output transform
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    bakeNoise(this.r);
    this.sky = new Sky(this.r, this.scene);
    this.ocean = new Ocean(this.r, hi ? { n: 256, ang: 340, rings: 270, reflScale: 0.36 } : { n: 128, ang: 200, rings: 170, reflScale: 0.3 });
    this.post = new Post(this.r, 2, hi);
    this.scene.add(this.ocean.mesh, this.ship.root, this.bottle.root, this.wild.root); this.wild.thunder = () => this.sound.thunder();
    this.lights = new Lights(this.scene, hi ? 5 : 3);
    this.ocean.u.uLand.value = this.land.depth;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
  }

  async load(onProgress?: (k: number) => void) {
    manager.onProgress = (_u, a, b) => onProgress?.(a / b);
    await Promise.all([this.sky.load("gold"), this.ship.load(), this.crew()]);
    this.sky.set("gold", "gold", 1);
    await this.compile(this.scene);
  }
  private compile(o: THREE.Object3D) { return this.r.compileAsync(o, this.cam, this.scene).catch(() => undefined); }

  /** Puts the captain where the deck is. */
  private async crew() {
    await this.ship.load(); const ray = new THREE.Raycaster(), body = this.ship.body; body.updateMatrixWorld(true); const decks: THREE.Mesh[] = []; body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /deck|aft|hull/.test((m.material as THREE.Material).name)) decks.push(m); });
    const inv = body.matrixWorld.clone().invert(), at = (x: number, z: number) => { const o = new THREE.Vector3(x, 24, z).applyMatrix4(body.matrixWorld); ray.set(o, new THREE.Vector3(0, -1, 0)); const h = ray.intersectObjects(decks, false)[0]; return h ? h.point.applyMatrix4(inv).y : 6; };
    await captain("stand", -0.6, at(-0.6, 15.2), 15.2, Math.PI, body); await captain("hat", 2.0, at(2.0, -12.2), -12.2, Math.PI * 0.86, body);
  }
  /** Brings the rest of the world in while the title is up, one island at a time. */
  async loadRest() { for (const i of ISLES) { if (this.dead) return; await this.loadIsle(i.id); await new Promise((r) => setTimeout(r, 250)); if (i.id === "lagoon") { await this.wild.build(() => new Promise((r) => setTimeout(r, 30))); await this.compile(this.wild.root); } } }

  loadIsle(id: IsleId) {
    let p = this.made.get(id);
    if (!p) this.made.set(id, (p = (async () => {
      void this.sky.load(isle(id).mood);
      const ground = await this.land.load(id), n = ISLES.findIndex((x) => x.id === id);
      const built = await BUILD[id](this.land);
      if (this.dead) return;
      await Promise.all([this.compile(ground), this.compile(built.group)]);
      (this.ocean.u.uLandBox.value as THREE.Vector4[])[n].set(ISLES[n].x, ISLES[n].z, 240, 0);
      this.scene.add(ground, built.group);
      this.isles.set(id, built); this.sort(id, built.group);
    })()));
    return p;
  }

  /** Things too small to make out from another island, so they needn't be drawn from one. */
  private small = new Map<IsleId, { o: THREE.Object3D; on: boolean }[]>(); private away = new Map<IsleId, boolean>();
  private sort(id: IsleId, g: THREE.Group) {
    const list: { o: THREE.Object3D; on: boolean }[] = [], m = new THREE.Matrix4(), v = new THREE.Vector3(); g.updateMatrixWorld(true);
    g.traverse((o) => {
      const e = o as THREE.InstancedMesh; if (!e.isMesh || (e.material as THREE.ShaderMaterial).isShaderMaterial) return; if (e.isInstancedMesh) e.matrixAutoUpdate = false;
      if (!e.geometry.boundingSphere) e.geometry.computeBoundingSphere(); let k = 1; if (e.isInstancedMesh) { k = 0; for (let i = 0; i < Math.min(e.count, 24); i++) { e.getMatrixAt(i, m); k = Math.max(k, v.setFromMatrixScale(m).x); } } else k = v.setFromMatrixScale(e.matrixWorld).x;
      if (e.geometry.boundingSphere!.radius * k < 2.1) list.push({ o, on: true });
    }); this.small.set(id, list);
  }
  private far(id: IsleId, d: number) { const f = d > (this.away.get(id) ? 400 : 430); if (f === !!this.away.get(id)) return; this.away.set(id, f); for (const s of this.small.get(id) ?? []) { if (f) { s.on = s.o.visible; s.o.visible = false; } else s.o.visible = s.on; } }

  resize() {
    const w = this.canvas.clientWidth || 1280, h = this.canvas.clientHeight || 720, hi = this.quality === "high", dpr = window.devicePixelRatio || 1;
    // the page always gets the screen's own pixels; the world behind them is drawn as large as this machine can hold
    const out = Math.min(dpr, hi ? 2 : 1.5, Math.sqrt((hi ? 4.4e6 : 1.6e6) / (w * h))), k = Math.min(out, Math.sqrt((hi ? 4.4e6 : 0.75e6) / (w * h))) * this.scale;
    const W = Math.floor(w * out), H = Math.floor(h * out), iw = Math.min(W, Math.round(w * k)), ih = Math.min(H, Math.round(h * k));
    this.r.setPixelRatio(out); this.r.setSize(w, h, false);
    this.post.setSize(iw, ih, W, H); this.ocean.setSize(iw, ih);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private set(s: Partial<State>) { this.state = { ...this.state, ...s }; this.onState?.(this.state); }

  // ---- what the page can ask for

  /** Cast off: cut to open water, then arrive. */
  async go(id: IsleId, item = -1, quick = false) {
    if (this.state.isle === id && this.state.mode === "isle") return this.show(item);
    const trip = ++this.trip, was = this.state.mode;
    this.set({ mode: "voyage", isle: id, item: -1, near: null });
    const ready = this.loadIsle(id), wait = (s: number) => Promise.race([new Promise<void>((r) => setTimeout(r, s * 1000)), new Promise<void>((r) => (this.skipTo = r))]);
    if (was === "isle" || was === "letter") { this.fadeTo = 0; await wait(0.55); if (trip !== this.trip) return; this.seaRoad(id); this.fadeTo = 1; }
    if (!this.calm && !quick) await wait(was === "title" ? 4.2 : 3.4);
    await ready;
    if (trip !== this.trip) return;
    this.fadeTo = 0; await wait(0.6);
    if (trip !== this.trip) return;
    this.moor(id); if (item >= 0) { this.pick(this.isles.get(id)!.items[item], true); this.set({ item }); } this.fadeTo = 1;
  }
  /** Someone has seen enough open water. */
  skip() { this.skipTo?.(); }
  private seaRoad(id: IsleId) { // between the last island and the next, under full sail
    this.size(this.sizes.get("sea") ?? 1);
    const p = this.ship.root.position, b = isle(id), a = Math.atan2(b.x, -b.z); p.set(b.x * 0.42, 0, b.z * 0.42); this.ship.heading = a; this.ship.speed = this.ship.throttle = 12; this.move = 1; this.shotAt = this.t;
  }
  private moor(id: IsleId) {
    const I = this.isles.get(id)!, g = I.group.position, m = I.moor, s = this.ship;
    s.heading = m.heading; s.root.position.set(g.x + m.x - s.fx * 34, 0, g.z + m.z - s.fz * 34); s.speed = 7; s.throttle = 0; s.rudder = 0;
    this.pick(I.arrive, true);
    this.set({ mode: "isle", isle: id, item: -1 });
    this.size(this.sizes.get(id) ?? this.guess(id)); // behind the fade, where nobody sees it change
  }
  show(n: number) {
    const I = this.state.isle && this.isles.get(this.state.isle); if (!I || this.state.mode !== "isle") return;
    n = n < -1 ? I.items.length - 1 : n >= I.items.length ? -1 : n;
    const s = n < 0 ? I.arrive : I.items[n], g = I.group.position, d = Math.hypot(g.x + s.p[0] - this.cam.position.x, g.z + s.p[2] - this.cam.position.z);
    this.set({ item: n });
    if (this.calm || d > 75) { this.fadeTo = 0; const t = ++this.trip; setTimeout(() => { if (t !== this.trip) return; this.pick(s, true); this.fadeTo = 1; }, 420); }
    else this.pick(s, false, clamp(1.9 + d * 0.036, 2.2, 4.6));
  }
  leave() { // take the wheel
    const t = ++this.trip, s = this.ship, id = this.state.mode === "isle" ? this.state.isle : null;
    const cast = () => { this.yaw = 0; this.pitch = 0.16; s.throttle = 11; this.move = 1; this.shotAt = this.t; this.fadeTo = 1; this.set({ mode: "sail", isle: null, item: -1 }); };
    if (!id) return cast();
    this.fadeTo = 0;
    setTimeout(() => { // clear of the reef, bow to open water
      if (t !== this.trip) return; const c = isle(id), m = this.isles.get(id)!.moor, d = Math.hypot(m.x, m.z) || 1, k = 285 / d;
      s.root.position.set(c.x + m.x * k, 0, c.z + m.z * k); s.heading = Math.atan2(m.x, -m.z); s.speed = 9; s.rudder = 0; this.size(this.sizes.get("sea") ?? 1); cast();
    }, 480);
  }
  /** Leans over the side and fishes it out. */
  letter() {
    if (this.state.mode === "letter") return; const t = ++this.trip, far = this.state.mode === "isle" || this.state.mode === "voyage", s = this.ship;
    this.set({ mode: "letter", isle: null, item: -1, near: null }); this.fadeTo = 0;
    setTimeout(() => { if (t !== this.trip) return; if (far) { s.root.position.set(0, 0, 0); s.heading = 0.9; this.size(this.sizes.get("sea") ?? 1); } s.speed = Math.min(s.speed, 2); const p = s.root.position; this.bottle.root.position.set(p.x + 21, 0, p.z + 40); this.shotAt = this.t; this.fadeTo = 1; }, 480);
  }
  home() { this.trip++; this.fadeTo = 0; const t = this.trip; setTimeout(() => { if (t !== this.trip) return; const s = this.ship; s.root.position.set(0, 0, 0); s.heading = 0.9; s.speed = s.throttle = 3.2; this.shotAt = this.t; this.move = 1; this.fadeTo = 1; this.size(this.sizes.get("sea") ?? 1); this.set({ mode: "title", isle: null, item: -1, near: null }); }, 500); }
  drag(dx: number, dy: number) { this.yawV -= dx * 0.0045; this.pitch = clamp(this.pitch + dy * 0.0022, 0.03, 0.75); }
  pointer(x: number, y: number) { this.look.set(x, y); }

  private pick(s: Shot, cut: boolean, secs = 2.6) {
    const g = this.isles.get(this.state.isle!)!.group.position, wide = this.cam.aspect < 1 ? 1.42 : 1; // stand further back on a phone held upright
    this.from.p.copy(this.now.p).lerp(this.now.l, this.push); this.from.l.copy(this.now.l); this.push = 0; this.from_ = this.radius; this.from.fov = this.now.fov; this.from.dof = this.now.dof;
    this.to.l.set(g.x + s.l[0], s.l[1], g.z + s.l[2]); this.to.p.set(g.x + s.p[0], s.p[1], g.z + s.p[2]).sub(this.to.l).multiplyScalar(s === this.isles.get(this.state.isle!)!.arrive ? 1 : wide).add(this.to.l); if (wide > 1 && s !== this.isles.get(this.state.isle!)!.arrive) this.to.p.y += 0.9; this.to.fov = s.fov ?? 40; this.to.dof = s.dof ?? 0;
    this.move = cut ? 1 : 0; this.moveT = secs; this.shotAt = this.t;
  }

  // ---- every frame

  private helm(dt: number) {
    const s = this.ship, p = s.root.position, m = this.state.mode;
    if (m === "letter") { s.throttle = 0.6; s.rudder = damp(s.rudder, 0, 1, dt); }
    else if (m === "title") { s.throttle = 3.2; s.rudder = damp(s.rudder, Math.sin(this.t * 0.1) * 0.12, 1, dt); if (Math.hypot(p.x, p.z) > 260) s.rudder = damp(s.rudder, 1, 2, dt); } // circles home, well clear of the islands' weather
    else if (m === "sail") {
      const k = this.keys, turn = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0) + this.steer;
      s.rudder = damp(s.rudder, clamp(turn, -1, 1), 1.8, dt);
      s.throttle = k.has("w") || k.has("arrowup") ? 24 : k.has("s") || k.has("arrowdown") ? 2 : 13;
      // the reef wins
      for (const f of [28, 16, 0, -16]) {
        const x = p.x + s.fx * f, z = p.z + s.fz * f;
        for (const i of ISLES) {
          const dx = x - i.x, dz = z - i.z; if (Math.max(Math.abs(dx), Math.abs(dz)) > 232) continue;
          const h = this.land.at(i.id, dx, dz); if (h < -4.2) continue;
          // slide towards deeper water, whichever way that is
          const e = 6, gx = this.land.at(i.id, dx + e, dz) - this.land.at(i.id, dx - e, dz), gz = this.land.at(i.id, dx, dz + e) - this.land.at(i.id, dx, dz - e), g = Math.hypot(gx, gz) || 1, k = clamp((h + 4.2) / 3, 0.15, 2.4) * 22 * dt;
          p.x -= (gx / g) * k; p.z -= (gz / g) * k; s.speed = damp(s.speed, f > 0 ? 1 : 5, 4 * clamp((h + 4.2) / 3, 0.2, 1), dt);
        }
      }
      const R = Math.hypot(p.x, p.z); if (R > 1720) { const home = Math.atan2(-p.x, p.z), e = Math.atan2(Math.sin(home - s.heading), Math.cos(home - s.heading)); s.rudder = clamp(e * 2, -1, 1); }
      let near: IsleId | null = null; for (const i of ISLES) if (Math.hypot(p.x - i.x, p.z - i.z) < 330) near = i.id;
      if (near !== this.state.near) this.set({ near });
    } else if (m === "voyage" && this.state.isle) {
      const b = isle(this.state.isle), want = Math.atan2(b.x - p.x, -(b.z - p.z)), e = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
      s.rudder = damp(s.rudder, clamp(e * 1.6, -1, 1), 2, dt); s.throttle = 16;
    } else { s.throttle = 0; s.rudder = damp(s.rudder, 0, 2, dt); }
  }

  private direct(dt: number) {
    const s = this.ship, p = s.root.position, n = this.now, m = this.state.mode, T = this.t - this.shotAt, sh = (f: number, r: number, y: number, v: THREE.Vector3) => v.set(p.x + s.fx * f - s.fz * r, y, p.z + s.fz * f + s.fx * r), narrow = this.cam.aspect < 1 ? 1.5 : 1;
    this.lookNow.lerp(this.look, 1 - Math.exp(-2.4 * dt));
    let stiff = 2.2; const wantP = this.fv, wantL = this.tl;
    if (m === "title") { // low, into the sun, ship crossing it
      const a = 0.12 * Math.sin(this.t * 0.06) + 0.18; wantP.set(p.x + Math.sin(a) * 66 * narrow, 3.4, p.z + Math.cos(a) * 66 * narrow); wantL.set(p.x - 13 / narrow, 10.5 + (narrow > 1 ? 6 : 0), p.z); n.fov = damp(n.fov, 40, 2, dt); n.dof = 0; stiff = T < 0.1 ? 1e3 : 1.4;
    } else if (m === "letter") { // on its level, the ship out of focus behind it
      const b = this.bottle.root.position; wantP.set(b.x + 0.75, b.y + 0.62, b.z + 2.5); wantL.set(b.x + (narrow > 1 ? 0 : 0.42), b.y + (narrow > 1 ? -0.12 : 0.2), b.z); n.fov = damp(n.fov, 40, 2, dt); n.dof = 1.5; stiff = T < 0.1 ? 1e3 : 5;
      n.p.lerp(wantP, 1 - Math.exp(-stiff * dt)); n.l.lerp(wantL, 1 - Math.exp(-stiff * dt)); this.cam.position.copy(n.p); this.cam.position.y = Math.max(n.p.y, this.ocean.waves.height(n.p.x, n.p.z) + 0.4); this.cam.lookAt(n.l); this.finishCam(); return;
    } else if (m === "sail") {
      this.yaw += this.yawV * dt * 60; this.yawV *= Math.exp(-7 * dt); if (Math.abs(this.steer) + this.keys.size > 0 && !this.wild.look) this.yaw = damp(this.yaw, 0, 0.7, dt);
      const L = this.wild.look; if (L && Math.abs(this.yawV) < 0.004) { const q = turn(s.heading, Math.atan2(L.x - p.x, -(L.z - p.z))); this.yaw = damp(this.yaw, clamp(q - Math.sign(q) * 0.8, -1.7, 1.7), 1.1, dt); } // turn to look, keeping our own masts out of the way
      const a = s.heading + this.yaw + Math.PI, d = 58 * narrow, c = Math.cos(this.pitch); wantP.set(p.x + Math.sin(a) * d * c, 5 + Math.sin(this.pitch) * d, p.z - Math.cos(a) * d * c); wantL.set(p.x + s.fx * 16, 11, p.z + s.fz * 16); n.fov = damp(n.fov, 46 + s.speed * 0.3, 1.5, dt); n.dof = 0; stiff = T < 0.1 ? 1e3 : 3;
    } else if (m === "voyage") { // two set-ups: close along the hull, then wide off the bow
      if (T < 2.1) { sh(-27, 17, 5.2, wantP); sh(30, -3, 9, wantL); n.fov = damp(n.fov, 50, 3, dt); } else { sh(58, 30, 2.6, wantP); sh(0, 0, 11, wantL); n.fov = damp(n.fov, 34, 30, dt); }
      stiff = T < 0.1 || (T > 2.1 && T < 2.2) ? 1e3 : 4; n.dof = 0;
    } else {
      this.move = Math.min(1, this.move + dt / this.moveT);
      const k = ease(this.move), lift = Math.sin(k * Math.PI) ** 2 * Math.min(5, this.from.p.distanceTo(this.to.p) * 0.05);
      n.p.lerpVectors(this.from.p, this.to.p, k); n.p.y += lift;
      // turn the head at an even rate, instead of chasing a point that rushes past
      const A = this.tl.subVectors(this.from.l, this.from.p), a0 = Math.atan2(A.x, A.z), d0 = A.length(), e0 = Math.asin(A.y / d0), B = this.tr.subVectors(this.to.l, this.to.p), d1 = B.length(), e1 = Math.asin(B.y / d1), a = a0 + turn(a0, Math.atan2(B.x, B.z)) * k, e = lerp(e0, e1, k), D_ = lerp(d0, d1, k);
      n.l.set(n.p.x + Math.sin(a) * Math.cos(e) * D_, n.p.y + Math.sin(e) * D_, n.p.z + Math.cos(a) * Math.cos(e) * D_);
      n.fov = lerp(this.from.fov, this.to.fov, k); n.dof = lerp(this.from.dof, this.to.dof, k);
      if (this.move >= 1 || this.calm) { n.p.copy(this.to.p); n.l.copy(this.to.l); n.fov = this.to.fov; n.dof = this.to.dof; }
      // hand-held, and leaning a little towards the pointer
      const D = n.p.distanceTo(n.l), w = this.calm ? 0 : D * 0.012, right = this.tr.subVectors(n.l, n.p).cross(this.cam.up).normalize(), push = (this.push = this.calm ? 0 : 0.057 * (1 - Math.exp(-T * 0.045)));
      this.cam.position.copy(n.p).lerp(n.l, push).addScaledVector(right, Math.sin(this.t * 0.31) * w + this.lookNow.x * D * (this.calm ? 0 : 0.035)); this.cam.position.y += Math.sin(this.t * 0.43) * w * 0.6 - this.lookNow.y * D * (this.calm ? 0 : 0.02);
      const isl = this.state.isle!, c = isle(isl), floor = Math.max(this.land.at(isl, this.cam.position.x - c.x, this.cam.position.z - c.z), 0) + 0.7; this.cam.position.y = Math.max(this.cam.position.y, floor);
      this.cam.lookAt(n.l); this.finishCam(); return;
    }
    const q = 1 - Math.exp(-stiff * dt);
    // follow the ship exactly, ease only the framing
    this.tr.set(s.fx * s.speed * dt, 0, s.fz * s.speed * dt); n.p.add(this.tr).lerp(wantP, q); n.l.add(this.tr).lerp(wantL, q);
    this.cam.position.copy(n.p); this.cam.position.y = Math.max(this.cam.position.y, this.ocean.waves.height(n.p.x, n.p.z) + 1.5) + (this.calm ? 0 : Math.sin(this.t * 0.7) * 0.12);
    this.cam.lookAt(n.l); if (!this.calm) this.cam.rotateZ(Math.sin(this.t * 0.5) * 0.006 + s.rudder * 0.012);
    this.finishCam();
  }
  private tl = new THREE.Vector3(); private tr = new THREE.Vector3();
  /** The log is open on the right, so the picture makes room. */
  reading = false; private sx = 0; private sy = 0;
  private finishCam() {
    const n = this.now, w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, item = this.state.mode === "isle" && this.state.item >= 0, wide = this.cam.aspect > 1.2; // the words stand bottom left, so the subject stands right of centre
    const tx = !wide ? 0 : this.reading ? 0.17 : item ? -0.115 : 0, ty = item ? (wide ? 0.05 : this.reading ? 0 : 0.13) : 0, k = this.fade < 0.05 ? 1 : 0.045; this.sx += (tx - this.sx) * k; this.sy += (ty - this.sy) * k;
    this.cam.fov = n.fov; if (Math.abs(this.sx) + Math.abs(this.sy) > 0.0005) this.cam.setViewOffset(w, h, this.sx * w, this.sy * h, w, h); else if (this.cam.view) this.cam.clearViewOffset(); this.cam.updateProjectionMatrix(); this.post.dof = this.quality === "high" ? n.dof * 0.5 : 0; this.post.focus = this.cam.position.distanceTo(n.l);
  }

  private weather() {
    const s = this.state; if (s.mode === "isle" && s.isle) { const m = isle(s.isle).mood; this.sky.set(m, m, 1); return; }
    const p = this.ship.root.position; let best = 0, m: MoodName = "gold";
    for (const i of ISLES) { if (!this.isles.has(i.id)) continue; const k = 1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - i.x, p.z - i.z), 290, 600); if (k > best) { best = k; m = i.mood; } }
    if (this.wild.storm > best) { best = this.wild.storm; m = "storm"; }
    this.sky.set("gold", m, best);
  }

  step(dt: number) {
    this.t += dt; U.uTime.value = this.t;
    const s = this.ship, h = this.hold;
    if (!h) this.helm(dt);
    s.update(dt, this.t, this.ocean.waves);
    if (h) { this.cam.position.set(...h.p); this.cam.lookAt(...h.l); this.cam.fov = h.fov ?? 38; this.cam.updateProjectionMatrix(); if (h.mood) this.sky.set(h.mood, h.mood, 1); this.post.dof = h.dof ?? 0; this.post.focus = Math.hypot(h.p[0] - h.l[0], h.p[1] - h.l[1], h.p[2] - h.l[2]); }
    else { this.direct(dt); this.weather(); }
    const m = this.sky.now, o = this.ocean;
    o.waves.sea.value = damp(o.waves.sea.value, m.sea, this.fade < 0.05 ? 1e3 : 0.8, dt);
    o.u.uDeep.value.fromArray(m.deep); o.u.uScat.value.fromArray(m.scat); o.u.uShal.value.fromArray(m.shal); o.u.uGlow.value = m.glow; o.u.uClear.value = m.clear;
    o.update(this.t, dt, { x: s.root.position.x, z: s.root.position.z, fx: s.fx, fz: s.fz, speed: s.speed });
    for (const i of this.isles.values()) {
      const d = Math.hypot(i.group.position.x - this.cam.position.x, i.group.position.z - this.cam.position.z), show = d < (this.state.mode === "isle" ? 800 : 1300);
      i.still = this.calm; i.near = THREE.MathUtils.smoothstep(620 - d, 0, 260);
      this.far(i.id, d); if (i.group.visible !== show) i.group.visible = show; // further off, only the land itself is drawn
      if (show) i.update?.(this.t, dt, this.state.isle === i.id ? this.state.item : -1, this.cam.position);
    }
    if (!this.isles.get("fort")?.near) U.uFlash.value = 0; else if (U.uFlash.value > 1.1 && !this.bolt) { this.bolt = true; this.sound.thunder(); } else if (U.uFlash.value < 0.1) this.bolt = false;
    { // the bottle drifts across the opening shot, and round again
      const b = this.bottle, q = b.root.position; if (this.state.mode === "title") { const v = this.tl.copy(q).project(this.cam); if (v.z > 1 || Math.abs(v.x) > 1.35 || Math.hypot(q.x - this.cam.position.x, q.z - this.cam.position.z) > 90) { const p = s.root.position; q.set(p.x + 8 + s.fx * 9, 0, p.z + 41 + s.fz * 9); } } b.root.visible = this.state.mode !== "isle"; if (b.root.visible) b.update(this.t, o.waves); }
    if (!h) this.wild.update(this.t, dt, s, o.waves, this.cam, this.state.mode, this.state.isle, this.calm);
    const inIsle = this.state.mode === "isle" && !h, f = this.fv;
    if (inIsle || h) f.copy(this.cam.position).lerp(h ? this.tl.set(...h.l) : this.now.l, 0.75); else f.copy(s.root.position);
    f.y = Math.max(0, inIsle ? this.now.l.y * 0.5 : 0);
    this.lights.update(this.cam.position, h ? this.tl.set(...h.l) : this.now.l, dt);
    this.radius = h?.shadow ?? (inIsle ? lerp(this.from_, this.state.item < 0 ? 105 : 46, ease(this.move)) : 52);
    this.sky.update(f, this.radius);
    this.fade = damp(this.fade, this.fadeTo, 7, dt); this.post.fade = clamp(this.fade * 1.04 - 0.02, 0, 1);
    this.sound.update(m, s.speed, this.t);
    this.pins();
  }
  private bolt = false;

  private pins() {
    if (!this.onPins) return;
    const out: Pin[] = [], w = this.canvas.clientWidth, h = this.canvas.clientHeight, v = this.tl, s = this.state;
    const put = (id: string, far: number, show: boolean) => { v.project(this.cam); out.push({ id, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, on: show && v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.9, far }); };
    const I = s.mode === "isle" && s.isle ? this.isles.get(s.isle) : undefined;
    if (I) { const g = I.group.position; I.items.forEach((i, n) => { v.set(g.x + i.l[0], i.l[1] + (i.tag ?? 0), g.z + i.l[2]); put("i" + n, 0, s.item < 0 && this.move >= 1); }); }
    if (s.mode === "title" || s.mode === "sail") { const q = this.bottle.root.position; v.set(q.x, q.y + 0.9, q.z); const d = Math.hypot(q.x - this.cam.position.x, q.z - this.cam.position.z); put("bottle", 0, d < 110 && (s.mode === "sail" || this.cam.aspect > 1.2)); }
    if (s.mode === "sail") { this.wild.pin(v); const d = Math.hypot(v.x - this.ship.root.position.x, v.z - this.ship.root.position.z); put("storm", d, d > 120 && this.wild.storm < 0.2); }
    if (s.mode === "sail") for (const i of ISLES) { const d = Math.hypot(i.x - this.ship.root.position.x, i.z - this.ship.root.position.z); v.set(i.x, 74, i.z); put(i.id, d, d > 200); }
    this.onPins(out);
  }

  draw() {
    const { r, scene, cam, ocean } = this;
    cam.updateMatrixWorld();
    updateLod(cam.position);
    this.sky.dome.visible = ocean.mesh.visible = false;
    ocean.reflect(scene, cam);
    this.sky.dome.visible = ocean.mesh.visible = true;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true; // once a frame, and every frame: a hull that has moved past its own shadow goes dark
    r.setRenderTarget(this.post.scene);
    r.clear();
    r.render(scene, cam);
    this.post.render(cam, this.sky.now, this.sky.sun);
  }

  /**
   * Drops the resolution, never the frame rate. Counts slow frames, since a median hides one stutter in three.
   * Each place remembers its own size. It is set behind the fade, and can only fall while you are looking.
   */
  private judge(gap: number) {
    const k = this.state.mode === "isle" ? this.state.isle! : "sea", floor = this.quality === "high" ? 0.5 : 0.75;
    if (this.fade < 0.95 || gap > 250) return;
    if (k !== this.place) { this.place = k; this.gaps.length = 0; }
    const g = this.gaps; g.push(gap); if (g.length < 50) return;
    const slow = g.filter((x) => x > 21).length / g.length, s = this.scale; g.length = 0; this.sizes.set(k, s);
    if (slow > 0.18) { const v = Math.max(floor, s - (slow > 0.5 ? 0.16 : 0.08)); this.sizes.set(k, v); this.size(v); }
    else if (slow < 0.02 && s < 1) this.sizes.set(k, Math.min(1, s + 0.08)); // for next time
  }
  /**
   * First visit: go by how long the opening shot took this machine. Each place costs so much however small it is drawn,
   * and so much more by the pixel. Both were measured against that shot.
   */
  private guess(id: IsleId | "sea") {
    const [fixed, px] = COST[id] ?? [0.5, 0.7], left = 19.5 / this.bench - fixed; // both halves of a frame overlap, so 19.5 here still shows every 16.7
    return clamp(Math.sqrt(Math.max(0.01, left / px)), this.quality === "high" ? 0.5 : 0.75, 1);
  }
  private bench = 5;
  private time() { // the GPU's own time for a frame, since a screen only ever shows 16.7
    const gl = this.r.getContext(), px = new Uint8Array(4), go = () => { this.step(1 / 60); this.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    go(); go(); let best = 99; for (let i = 0; i < 4; i++) { const t = performance.now(); go(); best = Math.min(best, performance.now() - t); } this.bench = best; this.sizes.set("sea", this.guess("sea")); this.size(this.guess("sea"));
  }
  private size(v: number) { if (Math.abs(v - this.scale) > 0.01) { this.scale = v; this.resize(); } }
  private gaps: number[] = []; private sizes = new Map<string, number>(); private place = "sea";

  start() {
    const f = (now: number) => {
      this.raf = requestAnimationFrame(f);
      const gap = now - this.last, dt = Math.min(0.08, gap / 1000 || 0.016);
      this.last = now;
      if (this.paused) return;
      if (gap < 250) this.ms = this.ms * 0.95 + gap * 0.05;
      this.step(dt);
      this.draw();
      this.judge(gap);
    };
    this.ship.heading = 0.9; this.ship.speed = 3.2; this.shotAt = this.t; this.time();
    this.raf = requestAnimationFrame(f);
  }

  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.dispose(); this.r.dispose(); }
}

