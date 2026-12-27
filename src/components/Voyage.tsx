"use client";
import { pageview } from "@vercel/analytics";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LINKS, STOPS, stop, type Item } from "@/content";
import type { IsleId } from "@/world/layout";
import type { State, World } from "@/world/world";
import type { Sight } from "@/world/wild";
import Chart from "./Chart";
import Gate from "@/components/Gate";
import Fill from "./Fill";
import Letter from "./Letter";
import Log from "./Log";
import { flip, onFull, whole } from "./Turn";

/** What to say when someone finds something they weren't shown. */
const SEEN: Record<Sight, [string, string]> = {
  serpent: ["The big green one", "It used to be a carp. Then it lost its temper."], spines: ["Those are not rocks", "It's a king of some kind. Don't make eye contact."], drake: ["Something over the volcano", "If the tail goes out, that's bad."],
  sky: ["You hit the sky", "Good afternoon, good evening and good night."], ball: ["A passenger", "Good listener. Strong grip."], dutchman: ["A ship that isn't there", "Do not accept a job from the captain."], spout: ["That was a waterspout", "Your new course is wherever this leaves you."],
  mermaid: ["Someone in the water", "Don't sign anything, and keep your voice."],
};
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const where = (s: State) => (s.mode === "letter" ? "#about" : s.isle && (s.mode === "isle" || s.mode === "voyage") ? `#${slug(stop(s.isle).label)}${s.item >= 0 && s.mode === "isle" ? "/" + (slug(stop(s.isle).items[s.item].title) || s.item + 1) : ""}` : s.mode === "sail" ? "#sea" : "");
/** Reads an address back into a place. */
function find(hash: string): { to: "home" | "letter" | "sea" | IsleId; item: number } {
  const [a, b] = hash.replace(/^#/, "").split("/"); if (a === "about") return { to: "letter", item: -1 }; if (a === "sea") return { to: "sea", item: -1 };
  const s = STOPS.find((x) => slug(x.label) === a); return s ? { to: s.id, item: b ? s.items.findIndex((i, n) => (slug(i.title) || String(n + 1)) === b) : -1 } : { to: "home", item: -1 };
}

/** The island after this one, or nothing after the last. */
const after = (id: IsleId | null) => STOPS[STOPS.findIndex((x) => x.id === id) + 1]?.id ?? null;

/** How far a finger or a wheel travels, in pixels, to get from one thing to the next. */
const STEP = 560;
const START: State = { mode: "title", isle: null, item: -1, near: null };
/** Asked once a visit: coming back from the plain version doesn't bring the question up again. */
let been = false;

export default function Voyage() {
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null), world = useRef<World | null>(null), pins = useRef<HTMLDivElement>(null), walls = useRef<DOMRect[]>([]), menu = useRef<HTMLElement>(null);
  const [s, setS] = useState<State>(START), [load, setLoad] = useState(0), [ready, setReady] = useState(false), [dead, setDead] = useState(false), [sound, setSound] = useState(false), [log, setLog] = useState<Item | null>(null), [seen, setSeen] = useState<Sight[]>([]), [toast, setToast] = useState<Sight | null>(null);
  const [gate, setGate] = useState<"shut" | "open" | "gone">(() => (been ? "gone" : "shut")), shut = gate === "shut" && !dead; // nobody is kept outside a sea that can't be drawn
  const tap = useRef(-1e4); // when W last went down: twice quickly means run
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
              if ((id === "bottle" && hit) || y - b < 30) on = false; /* nor under the header */ else { const d = up.get(id), e = el.dataset.on === "1" && d !== undefined ? d + (y - p.y - d) * 0.12 : y - p.y; up.set(id, e); placed.push([x, p.y + e, a, b]); el.style.transform = `translate3d(${x.toFixed(1)}px,${(p.y + e).toFixed(1)}px,0) translate(-50%,-50%)`; const f = el.querySelector("i"); if (f && p.far) f.textContent = `${Math.round(p.far / 10) * 10} m`; }
            }
            if ((el.dataset.on === "1") !== on) { el.dataset.on = on ? "1" : "0"; (el as HTMLButtonElement).tabIndex = on ? 0 : -1; }
          }
        };
        let q0 = NaN, o0 = NaN; // the words slide with the scroll, the picture beside them faster, the rail keeps count and the buttons fill
        w.onScroll = (q, over, way) => {
          if (q === q0 && over === o0) return; q0 = q; o0 = over; const s = stage.current?.style; if (!s) return; const slip = q - Math.round(q);
          for (const [k, v] of [["--slip", slip], ["--at", q + 1], ["--over", over], ["--on", way > 0 ? Math.max(0, slip * 2) : 0], ["--back", way < 0 ? Math.max(0, -slip * 2) : 0]] as const) s.setProperty(k, v.toFixed(4));
        };
        if (process.env.NODE_ENV !== "production") (window as unknown as { __w: World }).__w = w;
        canvas.current?.addEventListener("webglcontextlost", () => { if (gone) return; if (sessionStorage.getItem("lost")) return setDead(true); sessionStorage.setItem("lost", "1"); location.reload(); }); // the chip has dropped everything: begin again, once
        await w.load(setLoad);
        if (gone) return;
        w.start(); setReady(true);
        const { to } = find(location.hash); if (been) { if (location.hash.length > 1) goTo(location.hash, true); } else if (to !== "home" && to !== "letter" && to !== "sea") void w.loadIsle(to); // so that it is there when the door opens
        void w.loadRest().then(() => { if (w) setSeen([...w.wild.seen]); });
      } catch (e) { console.error(e); setDead(true); }
    })();
    return () => { gone = true; w?.dispose(); world.current = null; };
  }, [goTo]);
  // to anyone counting, all of this is one page: say which island was visited
  const spot = where(s).slice(1).split("/")[0];
  useEffect(() => { if (ready && !shut && spot) pageview({ route: `/${spot}`, path: `/${spot}` }); }, [spot, ready, shut]);
  // the address follows the ship, and the back button turns it round
  useEffect(() => { if (!ready || shut) return; const h = where(s); if (h !== location.hash) history.pushState(null, "", h || location.pathname + location.search); }, [s, ready, shut]);
  useEffect(() => { const f = () => { if (been && where(world.current?.state ?? START) !== location.hash) goTo(location.hash, true); }; addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, [goTo]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6500); return () => clearTimeout(t); }, [toast]);

  // where the words stand, for the pins to keep clear of. Measured when they change, never while sailing.
  useEffect(() => {
    const look = () => { const g = document.createRange(); walls.current = [...document.querySelectorAll(".title > *, .card h2, .card p, .card .facts, .card .shot, .card .step, .step .quiet, .helm > *, .chart")].flatMap((e) => { g.selectNodeContents(e); const b = (e.matches(".shot, .step, .chart, .wheel") ? e : g).getBoundingClientRect(); return b.width ? [b] : []; }); };
    look(); const t = setTimeout(look, 1400); addEventListener("resize", look); return () => { clearTimeout(t); removeEventListener("resize", look); };
  }, [s.mode, s.isle, s.item, s.near, ready]);
  useEffect(() => { menu.current?.querySelector("[aria-current]")?.scrollIntoView({ inline: "center", block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [s.mode, s.isle]);

  const go = useCallback((id: IsleId) => void world.current?.go(id), []);
  /** The next leg of the round: the opening shot, the letter, the islands in order, and back to the letter. Nobody has to find the bottle to be told who this is. */
  const onward = useCallback(() => { const w = world.current; if (!w) return; const m = w.state.mode, to = m === "title" ? null : m === "letter" ? STOPS[0].id : after(w.state.isle); if (to) go(to); else w.letter(); }, [go]);
  const show = useCallback((n: number) => world.current?.show(n), []);
  /** Sound is asked for with a click and starts inside it: no browser allows anything else. What was chosen is remembered. */
  const hear = useCallback((v: boolean) => { const w = world.current; if (!w) return; w.sound.toggle(v); setSound(v); try { localStorage.setItem("sound", v ? "1" : "0"); } catch {} }, []);
  /** The first press of the visit. It has to be a press: that is what lets a browser make a sound at all. */
  const enter = useCallback((v: boolean) => { been = true; hear(v); setGate("open"); if (location.hash.length > 1) goTo(location.hash, true); setTimeout(() => setGate("gone"), 3700); }, [hear, goTo]);
  useEffect(() => { // someone who had it on last time gets it back with the first thing they press
    if (!ready) return; let had = false; try { had = localStorage.getItem("sound") === "1"; } catch {} if (!had) return;
    const f = (e: Event) => { if (e instanceof KeyboardEvent && (e.key === "Escape" || e.metaKey || e.ctrlKey || e.altKey)) return; const at = e.target instanceof Element ? e.target : null; if (at?.closest("a")) return; off(); if (!at?.closest("[data-sound]")) hear(true); }, off = () => { removeEventListener("click", f, true); removeEventListener("keydown", f, true); };
    addEventListener("click", f, true); addEventListener("keydown", f, true); return off;
  }, [ready, hear]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const w = world.current, k = e.key.toLowerCase(); if (!w || !been || e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === "escape" && log) return setLog(null); if (log) return;
      if (w.state.mode === "letter") { if (k === "escape") w.home(); else if (k === "arrowright") onward(); return; }
      if (w.state.mode === "voyage") { if (k === "escape" || k === "enter" || k === " ") { e.preventDefault(); w.skip(); } return; }
      if (w.state.mode === "isle") { if (/^(arrowright|arrowdown|pagedown)$/.test(k)) { e.preventDefault(); show(w.state.item + 1); } else if (/^(arrowleft|arrowup|pageup)$/.test(k)) { e.preventDefault(); show(w.state.item - 1); } else if (k === "escape") { if (w.state.item >= 0) show(-1); else w.leave(); } }
      else if (k === "shift") { if (w.state.mode === "sail") w.keys.add(k); }
      else if (/^(w|a|s|d|arrow(up|down|left|right))$/.test(k)) { if (!e.repeat && /^(w|arrowup)$/.test(k)) { if (e.timeStamp - tap.current < 360) w.keys.add("run"); tap.current = e.timeStamp; } if (w.state.mode === "title") w.leave(); w.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); }
      else if (k === "e" && w.state.near) go(w.state.near);
    };
    const up = (e: KeyboardEvent) => { const k = e.key.toLowerCase(), w = world.current; w?.keys.delete(k); if (/^(w|arrowup)$/.test(k)) w?.keys.delete("run"); }, blur = () => world.current?.keys.clear();
    addEventListener("keydown", down); addEventListener("keyup", up); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", down); removeEventListener("keyup", up); removeEventListener("blur", blur); };
  }, [go, show, onward, log]);

  const at = s.isle ? stop(s.isle) : null, item = at && s.item >= 0 ? at.items[s.item] : null, drag = useRef<[number, number] | null>(null), press = useRef<[number, number] | null>(null);
  const next = after(s.isle), nextLabel = next ? stop(next).label : "About";
  const far = useRef(0), full = useSyncExternalStore(onFull, whole, () => "no");
  /** Scrolling walks through an island. At the end of it the ship sails on, and from the opening shot it sets out. */
  const scroll = useCallback((px: number) => {
    const w = world.current; if (!w || w.reading) return;
    if (w.scroll(Math.max(-0.3, Math.min(0.3, px / STEP)))) onward();
  }, [onward]);
  useEffect(() => { // not React's own wheel event, which can't stop the page from bouncing
    const el = stage.current; if (!el) return;
    const f = (e: WheelEvent) => { if ((e.target as Element).closest?.(".log, .letter, .gate, nav")) return; if (e.ctrlKey) return; /* a pinch is the browser's */ e.preventDefault(); scroll((Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1)); };
    el.addEventListener("wheel", f, { passive: false }); return () => el.removeEventListener("wheel", f);
  }, [scroll]);
  const run = useCallback((on: boolean) => { const w = world.current; if (on) w?.keys.add("run"); else w?.keys.delete("run"); }, []);
  const wheel = useCallback((v: number) => { if (world.current) world.current.steer = v; }, []);

  return (
    <main ref={stage} className="stage" data-mode={s.mode} data-gate={gate === "gone" || dead ? undefined : gate} data-ready={ready} data-item={item ? "1" : undefined} data-log={log ? "1" : undefined}>
      <canvas ref={canvas} aria-hidden="true"
        onPointerDown={(e) => { drag.current = press.current = [e.clientX, e.clientY]; far.current = 0; if (world.current) world.current.gaze.held = true; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { world.current?.pointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, e.pointerType === "touch"); const d = drag.current; if (!d) e.currentTarget.style.cursor = world.current?.onCaptain((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) || world.current?.onBottle((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) || world.current?.onShip((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) || world.current?.onDrake((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) ? "pointer" : ""; if (d) { // a finger moving up and down scrolls, sideways looks round; a mouse button held down always looks round
            const dx = e.clientX - d[0], dy = e.clientY - d[1], p = press.current!; if (e.pointerType === "touch" && !far.current && Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 8) { far.current = Math.abs(e.clientY - p[1]) > Math.abs(e.clientX - p[0]) && s.mode !== "sail" ? 2 : 1; if (far.current === 2) world.current?.grip(true); }
            if (far.current === 2) scroll(-dy * 1.7 * Math.max(1, 640 / innerHeight)); else if (e.pointerType !== "touch" || far.current) world.current?.drag(dx, dy); drag.current = [e.clientX, e.clientY]; } }}
        onPointerUp={(e) => { drag.current = null; if (world.current) { world.current.gaze.held = false; world.current.grip(false); } const p = press.current; if (log) return setLog(null); if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) < 6) { const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2; if (world.current?.onCaptain(x, y) || world.current?.onBottle(x, y)) world.current.letter(); else if (world.current?.onShip(x, y)) world.current.leave(); else if (!world.current?.onDrake(x, y, true)) world.current?.hands.press(); } }} onPointerLeave={() => world.current?.hands.gone()} onPointerCancel={() => { drag.current = null; if (world.current) { world.current.gaze.held = false; world.current.grip(false); } }} />
      <div className="scrim" aria-hidden="true" />
      <div className="bars" aria-hidden="true" />

      <div ref={pins} className="pins" inert={!!log || shut || s.mode === "letter"}>
        {s.mode === "isle" && at?.items.map((it, n) => <button key={at.id + n} data-pin={"i" + n} className="pin" onClick={() => show(n)}><b />{at.id === "graves" ? <span className="sr">{it.title}</span> : <span className={at.id === "films" ? "roomy" : undefined}>{it.title}</span>}</button>)}
        {(s.mode === "title" || s.mode === "sail") && <button data-pin="bottle" className="pin" onClick={() => world.current?.letter()}><b /><span>Something in the water</span></button>}
        {s.mode === "sail" && <span data-pin="storm" className="pin isle"><span>Bad weather</span><i /></span>}
        {s.mode === "sail" && STOPS.map((x) => <button key={x.id} data-pin={x.id} className="pin isle" onClick={() => go(x.id)}><span>{x.label}</span><i /></button>)}
      </div>

      <header inert={!!log || shut}>
        {s.mode !== "title" ? <button className="name" onClick={() => world.current?.home()}>Aryan Shaw</button> : <span />}
        <div>
          {full !== "no" && <button className="touch" onClick={flip}>{full === "on" ? "Leave full screen" : "Full screen"}</button>}
          <button data-sound aria-pressed={sound} onClick={() => hear(!sound)}>{sound ? "Sound on" : "Sound off"}</button>
          <Link href="/plain">Plain version</Link>
        </div>
      </header>

      {s.mode === "title" && (
        <section className="title" inert={shut && !dead}>
          <h1><span>Aryan</span> <span>Shaw</span></h1>
          <p>AI engineer who designs what he builds. Systems that remember, reason and keep to the rules.</p>
          {dead ? <p className="note">This browser can&rsquo;t draw the sea. <Link href="/plain">Read the plain version</Link></p>
            : <div className="acts"><button className="go whitespace-nowrap" disabled={!ready} onClick={onward}>{ready ? <Fill>Set sail</Fill> : <><i style={{ transform: `scaleX(${0.03 + load * 0.97})` }} /><span>Raising the sails</span></>}</button><a href={LINKS.resume} target="_blank" rel="noreferrer">Résumé</a><a href={`mailto:${LINKS.email}`}>Email</a></div>}
        </section>
      )}

      {s.mode === "voyage" && at && <p className="heading" key={at.id}>{at.place}</p>}
      {s.mode === "voyage" && <button className="skip" onClick={() => world.current?.skip()}>Skip</button>}
      {s.mode === "letter" && <Letter onNext={onward} next={STOPS[0].label} onHarbour={() => go("harbour")} />}
      {log && <Log key={log.title} item={log} onClose={() => setLog(null)} />}
      <div className="toast" role="status">{toast && <div key={toast}><strong>{SEEN[toast][0]}</strong><p>{SEEN[toast][1]}</p></div>}</div>

      {s.mode === "sail" && <Chart world={world} />}
      {s.mode === "sail" && (
        <section className="helm">
          {s.near ? <button className="go" onClick={() => go(s.near!)}>Drop anchor at {stop(s.near).place}</button> : <p><span className="keys">WASD to steer, Shift to run. Drag to look, scroll to stand back, click to fire.</span><span className="touch">Drag to look around, tap to fire.</span>{seen.length > 0 && <span className="tally">{seen.length} of 8 strange things found</span>}</p>}
          <div className="touch wheel"><button aria-label="Steer left" onPointerDown={() => wheel(-1)} onPointerUp={() => wheel(0)} onPointerLeave={() => wheel(0)}>&larr;</button><button style={{ marginLeft: "auto", marginRight: "0.7rem" }} onPointerDown={() => run(true)} onPointerUp={() => run(false)} onPointerLeave={() => run(false)} onContextMenu={(e) => e.preventDefault()}>Run</button><button aria-label="Steer right" onPointerDown={() => wheel(1)} onPointerUp={() => wheel(0)} onPointerLeave={() => wheel(0)}>&rarr;</button></div>
        </section>
      )}

      {s.mode === "isle" && at && <div className="rail" aria-hidden="true">{[at.place, ...at.items.map((i) => i.title)].map((t, n) => <i key={at.id + n} data-on={n === s.item + 1 || undefined} />)}<b style={{ "--n": at.items.length } as React.CSSProperties} /></div>}
      {s.mode === "isle" && at && (
        <section className="card" inert={!!log}>
          {item?.image && <a key={item.title} className="shot" href={item.href} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true"><Image src={item.image} alt="" width={1200} height={675} sizes="320px" /></a>}
          <div className="words" aria-live="polite"><div key={at.id + s.item}>
            <h2>{item ? item.title : at.place}</h2>
            {item?.when && <p className="when">{item.when}</p>}
            {(item ? item.line : at.line) && <p>{item ? item.line : at.line}</p>}
            {item?.facts && <dl className="facts">{item.facts.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>}
            {(item?.href || item?.log) && <p className="links">{item.log && <button className="open" onClick={(e) => { opener.current = e.currentTarget; setLog(item); }}>Read the log</button>}{item.href && <a href={item.href} target={item.href.startsWith("mailto") ? undefined : "_blank"} rel="noreferrer">{item.cta}</a>}{item.href2 && <a href={item.href2} target="_blank" rel="noreferrer">{item.cta2}</a>}{item.more?.map(([t, u]) => <a key={u} href={u} target="_blank" rel="noreferrer">{t}</a>)}</p>}
            {!item && at.links && <p className="links">{at.links.map(([t, u]) => <a key={u} href={u} target={u.startsWith("mailto") ? undefined : "_blank"} rel="noreferrer">{t}</a>)}</p>}
          </div></div>
          <div className="step">
            {item && <button key="back" className="back" aria-label={s.item ? "Previous" : "Step back"} onClick={() => show(s.item - 1)}><Fill>{"\u2190"}</Fill></button>}
            {item && s.item === at.items.length - 1 ? <button key="sail" className="sail" onClick={onward}><Fill>{`Sail on to ${nextLabel.toLowerCase()}`}</Fill></button>
              : <button key="on" className="on" onClick={() => show(s.item + 1)} aria-label={item ? "Next" : `Go ashore and see ${at.label.toLowerCase()}`}><Fill>{item ? "\u2192" : "Go ashore"}</Fill></button>}
            <button className="quiet" onClick={() => world.current?.leave()}>Take the wheel</button>
          </div>
        </section>
      )}

      {gate !== "gone" && !dead && <Gate full={full} load={load} ready={ready} open={gate === "open"} onEnter={enter} />}
      {!dead && <nav aria-label="Islands" ref={menu} inert={!!log || shut}>
        <button aria-current={s.mode === "letter" ? "true" : undefined} disabled={!ready} onClick={() => world.current?.letter()}>About</button>
        {STOPS.map((x) => <button key={x.id} aria-current={s.isle === x.id ? "true" : undefined} disabled={!ready} onClick={() => go(x.id)}>{x.label}</button>)}
      </nav>}
    </main>
  );
}
