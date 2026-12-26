# portfolio-v4, the pirate sea

Eight islands, one ship, one letter in a bottle. Next.js for the page, plain three.js for the world.

```bash
npm install
npm run dev
```

| Path | What it is |
|---|---|
| `src/content.ts` | Every word and link on the site, the letter included. Edit this first. |
| `src/films.ts` | What is playing at the Picture House. |
| `src/world/moods.ts` | Weather, light and colour grade for each stretch of sea. |
| `src/world/wild.ts` | The things you aren't told about: when they come, and what counts as having seen them. |
| `src/world/squall.ts`, `serpent.ts`, `spray.ts` | The waterspouts, rain and lightning; how the serpent moves; and the water they throw. |
| `src/world/hunt.ts` | The story of the storm: its parts, how long each lasts, how bad it is, and which way is out. |
| `src/world/kraken.ts`, `raiders.ts`, `giant.ts`, `burst.ts` | Who is in it: the arms, the black sails, what stands up; and the water, smoke and fire they throw. |
| `src/world/isles/` | One file an island: what stands where, and the camera set-ups. |
| `src/world/drake.ts` | The drake over the forge: its road through the air, its temper and its fire. |
| `src/world/crew.ts` | The captain: six poses, breathing, and what he stands or sits on. |
| `src/world/waves.ts`, `ocean.ts` | The FFT sea, its surface, wake and reflections. |
| `src/world/world.ts` | Sailing, camera direction, loading, and the resolution controller. |
| `src/world/shared.ts` | What every surface shares: noise, air, rim light, caustics, relief, soft shadow edges. |
| `src/world/post.ts` | The lens: contact shade, lit fog, bloom, focus, ACES film curve. |
| `src/app/plain` | The same content as ordinary HTML. |
| `tools/` | How the files in `public/` were made (Blender scripts, terrain, compression). |

The page is always drawn at the screen's own resolution. The world behind it is drawn as large as the machine can hold at 60 frames a second, never under 2K on a capable one, and filled in to full size over a few frames, each point followed to where it was before: the ship with the ship, the water with the waves (`post.ts`). Pictures are packed into BC7 or ASTC on the graphics chip as they load (`squeeze.ts`), a quarter of their unpacked size. `?q=low` and `?q=high` force a tier. Phones get low by default.

## Credits

Scanned models, skies and ground textures: [Poly Haven](https://polyhaven.com), CC0. The captain's body: [Human Base Meshes](https://www.blender.org/download/demo-files/) by Blender Studio, CC0. The drake, the serpent, the giant, the kraken, the raft, trees, palms, terrain, lighthouse, flags, books and sound are made here. Drawings are by Aryan Shaw.

Film posters at the Picture House are alternative posters by independent designers, found through Taste Engine: *The Lighthouse* (signed Gustavo Kaikau), [*The Witch*](https://www.reddit.com/r/MoviePosterPorn/comments/m5ygot/the_witch_2015_945_x_1350/), [*Blade Runner 2049*](https://x.com/PosterEscape/status/1684304080125009920) and, with no designer on record, *The Batman*, *Nosferatu*, *Dune: Part Two* and *The Truman Show*. *Cast Away* is the studio's own poster. They belong to their makers and the studios, and so do the company logos on the Sea Wall.
