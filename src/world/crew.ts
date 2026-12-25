import * as THREE from "three";
import { model } from "./assets";

export type Pose = "stand" | "hat" | "sit";
/** The captain. Always somewhere in the picture, never quite facing you. */
export async function captain(pose: Pose, x: number, y: number, z: number, ry: number, into: THREE.Object3D) {
  const g = (await model("captain")).clone(true), o = new THREE.Group();
  for (const c of [...g.children]) if (c.name === pose) o.add(c);
  o.position.set(x, y, z); o.rotation.y = ry;
  o.traverse((m) => { const s = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (s) { (m as THREE.Mesh).castShadow = true; } });
  into.add(o); return o;
}
