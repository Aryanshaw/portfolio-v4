/**
 * What is playing at the Picture House. Edit freely: add, remove, reorder. The island follows this list.
 * `art` picks the picture painted on the sail: lighthouse, goat, hand, desert, haze, stairs, raft, or plain.
 */
export type Film = { title: string; year: number; by: string; line: string; art?: "lighthouse" | "goat" | "hand" | "desert" | "haze" | "stairs" | "raft" | "plain" };
export const FILMS: Film[] = [
  { title: "The Lighthouse", year: 2019, by: "Robert Eggers", line: "Two keepers, one light, no good decisions.", art: "lighthouse" },
  { title: "The Witch", year: 2015, by: "Robert Eggers", line: "A family leaves the village. The goat has opinions.", art: "goat" },
  { title: "Nosferatu", year: 2024, by: "Robert Eggers", line: "Lit by candles, and by very little else.", art: "hand" },
  { title: "Dune: Part Two", year: 2024, by: "Denis Villeneuve", line: "Sand, scale, and a sound you feel in your ribs.", art: "desert" },
  { title: "Blade Runner 2049", year: 2017, by: "Denis Villeneuve", line: "Every frame could hang on a wall.", art: "haze" },
  { title: "The Truman Show", year: 1998, by: "Peter Weir", line: "He sailed until he hit the sky.", art: "stairs" },
  { title: "Cast Away", year: 2000, by: "Robert Zemeckis", line: "The best supporting actor was a ball.", art: "raft" },
];
