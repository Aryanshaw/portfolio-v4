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
import { breath, pack, warm } from "./warm";
import { distant, settle, updateLod } from "./kit";
import { type MoodName } from "./moods";
import { HALF, ISLES, isle, type IsleId } from "./layout";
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
import { captain, captainAt, updateCrew } from "./crew";
import { Wild } from "./wild";
import { omen } from "./squall";
import { Hands } from "./hands";
import { halo } from "./isles/common";

const BUILD: Record<IsleId, (l: Land) => Promise<Isle>> = { lagoon, fort, graves, forge, pages, harbour, yard, films };
export type Mode = "title" | "sail" | "voyage" | "isle" | "letter";
/** What the story of the storm may ask of the camera and the sea. Any of it may be missing. */
export type State = { mode: Mode; isle: IsleId | null; item: number; near: IsleId | null };
/** Something with a place on screen: a pin to click. */
export type Pin = { id: string; x: number; y: number; on: boolean; far: number };

/** Never less than either, and no corner where one takes over from the other. */
const above = (a: number, b: number, k: number) => 0.5 * (a + b + Math.sqrt((a - b) ** 2 + k * k));
/** Where the hull is felt: along the keel, and out to each bilge. */
const PROBES = [[24, 0], [17, 0], [8, 4.4], [8, -4.4], [-4, 4.6], [-4, -4.6], [-17, 3.6], [-17, -3.6]];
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
  isles = new Map<IsleId, Isle>(); hands: Hands; bottle = new Bottle(); wild = new Wild(); private skipTo?: () => void;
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
    this.r.debug.checkShaderErrors = process.env.NODE_ENV !== "production"; // asking a shader whether it compiled makes the page wait for the answer
    this.r.toneMapping = THREE.NoToneMapping;
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; // the lens does its own output transform
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    bakeNoise(this.r);
    this.sky = new Sky(this.r, this.scene, hi);
    this.ocean = new Ocean(this.r, hi ? { n: 256, ang: 240, step: 0.032, wide: 4.6, reflScale: 0.36 } : { n: 128, ang: 190, step: 0.042, wide: 7, reflScale: 0.3 });
    this.post = new Post(this.r, 0, hi, this.ocean);
    this.scene.add(this.ocean.mesh, this.ship.root, this.bottle.root, this.wild.root); this.wild.thunder = (near) => this.sound.thunder(near > 0.55); this.wild.cry = (what, loud) => this.voice(what, loud); this.wild.folk.voice = (what, loud) => this.sound.folk(what, loud); this.ocean.stir = this.wild.stir; this.wild.folk.ring = (x, z, wide) => this.ocean.ring(this.t, x, z, wide);
    this.ocean.u.uBot.value = this.bottle.lie; this.lights = new Lights(this.scene, hi ? 5 : 3); this.hands = new Hands(this, halo(0xffa552, 1, 0.9));
    this.ocean.u.uLand.value = this.land.depth;
    this.land.sea = (id, x, z) => { const i = isle(id); return this.ocean.waves.height(i.x + x, i.z + z); };
    this.ocean.waves.ground = (x, z) => { for (const i of ISLES) if (Math.abs(x - i.x) < HALF && Math.abs(z - i.z) < HALF) return this.isles.has(i.id) ? this.land.at(i.id, x - i.x, z - i.z) : -60; return -60; };
    settle(this.scene, false); // or it would tell everything under it, every frame, that it had moved
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
  }

  async load(onProgress?: (k: number) => void) {
    manager.onProgress = (_u, a, b) => onProgress?.(a / b);
    await Promise.all([this.sky.load("gold"), this.ship.load(), this.crew().catch((e) => console.error(e))]); // she can sail without him
    this.sky.set("gold", "gold", 1);
    await this.compile(this.scene); await pack(this.r, this.scene);
  }
  private compile(o: THREE.Object3D) { return this.r.compileAsync(o, this.cam, this.scene).catch(() => undefined); }

  private aboard?: THREE.Object3D; // there is only one of him: ashore, he is not on the ship
  /** Puts the captain where the deck is. */
  private async crew() {
    await this.ship.load(); const ray = new THREE.Raycaster(), body = this.ship.body; body.updateMatrixWorld(true); const decks: THREE.Mesh[] = []; body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /deck/.test((m.material as THREE.Material).name)) decks.push(m); });
    const inv = body.matrixWorld.clone().invert(), at = (x: number, z: number) => { const o = new THREE.Vector3(x, 24, z).applyMatrix4(body.matrixWorld); ray.set(o, new THREE.Vector3(0, -1, 0)); const h = ray.intersectObjects(decks, false)[0]; return h ? h.point.applyMatrix4(inv).y : 6; };
    this.aboard = await captain("hat", -0.6, at(-0.6, 15.2), 15.2, Math.PI, body, at);
  }
  /** Brings the rest of the world in while the title is up, one island at a time. */
  async loadRest() { void this.bottle.hand(); for (const i of ISLES) { if (this.dead) return; try { await this.loadIsle(i.id); } catch (e) { console.error(e); continue; } await new Promise((r) => setTimeout(r, 60)); if (i.id === "lagoon") { await this.wild.build(() => new Promise((r) => setTimeout(r, 30))); this.wild.root.traverse((o) => { if (o.layers.mask === 4) this.post.over.push(o); }); await this.compile(this.wild.root); await pack(this.r, this.wild.root, () => this.dead); await this.wild.warm(() => new Promise((r) => setTimeout(r, 40))); } } }

  loadIsle(id: IsleId) {
    let p = this.made.get(id);
    if (!p) this.made.set(id, (p = (async () => {
      void this.sky.load(isle(id).mood);
      const ground = await this.land.load(id), n = ISLES.findIndex((x) => x.id === id);
      const built = await BUILD[id](this.land);
      if (this.dead) return;
      await Promise.all([this.compile(ground), this.compile(built.group)]);
      const gone = () => this.dead; await breath(); this.sky.prime(isle(id).mood); if (id === "fort") this.sky.prime("gale"); for (const o of [ground, built.group]) await warm(this.r, this.scene, this.cam, o, gone); if (this.dead) return;
      (this.ocean.u.uLandBox.value as THREE.Vector4[])[n].set(ISLES[n].x, ISLES[n].z, 240, 0);
      this.scene.add(ground, built.group); built.group.traverse((o) => { if (o.layers.mask === 4) this.post.over.push(o); });
      this.isles.set(id, built); this.sort(id, built.group); this.solid(id, built.group); settle(ground); settle(built.group);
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
      const R = e.geometry.boundingSphere!.radius * k, n = (e.geometry.index?.count ?? 0) / 3; if (R < 2.1) list.push({ o, on: true });
      if (n > 1200 && (R < 0.9 || (e.isInstancedMesh && e.count > 15 && R < 3))) o.layers.disable(1); if (n > 2500 && R < 0.5) o.castShadow = false; // a lantern's every rivet, in a ripple or a shadow a hand wide
    }); this.small.set(id, list); void distant(g, 400, new Set(list.map((s) => s.o)), breath).then((f) => { if (this.dead) return; this.massed.set(id, f); if (this.away.get(id)) f(true); });
  }
  private massed = new Map<IsleId, (far: boolean) => void>();
  private far(id: IsleId, d: number) { const f = d > (this.away.get(id) ? 400 : 430); if (f === !!this.away.get(id)) return; this.away.set(id, f); this.massed.get(id)?.(f); for (const s of this.small.get(id) ?? []) { if (f) { s.on = s.o.visible; s.o.visible = false; } else s.o.visible = s.on; } }

  resize() {
    const w = this.canvas.clientWidth || 1280, h = this.canvas.clientHeight || 720, hi = this.quality === "high", dpr = window.devicePixelRatio || 1;
    // the page always gets the screen's own pixels, up to five million of them; the world is drawn as large as this machine can hold, and filled in to that size over a few frames
    const out = Math.min(dpr, 2, Math.sqrt((hi ? 5e6 : 1.6e6) / (w * h))), W = Math.floor(w * out), H = Math.floor(h * out), k = Math.min(1, Math.sqrt((hi ? 2e6 : 0.9e6) / (W * H)) * this.scale), iw = Math.round(W * k), ih = Math.round(H * k);
    U.uPx.value = 1 / ih;
    this.r.setPixelRatio(out); this.r.setSize(w, h, false);
    this.post.setSize(iw, ih, W, H); this.ocean.setSize(iw, ih);
    const was = this.cam.aspect; this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    if (was < 1 !== w < h && this.state.mode === "isle") { const I = this.isles.get(this.state.isle!); if (I) this.pick(I.items[this.state.item] ?? I.arrive, true); } // a phone turned round is a different frame, so every shot is set up again
  }

  private set(s: Partial<State>) { this.state = { ...this.state, ...s }; this.onState?.(this.state); }

  // ---- what the page can ask for

  /** Cast off: cut to open water, then arrive. */
  async go(id: IsleId, item = -1, quick = false) {
    if (this.state.isle === id && this.state.mode === "isle") return this.show(item);
    const trip = ++this.trip, was = this.state.mode === "voyage" && this.held_ ? "isle" : this.state.mode;
    this.set({ mode: "voyage", isle: id, item: -1, near: null });
    const sky = this.sky.settled; this.skyFrom = sky ?? this.sky.mostly; this.skyTo = isle(id).mood; this.skyK = 0; this.skyHold = !sky; this.held_ = was === "isle"; // the weather turns inside the fog, never in plain sight; caught between two, it holds still until the bank has closed
    const ready = this.loadIsle(id), wait = (s: number) => Promise.race([new Promise<void>((r) => setTimeout(r, s * 1000)), new Promise<void>((r) => (this.skipTo = r))]);
    const shut = async (rate: number) => { this.fadeTo = 0; this.fadeRate = quick || this.calm ? 9 : rate; while (this.fade > 0.05 && trip === this.trip && !this.dead) { if (this.fade < 0.2) this.fadeRate = Math.max(this.fadeRate, 7); await new Promise((r) => setTimeout(r, 15)); } }; // the last of it goes quickly: by then there is nothing left to see
    if (was === "isle" || was === "letter" || !sky) { await shut(3.4); if (trip !== this.trip) return; this.skyHold = this.held_ = false; if (sky || was === "isle") this.seaRoad(id); this.mist = 0.56; this.fadeTo = 1; this.fadeRate = 2.8; }
    this.mistTo = 0.45; this.turning = true;
    if (!this.calm && !quick) await wait(was === "title" ? 4.4 : 3.6);
    await ready;
    if (trip !== this.trip) return;
    await shut(3.4); // the bank closes over her, and stays shut until the island is there and its weather has settled
    if (trip !== this.trip) return;
    this.skyK = 1; this.turning = false; this.mist = this.mistTo = 0; this.fadeRate = 1.25;
    this.moor(id); if (item >= 0) { this.pick(this.isles.get(id)!.items[item], true); this.set({ item }); } this.fadeTo = 1;
  }
  /** Someone has seen enough open water. */
  skip() { this.skipTo?.(); }
  private seaRoad(id: IsleId) { // between the last island and the next, under full sail
    this.size(this.sizes.get("sea") ?? this.first);
    const p = this.ship.root.position, b = isle(id), a = Math.atan2(b.x, -b.z); p.set(b.x * 0.42, 0, b.z * 0.42); this.ship.heading = a; this.ship.speed = this.ship.throttle = 12; this.move = 1; this.shotAt = this.t;
  }
  private moor(id: IsleId) {
    const I = this.isles.get(id)!, g = I.group.position, m = I.moor, s = this.ship;
    s.heading = m.heading; s.root.position.set(g.x + m.x - s.fx * 34, 0, g.z + m.z - s.fz * 34); s.speed = 7; s.throttle = 0; s.rudder = 0;
    this.pick(I.arrive, true);
    this.set({ mode: "isle", isle: id, item: -1 });
    this.size(this.sizes.get(id) ?? this.first); // behind the fade, where nobody sees it change
  }
  show(n: number) {
    if (this.scrub) { this.scrub = false; this.from_ = this.radius; }
    const I = this.state.isle && this.isles.get(this.state.isle); if (!I || this.state.mode !== "isle") return;
    n = n < -1 ? I.items.length - 1 : n >= I.items.length ? -1 : n;
    const s = n < 0 ? I.arrive : I.items[n], g = I.group.position, d = Math.hypot(g.x + s.p[0] - this.cam.position.x, g.z + s.p[2] - this.cam.position.z);
    this.set({ item: n });
    if (this.calm || d > 75) { this.fadeTo = 0; this.fadeRate = 6; const t = ++this.trip; setTimeout(() => { if (t !== this.trip) return; this.pick(s, true); this.fadeTo = 1; this.fadeRate = 2.6; }, 620); }
    else this.pick(s, false, clamp(1.9 + d * 0.036, 2.2, 4.6));
  }
  /** Where the page has been scrolled to: -1 is the arrival, 0 the first thing, and so on. Past the last one, `over` fills up and the ship sails on. */
  onScroll?: (q: number, over: number, way: number) => void;
  private scrub = false; private q = -1; private qTo = -1; private over = 0; private wheelAt = -9; private way = 0; private edge = false; private root = -1; private peak = 0; private last_ = -9;
  private get sights() { return this.state.isle ? this.isles.get(this.state.isle)?.items.length ?? 0 : 0; }
  /** Turns the wheel by so many things: 1 is one whole step. Returns true when the visitor has scrolled clean off the end. */
  scroll(d: number): boolean {
    const m = this.state.mode;
    if (m === "sail") { this.reach = clamp(this.reach * (1 + d * 0.5), 0.6, 1.9); return false; }
    if (m === "title") { this.over = clamp(this.over + d, 0, 1); this.wheelAt = this.t; this.onScroll?.(-1, this.over, 1); if (this.over >= 1) { this.over = 0; return true; } return false; }
    if (m !== "isle" || this.fade < 0.6) return false;
    const n = this.sights;
    if (this.calm) { this.way += d; if (Math.abs(this.way) > 0.5) { const to = this.state.item + Math.sign(this.way); this.way = 0; if (to >= n) return true; if (to >= -1) this.show(to); } return false; }
    const rested = !this.scrub && this.state.item === n - 1; // a flick that arrives here ends here: only a new one, begun at rest, sails on
    if (!this.scrub) { if (this.move < 1) { this.moveT = Math.min(this.moveT, 1.3); return false; } this.scrub = true; this.q = this.qTo = this.state.item; }
    const hard = Math.abs(d); if (!this.finger && (this.t - this.wheelAt > 0.3 || Math.sign(d) !== Math.sign(this.way))) { this.root = Math.round(this.q); this.peak = 0; } // one push of the hand goes one thing on, however far it coasts; a wheel that is still being turned when it gets there goes on
    else if (Math.abs(this.q - this.root) > 0.94 && hard > this.peak * 0.6) { this.root = Math.round(this.q); this.peak = 0; } this.peak = Math.max(this.peak, hard);
    this.way = d; this.wheelAt = this.t; const to = d > 0 ? Math.min(this.qTo + d, Math.max(this.root + 1, this.qTo)) : Math.max(this.qTo + d, Math.min(this.root - 1, this.qTo));
    if (this.qTo + d > n - 1 && this.root >= n - 1) { if (this.t - this.last_ > 0.35) this.edge = rested; if (this.edge) this.over = clamp(this.over + d * 0.8, 0, 1); this.last_ = this.t; this.qTo = n - 1; if (this.over >= 1) { this.over = 0; this.scrub = false; this.q = this.qTo = n - 1; this.move = 1; return true; } }
    else { this.last_ = this.t; this.edge = false; this.over = d < 0 ? 0 : this.over; this.qTo = clamp(to, -1, n - 1); }
    return false;
  }
  /** A finger goes down, or comes up. However far it slides, that is one push. */
  grip(on: boolean) { this.finger = on; if (on) { this.root = Math.round(this.scrub ? this.q : this.state.item); this.peak = 1e9; } }
  private finger = false;
  private stand(n: number, o: Pose) { const I = this.isles.get(this.state.isle!)!, g = I.group.position, s = this.upright(n < 0 ? I.arrive : I.items[n]), wide = this.cam.aspect < 1 && n >= 0 ? 1.42 : 1; o.l.set(g.x + s.l[0], s.l[1], g.z + s.l[2]); o.p.set(g.x + s.p[0], s.p[1], g.z + s.p[2]).sub(o.l).multiplyScalar(wide).add(o.l); if (wide > 1) o.p.y += 0.9; o.fov = s.fov ?? 40; o.dof = s.dof ?? 0; }
  /** The camera follows the scroll along the road between two shots, and comes to rest at one of them. */
  private rolling(dt: number) {
    const idle = this.t - this.wheelAt;
    if (this.over > 0 && idle > 0.7) this.over = Math.max(0, this.over - dt * 1.6);
    if (this.scrub) {
      if (idle > 0.16) { const f = this.qTo - Math.floor(this.qTo), k = this.way > 0 ? 0.08 : 0.92; this.qTo = damp(this.qTo, f > k ? Math.ceil(this.qTo - 1e-6) : Math.floor(this.qTo + 1e-6), 7, dt); }
      this.q = damp(this.q, this.qTo, 5.5, dt); const near = Math.round(this.q) + 0;
      if (Math.abs(this.q - near) < 0.0015 && Math.abs(this.qTo - near) < 0.004) { this.q = this.qTo = near; this.scrub = false; }
      const i = Math.min(Math.floor(this.q), this.sights - 1), f = this.q - i; this.stand(i, this.from); this.stand(Math.min(i + 1, this.sights - 1), this.to); if (!this.scrub) { this.stand(near, this.to); this.stand(near, this.from); }
      const far = this.from.p.distanceTo(this.to.p) > 75; this.veil = far ? clamp(1.07 - Math.abs(f - 0.5) * 3.4, 0, 1) : 0; this.move = this.scrub ? (far ? (f < 0.5 ? f * 0.3 : 1 - (1 - f) * 0.3) : f) : 1; // a long road goes through the fog
      this.radius = lerp(i < 0 ? 105 : 46, i + 1 < 0 ? 105 : 46, f); this.from_ = i < 0 ? 105 : 46; if (near !== this.state.item) this.set({ item: near }); this.push = damp(this.push, 0, 4, dt); this.shotAt = this.t;
    } else { this.q = this.state.mode === "isle" ? this.state.item : -1; this.veil = 0; }
    this.onScroll?.(this.q, this.over, this.way);
  }
  private veil = 0; private reach = 1;
  leave() { // take the wheel
    this.mistTo = 0; this.turning = false; this.fadeRate = 3.4;
    const t = ++this.trip, s = this.ship, id = this.state.mode === "isle" ? this.state.isle : null;
    const cast = () => { this.yaw = 0; this.pitch = 0.16; s.throttle = 11; this.move = 1; this.shotAt = this.t; this.fadeTo = 1; this.set({ mode: "sail", isle: null, item: -1 }); };
    if (!id) return cast();
    this.fadeTo = 0;
    setTimeout(() => { // clear of the reef, bow to open water
      if (t !== this.trip) return; const c = isle(id), m = this.isles.get(id)!.moor, d = Math.hypot(m.x, m.z) || 1, k = 285 / d;
      s.root.position.set(c.x + m.x * k, 0, c.z + m.z * k); s.heading = Math.atan2(m.x, -m.z); s.speed = 9; s.rudder = 0; this.size(this.sizes.get("sea") ?? this.first); cast();
    }, 900);
  }
  /** Leans over the side and fishes it out. */
  letter() {
    if (this.state.mode === "letter") return; const t = ++this.trip, far = this.state.mode === "isle" || this.state.mode === "voyage", s = this.ship;
    this.set({ mode: "letter", isle: null, item: -1, near: null }); this.fadeTo = 0; this.mistTo = 0; this.turning = false; this.fadeRate = far ? 3.4 : 5;
    setTimeout(() => { if (t !== this.trip) return; if (far) { s.root.position.set(0, 0, 0); s.heading = 0.9; this.size(this.sizes.get("sea") ?? this.first); } s.speed = Math.min(s.speed, 2); const p = s.root.position; this.bottle.root.position.set(p.x + 21, 0, p.z + 40); void this.bottle.ink().then(() => { if (t !== this.trip) return; this.shotAt = this.t; this.fadeTo = 1; }); }, far ? 900 : 700);
  }
  home() { this.trip++; this.fadeTo = 0; this.mistTo = 0; this.turning = false; this.fadeRate = 3.4; const t = this.trip; setTimeout(() => { if (t !== this.trip) return; const s = this.ship; s.root.position.set(0, 0, 0); s.heading = 0.9; s.speed = s.throttle = 3.2; this.yaw = this.yawV = 0; this.shotAt = this.t; this.move = 1; this.fadeTo = 1; this.size(this.sizes.get("sea") ?? this.first); this.set({ mode: "title", isle: null, item: -1, near: null }); }, 900); }
  /** The picture is pulled round by hand. At sea and in the opening shot you swing round the ship; ashore you turn your head where you stand, all the way round if you like. */
  drag(dx: number, dy: number) {
    const m = this.state.mode; if (m === "voyage" || m === "letter") return;
    if (m === "isle") { const k = (this.cam.fov * Math.PI) / 180 / (this.canvas.clientHeight || 800); this.gaze.vx = dx * k; this.gaze.vy = dy * k; this.gaze.x += dx * k; this.gaze.y = clamp(this.gaze.y + dy * k, -0.9, 0.7); this.gaze.t = this.t; }
    else { this.yaw -= dx * 0.005; this.yawV = -dx * 0.005; this.pitch = clamp(this.pitch + dy * 0.0022, 0.03, 0.75); this.gaze.t = this.t; }
  }
  /** Which way the head is turned from the framing, how fast it is still going, and when it was last touched. */
  gaze = { x: 0, y: 0, vx: 0, vy: 0, t: -99, held: false };
  private glance(dt: number) {
    const g = this.gaze; if (g.held) { g.t = this.t; return; }
    if (this.t - g.t < 1.2) { g.x += g.vx * dt * 60; g.y = clamp(g.y + g.vy * dt * 60, -0.9, 0.7); g.vx *= Math.exp(-4 * dt); g.vy *= Math.exp(-4 * dt); return; } // a flick carries on a little
    if (this.t - g.t < 4 && !this.scrub) return; g.vx = g.vy = 0; if (Math.abs(g.x) > Math.PI) g.x -= Math.sign(g.x) * Math.PI * 2; const k = this.scrub ? 3 : 1.1; g.x = damp(g.x, 0, k, dt); g.y = damp(g.y, 0, k, dt); if (Math.abs(g.x) + Math.abs(g.y) < 1e-4) g.x = g.y = 0; // then the shot is found again
  }
  pointer(x: number, y: number, touch = false) { this.look.set(x, y); this.hands.move(x, y, touch); }
  /** Height of the ground under a place in the world, far under the sea where there is none. */
  ground(x: number, z: number) { return this.ocean.waves.ground(x, z); }
  dark(k: Record<string, number>) { const i = this.state.isle; return i ? k[isle(i).mood] ?? 0 : 0; }
  /** What a map needs to know. */
  get bearings() { const p = this.ship.root.position; return { x: p.x, z: p.z, heading: this.ship.heading, yaw: this.yaw, storm: this.wild.squall }; }
  private ray = new THREE.Raycaster(); private hit = new THREE.Vector2();
  /** Is he under the pointer? Same coordinates as pointer(). */
  /** In the thick of it a click is a shot, whatever else is under the pointer. */
  private get fighting() { return this.state.mode === "sail" && this.wild.act !== "none"; }
  onCaptain(x: number, y: number) { if (this.fighting || this.state.mode === "voyage" || this.state.mode === "letter" || this.fade < 0.9) return false; this.ray.setFromCamera(this.hit.set(x, y), this.cam); return captainAt(this.ray.ray); }
  /** The bottle under the pointer opens the letter. */
  onBottle(x: number, y: number) { const m = this.state.mode; if (this.fighting || (m !== "title" && m !== "sail") || this.fade < 0.9) return false; this.ray.setFromCamera(this.hit.set(x, y), this.cam); return this.bottle.under(this.ray.ray); }
  /** The ship herself, from the opening shot: take the wheel. */
  onShip(x: number, y: number) { if (this.state.mode !== "title" || this.fade < 0.9) return false; this.ray.setFromCamera(this.hit.set(x, y), this.cam); return this.ship.under(this.ray.ray); }
  /** Is the drake under the pointer? A stare annoys it, a press annoys it at once. */
  onDrake(x: number, y: number, press = false) { if (this.state.mode !== "isle" || this.state.isle !== "forge" || this.fade < 0.9) return false; this.ray.setFromCamera(this.hit.set(x, y), this.cam); return this.wild.drake.over(this.ray.ray, press); }

  /** The same shot for a phone held upright, where it has one of its own. */
  private upright(s: Shot) { return this.cam.aspect < 0.8 && s.tall ? { ...s, ...s.tall } : s; }
  private pick(shot: Shot, cut: boolean, secs = 2.6) {
    const I = this.isles.get(this.state.isle!)!, g = I.group.position, s = this.upright(shot), wide = this.cam.aspect < 1 && shot !== I.arrive ? 1.42 : 1; // stand further back on a phone held upright
    this.from.p.copy(this.now.p).lerp(this.now.l, this.push); this.from.l.copy(this.now.l); this.push = 0; this.from_ = this.radius; this.from.fov = this.now.fov; this.from.dof = this.now.dof;
    this.to.l.set(g.x + s.l[0], s.l[1], g.z + s.l[2]); this.to.p.set(g.x + s.p[0], s.p[1], g.z + s.p[2]).sub(this.to.l).multiplyScalar(wide).add(this.to.l); if (wide > 1) this.to.p.y += 0.9; this.to.fov = s.fov ?? 40; this.to.dof = s.dof ?? 0;
    this.move = cut ? 1 : 0; this.moveT = secs; this.shotAt = this.t; this.over = 0; if (cut) { this.scrub = false; this.gaze.x = this.gaze.y = this.gaze.vx = this.gaze.vy = 0; } else this.gaze.t = -99;
  }

  // ---- every frame

  private held = new THREE.Vector3(); private heldH = 0; private stuck = 0; private lag = new THREE.Vector3(); private hulks = new Map<IsleId, { m: THREE.Matrix4; b: THREE.Box3; k: number }[]>();
  /** Notes the ships that lie at an island, as boxes. */
  private solid(id: IsleId, g: THREE.Group) { const l: { m: THREE.Matrix4; b: THREE.Box3; k: number }[] = [], q = new THREE.Matrix4(); g.updateMatrixWorld(true); g.traverse((o) => { const e = o as THREE.InstancedMesh; if (!e.isMesh || !/dutch_ship\w*hull/.test((e.material as THREE.Material).name)) return; e.geometry.computeBoundingBox(); for (let i = 0; i < (e.isInstancedMesh ? e.count : 1); i++) { const w = e.matrixWorld.clone(); if (e.isInstancedMesh) { e.getMatrixAt(i, q); w.multiply(q); } l.push({ m: w.clone().invert(), b: e.geometry.boundingBox!, k: w.getMaxScaleOnAxis() }); } }); this.hulks.set(id, l);
    // cliffs that stand out over deep water: every four metres of them the map of the ground knows nothing about
    const c = isle(id), v = new THREE.Vector3(), set = new Set<number>(); g.traverse((o) => { const e = o as THREE.InstancedMesh; if (!e.isMesh || e.isInstancedMesh || (e.material as THREE.ShaderMaterial).isShaderMaterial) return; const p = e.geometry.getAttribute("position"), M = e.matrixWorld.elements; if (p.count < 400) return; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const y = M[1] * v.x + M[5] * v.y + M[9] * v.z + M[13]; if (y < -1.5 || y > 9) continue; const x = M[0] * v.x + M[4] * v.y + M[8] * v.z + M[12] - c.x, z = M[2] * v.x + M[6] * v.y + M[10] * v.z + M[14] - c.z; if (Math.abs(x) < 230 && Math.abs(z) < 230 && this.land.at(id, x, z) < -1) set.add(Math.round(x / 4 + 64) * 128 + Math.round(z / 4 + 64)); } }); this.stacks.set(id, set); }
  private stacks = new Map<IsleId, Set<number>>();
  /** The sea bed as a hull knows it, in an island's own metres: ground, and whatever floats there. */
  private bed(id: IsleId, x: number, z: number) { let h = this.land.at(id, x, z); const c = isle(id), T = this.stacks.get(id); if (T?.size) { const a = Math.round(x / 4 + 64), b = Math.round(z / 4 + 64); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (T.has((a + i) * 128 + b + j)) h = Math.max(h, 0.8 - 0.8 * Math.hypot(x - (a + i - 64) * 4, z - (b + j - 64) * 4)); } for (const s of this.hulks.get(id) ?? []) { const v = this.tr.set(c.x + x, 1, c.z + z).applyMatrix4(s.m), d = Math.hypot(Math.max(s.b.min.x - v.x, 0, v.x - s.b.max.x), Math.max(s.b.min.z - v.z, 0, v.z - s.b.max.z)) * s.k, i = d > 0 ? 0 : Math.min(v.x - s.b.min.x, s.b.max.x - v.x, v.z - s.b.min.z, s.b.max.z - v.z) * s.k; h = Math.max(h, d < 9 ? -0.6 - d * 0.8 + i : -60); } return h; }
  /** The highest ground anywhere under her. */
  private shoal(px: number, pz: number) { const s = this.ship; let h = -60; for (const i of ISLES) { if (Math.max(Math.abs(px - i.x), Math.abs(pz - i.z)) > 262) continue; for (const [f, r] of PROBES) { const x = px + s.fx * f - s.fz * r - i.x, z = pz + s.fz * f + s.fx * r - i.z; if (Math.max(Math.abs(x), Math.abs(z)) < 232) h = Math.max(h, this.bed(i.id, x, z)); } } return h; }

  private track: THREE.Vector3[] = []; private towed = 0;
  private helm(dt: number) {
    const s = this.ship, p = s.root.position, m = this.state.mode; if (m !== "sail") s.rush = Math.max(0, s.rush - dt);
    if (m === "letter") { s.throttle = 0.6; s.rudder = damp(s.rudder, 0, 1, dt); }
    else if (m === "title") { s.throttle = 3.2; s.rudder = damp(s.rudder, Math.sin(this.t * 0.1) * 0.12, 1, dt); if (Math.hypot(p.x, p.z) > 260) s.rudder = damp(s.rudder, 1, 2, dt); } // circles home, well clear of the islands' weather
    else if (m === "sail") {
      const k = this.keys, want = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0) + this.steer;
      s.rudder = damp(s.rudder, clamp(want, -1, 1), 1.8, dt);
      { // running: asked for, or because something is after her. It takes a second and a half to come on, and is let go of before the ground comes up
        const back = k.has("s") || k.has("arrowdown"), flee = /raiders|escape/.test(this.wild.act) && Math.abs(s.rudder) < 0.6, room = Math.max(this.shoal(p.x + s.fx * 75, p.z + s.fz * 75), this.shoal(p.x + s.fx * 140, p.z + s.fz * 140), this.shoal(p.x + s.fx * 35, p.z + s.fz * 35)) < -7, on = (k.has("shift") || k.has("run") || flee) && !back && room && !this.towed;
        s.rush = clamp(s.rush + (on ? dt / 1.5 : -dt / (room ? 1.9 : 0.8)), 0, 1); s.throttle = back ? 2 : lerp(k.has("w") || k.has("arrowup") ? 24 : 13, 34 + 11 * Math.max(this.wild.storm, flee ? 1 : 0), s.rush * s.rush * (3 - 2 * s.rush));
      }
      const T = this.track, last = T[T.length - 1];
      if (this.stuck > 2.5 && T.length > 1) this.towed = Math.min(8, T.length); // hard aground: the tide takes her back the way she came, which was all water
      if (this.towed > 0 && last) {
        const x = last.x - p.x, z = last.z - p.z, d = Math.hypot(x, z), v = Math.min(d, 8 * dt); if (d > 0.01) { p.x += (x / d) * v; p.z += (z / d) * v; } if (d < 1.5) { T.pop(); this.towed--; }
        const o = T[Math.max(0, T.length - 6)] ?? last; s.speed = damp(s.speed, 0, 4, dt); s.throttle = 0; s.heading += clamp(turn(s.heading, Math.atan2(o.x - p.x, -(o.z - p.z))), -1, 1) * 0.7 * dt; this.stuck = 0; if (!T.length) this.towed = 0;
        this.held.set(p.x, this.shoal(p.x, p.z), p.z); this.heldH = s.heading; this.lag.set(p.x, s.heading, p.z); return;
      }
      if ((!last || Math.hypot(last.x - p.x, last.z - p.z) > 6) && this.shoal(p.x, p.z) < -4.5) { if (last && Math.hypot(last.x - p.x, last.z - p.z) > 60) T.length = 0; T.push(p.clone()); if (T.length > 24) T.shift(); }
      // the reef wins, and so does anything moored
      for (const [f, r] of PROBES) {
        const x = p.x + s.fx * f - s.fz * r, z = p.z + s.fz * f + s.fx * r;
        for (const i of ISLES) {
          const dx = x - i.x, dz = z - i.z; if (Math.max(Math.abs(dx), Math.abs(dz)) > 232) continue;
          const h = this.bed(i.id, dx, dz); if (h < -4.2) continue;
          // slide towards deeper water, whichever way that is
          const e = 6, gx = this.bed(i.id, dx + e, dz) - this.bed(i.id, dx - e, dz), gz = this.bed(i.id, dx, dz + e) - this.bed(i.id, dx, dz - e), g = Math.hypot(gx, gz) || 1, k = clamp((h + 4.2) / 3, 0.15, 2.4) * 14 * dt;
          p.x -= (gx / g) * k; p.z -= (gz / g) * k; s.speed = damp(s.speed, f > 0 ? 1 : 5, 3 * clamp((h + 4.2) / 3, 0.2, 1), dt);
        }
      }
      // whatever pushes her, she never ends a frame further aground than she began it
      const H = this.held, lim = Math.max(H.y, Math.min(-1.2, -2.1 + Math.max(0, this.stuck - 2) * 0.6)), bad = () => this.shoal(p.x + s.fx * s.speed * dt, p.z + s.fz * s.speed * dt) > lim + 0.01, nx = p.x, nz = p.z;
      if (Math.hypot(nx - H.x, nz - H.z) < 6 && bad()) {
        s.speed = damp(s.speed, 0.2, 12, dt); p.x = H.x; p.z = H.z; // swing where she lies, or else slide, or else be carried to where the water is deepest
        if (bad()) { s.heading = this.heldH; p.x = nx; p.z = nz; if (bad()) { let low = 1e9, bx = 0, bz = 0; for (let k = 0; k < 8; k++) { const x = Math.sin(k * 0.7854), z = Math.cos(k * 0.7854), q = this.shoal(H.x + x, H.z + z); if (q < low) { low = q; bx = x; bz = z; } } p.x = H.x + bx * 3 * dt; p.z = H.z + bz * 3 * dt; } }
      }
      const G = this.lag, ease = 1 - Math.exp(-0.5 * dt); G.x += (p.x - G.x) * ease; G.z += (p.z - G.z) * ease; G.y += (s.heading - G.y) * ease; this.stuck = Math.hypot(p.x - G.x, p.z - G.z) < 1.2 && Math.abs(s.heading - G.y) < 0.05 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5); // wedged for long enough, she scrapes free
      H.set(p.x, this.shoal(p.x, p.z), p.z); this.heldH = s.heading;
      const R = Math.hypot(p.x, p.z); if (R > 1720) { const home = Math.atan2(-p.x, p.z), e = Math.atan2(Math.sin(home - s.heading), Math.cos(home - s.heading)); s.rudder = clamp(e * 2, -1, 1); }
      let near: IsleId | null = null; for (const i of ISLES) if (Math.hypot(p.x - i.x, p.z - i.z) < 330) near = i.id;
      if (near !== this.state.near) this.set({ near });
    } else if (m === "voyage" && this.state.isle) {
      const b = isle(this.state.isle), want = Math.atan2(b.x - p.x, -(b.z - p.z)), e = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
      s.rudder = damp(s.rudder, clamp(e * 1.6, -1, 1), 2, dt); s.throttle = 16;
    } else { s.throttle = 0; s.rudder = damp(s.rudder, 0, 2, dt); }
  }

  private muse = new THREE.Vector3(); private nigh = 0;
  private direct(dt: number) {
    const s = this.ship, p = s.root.position, n = this.now, m = this.state.mode, T = this.t - this.shotAt, sh = (f: number, r: number, y: number, v: THREE.Vector3) => v.set(p.x + s.fx * f - s.fz * r, y, p.z + s.fz * f + s.fx * r), narrow = this.cam.aspect < 1 ? 1.5 : 1;
    this.lookNow.lerp(this.look, 1 - Math.exp(-2.4 * dt));
    let stiff = 2.2; const wantP = this.fv, wantL = this.tl;
    if (m === "title") { // low, into the sun, ship crossing it
      if (!this.gaze.held) this.yaw += this.yawV * dt * 60; this.yawV *= Math.exp(-(this.gaze.held ? 14 : 5) * dt); if (!this.gaze.held && this.t - this.gaze.t > 4) { if (Math.abs(this.yaw) > Math.PI) this.yaw -= Math.sign(this.yaw) * Math.PI * 2; this.yaw = damp(this.yaw, 0, 0.8, dt); } else if (this.gaze.held) this.gaze.t = this.t;
      const a = 0.12 * Math.sin(this.t * 0.06) + 0.18 + this.yaw; const far = narrow > 1 ? 112 : 66; wantP.set(p.x + Math.sin(a) * far, 3.4, p.z + Math.cos(a) * far); { const o = narrow > 1 ? 1 : this.cam.aspect > 1.9 ? 17 : 13; wantL.set(p.x - Math.cos(a) * o, 10.5 - (narrow > 1 ? 5.5 : 0), p.z + Math.sin(a) * o); } n.fov = damp(n.fov, 40, 2, dt); n.dof = 0; stiff = T < 0.1 ? 1e3 : this.t - this.gaze.t < 4 ? 6 : 1.4;
    } else if (m === "letter") { // on its level, left of the page that opens, the ship out of focus behind it
      const b = this.bottle.root.position; if (narrow > 1) { wantP.set(b.x + 0.9, b.y + 0.95, b.z + 3.9); wantL.set(b.x, b.y - 0.1, b.z); } else { wantP.set(b.x + 0.8, b.y + 0.52, b.z + 2.1); wantL.set(b.x + 0.7, b.y + 0.14, b.z); } n.fov = damp(n.fov, 40, 2, dt); n.dof = 1.5; stiff = T < 0.1 ? 1e3 : 5;
      n.p.lerp(wantP, 1 - Math.exp(-stiff * dt)); n.l.lerp(wantL, 1 - Math.exp(-stiff * dt)); this.cam.position.copy(n.p); this.cam.position.y = Math.max(n.p.y, this.ocean.waves.height(n.p.x, n.p.z) + 0.4); this.cam.lookAt(n.l); this.finishCam(); return;
    } else if (m === "sail") {
      if (!this.gaze.held) this.yaw += this.yawV * dt * 60; this.yawV *= Math.exp(-(this.gaze.held ? 14 : 5) * dt); const over = this.back > 8.2 && !!this.wild.threat && this.run > 0.35; if ((Math.abs(this.steer) + this.keys.size > 0 || (this.wild.act === "clear" && !this.gaze.held)) && !this.wild.look && !over) this.yaw = damp(this.yaw, 0, 0.7, dt);
      const L = over ? null : this.wild.look; if (L && Math.abs(this.yawV) < 0.004) { const q = turn(s.heading, Math.atan2(L.x - p.x, -(L.z - p.z))); this.yaw = damp(this.yaw, clamp(q - Math.sign(q) * (this.cam.aspect < 1 ? 0.4 : 0.8), -1.7, 1.7), 1.1, dt); } // turn to look, keeping our own masts out of the way
      const R = (this.run = damp(this.run, ease(s.rush), 2.2, dt)), wild = this.ocean.waves.gale.value, foe = this.wild.threat; this.lift = damp(this.lift, (p.y + 1.75) * 0.8 * Math.min(1, wild * 2 + R), 1.7, dt); // in a great sea the lens rides up and down with her, a little late
      if (foe && R > 0.35 && !this.gaze.held && !this.steer && Math.abs(s.rudder) < 0.5) { const was = this.back; this.back = (this.back + dt) % 11.6; if (this.back > 8.2) { let q = turn(s.heading, Math.atan2(foe.x - p.x, -(foe.z - p.z))); if (was <= 8.2) this.flank = Math.sign(q) || 1; if (q * this.flank < -1.6) q += this.flank * Math.PI * 2; /* dead astern is as near by one side as by the other: keep to the one we began with */ this.swing = damp(this.swing, 3.6, 2.4, dt); this.yaw = damp(this.yaw, q + this.flank * 0.6, this.swing, dt); /* she has one side of the picture, and what follows her the other */ } else { this.swing = this.back < 0.1 ? 0 : damp(this.swing, 2.4, 1.6, dt); if (this.back < 4) this.yaw = damp(this.yaw, 0, this.swing, dt); } } else this.back = 4; // a look over the stern now and then
      const E = Math.max(R, 0.9 * wild, 0.86 * this.wild.company); /* in a great sea the lens stays down among the hills of it, whatever her speed */ const lean = 0.3 * R * (1 - Math.min(1, Math.abs(this.yaw))), a = s.heading + this.yaw + Math.PI - lean, d = lerp(58, 45, R * (1 - 0.8 * Math.min(1, Math.abs(this.yaw)))) * narrow * (this.zoom = damp(this.zoom, this.reach, 5, dt)), t = lerp(this.pitch, this.pitch * 0.34 + 0.004, E), c = Math.cos(t); wantP.set(p.x + Math.sin(a) * d * c, lerp(5, 3, E) + Math.sin(t) * d + this.lift, p.z - Math.cos(a) * d * c); wantL.set(p.x + s.fx * lerp(16, 30, R), lerp(11, 10, E) + this.lift * 0.92, p.z + s.fz * lerp(16, 30, R)); if (narrow === 1) { const o = d * lerp(0.27, 0.16, R); this.tr.set(-Math.cos(a) * o, 0, -Math.sin(a) * o); wantP.add(this.tr); wantL.add(this.tr); } /* she keeps to the left, or her own sails would hide where she is going */ n.fov = damp(n.fov, 46 + s.speed * 0.3 + 9 * R, 1.5, dt); n.dof = 0; stiff = T < 0.1 ? 1e3 : 3;
      { // once, on a quiet night, the lens comes down to the water beside someone who is looking up at the ship
        const st = this.wild.folk.star, on = !!st && !this.gaze.held && !this.calm; if (st) this.muse.copy(st); this.nigh = clamp(this.nigh + (on ? dt / 4 : -dt / 3.2), 0, 1); const k = ease(this.nigh);
        if (k > 0) { const M = this.muse, ox = M.x - p.x, oz = M.z - p.z, r = Math.sign(ox * -s.fz + oz * s.fx) || 1, a = Math.atan2(ox, oz) + r * 1.0, rx = Math.sin(a), rz = Math.cos(a), H = this.ocean.waves.height(M.x, M.z), up = 1.15 * ease(clamp((8 - (ox * s.fx + oz * s.fz)) / 26, 0, 1)); /* her wake is on its way, and it stands as high as a man */ // across from the ship and a little round, so that she is seen from the side and the ship goes by beyond her
          this.tr.set(M.x + rx * 3.2, H + 0.85 + up, M.z + rz * 3.2); wantP.lerp(this.tr, k); { const q = 1.15 / Math.max(1, Math.hypot(ox, oz)); this.tr.set(M.x - ox * q, H + 0.64 + up * 0.26, M.z - oz * q); } wantL.lerp(this.tr, k); n.fov = lerp(n.fov, 42, Math.min(1, k * 1.5)); n.dof = 0.4 * k; stiff = lerp(3, 16, k); }
      }
    } else if (m === "voyage" && this.held_) { this.cam.position.copy(n.p); this.cam.lookAt(n.l); this.finishCam(); return; // the fog comes to where we stand
    } else if (m === "voyage") { // two set-ups: close along the hull, then wide off the bow
      if (T < 2.1) { sh(-27, 17, 5.2, wantP); sh(30, -3, 9, wantL); n.fov = damp(n.fov, 50, 3, dt); } else { sh(58, 30, 2.6, wantP); sh(0, 0, 11, wantL); n.fov = damp(n.fov, 34, 30, dt); }
      stiff = T < 0.1 || (T > 2.1 && T < 2.2) ? 1e3 : 4; n.dof = 0;
    } else {
      if (this.scrub) this.rolling(dt); else { this.move = Math.min(1, this.move + dt / this.moveT); this.rolling(dt); }
      this.glance(dt);
      const k = ease(this.move), lift = Math.sin(k * Math.PI) ** 2 * Math.min(5, this.from.p.distanceTo(this.to.p) * 0.05);
      n.p.lerpVectors(this.from.p, this.to.p, k); n.p.y += lift;
      // turn the head at an even rate, instead of chasing a point that rushes past
      const A = this.tl.subVectors(this.from.l, this.from.p), a0 = Math.atan2(A.x, A.z), d0 = A.length(), e0 = Math.asin(A.y / d0), B = this.tr.subVectors(this.to.l, this.to.p), d1 = B.length(), e1 = Math.asin(B.y / d1), a = a0 + turn(a0, Math.atan2(B.x, B.z)) * k, e = lerp(e0, e1, k), D_ = lerp(d0, d1, k);
      n.l.set(n.p.x + Math.sin(a) * Math.cos(e) * D_, n.p.y + Math.sin(e) * D_, n.p.z + Math.cos(a) * Math.cos(e) * D_);
      n.fov = lerp(this.from.fov, this.to.fov, k); n.dof = lerp(this.from.dof, this.to.dof, k);
      if (this.move >= 1 || (this.calm && !this.scrub)) { n.p.copy(this.to.p); n.l.copy(this.to.l); n.fov = this.to.fov; n.dof = this.to.dof; }
      // hand-held, and leaning a little towards the pointer
      const D = n.p.distanceTo(n.l), w = this.calm ? 0 : D * 0.012, right = this.tr.subVectors(n.l, n.p).cross(this.cam.up).normalize(), push = this.scrub ? this.push : (this.push = this.calm ? 0 : damp(this.push, 0.057 * (1 - Math.exp(-T * 0.045)), 6, dt));
      this.cam.position.copy(n.p).lerp(n.l, push).addScaledVector(right, Math.sin(this.t * 0.31) * w + this.lookNow.x * D * (this.calm ? 0 : 0.035)); this.cam.position.y += Math.sin(this.t * 0.43) * w * 0.6 - this.lookNow.y * D * (this.calm ? 0 : 0.02);
      const isl = this.state.isle!, c = isle(isl), floor = Math.max(this.land.at(isl, this.cam.position.x - c.x, this.cam.position.z - c.z), 0) + 0.7; this.cam.position.y = Math.max(this.cam.position.y, floor, this.ocean.waves.height(this.cam.position.x, this.cam.position.z) + 0.45);
      this.cam.lookAt(n.l); if (this.gaze.x || this.gaze.y) { this.cam.rotateOnWorldAxis(this.cam.up, this.gaze.x); this.cam.rotateX(this.gaze.y); } this.finishCam(); return;
    }
    if (m === "title") this.rolling(dt);
    const q = 1 - Math.exp(-stiff * dt);
    // follow the ship exactly, ease only the framing
    { const v = s.speed * dt * (m === "sail" ? 1 - ease(this.nigh) : 1); this.tr.set(s.fx * v, 0, s.fz * v); } n.p.add(this.tr).lerp(wantP, q); n.l.add(this.tr).lerp(wantL, q);
    this.cam.position.copy(n.p); if (m === "sail") { const x = n.p.x - p.x, z = n.p.z - p.z, l = Math.hypot(x, z) || 1, k = lerp(above(l, 32 * narrow * Math.min(1, this.zoom), 9) / l, 1, ease(Math.min(1, this.nigh * 1.6))); this.cam.position.x = p.x + x * k; this.cam.position.z = p.z + z * k; } // swinging round her, the lens goes round and not across
    const W = this.ocean.waves, rough = m === "sail" ? W.gale.value : 0;
    if (rough > 0.02 || s.rush > 0) { // dry, and with nothing but air between the lens and her deck
      const X = this.cam.position.x, Z = this.cam.position.z, vx = s.fx * s.speed, vz = s.fz * s.speed; let y = above(n.p.y, Math.max(W.height(X, Z), W.height(X + vx * 0.35, Z + vz * 0.35), W.height(X + vx * 0.7 + 6, Z + vz * 0.7), W.height(X - 14, Z), W.height(X + 14, Z)) + 2.6, 2.4); /* what is coming counts as much as what is here */ for (const f of [0.3, 0.6]) { const x = lerp(this.cam.position.x, p.x, f), z = lerp(this.cam.position.z, p.z, f); y = above(y, Math.min(n.p.y + 11, (W.height(x, z) + 1.4 - f * (p.y + 9)) / (1 - f)), 1.6); }
      this.dry = this.dry === null ? y - n.p.y : damp(this.dry, y - n.p.y, y - n.p.y > this.dry ? 11 : 2.6, dt); this.cam.position.y = Math.max(n.p.y + this.dry, W.height(this.cam.position.x, this.cam.position.z) + 1);
    } else { this.dry = null; this.cam.position.y = Math.max(this.cam.position.y, W.height(this.cam.position.x, this.cam.position.z) + lerp(1.5, 0.7, ease(this.nigh))); }
    if (!this.calm) this.cam.position.y += Math.sin(this.t * 0.7) * 0.12;
    this.jolt[0] = damp(this.jolt[0], s.slam, 11, dt); this.jolt[1] = damp(this.jolt[1], clamp(this.wild.shake, 0, 1), 16, dt); // a blow comes in over a few frames, or it looks like a dropped one
    this.cam.lookAt(n.l); if (!this.calm) { const q = this.t, j = 0.0035 * this.run * clamp(s.speed / 30, 0, 1.4) + 0.008 * this.jolt[0] + 0.022 * this.jolt[1]; this.cam.rotateZ(Math.sin(q * 0.5) * 0.006 + s.rudder * (0.012 + 0.075 * this.run) + s.tilt * 0.22 * Math.max(this.run, rough * 0.6)); if (j > 1e-4) { this.cam.rotateX(j * (Math.sin(q * 9.1) * 0.6 + Math.sin(q * 14.3 + 1) * 0.4)); this.cam.rotateY(j * (Math.sin(q * 7.7 + 2) * 0.6 + Math.sin(q * 12.9) * 0.4)); this.cam.rotateZ(j * 0.8 * Math.sin(q * 6.3 + 4)); } }
    this.finishCam();
  }
  private zoom = 1; private run = 0; private lift = 0; private back = 4; private jolt = [0, 0]; private flank = 1; private swing = 0; private dry: number | null = null;
  private tl = new THREE.Vector3(); private tr = new THREE.Vector3();
  /** The log is open on the right, so the picture makes room. */
  reading = false; private sx = 0; private sy = 0;
  private finishCam() {
    const n = this.now, w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1, item = this.state.mode === "isle" && this.state.item >= 0, wide = this.cam.aspect > 1.2, low = wide && h < 500; /* a phone on its side */ // the words stand bottom left, so the subject stands right of centre
    const tx = !wide ? 0 : this.reading ? 0.17 : item ? -0.115 : 0, ty = item ? (low ? 0.02 : wide ? 0.05 : this.reading ? 0 : 0.13) : 0, k = this.fade < 0.05 ? 1 : 0.045; this.sx += (tx - this.sx) * k; this.sy += (ty - this.sy) * k;
    this.cam.fov = n.fov; if (Math.abs(this.sx) + Math.abs(this.sy) > 0.0005) this.cam.setViewOffset(w, h, this.sx * w, this.sy * h, w, h); else if (this.cam.view) this.cam.clearViewOffset(); this.cam.updateProjectionMatrix(); this.post.dof = this.quality === "high" ? n.dof * 0.5 : 0; this.post.focus = this.cam.position.distanceTo(n.l);
  }

  /** The fog bank: how thick, how thick it means to be, and how far the weather has turned inside it. */
  private mist = 0; private mistTo = 0; private fadeRate = 2.2; private turning = false; private skyFrom: MoodName = "gold"; private skyTo: MoodName = "gold"; private skyK = 1; private skyHold = false; private held_ = false;
  private air = { m: "gold" as MoodName, k: 0, mode: "" };
  private weather(dt: number) {
    if (this.state.mode === "voyage") { if (!this.skyHold) this.sky.set(this.skyFrom, this.skyTo, THREE.MathUtils.smoothstep(this.skyK, 0, 1)); return; }
    const s = this.state; if (s.mode === "isle" && s.isle) { const m = isle(s.isle).mood; this.sky.set(m, m, 1); return; }
    const p = this.ship.root.position; let best = 0, m: MoodName = "gold";
    for (const i of ISLES) { if (!this.isles.has(i.id)) continue; const k = (1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - i.x, p.z - i.z), 290, 600)) * (1 - omen.gloom); if (k > best) { best = k; m = i.mood; } }
    if (omen.gloom > best) { best = omen.gloom; m = "gale"; }
    // from one weather to another she always passes through the open sea's own, and never faster than an eye can follow
    const A = this.air, cut = this.fade < 0.05 || s.mode !== A.mode; if (cut) { A.m = m; A.k = best; A.mode = s.mode; } else if (m !== A.m && A.k > 0.01) A.k = Math.max(0, A.k - dt * 0.55); else { A.m = m; A.k += clamp(best - A.k, -dt * 0.3, dt * 0.3); } m = A.m; best = A.k;
    this.sky.set("gold", m, best);
  }

  step(dt: number) {
    this.t += dt; U.uTime.value = this.t; this.ocean.waves.close = this.state.mode === "letter" || this.ship.rush > 0 || this.ocean.waves.gale.value > 0.02;
    const s = this.ship, h = this.hold;
    if (!h) this.helm(dt);
    s.still = this.calm; s.glow.value = (1.5 / this.sky.now.exposure) * (1 - THREE.MathUtils.smoothstep(U.uSunDir.value.y, 0.3, 0.48)); // nobody lights a lamp at noon
    s.update(dt, this.t, this.ocean.waves);
    if (h) { this.cam.position.set(...h.p); this.cam.lookAt(...h.l); this.cam.fov = h.fov ?? 38; this.cam.updateProjectionMatrix(); if (h.mood) this.sky.set(h.mood, h.mood, 1); this.post.dof = h.dof ?? 0; this.post.focus = Math.hypot(h.p[0] - h.l[0], h.p[1] - h.l[1], h.p[2] - h.l[2]); }
    else { this.direct(dt); this.weather(dt); }
    const m = this.sky.now, o = this.ocean;
    { const e = this.cam.matrixWorld.elements, d = U.uSunDir.value, k = clamp(-(e[8] * d.x + e[9] * d.y + e[10] * d.z), 0, 1) ** 4; this.post.iris = this.state.mode === "isle" ? 1 : 1 / (1 + k * Math.max(0, m.power * m.exposure - 6) * 0.11); }
    this.post.under = clamp((o.waves.height(this.cam.position.x, this.cam.position.z) - this.cam.position.y) * 12, 0, 1); this.post.water.copy(this.sky.water.value);
    o.waves.sea.value = damp(o.waves.sea.value, m.sea, this.fade < 0.05 ? 1e3 : 0.8, dt); o.waves.gale.value = m.gale || o.waves.gale.value > 0.004 ? damp(o.waves.gale.value, m.gale, this.fade < 0.05 ? 1e3 : 0.8, dt) : 0; // a long sea takes longer to get up, and to lie down
    o.u.uDeep.value.fromArray(m.deep); o.u.uScat.value.fromArray(m.scat); o.u.uShal.value.fromArray(m.shal); o.u.uGlow.value = this.wild.folk.night = m.glow; o.u.uClear.value = m.clear;
    o.update(this.t, dt, { x: s.root.position.x, z: s.root.position.z, fx: s.fx, fz: s.fz, speed: s.speed, dip: s.dip, slam: s.slam });
    const at = this.state.mode === "isle" && !h && this.move >= 1 && this.fade > 0.5 ? this.state.isle : null, I = at ? this.isles.get(at) : undefined, shut = Math.abs(this.gaze.x) < 0.02 && !!(this.state.item < 0 ? I?.arrive : I?.items[this.state.item])?.shut;
    { const c = this.cam.matrixWorld.elements, dx = s.root.position.x - c[12], dz = s.root.position.z - c[14], n = Math.hypot(c[0], c[2]) || 1, x = Math.abs(dx * c[0] + dz * c[2]) / n, z = (dx * c[2] - dz * c[0]) / n, a = Math.atan(Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect); s.root.visible = !(shut && x * Math.cos(a) - z * Math.sin(a) > 27); } // moored out of the picture: its shadow and its reflection cost as much as the ship
    const lone = this.state.mode === "isle" && !h && this.state.isle && this.isles.get(this.state.isle)?.alone ? this.state.isle : null;
    for (const i of this.isles.values()) {
      const d = Math.hypot(i.group.position.x - this.cam.position.x, i.group.position.z - this.cam.position.z), show = d < (this.state.mode === "isle" ? 800 : 1300) && !(shut && i.id !== at) && !(lone && i.id !== lone);
      i.still = this.calm; i.near = THREE.MathUtils.smoothstep(620 - d, 0, 260);
      this.far(i.id, d); if (i.group.visible !== show) i.group.visible = show; // further off, only the land itself is drawn
      if (show) i.update?.(this.t, dt, this.state.isle === i.id ? this.state.item : -1, this.cam.position);
    }
    if (!this.isles.get("fort")?.near || (this.state.mode === "isle" && this.state.isle !== "fort")) U.uFlash.value = 0; /* its lightning is its own: at noon in the lagoon it was only a flicker */ else if (U.uFlash.value > 1.1 && !this.bolt) { this.bolt = true; this.sound.thunder(); } else if (U.uFlash.value < 0.1) this.bolt = false;
    this.scene.environmentIntensity = 1 + U.uFlash.value * 3; // lightning lights the stone as well as the air
    { // the bottle drifts across the opening shot, and round again
      const b = this.bottle, q = b.root.position; if (this.state.mode === "title") { const v = this.tl.copy(q).project(this.cam); if (v.z > 1 || Math.abs(v.x) > 1.35 || Math.hypot(q.x - this.cam.position.x, q.z - this.cam.position.z) > 90) { const p = s.root.position; q.set(p.x + 8 + s.fx * 9, 0, p.z + 41 + s.fz * 9); } } b.root.visible = this.state.mode !== "isle"; if (b.root.visible) b.update(this.t, o.waves); else b.lie.setX(1e6); }
    omen.act = this.wild.act; omen.danger = this.wild.danger; this.ocean.waves.throws = this.wild.swell; this.wild.feet.forEach((v, i) => this.ocean.spouts[i].copy(v));
    if (!h) this.wild.update(this.t, dt, s, o.waves, this.cam, this.state.mode, this.state.isle, this.calm);
    const inIsle = this.state.mode === "isle" && !h, f = this.fv;
    if (inIsle || h) f.copy(this.cam.position).lerp(h ? this.tl.set(...h.l) : this.now.l, 0.75); else f.copy(s.root.position);
    f.y = Math.max(0, inIsle ? this.now.l.y * 0.5 : 0);
    if (this.aboard && (this.fade < 0.05 || this.t - this.shotAt < 0.05)) this.aboard.visible = this.state.mode !== "isle"; // changes behind a fade or a cut
    updateCrew(this.t, this.cam, this.calm, this.quality === "low");
    this.lights.update(this.cam.position, h ? this.tl.set(...h.l) : this.now.l, dt);
    if (!h) this.hands.update(dt);
    this.radius = h?.shadow ?? (this.scrub ? this.radius : inIsle ? lerp(this.from_, this.state.item < 0 ? 105 : 46, ease(this.move)) : 52);
    this.sky.strike(omen.bolt); this.sky.update(f, this.radius);
    this.fade = damp(this.fade, this.fadeTo, this.fadeRate, dt); if (Math.abs(this.fade - this.fadeTo) < 0.004) this.fade = this.fadeTo;
    this.mist = damp(this.mist, this.mistTo, 0.9, dt); if (this.turning) this.skyK = Math.min(1, this.skyK + dt / 3.4 * clamp(this.mist * 2.4 - 0.3, 0, 1));
    this.post.bank = 1 - (1 - Math.max(this.mist, this.veil)) * (1 - ease(clamp(1 - this.fade, 0, 1)));
    this.post.haste = this.calm || h ? 0 : clamp(this.run * clamp((s.speed - 14) / 24, 0, 1) + 0.35 * clamp(this.wild.shake, 0, 1), 0, 1); this.post.drops = this.state.mode === "sail" && !h ? damp(this.post.drops, this.wild.storm * clamp(0.45 + (s.rush > 0.3 ? clamp(s.dip * 0.16, 0, 0.5) : 0), 0, 1), 0.5, dt) : 0; this.post.calm = this.calm; this.sound.update(m, s.speed, this.t, this);
    this.pins();
  }
  private bolt = false;

  private pins() {
    if (!this.onPins) return;
    const out: Pin[] = [], w = this.canvas.clientWidth, h = this.canvas.clientHeight, v = this.tl, s = this.state;
    const put = (id: string, far: number, show: boolean) => { v.project(this.cam); out.push({ id, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, on: show && v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.9, far }); };
    const I = s.mode === "isle" && s.isle ? this.isles.get(s.isle) : undefined;
    if (I) { const g = I.group.position; I.items.forEach((i, n) => { const q = i.pin ?? i.l; v.set(g.x + q[0], q[1] + (i.tag ?? 0), g.z + q[2]); put("i" + n, 0, s.item < 0 && this.move >= 1); }); }
    if (s.mode === "title" || s.mode === "sail") { const q = this.bottle.root.position; v.set(q.x, q.y + 0.9, q.z); const d = Math.hypot(q.x - this.cam.position.x, q.z - this.cam.position.z); put("bottle", 0, d < 110 && (s.mode === "sail" || this.cam.aspect > 1.2)); }
    if (s.mode === "sail") { this.wild.pin(v); v.y = 170; const d = Math.hypot(v.x - this.ship.root.position.x, v.z - this.ship.root.position.z); put("storm", d, d > 120 && this.wild.storm < 0.2); }
    if (s.mode === "sail") for (const i of ISLES) { const d = Math.hypot(i.x - this.ship.root.position.x, i.z - this.ship.root.position.z); v.set(i.x, 74, i.z); put(i.id, d, d > 200); }
    this.onPins(out);
  }

  private blink = 0; private beat = 0; private lastR = 0;
  draw() {
    const { r, scene, cam, ocean } = this;
    cam.updateMatrixWorld();
    updateLod(cam.position); this.wild.paint(r, cam, this.t);
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; // once, for the mirror and the picture both
    this.sky.dome.visible = ocean.mesh.visible = false;
    ocean.reflect(scene, cam, !!(this.blink ^= 1) && this.fade > 0.99 && this.t - this.shotAt > 0.1);
    this.sky.dome.visible = ocean.mesh.visible = true;
    r.shadowMap.autoUpdate = false; const s = this.ship, rest = this.state.mode === "isle" && !/yard|pages|fort/.test(this.state.isle!) && !this.hold && this.move >= 1 && this.fade > 0.99 && (s.speed < 0.25 || !s.root.visible) && this.radius === this.lastR && !this.gaze.x;
    r.shadowMap.needsUpdate = !rest || ++this.beat % 3 === 0; this.lastR = this.radius; // every frame while anything is under way, or a hull moves past its own shadow and goes dark; at anchor nothing gets far in three, except the shadows of a whole wood under a low sun
    this.post.jitter(cam);
    r.setRenderTarget(this.post.scene);
    r.clear();
    r.render(scene, cam); scene.matrixWorldAutoUpdate = true;
    this.post.render(cam, this.sky.now, this.sky.sun, s.body);
  }

  /**
   * The picture is drawn as large as nearly sixty frames a second allows. Each place starts at the size the last one settled on, goes a step down
   * when twice running it can't keep up, and a step up when it has time to spare. It stops at 2K: under that a sharp picture at an even thirty, every
   * frame held as long as the last, looks better than a blurred one at more. Only a machine too weak for even that goes on down. And nothing is settled
   * for good: whatever kept the machine busy a moment ago may be over, so a smaller size is questioned again and again.
   */
  private judge(gap: number) {
    const k = this.state.mode === "isle" ? this.state.isle! : this.wild.storm > 0.3 ? "storm" : "sea";
    if (this.fade < 0.95 || gap > 250 || this.isles.size < ISLES.length || document.hidden) return; // unpacking isn't sailing
    if (k !== this.place) { this.place = k; if ((k === "sea" || k === "storm") && this.sizes.has(k)) this.size(this.sizes.get(k)!); this.gaps.length = this.slow = 0; this.tried = false; this.half = this.halves.has(k); }
    const g = this.gaps, R = this.steps, i = R.findIndex((x) => x < this.scale + 0.01), last = i >= (this.weak || this.quality === "low" ? R.length - 1 : 3), h = this.hope.get(k) ?? { till: 0, wait: 6 }; this.hope.set(k, h);
    if (this.half) { if (this.t < h.till) return; this.half = false; this.halves.delete(k); g.length = 0; } // held to thirty: see whether that is still needed
    g.push(gap); if (g.length < 100) return;
    const v = g.slice(40), mean = v.reduce((a, b) => a + b, 0) / v.length, tried = this.tried; g.length = 0; this.tried = false; // the first moments still belong to whatever has just been unpacked or changed
    const to = (n: number) => this.size(R[n]), keep = (n: number) => { this.first = R[n]; this.sizes.set(k, R[n]); }; // what one island needed, the next will too: nobody has to watch it found out again
    if (mean < (last ? 24 : 18.6)) { this.slow = 0; keep(i); if (i < 4 && mean < 18.6) this.weak = false; if (tried) h.wait = 6; if (mean < 18 && i > 0 && this.t > h.till) { this.tried = true; to(i - 1); } return; }
    if (tried) { h.wait = Math.min(90, h.wait * 2); h.till = this.t + h.wait; to(i + 1); return; } // not yet: ask again, a little later each time
    if (++this.slow < 2) return; this.slow = 0; h.till = this.t + h.wait; // one bad moment is not a slow machine
    if (last && mean > 36 && i === 3 && !this.able) this.weak = true; if (!last || (this.weak && i < R.length - 1)) { to(i + 1); keep(i + 1); } else if (mean < 34) { this.half = true; this.halves.add(k); }
  }
  private tried = false; private slow = 0; private hope = new Map<string, { till: number; wait: number }>();
  private first = 1.22; private half = false; private halves = new Set<string>(); private odd = false; private weak = false; private able = false;
  private get steps() { return this.quality === "low" ? [1, 0.87, 0.75] : [1.58, 1.38, 1.22, 1.1, 0.9, 0.74]; } // of a two-megapixel picture, a side: 5, 3.8, 3 and 2.4 million pixels, and two more for a machine that proves too weak for those
  private time() { // the GPU's own time for a frame, since a screen only ever shows 16.7
    const gl = this.r.getContext(), px = new Uint8Array(4), go = () => { this.step(1 / 60); this.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    { const e = gl.getExtension("WEBGL_debug_renderer_info"); this.able = /Apple M\d|RTX|Radeon RX/.test(String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER))); } // chips that draw 2K without trouble: if one of them can't, something else is keeping it busy, and that passes
    this.size(0.75); go(); go(); let best = 99; for (let i = 0; i < 4; i++) { const t = performance.now(); go(); best = Math.min(best, performance.now() - t); }
    this.first = this.quality === "low" ? (best < 14 ? 1 : 0.87) : best < 5 ? 1.58 : best < 8 ? 1.38 : best < 24 ? 1.22 : 1.1; this.scale = this.first; this.resize();
  }
  private size(v: number) { if (Math.abs(v - this.scale) > 0.01) { this.scale = v; this.resize(); } }
  private gaps: number[] = []; private sizes = new Map<string, number>(); private place = "";

  start() {
    const f = (now: number) => {
      this.raf = requestAnimationFrame(f); if (this.half && (this.odd = !this.odd)) return;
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

  /** What the storm's creatures are heard to do. */
  private voice(what: string, loud: number) { const s = this.sound; if (what === "kraken" || what === "giant") s.roar(what, loud); else if (what === "crash") s.crash(loud); else if (what === "boom") s.boom(loud < 0.5); else if (what === "hit") s.hit(); else if (what === "charge") s.charge(); else if (what === "breath") s.breath(); else if (what === "blast") s.blast(loud); else s.horn(); }
  dispose() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.dispose(); this.r.dispose(); }
}

