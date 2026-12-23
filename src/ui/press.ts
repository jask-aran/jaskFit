/* Press (library): every tappable thing shows it is pressed the moment a finger lands. data-pressed is set on
   pointerdown, before the browser decides whether the touch is a tap or a scroll (the delay that makes :active late in
   an Android WebView), and cleared when the finger lifts, leaves, or the touch turns into a scroll.

   What pressed looks like is decided in feel.css, one look per kind of control.

   A tap is felt too, whichever page it's on: a tick, unless the control says something of its own (Conduit's pieces do,
   and so does a handler that calls haptic(), which replaces it). A scroll, a swipe or a hold is not a tap. */
import { feltSince, haptic } from "../port";

const TAPPABLE = "button, [role=button], [role=tab], [role=radio], [role=menuitem], [role=option], [role=switch], a[href], label, summary";
const SLOP = 10;
// Conduit's controls and menus are felt by themselves; data-quiet is for one that shouldn't be.
const SPEAKS = ".ui-button, .ui-pill-button, [role=switch], [role=radio], [role=tab], [role=menuitem], [role=option], [data-haptic], [data-quiet]";

let pressed: HTMLElement | null = null, x0 = 0, y0 = 0, downAt = -Infinity, tap = false;
const release = () => { if (pressed) delete pressed.dataset.pressed; pressed = null; };

export function startPress() {
  addEventListener("pointerdown", (e) => {
    release(); downAt = performance.now(); tap = e.isPrimary;
    if (!e.isPrimary || e.button > 0) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>(TAPPABLE);
    if (!el || el.matches(":disabled, [aria-disabled=true]") || el.closest("[inert]")) return;
    pressed = el; x0 = e.clientX; y0 = e.clientY; el.dataset.pressed = "";
  }, { capture: true, passive: true });
  addEventListener("pointermove", (e) => { if (pressed && Math.hypot(e.clientX - x0, e.clientY - y0) > SLOP) { tap = false; release(); } }, { capture: true, passive: true });
  for (const type of ["pointerup", "pointercancel", "dragstart", "blur"]) addEventListener(type, release, { capture: true, passive: true });
  addEventListener("scroll", release, { capture: true, passive: true });
  // Only a finger's own click: one a gesture or Android Back makes for itself comes with no press before it.
  addEventListener("click", (e) => {
    const was = tap; tap = false; if (!was || !e.isTrusted || feltSince(downAt)) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>(TAPPABLE);
    if (el && !el.matches(SPEAKS) && !el.matches(":disabled, [aria-disabled=true]")) haptic("select");
  }, { capture: true, passive: true });
}
