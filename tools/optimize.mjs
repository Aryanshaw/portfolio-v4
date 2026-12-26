// Shrinks Poly Haven (CC0) scans for the web. node tools/optimize.mjs <raw dir> [name...]
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, resample, weld, simplify, textureCompress, prune, meshopt, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";

// name: [target triangles, texture size]
const T = {
  captain: [1e6, 1024], drake: [1e6, 1024], serpent: [1e6, 1024], dolphin: [1e6, 1024], mermaid: [1e6, 1024], giant: [1e6, 512], titan: [1e6, 2048], arm: [1e6, 1024], raft: [1e6, 512], palm: [1e6, 512], grove: [1e6, 512], tree: [1e6, 512], palm_far: [1e6, 512], tree_far: [1e6, 512],
  ship_pinnace: [95e3, 1024], dutch_ship_large_01: [40e3, 1024], dutch_ship_medium: [32e3, 1024],
  coastal_cliff_01: [26e3, 1024], coastal_cliff_02: [26e3, 1024], coast_rocks_01: [26e3, 1024], coast_line_01: [16e3, 1024],
  rock_face_01: [8e3, 1024], rock_face_02: [8e3, 1024], namaqualand_cliff_01: [9e3, 1024], namaqualand_boulder_04: [3e3, 512], rock_moss_set_01: [4.2e3, 512],
  modular_fort_01: [22e3, 1024], modular_wooden_pier: [15e3, 1024], treasure_chest: [14e3, 1024], wooden_barrels_01: [9e3, 1024], wine_barrel_01: [3e3, 512],
  wooden_crate_01: [2.5e3, 512], wooden_crate_02: [2.5e3, 512], wooden_lantern_01: [4e3, 512], Lantern_01: [7e3, 512], cannon_01: [10e3, 512], wooden_bucket_01: [2e3, 512],
  seadogs_compass: [6e3, 512], lantern_chandelier_01: [4e3, 512], book_encyclopedia_set_01: [6e3, 512], WoodenTable_01: [1e3, 512], wooden_stool_01: [3e3, 512], wine_bottles_01: [6e3, 512],
  pachira_aquatica_01: [8e3, 512], fern_02: [6.3e3, 512], calathea_orbifolia_01: [8e3, 512], anthurium_botany_01: [9e3, 512], shrub_02: [18e3, 512], shrub_03: [8e3, 512], shrub_04: [12e3, 512],
  grass_bermuda_01: [1e3, 512], dead_tree_trunk_02: [5e3, 512], gothic_statue: [14e3, 1024], wooden_handle_saber: [2e3, 512], ocean_buoy: [6e3, 512], wooden_ladder: [3e3, 512], standing_chalkboard_01: [2e3, 512],
};
const [raw, ...only] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
let total = 0;
for (const [name, [tris, size]] of Object.entries(T)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(fs.existsSync(`${raw}/${name}.glb`) ? `${raw}/${name}.glb` : `${raw}/${name}/${name}.gltf`);
  if (name === "captain" || name === "drake") await doc.transform(resample()); else for (const a of doc.getRoot().listAnimations()) a.dispose();
  // Blender writes an empty first colour layer; ours is the second
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const c = p.getAttribute("COLOR_1"); if (c) p.setAttribute("COLOR_0", c).setAttribute("COLOR_1", null); }
  if (name === "captain") for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { // hems were laid one sheet to the right for the bake; and one byte is plenty for how much a thread sways
    const u = p.getAttribute("TEXCOORD_0"), f = p.getAttribute("_FLOW"), a = u.getArray().slice(); for (let i = 0; i < a.length; i += 2) if (a[i] > 1) a[i] -= 1; u.setArray(a);
    if (f && /cloth/.test(m.getName())) f.setArray(Uint8Array.from(f.getArray(), (v) => Math.round(Math.min(1, Math.max(0, v)) * 255))).setNormalized(true); else p.setAttribute("_FLOW", null);
  }
  const count = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);
  const before = count();
  await doc.transform(dedup(), weld());
  if (before > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / before, error: 0.02 }));
  await doc.transform(prune({ keepAttributes: true }), textureCompress({ encoder: sharp, targetFormat: "webp", resize: [size, size], quality: 82 }), unpartition(), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  const out = `public/m/${name}.glb`;
  await io.write(out, doc);
  const kb = fs.statSync(out).size / 1024; total += kb;
  console.log(name, Math.round(before), "->", Math.round(count()), Math.round(kb) + "KB", "skins", doc.getRoot().listSkins().length);
}
console.log("total", (total / 1024).toFixed(1), "MB");
