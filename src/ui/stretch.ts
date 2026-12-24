import { duration, easing, reducedMotion } from "@/components/ui/motion";

/* Stretch (library): pulling a list past its top or bottom stretches it under the finger and lets go with a settle,
   as Android 12+ does natively (the WebView does neither for scrolling elements inside a page). One listener on the
   document finds the scroller under the finger, so every scroller has it without opting in. The browser's own
   overscroll stays off (feel.css: overscroll-behavior), so nothing glows, bounces or chains to the page beneath.

   A fling that runs into an end stretches too, by how fast it arrived, and settles back, instead of stopping dead.

   The stretch eases toward at most --stretch-max of the list's height: the further the pull, the less it gives. */
const scrollerOf = (el: Element | null): HTMLElement | null => {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if ((oy === "auto" || oy === "scroll") && e.scrollHeight > e.clientHeight + 1) return e as HTMLElement;
  }
  return null;
};

// The speed (px/ms) from which an arriving fling shows at all, and how much of the list's height one px/ms pulls.
const ARRIVES = 0.3, PULL_PER_SPEED = 0.4;

export function startStretch() {
  // The list a finger has just flicked, and where and when it was last seen: what a fling's speed is read from.
  let flung: HTMLElement | null = null, at = 0, when = 0, speed = 0, from = 0, moved = false;
  let s: HTMLElement | null = null, last = 0, edge: number | null = null, pull = 0;
  const max = () => Number(getComputedStyle(document.documentElement).getPropertyValue("--stretch-max")) || 0;
  const give = (share: number) => max() * (1 - Math.exp(-share));
  const bounce = (el: HTMLElement, top: boolean, v: number) => {
    const g = give(v * PULL_PER_SPEED);
    if (!g || reducedMotion()) return;
    el.style.transformOrigin = top ? "50% 0" : "50% 100%";
    el.animate([{ transform: "scaleY(1)" }, { transform: `scaleY(${1 + g})`, offset: 0.3 }, { transform: "scaleY(1)" }],
      { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") });
  };
  addEventListener("scroll", (e) => {
    if (!flung || e.target !== flung) return;
    const y = flung.scrollTop, t = e.timeStamp, dt = t - when;
    const top = y <= 0, end = y + flung.clientHeight >= flung.scrollHeight - 1;
    // The last step into an end is cut short by the end itself, so the speed is the faster of it and the one before.
    const now = dt > 0 ? Math.abs(y - at) / dt : 0;
    if ((top && at > 0) || (end && !top && at < y)) { const v = Math.max(now, speed); if (v >= ARRIVES) bounce(flung, top, v); flung = null; return; }
    at = y; when = t; speed = now;
  }, { capture: true, passive: true });
  const show = () => {
    if (!s) return;
    const g = give(Math.abs(pull) / s.clientHeight);
    s.style.transformOrigin = pull >= 0 ? "50% 0" : "50% 100%";
    s.style.transform = g ? `scaleY(${1 + g})` : "";
  };
  addEventListener("touchstart", (e) => {
    flung = null; moved = false;
    if (e.touches.length !== 1) return;
    from = e.touches[0].clientY;
    s = scrollerOf(e.target as Element); last = e.touches[0].clientY; edge = null; pull = 0;
    s?.getAnimations().forEach((a) => a.cancel());
  }, { capture: true, passive: true });
  addEventListener("touchmove", (e) => {
    if (!s || e.touches.length !== 1) return;
    const y = e.touches[0].clientY, down = y > last;
    if (Math.abs(y - from) > 10) moved = true;
    const atTop = s.scrollTop <= 0, atEnd = s.scrollTop + s.clientHeight >= s.scrollHeight - 1;
    if (edge === null && ((atTop && down) || (atEnd && !down && y < last))) edge = last;
    if (edge !== null) {
      pull = y - edge;
      if ((pull > 0 && !atTop) || (pull < 0 && !atEnd)) { pull = 0; edge = null; }
      show();
    }
    last = y;
  }, { capture: true, passive: true });
  const end = (e: Event) => {
    // Only a finger that dragged the list leaves a fling behind; a tap that scrolls something from code doesn't.
    if (s && !pull && moved && e.type !== "touchcancel") { flung = s; at = s.scrollTop; when = e.timeStamp; speed = 0; }
    if (!s || !pull) { s = null; return; }
    const el = s, from = el.style.transform;
    el.style.transform = ""; pull = 0; s = null;
    if (!reducedMotion()) el.animate([{ transform: from }, { transform: "scaleY(1)" }], { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") });
  };
  addEventListener("touchend", end, { capture: true, passive: true });
  addEventListener("touchcancel", end, { capture: true, passive: true });
}
