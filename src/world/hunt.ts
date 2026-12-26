import * as THREE from "three";
import { clamp, damp, smooth } from "./shared";
import type { Ship } from "./ship";
import type { Act } from "./wild";

type V = THREE.Vector3; const V3 = THREE.Vector3;
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** A single great wave. Where it started and when (world time), how far it is from its foot to its crest, and how high it stood there. It runs out from that place as a ring, at about 24 metres a second, and sinks as it goes. */
export type Swell = { x: number; z: number; r: number; h: number; t: number; /** The sea has been blown open there: `r` and `h` mean nothing. */ blast?: boolean };

/** The kraken holds her this long, unless it is hurt enough to let go sooner. */
export const LET = 17;
/** Lightning where it does the most good, by part: when, and how bright. Over the squall itself there is more, whenever it likes. */
const BOLTS: Partial<Record<Act, number[]>> = { raiders: [2.6, 0.7, 8.8, 0.85, 15.2, 0.7], giant: [1.5, 0.8, 3.7, 1, 6.3, 0.75, 9.1, 1, 12.2, 0.7, 16.8, 1], escape: [3.4, 0.9, 9.2, 0.7] };
/** How long each part may last, in seconds. The kraken can be driven off sooner; nothing lasts longer. */
const LAST: Record<Act, number> = { none: 0, gathering: 11, kraken: 21, raiders: 20, giant: 19, escape: 19, clear: 12 };
const NEXT: Record<Act, Act> = { none: "gathering", gathering: "kraken", kraken: "raiders", raiders: "giant", giant: "escape", escape: "clear", clear: "none" };
/** How near the worst of it is, at the start and the end of each part. */
const DREAD: Record<Act, [number, number]> = { none: [0, 0], gathering: [0.05, 0.4], kraken: [0.7, 0.8], raiders: [0.6, 0.85], giant: [0.95, 1], escape: [1, 0.12], clear: [0, 0] };

/**
 * The story of the storm, told in one breath. It knows what time it is and nothing about how anything looks: it says which part is on, how bad it is,
 * how much of the storm travels with her, and which way is out. Once the arms have had her, the storm keeps up with her until she breaks out of it.
 */
export class Hunt {
  act: Act = "none"; /** Seconds into this part. */ T = 0; danger = 0; shake = 0; swell: Swell[] = [];
  /** The way out, while there is one. */ way: V | null = null; private out = new V3(); /** How far out she is, 0 to 1. */ gone = 0;
  /** What stood in the way has been driven off: the way out is shorter. */ eased = false;
  /** Set by whoever is doing the part, when it is over before its time. */ done = false;
  onAct?: (a: Act, was: Act) => void;
  private armed = true; private rest = 0; private hush = 0; private hold = 0; private run = 0; private dir = 0;

  get on() { return this.act !== "none"; }
  /** How far into this part, 0 to 1. */
  get k() { return LAST[this.act] ? clamp(this.T / LAST[this.act], 0, 1) : 0; }
  /** The storm as she feels it: the real one, or the one that has come after her; and none at all once she is through. */
  storm(raw: number) { return Math.max(raw, this.hold) * (1 - this.hush); }
  /** How far the weather has gone from round her because she is through it, 0 to 1. */
  get quiet() { return this.hush; }
  /** Less motion, for people who asked. */ calm = false;
  /** How bright the sky is with it: struck once, and dying slowly. */
  flash() { const b = BOLTS[this.act]; let k = 0; if (b && !this.calm) for (let i = 0; i < b.length; i += 2) { const s = this.T - b[i]; if (s > 0 && s < 1.6) k = Math.max(k, b[i + 1] * Math.min(1, s / 0.035) * Math.exp(-s * 3.6)); } return k * 0.6; }
  /** One has just struck. */
  struck(dt: number) { const b = BOLTS[this.act]; if (b) for (let i = 0; i < b.length; i += 2) if (this.T >= b[i] && this.T - dt < b[i]) return true; return false; }
  /** Something has struck hard: 1 is as hard as anything does. */
  knock(k: number) { if (!this.calm) this.shake = Math.min(1, this.shake + k); }
  wave(t: number, x: number, z: number, r: number, h: number) { if (this.swell.length > 5) this.swell.shift(); this.swell.push({ x, z, r, h, t }); }
  to(a: Act) { const was = this.act; this.act = a; this.T = 0; this.done = false; if (a === "none" || a === "giant") this.eased = false; if (a === "escape") { this.gone = this.run = 0; this.way = this.out; } if (a === "clear" || a === "none") this.way = null; this.onAct?.(a, was); }

  update(t: number, dt: number, ship: Ship, raw: number, sailing: boolean) {
    const p = ship.root.position; this.shake = damp(this.shake, 0, 2.6, dt); if (this.swell.length && t - this.swell[0].t > 30) this.swell.shift();
    if (raw < 0.01) this.armed = true;
    if (!sailing) { if (this.on) { this.to("none"); this.rest = t + 60; } this.hold = this.hush = this.danger = 0; return; } // she has dropped anchor, or gone home: it was only weather
    if (!this.on) { if (raw > 0.05 && (this.armed || t > this.rest) && this.hush < 0.02) { this.armed = false; this.to("gathering"); } }
    else {
      this.T += dt;
      if (this.act === "gathering" && raw < 0.01) { this.rest = t + 20; this.to("none"); } // he thought better of it
      else if (this.act === "escape" ? this.gone >= 1 : this.T >= LAST[this.act] || this.done) { if (this.act === "clear") this.rest = t + 260; this.to(NEXT[this.act]); }
    }
    const a = this.act, late = a === "raiders" || a === "giant" || a === "escape" || a === "kraken", [d0, d1] = DREAD[a], e = a === "escape" ? this.gone : this.k;
    this.hold = damp(this.hold, a === "gathering" ? 0.55 + 0.45 * this.k : late ? (a === "escape" ? 1 - 0.75 * smooth(this.gone, 0.72, 1) : 1) : 0, a === "none" || a === "clear" ? 1.1 : 0.7, dt);
    this.hush = a === "clear" ? damp(this.hush, 1, 0.9, dt) : a === "none" ? Math.max(0, this.hush - dt * 0.05) : damp(this.hush, 0, 1, dt);
    this.danger = damp(this.danger, d0 + (d1 - d0) * e, a === "clear" ? 1.6 : 0.9, dt); if (!this.on && this.danger < 0.002) this.danger = 0;
    if (late) this.lean(dt, ship, p);
    if (a === "escape") { // whichever way she runs, that is the way out: it swings round to meet her, and she always gets there
      if (!this.run) this.dir = ship.heading; this.dir += turn(this.dir, ship.heading) * (1 - Math.exp(-0.55 * dt)); this.run += ship.speed * dt; this.gone = Math.max(this.gone, clamp(Math.max(this.T / (this.eased ? 13 : LAST.escape), this.run / 700), 0, 1));
      const far = 40 + 640 * (1 - this.gone); this.out.set(p.x + Math.sin(this.dir) * far, 0, p.z - Math.cos(this.dir) * far);
    }
  }
  /** The wind has a say in where she goes: it keeps her in open water, off the islands, whatever her master does or doesn't do. */
  private lean(dt: number, ship: Ship, p: V) {
    const far = 420, x = p.x + ship.fx * far, z = p.z + ship.fz * far, R = Math.hypot(x, z), k = smooth(R, 520, 700) * (this.act === "giant" ? 0.35 : 1); if (k <= 0) return;
    const side = Math.sign(turn(ship.heading, Math.atan2(-p.x, p.z))) || 1; ship.heading += side * k * 0.085 * (1 - 0.6 * Math.min(1, Math.abs(ship.rudder))) * dt;
  }
}
