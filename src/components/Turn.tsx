"use client";
import { useEffect, useState } from "react";

/** Full screen, for phones that allow it. An iPhone doesn't, and says so. */
export const whole = () => (!document.fullscreenEnabled ? "no" : document.fullscreenElement ? "on" : "off");
export const onFull = (f: () => void) => { document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); };
export async function flip() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape"); // even with the phone's own rotation locked
  } catch { /* a tablet that won't turn still gets the full screen */ }
}

/** Said once, to someone holding a phone upright, and then never again. */
export default function Turn({ full }: { full: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try { if (!matchMedia("(pointer: coarse) and (orientation: portrait)").matches || localStorage.getItem("turned")) return; } catch { return; }
    const a = setTimeout(() => { setOn(true); try { localStorage.setItem("turned", "1"); } catch {} }, 2600), b = setTimeout(() => setOn(false), 11000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (!on) return null;
  const say = <><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18.2h2" /></svg>{full === "no" ? "Turn your phone for the wide view" : "Tap for the wide view"}</>;
  return full === "no" ? <p className="turn" role="status">{say}</p> : <button className="turn" onClick={() => { setOn(false); void flip(); }}>{say}</button>;
}
