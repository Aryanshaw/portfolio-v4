"use client";
import { useEffect, useRef } from "react";
import type { Item } from "@/content";

/** The longer account of one thing. */
export default function Log({ item, onClose }: { item: Item; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { const back = document.activeElement as HTMLElement | null; box.current?.focus({ preventScroll: true }); return () => back?.focus?.({ preventScroll: true }); }, []);
  return (
    <aside className="log" role="dialog" aria-labelledby="log-title" tabIndex={-1} ref={box}>
      <button className="shut" onClick={onClose}>Close</button>
      <h2 id="log-title">{item.title}</h2>
      {item.when && <p className="when">{item.when}</p>}
      {item.log?.map((s) => <section key={s.head}><h3>{s.head}</h3>{s.body.map((p) => <p key={p}>{p}</p>)}</section>)}
      {item.stack && <p className="stack">Built with {item.stack}.</p>}
      {item.href && <p className="links"><a href={item.href} target="_blank" rel="noreferrer">{item.cta}</a>{item.href2 && <a href={item.href2} target="_blank" rel="noreferrer">{item.cta2}</a>}</p>}
    </aside>
  );
}
