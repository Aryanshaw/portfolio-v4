# The pirate sea

**The portfolio of [Aryan Shaw](https://www.linkedin.com/in/aryan-shaw-66784418b/), an AI engineer who designs what he builds.**

**Live at [aryanshaw.dev](https://aryanshaw.dev)**

[![A three-masted pirate ship at sunset, with the name Aryan Shaw beside it](docs/hero.webp)](https://aryanshaw.dev)

## About

I didn't want a page with cards on it. So this is a sea.

There is one ship and eight islands, and each island is a section with its own weather, light and time of day. You can click through it like any other site, or take the wheel and sail it yourself. Some things out there aren't mentioned anywhere.

- **In a hurry?** Every section is one click away, and there is a [plain version](src/app/plain) with the same words as ordinary HTML.
- **On a phone?** It works, and it is better held sideways.
- **Headphones?** Yes. The score changes with where you are and what is chasing you.

## The islands

| | |
|---|---|
| ![](docs/lagoon.webp)<br>**Treasure Lagoon.** Projects, one to a chest. | ![](docs/fort.webp)<br>**The Sea Wall.** Work, as the flags I have served under. |
| ![](docs/pages.webp)<br>**The Reading Isle.** Writing. | ![](docs/graves.webp)<br>**The Ship Graveyard.** My drawings, hung as sails. |
| ![](docs/films.webp)<br>**The Picture House.** Films I love, projected on a beach. | ![](docs/forge.webp)<br>**The Forge.** Skills. Look up. |
| ![](docs/yard.webp)<br>**The Boatyard.** Design: pieces of my own sites, painted on boards. | ![](docs/harbour.webp)<br>**Lantern Harbour.** Contact. |

## And the rest of the sea

| | |
|---|---|
| ![](docs/kraken.webp)<br>Sail into the bad weather and see who lives there. | ![](docs/blast.webp)<br>It gets worse. You have cannons. |
| ![](docs/mermaid.webp)<br>Go slowly near the harbour at night. | ![](docs/letter.webp)<br>There is something in the water. |

## Tech stack

| Part | Built with |
|---|---|
| **Site** | Next.js 16 (App Router, Turbopack), React 19 with the React Compiler, TypeScript, Tailwind CSS 4 |
| **World** | three.js on WebGL 2 and hand-written GLSL. No game engine, no React wrapper, no physics library |
| **Sound** | Web Audio: a mixer, sea and wind made in code, and a score that moves between cues |
| **3D models** | Blender, driven by Python scripts in `tools/`, plus scanned models from Poly Haven |
| **Asset pipeline** | glTF-Transform, meshoptimizer, sharp and ffmpeg |
| **Testing** | Playwright, to photograph the world, sail it and time it |

### Some of what is written by hand

- **The sea** is an FFT ocean. The ship rides a copy of the same waves, so she sits in the water and not on top of it.
- **The storm** is a volumetric cyclone, painted a slice at a time so that it stays affordable.
- **The blast** pushes real rings of waves across the water, and they reach the ship when they should.
- **The lens** does temporal anti-aliasing, depth of field, bloom, lit fog, contact shadows and a film curve.
- **The resolution controller** watches the frame time and draws as large as each machine can hold.

### How it stays sharp

The page is always drawn at the screen's own resolution. The world behind it is drawn as large as the machine can hold at 60 frames a second, never under 2K on a capable one, and filled in to full size over a few frames, each point followed to where it was before: the ship with the ship, the water with the waves (`post.ts`). Pictures are packed into BC7 or ASTC on the graphics chip as they load (`squeeze.ts`), a quarter of their unpacked size. `?q=low` and `?q=high` force a tier. Phones get low by default.

## Process

1. **Look before planning.** No long spec. This can only be judged by eye, so every idea went into the browser, got looked at, and was kept or thrown away.
2. **Grey boxes first.** The camera, the islands and the words came before anything was allowed to look nice.
3. **One place at a time.** Each island was built and then rebuilt with its own light, its own materials and its own reference pictures.
4. **Hunt for the fakest thing.** Photograph every view, name what looks most fake, fix that one, photograph it again. Water, trees, rocks and the captain all went through this more than once.
5. **Make it, or credit it.** Creatures, trees, terrain and flags are made by scripts in this repository. Everything else is listed below with its maker and licence.
6. **Then make it run.** Pictures are compressed on the graphics chip, lights are pooled, distant things get simpler, and nothing is drawn that can't be seen.
7. **Test it like a visitor.** Scripts click, scroll, swipe and sail through it on desktop and phone sizes before a change is kept.

I directed it and decided what stayed. The code was written with [Claude Code](https://claude.com/claude-code), which is why it is named in the commits.

## Run it

Needs Node 20.9 or newer.

```bash
npm install
npm run dev
```

Then open [localhost:3000](http://localhost:3000). For full speed, use `npm run build` and `npm start`.

## Credits

Scanned models, skies and ground textures: [Poly Haven](https://polyhaven.com), CC0. The bodies of the captain and the mermaids: [Human Base Meshes](https://www.blender.org/download/demo-files/) by Blender Studio, CC0. The drake, the serpent, the giant, the kraken, the raft, the dolphins, the mermaids' tails, scales and hair, trees, palms, terrain, lighthouse, flags, books, and the sound of sea, wind and rain are made here. Drawings and photographs are by or of Aryan Shaw, and the boards in the boatyard are pieces of his own sites.

Film posters at the Picture House are alternative posters by independent designers, found through Taste Engine: *The Lighthouse* (signed Gustavo Kaikau), [*The Witch*](https://www.reddit.com/r/MoviePosterPorn/comments/m5ygot/the_witch_2015_945_x_1350/), [*Blade Runner 2049*](https://x.com/PosterEscape/status/1684304080125009920) and, with no designer on record, *The Batman*, *Nosferatu*, *Dune: Part Two* and *The Truman Show*. *Cast Away* is the studio's own poster. They belong to their makers and the studios, and so do the company logos on the Sea Wall.

### Music

Cut into stretches, brought to one level and packed by `tools/score.mjs`; otherwise as their makers left them. Nothing in `public/a` is fetched until a visitor switches the sound on.

| Heard | Title | By | Licence |
|---|---|---|---|
| In the opening shot | [The Distant Sun](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_The_Distant_Sun_%28Monomyth_1%29.oga) | Scott Buckley | CC BY 4.0 |
| At sea, and coming out of the storm | [Where Stars Fall](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Where_Stars_Fall.oga) | Scott Buckley | CC BY 4.0 |
| At the lagoon, the boatyard and the reading isle | [Echoes of Home](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Echoes_Of_Home.oga) | Scott Buckley | CC BY 4.0 |
| At the sea wall and the picture house | [The Long Dark](https://commons.wikimedia.org/wiki/File:Scott_Buckley_%E2%80%93_The_Long_Dark_%28Ambient_Neoclassical_Piano%29.ogg) | Scott Buckley | CC BY 3.0 |
| Among the graves | [Duduk improvisation 2](https://commons.wikimedia.org/wiki/File:SERGO.TEL_-_April_-_duduk-improvisation2.ogg) | SERGO.TEL | CC BY 3.0 |
| At the forge | [Song of the Forge](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Song_Of_The_Forge.oga) | Scott Buckley | CC BY 4.0 |
| In the harbour, and with the letter | [The Restoration](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_The_Restoration_%28Monomyth_12%29.oga) | Scott Buckley | CC BY 4.0 |
| As the storm gathers, and the arms come up | [The Encounter](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_The_Encounter_%28Monomyth_7%29.oga) | Scott Buckley | CC BY 4.0 |
| When she is hunted, and when she runs | [Goliath](https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Goliath.oga) | Scott Buckley | CC BY 4.0 |
| Thunder, near | [16707donder 04&5](https://freesound.org/people/Charel%20Sytze/sounds/37620) | Charel Sytze | CC BY 3.0 |
| Thunder, far | [thunder long tail](https://freesound.org/people/elmoustachio/sounds/476738) | elmoustachio | CC0 |
| Guns | [Explosion 4](https://freesound.org/people/jobro/sounds/35461) | jobro | CC BY 3.0 |
| A blow on the hull | [Heavy Object Impact 10](https://freesound.org/people/OGsoundFX/sounds/423113) | OGsoundFX | CC BY 4.0 |
| Splintering wood | [Wood Impact 2](https://freesound.org/people/Sophia_C/sounds/525176) | Sophia_C | CC BY 4.0 |
| Breaking waves | [Water on Rocks](https://commons.wikimedia.org/wiki/File:Water_on_Rocks.ogg) | Dsw4 | CC BY 3.0 |
| War drum | [Massive Timpani 1](https://freesound.org/people/Sorinious_Genious/sounds/573254) | Sorinious_Genious | CC0 |
| The beasts | [Elephant voice, trumpeting](https://commons.wikimedia.org/wiki/File:Elephant_voice_-_trumpeting.ogg) | தகவலுழவன் | CC0 |
| The beasts, lower down | [Alligator bellow](https://commons.wikimedia.org/wiki/File:Alligatorbellow1.ogg) | no name given | Public domain |
