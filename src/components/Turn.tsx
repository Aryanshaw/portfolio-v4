"use client";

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

/** For someone holding a phone upright: this was made for the wide view. Where the browser allows it, a tap turns the page for them. */
export default function Turn({ full }: { full: string }) {
  const say = <><svg viewBox="0 0 32 32" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 13A13 13 0 0 1 13 3.4M10.2 1.8 13.2 3.3l-1.7 2.9M28.5 19a13 13 0 0 1-9.5 9.6M21.8 30.2l-3-1.5 1.7-2.9" /><g><rect x="11" y="7.5" width="10" height="17" rx="2" /><path d="M15 21.8h2" /></g></svg><span>Better with your phone sideways</span></>;
  return full === "no" ? <p className="turn">{say}</p> : <button className="turn" onClick={() => void flip()}>{say}</button>;
}
