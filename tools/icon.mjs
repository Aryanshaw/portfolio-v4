// The tab icon: the ship's own flag, the skull between code brackets. Below 40 pixels the brackets go and the skull fills the tile. node tools/icon.mjs
import { writeFileSync } from "node:fs";
import sharp from "sharp";
const bone = "#e6dcc3", ink = "#0d1114";
const skull = (k, y = 0) => `<g transform="translate(32 ${32 + y}) scale(${k})"><path fill="${bone}" d="M0-25C-15-25-25-15-25-2c0 7 3 12 8 15v6c0 3 2 5 5 5h24c3 0 5-2 5-5v-6c5-3 8-8 8-15C25-15 15-25 0-25Z"/><g fill="${ink}"><ellipse cx="-10.5" cy="-1" rx="7" ry="7.6" transform="rotate(12 -10.5 -1)"/><ellipse cx="10.5" cy="-1" rx="7" ry="7.6" transform="rotate(-12 10.5 -1)"/><path d="M0 6.5 3.6 13h-7.2Z"/><path d="M-6.9 17h2.8v7h-2.8zM4.1 17h2.8v7H4.1z"/></g></g>`;
const tile = (inner, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${r}" fill="${ink}"/>${inner}</svg>`;
const small = tile(skull(1.12, 0.6), 14), large = (r) => tile(skull(0.66) + `<path d="M13 22 5.5 32l7.5 10M51 22l7.5 10L51 42" fill="none" stroke="${bone}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`, r);
writeFileSync("src/app/icon.svg", small);
await sharp(Buffer.from(large(0)), { density: 600 }).resize(180).png().toFile("src/app/apple-icon.png"); // phones round the corners themselves
const sizes = [16, 32, 48], pics = await Promise.all(sizes.map((s) => sharp(Buffer.from(small), { density: 600 }).resize(s).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
sizes.forEach((s, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pics[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += pics[i].length; });
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...pics]));
