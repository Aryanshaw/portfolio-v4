import sharp from "sharp"; import fs from "node:fs";
const src = process.argv[2]; fs.mkdirSync("public/t", { recursive: true });
await Promise.all(fs.readdirSync(src).map(async (n) => {
  const S = 1024, raw = (f) => sharp(`${src}/${n}/${f}.jpg`).resize(S, S).removeAlpha().raw().toBuffer();
  const [nr, arm] = await Promise.all([raw("nor_gl"), raw("arm")]);
  const o = Buffer.alloc(S * S * 3); for (let i = 0; i < S * S; i++) { o[i * 3] = nr[i * 3]; o[i * 3 + 1] = nr[i * 3 + 1]; o[i * 3 + 2] = arm[i * 3 + 1]; }
  await sharp(o, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 84 }).toFile(`public/t/${n}_n.webp`);
  await sharp(`${src}/${n}/Diffuse.jpg`).resize(S, S).webp({ quality: 80 }).toFile(`public/t/${n}.webp`);
}));
