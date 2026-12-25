"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LINKS, STOPS, stop, type Item } from "@/content";
import type { IsleId } from "@/world/layout";
import type { State, World } from "@/world/world";
import type { Sight } from "@/world/wild";
import Letter from "./Letter";
import Log from "./Log";

/** What to say when someone finds something they weren't shown. */
const SEEN: Record<Sight, [string, string]> = {
  serpent: ["The big green one", "It used to be a carp. Then it lost its temper."], spines: ["Those are not rocks", "It's a king of some kind. Don't make eye contact."], drake: ["Something over the volcano", "If the tail goes out, that's bad."],
  sky: ["You hit the sky", "Good afternoon, good evening and good night."], ball: ["A passenger", "Good listener. Strong grip."], dutchman: ["A ship that isn't there", "Do not accept a job from the captain."], spout: ["That was a waterspout", "Your new course is wherever this leaves you."],
};
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const where = (s: State) => (s.mode === "letter" ? "#about" : s.isle && (s.mode === "isle" || s.mode === "voyage") ? `#${slug(stop(s.isle).label)}${s.item >= 0 && s.mode === "isle" ? "/" + (slug(stop(s.isle).items[s.item].title) || s.item + 1) : ""}` : s.mode === "sail" ? "#sea" : "");
/** Reads an address back into a place. */
function find(hash: string): { to: "home" | "letter" | "sea" | IsleId; item: number } {
  const [a, b] = hash.replace(/^#/, "").split("/"); if (a === "about") return { to: "letter", item: -1 }; if (a === "sea") return { to: "sea", item: -1 };
  const s = STOPS.find((x) => slug(x.label) === a); return s ? { to: s.id, item: b ? s.items.findIndex((i, n) => (slug(i.title) || String(n + 1)) === b) : -1 } : { to: "home", item: -1 };
}

const START: State = { mode: "title", isle: null, item: -1, near: null };

export default function Voyage() {
  const canvas = useRef<HTMLCanvasElement>(null), world = useRef<World | null>(null), pins = useRef<HTMLDivElement>(null), walls = useRef<DOMRect[]>([]), menu = useRef<HTMLElement>(null);
  const [s, setS] = useState<State>(START), [load, setLoad] = useState(0), [ready, setReady] = useState(false), [dead, setDead] = useState(false), [sound, setSound] = useState(false), [log, setLog] = useState<Item | null>(null), [seen, setSeen] = useState<Sight[]>([]), [toast, setToast] = useState<Sight | null>(null);
  const opener = useRef<HTMLElement | null>(null); // where the reader goes back to
  useEffect(() => { if (world.current) world.current.reading = !!log; if (!log) { opener.current?.focus({ preventScroll: true }); opener.current = null; } }, [log]);
  const goTo = useCallback((h: string, quick = false) => { const w = world.current; if (!w) return; const { to, item } = find(h); if (to === "letter") w.letter(); else if (to === "sea") { if (w.state.mode !== "sail") w.leave(); } else if (to === "home") { if (w.state.mode !== "title") w.home(); } else void w.go(to, item, quick); }, []);

  useEffect(() => {
    let w: World | null = null, gone = false;
    (async () => {
      try {
        const { World } = await import("@/world/world");
        if (gone || !canvas.current) return;
        const q = new URLSearchParams(location.search).get("q"), mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
        const low = q ? q === "low" : matchMedia("(pointer: coarse)").matches || mem <= 4;
        w = world.current = new World(canvas.current, low ? "low" : "high");
        w.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
        let was = ""; w.onState = (n) => { setS(n); setLog(null); const k = n.mode + n.isle; if (k !== was) setToast(null); was = k; }; // what was seen there stays there
        w.wild.onSight = (k) => { setSeen((v) => (v.includes(k) ? v : [...v, k])); setToast(k); };
        const size = new WeakMap<Element, [number, number]>(), up = new Map<string, number>();
        w.onPins = (list) => {
          const box = pins.current; if (!box) return; const placed: [number, number, number, number][] = [];
          for (const el of Array.from(box.children) as HTMLElement[]) {
            const id = el.dataset.pin!, p = list.find((x) => x.id === id); let on = !!p?.on;
            if (p && on) { // never on top of the words: a pin moves up out of their way, the bottle waits until it has drifted clear
              let z = size.get(el); if (!z) size.set(el, (z = [el.offsetWidth / 2, el.offsetHeight / 2 - 6]));
              const [a, b] = z, x = id[0] === "i" ? Math.min(Math.max(p.x, a + 6), innerWidth - a - 6) : p.x; let y = p.y, hit = false;
              for (let k = 0; k < 3; k++) { for (const q of walls.current) if (x + a > q.left - 8 && x - a < q.right + 8 && y + b > q.top && y - b < q.bottom) { hit = true; y = q.top - b - 2; } for (const [X, Y, A, B] of placed) if (Math.abs(x - X) < a + A && Math.abs(y - Y) < b + B) y = Y - b - B; }
              if (id === "bottle" && hit) on = false; else { const d = up.get(id), e = el.dataset.on === "1" && d !== undefined ? d + (y - p.y - d) * 0.12 : y - p.y; up.set(id, e); placed.push([x, p.y + e, a, b]); el.style.transform = `translate3d(${x.toFixed(1)}px,${(p.y + e).toFixed(1)}px,0) translate(-50%,-50%)`; const f = el.querySelector("i"); if (f && p.far) f.textContent = `${Math.round(p.far / 10) * 10} m`; }
            }
            if ((el.dataset.on === "1") !== on) { el.dataset.on = on ? "1" : "0"; (el as HTMLButtonElement).tabIndex = on ? 0 : -1; }
          }
        };
        if (process.env.NODE_ENV !== "production") (window as unknown as { __w: World }).__w = w;
        await w.load(setLoad);
        if (gone) return;
        w.start(); setReady(true);
        if (location.hash.length > 1) goTo(location.hash, true);
        void w.loadRest().then(() => { if (w) setSeen([...w.wild.seen]); });
      } catch (e) { console.error(e); setDead(true); }
    })();
    return () => { gone = true; w?.dispose(); world.current = null; };
  }, [goTo]);
  // the address follows the ship, and the back button turns it round
  useEffect(() => { if (!ready) return; const h = where(s); if (h !== location.hash) history.pushState(null, "", h || location.pathname + location.search); }, [s, ready]);
  useEffect(() => { const f = () => { if (where(world.current?.state ?? START) !== location.hash) goTo(location.hash, true); }; addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, [goTo]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6500); return () => clearTimeout(t); }, [toast]);

  // where the words stand, for the pins to keep clear of. Measured when they change, never while sailing.
  useEffect(() => {
    const look = () => { const g = document.createRange(); walls.current = [...document.querySelectorAll(".title > *, .card h2, .card p, .card .facts, .card .shot, .card .step, .helm > *")].flatMap((e) => { g.selectNodeContents(e); const b = (e.matches(".shot, .step") ? e : g).getBoundingClientRect(); return b.width ? [b] : []; }); };
    look(); const t = setTimeout(look, 1400); addEventListener("resize", look); return () => { clearTimeout(t); removeEventListener("resize", look); };
  }, [s.mode, s.isle, s.item, s.near, ready]);
  useEffect(() => { menu.current?.querySelector("[aria-current]")?.scrollIntoView({ inline: "center", block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [s.mode, s.isle]);

  const go = useCallback((id: IsleId) => void world.current?.go(id), []);
  const show = useCallback((n: number) => world.current?.show(n), []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const w = world.current, k = e.key.toLowerCase(); if (!w || e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === "escape" && log) return setLog(null); if (log) return;
      if (w.state.mode === "letter") { if (k === "escape") w.home(); return; }
      if (w.state.mode === "voyage") { if (k === "escape" || k === "enter" || k === " ") { e.preventDefault(); w.skip(); } return; }
      if (w.state.mode === "isle") { if (k === "arrowright") show(w.state.item + 1); else if (k === "arrowleft") show(w.state.item - 1); else if (k === "escape") { if (w.state.item >= 0) show(-1); else w.leave(); } }
      else if (/^(w|a|s|d|arrow(up|down|left|right))$/.test(k)) { if (w.state.mode === "title") w.leave(); w.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); }
      else if (k === "e" && w.state.near) go(w.state.near);
    };
    const up = (e: KeyboardEvent) => world.current?.keys.delete(e.key.toLowerCase()), blur = () => world.current?.keys.clear();
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", blur); };
  }, [go, show, log]);

  const at = s.isle ? stop(s.isle) : null, item = at && s.item >= 0 ? at.items[s.item] : null, drag = useRef<[number, number] | null>(null), press = useRef<[number, number] | null>(null);
  const next = STOPS[(STOPS.findIndex((x) => x.id === s.isle) + 1) % STOPS.length];
  const wheel = useCallback((v: number) => { if (world.current) world.current.steer = v; }, []);

  return (
    <main className="stage" data-mode={s.mode} data-ready={ready} data-item={item ? "1" : undefined} data-log={log ? "1" : undefined}>
      <canvas ref={canvas} aria-hidden="true"
        onPointerDown={(e) => { drag.current = press.current = [e.clientX, e.clientY]; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { world.current?.pointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); const d = drag.current; if (!d) e.currentTarget.style.cursor = world.current?.onCaptain((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) || world.current?.onBottle((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) || world.current?.onShip((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) || world.current?.onDrake((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) ? "pointer" : ""; if (d) { world.current?.drag(e.clientX - d[0], e.clientY - d[1]); drag.current = [e.clientX, e.clientY]; } }}
        onPointerUp={(e) => { drag.current = null; const p = press.current; if (log) return setLog(null); if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) < 6) { const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2; if (world.current?.onCaptain(x, y) || world.current?.onBottle(x, y)) world.current.letter(); else if (world.current?.onShip(x, y)) world.current.leave(); else world.current?.onDrake(x, y, true); } }} onPointerCancel={() => (drag.current = null)} />
      <div className="scrim" aria-hidden="true" />
      <div className="bars" aria-hidden="true" />

      <div ref={pins} className="pins" inert={!!log || s.mode === "letter"}>
        {s.mode === "isle" && at?.items.map((it, n) => <button key={at.id + n} data-pin={"i" + n} className="pin" onClick={() => show(n)}><b />{at.id === "graves" ? <span className="sr">{it.title}</span> : <span>{it.title}</span>}</button>)}
        {(s.mode === "title" || s.mode === "sail") && <button data-pin="bottle" className="pin" onClick={() => world.current?.letter()}><b /><span>Something in the water</span></button>}
        {s.mode === "sail" && <span data-pin="storm" className="pin isle"><span>Bad weather</span><i /></span>}
        {s.mode === "sail" && STOPS.map((x) => <button key={x.id} data-pin={x.id} className="pin isle" onClick={() => go(x.id)}><span>{x.label}</span><i /></button>)}
      </div>

      <header inert={!!log}>
        {s.mode !== "title" ? <button className="name" onClick={() => world.current?.home()}>Aryan Shaw</button> : <span />}
        <div>
          <button aria-pressed={sound} onClick={() => { const v = !sound; setSound(v); void world.current?.sound.toggle(v); }}>{sound ? "Sound on" : "Sound off"}</button>
          <Link href="/plain">Plain version</Link>
        </div>
      </header>

      {s.mode === "title" && (
        <section className="title">
          <h1><span>Aryan</span> <span>Shaw</span></h1>
          <p>AI engineer who designs what he builds. Systems that remember, reason and keep to the rules.</p>
          {dead ? <p className="note">This browser can&rsquo;t draw the sea. <Link href="/plain">Read the plain version</Link></p>
            : <div className="acts"><button className="go" disabled={!ready} onClick={() => go("lagoon")}>{ready ? "Set sail" : <><i style={{ transform: `scaleX(${0.03 + load * 0.97})` }} /><span>Raising the sails</span></>}</button><a href={LINKS.resume} target="_blank" rel="noreferrer">Résumé</a><a href={`mailto:${LINKS.email}`}>Email</a></div>}
        </section>
      )}

      {s.mode === "voyage" && at && <p className="heading" key={at.id}>{at.place}</p>}
      {s.mode === "voyage" && <button className="skip" onClick={() => world.current?.skip()}>Skip</button>}
      {s.mode === "letter" && <Letter onClose={() => world.current?.home()} onHarbour={() => go("harbour")} />}
      {log && <Log key={log.title} item={log} onClose={() => setLog(null)} />}
      <div className="toast" role="status">{toast && <div key={toast}><strong>{SEEN[toast][0]}</strong><p>{SEEN[toast][1]}</p></div>}</div>

      {s.mode === "sail" && (
        <section className="helm">
          {s.near ? <button className="go" onClick={() => go(s.near!)}>Drop anchor at {stop(s.near).place}</button> : <p><span className="keys">WASD to steer. Drag to look.</span><span className="touch">Drag to look around.</span>{seen.length > 0 && <span className="tally">{seen.length} of 7 strange things found</span>}</p>}
          <div className="touch wheel"><button aria-label="Steer left" onPointerDown={() => wheel(-1)} onPointerUp={() => wheel(0)} onPointerLeave={() => wheel(0)}>&larr;</button><button aria-label="Steer right" onPointerDown={() => wheel(1)} onPointerUp={() => wheel(0)} onPointerLeave={() => wheel(0)}>&rarr;</button></div>
        </section>
      )}

      {s.mode === "isle" && at && (
        <section className="card" inert={!!log}>
          {item?.image && <a key={item.title} className="shot" href={item.href} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true"><Image src={item.image} alt="" width={1200} height={675} sizes="320px" /></a>}
          <div className="words" aria-live="polite"><div key={at.id + s.item}>
            <h2>{item ? item.title : at.place}</h2>
            {item?.when && <p className="when">{item.when}</p>}
            {(item ? item.line : at.line) && <p>{item ? item.line : at.line}</p>}
            {item?.facts && <dl className="facts">{item.facts.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>}
            {(item?.href || item?.log) && <p className="links">{item.log && <button className="open" onClick={(e) => { opener.current = e.currentTarget; setLog(item); }}>Read the log</button>}{item.href && <a href={item.href} target={item.href.startsWith("mailto") ? undefined : "_blank"} rel="noreferrer">{item.cta}</a>}{item.href2 && <a href={item.href2} target="_blank" rel="noreferrer">{item.cta2}</a>}</p>}
          </div></div>
          <div className="step">
            {item && <button key="back" aria-label={s.item ? "Previous" : "Step back"} onClick={() => show(s.item - 1)}>&larr;</button>}
            {item && s.item === at.items.length - 1 ? <button key="on" onClick={() => go(next.id)}>Sail on to {next.label.toLowerCase()}</button>
              : <button key="on" onClick={() => show(s.item + 1)} aria-label={item ? "Next" : `Go ashore and see ${at.label.toLowerCase()}`}>{item ? "\u2192" : "Go ashore"}</button>}
            <button className="quiet" onClick={() => world.current?.leave()}>Take the wheel</button>
          </div>
        </section>
      )}

      {!dead && <nav aria-label="Islands" ref={menu} inert={!!log}>
        <button aria-current={s.mode === "letter" ? "true" : undefined} disabled={!ready} onClick={() => world.current?.letter()}>About</button>
        {STOPS.map((x) => <button key={x.id} aria-current={s.isle === x.id ? "true" : undefined} disabled={!ready} onClick={() => go(x.id)}>{x.label}</button>)}
      </nav>}
    </main>
  );
}
