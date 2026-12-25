import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { weather } from "./shared";

export const manager = new THREE.LoadingManager();
// a file's address carries a mark of its contents (next.config.ts), so yesterday's model never meets today's code
const marks: Record<string, string> = JSON.parse(process.env.ASSETS ?? "{}");
for (const m of [manager, THREE.DefaultLoadingManager]) m.setURLModifier((u) => (marks[u] ? `${u}?v=${marks[u]}` : u));
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<THREE.Group>>();

/** A model with our air on every material. Shared: clone before moving it. */
export function model(name: string): Promise<THREE.Group> {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(`/m/${name}.glb`).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        m.layers.enable(1);
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
          const s = x as THREE.MeshStandardMaterial;
          const glass = s as THREE.MeshPhysicalMaterial;
          if (glass.transmission > 0) glass.transmission = 0; // set on a brass lantern by mistake, and refraction draws the whole island twice
          if (!s.userData.w) { s.userData.w = 1; if (s.transparent) { s.transparent = false; s.alphaTest = 0.5; } if (s.map) s.map.anisotropy = 8;
            if (/rock_moss/.test(s.name)) { s.metalness = 0; s.metalnessMap = null; } // this scan came with roughness in every channel, and would shine like tin
            else if (s.metalnessMap && !s.aoMap) { s.aoMap = s.metalnessMap; s.aoMapIntensity = 1; } // the scans keep their occlusion in the red channel
            s.userData.wet = /ship|pier|cliff|rock|boulder/.test(name) ? 1 : 0;
            if (/leaves|fern|anthurium|calathea/.test(s.name)) s.userData.rim = 0;
            weather(s); }
        }
      });
      g.scene.animations = g.animations;
      return g.scene;
    });
    cache.set(name, p);
  }
  return p;
}

export function texture(url: string, srgb = false) {
  const t = new THREE.TextureLoader(manager).load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
