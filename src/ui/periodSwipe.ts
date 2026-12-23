import { onCleanup } from "solid-js";
import { haptic } from "../port";
import { duration, easing, reducedMotion } from "@/components/ui/motion";
import { swipeBlocked } from "@/components/ui/edge-swipe";

// Swipe a period page (Day, Week, Month) sideways to the one before or after: the page follows the finger, and past a
// third of the width or on a flick it carries on off-screen while the next period comes in from the other side.
// Vertical scroll stays the browser's (the page is pan-y), and a swipe that lands is never also a tap.
const LOCK = 10, COMMIT = 1 / 3, FLICK = 0.5, VELOCITY_MS = 80;

export function periodSwipe(el: HTMLElement, go: (dir: -1 | 1) => void, movingSelector?: string) {
  const moving = () => movingSelector ? el.querySelector<HTMLElement>(movingSelector) ?? el : el;
  let x0 = 0, y0 = 0, id = -1, state: "idle" | "pending" | "swiping" = "idle", slop = 0;
  let recent: { x: number; t: number }[] = [];
  const W = () => el.clientWidth || document.documentElement.clientWidth;
  const at = (x: number) => { moving().getAnimations().forEach((a) => a.cancel()); moving().style.transform = x ? `translateX(${x}px)` : ""; };
  const slide = (from: number, to: number, ease: "--ease-leave" | "--ease-arrive" | "--ease-settle") => reducedMotion() ? Promise.resolve(at(to)) :
    moving().animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }],
      { duration: duration("--duration-quick"), easing: easing(ease) }).finished.then(() => at(to), () => {});

  const down = (e: PointerEvent) => {
    if (!e.isPrimary || e.button > 0 || swipeBlocked(e.target)) return;
    x0 = e.clientX; y0 = e.clientY; id = e.pointerId; state = "pending"; recent = [{ x: e.clientX, t: e.timeStamp }];
  };
  const move = (e: PointerEvent) => {
    if (state === "idle" || e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    recent.push({ x: e.clientX, t: e.timeStamp });
    if (recent.length > 8) recent.shift();
    if (state === "pending") {
      if (Math.abs(dy) > LOCK && Math.abs(dy) >= Math.abs(dx)) { state = "idle"; return; }
      if (Math.abs(dx) < LOCK || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      state = "swiping"; slop = Math.sign(dx) * LOCK;
    }
    at(dx - slop);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    const was = state; state = "idle";
    if (was !== "swiping") return;
    const dx = e.clientX - x0 - slop, last = recent.at(-1)!, first = recent.find((p) => last.t - p.t <= VELOCITY_MS) ?? last;
    const v = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const lands = e.type === "pointerup" && (Math.abs(dx) > W() * COMMIT || (Math.abs(v) > FLICK && Math.sign(v) === Math.sign(dx)));
    // The finger lifting off a row after a swipe is not a tap on it.
    const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", eat, { capture: true }), duration("--duration-quick"));
    if (!lands) { slide(dx, 0, "--ease-settle"); return; }
    haptic("select");
    const dir = dx < 0 ? 1 : -1, w = W();
    slide(dx, -dir * w, "--ease-leave").then(() => { go(dir); slide(dir * w, 0, "--ease-arrive"); });
  };
  el.addEventListener("pointerdown", down, { passive: true });
  el.addEventListener("pointermove", move, { passive: true });
  el.addEventListener("pointerup", up, { passive: true });
  el.addEventListener("pointercancel", up, { passive: true });
  onCleanup(() => { at(0); el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); });
}
