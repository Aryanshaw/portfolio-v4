/** What is heard, and who made it: where, title, maker, licence, and the page that says so. */
export type Credit = [heard: string, title: string, by: string, licence: string, page: string];
export const MUSIC: Credit[] = [
  ["In the opening shot", "The Distant Sun", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_The_Distant_Sun_(Monomyth_1).oga"],
  ["At sea, and coming out of the storm", "Where Stars Fall", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Where_Stars_Fall.oga"],
  ["At the lagoon, the boatyard and the reading isle", "Echoes of Home", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Echoes_Of_Home.oga"],
  ["At the sea wall and the picture house", "The Long Dark", "Scott Buckley", "CC BY 3.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_%E2%80%93_The_Long_Dark_(Ambient_Neoclassical_Piano).ogg"],
  ["Among the graves", "Duduk improvisation 2", "SERGO.TEL", "CC BY 3.0", "https://commons.wikimedia.org/wiki/File:SERGO.TEL_-_April_-_duduk-improvisation2.ogg"],
  ["At the forge", "Song of the Forge", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Song_Of_The_Forge.oga"],
  ["In the harbour, and with the letter", "The Restoration", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_The_Restoration_(Monomyth_12).oga"],
  ["As the storm gathers, and the arms come up", "The Encounter", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_The_Encounter_(Monomyth_7).oga"],
  ["When she is hunted, and when she runs", "Goliath", "Scott Buckley", "CC BY 4.0", "https://commons.wikimedia.org/wiki/File:Scott_Buckley_-_Goliath.oga"],
];
/** The recorded noises. Everything else, the sea and the wind and the rain, is made as it plays. */
export const NOISES: Credit[] = [
  ["Thunder, near", "16707donder 04&5", "Charel Sytze", "CC BY 3.0", "https://freesound.org/people/Charel%20Sytze/sounds/37620"],
  ["Thunder, far", "thunder long tail", "elmoustachio", "CC0", "https://freesound.org/people/elmoustachio/sounds/476738"],
  ["Guns", "Explosion 4", "jobro", "CC BY 3.0", "https://freesound.org/people/jobro/sounds/35461"],
  ["A blow on the hull", "Heavy Object Impact 10", "OGsoundFX", "CC BY 4.0", "https://freesound.org/people/OGsoundFX/sounds/423113"],
  ["Splintering wood", "Wood Impact 2", "Sophia_C", "CC BY 4.0", "https://freesound.org/people/Sophia_C/sounds/525176"],
  ["Breaking waves", "Water on Rocks", "Dsw4", "CC BY 3.0", "https://commons.wikimedia.org/wiki/File:Water_on_Rocks.ogg"],
  ["War drum", "Massive Timpani 1", "Sorinious_Genious", "CC0", "https://freesound.org/people/Sorinious_Genious/sounds/573254"],
  ["The beasts", "Elephant voice, trumpeting", "தகவலுழவன்", "CC0", "https://commons.wikimedia.org/wiki/File:Elephant_voice_-_trumpeting.ogg"],
  ["The beasts, lower down", "Alligator bellow", "no name given", "Public domain", "https://commons.wikimedia.org/wiki/File:Alligatorbellow1.ogg"],
];
/** The licences themselves, which the ones that ask for a name also ask to be pointed at. */
export const LICENCE: Record<string, string> = { "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/", CC0: "https://creativecommons.org/publicdomain/zero/1.0/" };
