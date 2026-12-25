// The ship is the first thing on screen, so she travels light. Halves the maps nobody can read at sailing distance: roughness, ropes, and below decks.
// node tools/ship.mjs in.glb out.glb   (in: the output of optimize.mjs)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import fs from "node:fs";
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const [from, to] = process.argv.slice(2), io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(from), was = fs.statSync(from).size;
for (const t of doc.getRoot().listTextures()) {
  const n = t.getName(), small = /rough|metal|interior|rigging_nor|sails_nor|details_nor/.test(n); if (!small || t.getSize()[0] <= 512) continue;
  t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).resize(512, 512).webp({ quality: 80 }).toBuffer()));
}
await io.write(to, doc); console.log(Math.round(was / 1024), "->", Math.round(fs.statSync(to).size / 1024), "KB");
