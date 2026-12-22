import { For, onCleanup } from "solid-js";
import { moveMacroBoundary } from "../machines/goal";
import type { Macros } from "../domain/types";

type Split = Omit<Macros, "kcal">;
/** How energy splits between the macros, in percent: a bar in their colours whose two boundaries drag. */
export function SplitBar(p: { split: Split; onChange: (next: Split) => void }) {
  let bar!: HTMLDivElement, endDrag: (() => void) | undefined;
  onCleanup(() => endDrag?.());
  const drag = (which: 0 | 1) => (e: PointerEvent) => {
    e.preventDefault();
    endDrag?.();
    const move = (ev: PointerEvent) => { const r = bar.getBoundingClientRect(); if (r.width) p.onChange(moveMacroBoundary(p.split, which, (ev.clientX - r.left) / r.width * 100)); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };
    endDrag = up;
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  return <><div class="gl2-mac gl2-mac-h"><For each={[["p", "Protein"], ["c", "Carbs"], ["f", "Fat"]] as const}>{([k, n]) => <div class="lbl" style={{ color: `var(--${k})` }}>{n} <span class="mono">{p.split[k]}%</span></div>}</For></div>
    <div class="gl2-bar" ref={bar} data-mobile-swipe-ignore><For each={["p", "c", "f"] as const}>{(k) => <i style={{ width: `${p.split[k]}%`, background: `var(--${k})` }} />}</For>
      <b style={{ left: `${p.split.p}%` }} onPointerDown={drag(0)} aria-label="Protein and carbs boundary" /><b style={{ left: `${p.split.p + p.split.c}%` }} onPointerDown={drag(1)} aria-label="Carbs and fat boundary" /></div></>;
}
