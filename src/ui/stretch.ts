import { duration, easing, reducedMotion } from "@/components/ui/motion";

/* Stretch (library): pulling a list past its top or bottom stretches it under the finger and lets go with a settle,
   as Android 12+ does natively (the WebView does neither for scrolling elements inside a page). One listener on the
   document finds the scroller under the finger, so every scroller has it without opting in. The browser's own
   overscroll stays off (feel.css: overscroll-behavior), so nothing glows, bounces or chains to the page beneath.

   The stretch eases toward at most --stretch-max of the list's height: the further the pull, the less it gives. */
const scrollerOf = (el: Element | null): HTMLElement | null => {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if ((oy === "auto" || oy === "scroll") && e.scrollHeight > e.clientHeight + 1) return e as HTMLElement;
  }
  return null;
};

export function startStretch() {
  let s: HTMLElement | null = null, last = 0, edge: number | null = null, pull = 0;
  const max = () => Number(getComputedStyle(document.documentElement).getPropertyValue("--stretch-max")) || 0;
  const show = () => {
    if (!s) return;
    const give = max() * (1 - Math.exp(-Math.abs(pull) / s.clientHeight));
    s.style.transformOrigin = pull >= 0 ? "50% 0" : "50% 100%";
    s.style.transform = give ? `scaleY(${1 + give})` : "";
  };
  addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    s = scrollerOf(e.target as Element); last = e.touches[0].clientY; edge = null; pull = 0;
    s?.getAnimations().forEach((a) => a.cancel());
  }, { capture: true, passive: true });
  addEventListener("touchmove", (e) => {
    if (!s || e.touches.length !== 1) return;
    const y = e.touches[0].clientY, down = y > last;
    const atTop = s.scrollTop <= 0, atEnd = s.scrollTop + s.clientHeight >= s.scrollHeight - 1;
    if (edge === null && ((atTop && down) || (atEnd && !down && y < last))) edge = last;
    if (edge !== null) {
      pull = y - edge;
      if ((pull > 0 && !atTop) || (pull < 0 && !atEnd)) { pull = 0; edge = null; }
      show();
    }
    last = y;
  }, { capture: true, passive: true });
  const end = () => {
    if (!s || !pull) { s = null; return; }
    const el = s, from = el.style.transform;
    el.style.transform = ""; pull = 0; s = null;
    if (!reducedMotion()) el.animate([{ transform: from }, { transform: "scaleY(1)" }], { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") });
  };
  addEventListener("touchend", end, { capture: true, passive: true });
  addEventListener("touchcancel", end, { capture: true, passive: true });
}
