import { createEffect, createMemo, onCleanup } from "solid-js";

/** The fill of a rest running down to nothing at `until`, in one unbroken move rather than a step a second.
    total: the whole rest in seconds, which a full bar stands for. */
export function Drain(p: { until: number; total: number }) {
  let el!: HTMLElement;
  const until = createMemo(() => p.until), total = createMemo(() => p.total);
  createEffect(() => {
    const left = Math.max(0, until() - Date.now()), from = Math.min(1, left / (total() * 1000));
    const run = el.animate([{ transform: `scaleX(${from})` }, { transform: "scaleX(0)" }], { duration: left, easing: "linear", fill: "forwards" });
    onCleanup(() => run.cancel());
  });
  return <i class="drain" ref={el} aria-hidden="true" />;
}
