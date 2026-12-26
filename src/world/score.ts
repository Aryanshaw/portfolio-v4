import type { Act } from "./wild";
import type { IsleId } from "./layout";

/** Every situation that has music of its own. */
export type Cue = "title" | "sail" | "full" | "fog" | "letter" | IsleId | Exclude<Act, "none">;
/**
 * A stretch of one recording, in seconds of the file as it lies in public/a. It comes in at `from`, and goes round between `a` and `b`, or hands over to `then` when it gets to `b`.
 * `low` and `high` are how loud it is at rest and with the blood up, `dark` and `bright` how far the filter over it is open. `beat` is the length of one, where there is one to hear.
 */
type Part = { f: string; from: number; a: number; b: number; low: number; high: number; dark?: number; bright?: number; fade: number; then?: Cue; beat?: number; fresh?: boolean; /** The note it stands on, low down, in hertz: the fog before it hums the same. */ root?: number };

/**
 * The cue sheet. Who wrote what is in src/music.ts, and tools/score.mjs cuts the files. The recordings all lie at one loudness, so the levels here are the director's. A stretch goes round where its end and its beginning have the same chord, the same level and the same pulse.
 * Three of them come from one cycle about a hero's road: the cello of the opening shot is its first chapter, the terror in the storm its seventh, and the piano that is waiting at home its last.
 */
export const SHEET: Partial<Record<Cue, Part>> = {
  title: { f: "sun", from: 2, a: 18.8, b: 81.35, low: 0.8, high: 1, fade: 4.5 },
  // one long crescendo cut in two: its first minute and a half, that goes round and round out at sea, and its last, with everyone playing, that has to be earned
  sail: { f: "stars", from: 1.75, a: 22.98, b: 80.92, low: 0.9, high: 1.5, dark: 1500, bright: 14000, fade: 4 },
  full: { f: "stars", from: 84.2, a: 84.2, b: 184.4, low: 0.7, high: 1, dark: 5000, fade: 3.5, then: "sail", fresh: true },
  clear: { f: "stars", from: 84.2, a: 84.2, b: 184.4, low: 1.25, high: 1.25, fade: 3, then: "sail", fresh: true },
  lagoon: { f: "home", from: 59.2, a: 60.03, b: 131.71, low: 0.4, high: 0.7, dark: 3500, fade: 3, root: 65.4 }, yard: { f: "home", from: 92.1, a: 60.03, b: 131.71, low: 0.42, high: 0.66, dark: 4500, fade: 3, root: 65.4 }, pages: { f: "home", from: 0.9, a: 4.33, b: 52.86, low: 0.75, high: 1.05, dark: 2600, bright: 9000, fade: 3.5, root: 43.7 },
  fort: { f: "dark", from: 0.5, a: 2.81, b: 55.38, low: 0.42, high: 0.6, dark: 1400, bright: 6000, fade: 3.5, root: 43.7 }, films: { f: "dark", from: 22.6, a: 2.81, b: 55.38, low: 0.45, high: 0.7, dark: 2600, bright: 9000, fade: 3.5, root: 43.7 },
  graves: { f: "reed", from: 0.2, a: 8, b: 53.1, low: 0.45, high: 0.7, dark: 3000, bright: 9000, fade: 4, root: 55 },
  forge: { f: "forge", from: 0.6, a: 0.6, b: 57.08, low: 0.42, high: 0.7, dark: 700, bright: 4200, fade: 2.5, beat: 0.706, root: 55 },
  harbour: { f: "return", from: 25.9, a: 8.3, b: 74.55, low: 0.6, high: 0.95, dark: 4000, fade: 4, root: 36.7 }, letter: { f: "return", from: 0.7, a: 8.3, b: 74.55, low: 0.7, high: 0.95, dark: 5000, fade: 3.5, root: 36.7 },
  gathering: { f: "dread", from: 0.5, a: 6.13, b: 63.88, low: 0.7, high: 1.15, dark: 900, bright: 12000, fade: 3, beat: 0.5625, fresh: true }, kraken: { f: "dread", from: 77.38, a: 77.38, b: 152.4, low: 0.75, high: 0.95, dark: 5000, fade: 0.35, beat: 0.5625, fresh: true },
  raiders: { f: "giant", from: 0.52, a: 6.02, b: 51.5, low: 0.8, high: 1.1, dark: 3500, fade: 1.2, beat: 0.5, fresh: true }, escape: { f: "giant", from: 54.12, a: 56.62, b: 122.2, low: 1.25, high: 1.6, dark: 9000, fade: 0.8, beat: 0.5, fresh: true },
};
/** What is likely to come next in the storm, so that it is already here when it does. */
const AFTER: Partial<Record<Cue, Cue>> = { gathering: "kraken", kraken: "raiders", raiders: "escape", giant: "escape", escape: "clear" };

type Deck = { el: HTMLAudioElement; lp: BiquadFilterNode; level: GainNode; fade: GainNode; cue: Cue | null; f: string; k: number; k0: number; k1: number; t0: number; dur: number; job: number; starting: boolean };
const SILENCE = "data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==", lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * The music. Two players and no more: one is heard, the other is either on its way out or being made ready. The files stream; none is ever unpacked whole.
 * It keeps its own time, so a slow frame in the picture is never heard.
 */
export class Score {
  /** Everything of the score comes out here. */
  out: GainNode;
  now: Cue | null = null; heat = 0; /** Something is out there that should not be: the music goes under water and its held note turns sour. */ odd = false; /** What the fog hums. */ root = 55;
  private deck: Deck[]; private on = 0; private at = new Map<Cue, [number, number]>(); private timer = 0; private running = false; private low: { g: GainNode; o: OscillatorNode[] }; private sub: GainNode; private wait = 0;
  /** Told when a cue comes in, for the stings. */
  onCue?: (c: Cue, was: Cue | null) => void;

  constructor(private c: AudioContext, into: AudioNode, private url: (f: string) => string) {
    const out = (this.out = c.createGain()); out.connect(into);
    this.deck = [0, 1].map(() => {
      const el = new Audio(); el.preload = "auto"; el.src = SILENCE; (el as HTMLAudioElement & { playsInline: boolean }).playsInline = true;
      const lp = c.createBiquadFilter(), level = c.createGain(), fade = c.createGain(); lp.type = "lowpass"; lp.frequency.value = 18000; lp.Q.value = 0.4; level.gain.value = 0; fade.gain.value = 0;
      c.createMediaElementSource(el).connect(lp).connect(level).connect(fade).connect(out); return { el, lp, level, fade, cue: null, f: "", k: 0, k0: 0, k1: 0, t0: 0, dur: 0, job: 0, starting: false };
    });
    // the held note under the fog: a root, its octave and a fifth, a hair out of tune with each other so that it breathes
    const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = "lowpass"; f.frequency.value = 320; f.connect(g).connect(out);
    this.low = { g, o: [1, 1.003, 2.002, 2.996].map((k, i) => { const o = c.createOscillator(), v = c.createGain(); o.type = i > 1 ? "triangle" : "sine"; o.frequency.value = 55 * k; v.gain.value = [0.5, 0.4, 0.22, 0.1][i]; o.connect(v).connect(f); o.start(); return o; }) };
    // and the giant's: felt more than heard, with enough an octave up for a laptop to have something to say
    const s = (this.sub = c.createGain()), w = c.createGain(), l = c.createOscillator(), d = c.createGain(); s.gain.value = 0; w.gain.value = 0.75; l.frequency.value = 0.11; d.gain.value = 0.25; l.connect(d).connect(w.gain); l.start(); w.connect(s).connect(out);
    for (const [hz, v] of [[32.7, 0.8], [33.1, 0.5], [65.4, 0.26], [98.6, 0.07]]) { const o = c.createOscillator(), q = c.createGain(); o.frequency.value = hz; q.gain.value = v; o.connect(q).connect(w); o.start(); }
  }

  /** Has to be called from inside a click: that is the only moment a phone will let a player be woken. */
  wake() { for (const d of this.deck) void d.el.play().catch(() => {}); }
  /** Everything stops where it is, and nothing more is fetched. */
  rest() { this.running = false; clearInterval(this.timer); clearTimeout(this.wait); this.wait = 0; for (const d of this.deck) { if (d.starting) this.drop(d); d.job++; d.el.pause(); } }
  resume() { if (this.running) return; this.running = true; clearInterval(this.timer); this.timer = window.setInterval(() => this.tick(), 90); const d = this.deck[this.on], c = this.now; if (c && d.cue === c) void d.el.play().catch(() => {}); else if (c) { this.now = null; this.play(c); } }

  /** Moves a player's own fade towards `to` along a quarter of a circle, so that two of them passing add up to one. */
  private slide(d: Deck, to: number, dur: number, from = this.level(d)) {
    const n = this.c.currentTime, p = d.fade.gain, a = Math.asin(Math.min(1, from)), b = Math.asin(to); p.cancelScheduledValues(n); p.setValueAtTime(from, n); for (let i = 1; i <= 24; i++) p.linearRampToValueAtTime(Math.sin(a + ((b - a) * i) / 24), n + (dur * i) / 24);
    d.k0 = a; d.k1 = b; d.t0 = n; d.dur = dur; d.k = to;
  }
  private level(d: Deck) { return d.dur ? Math.sin(lerp(d.k0, d.k1, Math.min(1, Math.max(0, (this.c.currentTime - d.t0) / d.dur)))) : d.k; }
  private keep(d: Deck) { if (d.cue && !d.starting) this.at.set(d.cue, [d.el.currentTime, this.c.currentTime]); }

  /** The player that can be heard. While a cue is still loading, that is the one before it. */
  private get heard() { const d = this.deck[this.on]; return d.starting ? this.deck[1 - this.on] : d; }
  /** Calls off a cue that never came to sound. */
  private drop(d: Deck) { d.job++; d.starting = false; d.cue = null; d.el.pause(); }

  /** Puts a recording on the idle player and has it wait at a second. */
  private load(d: Deck, f: string, at: number) {
    if (d.f !== f) { d.f = f; d.el.src = this.url(f); }
    const go = () => { if (Math.abs(d.el.currentTime - at) > 0.05) d.el.currentTime = at; }; if (d.el.readyState >= 1) go(); else { const job = d.job; d.el.addEventListener("loadedmetadata", () => { if (job === d.job) go(); }, { once: true }); }
  }
  /** Where a cue takes up again: where it was left, unless that was long ago or right at the end. */
  private entry(c: Cue, p: Part) { const w = this.at.get(c); return w && !p.fresh && this.c.currentTime - w[1] < 400 && w[0] > p.from && w[0] < p.b - 12 ? w[0] - 0.8 : p.from; }

  play(c: Cue, fade?: number) {
    if (c === this.now) return; const was = this.now, p = SHEET[c], next = this.deck[this.on], old = this.heard, q = old.cue && SHEET[old.cue]; this.now = c; this.onCue?.(c, was); clearTimeout(this.wait); this.wait = 0;
    const n = this.c.currentTime, set = (g: AudioParam, v: number, k: number) => g.setTargetAtTime(v, n, k);
    if (c === "fog") this.low.o.forEach((o, i) => o.frequency.setTargetAtTime(this.root * (this.root < 45 ? 2 : 1) * [1, 1.003, 2.002, 2.996][i], n, 0.05));
    set(this.low.g.gain, c === "fog" ? 0.075 : c === "gathering" ? 0.03 : 0, c === "fog" ? 0.9 : 1.6); set(this.sub.gain, c === "giant" ? 0.17 : 0, c === "giant" ? 1.4 : 0.7);
    if (!p) { if (next.starting) this.drop(next); this.keep(old); old.cue = null; old.job++; this.slide(old, 0, fade ?? (c === "giant" ? 0.7 : 2.6)); return; }
    if (q && (q === p || (q.f === p.f && !p.fresh)) && old.el.currentTime > Math.min(p.from, p.a) - 1 && old.el.currentTime < p.b - 4) { if (next.starting) this.drop(next); this.on = this.deck.indexOf(old); this.keep(old); old.cue = c; return; } // the same music in another mood: it simply goes on
    const beat = q?.beat && !old.el.paused ? q.beat - ((old.el.currentTime - q.a + 1e3 * q.beat) % q.beat) : 0; // let the bar's own pulse make the cut
    if (beat > 0.05 && p.beat) this.wait = window.setTimeout(() => { this.wait = 0; this.cross(c, p, this.entry(c, p), fade ?? p.fade); }, beat * 1000); else this.cross(c, p, this.entry(c, p), fade ?? p.fade);
  }
  /** Brings a cue in on the player that is free. The old one only starts to leave when the new one is truly sounding, so a slow line makes a late change and never a hole. */
  private cross(c: Cue, p: Part, at: number, fade: number) {
    const old = this.heard, d = this.deck[1 - this.deck.indexOf(old)], job = ++d.job, held = !d.el.paused && !d.starting && this.level(d) > 0.03; this.on = this.deck.indexOf(d); this.keep(d); d.cue = c; d.starting = true; // one that was called for and never came gives up its player; the one that is sounding never does
    const begin = () => {
      if (job !== d.job || !this.running) return; this.load(d, p.f, at); this.apply(d, 0.01);
      const up = () => { if (job !== d.job) return; d.starting = false; this.slide(d, 1, fade, 0); this.keep(old); old.cue = null; this.slide(old, 0, fade); };
      d.el.addEventListener("playing", up, { once: true }); d.el.play().catch(() => { if (job === d.job) { d.el.removeEventListener("playing", up); this.drop(d); } });
    };
    if (held) { this.slide(d, 0, 0.18); setTimeout(begin, 200); } else begin(); // still on its way out: let it finish quickly first
  }

  private apply(d: Deck, k: number) { const p = d.cue && SHEET[d.cue]; if (!p) return; const n = this.c.currentTime, h = this.heat, lo = p.dark ?? 18000, hz = lo * ((p.bright ?? 18000) / lo) ** h; d.level.gain.setTargetAtTime(lerp(p.low, p.high, h) * (this.odd ? 0.55 : 1), n, k); d.lp.frequency.setTargetAtTime(this.odd ? Math.min(hz, 480) : hz, n, k); }

  private was = false;
  private tick() {
    if (this.odd !== this.was) { this.was = this.odd; const n = this.c.currentTime; this.low.g.gain.setTargetAtTime(this.odd ? 0.09 : 0, n, 1.2); this.low.o[3].detune.setTargetAtTime(this.odd ? -100 : 0, n, 0.4); } // the fifth sinks a semitone
    const d = this.deck[this.on], o = this.deck[1 - this.on], p = d.cue && SHEET[d.cue]; for (const x of this.deck) if (!x.starting) this.apply(x, 0.6);
    for (const x of this.deck) if (!x.cue && !x.starting && !x.el.paused && this.level(x) < 0.004) x.el.pause();
    if (!p || !d.cue || d.starting) return; const t = d.el.currentTime, left = p.b - t;
    if (p.then) { if (left < (SHEET[p.then]?.fade ?? 3) || d.el.ended) this.play(p.then); return; }
    if (left < 0.1 || d.el.ended) { const c = d.cue; if (!this.wait) this.wait = window.setTimeout(() => { this.wait = 0; if (this.now === c) this.cross(c, p, p.a, 1.5); }, Math.max(0, left * 1000 - 25)); return; } // round again: the first bar over the one after the last, beat on beat
    if (!o.el.paused || o.cue) return; const next = AFTER[d.cue], n = left < 9 ? p : next && SHEET[next], at = left < 9 ? p.a : (n?.from ?? 0); if (n && (o.f !== n.f || Math.abs(o.el.currentTime - at) > 0.3) && !o.el.seeking) { o.job++; this.load(o, n.f, at); } // whatever comes next is already waiting
  }

  dispose() { this.rest(); for (const d of this.deck) { d.el.removeAttribute("src"); d.el.load(); } }
}
