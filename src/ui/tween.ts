import { createSignal, createEffect, on, onCleanup } from "solid-js";
import { reducedMotion, duration } from "@/components/ui/motion";

// A number that glides to its new value (ease-out, Conduit's gentle duration) instead of jumping: totals that change
// when you log something count to the new figure.
export function tween(source: () => number) {
  const [v, setV] = createSignal(source());
  let raf = 0;
  createEffect(on(source, (to) => {
    cancelAnimationFrame(raf);
    const from = v(), ms = reducedMotion() ? 0 : duration("--duration-gentle") * 1.6;
    if (!ms || from === to) return setV(to);
    const t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / ms); setV(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }, { defer: true }));
  onCleanup(() => cancelAnimationFrame(raf));
  return v;
}
