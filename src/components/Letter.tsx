"use client";
import Image from "next/image";
import { useEffect, useRef } from "react";
import { LETTER, LINKS } from "@/content";

/** The letter itself, unrolled. */
export default function Letter({ onClose, onHarbour }: { onClose: () => void; onHarbour: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="letter" role="dialog" aria-modal="true" aria-labelledby="letter-to" tabIndex={-1} ref={box}>
      <article className="sheet">
        <p className="sos" aria-hidden="true">S.O.S.</p>
        <h2 id="letter-to">{LETTER.to}</h2>
        {LETTER.body.map((p) => <p key={p}>{p}</p>)}
        <p className="sign">{LETTER.sign}<br /><span>{LETTER.name}</span></p>
        <figure><Image src="/me/shallows.webp" alt="Aryan in a black cap and white trousers, standing in shallow surf and looking down at the water" width={760} height={893} sizes="220px" /></figure>
        <p className="ps">{LETTER.ps}</p>
      </article>
      <div className="after">
        <button className="go" onClick={onHarbour}>Follow the light</button>
        <a href={LINKS.resume} target="_blank" rel="noreferrer">The dry version (résumé)</a>
        <button className="quiet" onClick={onClose}>Put it back in the sea</button>
      </div>
    </div>
  );
}
