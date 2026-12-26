import type { MoodName } from "./moods";
export type IsleId = "lagoon" | "fort" | "pages" | "graves" | "harbour" | "forge" | "yard" | "films";
export const HALF = 240;
const at = (deg: number, r: number) => ({ x: Math.sin((deg * Math.PI) / 180) * r, z: -Math.cos((deg * Math.PI) / 180) * r });
/** Order is the order of the voyage, and of the layers in the depth texture. */
export const ISLES: { id: IsleId; x: number; z: number; mood: MoodName }[] = [
  { id: "lagoon", ...at(26, 940), mood: "day" },
  { id: "fort", ...at(70, 960), mood: "storm" },
  { id: "pages", ...at(114, 930), mood: "dusk" },
  { id: "graves", ...at(158, 960), mood: "mist" },
  { id: "films", ...at(203, 930), mood: "reel" },
  { id: "forge", ...at(247, 960), mood: "ember" },
  { id: "yard", ...at(291, 930), mood: "twilight" },
  { id: "harbour", ...at(335, 930), mood: "night" },
];
export const isle = (id: IsleId) => ISLES.find((i) => i.id === id)!;
