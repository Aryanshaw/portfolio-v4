// Spreads leaf colour under the transparent edge so mipmaps don't pick up black.
import sharp from "sharp"; const [src] = process.argv.slice(2);
const a = await sharp(src).ensureAlpha().extractChannel(3).raw().toBuffer(), S = 1024;
const base = await sharp(src).flatten({ background: { r: 62, g: 84, b: 30 } }).raw().toBuffer();
await sharp(Buffer.from(base), { raw: { width: S, height: S, channels: 3 } }).joinChannel(a, { raw: { width: S, height: S, channels: 1 } }).webp({ quality: 84, alphaQuality: 90 }).toFile("public/t/leaves.webp");
