import * as THREE from "three";
import { model } from "./assets";
import { canvasTexture, cloth } from "./isles/common";
import { THRU, clamp, damp, weather } from "./shared";
import type { Waves } from "./waves";

/** The black flag: a skull over a pair of angle brackets where the bones would be. */
const jolly = () => canvasTexture(768, 494, (c) => {
  c.fillStyle = "#0c0c0d"; c.fillRect(0, 0, 768, 494); c.fillStyle = c.strokeStyle = "#e9e2d0"; c.save(); c.translate(384, 214);
  c.beginPath(); c.ellipse(0, -30, 98, 92, 0, 0, 7); c.fill(); c.beginPath(); c.roundRect(-56, 26, 112, 74, 18); c.fill();
  c.fillStyle = "#0c0c0d"; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 40, -18, 27, 31, s * 0.2, 0, 7); c.fill(); } c.beginPath(); c.moveTo(0, 12); c.lineTo(-14, 40); c.lineTo(14, 40); c.fill(); for (const x of [-28, 0, 28]) c.fillRect(x - 3, 64, 6, 36);
  c.lineWidth = 27; c.lineCap = c.lineJoin = "round"; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 158, 28); c.lineTo(s * 236, 104); c.lineTo(s * 158, 180); c.stroke(); } c.beginPath(); c.moveTo(42, 134); c.lineTo(-42, 226); c.stroke(); c.restore();
});

export class Ship {
  root = new THREE.Group();
  /** Everything that rocks with the hull. */
  body = new THREE.Group();
  heading = 0; // radians, 0 = -z
  speed = 0;
  throttle = 0;
  rudder = 0;
  private y = 0; private vy = 0; private pitch = 0; private roll = 0; private vr = 0; private vp = 0;

  constructor() { this.root.add(this.body); }

  private ready?: Promise<unknown>;
  load() { return (this.ready ??= this.build()); }
  private async build() {
    const g = (await model("ship_pinnace")).clone(true);
    g.rotation.y = Math.PI; // the scan faces +z
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      const s = m.material as THREE.MeshStandardMaterial;
      if (/sail/i.test(m.name + s.name) && s.userData.w !== 2) {
        s.userData.w = 2;
        s.side = THREE.DoubleSide;
        // canvas is thin: low sun should glow through it
        weather(s, (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
            { ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); float back=max(0.,-dot(nv,uSunDir)*sign(dot(nv,normalize(cameraPosition-vAirPos))));
              outgoingLight+=diffuseColor.rgb*vec3(1.1,.98,.8)*uSunCol*back*thru*.2; }
            #include <opaque_fragment>`);
        }, "sail");
        s.needsUpdate = true;
      }
    });
    this.body.add(g);
    // the masthead is wherever the rigging is tallest
    g.updateMatrixWorld(true);
    const top = new THREE.Vector3(0, -1, 0), v = new THREE.Vector3(), inv = this.body.matrixWorld.clone().invert();
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !/rigging/.test(m.name)) return; const p = m.geometry.getAttribute("position"); for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); if (v.y > top.y) top.copy(v); } });
    const f = cloth(jolly(), 4.2, 2.7, { hoist: true, wind: 1.25, tatter: 0.55, seed: 8 }); f.rotation.y = -Math.PI / 2 + 0.5; f.position.copy(top).add(new THREE.Vector3(Math.cos(f.rotation.y) * 2.1, -1.6, -Math.sin(f.rotation.y) * 2.1)); f.frustumCulled = false; this.body.add(f);
    return g;
  }

  get fx() { return Math.sin(this.heading); }
  get fz() { return -Math.cos(this.heading); }

  update(dt: number, t: number, waves: Waves) {
    const p = this.root.position;
    this.speed = damp(this.speed, this.throttle, 0.55, dt);
    this.heading += this.rudder * dt * 0.34 * clamp(this.speed / 9, 0.12, 1);
    p.x += this.fx * this.speed * dt;
    p.z += this.fz * this.speed * dt;
    const at = (f: number, s: number) => waves.height(p.x + this.fx * f - this.fz * s, p.z + this.fz * f + this.fx * s, t);
    const bow = at(14, 0), stern = at(-14, 0), port = at(0, -5), star = at(0, 5), mid = at(0, 0);
    const ty = (bow + stern + port + star + mid) / 5;
    // sprung, so it has weight and arrives late
    this.vy += ((ty - this.y) * 5 - this.vy * 2.6) * dt; this.y += this.vy * dt;
    this.vp += ((Math.atan2(bow - stern, 28) * 0.9 - this.pitch) * 4 - this.vp * 2.4) * dt; this.pitch += this.vp * dt;
    const heel = -this.rudder * 0.09 * clamp(this.speed / 12, 0, 1.3) - 0.035;
    this.vr += ((Math.atan2(port - star, 10) * 0.55 + heel - this.roll) * 2.4 - this.vr * 1.5) * dt; this.roll += this.vr * dt;
    p.y = this.y - 1.55; // the scan's keel depth leaves her riding high
    this.root.rotation.set(0, -this.heading, 0);
    this.body.rotation.set(this.pitch, 0, this.roll);
  }
}
