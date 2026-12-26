import type { Mood } from "./moods";

/** The sea, wind, rain and fire, all made from filtered noise. No files. */
export class Sound {
  private ctx?: AudioContext; private out?: GainNode; private g: Record<string, GainNode> = {}; private noise?: AudioBuffer; private creak = 0;
  on = false;

  private layer(name: string, type: BiquadFilterType, f: number, q: number, lfo = 0, depth = 0) {
    const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), sw = c.createGain();
    s.buffer = this.noise!; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
    if (lfo) { const o = c.createOscillator(), d = c.createGain(); o.frequency.value = lfo; d.gain.value = depth; o.connect(d).connect(sw.gain); o.start(); }
    s.connect(b).connect(sw).connect(g).connect(this.out!); s.start(0, Math.random() * 4); this.g[name] = g;
  }

  async toggle(on: boolean) {
    this.on = on;
    if (on && !this.ctx) {
      const c = (this.ctx = new AudioContext()), n = c.sampleRate * 8, buf = (this.noise = c.createBuffer(2, n, c.sampleRate));
      for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let a = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = 0.985 * a + 0.15 * w; d[i] = a * 0.7 + w * 0.16; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k); } }
      this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination);
      this.layer("deep", "lowpass", 190, 0.4, 0.09, 0.35); this.layer("wash", "bandpass", 620, 0.5, 0.13, 0.5); this.layer("hiss", "highpass", 2600, 0.3, 0.17, 0.55);
      this.layer("wind", "bandpass", 340, 2.4, 0.07, 0.6); this.layer("rain", "highpass", 1400, 0.2); this.layer("fire", "lowpass", 85, 0.9, 0.31, 0.4);
    }
    if (!this.ctx) return;
    if (on) await this.ctx.resume();
    this.out!.gain.setTargetAtTime(on ? 0.75 : 0, this.ctx.currentTime, 0.4);
  }

  update(m: Mood, speed: number, t: number) {
    const c = this.ctx; if (!c || !this.on) return;
    const set = (k: string, v: number) => this.g[k].gain.setTargetAtTime(v, c.currentTime, 0.8), storm = m.sky === "storm" && m.sun[0] < 0.9 ? m.cover : 0, fire = m.sun[1] < 0.54 && m.cover > 0.5 ? 1 : 0;
    set("deep", 0.5 + 0.5 * m.sea); set("wash", 0.16 + 0.22 * m.sea + speed * 0.012); set("hiss", 0.03 + speed * 0.005 + 0.03 * m.sea); set("wind", 0.1 + 0.5 * storm + m.sea * 0.08); set("rain", storm * 0.22); set("fire", fire * 1.8);
    if (t > this.creak && speed > 1) { // timbers
      this.creak = t + 4 + Math.random() * 7; const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), n = c.currentTime; o.type = "sawtooth"; o.frequency.setValueAtTime(70 + Math.random() * 30, n); o.frequency.linearRampToValueAtTime(52 + Math.random() * 50, n + 0.7); f.type = "bandpass"; f.frequency.value = 420 + Math.random() * 300; f.Q.value = 9; g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(0.05, n + 0.15); g.gain.exponentialRampToValueAtTime(0.0008, n + 0.8); o.connect(f).connect(g).connect(this.out!); o.start(n); o.stop(n + 0.85);
    }
  }
  thunder() {
    const c = this.ctx; if (!c || !this.on) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), n = c.currentTime + 0.5 + Math.random(); s.buffer = this.noise!; f.type = "lowpass"; f.frequency.setValueAtTime(420, n); f.frequency.exponentialRampToValueAtTime(60, n + 3.4); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(1.7, n + 0.09); g.gain.exponentialRampToValueAtTime(0.001, n + 4); s.connect(f).connect(g).connect(this.out!); s.start(n, Math.random() * 3, 4.2);
  }
  /** A gun, near. */
  boom() {
    const c = this.ctx; if (!c || !this.on) return; const n = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), h = c.createGain();
    s.buffer = this.noise!; f.type = "lowpass"; f.frequency.setValueAtTime(1500, n); f.frequency.exponentialRampToValueAtTime(90, n + 0.9); g.gain.setValueAtTime(1.5, n); g.gain.exponentialRampToValueAtTime(0.001, n + 1.5); s.connect(f).connect(g).connect(this.out!); s.start(n, Math.random() * 3, 1.6);
    o.frequency.setValueAtTime(95, n); o.frequency.exponentialRampToValueAtTime(34, n + 0.35); h.gain.setValueAtTime(0.9, n); h.gain.exponentialRampToValueAtTime(0.001, n + 0.6); o.connect(h).connect(this.out!); o.start(n); o.stop(n + 0.65);
  }
  /** Something small and heavy going into the water. Lower is bigger. */
  plop(pitch = 1, loud = 0.35) {
    const c = this.ctx; if (!c || !this.on) return; const n = c.currentTime, o = c.createOscillator(), g = c.createGain(), s = c.createBufferSource(), f = c.createBiquadFilter(), h = c.createGain();
    o.frequency.setValueAtTime(260 * pitch, n); o.frequency.exponentialRampToValueAtTime(620 * pitch, n + 0.09); g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(loud * 0.4, n + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, n + 0.16); o.connect(g).connect(this.out!); o.start(n); o.stop(n + 0.18);
    s.buffer = this.noise!; f.type = "bandpass"; f.frequency.value = 1500 * pitch; f.Q.value = 0.6; h.gain.setValueAtTime(loud, n + 0.03); h.gain.exponentialRampToValueAtTime(0.001, n + 0.4 / Math.sqrt(pitch)); s.connect(f).connect(h).connect(this.out!); s.start(n + 0.03, Math.random() * 3, 0.9);
  }
  dispose() { void this.ctx?.close(); }
}
