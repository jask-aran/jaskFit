import { createEffect, onCleanup, onMount } from "solid-js";
import { ChevronDown } from "lucide-solid";
import { haptic } from "@/components/ui/haptics";
import { duration, reducedMotion } from "@/components/ui/motion";
import { Keypad } from "./kitchen";

// The one that's up, so Android Back can put it away before it leaves the page.
let up: (() => void) | undefined;
export const closeKeys = () => { const close = up; close?.(); return !!close; };

/** The app's own number keyboard. It slides over the foot of a page when a figure is tapped and moves nothing under it;
    the arrow on top, a tap anywhere else, its last key, Escape or Back puts it away. at: the figure being typed, so that moving on to the
    next one keeps it in sight. The figure itself is whatever's marked data-lit. */
export function KeySheet(p: { open: boolean; at?: unknown; label: string; onKey: (k: string) => void; onClose: () => void; onNext?: () => void; nextLabel?: string }) {
  let el!: HTMLDivElement, from: number | undefined, frame = 0, settle = 0;
  const close = () => p.onClose();
  // Only a figure the keys would cover makes the page scroll, and it scrolls back after.
  const place = () => {
    const body = el.parentElement?.querySelector<HTMLElement>(":scope > .body"); if (!body) return;
    const behavior = reducedMotion() ? "auto" as const : "smooth" as const;
    clearTimeout(settle);
    if (!p.open) {
      if (from === undefined) return;
      body.scrollTo({ top: from, behavior }); from = undefined;
      settle = window.setTimeout(() => body.style.removeProperty("--keys-room"), reducedMotion() ? 0 : duration("--duration-gentle") * 2);
      return;
    }
    const lit = body.querySelector("[data-lit]")?.getBoundingClientRect(), over = lit ? lit.bottom - (el.parentElement!.getBoundingClientRect().bottom - el.offsetHeight) : 0;
    if (over <= 0) return;
    from ??= body.scrollTop;
    body.style.setProperty("--keys-room", `${el.offsetHeight}px`);
    body.scrollBy({ top: over + el.offsetHeight / 8, behavior });
  };
  createEffect(() => {
    void p.at; if (p.open) up = close; else if (up === close) up = undefined;
    cancelAnimationFrame(frame); frame = requestAnimationFrame(place);
  });
  onMount(() => {
    // Seen on its way down, so tapping another figure closes and opens in one go, and the keys stay where they are.
    const away = (e: Event) => { if (p.open && !el.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (p.open && e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("click", away, true); document.addEventListener("keydown", esc, true);
    onCleanup(() => { document.removeEventListener("click", away, true); document.removeEventListener("keydown", esc, true); cancelAnimationFrame(frame); clearTimeout(settle); if (up === close) up = undefined; });
  });
  return <div class="keys" ref={el} data-open={p.open ? "" : undefined} inert={!p.open} aria-hidden={!p.open}>
    <button class="keys-away" aria-label="Hide keys" onClick={() => { haptic("select"); close(); }}><ChevronDown /></button>
    <Keypad label={p.label} onKey={p.onKey} onNext={p.onNext ?? close} nextLabel={p.nextLabel ?? (p.onNext ? "Next" : "Done")} /></div>;
}
