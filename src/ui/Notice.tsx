import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { Toast as CToast } from "@/components/ui/toast";
import { duration, easing, reducedMotion } from "@/components/ui/motion";
import type { Say } from "../port";
import "./notice.css";

// What the app just said, one thing at a time: the next takes the last one's place.
const [now, setNow] = createSignal<Say>();
export const say = (message: Say) => { setNow({ ...message }); };

/** Past this far, or flicked this fast (px a ms), a drag puts it away. */
const AWAY = { px: 48, speed: 0.4 };
function Notice(p: { of: Say }) {
  let el!: HTMLDivElement, id = -1, x0 = 0, y0 = 0, t0 = 0, axis: "x" | "y" | undefined, by = 0, left = p.of.ms, since = 0, timer: ReturnType<typeof setTimeout> | undefined, gone = false;
  const at = (n: number) => axis === "x" ? `translateX(${n}px)` : `translateY(${n}px)`;
  const clear = () => { if (now() === p.of) setNow(undefined); };
  // It leaves the way it was sent, whole: down off the screen, or out past the side.
  const leave = (way: "x" | "y" = "y", sign = 1) => {
    if (gone) return; gone = true; clearTimeout(timer);
    if (reducedMotion()) return clear();
    const from = by ? at(by) : "none"; axis = way;
    void el.animate([{ transform: from }, { transform: at(sign * (way === "x" ? innerWidth : innerHeight - el.getBoundingClientRect().top + Math.max(0, by))) }], { duration: duration("--duration-gentle"), easing: easing("--ease-leave"), fill: "forwards" }).finished.then(clear, () => {});
  };
  const wait = () => { since = performance.now(); timer = setTimeout(() => leave(), left); }, hold = () => { clearTimeout(timer); left = Math.max(1000, left - (performance.now() - since)); };
  onMount(() => { wait(); if (!reducedMotion()) el.animate([{ transform: "translateY(var(--space-xl))", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") }); });
  onCleanup(() => clearTimeout(timer));
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return; id = -1;
    const flick = Math.abs(by) / Math.max(1, e.timeStamp - t0) > AWAY.speed && Math.abs(by) > 8;
    if (e.type === "pointerup" && axis && (Math.abs(by) > AWAY.px || flick) && (axis === "x" || by > 0)) return leave(axis, Math.sign(by));
    if (by && !reducedMotion()) el.animate([{ transform: at(by) }, { transform: "none" }], { duration: duration("--duration-gentle"), easing: easing("--ease-arrive") });
    el.style.transform = ""; by = 0; axis = undefined; wait();
  };
  return <div ref={el} class="said" data-toast onPointerDown={(e) => { if (gone || id >= 0 || e.button || (e.target as Element).closest("button")) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp; axis = undefined; by = 0; el.setPointerCapture(id); hold(); }}
    onPointerMove={(e) => { if (e.pointerId !== id) return; const dx = e.clientX - x0, dy = e.clientY - y0;
      if (!axis) { if (Math.hypot(dx, dy) < 4) return; axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; }
      // Up isn't a way out, so it gives a little and comes back.
      by = axis === "x" ? dx : dy > 0 ? dy : dy / 6; el.style.transform = at(by); }}
    onPointerUp={end} onPointerCancel={end}>
    <CToast action={p.of.action && { label: p.of.action.label, onClick: () => { void p.of.action!.run(); if (now() === p.of) leave(); } }}>{p.of.text}</CToast></div>;
}
export const Notices = () => <div class="said-at"><Show when={now()} keyed>{(m) => <Notice of={m} />}</Show></div>;
