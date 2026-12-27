"use client";
import Image from "next/image";
import { useEffect, useRef } from "react";
import Fill from "./Fill";
import { LETTER, LINKS } from "@/content";

/** The letter itself, unrolled. Scrolling on past the end of it sails on, as it does from the last thing on an island. */
export default function Letter({ onNext, next, onHarbour }: { onNext: () => void; next: string; onHarbour: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const el = box.current; if (!el) return; let over = 0, last = -1e4, fresh = false, y0: number | null = null, done = false, t: ReturnType<typeof setTimeout>;
    const end = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 3;
    const set = (v: number) => { over = Math.max(0, Math.min(1, v)); el.style.setProperty("--over", over.toFixed(3)); clearTimeout(t); if (over >= 1 && !done) { done = true; onNext(); } else if (over > 0 && y0 === null) t = setTimeout(() => set(0), 700); };
    const wheel = (e: WheelEvent) => { if (e.ctrlKey) return; if (e.timeStamp - last > 350) fresh = end(); last = e.timeStamp; if (e.deltaY < 0) set(0); else if (fresh && end()) set(over + Math.min(0.24, (e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1)) / 700)); }; // a flick that arrives at the end stops there: only a new one goes on
    const down = (e: TouchEvent) => { y0 = end() ? e.touches[0].clientY : null; }, drag = (e: TouchEvent) => { if (y0 !== null) set((y0 - e.touches[0].clientY - 12) / 190); }, up = () => { y0 = null; if (over < 1) set(0); };
    el.addEventListener("wheel", wheel, { passive: true }); el.addEventListener("touchstart", down, { passive: true }); el.addEventListener("touchmove", drag, { passive: true }); el.addEventListener("touchend", up); el.addEventListener("touchcancel", up);
    return () => { clearTimeout(t); el.removeEventListener("wheel", wheel); el.removeEventListener("touchstart", down); el.removeEventListener("touchmove", drag); el.removeEventListener("touchend", up); el.removeEventListener("touchcancel", up); };
  }, [onNext]);
  return (
    <section className="letter" aria-labelledby="letter-to" tabIndex={-1} ref={box}>
      <article className="sheet">
        <p className="sos" aria-hidden="true">S.O.S.</p>
        <h2 id="letter-to">{LETTER.to}</h2>
        {LETTER.body.map((p) => <p key={p}>{p}</p>)}
        <p className="sign">{LETTER.sign}<br /><span>{LETTER.name}</span></p>
        <figure><Image src="/me/shallows.webp" alt="Aryan in a black cap and white trousers, standing in shallow surf and looking down at the water" width={760} height={893} sizes="220px" /></figure>
        <p className="ps">{LETTER.ps}</p>
      </article>
      <div className="after">
        <button className="go" onClick={onNext}><Fill>{`Sail on to ${next.toLowerCase()}`}</Fill></button>
        <a href={LINKS.resume} target="_blank" rel="noreferrer">The dry version (résumé)</a>
        <button className="light" onClick={onHarbour}>Follow the light</button>
      </div>
    </section>
  );
}
