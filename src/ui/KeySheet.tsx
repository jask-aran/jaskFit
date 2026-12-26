import { haptic } from "../port";
import { createEffect, onCleanup, onMount, Show, type JSX } from "solid-js";
import { ChevronDown } from "lucide-solid";
import { duration, reducedMotion } from "@/components/ui/motion";
import { Keypad, type Finish } from "./kitchen";

// The one that's up, so Android Back can put it away before it leaves the page.
let up: (() => void) | undefined;
export const closeKeys = () => { const close = up; close?.(); return !!close; };

/** The app's own number keyboard. It slides over the foot of a page when a figure is tapped, leaving the page room to scroll clear of it;
    the arrow on top, a tap anywhere else, its last key, Escape or Back puts it away. at: the figure being typed, so that moving on to the
    next one keeps it in sight. lit: the figure itself, or else whatever's marked data-lit. A tap on anything marked
    data-keys-stay (the figure's unit), or matching keep, leaves the keys up. */
export function KeySheet(p: { open: boolean; at?: unknown; label: string; onKey: (k: string) => void; onClose: () => void; onNext?: () => void; nextLabel?: string; finish?: Finish; lit?: () => HTMLElement | undefined; keep?: string; signed?: boolean;
  tool?: { label: string; icon: JSX.Element; on: boolean; toggle: () => void; head: JSX.Element; panel: JSX.Element } }) {
  let el!: HTMLDivElement, from: number | undefined, frame = 0, settle = 0;
  const close = () => p.onClose();
  // Only a figure the keys would cover makes the page scroll, and it scrolls back after.
  const scroller = (x: HTMLElement) => { for (let n = x.parentElement; n; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return n; };
  let body: HTMLElement | undefined;
  const place = () => {
    const behavior = reducedMotion() ? "auto" as const : "smooth" as const;
    clearTimeout(settle);
    if (!p.open) {
      const was = body; if (!was) return;
      if (from !== undefined) was.scrollTo({ top: from, behavior });
      from = undefined; body = undefined;
      settle = window.setTimeout(() => was.style.removeProperty("--keys-room"), reducedMotion() ? 0 : duration("--duration-gentle") * 2);
      return;
    }
    const lit = p.lit ? p.lit() : el.parentElement!.querySelector<HTMLElement>(":scope > .body [data-lit]"); if (!lit) return;
    const at = scroller(lit); if (!at) return;
    // Measured on screen, so divided back down where the page is drawn scaled (the preview's phone frame).
    const page = el.parentElement!.getBoundingClientRect(), scale = page.height / el.parentElement!.offsetHeight || 1, top = page.bottom - el.offsetHeight * scale;
    if (body !== at) { body?.style.removeProperty("--keys-room"); from = undefined; body = at; }
    // Room for whatever the keys stand over, so the end of the page can still be scrolled to.
    at.dataset.keysRoom = ""; at.style.setProperty("--keys-room", `${Math.max(0, at.getBoundingClientRect().bottom - top) / scale}px`);
    const over = (lit.getBoundingClientRect().bottom - top) / scale;
    if (over <= 0) return;
    from ??= at.scrollTop;
    at.scrollBy({ top: over + el.offsetHeight / 8, behavior });
  };
  createEffect(() => {
    void p.at; if (p.open) up = close; else if (up === close) up = undefined;
    cancelAnimationFrame(frame); frame = requestAnimationFrame(place);
  });
  onMount(() => {
    // Seen on its way down, so tapping another figure closes and opens in one go, and the keys stay where they are.
    const stay = (x: EventTarget | null) => x instanceof Element && !!x.closest(p.keep ? `[data-keys-stay], ${p.keep}` : "[data-keys-stay]");
    const away = (e: Event) => { if (p.open && !el.contains(e.target as Node) && !stay(e.target)) close(); };
    const esc = (e: KeyboardEvent) => { if (p.open && e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("click", away, true); document.addEventListener("keydown", esc, true);
    onCleanup(() => { document.removeEventListener("click", away, true); document.removeEventListener("keydown", esc, true); cancelAnimationFrame(frame); clearTimeout(settle); if (up === close) up = undefined; });
  });
  return <div class="keys" ref={el} data-open={p.open ? "" : undefined} inert={!p.open} aria-hidden={!p.open} onMouseDown={(e) => e.preventDefault()}>
    <div class="keys-top"><Show when={p.tool?.on}>{p.tool!.head}</Show>
      <button class="keys-away" aria-label="Hide keys" onClick={() => { haptic("select"); close(); }}><ChevronDown /></button>
      <Show when={p.tool}>{(t) => <button class="keys-tool" aria-label={t().label} aria-pressed={t().on} onClick={() => { haptic("select"); t().toggle(); }}>{t().icon}</button>}</Show></div>
    <div class="keys-body" data-tool={p.tool?.on ? "" : undefined}>
      <Keypad signed={p.signed} label={p.label} onKey={p.onKey} onNext={p.onNext ?? close} nextLabel={p.nextLabel ?? (p.onNext ? "Next" : "Done")} finish={p.finish} />
      <Show when={p.tool?.on}>{p.tool!.panel}</Show></div></div>;
}
