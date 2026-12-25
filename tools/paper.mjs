// The letter's paper: fibres, damp, folds, a burnt and torn edge. node tools/paper.mjs
import sharp from "sharp";
const W = 1100, H = 1500, hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; };
const fbm = (x, y, s, o = 5) => { let a = 0.5, v = 0; for (let k = 0; k < o; k++) { v += a * vn(x, y, s + k); x *= 2.03; y *= 2.03; a *= 0.5; } return v; }, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const o = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const e = Math.min(x, W - x, y, H - y) - 14, tear = e - (fbm(x * 0.012, y * 0.012, 3) - 0.32) * 46 - (vn(x * 0.13, y * 0.13, 9) - 0.5) * 7, damp = ss(0.52, 0.66, fbm(x * 0.0034 + 3, y * 0.0034, 21)), ring = Math.exp(-(((fbm(x * 0.0034 + 3, y * 0.0034, 21) - 0.53) / 0.008) ** 2));
  let k = 1 + (fbm(x * 0.006, y * 0.006, 40) - 0.5) * 0.2 + (vn(x * 0.7, y * 0.06, 50) - 0.5) * 0.045 + (vn(x * 0.08, y * 0.8, 52) - 0.5) * 0.04 + (hash(x, y, 60) - 0.5) * 0.05;
  for (const f of [H * 0.335, H * 0.665]) { const d = y - f + (vn(x * 0.02, 1, 70) - 0.5) * 5; k += 0.1 * Math.exp(-((d + 3) ** 2) / 14) - 0.2 * Math.exp(-((d - 1) ** 2) / 7) - 0.05 * ss(46, 0, Math.abs(d)); } { const d = x - W * 0.5 + (vn(y * 0.02, 2, 71) - 0.5) * 4; k -= 0.1 * Math.exp(-(d * d) / 6) - 0.05 * Math.exp(-((d + 3) ** 2) / 10); }
  k *= 1 - 0.1 * damp - 0.13 * ring; const burn = ss(52, 2, tear), c = [226, 206, 164].map((v, i) => v * k * (1 - burn * [0.62, 0.74, 0.86][i]) * (i === 2 ? 1 - 0.06 * damp : 1)); const q = (y * W + x) * 4; for (let i = 0; i < 3; i++) o[q + i] = Math.max(0, Math.min(255, c[i])); o[q + 3] = 255 * ss(-1, 1.6, tear);
}
await sharp(o, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 80, alphaQuality: 90 }).toFile("public/t/paper.webp");
