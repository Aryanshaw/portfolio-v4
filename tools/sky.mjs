// Packs an HDR panorama's upper half into an 8-bit log-encoded WebP and prints its sun. node tools/sky.mjs <dir>
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { FloatType } from "three";
import sharp from "sharp";
import fs from "node:fs";
const dir = process.argv[2], M = 24, K = 8, D = Math.log2(1 + M * K);
const names = { gold: "kloppenheim_06_puresky", day: "kloofendal_48d_partly_cloudy_puresky", storm: "kloppenheim_07_puresky", night: "qwantani_moonrise_puresky", dusk: "belfast_sunset_puresky" };
for (const [k, f] of Object.entries(names)) {
  const b = fs.readFileSync(`${dir}/${f}.hdr`);
  const { width: w, height: h, data } = new HDRLoader().setDataType(FloatType).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const H = h / 2, o = Buffer.alloc(w * H * 3);
  let best = 0, bx = 0, by = 0, avg = [0, 0, 0], hor = [0, 0, 0], wt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, l = data[i] + data[i + 1] + data[i + 2];
    if (l > best) { best = l; bx = x; by = y; }
    const c = Math.sin(((y + 0.5) / h) * Math.PI); wt += c;
    for (let j = 0; j < 3; j++) { const v = data[i + j]; avg[j] += Math.min(v, M) * c; if (y > H - 40) hor[j] += Math.min(v, M); o[(y * w + x) * 3 + j] = Math.round(255 * Math.min(1, Math.log2(1 + Math.min(v, M) * K) / D)); }
  }
  // sun radiance summed over a small disc round the peak
  const s = [0, 0, 0];
  for (let y = Math.max(0, by - 24); y < Math.min(H, by + 24); y++) for (let x = bx - 24; x < bx + 24; x++) { const i = (y * w + ((x + w) % w)) * 4; for (let j = 0; j < 3; j++) s[j] += Math.max(0, data[i + j] - 4); }
  const m = Math.max(...s) || 1;
  await sharp(o, { raw: { width: w, height: H, channels: 3 } }).webp({ quality: 90, smartSubsample: true }).toFile(`public/sky/${k}.webp`);
  await sharp(o, { raw: { width: w, height: H, channels: 3 } }).resize(1024, 256).webp({ quality: 88 }).toFile(`public/sky/${k}-s.webp`);
  const r = (a, n) => a.map((v) => +(v / n).toFixed(3));
  console.log(k, w + "x" + H, "peak", best.toFixed(0), "u", (bx / w).toFixed(4), "elev", (90 - ((by + 0.5) / h) * 180).toFixed(1), "sun", r(s, m), "avg", r(avg, wt), "hor", r(hor, w * 40), (fs.statSync(`public/sky/${k}.webp`).size / 1024).toFixed(0) + "KB");
}
