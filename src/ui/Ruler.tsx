import { haptic } from "../port";
import { For, createEffect, createMemo, on, onCleanup, onMount } from "solid-js";

// A horizontal scale you drag under a fixed needle, like the dial on a bathroom scale. It is a native scroller, so it
// has the phone's own momentum. `from` marks where you are now; the stretch between it and the needle is coloured.
const TICK = 7; // px per step
export function Ruler(p: { label: string; value: number | undefined; min: number; max: number; step: number; major: number; from?: number; tone?: string; onChange: (v: number) => void }) {
  let el!: HTMLDivElement;
  const steps = () => Math.round((p.max - p.min) / p.step);
  const at = (v: number) => Math.min(steps(), Math.max(0, (v - p.min) / p.step)) * TICK;
  const marks = createMemo(() => Array.from({ length: Math.floor((p.max - p.min) / p.major) + 1 }, (_, i) => p.min + i * p.major));
  // Only move the scale when the value came from somewhere else; a drag is already within half a step of its value.
  const place = () => { if (p.value !== undefined && Number.isFinite(p.value) && Math.abs(el.scrollLeft - at(p.value)) > TICK * 0.6) el.scrollLeft = at(p.value); };
  onMount(() => { const seen = new ResizeObserver(place); seen.observe(el); onCleanup(() => seen.disconnect()); });
  // The observer places it once it has a size; placing it here too would lay the whole page out for each ruler.
  createEffect(on(() => [p.value, p.min, p.max, p.step], place, { defer: true }));
  const read = () => {
    if (!el.clientWidth || p.value === undefined) return;
    const i = Math.round(el.scrollLeft / TICK), was = Math.round(at(p.value) / TICK);
    if (i === was) return;
    const per = Math.round(p.major / p.step); if (Math.floor(i / per) !== Math.floor(was / per)) haptic("select");
    p.onChange(Math.round((p.min + i * p.step) * 1000) / 1000);
  };
  // A finger scrolls it natively; a mouse has to be given the drag.
  let grab: { x: number; left: number } | undefined;
  const down = (e: PointerEvent) => { if (e.pointerType !== "mouse" || e.button) return; e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId); grab = { x: e.clientX, left: el.scrollLeft }; };
  // Measured against the ruler as drawn, so it keeps up with the pointer in a scaled preview too.
  const drag = (e: PointerEvent) => { if (grab) el.scrollLeft = grab.left - (e.clientX - grab.x) * el.offsetWidth / el.getBoundingClientRect().width; };
  const drop = () => { grab = undefined; };
  const key = (e: KeyboardEvent) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d && p.value !== undefined) { e.preventDefault(); p.onChange(Math.round((p.value + d * p.step) * 1000) / 1000); } };
  const span = () => { if (p.from === undefined || p.value === undefined) return undefined; const a = at(p.from), b = at(p.value); return { left: `${Math.min(a, b)}px`, width: `${Math.abs(a - b)}px` }; };
  return <div class="ruler" data-bleed style={{ "--tone": p.tone }}>
    <div class="ruler-scroll" ref={el} role="slider" tabindex="0" data-mobile-swipe-ignore aria-label={p.label} aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={p.value} onScroll={read} onKeyDown={key} onPointerDown={down} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
      <div class="ruler-end" />
      <div class="ruler-track" style={{ width: `${steps() * TICK}px`, "--tick": `${TICK}px`, "--major": `${TICK * p.major / p.step}px` }}>
        <i class="ruler-span" style={span()} />
        {p.from === undefined ? null : <i class="ruler-now" style={{ left: `${at(p.from)}px` }} />}
        <For each={marks()}>{(v) => <span style={{ left: `${at(v)}px` }}>{v.toLocaleString("en-AU")}</span>}</For>
      </div>
      <div class="ruler-end" />
    </div>
    <i class="ruler-needle" />
  </div>;
}
