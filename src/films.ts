/**
 * What is playing at the Picture House. Edit freely: add, remove, reorder. The island follows this list.
 * `poster` is a picture in public/f, upright, about 700 by 1000. Without one, the title is thrown on the sail by itself.
 */
export type Film = { title: string; year: number; by: string; line: string; poster?: string };
export const FILMS: Film[] = [
  { title: "The Batman", year: 2022, by: "Matt Reeves", line: "The favourite. It rains for three hours, and I wouldn't cut a minute.", poster: "/f/batman.webp" },
  { title: "The Lighthouse", year: 2019, by: "Robert Eggers", line: "Two keepers, one light, no good decisions.", poster: "/f/lighthouse.webp" },
  { title: "The Witch", year: 2015, by: "Robert Eggers", line: "A family leaves the village. The goat has opinions.", poster: "/f/witch.webp" },
  { title: "Nosferatu", year: 2024, by: "Robert Eggers", line: "Lit by candles, and by very little else.", poster: "/f/nosferatu.webp" },
  { title: "Dune: Part Two", year: 2024, by: "Denis Villeneuve", line: "Sand, scale, and a sound you feel in your ribs.", poster: "/f/dune.webp" },
  { title: "Blade Runner 2049", year: 2017, by: "Denis Villeneuve", line: "Every frame could hang on a wall.", poster: "/f/bladerunner.webp" },
  { title: "The Truman Show", year: 1998, by: "Peter Weir", line: "He sailed until he hit the sky.", poster: "/f/truman.webp" },
  { title: "Cast Away", year: 2000, by: "Robert Zemeckis", line: "The best supporting actor was a ball.", poster: "/f/castaway.webp" },
];
