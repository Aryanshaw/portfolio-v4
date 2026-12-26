"use client";
import { useEffect, useRef, type RefObject } from "react";
import { HALF, ISLES, type IsleId } from "@/world/layout";
import { stop } from "@/content";
import type { World } from "@/world/world";

const REACH = 640; // metres from the ship to the rim
const BONE = "241 232 214";

/** An island as a chart shows it: its coast, the shallows round it, and hills shaded from the north-west. */
function survey(w: World, id: IsleId) {
  const n = 160, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d")!, d = x.createImageData(n, n), o = w.isles.get(id)!, at = (i: number, j: number) => w.ground(o.group.position.x + (i / n - 0.5) * 2 * HALF, o.group.position.z + (j / n - 0.5) * 2 * HALF);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const h = at(i + 0.5, j + 0.5), k = (j * n + i) * 4; if (h < -7) continue;
    if (h < 0) { d.data.set([150, 196, 190, 26 + 60 * (1 + h / 7)], k); continue; }
    const s = Math.max(0.55, Math.min(1.12, 0.86 + (h - at(i - 1.5, j - 1.5)) * 0.035)); d.data.set([222 * s, 206 * s, 170 * s, 235], k);
  }
  x.putImageData(d, 0, 0); return c;
}

/** The map in the corner while someone has the wheel. It turns with the ship, so up is always ahead. */
export default function Chart({ world }: { world: RefObject<World | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, x = el.getContext("2d")!, land = new Map<IsleId, HTMLCanvasElement>(), css = getComputedStyle(document.documentElement), fell = css.getPropertyValue("--font-fell") || "serif", ui = css.getPropertyValue("--font-ui") || "sans-serif"; let raf = 0, tick = 0, S = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw); const w = world.current; if (!w || tick++ % 2) return;
      const W = el.clientWidth; if (W < 40) return; const dpr = Math.min(2, devicePixelRatio || 1); if (S !== W * dpr) { S = W * dpr; el.width = el.height = S; }
      const b = w.bearings, C = W / 2, R = C - 13, k = R / REACH, si = Math.sin(-b.heading), co = Math.cos(-b.heading), spot = (px: number, pz: number) => { const u = (px - b.x) * k, v = (pz - b.z) * k; return [u * co - v * si, u * si + v * co]; };
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, W); x.translate(C, C);
      // the sheet
      x.save(); x.beginPath(); x.arc(0, 0, R, 0, 7); x.fillStyle = "rgb(8 20 25 / 0.74)"; x.fill(); x.clip();
      x.strokeStyle = `rgb(${BONE} / 0.09)`; x.lineWidth = 1; for (const r of [R / 3, (R * 2) / 3]) { x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
      { const a = b.yaw - Math.PI / 2, g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.8); g.addColorStop(0, `rgb(${BONE} / 0.2)`); g.addColorStop(1, `rgb(${BONE} / 0)`); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, R * 0.8, a - 0.42, a + 0.42); x.fill(); } // where the visitor is looking
      const names: [string, number, number][] = [], off: [number, IsleId][] = [];
      for (const i of ISLES) {
        const [u, v] = spot(i.x, i.z), D = Math.hypot(u, v); if (D > R + HALF * k) { off.push([Math.atan2(v, u), i.id]); continue; }
        if (!land.has(i.id) && w.isles.has(i.id)) land.set(i.id, survey(w, i.id)); const m = land.get(i.id);
        if (m) { x.save(); x.translate(u, v); x.rotate(-b.heading); x.imageSmoothingQuality = "high"; const s = HALF * 2 * k; x.drawImage(m, -s / 2, -s / 2, s, s); x.restore(); } else { x.fillStyle = `rgb(${BONE} / 0.6)`; x.beginPath(); x.arc(u, v, 3, 0, 7); x.fill(); }
        if (D < R - 12) names.push([stop(i.id).label, u, v]); else off.push([Math.atan2(v, u), i.id]);
      }
      { const [u, v] = spot(b.storm.x, b.storm.z), D = Math.hypot(u, v), big = 430 * k, a0 = Math.atan2(v, u); // as large as it is, and winding; past the rim, a mark on it
        if (D < R + big) { const g = x.createRadialGradient(u, v, 0, u, v, big); g.addColorStop(0, "rgb(150 172 184 / 0.42)"); g.addColorStop(0.55, "rgb(120 142 154 / 0.24)"); g.addColorStop(1, "rgb(120 142 154 / 0)"); x.fillStyle = g; x.beginPath(); x.arc(u, v, big, 0, 7); x.fill(); x.save(); x.translate(u, v); x.rotate(performance.now() / 2600); x.strokeStyle = "rgb(200 216 224 / 0.8)"; x.lineWidth = 1.5; x.lineCap = "round"; for (const a of [0, 2.094, 4.189]) { x.beginPath(); for (let t = 0; t <= 1; t += 0.08) { const r = 2 + t * big * 0.55, q = a + t * 2.8; x.lineTo(Math.cos(q) * r, Math.sin(q) * r); } x.stroke(); } x.restore(); }
        if (D > R - 4) { x.save(); x.translate(Math.cos(a0) * (R - 13), Math.sin(a0) * (R - 13)); x.rotate(performance.now() / 1400); x.strokeStyle = "rgb(200 216 224 / 0.95)"; x.lineWidth = 1.6; for (const a of [0, 3.1416]) { x.beginPath(); for (let t = 0; t <= 1; t += 0.1) { const r = 1 + t * 6, q = a + t * 2.8; x.lineTo(Math.cos(q) * r, Math.sin(q) * r); } x.stroke(); } x.restore(); } }
      x.font = `400 13px ${fell}`; x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round"; for (const [t, u, v] of names) { x.strokeStyle = "rgb(6 14 18 / 0.85)"; x.lineWidth = 3.5; x.strokeText(t, u, v); x.fillStyle = `rgb(${BONE})`; x.fillText(t, u, v); }
      x.restore();
      // the ship, always at the middle, always pointing up
      x.beginPath(); x.moveTo(0, -9); x.quadraticCurveTo(5, -2, 3.6, 7); x.lineTo(-3.6, 7); x.quadraticCurveTo(-5, -2, 0, -9); x.fillStyle = `rgb(${BONE})`; x.strokeStyle = "rgb(6 14 18 / 0.9)"; x.lineWidth = 2; x.stroke(); x.fill();
      // the compass round it
      x.strokeStyle = `rgb(${BONE} / 0.55)`; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, R, 0, 7); x.stroke();
      for (let i = 0; i < 24; i++) { if (i % 6 === 0) continue; const a = (i / 24) * Math.PI * 2 - b.heading - Math.PI / 2, q = i % 3 ? 3 : 6; x.beginPath(); x.moveTo(Math.cos(a) * R, Math.sin(a) * R); x.lineTo(Math.cos(a) * (R - q), Math.sin(a) * (R - q)); x.stroke(); }
      for (const [a] of off) { x.fillStyle = `rgb(${BONE})`; x.save(); x.rotate(a); x.beginPath(); x.moveTo(R - 1, 0); x.lineTo(R - 7, 3.6); x.lineTo(R - 7, -3.6); x.fill(); x.restore(); }
      "NESW".split("").forEach((t, i) => { const a = (i * Math.PI) / 2 - b.heading - Math.PI / 2, u = Math.cos(a) * R, v = Math.sin(a) * R; x.beginPath(); x.arc(u, v, 9.5, 0, 7); x.fillStyle = i ? "rgb(8 20 25)" : `rgb(${BONE})`; x.fill(); x.fillStyle = i ? `rgb(${BONE})` : "#0a1216"; x.font = `600 11.5px ${ui}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(t, u, v + 0.5); });
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, [world]);
  return <canvas ref={ref} className="chart" role="img" aria-label="Map of the islands round the ship, with a compass" />;
}
