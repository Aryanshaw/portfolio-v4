// The letter's paper: rag fibres, folds, damp, a torn edge. node tools/paper.mjs  Two cuts: a page, and a long strip for phones, so neither is stretched.
import sharp from "sharp";
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; };
const fbm = (x, y, s, o = 5) => { let a = 0.5, v = 0; for (let k = 0; k < o; k++) { v += a * vn(x, y, s + k); x *= 2.03; y *= 2.03; a *= 0.5; } return v; }, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
async function cut(name, W, H, folds) {
  const fib = new Float32Array(W * H); // hairs of rag laid every way in the pulp
  for (let k = 0; k < (W * H) / 900; k++) { let x = hash(k, 1, 5) * W, y = hash(k, 2, 5) * H, a = hash(k, 3, 5) * 6.283; const n = 12 + hash(k, 4, 5) * 46, v = (hash(k, 5, 5) - 0.42) * 0.09, w = (hash(k, 6, 5) - 0.5) * 0.09; for (let i = 0; i < n; i++) { const q = Math.round(y) * W + Math.round(x); if (x >= 0 && x < W && y >= 0 && y < H) fib[q] += v; x += Math.cos(a); y += Math.sin(a); a += w; } }
  const spots = Array.from({ length: Math.round((W * H) / 42000) }, (_, k) => [hash(k, 1, 90) * W, hash(k, 2, 90) * H, 1.5 + hash(k, 3, 90) ** 3 * 11, 0.05 + hash(k, 4, 90) * 0.13]);
  const fox = new Float32Array(W * H); for (const [cx, cy, r, a] of spots) for (let y = Math.max(0, cy - 3 * r | 0); y < Math.min(H, cy + 3 * r); y++) for (let x = Math.max(0, cx - 3 * r | 0); x < Math.min(W, cx + 3 * r); x++) { const d = Math.hypot(x - cx, y - cy) / r + (vn(x * 0.3, y * 0.3, 91) - 0.5) * 0.8; fox[y * W + x] += a * Math.exp(-d * d); }
  const o = Buffer.alloc(W * H * 4), hy = Array.from({ length: folds }, (_, i) => ((i + 1) / (folds + 1)) * H + (hash(i, 7, 7) - 0.5) * 18), vx = W * 0.503;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const e = Math.min(x, W - x, y, H - y) - 12, i = y * W + x, tear = e - (fbm(x * 0.011, y * 0.011, 3) - 0.3) * 40 - (vn(x * 0.09, y * 0.09, 9) - 0.5) * 7 - (vn(x * 0.5, y * 0.5, 12) - 0.5) * 3;
    const wet = fbm(x * 0.0023 + 3, y * 0.0023 + 1, 21, 4) + (vn(x * 0.03, y * 0.03, 22) - 0.5) * 0.015, damp = ss(0.52, 0.56, wet), tide = damp * ss(0.62, 0.545, wet); // sea water dries from the middle and leaves its dirt at the rim
    let k = 1 + (fbm(x * 0.005, y * 0.005, 40) - 0.48) * 0.16 + (fbm(x * 0.05, y * 0.05, 44, 3) - 0.44) * 0.07 + (vn(x * 0.12, y * 1.1, 50) - 0.5) * 0.018 + (hash(x, y, 60) - 0.5) * 0.035 + fib[i], worn = 0;
    const j = hy.filter((f) => f < y).length, a = hy[j - 1] ?? 0, b = hy[j] ?? H, u = (y - a) / (b - a); k += (j % 2 ? 1 : -1) * 0.05 * (u - 0.5); // each panel still leans the way it was folded
    for (let n = 0; n < hy.length; n++) { const d = y - hy[n] - (fbm(x * 0.012, n, 70, 3) - 0.45) * 7, s = n % 2 ? 1 : -1; k += s * 0.07 * Math.exp(-((d + 4) ** 2) / 40) - s * 0.09 * Math.exp(-((d - 4) ** 2) / 40) - 0.05 * Math.exp(-(d * d) / 500); worn = Math.max(worn, Math.exp(-(d * d) / 3) * ss(0.35, 0.7, vn(x * 0.06, n * 9, 73))); }
    { const d = x - vx - (fbm(y * 0.012, 2, 71, 3) - 0.45) * 6; k += 0.05 * Math.exp(-((d + 4) ** 2) / 34) - 0.06 * Math.exp(-((d - 3) ** 2) / 34) + (x < vx ? 0.012 : -0.012); worn = Math.max(worn, 0.8 * Math.exp(-(d * d) / 3) * ss(0.4, 0.75, vn(y * 0.06, 5, 74))); }
    for (const f of hy) worn = Math.max(worn, ss(13, 4, Math.hypot((x - vx) * 0.8, y - f) + (vn(x * 0.22, y * 0.22, 75) - 0.5) * 9) * 0.8); // rubbed thin where two folds cross
    const age = ss(150, 0, tear) * 0.13, lip = ss(9, 1.5, tear) * (0.55 + 0.45 * vn(x * 0.2, y * 0.2, 80)), under = ss(16, 9, tear) * ss(4, 9, tear) * 0.07; // torn, not burnt: the core of the sheet shows pale at the lip
    k *= 1 - age - 0.05 * damp - under; const S = 0.2 * tide + fox[i] + age * 0.6, c = [226, 211, 178].map((v, n) => { let q = v * k * (1 - S * [0.3, 0.52, 0.8][n]); q += ([238, 229, 208][n] - q) * Math.min(0.85, lip * 0.75 + worn * 0.6); return q; });
    for (let n = 0; n < 3; n++) o[i * 4 + n] = Math.max(0, Math.min(255, c[n])); o[i * 4 + 3] = 255 * ss(-0.8, 1.2, tear);
  }
  console.log(name, (await sharp(o, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 72, alphaQuality: 80 }).toFile(`public/p/${name}.webp`)).size);
}
await cut("letter", 1000, 1500, 2);
await cut("letter_tall", 660, 2480, 5);
