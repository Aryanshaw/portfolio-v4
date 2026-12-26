"use client";
import Turn from "./Turn";

/** The dark before the picture. The line across it is the horizon: it is drawn as the sea is made ready, and the black parts along it once someone has said how they would like to come in. */
export default function Gate({ full, load, ready, open, onEnter }: { full: string; load: number; ready: boolean; open: boolean; onEnter: (sound: boolean) => void }) {
  return (
    <section className="gate" aria-label="Before you come in" data-ready={ready} data-open={open || undefined} inert={open}>
      <noscript><style>{".gate { display: none }"}</style></noscript>
      <i className="horizon" aria-hidden="true" style={{ transform: `scaleX(${ready ? 1 : 0.04 + load * 0.9})` }} />
      <p className="wait" role="status">{ready ? "" : "Raising the sails"}</p>
      <div className="ask">
        <p>
          <svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 21v-4.5a11.5 11.5 0 0 1 23 0V21M10.8 19.8v5.6a1.6 1.6 0 0 1-1.6 1.6H7.6a3.1 3.1 0 0 1-3.1-3.1v-2.6a3.1 3.1 0 0 1 3.1-3.1h1.6a1.6 1.6 0 0 1 1.6 1.6ZM21.2 19.8v5.6a1.6 1.6 0 0 0 1.6 1.6h1.6a3.1 3.1 0 0 0 3.1-3.1v-2.6a3.1 3.1 0 0 0-3.1-3.1h-1.6a1.6 1.6 0 0 0-1.6 1.6Z" /></svg>
          Best with headphones
        </p>
        <div data-sound>
          <button className="go" disabled={!ready} onClick={() => onEnter(true)}>Enter with sound</button>
          <button className="hush" disabled={!ready} onClick={() => onEnter(false)}>Enter in silence</button>
        </div>
      </div>
      <Turn full={full} />
    </section>
  );
}
