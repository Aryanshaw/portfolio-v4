// A sheet of leaves, ready for the world: half size, each quarter brought to the green wanted of it, and leaf colour spread under the clear parts so that
// small copies of the picture don't pick up black. node tools/leaves.mjs in.png out.webp [r,g,b r,g,b r,g,b r,g,b]   (mean linear colour of the four quarters)
import sharp from "sharp"; const [src, out, ...want] = process.argv.slice(2), S = 1024, N = S * S;
const px = await sharp(src).resize(S, S, { kernel: "lanczos3" }).ensureAlpha().raw().toBuffer(), lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
const sum = [0, 1, 2, 3].map(() => [0, 0, 0, 0]), at = (i) => (i % S >= S / 2 ? 1 : 0) + (i >= N / 2 ? 2 : 0);
for (let i = 0; i < N; i++) { const q = sum[at(i)], a = px[i * 4 + 3] / 255; q[3] += a; for (let c = 0; c < 3; c++) q[c] += a * lin(px[i * 4 + c]); }
sum.forEach((q, k) => console.log(["top left", "top right", "bottom left", "bottom right"][k], "mean", q.slice(0, 3).map((v) => (v / q[3]).toFixed(4)).join(), "cover", (q[3] / (N / 4)).toFixed(2)));
if (want.length) for (let i = 0; i < N; i++) { const k = at(i), w = want[k].split(",").map(Number); for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(srgb((lin(px[i * 4 + c]) * w[c] * sum[k][3]) / sum[k][c])); }
const plane = (c) => Buffer.from(Uint8Array.from({ length: N }, (_, i) => (c < 3 ? Math.round((px[i * 4 + c] * px[i * 4 + 3]) / 255) : px[i * 4 + 3]))), planes = [0, 1, 2, 3].map(plane);
const wide = await Promise.all([2, 7, 24, 90].map((r) => Promise.all(planes.map((p) => sharp(p, { raw: { width: S, height: S, channels: 1 } }).blur(r).toColourspace("b-w").raw().toBuffer()))));
const rgb = Buffer.alloc(N * 3), a = Buffer.alloc(N);
for (let i = 0; i < N; i++) { a[i] = px[i * 4 + 3]; if (a[i] > 200) { px.copy(rgb, i * 3, i * 4, i * 4 + 3); continue; } const w = wide.find((w) => w[3][i] > 40) ?? wide[3]; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.min(255, (w[c][i] * 255) / Math.max(1, w[3][i])); }
await sharp(rgb, { raw: { width: S, height: S, channels: 3 } }).joinChannel(a, { raw: { width: S, height: S, channels: 1 } }).webp({ quality: 82, alphaQuality: 88 }).toFile(out);
