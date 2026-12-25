import * as THREE from "three";

/** A lamp that wants to be lit. Only the few that matter to the shot get one of the real lights below. */
export class Flame extends THREE.Object3D {
  color: THREE.Color;
  /** How bright it burns apart from flicker. This is what decides who gets a light. */
  steady = 0;
  constructor(color: number, public intensity: number, public distance: number, public decay = 1.8) { super(); this.color = new THREE.Color(color); all.push(this); }
}
/** A spotlight that wants to be lit. Aims at a point given in its parent's space. */
export class Beam extends THREE.Object3D {
  color: THREE.Color; aim = new THREE.Object3D();
  constructor(color: number, public intensity: number, public distance: number, public angle: number, public penumbra: number, public decay: number) { super(); this.color = new THREE.Color(color); beams.push(this); }
}
const all: Flame[] = [], beams: Beam[] = [];
const shown = (o: THREE.Object3D | null) => { while (o) { if (!o.visible) return false; if ((o as THREE.Scene).isScene) return true; o = o.parent; } return false; };

/**
 * The number of lights in the scene never changes, so no shader is ever rebuilt while sailing,
 * and a harbour with eleven lanterns costs the same as an empty sea.
 */
export class Lights {
  private pool: { l: THREE.PointLight; f: Flame | null }[] = [];
  private spot = new THREE.SpotLight(0xffffff, 0, 1, 0.2, 0.8, 1.4);
  private v = new THREE.Vector3();
  constructor(scene: THREE.Scene, n: number) {
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffffff, 0, 1, 1.8); l.layers.enable(1); scene.add(l); this.pool.push({ l, f: null }); }
    this.spot.layers.enable(1); scene.add(this.spot, this.spot.target);
  }
  update(eye: THREE.Vector3, look: THREE.Vector3, dt: number) {
    for (const f of all) f.steady = Math.max(f.intensity, f.steady * Math.exp(-0.35 * dt));
    const score = (f: Flame) => { f.getWorldPosition(this.v); const d = Math.min(this.v.distanceTo(look), this.v.distanceTo(eye) * 1.4); return ((f.distance * Math.sqrt(f.steady)) / (4 + d * d)) * (this.pool.some((s) => s.f === f) ? 1.35 : 1); };
    const best = all.filter((f) => f.steady > 0.05 && shown(f)).map((f) => [score(f), f] as const).sort((a, b) => b[0] - a[0]).slice(0, this.pool.length).map((x) => x[1]);
    for (const s of this.pool) if (s.f && !best.includes(s.f)) { s.l.intensity *= Math.exp(-9 * dt); if (s.l.intensity < 0.4) s.f = null; }
    for (const f of best) if (!this.pool.some((s) => s.f === f)) { const s = this.pool.find((x) => !x.f); if (s) { s.f = f; s.l.intensity = 0; } }
    for (const s of this.pool) if (s.f && best.includes(s.f)) { const { l, f } = s; f.getWorldPosition(l.position); l.color.copy(f.color); l.distance = f.distance; l.decay = f.decay; l.intensity = THREE.MathUtils.damp(l.intensity, f.intensity, 9, dt); } else if (!s.f) s.l.intensity = 0;
    const b = beams.find(shown), p = this.spot;
    if (b) { b.getWorldPosition(p.position); b.aim.getWorldPosition(p.target.position); p.color.copy(b.color); p.intensity = b.intensity; p.distance = b.distance; p.angle = b.angle; p.penumbra = b.penumbra; p.decay = b.decay; } else p.intensity = 0;
  }
}
