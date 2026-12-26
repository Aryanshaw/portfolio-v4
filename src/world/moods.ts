/** Weather and light for each stretch of sea. az/el in degrees; az 0 looks down -z, growing clockwise. */
export type Mood = {
  sky: "gold" | "day" | "storm" | "night" | "dusk";
  az: number; el: number; sun: [number, number, number]; power: number; tint: [number, number, number];
  fog: [number, number, number, number]; sea: number;
  deep: [number, number, number]; scat: [number, number, number]; shal: [number, number, number]; glow: number;
  exposure: number; lift: [number, number, number]; gain: [number, number, number]; sat: number; bloom: number; rays: number; cover: number; clear: number;
};
export const MOODS = {
  gold: { sky: "gold", az: 0, el: 5.5, sun: [1, 0.52, 0.22], power: 13, tint: [0.92, 0.84, 0.78], fog: [0.00034, 0.0005, 24, 1], sea: 0.85, deep: [0.004, 0.018, 0.028], scat: [0.01, 0.085, 0.09], shal: [0.09, 0.42, 0.38], glow: 0, exposure: 0.56, lift: [0.0, 0.004, 0.012], gain: [1.05, 1, 0.93], sat: 1.08, bloom: 0.07, rays: 0.5, cover: 0, clear: 0.3 },
  day: { sky: "day", az: 254, el: 33, sun: [1, 0.86, 0.68], power: 13, tint: [1.05, 1.05, 1.1], fog: [0.00022, 0.00012, 20, 1.1], sea: 0.4, deep: [0.003, 0.026, 0.055], scat: [0.005, 0.072, 0.1], shal: [0.07, 0.86, 0.8], glow: 0, exposure: 1.5, lift: [0, 0.002, 0.006], gain: [1.05, 1, 0.95], sat: 1.2, bloom: 0.045, rays: .16, cover: 0, clear: 1 },
  storm: { sky: "storm", az: 35, el: 18, sun: [0.75, 0.85, 1], power: 2.7, tint: [0.52, 0.6, 0.68], fog: [0.0009, 0.0011, 30, 1], sea: 1.35, deep: [0.008, 0.02, 0.026], scat: [0.025, 0.1, 0.105], shal: [0.09, 0.2, 0.19], glow: 0, exposure: 1.38, lift: [0, 0.005, 0.01], gain: [0.95, 1, 1.03], sat: 0.8, bloom: 0.07, rays: 0.2, cover: 0.55, clear: 0 },
  night: { sky: "night", az: -116, el: 24, sun: [0.62, 0.76, 1], power: 1.5, tint: [0.045, 0.06, 0.085], fog: [0.0005, 0.0008, 14, 0.8], sea: 0.35, deep: [0.003, 0.009, 0.014], scat: [0.008, 0.045, 0.06], shal: [0.04, 0.2, 0.24], glow: 1, exposure: 2.9, lift: [0, 0.003, 0.01], gain: [1.02, 1, 0.99], sat: 0.8, bloom: 0.12, rays: 0.15, cover: 0, clear: 0.5 },
  dusk: { sky: "dusk", az: 60, el: 6, sun: [1, 0.6, 0.32], power: 15, tint: [0.5, 0.52, 0.52], fog: [0.0007, 0.0014, 22, 0.7], sea: 0.35, deep: [0.008, 0.013, 0.022], scat: [0.02, 0.06, 0.08], shal: [0.14, 0.24, 0.24], glow: 0, exposure: 1.5, lift: [0.004, 0.002, 0.004], gain: [1.05, 1, 0.92], sat: 0.98, bloom: 0.1, rays: 1.1, cover: 0, clear: 0.6 },
  mist: { sky: "gold", az: 196, el: 11, sun: [0.86, 0.92, 1], power: 3, tint: [0.46, 0.54, 0.58], fog: [0.0014, 0.0022, 15, 0.95], sea: 0.1, deep: [0.008, 0.013, 0.015], scat: [0.02, 0.045, 0.045], shal: [0.1, 0.14, 0.14], glow: 0, exposure: 1.06, lift: [0.002, 0.004, 0.006], gain: [0.98, 1, 1.01], sat: 0.42, bloom: 0.09, rays: 0.25, cover: 0.5, clear: 0 },
  morning: { sky: "gold", az: 283, el: 25, sun: [1, 0.8, 0.56], power: 12, tint: [0.7, 0.75, 0.84], fog: [0.0005, 0.0015, 15, 1], sea: 0.35, deep: [0.004, 0.022, 0.036], scat: [0.01, 0.09, 0.11], shal: [0.09, 0.5, 0.48], glow: 0, exposure: 1.02, lift: [0, 0.003, 0.008], gain: [1.03, 1, 0.97], sat: 0.95, bloom: 0.07, rays: 0.95, cover: 0, clear: 0.8 },
  reel: { sky: "night", az: 200, el: 16, sun: [0.55, 0.68, 1], power: 0.9, tint: [0.05, 0.068, 0.105], fog: [0.0005, 0.0009, 14, 0.8], sea: 0.22, deep: [0.003, 0.008, 0.016], scat: [0.008, 0.04, 0.06], shal: [0.05, 0.18, 0.22], glow: 0.6, exposure: 2.5, lift: [0, 0.002, 0.009], gain: [1.02, 1, 1], sat: 0.85, bloom: 0.13, rays: 0.1, cover: 0, clear: 0.7 },
  ember: { sky: "storm", az: 150, el: 15, sun: [0.92, 0.66, 0.6], power: 1.8, tint: [0.4, 0.4, 0.46], fog: [0.0008, 0.0012, 34, 0.9], sea: 0.55, deep: [0.008, 0.007, 0.008], scat: [0.03, 0.024, 0.024], shal: [0.09, 0.07, 0.06], glow: 0, exposure: 1.85, lift: [0, 0.001, 0.004], gain: [1.02, 0.99, 0.99], sat: 1.05, bloom: 0.14, rays: 0.2, cover: 0.5, clear: 0 },
} satisfies Record<string, Mood>;
export type MoodName = keyof typeof MOODS;
