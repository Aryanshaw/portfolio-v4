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
| `src/world/thunderhead.ts`, `blast.ts` | The cyclone seen from outside, a real body of cloud painted a slice at a time; and the sea blown open, with the waves that follow (`blown` in `waves.ts`). |
| `src/world/folk.ts`, `pod.ts`, `mermaid.ts` | Who swims with her by moonlight off the harbour: when they come, the dolphins, the women, and how anything under the surface is drawn. |
| `src/world/isles/` | One file an island: what stands where, and the camera set-ups. |
| `src/world/drake.ts` | The drake over the forge: its road through the air, its temper and its fire. |
| `src/world/crew.ts` | The captain: six poses, breathing, and what he stands or sits on. |
| `src/world/waves.ts`, `ocean.ts` | The FFT sea, its surface, wake and reflections. |
| `src/world/world.ts` | Sailing, camera direction, loading, and the resolution controller. |
| `src/world/shared.ts` | What every surface shares: noise, air, rim light, caustics, relief, soft shadow edges. |
| `src/world/post.ts` | The lens: contact shade, lit fog, bloom, focus, ACES film curve. |
| `src/world/score.ts` | The music: the cue sheet, two players, and how one cue gives way to the next. |
| `src/world/sound.ts` | The sea and wind, the great noises, the mixing desk, and which cue belongs to which moment. |
| `src/music.ts` | Who made the music and the recorded noises, and under which licence. |
| `src/app/plain` | The same content as ordinary HTML. |
| `tools/` | How the files in `public/` were made (Blender scripts, terrain, compression). |

The page is always drawn at the screen's own resolution. The world behind it is drawn as large as the machine can hold at 60 frames a second, never under 2K on a capable one, and filled in to full size over a few frames, each point followed to where it was before: the ship with the ship, the water with the waves (`post.ts`). Pictures are packed into BC7 or ASTC on the graphics chip as they load (`squeeze.ts`), a quarter of their unpacked size. `?q=low` and `?q=high` force a tier. Phones get low by default.

## Credits

Scanned models, skies and ground textures: [Poly Haven](https://polyhaven.com), CC0. The bodies of the captain and the mermaids: [Human Base Meshes](https://www.blender.org/download/demo-files/) by Blender Studio, CC0. The drake, the serpent, the giant, the kraken, the raft, the dolphins, the mermaids' tails, scales and hair, trees, palms, terrain, lighthouse, flags, books, and the sound of sea, wind and rain are made here. Drawings are by Aryan Shaw.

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
