/* Press (library): every tappable thing shows it is pressed, by data-pressed, cleared when the finger lifts, leaves,
   or the touch turns into a scroll. Outside a list it shows the moment a finger lands. Inside something that scrolls it
   waits, as Android does, so a scroll doesn't light up whatever it started on; a tap quicker than the wait still shows
   for a beat. A finger that lands to stop a fling presses nothing.

   What pressed looks like is decided in feel.css, one look per kind of control.

   A tap is felt too, whichever page it's on: a tick, unless the control says something of its own (Conduit's pieces do,
   and so does a handler that calls haptic(), which replaces it). A scroll, a swipe or a hold is not a tap. */
import { feltSince, haptic } from "../port";

const TAPPABLE = "button, [role=button], [role=tab], [role=radio], [role=menuitem], [role=option], [role=switch], a[href], label, summary";
const SLOP = 10;
// Android's own times (ViewConfiguration): the wait inside a scroller, how long a quick tap shows, and how soon after
// the last scroll a finger counts as stopping a fling rather than tapping.
const WAIT = 100, FLASH = 64, FLINGING = 50;
// Conduit's controls and menus are felt by themselves; data-quiet is for one that shouldn't be.
const SPEAKS = ".ui-button, .ui-pill-button, [role=switch], [role=radio], [role=tab], [role=menuitem], [role=option], [data-haptic], [data-quiet]";

let pressed: HTMLElement | null = null, x0 = 0, y0 = 0, downAt = -Infinity, scrolledAt = -Infinity, tap = false;
let waiting: ReturnType<typeof setTimeout> | undefined;
const release = () => { clearTimeout(waiting); waiting = undefined; if (pressed) delete pressed.dataset.pressed; pressed = null; };
const lift = () => {
  if (!pressed || waiting === undefined) return release();
  const el = pressed; release(); el.dataset.pressed = "";
  setTimeout(() => { if (pressed !== el) delete el.dataset.pressed; }, FLASH);
};
const inScroller = (el: Element) => {
  for (let e: Element | null = el.parentElement; e && e !== document.body; e = e.parentElement) {
    const s = getComputedStyle(e);
    if ((/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1)) return true;
  }
  return false;
};

export function startPress() {
  addEventListener("pointerdown", (e) => {
    release(); downAt = performance.now(); tap = e.isPrimary;
    if (!e.isPrimary || e.button > 0) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>(TAPPABLE);
    if (!el || el.matches(":disabled, [aria-disabled=true]") || el.closest("[inert]")) return;
    const scrolls = e.pointerType === "touch" && inScroller(el);
    if (scrolls && downAt - scrolledAt < FLINGING) { tap = false; return; }
    pressed = el; x0 = e.clientX; y0 = e.clientY;
    if (scrolls) waiting = setTimeout(() => { waiting = undefined; el.dataset.pressed = ""; }, WAIT);
    else el.dataset.pressed = "";
  }, { capture: true, passive: true });
  addEventListener("pointermove", (e) => { if (pressed && Math.hypot(e.clientX - x0, e.clientY - y0) > SLOP) { tap = false; release(); } }, { capture: true, passive: true });
  addEventListener("pointerup", lift, { capture: true, passive: true });
  for (const type of ["pointercancel", "dragstart", "blur"]) addEventListener(type, release, { capture: true, passive: true });
  addEventListener("scroll", () => { scrolledAt = performance.now(); release(); }, { capture: true, passive: true });
  // Only a finger's own click: one a gesture or Android Back makes for itself comes with no press before it.
  addEventListener("click", (e) => {
    const was = tap; tap = false; if (!was || !e.isTrusted || feltSince(downAt)) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>(TAPPABLE);
    if (el && !el.matches(SPEAKS) && !el.matches(":disabled, [aria-disabled=true]")) haptic("select");
  }, { capture: true, passive: true });
}
