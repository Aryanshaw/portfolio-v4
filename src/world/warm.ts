import * as THREE from "three";

const LAYER = 30, SLICE = 5; // a layer only this pass looks at, and how many milliseconds it may take out of a frame
/** Until the next frame, or a moment later if the tab is hidden and no frame is coming. */
export const breath = () => new Promise<void>((r) => { const t = setTimeout(done, 60); const f = requestAnimationFrame(done); function done() { clearTimeout(t); cancelAnimationFrame(f); r(); } });

function textures(root: THREE.Object3D) {
  const out = new Set<THREE.Texture>(), take = (v: unknown) => { const t = v as THREE.Texture | null; if (t?.isTexture && !t.isRenderTargetTexture && t.image) out.add(t); };
  root.traverse((o) => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) { Object.values(x).forEach(take); Object.values((x as THREE.ShaderMaterial).uniforms ?? {}).forEach((u) => take(u?.value)); } });
  return out;
}

/**
 * Hands everything in a group to the graphics chip a little at a time, before anyone sees it.
 * Left alone, the first frame that shows an island sends it all at once, and the picture stops for half a second.
 */
export async function warm(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, root: THREE.Object3D, gone: () => boolean) {
  let t0 = performance.now(); const rest = async () => { if (performance.now() - t0 > SLICE) { await breath(); t0 = performance.now(); } };
  for (const t of textures(root)) { if (gone()) return; const i = t.image as HTMLImageElement; if (i.decode && i.src) await i.decode().catch(() => undefined); t0 = Math.max(t0, performance.now() - SLICE); r.initTexture(t); await rest(); }
  const all: THREE.Object3D[] = [], draw: THREE.Object3D[] = []; root.traverse((o) => { all.push(o); if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (o as THREE.Line).isLine) draw.push(o); });
  scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAYER); });
  const eye = new THREE.PerspectiveCamera().copy(cam as THREE.PerspectiveCamera, false), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); eye.layers.set(LAYER);
  while (draw.length && !gone()) {
    await breath(); t0 = performance.now();
    // everything between here and the end of the pass is put back before the next frame is drawn
    const was = all.map((o) => o.visible), had = root.parent, target = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; if (!had) scene.add(root); for (const o of all) o.visible = true;
    r.shadowMap.autoUpdate = false; r.setRenderTarget(rt);
    do {
      const o = draw.pop()!, cull = o.frustumCulled, m = o as THREE.InstancedMesh, n = m.isInstancedMesh ? m.count : -1; o.frustumCulled = false; o.layers.enable(LAYER); if (n > 1) { if (!m.boundingSphere) m.computeBoundingSphere(); m.count = 1; } // measured first, or three would remember the size of one copy as the size of them all
      r.shadowMap.needsUpdate = o.castShadow; r.render(scene, eye);
      if (n > 1) m.count = n; o.frustumCulled = cull; o.layers.disable(LAYER);
    } while (draw.length && performance.now() - t0 < SLICE);
    r.setRenderTarget(target); r.shadowMap.autoUpdate = auto; all.forEach((o, i) => (o.visible = was[i])); if (!had) scene.remove(root);
  }
  rt.dispose();
}
