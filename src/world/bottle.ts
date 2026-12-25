import * as THREE from "three";
import { canvasTexture } from "./isles/common";
import { weather } from "./shared";
import type { Waves } from "./waves";

/** A letter in green glass, adrift. */
export class Bottle {
  root = new THREE.Group();
  constructor() {
    const p = [[0, 0.02], [0.5, 0], [0.66, 0.07], [0.7, 0.2], [0.7, 1.5], [0.64, 1.78], [0.42, 2.04], [0.25, 2.26], [0.22, 2.75], [0.29, 2.78], [0.29, 2.92], [0.21, 2.94]].map(([x, y]) => new THREE.Vector2(x, y));
    const shell = new THREE.LatheGeometry(p, 40), glass = weather(new THREE.MeshStandardMaterial({ color: 0x4f7d52, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }));
    const back = new THREE.Mesh(shell, glass); back.renderOrder = 6; const g = new THREE.Group(); g.add(back);
    const paper = canvasTexture(256, 256, (c) => { c.fillStyle = "#dcc596"; c.fillRect(0, 0, 256, 256); c.fillStyle = "rgba(50,32,12,.55)"; for (let y = 20; y < 246; y += 15) for (let x = 14; x < 236;) { const w = 6 + Math.random() * 26; c.fillRect(x, y, w, 2.4); x += w + 7; } }); paper.wrapS = THREE.RepeatWrapping;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 1.6, 26, 1, true), weather(new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95, side: THREE.DoubleSide }))); roll.position.set(0.12, 0.98, 0.1); roll.rotation.z = 0.16; g.add(roll);
    const string = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 8, 28), weather(new THREE.MeshStandardMaterial({ color: 0x7c1f14, roughness: 0.9 }))); string.rotation.x = Math.PI / 2; string.position.copy(roll.position); g.add(string);
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.19, 0.42, 18), weather(new THREE.MeshStandardMaterial({ color: 0xa77a4b, roughness: 0.95 }))); cork.position.y = 2.95; cork.castShadow = true; g.add(cork);
    g.position.y = -1.0; const tilt = new THREE.Group(); tilt.add(g); tilt.rotation.z = 1.05; tilt.rotation.y = 0.7; tilt.scale.setScalar(0.3); this.root.add(tilt); this.root.traverse((o) => { o.layers.enable(1); o.frustumCulled = false; });
  }
  update(t: number, waves: Waves) {
    const p = this.root.position, h = waves.height(p.x, p.z, t); p.y = h + 0.13;
    this.root.rotation.set((waves.height(p.x, p.z + 1.5, t) - h) * 0.4 + 0.1 * Math.sin(t * 1.7), 0.3 * Math.sin(t * 0.23), (h - waves.height(p.x + 1.5, p.z, t)) * 0.4 + 0.12 * Math.sin(t * 1.3));
  }
}
