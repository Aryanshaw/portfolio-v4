// Makes public/a, everything that is heard, out of the recordings as their makers put them up:  node tools/score.mjs FOLDER_OF_ORIGINALS [NAME...]
// The originals are to be fetched by hand from the addresses in FROM, and saved under the names there. Uses ffmpeg with Apple's own AAC encoder.
// Cuts out the stretches the score plays (src/world/score.ts), brings the loudest of them to one level with a single gain, so that every swell keeps its shape, and packs them so that a browser can seek in them.
import { execFileSync, spawnSync } from "node:child_process"; import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs"; import { join } from "node:path"; import { tmpdir } from "node:os";
const C = "https://upload.wikimedia.org/wikipedia/commons/", F = "https://cdn.freesound.org/previews/";
const FROM = {
  "scott-buckley-the-distant-sun-monomyth-1": C + "0/01/Scott_Buckley_-_The_Distant_Sun_%28Monomyth_1%29.oga", "scott-buckley-where-stars-fall": C + "0/0d/Scott_Buckley_-_Where_Stars_Fall.oga", "scott-buckley-echoes-of-home": C + "transcoded/b/be/Scott_Buckley_-_Echoes_Of_Home.oga/Scott_Buckley_-_Echoes_Of_Home.oga.mp3",
  "scott-buckley-the-long-dark-ambient-neoclassical-piano": C + "9/95/Scott_Buckley_%E2%80%93_The_Long_Dark_%28Ambient_Neoclassical_Piano%29.ogg", "duduk-improvisation2": "https://www.jamendo.com/track/548816", "scott-buckley-song-of-the-forge": C + "transcoded/f/f6/Scott_Buckley_-_Song_Of_The_Forge.oga/Scott_Buckley_-_Song_Of_The_Forge.oga.mp3",
  "scott-buckley-the-restoration-monomyth-12": C + "1/19/Scott_Buckley_-_The_Restoration_%28Monomyth_12%29.oga", "scott-buckley-the-encounter-monomyth-7": C + "6/61/Scott_Buckley_-_The_Encounter_%28Monomyth_7%29.oga", "scott-buckley-goliath": C + "3/3b/Scott_Buckley_-_Goliath.oga",
  "16707donder-04-5": F + "37/37620_117199-hq.mp3", "thunder-long-tail": F + "476/476738_10180177-hq.mp3", "explosion-4": F + "35/35461_35187-hq.mp3", "guns-explosions-album-heavy-object-impact-10": F + "423/423113_3325582-hq.mp3", "wood-impact-2": F + "525/525176_6918403-hq.mp3", "massive-timpani-1": F + "573/573254_12517458-hq.mp3",
  "elephant-voice-trumpeting": C + "4/40/Elephant_voice_-_trumpeting.ogg", "alligatorbellow1": C + "1/1a/Alligatorbellow1.ogg", "water-on-rocks": "https://commons.wikimedia.org/wiki/File:Water_on_Rocks.ogg",
};
/** name: the original's file name, its address, what to cut from it [from, to], which of the cuts is to be as loud as the rest, kilobits a second */
const MUSIC = {
  sun: ["scott-buckley-the-distant-sun-monomyth-1", [[22, 105.4]], [80, 104], 96, -19],
  stars: ["scott-buckley-where-stars-fall", [[0.6, 83.6], [160.6, 268]], [175, 255], 112, -16],
  home: ["scott-buckley-echoes-of-home", [[14.6, 148.4]], [100, 147], 96, -17],
  dark: ["scott-buckley-the-long-dark-ambient-neoclassical-piano", [[66.6, 124]], [66.6, 123], 96, -18],
  reed: ["duduk-improvisation2", [[5.4, 60.6]], [5.4, 60], 96, -18],
  forge: ["scott-buckley-song-of-the-forge", [[12.2, 71.4]], [40, 69], 112, -17],
  return: ["scott-buckley-the-restoration-monomyth-12", [[34.2, 110.8]], [85, 110], 96, -18],
  dread: ["scott-buckley-the-encounter-monomyth-7", [[145.7, 300.2]], [223.5, 252], 112, -16],
  giant: ["scott-buckley-goliath", [[46.6, 100.2], [286.6, 357.3]], [320, 357], 112, -16],
};
/** name: file, from, to, peak in dB, and anything done to it on the way */
const NOISES = {
  crack: ["16707donder-04-5", 17.95, 22.6, -3, ""], roll: ["thunder-long-tail", 1, 13.5, -1.5, ""], gun: ["explosion-4", 0, 2.9, -3, ""], slam: ["guns-explosions-album-heavy-object-impact-10", 0, 2, -2, "lowpass=f=5000"], wood: ["wood-impact-2", 0, 0.8, -2, ""], drum: ["massive-timpani-1", 0, 1.5, -1.5, ""],
  wave: ["water-on-rocks", 14.6, 19, -1.5, "highpass=f=40"],
  roar: ["elephant-voice-trumpeting", 0, 1.35, -1.5, "lowpass=f=9000"], call: ["alligatorbellow1", 13.8, 18.2, -1.5, "highpass=f=30,afftdn=nr=12"],
};
const src = process.argv[2], out = "public/a", tmp = mkdtempSync(join(tmpdir(), "score-")), run = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]), find = (n) => join(src, n);
const loud = (f, a, b) => { const e = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-ss", a, "-t", b - a, "-i", f, "-af", "ebur128=peak=true", "-f", "null", "-"].map(String)).stderr.toString(), s = e.slice(e.lastIndexOf("Summary")); return [+/I:\s+(-?[\d.]+)/.exec(s)[1], +/Peak:\s+(-?[\d.]+)/.exec(s)[1]]; };
mkdirSync(out, { recursive: true }); let sum = 0; const only = process.argv.slice(3);
for (const [k, [n, cuts, ref, kb, want]] of Object.entries(MUSIC)) {
  if (only.length && !only.includes(k)) continue; const f = find(n); if (!existsSync(f)) { console.log("missing", n, "from", FROM[n]); continue; } const g = want - loud(f, ...ref)[0], o = `${out}/${k}.m4a`;
  const parts = cuts.map(([a, b], i) => `[0:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st=${b - a - 0.3}:d=0.3[p${i}]`).join(";"); // no more than a hair off each edge: the player lays the ends over each other itself
  run("-i", f, "-filter_complex", `${parts};${cuts.map((_, i) => `[p${i}]`).join("")}concat=n=${cuts.length}:v=0:a=1,volume=${g.toFixed(2)}dB,aresample=176400,alimiter=limit=0.8:attack=4:release=80:level=false,aresample=44100[o]`, "-map", "[o]", "-ac", "2", "-map_metadata", "-1", "-c:a", "aac_at", "-b:a", `${kb}k`, "-movflags", "+faststart", o);
  let at = 0; const where = cuts.map(([a, b]) => { const s = `${a}-${b} is now ${at.toFixed(2)}-${(at + b - a).toFixed(2)}`; at += b - a; return s; }), [I, P] = loud(o, 0, 9999); sum += statSync(o).size; console.log(`${k}: ${g.toFixed(1)} dB, ${I} LUFS, peak ${P}, ${(statSync(o).size / 1e6).toFixed(2)} MB; ${where.join("; ")}`);
}
for (const [k, [n, a, b, top, how]] of Object.entries(NOISES)) {
  if (only.length && !only.includes(k)) continue; const f = find(n); if (!existsSync(f)) { console.log("missing", n, "from", FROM[n]); continue; } const w = join(tmp, k + ".wav"), o = `${out}/${k}.m4a`;
  run("-ss", String(a), "-t", String(b - a), "-i", f, "-af", `${how ? how + "," : ""}afade=t=in:d=0.004,afade=t=out:st=${Math.max(0, b - a - 0.4)}:d=0.4`, "-ac", "1", "-ar", "44100", w); const g = top - loud(w, 0, 99)[1];
  run("-i", w, "-af", `volume=${g.toFixed(2)}dB`, "-map_metadata", "-1", "-c:a", "aac_at", "-b:a", "72k", "-movflags", "+faststart", o); sum += statSync(o).size; console.log(`${k}: ${(b - a).toFixed(1)} s, ${g.toFixed(1)} dB, peak ${loud(o, 0, 99)[1]}, ${(statSync(o).size / 1e3).toFixed(0)} kB`);
}
rmSync(tmp, { recursive: true }); console.log("in all", (sum / 1e6).toFixed(2), "MB");
