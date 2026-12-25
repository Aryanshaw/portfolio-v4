// Grows the six islands: a drawn shape, layered noise, then simulated rain. node tools/land.mjs [name]
import fs from "node:fs";
const N = 512, HALF = 240;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * f * (f * (f * 6 - 15) + 10); g = g * g * g * (g * (g * 6 - 15) + 10); const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; };
const fbm = (x, y, s, o = 6) => { let a = 0.5, v = 0; for (let k = 0; k < o; k++) { v += a * vn(x, y, s + k); [x, y] = [x * 1.62 + y * 1.18, -x * 1.18 + y * 1.62]; a *= 0.5; } return v; };
const ridge = (x, y, s, o = 6) => { let a = 0.5, v = 0, w = 1; for (let k = 0; k < o; k++) { let n = 1 - Math.abs(vn(x, y, s + k) * 2 - 1); n *= n * w; w = Math.min(1, n * 1.9); v += a * n; [x, y] = [x * 1.62 + y * 1.18, -x * 1.18 + y * 1.62]; a *= 0.5; } return v; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const gauss = (x, y, cx, cy, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));

// x east, y south, metres. Returns [height, softness]: soft ground erodes, hard rock does not.
const shapes = {
  // a cove inside a ring of limestone. The cliffs themselves are models (src/world/cliffs.ts): this is what they stand on.
  lagoon(x, y) {
    const a = Math.atan2(x, -y), wob = (fbm(x * 0.02 + 5, y * 0.02, 1, 3) - 0.5) * 22, r = Math.hypot(x, y) + wob, open = ss(1.7, 2.35, Math.abs(a));
    const shore = 80 + 7 * Math.sin(a * 2.3 + 0.6) + 5 * Math.sin(a * 4.1), d = r - shore; // inland is positive
    let h;
    if (d < 0) h = -1.9 * (1 - Math.exp(d / 13)) - 7 * ss(-20, -46, d); // a long pale shelf, then it drops away
    else h = 1.7 * ss(0, 17, d) + 1.6 * ss(12, 26, d) + ss(20, 62, d) * (9 + 15 * ridge(x * 0.017, y * 0.017, 20));
    h = mix(h, -9 - 3 * ss(60, 130, r), open); // the way in
    for (const [cx, cy, cr] of [[64, 17, 24], [-76, 66, 25], [116, 86, 30], [-104, 104, 26]]) h = Math.max(h, -11 + 10 * ss(cr * 1.9, cr * 0.3, Math.hypot(x - cx, y - cy))); // footings of the stacks
    return [mix(h, -26, ss(166, 212, Math.hypot(x, y) + (fbm(x * 0.013 + 3, y * 0.013, 5, 4) - 0.5) * 78)), 0.7];
  },
  fort(x, y) {
    const wx = x + (fbm(x * 0.02, y * 0.02, 2) - 0.5) * 44, wy = y + (fbm(x * 0.02, y * 0.02, 12) - 0.5) * 44;
    const r = Math.hypot(wx * 0.86, wy * 1.12), top = 25 + (fbm(x * 0.03, y * 0.03, 5) - 0.5) * 5;
    let h = mix(-24, top, ss(118, 82, r + ridge(x * 0.03, y * 0.03, 7) * 16));
    h += gauss(x, y, -52, -26, 34) * 13;
    const ramp = ss(26, 9, Math.abs(x + 6 + Math.sin(y * 0.04) * 8)) * ss(40, 78, y); // landing, south side
    h = mix(h, Math.min(h, mix(20, 0.9, ss(48, 118, y))), ramp);
    const spit = 10.6 * gauss(x, y, 8, 124, 40) - 9; if (y > 60) h = Math.max(h, spit);
    const stacks = Math.max(0, vn(x * 0.045, y * 0.045, 33) - 0.7) * 90 * ss(105, 125, r) * ss(185, 150, r);
    return [mix(Math.max(h, -20 + stacks * 1.5), -28, ss(195, 238, Math.hypot(x, y))), 0.45];
  },
  forge(x, y) {
    const wx = x + (fbm(x * 0.015, y * 0.015, 3) - 0.5) * 36, wy = y + (fbm(x * 0.015, y * 0.015, 13) - 0.5) * 36;
    const r = Math.hypot(wx, wy + 24), cone = 128 * Math.pow(Math.max(0, 1 - r / 205), 1.75);
    const rim = 92 - 0.05 * r; let h = -11 + cone * (0.86 + 0.32 * ridge(x * 0.018, y * 0.018, 30));
    const cr = Math.hypot(x, y + 24); if (cr < 34) h = Math.min(h, mix(66, rim, ss(12, 34, cr)));
    const ch = Math.abs(x - 10 - Math.sin(y * 0.05) * 13) , groove = ss(12, 3, ch) * ss(-18, -2, y) * ss(178, 140, y); h -= groove * 6.5; // the lava's road to the sea
    return [mix(h, -28, ss(190, 238, Math.hypot(wx, wy))), 0.8];
  },
  graves(x, y) {
    const n = vn(x * 0.022, y * 0.022, 41), r = Math.hypot(x, y);
    const teeth = Math.pow(ridge(x * 0.02, y * 0.02, 44), 2.2) * 56, ring = Math.exp(-(((r - 132) / 44) ** 2));
    let h = -8.5 + teeth * ring * ss(0.35, 0.75, n) + gauss(x, y, -118, -70, 42) * 24 + gauss(x, y, 120, -96, 36) * 30 + ss(80, 20, r) * 3.5;
    h -= gauss(x, y, 0, 170, 70) * 14;
    return [mix(h, -26, ss(190, 238, r)), 0.3];
  },
  pages(x, y) {
    const wx = x + (fbm(x * 0.014, y * 0.014, 4) - 0.5) * 62, wy = y + (fbm(x * 0.014, y * 0.014, 14) - 0.5) * 62;
    const r = Math.hypot(wx * 0.88, wy), dome = ss(148, 30, r);
    let h = -10 + dome * 30 + gauss(wx, wy, -48, -72, 62) * 58 * (0.4 + ridge(x * 0.014, y * 0.014, 50) * 1.1) + gauss(wx, wy, 74, -58, 42) * 34;
    const flat = ss(44, 26, Math.hypot(x, y - 22)); h = mix(h, 9.5, flat);
    const path = ss(13, 5, Math.abs(x)) * ss(40, 60, y) * ss(135, 118, y); h = mix(h, mix(9.5, 0.6, ss(46, 118, y)), path);
    return [mix(h, -26, ss(170, 236, r)), 0.9];
  },
  // a working beach: a slip running down into the water, a wood behind
  yard(x, y) {
    const wx = x + (fbm(x * 0.015, y * 0.015, 70) - 0.5) * 56, wy = y + (fbm(x * 0.015, y * 0.015, 74) - 0.5) * 56, r = Math.hypot(wx * 0.82, (wy + 34) * 1.02);
    let h = mix(-10, 3.4, ss(142, 96, r)) + ss(112, 40, r) * ss(16, -44, wy) * (8 + 34 * ridge(x * 0.016, y * 0.016, 77));
    const flat = ss(66, 40, Math.hypot(x * 0.8, y - 14)); h = mix(h, 2.5, flat); // the yard floor
    h = mix(h, mix(2.5, -3.6, ss(28, 92, y)), ss(30, 14, Math.abs(x)) * ss(22, 30, y) * ss(128, 100, y)); // the slip
    return [mix(h, -26, ss(170, 230, Math.hypot(x, y))), 0.8];
  },
  // a sandbar with nothing on it but a wall of cloth
  films(x, y) {
    const wx = x + (fbm(x * 0.02, y * 0.02, 80) - 0.5) * 46, wy = y + (fbm(x * 0.02, y * 0.02, 84) - 0.5) * 46, d = Math.hypot(wx * 0.62, wy + 16), bar = Math.hypot(wx * 0.5 - 24, wy - 52);
    let h = -7 + 5.6 * ss(128, 60, d) + 3.6 * ss(62, 24, d) + 1.2 * ss(30, 8, d) + 2.2 * ss(40, 10, bar);
    return [mix(h, -26, ss(150, 226, Math.hypot(x, y))), 0.6];
  },
  harbour(x, y) {
    const wx = x + (fbm(x * 0.016, y * 0.016, 6) - 0.5) * 50, wy = y + (fbm(x * 0.016, y * 0.016, 16) - 0.5) * 50;
    const body = ss(120, 40, Math.hypot((wx + 40) * 0.8, wy + 50)), cape = ss(56, 18, Math.hypot(wx - 92, (wy + 6) * 0.72));
    let h = -11 + body * (24 + ridge(x * 0.016, y * 0.016, 60) * 48) + cape * (30 + ridge(x * 0.03, y * 0.03, 64) * 9);
    h = mix(h, 25, ss(20, 10, Math.hypot(x - 94, y + 6))); // the light stands here
    const quay = ss(34, 16, Math.hypot(x + 8, (y - 26) * 1.3)); h = mix(h, 2.4, quay * 0.95);
    return [mix(h, -26, ss(176, 236, Math.hypot(wx, wy))), 0.7];
  },
};
const seeds = Object.keys(shapes);
function grow(name) {
  const seed = seeds.indexOf(name) + 1, H = new Float32Array(N * N), K = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N - 0.5) * 2 * HALF, y = ((j + 0.5) / N - 0.5) * 2 * HALF; const [h, k] = shapes[name](x, y);
    H[j * N + i] = h + (fbm(x * 0.09, y * 0.09, 90 + seed, 4) - 0.5) * ss(-6, 14, h) * 3.2; K[j * N + i] = k;
  }
  // droplet erosion
  let q = seed * 7919; const rnd = () => { q = (q + 0x6d2b79f5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const cell = (2 * HALF) / N;
  const g = (x, y) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * N + i, a = H[o], b = H[o + 1], c = H[o + N], d = H[o + N + 1]; return [(b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u, a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v]; };
  const add = (x, y, a) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * N + i; H[o] += a * (1 - u) * (1 - v); H[o + 1] += a * u * (1 - v); H[o + N] += a * (1 - u) * v; H[o + N + 1] += a * u * v; };
  for (let d = 0; d < 170000; d++) {
    let x = 2 + rnd() * (N - 5), y = 2 + rnd() * (N - 5), dx = 0, dy = 0, sp = 1, w = 1, s = 0; if (H[(y | 0) * N + (x | 0)] < 1.5) continue;
    for (let k = 0; k < 64; k++) {
      const [gx, gy, h] = g(x, y); dx = dx * 0.06 - gx * 0.94; dy = dy * 0.06 - gy * 0.94; const l = Math.hypot(dx, dy); if (l < 1e-5) break; dx /= l; dy /= l;
      const nx = x + dx, ny = y + dy; if (nx < 2 || ny < 2 || nx > N - 4 || ny > N - 4) break; const nh = g(nx, ny)[2], dh = nh - h;
      const c = Math.max(-dh, 0.012) * sp * w * 3.4, hard = K[(y | 0) * N + (x | 0)];
      if (s > c || dh > 0) { const a = dh > 0 ? Math.min(dh, s) : (s - c) * 0.3; s -= a; add(x, y, a); }
      else { const a = Math.min((c - s) * 0.26 * hard, -dh); s += a; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) add(x + u, y + v, -a * (u && v ? 0.0625 : u || v ? 0.125 : 0.25)); }
      if (nh < 0.2) { add(nx, ny, s * 0.5); break; } sp = Math.sqrt(Math.max(0.01, sp * sp - dh * 1.6)); w *= 0.985; x = nx; y = ny;
    }
  }
  const px = (m) => (m / HALF * 0.5 + 0.5) * N - 0.5, hat = (x, y) => H[Math.round(px(y)) * N + Math.round(px(x))];
  // level ground where something stands: x, y, height, flat radius, blend radius
  const pad = (cx, cy, h, r0, r1) => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = ((i + 0.5) / N - 0.5) * 2 * HALF, y = ((j + 0.5) / N - 0.5) * 2 * HALF, d = Math.hypot(x - cx, y - cy); if (d < r1) { const t = ss(r1, r0, d); H[j * N + i] = mix(H[j * N + i], h, t); } } };
  // the sea works the shoreline into a beach
  if (name !== "graves" && name !== "fort" && name !== "lagoon" && name !== "films") for (let i = 0; i < N * N; i++) { const h = H[i]; if (h > -3 && h < 5) { const t = h / 5; H[i] = h > 0 ? 5 * Math.pow(t, 1.75) * 0.9 + h * 0.1 : h * 0.72; } }
  if (name === "lagoon") for (const a of [-0.86, -0.3, 0.26, 0.82]) { let r = 50; while (r < 125 && hat(Math.sin(a) * r, -Math.cos(a) * r) < 0.5) r += 0.5; pad(Math.sin(a) * (r + 8), -Math.cos(a) * (r + 8), 1.3, 5, 14); }
  if (name === "fort") for (const x of [-34, -17, 0, 17, 34]) pad(x, 52, 24, 17, 27);
  if (name === "harbour") { pad(-8, 30, 2.6, 16, 30); pad(94, -6, 25, 9, 17); }
  if (name === "forge") for (const [x, y] of [[-24, 128], [-44, 112], [34, 124]]) pad(x, y, 2.2, 7, 18);
  const out = new Uint16Array(N * N); let lo = 1e9, hi = -1e9; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, H[i]); hi = Math.max(hi, H[i]); out[i] = Math.round(Math.min(1, Math.max(0, (H[i] + 32) / 192)) * 65535); }
  fs.mkdirSync("public/land", { recursive: true }); fs.writeFileSync(`public/land/${name}.bin`, Buffer.from(out.buffer));
  console.log(name, lo.toFixed(1), hi.toFixed(1), cell.toFixed(2) + "m");
}
for (const n of process.argv[2] ? [process.argv[2]] : seeds) grow(n);
