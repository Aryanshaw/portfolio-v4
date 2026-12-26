import { manager } from "./assets";
import { ISLES } from "./layout";
import type { Mood } from "./moods";
import { Score, SHEET, type Cue } from "./score";
import type { State } from "./world";
import type { Act } from "./wild";

/** What of the world can be heard. */
type Scene = { state: State; reading: boolean; ship: { speed: number; rush: number; root: { position: { x: number; z: number } } }; wild: { act: Act; danger: number; storm: number; look: unknown } };
/** The recordings: short, one ear each, fetched and unpacked the first time they are likely to be wanted. Until one is here, the noise machine stands in for it. */
type Fx = "crack" | "roll" | "wave" | "roar" | "call" | "gun" | "wood" | "drum" | "slam";
const STORM: Fx[] = ["crack", "roll", "wave", "drum", "roar", "call", "wood", "gun", "slam"];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** The sea, wind, rain and fire, made from filtered noise; the great noises, from recordings laid over one another; and the mixing desk they and the music go through. */
export class Sound {
  private ctx?: AudioContext; private out!: GainNode; private amb!: GainNode; private fx!: GainNode; private duckTo!: GainNode; private mute!: GainNode; private g: Record<string, GainNode> = {}; private noise!: AudioBuffer; private creak = 0; private stop = 0;
  private got = new Map<Fx, AudioBuffer>(); private asked = new Set<Fx>(); private last = 0; private free = 0; private met = ""; private cleared = false; private beat = 0; private beats = 0; private rushing = false; private strokes = 0; private lit = 0;
  score?: Score; on = false;

  // ---- the desk

  private build() {
    const c = (this.ctx = new AudioContext({ latencyHint: "playback" })), n = c.sampleRate * 8, buf = (this.noise = c.createBuffer(2, n, c.sampleRate)), gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    { const a = (navigator as Navigator & { audioSession?: { type: string } }).audioSession; if (a) a.type = "playback"; } // someone who has just asked for sound means it, whatever the switch on the side of the phone says
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let a = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = 0.985 * a + 0.15 * w; d[i] = a * 0.7 + w * 0.16; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); } }
    // everything meets in `out`, is held down when it gets too loud, and what still gets past that is rounded off under full scale
    this.mute = gain(0, c.destination); const round = c.createWaveShaper(), N = 4097, curve = new Float32Array(N); for (let i = 0; i < N; i++) { const x = ((i / (N - 1)) * 2 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.26 * Math.tanh((a - 0.6) / 0.26)); } round.curve = curve; round.connect(this.mute);
    const press = c.createDynamicsCompressor(); press.threshold.value = -8; press.knee.value = 6; press.ratio.value = 10; press.attack.value = 0.002; press.release.value = 0.22; press.connect(gain(0.5 * 0.76, round)); // half, because the curve covers twice full scale; and at these settings the press adds three decibels of its own accord, most of which come off again
    this.out = gain(0.9, press); this.amb = gain(0.09, this.out); this.fx = gain(0.8, this.out); this.duckTo = gain(1, this.out);
    this.layer("deep", "lowpass", 190, 0.4, 0.09, 0.35); this.layer("wash", "bandpass", 620, 0.5, 0.13, 0.5); this.layer("hiss", "highpass", 2600, 0.3, 0.17, 0.55);
    this.layer("wind", "bandpass", 340, 2.4, 0.07, 0.6, 140); this.layer("howl", "bandpass", 610, 11, 0.13, 0.7, 210); this.layer("rain", "highpass", 1400, 0.2); this.layer("fire", "lowpass", 85, 0.9, 0.31, 0.4);
    this.score = new Score(c, this.duckTo, (f) => manager.resolveURL(`/a/${f}.m4a`)); this.score.onCue = (q, was) => this.sting(q, was);
    document.addEventListener("visibilitychange", this.show);
  }
  /** Noise through one filter, rising and falling by itself. `roam` is how far the filter wanders, in hertz. */
  private layer(name: string, type: BiquadFilterType, f: number, q: number, lfo = 0, depth = 0, roam = 0) {
    const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), sw = c.createGain(), osc = (hz: number, d: number, to: AudioParam) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = hz; a.gain.value = d; o.connect(a).connect(to); o.start(); };
    s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
    if (lfo) osc(lfo, depth, sw.gain); if (roam) { osc(lfo * 1.7, roam, b.frequency); osc(lfo * 4.1, roam * 0.4, b.frequency); }
    s.connect(b).connect(sw).connect(g).connect(this.amb); s.start(0, Math.random() * 4); this.g[name] = g;
  }

  /** Call it from inside a click: nothing may sound, and nothing is fetched, before one. */
  toggle(on: boolean) { this.on = on; if (on && !this.ctx) { this.build(); this.score!.wake(); } this.show(); }
  private show = () => {
    const c = this.ctx; if (!c) return; const live = this.on && !document.hidden, g = this.mute.gain, n = c.currentTime; clearTimeout(this.stop);
    g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(live ? 1 : 0, n + (live ? 1.2 : 0.4));
    if (live) { void c.resume(); this.score!.resume(); } else this.stop = window.setTimeout(() => { this.score!.rest(); void c.suspend(); }, 450); // out of sight or switched off, it costs nothing
  };
  /** Holds the music back for a moment, so that what has just happened has the room to itself. */
  private duck(to: number, hold: number, back = 0.9) { const c = this.ctx!, g = this.duckTo.gain, n = c.currentTime; g.cancelScheduledValues(n); g.setTargetAtTime(to, n, 0.04); g.setTargetAtTime(1, n + hold, back); }

  // ---- what plays when

  update(m: Mood, speed: number, t: number, w?: Scene) {
    const c = this.ctx; if (!c || !this.on) return;
    const giant = w?.state.mode === "sail" && w.wild.act === "giant", set = (k: string, v: number) => this.g[k].gain.setTargetAtTime(v, c.currentTime, 0.8), storm = m.sky === "storm" && m.sun[0] < 0.9 ? m.cover : 0, fire = m.sun[1] < 0.54 && m.cover > 0.5 ? 1 : 0;
    set("deep", 0.5 + 0.5 * m.sea); set("wash", 0.16 + 0.22 * m.sea + speed * 0.012); set("hiss", 0.03 + speed * 0.005 + 0.03 * m.sea); set("wind", 0.1 + 0.5 * storm + m.sea * 0.08); set("howl", storm * 0.9 + (w?.ship.rush ?? 0) * 0.6); set("rain", storm * 0.22); set("fire", fire * 1.8);
    this.amb.gain.setTargetAtTime(giant ? 0.045 : 0.09 + 0.05 * storm, c.currentTime, 0.9); // when it stands up, even the sea holds its breath
    if (t > this.creak && speed > 1) { // timbers
      this.creak = t + 4 + Math.random() * 7; const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), n = c.currentTime; o.type = "sawtooth"; o.frequency.setValueAtTime(70 + Math.random() * 30, n); o.frequency.linearRampToValueAtTime(52 + Math.random() * 50, n + 0.7); f.type = "bandpass"; f.frequency.value = 420 + Math.random() * 300; f.Q.value = 9; g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(0.05, n + 0.15); g.gain.exponentialRampToValueAtTime(0.0008, n + 0.8); o.connect(f).connect(g).connect(this.fx); o.start(n); o.stop(n + 0.85);
    }
    if (w) this.direct(w);
  }

  /** Which music, and how much of it. */
  private direct(w: Scene) {
    const c = this.ctx!, s = this.score!, n = c.currentTime, dt = Math.min(0.2, n - this.last), { mode, isle, item } = w.state, X = w.wild, sail = mode === "sail"; this.last = n;
    if (sail && (X.act !== "none" || X.storm > 0.02)) for (const f of STORM) this.fetch(f); else if (isle === "fort") { this.fetch("crack"); this.fetch("roll"); }
    if (X.act !== "clear") this.cleared = false;
    let cue: Cue, heat = 0.5; const p = w.ship.root.position;
    if (sail && X.act !== "none") { cue = X.act; heat = cue === "escape" ? Math.max(0.6, X.danger, w.ship.rush) : cue === "clear" ? 1 : X.danger; if (cue === "clear") { if (this.cleared && s.now !== "clear") cue = "sail"; this.cleared = true; } }
    else if (sail && X.storm > (s.now === "gathering" ? 0.1 : 0.3)) { cue = "gathering"; heat = X.storm * 0.8; } // bad weather with no story in it yet
    else if (sail) {
      // the theme lies low, and rises when she runs with all her canvas or land comes up ahead; and not again until it has been missed
      cue = s.now === "full" || s.now === "clear" ? s.now : "sail"; let near = "", d = 430; for (const i of ISLES) { const q = Math.hypot(i.x - p.x, i.z - p.z); if (q < d) { d = q; near = i.id; } }
      const fast = clamp((w.ship.speed - 5) / 7); heat = near ? Math.max(0.55, fast * 0.8) : 0.12 + 0.6 * fast; this.free = fast > 0.8 ? this.free + dt : Math.max(0, this.free - dt * 2);
      if (cue === "sail" && s.now === "sail" && n > this.lit && (this.free > 7 || (near && near !== this.met))) { cue = "full"; this.lit = n + 150; this.free = 0; this.sail(); } if (near) this.met = near; if (cue === "full") heat = 0.6 + 0.4 * fast;
    }
    else if (mode === "voyage") { cue = "fog"; s.root = (isle && SHEET[isle]?.root) || 55; } else if (mode === "isle" && isle) { cue = isle; heat = w.reading ? 0.15 : item < 0 ? 0.85 : 0.55; } else cue = mode === "letter" ? "letter" : "title";
    s.odd = sail && !!X.look && X.act === "none" && X.storm < 0.1; s.heat += (heat - s.heat) * (1 - Math.exp(-dt / (heat > s.heat ? 1.6 : 2.8))); if (cue !== s.now) s.play(cue);
    const run = sail && w.ship.rush > 0.35; if (run && !this.rushing) this.sail(); this.rushing = run;
    if (cue === "giant") { if (n > this.beat) { this.beats++; this.beat = n + Math.max(1.5, 3.4 - 0.16 * this.beats - 0.9 * X.danger); this.drum(0.5 + 0.12 * Math.min(5, this.beats)); } } // and then something begins to walk
  }

  /** The turn of an act is marked by a blow, so that the cut has a reason. */
  private sting(q: Cue, was: Cue | null) {
    const at = (s: number, f: () => void) => setTimeout(() => { if (this.on && this.score?.now === q) f(); }, s * 1000);
    if (q === "gathering") { this.drum(0.35); at(0.62, () => this.drum(0.5)); } else if (q === "kraken") { this.drum(1); at(0.24, () => this.drum(0.7)); at(0.5, () => this.drum(1)); }
    else if (q === "raiders") { for (const [s, v] of [[0.9, 0.6], [1.15, 0.6], [1.4, 1]]) at(s, () => this.drum(v)); } else if (q === "giant") { this.beats = 0; this.beat = this.ctx!.currentTime + 5; } else if (q === "escape") { this.drum(1); at(0.3, () => this.drum(1)); } else if (q === "clear" && was) this.duck(1, 0);
  }

  // ---- things that happen

  private fetch(f: Fx) { if (this.asked.has(f)) return; this.asked.add(f); void fetch(manager.resolveURL(`/a/${f}.m4a`)).then((r) => { if (!r.ok) throw Error(f); return r.arrayBuffer(); }).then((b) => this.ctx!.decodeAudioData(b)).then((b) => void this.got.set(f, b)).catch(() => {}); }
  /** One recording, once. False if it isn't here yet. */
  private play(f: Fx, loud: number, rate = 1, late = 0, dull = 0) {
    const c = this.ctx!, b = this.got.get(f); if (!b) { this.fetch(f); return false; } const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = loud;
    if (dull) { const l = c.createBiquadFilter(); l.type = "lowpass"; l.frequency.value = dull; s.connect(l).connect(g); } else s.connect(g); g.connect(this.fx); s.start(c.currentTime + late); return true;
  }
  /** A burst of noise under a closing filter. */
  private burst(from: number, to: number, dur: number, loud: number, late = 0, type: BiquadFilterType = "lowpass", rise = 0.008) {
    const c = this.ctx!, n = c.currentTime + late, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = type === "bandpass" ? 0.6 : 0.5; f.frequency.setValueAtTime(from, n); f.frequency.exponentialRampToValueAtTime(to, n + dur * 0.75);
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(loud, n + rise); g.gain.exponentialRampToValueAtTime(0.001, n + dur); s.connect(f).connect(g).connect(this.fx); s.start(n, Math.random() * 3, dur + 0.05);
  }
  /** A falling note: the weight in a blow. */
  private thud(from: number, to: number, dur: number, loud: number, late = 0, type: OscillatorType = "sine", rise = 0.006) { const c = this.ctx!, n = c.currentTime + late, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, n); o.frequency.exponentialRampToValueAtTime(to, n + dur * 0.6); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(loud, n + rise); g.gain.exponentialRampToValueAtTime(0.001, n + dur); o.connect(g).connect(this.fx); o.start(n); o.stop(n + dur + 0.05); }
  private get deaf() { return !this.ctx || !this.on || document.hidden; }

  /** Overhead, or far off and late. Left to itself, every third is near. */
  thunder(near = ++this.strokes % 3 === 0) {
    if (this.deaf) return; const late = near ? 0.05 + Math.random() * 0.15 : 0.6 + Math.random() * 1.2, v = 0.9 + Math.random() * 0.2;
    if (near) { if (!this.play("crack", 1.15, v, late)) { this.burst(5200, 300, 0.5, 1, late, "bandpass"); this.burst(420, 60, 4, 1.5, late + 0.06); } this.play("roll", 0.6, v * 0.8, late + 0.5); this.thud(70, 28, 1.6, 0.6, late); setTimeout(() => { if (!this.deaf) this.duck(0.4, 1.1); }, late * 1000); }
    else { if (!this.play("roll", 0.85, v, late, 1400)) this.burst(420, 60, 4, 1.2, late, "lowpass", 0.09); setTimeout(() => { if (!this.deaf) this.duck(0.7, 0.9); }, late * 1000); }
  }
  /** A gun. Far off, only the low of it gets here, and late. */
  boom(far = false) {
    if (this.deaf) return; const v = 0.92 + Math.random() * 0.16, late = far ? 0.25 + Math.random() * 0.2 : 0;
    if (!this.play("gun", far ? 0.4 : 0.7, v, late, far ? 650 : 0)) this.burst(far ? 500 : 1500, 90, 1.5, far ? 0.6 : 1.4, late); this.thud(95, 34, 0.6, far ? 0.22 : 0.55, late); if (!far) this.duck(0.55, 0.45);
  }
  /** Something strikes the ship: timber, and the weight of what struck it. */
  hit() { if (this.deaf) return; const v = 0.8 + Math.random() * 0.25; if (!this.play("wood", 1, v)) this.burst(1800, 220, 0.5, 0.9, 0, "bandpass"); this.play("slam", 0.55, 0.8); this.thud(80, 30, 0.7, 0.9); this.duck(0.5, 0.35); }
  /** A great weight of water comes down. */
  crash(loud = 1) { if (this.deaf) return; if (!this.play("wave", loud, 0.75 + Math.random() * 0.15)) { this.burst(2400, 260, 2.6, 0.8 * loud, 0, "lowpass", 0.12); } this.burst(3800, 900, 1.8, 0.22 * loud, 0.15, "bandpass", 0.2); this.thud(52, 24, 1.3, 0.75 * loud, 0.04); if (loud > 0.6) this.duck(0.6, 0.5); }
  /** The two voices out there. One beast's cry at several speeds at once; the slower, the bigger the throat. */
  roar(who: "kraken" | "giant", loud = 1) {
    if (this.deaf) return; const big = who === "giant", k = 0.94 + Math.random() * 0.12, r = big ? [0.42, 0.3, 0.21] : [0.8, 0.58, 0.4];
    const there = r.map((v, i) => this.play("roar", loud * [0.75, 0.9, 0.8][i], v * k, i * 0.09, big ? 1500 : 3200)).some(Boolean); if (!there) for (const [i, f] of (big ? [46, 61, 69] : [88, 117, 131]).entries()) this.thud(f * k, f * 0.6, big ? 4.5 : 2.4, 0.34 * loud, i * 0.05, "sawtooth", 0.35);
    this.play("call", loud * (big ? 0.8 : 0.45), big ? 0.3 : 0.55, big ? 0.7 : 0.35, 1200); this.burst(big ? 260 : 520, 70, big ? 4.6 : 2.6, 0.55 * loud, 0, "bandpass", 0.3); this.thud(big ? 44 : 62, big ? 22 : 30, big ? 4.2 : 2.2, 0.7 * loud, 0, "sine", 0.25); this.duck(big ? 0.25 : 0.4, big ? 2.6 : 1.3, 1.2);
  }
  /** It draws breath: a note climbing out of the deep, wind being pulled in, and the music going under. */
  charge() {
    if (this.deaf) return; const c = this.ctx!, n = c.currentTime, D = 2.7; this.duck(0.12, D + 1.4, 2.2);
    for (const [a, b, v] of [[31, 62, 0.5], [46.5, 124, 0.28], [93, 372, 0.09], [139, 745, 0.05]]) { const o = c.createOscillator(), g = c.createGain(); o.type = a > 60 ? "triangle" : "sine"; o.frequency.setValueAtTime(a, n); o.frequency.exponentialRampToValueAtTime(b, n + D); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(v, n + D * 0.92); g.gain.linearRampToValueAtTime(0, n + D); o.connect(g).connect(this.fx); o.start(n); o.stop(n + D + 0.05); }
    this.burst(180, 2600, D, 0.5, 0, "bandpass", D * 0.93); // and then, for a breath, nothing
  }
  /** What comes out of it. */
  breath() { if (this.deaf) return; this.burst(5200, 1400, 1.1, 1.3, 0, "bandpass", 0.03); this.burst(900, 180, 1.3, 0.9, 0, "lowpass", 0.04); this.thud(220, 55, 1.2, 0.7, 0, "sawtooth", 0.02); }
  /** The sea blown open. It is called when the sound of it gets here, which is after the light: a crack, a blow to the chest, a roll that takes its time, and water coming down for a long while. */
  blast(hard = 1) {
    if (this.deaf) return; this.duck(0.05, 3.2, 3.5); if (!this.play("crack", 1.3 * hard, 0.55)) this.burst(4200, 200, 0.7, 1.4 * hard, 0, "bandpass"); this.play("gun", 1.2 * hard, 0.42, 0.02); this.play("slam", 1.1 * hard, 0.4, 0.05);
    this.thud(58, 17, 4.2, 1.5 * hard, 0, "sine", 0.012); this.thud(92, 26, 2.4, 1 * hard, 0.03, "sine", 0.01); this.burst(420, 45, 7, 1.7 * hard, 0.04); this.play("roll", 1 * hard, 0.5, 0.5); this.play("roll", 0.8 * hard, 0.36, 2.4, 900); this.burst(1900, 260, 9, 0.5 * hard, 2.2, "lowpass", 2.4); this.play("wave", 0.8 * hard, 0.45, 4.2);
  }
  /** The harbour's company: a dolphin breathing out, a body going under, their talk, and a woman's voice a long way off. */
  folk(what: string, loud: number) {
    if (this.deaf) return; const c = this.ctx!, n = c.currentTime;
    if (what === "blow") { this.burst(2600, 700, 0.42, 0.13 * loud, 0, "bandpass", 0.02); this.burst(900, 500, 0.3, 0.06 * loud, 0.32, "bandpass", 0.12); }
    else if (what === "splash") { this.burst(3000, 500, 0.7, 0.2 * loud, 0, "bandpass", 0.015); this.thud(150, 60, 0.25, 0.12 * loud); }
    else if (what === "click") { const k = 6 + Math.floor(Math.random() * 9); for (let i = 0; i < k; i++) this.burst(7200, 5200, 0.014, 0.05 * loud, i * (0.045 + 0.02 * Math.sin(i))); const o = c.createOscillator(), g = c.createGain(), b = n + 0.5 + Math.random() * 0.4, f = 5200 + Math.random() * 1600; o.frequency.setValueAtTime(f, b); o.frequency.exponentialRampToValueAtTime(f * 1.7, b + 0.22); o.frequency.exponentialRampToValueAtTime(f * 1.15, b + 0.5); g.gain.setValueAtTime(0, b); g.gain.linearRampToValueAtTime(0.012 * loud, b + 0.08); g.gain.linearRampToValueAtTime(0, b + 0.5); o.connect(g).connect(this.fx); o.start(b); o.stop(b + 0.55); }
    else if (what === "song") { // four long notes, each leaning into the next, and the bay giving them back
      const out = c.createGain(), echo = c.createDelay(2), back = c.createGain(), soft = c.createBiquadFilter(); out.gain.value = 0.11 * loud; echo.delayTime.value = 0.83; back.gain.value = 0.46; soft.type = "lowpass"; soft.frequency.value = 1700; out.connect(soft).connect(this.fx); soft.connect(echo).connect(back).connect(echo); back.connect(this.fx);
      const tune = [[0, 440], [1.9, 523.25], [3.6, 493.88], [5.4, 329.63]], end = 8.4, g = c.createGain(), vib = c.createOscillator(), deep = c.createGain(); g.gain.setValueAtTime(0, n); vib.frequency.value = 5.1; deep.gain.setValueAtTime(0, n); deep.gain.linearRampToValueAtTime(7, n + 3); vib.connect(deep); vib.start(n); vib.stop(n + end); g.connect(out);
      for (const [k, v] of [[1, 1], [2, 0.32], [3, 0.1]]) { const o = c.createOscillator(), a = c.createGain(); a.gain.value = v; deep.connect(o.detune); for (const [i, [at, hz]] of tune.entries()) { if (!i) o.frequency.setValueAtTime(hz * k * 0.97, n); o.frequency.setTargetAtTime(hz * k, n + at, i ? 0.13 : 0.2); } o.connect(a).connect(g); o.start(n); o.stop(n + end); }
      for (const [at] of tune) { g.gain.linearRampToValueAtTime(0.95, n + at + 0.75); g.gain.linearRampToValueAtTime(0.5, n + at + 1.65); } g.gain.linearRampToValueAtTime(0, n + end); setTimeout(() => { back.disconnect(); out.disconnect(); }, (end + 7) * 1000);
    }
  }
  /** A war horn from another deck: two rough notes, a fifth apart, swelling. */
  horn() {
    if (this.deaf) return; const c = this.ctx!, n = c.currentTime, f = c.createBiquadFilter(), g = c.createGain(); f.type = "lowpass"; f.Q.value = 1.4; f.connect(g).connect(this.fx); f.frequency.setValueAtTime(180, n); f.frequency.linearRampToValueAtTime(1100, n + 0.7); f.frequency.linearRampToValueAtTime(700, n + 2); f.frequency.linearRampToValueAtTime(160, n + 3.2); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(0.3, n + 0.35); g.gain.linearRampToValueAtTime(0.38, n + 1.8); g.gain.linearRampToValueAtTime(0, n + 3.2);
    for (const [hz, v] of [[73.4, 0.5], [73.9, 0.5], [110, 0.34], [146.8, 0.2]]) { const o = c.createOscillator(), a = c.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(hz * 0.94, n); o.frequency.exponentialRampToValueAtTime(hz, n + 0.28); o.frequency.setValueAtTime(hz, n + 2.4); o.frequency.exponentialRampToValueAtTime(hz * 0.9, n + 3.2); a.gain.value = v; o.connect(a).connect(f); o.start(n); o.stop(n + 3.3); }
    this.duck(0.6, 2.2);
  }
  /** A war drum. */
  drum(loud = 1) { if (this.deaf) return; if (!this.play("drum", loud, 0.8 + Math.random() * 0.03)) this.burst(240, 70, 0.8, 0.8 * loud); this.thud(64, 36, 0.9, 0.7 * loud); }
  /** Canvas filling all at once. */
  sail(loud = 0.5) { if (this.deaf) return; this.burst(900, 240, 0.32, loud, 0, "bandpass", 0.012); this.burst(1700, 600, 0.16, loud * 0.8, 0.11, "bandpass", 0.004); this.thud(90, 45, 0.3, loud * 0.5, 0.1); }
  /** Something small and heavy going into the water. Lower is bigger. */
  plop(pitch = 1, loud = 0.35) {
    if (this.deaf) return; const c = this.ctx!, n = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(260 * pitch, n); o.frequency.exponentialRampToValueAtTime(620 * pitch, n + 0.09); g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(loud * 0.4, n + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, n + 0.16); o.connect(g).connect(this.fx); o.start(n); o.stop(n + 0.18);
    this.burst(1500 * pitch, 1500 * pitch, 0.4 / Math.sqrt(pitch), loud, 0.03, "bandpass");
  }
  dispose() { document.removeEventListener("visibilitychange", this.show); clearTimeout(this.stop); this.score?.dispose(); void this.ctx?.close(); }
}
