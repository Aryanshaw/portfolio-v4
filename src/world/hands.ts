import * as THREE from "three";
import { U, clamp, damp } from "./shared";
import { SMOKE, VAPOUR, type Aim } from "./burst";
import type { World } from "./world";

/** How dark it is, by the sky overhead: what the lantern is worth. */
const DARK: Record<string, number> = { night: 1, reel: 0.8, ember: 0.7, twilight: 0.7, dusk: 0.55, storm: 0.35 };
/** A shot: where it is, how fast, what it is meant for if anything, how long it has still to go, and how much of its trail it owes. */
type Ball = { m: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; on: boolean; aim: Aim | null; left: number; owed: number };
/** Seconds a shot takes to go so many metres. */
const flight = (D: number) => clamp(0.32 + D / 185, 0.4, 2.4);

/**
 * What the pointer does to the world. It ruffles water, carries a lantern after dark, and a quick stroke of it is a gust of wind.
 * A press drops a stone in the sea; at the wheel, it fires a gun.
 */
export class Hands {
  /** Where the pointer is, -1..1 both ways, and how fast it goes. */
  private at = new THREE.Vector2(9, 9); private was = new THREE.Vector2(9, 9); private pace = 0; private moved = -9;
  /** What it rests on, a frame or two late: that is how long the graphics chip takes to say. */
  private hit = new THREE.Vector3(); private far = 1e4; private wet = false;
  private light = new THREE.PointLight(0xffb066, 0, 1, 1.8); private glow: THREE.Sprite; private lit = 0; private lp = new THREE.Vector3(); private d = new THREE.Vector3(); private e = new THREE.Vector3();
  private balls: Ball[] = []; private sight = new THREE.Ray(); private mark = new THREE.Vector3(); private flash = 0; private ready = 0; private last = new THREE.Vector3(); private ringAt = -9; private askAt = -9; private touch = false;

  constructor(private w: World, glow: THREE.Sprite) {
    this.glow = glow; glow.visible = false; glow.renderOrder = 12;
    this.light.layers.enable(1); w.scene.add(this.light, glow); // one light does for both: nobody carries a lantern while firing a gun
    const iron = new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.5, metalness: 0.6 }), g = new THREE.SphereGeometry(0.34, 14, 10);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(g, iron); m.visible = false; w.scene.add(m); this.balls.push({ m, p: new THREE.Vector3(), v: new THREE.Vector3(), on: false, aim: null, left: 0, owed: 0 }); }
  }

  move(x: number, y: number, touch = false) { this.at.set(x, y); this.touch = touch; this.moved = this.w.t; }
  gone() { this.moved = -9; this.at.set(9, 9); this.was.set(9, 9); }
  /** Pressed and let go in one place. True if the world answered. */
  press(): boolean {
    const { w } = this, m = w.state.mode; if (w.calm && m !== "sail") return false;
    if (m === "sail") return this.fire();
    if (!this.wet || this.far > 260 || (m !== "isle" && m !== "title")) return false;
    const { x, z } = this.hit, k = clamp(this.far / 60, 0.5, 2.2); this.splash(x, z, 5, 0.4 + 0.5 * k, 2.6 + 1.6 * k); w.ocean.ring(w.t, x, z, 0.5 + this.far * 0.055, true); w.sound.plop(k > 1 ? 0.7 : 1); return true;
  }

  private splash(x: number, z: number, n: number, size: number, up: number) { const { w } = this, y = w.ocean.waves.height(x, z); for (let i = 0; i < n; i++) { const a = i * 2.4 + x, r = 0.25 + 0.75 * ((i * 0.618) % 1); w.wild.spray.emit(w.t + i * 0.004, x + Math.cos(a) * r * size * 0.4, y, z + Math.sin(a) * r * size * 0.4, Math.cos(a) * r * up * 0.32, up * (1.1 - 0.6 * r), Math.sin(a) * r * up * 0.32, size * (0.7 + 0.6 * r)); } }

  private fire() {
    const { w } = this, s = w.ship, b = this.balls.find((q) => !q.on), p = s.root.position; if (!b || w.t < this.ready || w.cam.position.distanceTo(p) > 200) return false; this.ready = w.t + 0.42;
    // the aim. What the pointer is on is what the ball goes to: first whatever is alive out there, then the water; and if her own masts are in the way, past them
    const eye = w.cam.position, d = this.d.set(this.at.x, this.at.y, 0.5).unproject(w.cam).sub(eye).normalize(), to = this.e, own = w.ship.under(this.sight.set(eye, d)) && this.far < eye.distanceTo(p) + 26, far = own || this.far > 900 ? 0 : this.far, aim = w.wild.aim(eye, d, far, to);
    if (!aim) { if (far > 0 && far < 420) to.copy(this.hit); else { const k = d.y < -0.02 ? Math.min(320, eye.y / -d.y) : 320; to.copy(eye).addScaledVector(d, k); if (d.y >= -0.02) to.y = Math.min(to.y, 60); } }
    let dx = to.x - p.x, dz = to.z - p.z, D = Math.max(1, Math.hypot(dx, dz)); if (!aim && D < 34) { const k = 34 / D; to.x = p.x + dx * k; to.z = p.z + dz * k; dx *= k; dz *= k; D = 34; }
    const side = Math.sign(dx * -s.fz + dz * s.fx) || 1, along = clamp((dx * s.fx + dz * s.fz) * 0.05, -7, 9); b.p.set(p.x + s.fx * along - s.fz * side * 5.2, p.y + 4.6, p.z + s.fz * along + s.fx * side * 5.2);
    const T = flight(b.p.distanceTo(to)); b.v.set((to.x - b.p.x) / T, (to.y - b.p.y) / T + 4.9 * T, (to.z - b.p.z) / T); b.aim = aim; b.left = T; b.owed = 0; b.on = b.m.visible = true; b.m.position.copy(b.p);
    const n = this.d.copy(b.v).normalize(); for (let i = 0; i < 26; i++) { const k = 2 + i * 0.8, h = (i * 0.618) % 1, j = (i * 0.382) % 1; w.wild.spray.emit(w.t + i * 0.003, b.p.x + n.x, b.p.y + n.y, b.p.z + n.z, n.x * k + (h - 0.5) * 4 + s.fx * s.speed, 2.6 + n.y * k + 2.4 * j, n.z * k + (j - 0.5) * 4 + s.fz * s.speed, 1.6 + 2.2 * h); } // a bank of smoke, rolling out along the shot
    this.lp.copy(b.p).addScaledVector(n, 1.5); this.flash = 1; s.kick(side); w.sound.boom(); return true;
  }

  update(dt: number) {
    const { w } = this, { cam } = w, m = w.state.mode, live = this.at.x < 2 && !w.reading && w.post.bank < 0.3 && m !== "voyage" && m !== "letter";
    if (live && w.t - this.askAt > 0.045) { this.askAt = w.t; w.post.ask(this.at.x, this.at.y); }
    const got = w.post.told; if (got) { w.post.told = null; this.d.set(got.x, got.y, 0.5).unproject(cam).sub(cam.position).normalize(); cam.getWorldDirection(this.e); this.far = Math.min(1e4, got.depth / Math.max(0.05, this.d.dot(this.e))); this.hit.copy(cam.position).addScaledVector(this.d, this.far); this.wet = this.far < 600 && Math.abs(this.hit.y - w.ocean.waves.height(this.hit.x, this.hit.z)) < 0.35 + this.far * 0.012 && w.ground(this.hit.x, this.hit.z) < 0.05; }
    const dx = this.was.x > 2 ? 0 : this.at.x - this.was.x, dy = this.was.x > 2 ? 0 : this.at.y - this.was.y, v = Math.hypot(dx * cam.aspect, dy) / Math.max(dt, 1e-3); this.was.copy(this.at); this.pace = damp(this.pace, live ? v : 0, 9, dt);
    // drawn through water, it leaves rings
    if (live && !w.calm && this.wet && this.pace > 0.08 && this.far < 170) { const l = 0.35 + this.far * 0.045, q = this.last; if (w.t - this.ringAt > 0.09 && Math.hypot(q.x - this.hit.x, q.z - this.hit.z) > l * 0.8) { q.copy(this.hit); this.ringAt = w.t; w.ocean.ring(w.t, q.x, q.z, l); } }
    // a quick stroke is wind: it bends whatever grows where it passed
    { const g = U.uGust.value, d = U.uGustDir.value; if (live && !w.calm && !w.gaze.held && this.pace > 1.6 && this.far < 200) { const e = cam.matrixWorld.elements; g.x = this.hit.x; g.y = this.hit.z; g.z = 4 + this.far * 0.16; g.w = Math.min(1, g.w + this.pace * dt * 1.7); d.set(e[0] * dx + -e[8] * dy, e[2] * dx + -e[10] * dy).normalize(); } g.w = damp(g.w, 0, 1.5, dt); }
    // after dark it carries a light, held a little way off whatever it points at
    const sky = w.sky.now, dark = live && !this.touch && m === "isle" ? w.dark(DARK) : 0; this.lit = damp(this.lit, this.far < 130 ? dark : dark * 0.25, 4, dt);
    this.light.visible = true; if (this.lit > 0.01) {
      const off = clamp(this.far * 0.13, 0.35, 6), reach = Math.min(this.far, 110); this.d.set(this.at.x, this.at.y, 0.5).unproject(cam).sub(cam.position).normalize(); this.e.copy(cam.position).addScaledVector(this.d, Math.max(0.6, reach - off)); this.e.y += off * 0.25;
      if (this.lp.distanceToSquared(this.e) > 3600) this.lp.copy(this.e); this.lp.lerp(this.e, 1 - Math.exp(-11 * dt)); this.light.position.copy(this.lp); this.light.distance = off * 9; const breathe = w.calm ? 1 : 0.96 + 0.04 * Math.sin(w.t * 3.1); this.light.intensity = this.lit * 5.2 * Math.pow(off, 1.8) * breathe / Math.max(0.6, sky.exposure * 0.45);
      this.glow.visible = true; this.glow.position.copy(this.lp); this.glow.scale.setScalar(cam.position.distanceTo(this.lp) * 0.055); this.glow.material.opacity = this.lit * 0.5 * breathe;
    } else { this.light.intensity = 0; this.glow.visible = false; }
    this.flash *= Math.exp(-14 * dt); if (this.flash > 0.02) { this.light.position.copy(this.lp); this.light.distance = 60; this.light.intensity = this.flash * 2600; this.glow.visible = true; this.glow.position.copy(this.lp); this.glow.scale.setScalar(4 + 13 * this.flash); this.glow.material.opacity = Math.min(1, this.flash * 1.6); }
    for (let i = 0; i < this.balls.length; i++) { const b = this.balls[i], air = w.wild.air; if (!b.on) { if (b.left !== 0) { b.left = 0; air.lamp(6 + i, w.t, 0, 0, 0, 0, 0); } continue; }
      // it bends a little to follow what it was meant for, since that won't stand still; and gets there when it said it would
      if (b.aim) { if (!b.aim.at(this.mark)) b.aim = null; else { const T = Math.max(b.left, dt); if (b.left <= dt) { b.p.copy(this.mark); b.on = b.m.visible = false; w.wild.land(b.aim, b.p, b.v, w.t); continue; } b.v.set((this.mark.x - b.p.x) / T, (this.mark.y - b.p.y) / T + 4.9 * T, (this.mark.z - b.p.z) / T); } }
      else { const m = w.wild.struck(b.p, b.v, dt, this.mark); if (m) { b.on = b.m.visible = false; w.wild.land(m, this.mark, b.v, w.t); continue; } }
      b.left = Math.max(1e-4, b.left - dt); const far0 = cam.position.distanceTo(b.p), step = b.v.length() * dt; b.owed += step; for (let n = 0; b.owed > 5 && n < 6; n++) { b.owed -= 5; const k = b.owed / Math.max(step, 1e-3), h = (i * 0.37 + b.left * 13.7 + n * 0.618) % 1; air.emit(w.t, b.p.x + b.v.x * dt * (1 - k), b.p.y + b.v.y * dt * (1 - k), b.p.z + b.v.z * dt * (1 - k), b.v.x * 0.02, 0.6, b.v.z * 0.02, 0.8 + far0 * 0.006 + 0.5 * h, h > 0.5 ? VAPOUR : SMOKE, 0.8 + 0.5 * h, 0.1); } // a thread of smoke, or nobody would see it go
      air.lamp(6 + i, w.t, b.p.x, b.p.y, b.p.z, 2.2 + far0 * 0.016, 0.42);
      b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.m.position.copy(b.p); b.m.scale.setScalar(1 + far0 * 0.004); const g = w.ground(b.p.x, b.p.z), y = g > 0.2 ? g : w.ocean.waves.height(b.p.x, b.p.z); if ((b.p.y > y || b.aim) && b.p.y > -30) continue;
      b.on = b.m.visible = false; const far = b.p.distanceTo(cam.position); if (g > 0.2) { for (let i = 0; i < 10; i++) { const a = i * 2.4; w.wild.spray.emit(w.t, b.p.x, y + 0.3, b.p.z, Math.cos(a) * (2 + (i % 3)), 4 + (i % 4) * 1.6, Math.sin(a) * (2 + (i % 3)), 1.2); } } else { this.splash(b.p.x, b.p.z, 22, 2.2, 15); w.ocean.poke(b.p.x, b.p.z, 2.6, -11); w.ocean.ring(w.t, b.p.x, b.p.z, 7, true); w.wild.hits.push({ x: b.p.x, z: b.p.z, r: 5, until: w.t + 0.5 }); }
      w.sound.plop(0.32, 0.9 * clamp(90 / far, 0.15, 1));
    }
  }
}
